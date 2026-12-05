import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import AdminActivityLog from '../models/AdminActivityLog';
import AdminNotificationRead from '../models/AdminNotificationRead';
import AppealLetter from '../models/AppealLetter';
import Claim from '../models/Claims';
import User from '../models/User';

type NotificationType = 'user_registration' | 'claim_submission' | 'appeal_update';

interface NotificationEvent {
  id: string;
  type: NotificationType;
  title: string;
  description: string;
  href: string;
  createdAt: Date;
}

interface ClaimNotificationRow {
  claimId: mongoose.Types.ObjectId;
  claimNumber: string;
  insuranceProvider: string;
  eventId: string;
  createdAt: Date;
}

interface AppealNotificationRow {
  appealId: mongoose.Types.ObjectId;
  eventId: string;
  action: string;
  createdAt: Date;
}

function parseBoundedInteger(value: unknown, fallback: number, max: number): number | null {
  if (typeof value === 'undefined') return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : null;
}

async function getRecentNotificationEvents(limit: number): Promise<NotificationEvent[]> {
  const [users, claimEvents, appealEvents] = await Promise.all([
    User.find({ role: 'user' })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .select('createdAt')
      .lean(),
    Claim.aggregate<ClaimNotificationRow>([
      { $unwind: '$activityHistory' },
      {
        $match: {
          'activityHistory.action': 'created',
          'activityHistory._id': { $exists: true },
          'activityHistory.createdAt': { $type: 'date' },
        },
      },
      { $sort: { 'activityHistory.createdAt': -1, _id: -1 } },
      { $limit: limit },
      {
        $project: {
          _id: 0,
          claimId: '$_id',
          claimNumber: 1,
          insuranceProvider: 1,
          eventId: { $toString: '$activityHistory._id' },
          createdAt: '$activityHistory.createdAt',
        },
      },
    ]),
    AppealLetter.aggregate<AppealNotificationRow>([
      { $unwind: '$reviewHistory' },
      {
        $match: {
          'reviewHistory._id': { $exists: true },
          'reviewHistory.createdAt': { $type: 'date' },
          'reviewHistory.action': {
            $in: ['submitted', 'approved', 'changes_requested', 'rejected', 'marked_submitted'],
          },
        },
      },
      { $sort: { 'reviewHistory.createdAt': -1, _id: -1 } },
      { $limit: limit },
      {
        $project: {
          _id: 0,
          appealId: '$_id',
          eventId: { $toString: '$reviewHistory._id' },
          action: '$reviewHistory.action',
          createdAt: '$reviewHistory.createdAt',
        },
      },
    ]),
  ]);

  const userEvents: NotificationEvent[] = users.map((user) => ({
    id: `user:${String(user._id)}`,
    type: 'user_registration',
    title: 'New user registration',
    description: 'A new user account was registered.',
    href: '/admin/users',
    createdAt: user.createdAt,
  }));
  const claimNotifications: NotificationEvent[] = claimEvents.map((event) => ({
    id: `claim:${String(event.claimId)}:${event.eventId}`,
    type: 'claim_submission',
    title: 'New claim submitted',
    description: `${event.claimNumber} · ${event.insuranceProvider}`,
    href: `/admin/claims/${String(event.claimId)}`,
    createdAt: event.createdAt,
  }));
  const appealTitle: Record<string, string> = {
    submitted: 'Appeal submitted for review',
    approved: 'Appeal approved by an administrator',
    changes_requested: 'Changes requested on an appeal',
    rejected: 'Appeal rejected by an administrator',
    marked_submitted: 'Appeal marked submitted to payer',
  };
  const appealNotifications: NotificationEvent[] = appealEvents.map((event) => ({
    id: `appeal:${String(event.appealId)}:${event.eventId}`,
    type: 'appeal_update',
    title: appealTitle[event.action] ?? 'Appeal updated',
    description: 'An appeal letter status changed.',
    href: `/admin/appeals/${String(event.appealId)}`,
    createdAt: event.createdAt,
  }));

  return [...userEvents, ...claimNotifications, ...appealNotifications]
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    .slice(0, limit);
}

