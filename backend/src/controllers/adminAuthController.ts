import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User';
import { signAuthToken } from '../utils/jwt';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_LOGIN_PASSWORD_MIN_LENGTH = 1;
const BCRYPT_MAX_BYTES = 72;

type AdminLoginReason =
  | 'account_not_found'
  | 'role_not_admin'
  | 'account_inactive'
  | 'password_mismatch'
  | 'account_changed_during_login'
  | 'authenticated';

type AdminLoginDiagnostics = {
  accountFound: boolean;
  accountActive: boolean | null;
  activeFlagExplicitlyTrue: boolean | null;
  roleIsAdmin: boolean | null;
  passwordComparisonSucceeded: boolean | null;
};

function logAdminLoginDiagnostics(
  reason: AdminLoginReason,
  diagnostics: AdminLoginDiagnostics,
): void {
  const log = reason === 'authenticated' ? console.info : console.warn;
  log('[admin-auth] Login diagnostics', { reason, ...diagnostics });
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
      .select('+password +tokenVersion')
      .lean();
    const diagnostics: AdminLoginDiagnostics = {
      accountFound: Boolean(user),
      accountActive: user ? user.isActive !== false : null,
      activeFlagExplicitlyTrue: user ? user.isActive === true : null,
      roleIsAdmin: user ? user.role === 'admin' : null,
      passwordComparisonSucceeded: null,
    };
    if (!user) {
      logAdminLoginDiagnostics('account_not_found', diagnostics);
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }
    if (user.role !== 'admin') {
      logAdminLoginDiagnostics('role_not_admin', diagnostics);
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }
    if (user.isActive === false) {
      logAdminLoginDiagnostics('account_inactive', diagnostics);
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }
    diagnostics.passwordComparisonSucceeded = await bcrypt.compare(password, user.password);
    if (!diagnostics.passwordComparisonSucceeded) {
      logAdminLoginDiagnostics('password_mismatch', diagnostics);
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }

    const loginUpdate = await User.updateOne(
      { _id: user._id, role: 'admin', isActive: { $ne: false } },
      { $set: { lastLoginAt: new Date() } },
    );
    if (loginUpdate.matchedCount !== 1) {
      logAdminLoginDiagnostics('account_changed_during_login', diagnostics);
      res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
      return;
    }

    logAdminLoginDiagnostics('authenticated', diagnostics);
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
