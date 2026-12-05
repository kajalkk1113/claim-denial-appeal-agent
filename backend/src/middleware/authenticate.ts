import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import User from '../models/User';
import { verifyAuthToken } from '../utils/jwt';

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; role: 'user' | 'admin' };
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
      .select('role isActive +tokenVersion')
      .lean();
    if (
      !user ||
      user.isActive === false ||
      payload.tokenVersion !== (user.tokenVersion ?? 0)
    ) {
      res.status(401).json({ success: false, error: 'Invalid or expired authentication token.' });
      return;
    }

    req.auth = { userId: String(user._id), role: user.role };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.auth?.role !== 'admin') {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return;
  }
  next();
}
