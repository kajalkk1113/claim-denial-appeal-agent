import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User';
import { signAuthToken } from '../utils/jwt';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;
const BCRYPT_MAX_BYTES = 72;

function requestBody(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
}

function publicAdmin(user: {
  _id: unknown;
  name: string;
  email: string;
  createdAt: Date;
  isSuperAdmin: boolean;
  mustChangePassword: boolean;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: 'admin' as const,
    createdAt: user.createdAt,
    isSuperAdmin: user.isSuperAdmin === true,
    mustChangePassword: user.mustChangePassword === true,
  };
}

export async function getAdminSettings(_req: Request, res: Response): Promise<void> {
  try {
    const user = await User.findById(_req.auth!.userId)
      .select('name email createdAt isSuperAdmin mustChangePassword')
      .lean();
    if (!user) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }

    res.json({
      success: true,
      data: {
        profile: publicAdmin(user),
        system: {
          applicationName: 'Medical Billing Claim Denial Appeal Agent',
          environment: process.env.NODE_ENV === 'production' ? 'Production' : 'Development',
          apiStatus: 'Operational',
          databaseStatus: 'Connected',
          aiAnalysisIngestionConfigured:
            typeof process.env.AI_ANALYSIS_INGESTION_SECRET === 'string' &&
            process.env.AI_ANALYSIS_INGESTION_SECRET.length >= 32,
          passwordPolicy: 'At least 8 characters; no more than 72 UTF-8 bytes.',
        },
      },
    });
  } catch (error) {
    console.error('Loading admin settings failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load admin settings.' });
  }
}

export async function updateAdminProfile(req: Request, res: Response): Promise<void> {
  const body = requestBody(req);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';

  if (name.length < 2 || name.length > 100) {
    res.status(400).json({ success: false, error: 'Name must be between 2 and 100 characters.' });
    return;
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    return;
  }
  if (!currentPassword || Buffer.byteLength(currentPassword, 'utf8') > BCRYPT_MAX_BYTES) {
    res.status(400).json({ success: false, error: 'Enter your current password to confirm profile changes.' });
    return;
  }

  try {
    const user = await User.findById(req.auth!.userId).select('+password');
    if (!user) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      res.status(401).json({ success: false, error: 'Current password is incorrect.' });
      return;
    }
    const existing = await User.exists({ email, _id: { $ne: user._id } })
      .collation({ locale: 'en', strength: 2 });
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email already exists.' });
      return;
    }

    user.name = name;
    user.email = email;
    await user.save();
    res.json({ success: true, data: { profile: publicAdmin(user) } });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      res.status(409).json({ success: false, error: 'An account with this email already exists.' });
      return;
    }
    console.error('Updating admin profile failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update admin profile.' });
  }
}

export async function changeAdminPassword(req: Request, res: Response): Promise<void> {
  const body = requestBody(req);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!currentPassword || Buffer.byteLength(currentPassword, 'utf8') > BCRYPT_MAX_BYTES) {
    res.status(400).json({ success: false, error: 'Enter your current password.' });
    return;
  }
  if (
    newPassword.length < PASSWORD_MIN_LENGTH ||
    Buffer.byteLength(newPassword, 'utf8') > BCRYPT_MAX_BYTES
  ) {
    res.status(400).json({
      success: false,
      error: 'New password must be at least 8 characters and no more than 72 bytes.',
    });
    return;
  }

  try {
    const user = await User.findById(req.auth!.userId).select('+password +tokenVersion');
    if (!user) {
      res.status(404).json({ success: false, error: 'Administrator account not found.' });
      return;
    }
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      res.status(401).json({ success: false, error: 'Current password is incorrect.' });
      return;
    }
    if (await bcrypt.compare(newPassword, user.password)) {
      res.status(400).json({ success: false, error: 'New password must be different from the current password.' });
      return;
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    user.mustChangePassword = false;
    await user.save();
    res.json({
      success: true,
      data: {
        message: 'Password changed. Other administrator sessions have been revoked.',
        token: signAuthToken({
          userId: String(user._id),
          role: 'admin',
          tokenVersion: user.tokenVersion,
        }),
      },
    });
  } catch (error) {
    console.error('Changing admin password failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to change admin password.' });
  }
}
