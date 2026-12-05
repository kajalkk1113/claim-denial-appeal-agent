import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import AIAnalysis from '../models/AIAnalysis';
import AppealLetter, { APPEAL_STATUSES, type IAppealLetter } from '../models/AppealLetter';
import Claim, { type IClaim } from '../models/Claims';
import User from '../models/User';
import { validateAppealDraft, validateAppealDraftContent } from '../utils/appealValidation';

const appealableClaimStatuses = ['Denied', 'Appeal Drafted', 'Appealed'];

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
    insuranceProvider: claim.insuranceProvider,
    denialCode: claim.denialCode,
    status: claim.status,
  };
}

function appealSummary(appeal: IAppealLetter, claim: IClaim | null) {
  return {
    _id: String(appeal._id),
    title: appeal.title,
    status: appeal.status,
    reviewerNote: appeal.reviewerNote,
    claim: claimSummary(claim),
    createdAt: appeal.createdAt,
    updatedAt: appeal.updatedAt,
  };
}

async function appealDetails(appeal: IAppealLetter, claim: IClaim | null) {
  const actorIds = appeal.reviewHistory.map((entry) => entry.performedBy);
  const actors = actorIds.length
    ? await User.find({ _id: { $in: actorIds } }).select('name').lean()
    : [];
  const actorNames = new Map(actors.map((actor) => [String(actor._id), actor.name]));

  return {
    ...appealSummary(appeal, claim),
    content: appeal.content,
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

export async function listUserAppeals(req: Request, res: Response): Promise<void> {
  const pageValue = req.query.page ?? '1';
  const limitValue = req.query.limit ?? '10';
  const statusValue = req.query.status ?? '';
  const page = typeof pageValue === 'string' && /^\d+$/.test(pageValue) ? Number(pageValue) : NaN;
  const limit = typeof limitValue === 'string' && /^\d+$/.test(limitValue) ? Number(limitValue) : NaN;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, error: 'Page must be positive and limit must be between 1 and 100.' });
    return;
  }
  if (typeof statusValue !== 'string') {
    res.status(400).json({ success: false, error: 'Status filter must be a single value.' });
    return;
  }
  if (statusValue && !APPEAL_STATUSES.includes(statusValue as (typeof APPEAL_STATUSES)[number])) {
    res.status(400).json({ success: false, error: 'Appeal status filter is not supported.' });
    return;
  }

  const filter: Record<string, unknown> = { createdBy: req.auth!.userId };
  if (statusValue) filter.status = statusValue;
  try {
    const [appeals, total] = await Promise.all([
      AppealLetter.find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      AppealLetter.countDocuments(filter),
    ]);
    const claims = appeals.length
      ? await Claim.find({
          _id: { $in: appeals.map((appeal) => appeal.claimId) },
          createdBy: req.auth!.userId,
        }).select('claimNumber patientName patientId insuranceProvider denialCode status')
      : [];
    const claimsById = new Map(claims.map((claim) => [String(claim._id), claim]));

    res.json({
      success: true,
      data: appeals.map((appeal) => appealSummary(appeal, claimsById.get(String(appeal.claimId)) ?? null)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Listing user appeals failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load appeals.' });
  }
}

export async function createAppealDraft(req: Request, res: Response): Promise<void> {
  const validated = validateAppealDraft(requestBody(req));
  if (!validated.success) {
    res.status(400).json({ success: false, error: validated.error });
    return;
  }

  let claimReserved = false;
  let appealCreated = false;
  try {
    const claim = await Claim.findOneAndUpdate(
      {
        _id: validated.data.claimId,
        createdBy: req.auth!.userId,
        status: { $in: appealableClaimStatuses },
      },
      { $inc: { appealCount: 1 } },
      { new: true },
    );
    if (!claim) {
      const ownedClaim = await Claim.exists({
        _id: validated.data.claimId,
        createdBy: req.auth!.userId,
      });
      res.status(ownedClaim ? 409 : 404).json({
        success: false,
        error: ownedClaim
          ? 'An appeal draft can only be created for a denied or appeal-stage claim.'
          : 'Claim not found in your workspace.',
      });
      return;
    }
    claimReserved = true;

    const appeal = await AppealLetter.create({
      ...validated.data,
      createdBy: req.auth!.userId,
      status: 'Draft',
      reviewHistory: [{
        action: 'created',
        performedBy: new mongoose.Types.ObjectId(req.auth!.userId),
        actorRole: req.auth!.role,
      }],
    });
    appealCreated = true;
    res.status(201).json({ success: true, data: await appealDetails(appeal, claim) });
  } catch (error) {
    if (claimReserved && !appealCreated) {
      try {
        await Claim.updateOne(
          { _id: validated.data.claimId, createdBy: req.auth!.userId, appealCount: { $gt: 0 } },
          { $inc: { appealCount: -1 } },
        );
      } catch {
        console.error('Unable to restore the claim appeal counter after draft creation failed.');
      }
    }
    console.error('Creating appeal draft failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to create appeal draft.' });
  }
}

export async function getUserAppeal(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Appeal ID is invalid.' });
    return;
  }
  try {
    const appeal = await AppealLetter.findOne({ _id: req.params.id, createdBy: req.auth!.userId });
    if (!appeal) {
      res.status(404).json({ success: false, error: 'Appeal not found.' });
      return;
    }
    const claim = await Claim.findOne({ _id: appeal.claimId, createdBy: req.auth!.userId })
      .select('claimNumber patientName patientId insuranceProvider denialCode status');
    res.json({ success: true, data: await appealDetails(appeal, claim) });
  } catch (error) {
    console.error('Loading user appeal failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load appeal details.' });
  }
}

