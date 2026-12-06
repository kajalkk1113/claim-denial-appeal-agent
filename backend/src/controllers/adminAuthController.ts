import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User';
import { signAuthToken } from '../utils/jwt';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_LOGIN_PASSWORD_MIN_LENGTH = 1;
const BCRYPT_MAX_BYTES = 72;

type AdminLoginRejectionReason =
  | 'account_not_found'
  | 'role_not_admin'
  | 'account_inactive'
  | 'password_mismatch'
  | 'account_changed_during_login';

function logAdminLoginRejection(reason: AdminLoginRejectionReason): void {
  console.warn('[admin-auth] Login rejected', { reason });
}

function publicAdmin(user: {
  _id: unknown;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  mustChangePassword: boolean;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: 'admin' as const,
    isSuperAdmin: user.isSuperAdmin === true,
    mustChangePassword: user.mustChangePassword === true,
  };
}

export async function adminLogin(req: Request, res: Response): Promise<void> {
  const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (
    !EMAIL_PATTERN.test(email) ||
    email.length > 254 ||
    password.length < ADMIN_LOGIN_PASSWORD_MIN_LENGTH ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES
  ) {
    res.status(400).json({ success: false, error: 'Enter a valid email address and password.' });
    return;
  }

  try {
    const user = await User.findOne({ email })
      .collation({ locale: 'en', strength: 2 })
      .select('+password +tokenVersion');
    if (!user) {
      logAdminLoginRejection('account_not_found');
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }
    if (user.role !== 'admin') {
      logAdminLoginRejection('role_not_admin');
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }
    if (user.isActive === false) {
      logAdminLoginRejection('account_inactive');
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }
    if (!(await bcrypt.compare(password, user.password))) {
      logAdminLoginRejection('password_mismatch');
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }

    const loginUpdate = await User.updateOne(
      { _id: user._id, role: 'admin', isActive: { $ne: false } },
      { $set: { lastLoginAt: new Date() } },
    );
    if (loginUpdate.matchedCount !== 1) {
      logAdminLoginRejection('account_changed_during_login');
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }

    res.json({
      success: true,
      data: {
        user: publicAdmin(user),
        token: signAuthToken({
          userId: String(user._id),
          role: 'admin',
          tokenVersion: user.tokenVersion ?? 0,
        }),
      },
    });
  } catch (error) {
    console.error('Admin login failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to sign in.' });
  }
}

export async function adminLogout(req: Request, res: Response): Promise<void> {
  try {
    const user = await User.findByIdAndUpdate(
      req.auth!.userId,
      { $inc: { tokenVersion: 1 } },
      { new: true },
    ).select('_id');
    if (!user) {
      res.status(401).json({ success: false, error: 'Account no longer exists.' });
      return;
    }
    res.json({ success: true, data: { message: 'Admin session revoked.' } });
  } catch (error) {
    console.error('Admin logout failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to revoke the admin session.' });
  }
}
