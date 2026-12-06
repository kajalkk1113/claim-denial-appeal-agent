import type { Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User, { type IUser } from '../models/User';
import AdminInvitation from '../models/AdminInvitation';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;
const BCRYPT_MAX_BYTES = 72;
const ADMIN_INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

type AdminAccount = Pick<
  IUser,
  '_id' | 'name' | 'email' | 'role' | 'isSuperAdmin' | 'isActive' | 'createdAt' | 'lastLoginAt'
>;

function publicAdmin(admin: AdminAccount) {
  return {
    id: String(admin._id),
    name: admin.name,
    email: admin.email,
    role: 'admin' as const,
    isSuperAdmin: admin.isSuperAdmin === true,
    isActive: admin.isActive !== false,
    createdAt: admin.createdAt,
    lastLoginAt: admin.lastLoginAt ?? null,
  };
}

function requestBody(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
}

function validId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

async function findAdmin(id: string): Promise<AdminAccount | null> {
  return User.findOne({ _id: id, role: 'admin' })
    .select('name email role isSuperAdmin isActive createdAt lastLoginAt')
    .lean();
}

async function isLastActiveSuperAdmin(admin: AdminAccount): Promise<boolean> {
  if (!admin.isSuperAdmin || admin.isActive === false) return false;
  const activeSuperAdmins = await User.countDocuments({
    role: 'admin',
    isSuperAdmin: true,
    isActive: { $ne: false },
  });
  return activeSuperAdmins <= 1;
}

export async function listAdminAccounts(_req: Request, res: Response): Promise<void> {
  try {
    const admins = await User.find({ role: 'admin' })
      .sort({ createdAt: -1, _id: -1 })
      .select('name email role isSuperAdmin isActive createdAt lastLoginAt')
      .lean();
    res.json({ success: true, data: admins.map(publicAdmin) });
  } catch (error) {
    console.error('Listing admin accounts failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load administrator accounts.' });
  }
}

export async function createAdminAccount(req: Request, res: Response): Promise<void> {
  const body = requestBody(req);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

  if (name.length < 2 || name.length > 100) {
    res.status(400).json({ success: false, error: 'Name must be between 2 and 100 characters.' });
    return;
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    return;
  }
  if (body.role !== undefined) {
    res.status(400).json({ success: false, error: 'Role is assigned by the server.' });
    return;
  }
  if (body.password !== undefined || body.confirmPassword !== undefined) {
    res.status(400).json({
      success: false,
      error: 'New administrator accounts must be activated using an invitation link.',
    });
    return;
  }
  if (body.confirmPromotion !== undefined && typeof body.confirmPromotion !== 'boolean') {
    res.status(400).json({ success: false, error: 'confirmPromotion must be a boolean.' });
    return;
  }

  try {
    const existing = await User.findOne({ email })
      .collation({ locale: 'en', strength: 2 })
      .select('_id name role isActive')
      .lean();
    if (existing) {
      if (existing.role === 'admin') {
        res.status(409).json({
          success: false,
          code: 'ACCOUNT_ALREADY_ADMIN',
          error: 'This account already has Admin access.',
        });
        return;
      }
      if (existing.role !== 'user') {
        res.status(409).json({ success: false, error: 'This account cannot be promoted.' });
        return;
      }
      if (body.confirmPromotion !== true) {
        res.status(409).json({
          success: false,
          code: 'PROMOTION_CONFIRMATION_REQUIRED',
          existingName: existing.name,
          error: 'An existing User account matches this email. Confirm promotion to Admin.',
        });
        return;
      }

      const promoted = await User.findOneAndUpdate(
        { _id: existing._id, role: 'user' },
        {
          $set: { name, role: 'admin', isSuperAdmin: false },
          $inc: { tokenVersion: 1 },
        },
        { new: true, runValidators: true },
      )
        .select('name email role isSuperAdmin isActive createdAt lastLoginAt')
        .lean();
      if (!promoted) {
        res.status(409).json({ success: false, error: 'The account changed. Refresh and try again.' });
        return;
      }
      res.json({ success: true, data: { kind: 'promoted', account: publicAdmin(promoted) } });
      return;
    }

    if (body.confirmPromotion === true) {
      res.status(409).json({
        success: false,
        error: 'The account changed. Submit the invitation request again.',
      });
      return;
    }

    await AdminInvitation.createIndexes();
    const now = new Date();
    await AdminInvitation.updateMany(
      { email, status: { $in: ['pending', 'accepting'] } },
      { $set: { status: 'revoked', revokedAt: now } },
    );
    const invitationToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(invitationToken).digest('hex');
    const expiresAt = new Date(now.getTime() + ADMIN_INVITATION_TTL_MS);
    await AdminInvitation.create({
      name,
      email,
      tokenHash,
      status: 'pending',
      createdBy: req.auth!.userId,
      expiresAt,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      success: true,
      data: { kind: 'invited', name, email, invitationToken, expiresAt },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        success: false,
        error: 'An account or invitation already exists. Refresh and try again.',
      });
      return;
    }
    console.error('Creating admin account failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to create administrator account.' });
  }
}