export async function updateAppealDraft(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Appeal ID is invalid.' });
    return;
  }
  const validated = validateAppealDraftContent(requestBody(req));
  if (!validated.success) {
    res.status(400).json({ success: false, error: validated.error });
    return;
  }

  try {
    const appeal = await AppealLetter.findOneAndUpdate(
      { _id: req.params.id, createdBy: req.auth!.userId, status: 'Draft' },
      {
        $set: validated.data,
        $push: {
          reviewHistory: {
            action: 'edited',
            performedBy: new mongoose.Types.ObjectId(req.auth!.userId),
            actorRole: req.auth!.role,
            createdAt: new Date(),
          },
        },
      },
      { new: true, runValidators: true },
    );
    if (!appeal) {
      const exists = await AppealLetter.exists({ _id: req.params.id, createdBy: req.auth!.userId });
      res.status(exists ? 409 : 404).json({
        success: false,
        error: exists ? 'Only draft appeals can be edited.' : 'Appeal not found.',
      });
      return;
    }

    const claim = await Claim.findOne({ _id: appeal.claimId, createdBy: req.auth!.userId })
      .select('claimNumber patientName patientId insuranceProvider denialCode status');
    res.json({ success: true, data: await appealDetails(appeal, claim) });
  } catch (error) {
    console.error('Updating appeal draft failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update appeal draft.' });
  }
}

export async function submitAppealForReview(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Appeal ID is invalid.' });
    return;
  }
  try {
    const draft = await AppealLetter.findOne({
      _id: req.params.id,
      createdBy: req.auth!.userId,
      status: 'Draft',
    }).select('claimId');
    if (!draft) {
      const exists = await AppealLetter.exists({ _id: req.params.id, createdBy: req.auth!.userId });
      res.status(exists ? 409 : 404).json({
        success: false,
        error: exists ? 'Only draft appeals can be submitted for review.' : 'Appeal not found.',
      });
      return;
    }

    const analysisRequiresReview = await AIAnalysis.exists({
      claimId: draft.claimId,
      status: 'completed',
      humanReviewStatus: 'required',
    });
    if (analysisRequiresReview) {
      res.status(409).json({
        success: false,
        error: 'A completed AI analysis for this claim must be reviewed by an administrator before the appeal can be submitted.',
      });
      return;
    }

    const appeal = await AppealLetter.findOneAndUpdate(
      { _id: req.params.id, createdBy: req.auth!.userId, status: 'Draft' },
      {
        $set: { status: 'Pending Review' },
        $push: {
          reviewHistory: {
            action: 'submitted',
            performedBy: new mongoose.Types.ObjectId(req.auth!.userId),
            actorRole: req.auth!.role,
            createdAt: new Date(),
          },
        },
      },
      { new: true, runValidators: true },
    );
    if (!appeal) {
      const exists = await AppealLetter.exists({ _id: req.params.id, createdBy: req.auth!.userId });
      res.status(exists ? 409 : 404).json({
        success: false,
        error: exists ? 'Only draft appeals can be submitted for review.' : 'Appeal not found.',
      });
      return;
    }

    const claim = await Claim.findOne({ _id: appeal.claimId, createdBy: req.auth!.userId })
      .select('claimNumber patientName patientId insuranceProvider denialCode status');
    res.json({ success: true, data: await appealDetails(appeal, claim) });
  } catch (error) {
    console.error('Submitting appeal for review failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to submit appeal for review.' });
  }
}
