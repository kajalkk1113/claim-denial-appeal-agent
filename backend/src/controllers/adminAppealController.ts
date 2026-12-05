import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import AppealLetter, {
  APPEAL_STATUSES,
  type AppealHistoryAction,
  type AppealStatus,
  type IAppealLetter,
} from '../models/AppealLetter';
import Claim, { type IClaim } from '../models/Claims';
import User from '../models/User';
import { auditWriteFailure, recordAdminActivity, AdminActivityLogError } from '../utils/adminActivity';

type ReviewDecision = 'approve' | 'request_changes' | 'reject';

function isValidId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

function requestBody(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
}

function claimSummary(claim: IClaim | null) {
  if (!claim) return null;
  return {
    id: String(claim._id),
    claimNumber: claim.claimNumber,
    patientName: claim.patientName,
    patientId: claim.patientId,
    providerName: claim.providerName,
    insuranceProvider: claim.insuranceProvider,
    denialCode: claim.denialCode,
    denialReason: claim.denialReason,
    claimAmount: claim.claimAmount,
    deniedAmount: claim.deniedAmount,
    status: claim.status,
  };
}

async function adminAppealDetails(appeal: IAppealLetter) {
  const [claim, owner, actors] = await Promise.all([
    Claim.findById(appeal.claimId).select(
      'claimNumber patientName patientId providerName insuranceProvider denialCode denialReason claimAmount deniedAmount status',
    ),
    User.findById(appeal.createdBy).select('name email'),
    appeal.reviewHistory.length
      ? User.find({ _id: { $in: appeal.reviewHistory.map((entry) => entry.performedBy) } }).select('name').lean()
      : Promise.resolve([]),
  ]);
  const actorNames = new Map(actors.map((actor) => [String(actor._id), actor.name]));

  return {
    _id: String(appeal._id),
    title: appeal.title,
    content: appeal.content,
    status: appeal.status,
    reviewerNote: appeal.reviewerNote,
    claim: claimSummary(claim),
    owner: owner ? { id: String(owner._id), name: owner.name, email: owner.email } : null,
    createdAt: appeal.createdAt,
    updatedAt: appeal.updatedAt,
    reviewHistory: appeal.reviewHistory.map((entry) => ({
      id: entry._id ? String(entry._id) : '',
      action: entry.action,
      actorRole: entry.actorRole,
      actorName: actorNames.get(String(entry.performedBy))
        ?? (entry.actorRole === 'admin' ? 'Administrator' : 'Former user'),
      note: entry.note,
      createdAt: entry.createdAt,
    })),
  };
}

export async function listAdminAppeals(req: Request, res: Response): Promise<void> {
  const pageValue = req.query.page ?? '1';
  const limitValue = req.query.limit ?? '10';
  const searchValue = req.query.search ?? '';
  const statusValue = req.query.status ?? '';
  const sortValue = req.query.sort ?? 'newest';
  const page = typeof pageValue === 'string' && /^\d+$/.test(pageValue) ? Number(pageValue) : NaN;
  const limit = typeof limitValue === 'string' && /^\d+$/.test(limitValue) ? Number(limitValue) : NaN;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, error: 'Page must be positive and limit must be between 1 and 100.' });
    return;
  }
  if (typeof searchValue !== 'string' || typeof statusValue !== 'string') {
    res.status(400).json({ success: false, error: 'Search and status filters must be single values.' });
    return;
  }
  if (typeof sortValue !== 'string' || !['newest', 'oldest'].includes(sortValue)) {
    res.status(400).json({ success: false, error: 'Sort must be newest or oldest.' });
    return;
  }

  const search = searchValue.trim().slice(0, 100);
  const status = statusValue.trim();
  if (status && !APPEAL_STATUSES.includes(status as AppealStatus)) {
    res.status(400).json({ success: false, error: 'Appeal status filter is not supported.' });
    return;
  }

  try {
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchingClaims = await Claim.find({
        $or: [
          { claimNumber: { $regex: escapedSearch, $options: 'i' } },
          { patientName: { $regex: escapedSearch, $options: 'i' } },
          { patientId: { $regex: escapedSearch, $options: 'i' } },
          { insuranceProvider: { $regex: escapedSearch, $options: 'i' } },
        ],
      }).select('_id').lean();
      filter.$or = [
        { title: { $regex: escapedSearch, $options: 'i' } },
        { claimId: { $in: matchingClaims.map((claim) => claim._id) } },
      ];
    }

    const direction = sortValue === 'oldest' ? 1 : -1;
    const [appeals, total] = await Promise.all([
      AppealLetter.find(filter)
        .sort({ updatedAt: direction, _id: direction })
        .skip((page - 1) * limit)
        .limit(limit),
      AppealLetter.countDocuments(filter),
    ]);
    const [claims, owners] = await Promise.all([
      appeals.length
        ? Claim.find({ _id: { $in: appeals.map((appeal) => appeal.claimId) } })
            .select('claimNumber patientName patientId insuranceProvider denialCode status')
            .lean()
        : Promise.resolve([]),
      appeals.length
        ? User.find({ _id: { $in: appeals.map((appeal) => appeal.createdBy) } }).select('name email').lean()
        : Promise.resolve([]),
    ]);
    const claimsById = new Map(claims.map((claim) => [String(claim._id), claim]));
    const ownersById = new Map(owners.map((owner) => [String(owner._id), owner]));

    res.json({
      success: true,
      data: appeals.map((appeal) => {
        const claim = claimsById.get(String(appeal.claimId));
        const owner = ownersById.get(String(appeal.createdBy));
        return {
          _id: String(appeal._id),
          title: appeal.title,
          status: appeal.status,
          claim: claim
            ? {
                id: String(claim._id),
                claimNumber: claim.claimNumber,
                patientName: claim.patientName,
                patientId: claim.patientId,
                insuranceProvider: claim.insuranceProvider,
                denialCode: claim.denialCode,
                status: claim.status,
              }
            : null,
          owner: owner ? { id: String(owner._id), name: owner.name, email: owner.email } : null,
          createdAt: appeal.createdAt,
          updatedAt: appeal.updatedAt,
        };
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Listing admin appeals failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load appeals.' });
  }
}

export async function getAdminAppeal(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Appeal ID is invalid.' });
    return;
  }
  try {
    const appeal = await AppealLetter.findById(req.params.id);
    if (!appeal) {
      res.status(404).json({ success: false, error: 'Appeal not found.' });
      return;
    }
    res.json({ success: true, data: await adminAppealDetails(appeal) });
  } catch (error) {
    console.error('Loading admin appeal failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load appeal details.' });
  }
}