export async function getAdminAccount(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Administrator ID is invalid.' });
    return;
  }
  try {
    const admin = await findAdmin(req.params.id);
    if (!admin) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    res.json({ success: true, data: publicAdmin(admin) });
  } catch (error) {
    console.error('Loading admin account failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load administrator details.' });
  }
}

export async function updateAdminDetails(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Administrator ID is invalid.' });
    return;
  }
  const body = requestBody(req);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

  if (name.length < 2 || name.length > 100) {
    res.status(400).json({ success: false, error: 'Name must be between 2 and 100 characters.' });
    return;
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    return;
  }

  try {
    const existing = await User.exists({ email, _id: { $ne: req.params.id } })
      .collation({ locale: 'en', strength: 2 });
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email already exists.' });
      return;
    }
    const admin = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'admin' },
      { $set: { name, email } },
      { new: true, runValidators: true },
    )
      .select('name email role isSuperAdmin isActive createdAt lastLoginAt')
      .lean();
    if (!admin) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    res.json({ success: true, data: publicAdmin(admin) });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ success: false, error: 'An account with this email already exists.' });
      return;
    }
    console.error('Updating admin account failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update administrator details.' });
  }
}

export async function updateAdminAccountStatus(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Administrator ID is invalid.' });
    return;
  }
  if (typeof req.body?.isActive !== 'boolean') {
    res.status(400).json({ success: false, error: 'isActive must be a boolean.' });
    return;
  }

  try {
    const admin = await findAdmin(req.params.id);
    if (!admin) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    const nextIsActive = req.body.isActive;
    if ((admin.isActive !== false) === nextIsActive) {
      res.json({ success: true, data: publicAdmin(admin) });
      return;
    }
    if (
      !nextIsActive &&
      req.auth?.userId === req.params.id
    ) {
      res.status(403).json({ success: false, error: 'You cannot deactivate your own administrator account.' });
      return;
    }
    if (!nextIsActive && await isLastActiveSuperAdmin(admin)) {
      res.status(409).json({ success: false, error: 'The last active Super Admin cannot be deactivated.' });
      return;
    }

    const adminUpdateFilter: Record<string, unknown> = {
      _id: req.params.id,
      role: 'admin',
      isSuperAdmin: admin.isSuperAdmin,
      isActive: admin.isActive === false ? false : { $ne: false },
    };
    const updated = await User.findOneAndUpdate(
      adminUpdateFilter,
      { $set: { isActive: nextIsActive }, $inc: { tokenVersion: 1 } },
      { new: true, runValidators: true },
    )
      .select('name email role isSuperAdmin isActive createdAt lastLoginAt')
      .lean();
    if (!updated) {
      res.status(409).json({ success: false, error: 'The administrator account changed. Refresh and try again.' });
      return;
    }
    res.json({ success: true, data: publicAdmin(updated) });
  } catch (error) {
    console.error('Updating admin account status failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update administrator status.' });
  }
}

export async function resetAdminPassword(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Administrator ID is invalid.' });
    return;
  }
  const body = requestBody(req);
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES
  ) {
    res.status(400).json({
      success: false,
      error: 'Password must be at least 8 characters and no more than 72 bytes.',
    });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ success: false, error: 'Password and confirmation do not match.' });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'admin' },
      {
        $set: { password: passwordHash, mustChangePassword: true },
        $inc: { tokenVersion: 1 },
      },
      { new: true },
    )
      .select('name email role isSuperAdmin isActive createdAt lastLoginAt')
      .lean();
    if (!admin) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    res.json({ success: true, data: publicAdmin(admin) });
  } catch (error) {
    console.error('Resetting admin password failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to reset administrator password.' });
  }
}

export async function removeAdminAccess(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Administrator ID is invalid.' });
    return;
  }
  if (req.auth?.userId === req.params.id) {
    res.status(403).json({ success: false, error: 'You cannot remove your own administrator access.' });
    return;
  }

  try {
    const admin = await findAdmin(req.params.id);
    if (!admin) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    if (await isLastActiveSuperAdmin(admin)) {
      res.status(409).json({ success: false, error: 'The last active Super Admin cannot lose administrator access.' });
      return;
    }
    const updated = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'admin', isSuperAdmin: admin.isSuperAdmin },
      {
        $set: { role: 'user', isSuperAdmin: false, mustChangePassword: false },
        $inc: { tokenVersion: 1 },
      },
      { new: true, runValidators: true },
    )
      .select('name email role isActive createdAt')
      .lean();
    if (!updated) {
      res.status(409).json({ success: false, error: 'The administrator account changed. Refresh and try again.' });
      return;
    }
    res.json({
      success: true,
      data: {
        id: String(updated._id),
        name: updated.name,
        email: updated.email,
        role: 'user' as const,
        isActive: updated.isActive !== false,
        createdAt: updated.createdAt,
      },
    });
  } catch (error) {
    console.error('Removing admin access failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to remove administrator access.' });
  }
}