export async function getAdminNotifications(req: Request, res: Response): Promise<void> {
  const limit = parseBoundedInteger(req.query.limit, 30, 100);
  if (limit === null) {
    res.status(400).json({ success: false, error: 'Notification limit must be between 1 and 100.' });
    return;
  }
  try {
    const notifications = await getRecentNotificationEvents(limit);
    const readRows = notifications.length
      ? await AdminNotificationRead.find({
          adminId: req.auth!.userId,
          notificationKey: { $in: [...notifications.map((notification) => notification.id), '*'] },
        }).select('notificationKey readAt').lean()
      : [];
    const readKeys = new Set(readRows.map((row) => row.notificationKey));
    const readThroughAt = readRows.find((row) => row.notificationKey === '*')?.readAt;
    const data = notifications.map((notification) => ({
      ...notification,
      isRead: readKeys.has(notification.id) ||
        (readThroughAt !== undefined && notification.createdAt <= readThroughAt),
    }));
    res.json({
      success: true,
      data: { notifications: data, unreadCount: data.filter((notification) => !notification.isRead).length },
    });
  } catch (error) {
    console.error('Loading admin notifications failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load admin notifications.' });
  }
}

export async function markAdminNotificationRead(req: Request, res: Response): Promise<void> {
  const notificationKey = req.params.notificationId;
  if (!/^(user|claim|appeal):[a-f\d]{24}(:[a-f\d]{24})?$/.test(notificationKey)) {
    res.status(400).json({ success: false, error: 'Notification ID is invalid.' });
    return;
  }
  try {
    const events = await getRecentNotificationEvents(100);
    if (!events.some((event) => event.id === notificationKey)) {
      res.status(404).json({ success: false, error: 'Notification not found.' });
      return;
    }
    await AdminNotificationRead.updateOne(
      { adminId: req.auth!.userId, notificationKey },
      { $setOnInsert: { adminId: req.auth!.userId, notificationKey, readAt: new Date() } },
      { upsert: true },
    );
    res.json({ success: true, data: { id: notificationKey, isRead: true } });
  } catch (error) {
    console.error('Marking admin notification read failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to mark notification as read.' });
  }
}

export async function markAllAdminNotificationsRead(req: Request, res: Response): Promise<void> {
  try {
    const notifications = await getRecentNotificationEvents(100);
    const adminId = req.auth!.userId;
    await AdminNotificationRead.updateOne(
      { adminId, notificationKey: '*' },
      { $set: { readAt: new Date() }, $setOnInsert: { adminId, notificationKey: '*' } },
      { upsert: true },
    );
    res.json({ success: true, data: { markedRead: notifications.length } });
  } catch (error) {
    console.error('Marking all admin notifications read failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to mark notifications as read.' });
  }
}

export async function getAdminActivityLogs(req: Request, res: Response): Promise<void> {
  const page = parseBoundedInteger(req.query.page, 1, Number.MAX_SAFE_INTEGER);
  const limit = parseBoundedInteger(req.query.limit, 20, 100);
  if (page === null || limit === null || !Number.isSafeInteger((page - 1) * limit)) {
    res.status(400).json({ success: false, error: 'Page must be positive and limit must be between 1 and 100.' });
    return;
  }

  try {
    const [logs, total] = await Promise.all([
      AdminActivityLog.find()
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AdminActivityLog.countDocuments(),
    ]);
    const actors = logs.length
      ? await User.find({ _id: { $in: logs.map((log) => log.actorId) } }).select('name').lean()
      : [];
    const actorNames = new Map(actors.map((actor) => [String(actor._id), actor.name]));
    res.json({
      success: true,
      data: logs.map((log) => ({
        id: String(log._id),
        actorName: actorNames.get(String(log.actorId)) ?? 'Former administrator',
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        entityLabel: log.entityLabel,
        summary: log.summary,
        createdAt: log.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Loading admin activity logs failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load admin activity logs.' });
  }
}
