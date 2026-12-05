import { access } from 'node:fs/promises';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import Claim, { type IClaim, type IUploadedDocument } from '../models/Claims';
import User from '../models/User';
import { CLAIM_STATUSES, type ClaimStatus } from '../utils/claimValidation';
import { getClaimDocumentPath } from '../utils/claimUpload';
import { auditWriteFailure, recordAdminActivity, AdminActivityLogError } from '../utils/adminActivity';

function isValidClaimId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

function requestBody(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
}

function publicDocument(document?: IUploadedDocument) {
  if (!document) return undefined;
  return {
    originalName: document.originalName,
    mimeType: document.mimeType,
    size: document.size,
  };
}

async function claimDetails(claim: IClaim) {
  const activityUserIds = claim.activityHistory.map((activity) => activity.performedBy);
  const [owner, actors] = await Promise.all([
    User.findById(claim.createdBy).select('name email').lean(),
    activityUserIds.length
      ? User.find({ _id: { $in: activityUserIds } }).select('name').lean()
      : Promise.resolve([]),
  ]);
  const actorNames = new Map(actors.map((actor) => [String(actor._id), actor.name]));

  return {
    _id: String(claim._id),
    claimNumber: claim.claimNumber,
    patientName: claim.patientName,
    patientId: claim.patientId,
    providerName: claim.providerName,
    insuranceProvider: claim.insuranceProvider,
    policyNumber: claim.policyNumber,
    serviceDate: claim.serviceDate,
    submissionDate: claim.submissionDate,
    appealDate: claim.appealDate ?? null,
    recoveryDate: claim.recoveryDate ?? null,
    recoveryAmount: claim.recoveryAmount ?? null,
    claimAmount: claim.claimAmount,
    deniedAmount: claim.deniedAmount,
    denialCode: claim.denialCode,
    denialReason: claim.denialReason,
    diagnosisCode: claim.diagnosisCode,
    status: claim.status,
    uploadedDocument: publicDocument(claim.uploadedDocument),
    createdBy: owner
      ? { id: String(owner._id), name: owner.name, email: owner.email }
      : null,
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
    activityHistory: claim.activityHistory.map((activity) => ({
      id: activity._id ? String(activity._id) : '',
      action: activity.action,
      fromStatus: activity.fromStatus,
      toStatus: activity.toStatus,
      actorRole: activity.actorRole,
      actorName: actorNames.get(String(activity.performedBy))
        ?? (activity.actorRole === 'admin' ? 'Administrator' : 'Former user'),
      createdAt: activity.createdAt,
    })),
  };
}

