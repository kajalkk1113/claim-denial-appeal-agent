import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import AdminInvitation from '../models/AdminInvitation';
import User from '../models/User';

const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PASSWORD_MIN_LENGTH = 8;
const BCRYPT_MAX_BYTES = 72;

type ClaimedInvitation = {
  _id: Types.ObjectId;
  name: string;
  email: string;
};

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

function requestBody(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
}

export async function acceptAdminInvitation(req: Request, res: Response): Promise<void> {
  const body = requestBody(req);
  const token = typeof body.token === 'string' ? body.token : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

  if (!INVITATION_TOKEN_PATTERN.test(token)) {
    res.status(400).json({ success: false, error: 'This invitation is invalid or expired.' });
    return;
  }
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

  const tokenHash = createHash('sha256').update(token).digest('hex');
  const now = new Date();
  let claimedInvitationId: Types.ObjectId | null = null;
  let accountCreated = false;

  try {
    const invitation = await AdminInvitation.findOneAndUpdate(
      { tokenHash, status: 'pending', expiresAt: { $gt: now } },
      { $set: { status: 'accepting', processingAt: now } },
      { new: true },
    )
      .select('name email')
      .lean<ClaimedInvitation>();
    if (!invitation) {
      res.status(400).json({ success: false, error: 'This invitation is invalid or expired.' });
      return;
    }
    claimedInvitationId = invitation._id;

    await User.createIndexes();
    const existing = await User.exists({ email: invitation.email })
      .collation({ locale: 'en', strength: 2 });
    if (existing) {
      await AdminInvitation.updateOne(
        { _id: invitation._id, status: 'accepting' },
        { $set: { status: 'revoked', revokedAt: new Date() }, $unset: { processingAt: 1 } },
      );
      res.status(409).json({
        success: false,
        error: 'This invitation can no longer be used. Contact the Super Admin.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    try {
      await User.create({
        name: invitation.name,
        email: invitation.email,
        password: passwordHash,
        role: 'admin',
        isSuperAdmin: false,
        isActive: true,
        mustChangePassword: false,
      });
      accountCreated = true;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      await AdminInvitation.updateOne(
        { _id: invitation._id, status: 'accepting' },
        { $set: { status: 'revoked', revokedAt: new Date() }, $unset: { processingAt: 1 } },
      );
      res.status(409).json({
        success: false,
        error: 'This invitation can no longer be used. Contact the Super Admin.',
      });
      return;
    }

    try {
      const finalized = await AdminInvitation.updateOne(
        { _id: invitation._id, status: 'accepting' },
        { $set: { status: 'accepted', acceptedAt: new Date() }, $unset: { processingAt: 1 } },
      );
      if (finalized.matchedCount !== 1) {
        console.error('Admin invitation account created but invitation state could not be finalized.');
      }
    } catch (error) {
      console.error(
        'Admin invitation account created but invitation state update failed:',
        error instanceof Error ? error.name : 'Unknown error',
      );
    }
    res.status(201).json({
      success: true,
      data: { message: 'Invitation accepted. You can now sign in as Admin.' },
    });
  } catch (error) {
    if (claimedInvitationId && !accountCreated) {
      try {
        await AdminInvitation.updateOne(
          { _id: claimedInvitationId, status: 'accepting' },
          { $set: { status: 'pending' }, $unset: { processingAt: 1 } },
        );
      } catch (rollbackError) {
        console.error(
          'Admin invitation could not be returned to pending:',
          rollbackError instanceof Error ? rollbackError.name : 'Unknown error',
        );
      }
    }
    console.error('Admin invitation acceptance failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to accept this invitation.' });
  }
}
