import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import User from '../models/User';
import { verifyAuthToken } from '../utils/jwt';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        role: 'user' | 'admin';
        isSuperAdmin: boolean;
        mustChangePassword: boolean;
      };
    }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authorization = req.header('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }

  let payload: ReturnType<typeof verifyAuthToken>;
  try {
    payload = verifyAuthToken(authorization.slice(7));
  } catch {
    res.status(401).json({ success: false, error: 'Invalid or expired authentication token.' });
    return;
  }

  if (!mongoose.isValidObjectId(payload.userId)) {
    res.status(401).json({ success: false, error: 'Invalid authentication token.' });
    return;
  }

  try {
    const user = await User.findById(payload.userId)
      .select('role isActive isSuperAdmin mustChangePassword +tokenVersion')
      .lean();
    if (
      !user ||
      user.isActive === false ||
      payload.tokenVersion !== (user.tokenVersion ?? 0)
    ) {
      res.status(401).json({ success: false, error: 'Invalid or expired authentication token.' });
      return;
    }

    req.auth = {
      userId: String(user._id),
      role: user.role,
      isSuperAdmin: user.isSuperAdmin === true,
      mustChangePassword: user.mustChangePassword === true,
    };
    next();
  } catch (error) {
    next(error);
  }
}

function verifyAdminRole(req: Request, res: Response): boolean {
  if (req.auth?.role !== 'admin') {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return false;
  }
  return true;
}

export function requireAdminRole(req: Request, res: Response, next: NextFunction): void {
  if (!verifyAdminRole(req, res)) return;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!verifyAdminRole(req, res)) return;
  if (req.auth?.mustChangePassword) {
    res.status(403).json({
      success: false,
      error: 'Change your password before using administrator features.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
    return;
  }
  next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!verifyAdminRole(req, res)) return;
  if (req.auth?.isSuperAdmin !== true) {
    res.status(403).json({ success: false, error: 'Super Admin access required.' });
    return;
  }
  next();
}