export async function listAdminClaims(req: Request, res: Response): Promise<void> {
  const pageValue = req.query.page ?? '1';
  const limitValue = req.query.limit ?? '10';
  const searchValue = req.query.search ?? '';
  const statusValue = req.query.status ?? '';
  const sortValue = req.query.sort ?? 'newest';
  const page = typeof pageValue === 'string' && /^\d+$/.test(pageValue) ? Number(pageValue) : NaN;
  const limit = typeof limitValue === 'string' && /^\d+$/.test(limitValue) ? Number(limitValue) : NaN;

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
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
  if (status && !CLAIM_STATUSES.includes(status as ClaimStatus)) {
    res.status(400).json({ success: false, error: 'Status filter is not supported.' });
    return;
  }
  const direction = sortValue === 'oldest' ? 1 : -1;

  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { claimNumber: { $regex: escapedSearch, $options: 'i' } },
      { patientId: { $regex: escapedSearch, $options: 'i' } },
      { patientName: { $regex: escapedSearch, $options: 'i' } },
      { insuranceProvider: { $regex: escapedSearch, $options: 'i' } },
    ];
  }

  try {
    const [claims, total] = await Promise.all([
      Claim.find(filter)
        .sort({ submissionDate: direction, _id: direction })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('claimNumber patientName patientId providerName insuranceProvider claimAmount deniedAmount denialCode status submissionDate appealDate recoveryDate recoveryAmount uploadedDocument createdBy createdAt updatedAt')
        .lean(),
      Claim.countDocuments(filter),
    ]);
    const owners = claims.length
      ? await User.find({ _id: { $in: claims.map((claim) => claim.createdBy) } })
          .select('name email')
          .lean()
      : [];
    const ownersById = new Map(owners.map((owner) => [String(owner._id), owner]));

    res.json({
      success: true,
      data: claims.map((claim) => {
        const owner = ownersById.get(String(claim.createdBy));
        return {
          _id: String(claim._id),
          claimNumber: claim.claimNumber,
          patientName: claim.patientName,
          patientId: claim.patientId,
          providerName: claim.providerName,
          insuranceProvider: claim.insuranceProvider,
          claimAmount: claim.claimAmount,
          deniedAmount: claim.deniedAmount,
          denialCode: claim.denialCode,
          status: claim.status,
          submissionDate: claim.submissionDate,
          appealDate: claim.appealDate ?? null,
          recoveryDate: claim.recoveryDate ?? null,
          recoveryAmount: claim.recoveryAmount ?? null,
          uploadedDocument: publicDocument(claim.uploadedDocument),
          createdBy: owner
            ? { id: String(owner._id), name: owner.name, email: owner.email }
            : null,
          createdAt: claim.createdAt,
          updatedAt: claim.updatedAt,
        };
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Listing admin claims failed:', error);
    res.status(500).json({ success: false, error: 'Unable to load claims.' });
  }
}

export async function getAdminClaim(req: Request, res: Response): Promise<void> {
  if (!isValidClaimId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Claim ID is invalid.' });
    return;
  }
  try {
    const claim = await Claim.findById(req.params.id);
    if (!claim) {
      res.status(404).json({ success: false, error: 'Claim not found.' });
      return;
    }
    res.json({ success: true, data: await claimDetails(claim) });
  } catch (error) {
    console.error('Loading admin claim failed:', error);
    res.status(500).json({ success: false, error: 'Unable to load claim details.' });
  }
}

export async function updateAdminClaimStatus(req: Request, res: Response): Promise<void> {
  if (!isValidClaimId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Claim ID is invalid.' });
    return;
  }
  const body = requestBody(req);
  const status = body.status;
  if (typeof status !== 'string' || !CLAIM_STATUSES.includes(status as ClaimStatus)) {
    res.status(400).json({ success: false, error: 'A supported claim status is required.' });
    return;
  }

  let appealDate: Date | undefined;
  const appealDateProvided = Object.prototype.hasOwnProperty.call(body, 'appealDate');
  if (appealDateProvided && body.appealDate !== null && body.appealDate !== '') {
    if (typeof body.appealDate !== 'string' || Number.isNaN(new Date(body.appealDate).getTime())) {
      res.status(400).json({ success: false, error: 'Appeal date must be a valid date or empty.' });
      return;
    }
    appealDate = new Date(body.appealDate);
  }

  let recoveryDate: Date | undefined;
  const recoveryDateProvided = Object.prototype.hasOwnProperty.call(body, 'recoveryDate');
  if (recoveryDateProvided && body.recoveryDate !== null && body.recoveryDate !== '') {
    if (typeof body.recoveryDate !== 'string' || Number.isNaN(new Date(body.recoveryDate).getTime())) {
      res.status(400).json({ success: false, error: 'Recovery date must be a valid date or empty.' });
      return;
    }
    recoveryDate = new Date(body.recoveryDate);
  }
  let recoveryAmount: number | undefined;
  const recoveryAmountProvided = Object.prototype.hasOwnProperty.call(body, 'recoveryAmount');
  if (recoveryAmountProvided && body.recoveryAmount !== null && body.recoveryAmount !== '') {
    if (
      (typeof body.recoveryAmount !== 'number' && typeof body.recoveryAmount !== 'string') ||
      !String(body.recoveryAmount).trim() ||
      !Number.isFinite(Number(body.recoveryAmount)) ||
      Number(body.recoveryAmount) < 0
    ) {
      res.status(400).json({ success: false, error: 'Recovery amount must be a valid non-negative number or empty.' });
      return;
    }
    recoveryAmount = Number(body.recoveryAmount);
  }
  if ((recoveryDateProvided || recoveryAmountProvided) && status !== 'Recovered') {
    res.status(400).json({ success: false, error: 'Recovery details can only be updated for a recovered claim.' });
    return;
  }

  try {
    const claim = await Claim.findById(req.params.id);
    if (!claim) {
      res.status(404).json({ success: false, error: 'Claim not found.' });
      return;
    }

    const statusChanged = claim.status !== status;
    const nextAppealDate = appealDateProvided ? appealDate : claim.appealDate;
    const appealDateChanged =
      (claim.appealDate?.getTime() ?? null) !== (nextAppealDate?.getTime() ?? null);
    const nextRecoveryDate = recoveryDateProvided ? recoveryDate : claim.recoveryDate;
    const nextRecoveryAmount = recoveryAmountProvided ? recoveryAmount : claim.recoveryAmount;
    const recoveryDetailsChanged =
      (claim.recoveryDate?.getTime() ?? null) !== (nextRecoveryDate?.getTime() ?? null) ||
      (claim.recoveryAmount ?? null) !== (nextRecoveryAmount ?? null);

    if (statusChanged || appealDateChanged || recoveryDetailsChanged) {
      const previousStatus = claim.status;
      claim.status = status as ClaimStatus;
      if (appealDateProvided) claim.appealDate = appealDate;
      if (recoveryDateProvided) claim.recoveryDate = recoveryDate;
      if (recoveryAmountProvided) claim.recoveryAmount = recoveryAmount;
      claim.activityHistory.push({
        action: statusChanged ? 'status_changed' : 'updated',
        ...(statusChanged ? { fromStatus: previousStatus } : {}),
        toStatus: claim.status,
        performedBy: new mongoose.Types.ObjectId(req.auth!.userId),
        actorRole: 'admin',
      });
      await claim.save();
      await recordAdminActivity({
        actorId: req.auth!.userId,
        action: statusChanged ? 'claim_status_updated' : 'claim_review_updated',
        entityType: 'claim',
        entityId: String(claim._id),
        entityLabel: `Claim ${claim.claimNumber}`,
        summary: statusChanged
          ? `Changed claim status from ${previousStatus} to ${claim.status}.`
          : recoveryDetailsChanged
            ? 'Updated recorded claim recovery details.'
            : 'Updated the claim appeal date.',
      });
    }

    res.json({ success: true, data: await claimDetails(claim) });
  } catch (error) {
    if (error instanceof AdminActivityLogError) {
      auditWriteFailure(res);
      return;
    }
    console.error('Updating admin claim status failed:', error);
    res.status(500).json({ success: false, error: 'Unable to update claim status.' });
  }
}

export async function getAdminClaimDocument(req: Request, res: Response): Promise<void> {
  if (!isValidClaimId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Claim ID is invalid.' });
    return;
  }
  try {
    const claim = await Claim.findById(req.params.id, { uploadedDocument: 1 }).lean();
    if (!claim?.uploadedDocument) {
      res.status(404).json({ success: false, error: 'No document is attached to this claim.' });
      return;
    }
    const filePath = getClaimDocumentPath(claim.uploadedDocument.storedName);
    try {
      await access(filePath);
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        res.status(404).json({ success: false, error: 'The claim document is no longer available.' });
        return;
      }
      throw error;
    }
    res.type('application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(filePath);
  } catch (error) {
    console.error('Loading admin claim document failed:', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: 'Unable to load claim document.' });
    }
  }
}
