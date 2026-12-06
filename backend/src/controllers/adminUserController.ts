import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import Claim from '../models/Claims';
import User, { type IUser } from '../models/User';
import { auditWriteFailure, recordAdminActivity, AdminActivityLogError } from '../utils/adminActivity';

type UserRole = 'user' | 'admin';
type UserStatus = 'active' | 'inactive';

function publicUser(user: Pick<IUser, '_id' | 'name' | 'email' | 'role' | 'isActive' | 'createdAt'>, claimsCount: number) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive !== false,
    createdAt: user.createdAt,
    claimsCount,
  };
}

function validId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

function isAdminSelf(req: Request, id: string): boolean {
  return req.auth?.userId === id;
}

export async function listAdminUsers(req: Request, res: Response): Promise<void> {
  const page = Number.parseInt(String(req.query.page ?? '1'), 10);
  const limit = Number.parseInt(String(req.query.limit ?? '10'), 10);
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const role = typeof req.query.role === 'string' ? req.query.role : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const direction = req.query.sort === 'oldest' ? 1 : -1;

  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, error: 'Page must be positive and limit must be between 1 and 100.' });
    return;
  }
  if (role && role !== 'user' && role !== 'admin') {
    res.status(400).json({ success: false, error: 'Role filter is not supported.' });
    return;
  }
  if (status && status !== 'active' && status !== 'inactive') {
    res.status(400).json({ success: false, error: 'Status filter is not supported.' });
    return;
  }

  const filter: Record<string, unknown> = {};
  if (role) filter.role = role as UserRole;
  if (status === 'active') filter.isActive = { $ne: false };
  if (status === 'inactive') filter.isActive = false;
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escapedSearch, $options: 'i' } },
      { email: { $regex: escapedSearch, $options: 'i' } },
    ];
  }

  try {
    const [users, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: direction, _id: direction })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('name email role isActive createdAt')
        .lean(),
      User.countDocuments(filter),
    ]);
    const userIds = users.map((user) => user._id);
    const claimCounts = userIds.length
      ? await Claim.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
          { $match: { createdBy: { $in: userIds } } },
          { $group: { _id: '$createdBy', count: { $sum: 1 } } },
        ])
      : [];
    const countsByUser = new Map(claimCounts.map((item) => [String(item._id), item.count]));

    res.json({
      success: true,
      data: users.map((user) => publicUser(user, countsByUser.get(String(user._id)) ?? 0)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Listing admin users failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load users.' });
  }
}

export async function getAdminUser(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'User ID is invalid.' });
    return;
  }
  try {
    const user = await User.findById(req.params.id)
      .select('name email role isActive createdAt')
      .lean();
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found.' });
      return;
    }
    const claimsCount = await Claim.countDocuments({ createdBy: user._id });
    res.json({ success: true, data: publicUser(user, claimsCount) });
  } catch (error) {
    console.error('Loading admin user failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load user details.' });
  }
}

export async function updateAdminUserStatus(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'User ID is invalid.' });
    return;
  }
  if (typeof req.body?.isActive !== 'boolean') {
    res.status(400).json({ success: false, error: 'isActive must be a boolean.' });
    return;
  }
  if (isAdminSelf(req, req.params.id)) {
    res.status(403).json({ success: false, error: 'You cannot deactivate your own administrator account.' });
    return;
  }

  try {
    const previousUser = await User.findOne({ _id: req.params.id, role: 'user' }).select('isActive');
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'user' },
      { $set: { isActive: req.body.isActive }, $inc: { tokenVersion: 1 } },
      { new: true, runValidators: true },
    )
      .select('name email role isActive createdAt')
      .lean();
    if (!user) {
      const exists = await User.exists({ _id: req.params.id });
      res.status(exists ? 403 : 404).json({
        success: false,
        error: exists ? 'Administrator accounts cannot be changed here.' : 'User not found.',
      });
      return;
    }
    const claimsCount = await Claim.countDocuments({ createdBy: user._id });
    if (previousUser && (previousUser.isActive !== false) !== req.body.isActive) {
      await recordAdminActivity({
        actorId: req.auth!.userId,
        action: req.body.isActive ? 'user_activated' : 'user_deactivated',
        entityType: 'user',
        entityId: String(user._id),
        entityLabel: `User ${String(user._id).slice(-8)}`,
        summary: req.body.isActive ? 'Activated a user account.' : 'Deactivated a user account.',
      });
    }
    res.json({ success: true, data: publicUser(user, claimsCount) });
  } catch (error) {
    if (error instanceof AdminActivityLogError) {
      auditWriteFailure(res);
      return;
    }
    console.error('Updating admin user status failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update user status.' });
  }
}

export async function deleteAdminUser(req: Request, res: Response): Promise<void> {
  if (!validId(req.params.id)) {
    res.status(400).json({ success: false, error: 'User ID is invalid.' });
    return;
  }
  if (isAdminSelf(req, req.params.id)) {
    res.status(403).json({ success: false, error: 'You cannot delete your own administrator account.' });
    return;
  }

  try {
    const user = await User.findOne({ _id: req.params.id, role: 'user' }).select('_id');
    if (!user) {
      const exists = await User.exists({ _id: req.params.id });
      res.status(exists ? 403 : 404).json({
        success: false,
        error: exists ? 'Administrator accounts cannot be deleted here.' : 'User not found.',
      });
      return;
    }

    const claimsCount = await Claim.countDocuments({ createdBy: user._id });
    if (claimsCount > 0) {
      res.status(409).json({
        success: false,
        error: 'Users with claims cannot be deleted. Deactivate the account instead to retain its claim records.',
      });
      return;
    }

    const deletion = await User.deleteOne({ _id: user._id, role: 'user' });
    if (deletion.deletedCount !== 1) {
      res.status(409).json({ success: false, error: 'The user account changed before it could be deleted. Refresh and try again.' });
      return;
    }
    await recordAdminActivity({
      actorId: req.auth!.userId,
      action: 'user_deleted',
      entityType: 'user',
      entityId: String(user._id),
      entityLabel: `User ${String(user._id).slice(-8)}`,
      summary: 'Deleted a user account with no claim records.',
    });
    res.json({ success: true, data: { id: String(user._id) } });
  } catch (error) {
    if (error instanceof AdminActivityLogError) {
      auditWriteFailure(res);
      return;
    }
    console.error('Deleting admin user failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to delete user.' });
  }
}