export async function reviewAdminAppeal(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Appeal ID is invalid.' });
    return;
  }
  const body = requestBody(req);
  const decision = body.decision;
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (typeof decision !== 'string' || !['approve', 'request_changes', 'reject'].includes(decision)) {
    res.status(400).json({ success: false, error: 'Review decision must be approve, request_changes, or reject.' });
    return;
  }
  if (typeof body.note !== 'undefined' && typeof body.note !== 'string') {
    res.status(400).json({ success: false, error: 'Review note must be text.' });
    return;
  }
  if (note.length > 2000) {
    res.status(400).json({ success: false, error: 'Review note must be 2,000 characters or fewer.' });
    return;
  }
  if ((decision === 'request_changes' || decision === 'reject') && !note) {
    res.status(400).json({ success: false, error: 'A review note is required for this decision.' });
    return;
  }

  const decisionMap: Record<ReviewDecision, { status: AppealStatus; action: AppealHistoryAction }> = {
    approve: { status: 'Approved', action: 'approved' },
    request_changes: { status: 'Draft', action: 'changes_requested' },
    reject: { status: 'Rejected', action: 'rejected' },
  };
  const selected = decisionMap[decision as ReviewDecision];
  try {
    const appeal = await AppealLetter.findOneAndUpdate(
      { _id: req.params.id, status: 'Pending Review' },
      {
        $set: { status: selected.status, reviewerNote: note },
        $push: {
          reviewHistory: {
            action: selected.action,
            performedBy: new mongoose.Types.ObjectId(req.auth!.userId),
            actorRole: 'admin',
            note,
            createdAt: new Date(),
          },
        },
      },
      { new: true, runValidators: true },
    );
    if (!appeal) {
      const exists = await AppealLetter.exists({ _id: req.params.id });
      res.status(exists ? 409 : 404).json({
        success: false,
        error: exists ? 'This appeal is no longer pending review.' : 'Appeal not found.',
      });
      return;
    }
    await recordAdminActivity({
      actorId: req.auth!.userId,
      action: `appeal_${selected.action}`,
      entityType: 'appeal',
      entityId: String(appeal._id),
      entityLabel: `Appeal ${String(appeal._id).slice(-8)}`,
      summary: `Recorded administrator appeal decision: ${selected.status}.`,
    });
    res.json({ success: true, data: await adminAppealDetails(appeal) });
  } catch (error) {
    if (error instanceof AdminActivityLogError) {
      auditWriteFailure(res);
      return;
    }
    console.error('Reviewing admin appeal failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to save appeal review.' });
  }
}

export async function markAdminAppealSubmitted(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Appeal ID is invalid.' });
    return;
  }
  if (requestBody(req).status !== 'Submitted') {
    res.status(400).json({ success: false, error: 'Appeal status must be Submitted.' });
    return;
  }
  try {
    const appeal = await AppealLetter.findOneAndUpdate(
      { _id: req.params.id, status: 'Approved' },
      {
        $set: { status: 'Submitted' },
        $push: {
          reviewHistory: {
            action: 'marked_submitted',
            performedBy: new mongoose.Types.ObjectId(req.auth!.userId),
            actorRole: 'admin',
            createdAt: new Date(),
          },
        },
      },
      { new: true, runValidators: true },
    );
    if (!appeal) {
      const exists = await AppealLetter.exists({ _id: req.params.id });
      res.status(exists ? 409 : 404).json({
        success: false,
        error: exists ? 'Only approved appeals can be marked as submitted.' : 'Appeal not found.',
      });
      return;
    }
    await recordAdminActivity({
      actorId: req.auth!.userId,
      action: 'appeal_marked_submitted',
      entityType: 'appeal',
      entityId: String(appeal._id),
      entityLabel: `Appeal ${String(appeal._id).slice(-8)}`,
      summary: 'Marked an approved appeal as submitted to the payer.',
    });
    res.json({ success: true, data: await adminAppealDetails(appeal) });
  } catch (error) {
    if (error instanceof AdminActivityLogError) {
      auditWriteFailure(res);
      return;
    }
    console.error('Marking admin appeal submitted failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update appeal status.' });
  }
}
