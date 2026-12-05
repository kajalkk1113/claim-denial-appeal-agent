import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import AIAnalysis, { AI_ANALYSIS_STATUSES, type AIAnalysisStatus } from '../models/AIAnalysis';
import Claim from '../models/Claims';
import User from '../models/User';
import { validateAIAnalysisInput } from '../utils/aiAnalysisValidation';
import { auditWriteFailure, recordAdminActivity, AdminActivityLogError } from '../utils/adminActivity';

function isValidId(id: string): boolean {
  return mongoose.isValidObjectId(id);
}

function requestBody(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
}

async function adminAnalysisDetails(analysis: InstanceType<typeof AIAnalysis>) {
  const [claim, owner, reviewer] = await Promise.all([
    Claim.findById(analysis.claimId).select(
      'claimNumber patientName patientId providerName insuranceProvider denialCode denialReason status',
    ),
    User.findById(analysis.createdBy).select('name email'),
    analysis.humanReviewedBy
      ? User.findById(analysis.humanReviewedBy).select('name')
      : Promise.resolve(null),
  ]);
  return {
    _id: String(analysis._id),
    sourceId: analysis.sourceId,
    provider: analysis.provider,
    model: analysis.modelName,
    status: analysis.status,
    denialCode: analysis.denialCode,
    denialExplanation: analysis.denialExplanation,
    recommendations: analysis.recommendations,
    missingDocuments: analysis.missingDocuments,
    humanReviewStatus: analysis.humanReviewStatus,
    humanReviewedBy: reviewer ? { id: String(reviewer._id), name: reviewer.name } : null,
    humanReviewedAt: analysis.humanReviewedAt,
    reviewNote: analysis.reviewNote,
    claim: claim ? {
      id: String(claim._id),
      claimNumber: claim.claimNumber,
      patientName: claim.patientName,
      patientId: claim.patientId,
      providerName: claim.providerName,
      insuranceProvider: claim.insuranceProvider,
      denialCode: claim.denialCode,
      denialReason: claim.denialReason,
      status: claim.status,
    } : null,
    owner: owner ? { id: String(owner._id), name: owner.name, email: owner.email } : null,
    createdAt: analysis.createdAt,
    updatedAt: analysis.updatedAt,
  };
}

export async function listAdminAIAnalyses(req: Request, res: Response): Promise<void> {
  const pageValue = req.query.page ?? '1';
  const limitValue = req.query.limit ?? '10';
  const searchValue = req.query.search ?? '';
  const statusValue = req.query.status ?? '';
  const reviewStatusValue = req.query.reviewStatus ?? '';
  const sortValue = req.query.sort ?? 'newest';
  const page = typeof pageValue === 'string' && /^\d+$/.test(pageValue) ? Number(pageValue) : NaN;
  const limit = typeof limitValue === 'string' && /^\d+$/.test(limitValue) ? Number(limitValue) : NaN;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, error: 'Page must be positive and limit must be between 1 and 100.' });
    return;
  }
  if (typeof searchValue !== 'string' || typeof statusValue !== 'string' || typeof reviewStatusValue !== 'string') {
    res.status(400).json({ success: false, error: 'Search and status filters must be single values.' });
    return;
  }
  if (typeof sortValue !== 'string' || !['newest', 'oldest'].includes(sortValue)) {
    res.status(400).json({ success: false, error: 'Sort must be newest or oldest.' });
    return;
  }

  const status = statusValue.trim();
  const reviewStatus = reviewStatusValue.trim();
  if (status && !AI_ANALYSIS_STATUSES.includes(status as AIAnalysisStatus)) {
    res.status(400).json({ success: false, error: 'Analysis status filter is not supported.' });
    return;
  }
  if (reviewStatus && !['not_ready', 'required', 'reviewed'].includes(reviewStatus)) {
    res.status(400).json({ success: false, error: 'Human review status filter is not supported.' });
    return;
  }

  try {
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (reviewStatus) filter.humanReviewStatus = reviewStatus;
    const search = searchValue.trim().slice(0, 100);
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
        { sourceId: { $regex: escapedSearch, $options: 'i' } },
        { denialCode: { $regex: escapedSearch, $options: 'i' } },
        { denialExplanation: { $regex: escapedSearch, $options: 'i' } },
        { recommendations: { $regex: escapedSearch, $options: 'i' } },
        { missingDocuments: { $regex: escapedSearch, $options: 'i' } },
        { claimId: { $in: matchingClaims.map((claim) => claim._id) } },
      ];
    }

    const direction = sortValue === 'oldest' ? 1 : -1;
    const [analyses, total] = await Promise.all([
      AIAnalysis.find(filter)
        .sort({ updatedAt: direction, _id: direction })
        .skip((page - 1) * limit)
        .limit(limit),
      AIAnalysis.countDocuments(filter),
    ]);
    const claims = analyses.length
      ? await Claim.find({ _id: { $in: analyses.map((analysis) => analysis.claimId) } })
          .select('claimNumber patientName patientId insuranceProvider denialCode status')
          .lean()
      : [];
    const claimsById = new Map(claims.map((claim) => [String(claim._id), claim]));

    res.json({
      success: true,
      data: analyses.map((analysis) => {
        const claim = claimsById.get(String(analysis.claimId));
        return {
          _id: String(analysis._id),
          sourceId: analysis.sourceId,
          provider: analysis.provider,
          model: analysis.modelName,
          status: analysis.status,
          denialCode: analysis.denialCode,
          denialExplanation: analysis.denialExplanation,
          recommendations: analysis.recommendations,
          missingDocuments: analysis.missingDocuments,
          humanReviewStatus: analysis.humanReviewStatus,
          humanReviewedAt: analysis.humanReviewedAt,
          claim: claim ? {
            id: String(claim._id),
            claimNumber: claim.claimNumber,
            patientName: claim.patientName,
            patientId: claim.patientId,
            insuranceProvider: claim.insuranceProvider,
            denialCode: claim.denialCode,
            status: claim.status,
          } : null,
          createdAt: analysis.createdAt,
          updatedAt: analysis.updatedAt,
        };
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Listing admin AI analyses failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load AI analyses.' });
  }
}

export async function getAdminAIAnalysis(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Analysis ID is invalid.' });
    return;
  }
  try {
    const analysis = await AIAnalysis.findById(req.params.id);
    if (!analysis) {
      res.status(404).json({ success: false, error: 'Analysis not found.' });
      return;
    }
    res.json({ success: true, data: await adminAnalysisDetails(analysis) });
  } catch (error) {
    console.error('Loading admin AI analysis failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load AI analysis details.' });
  }
}

export async function markAdminAIAnalysisReviewed(req: Request, res: Response): Promise<void> {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, error: 'Analysis ID is invalid.' });
    return;
  }
  const body = requestBody(req);
  const reviewNote = typeof body.reviewNote === 'string' ? body.reviewNote.trim() : '';
  if (typeof body.reviewNote !== 'undefined' && typeof body.reviewNote !== 'string') {
    res.status(400).json({ success: false, error: 'Review note must be text.' });
    return;
  }
  if (reviewNote.length > 2000) {
    res.status(400).json({ success: false, error: 'Review note must be 2,000 characters or fewer.' });
    return;
  }

  try {
    const analysis = await AIAnalysis.findOneAndUpdate(
      { _id: req.params.id, status: 'completed', humanReviewStatus: 'required' },
      {
        $set: {
          humanReviewStatus: 'reviewed',
          humanReviewedBy: new mongoose.Types.ObjectId(req.auth!.userId),
          humanReviewedAt: new Date(),
          reviewNote,
        },
      },
      { new: true, runValidators: true },
    );
    if (!analysis) {
      const existing = await AIAnalysis.findById(req.params.id).select('status humanReviewStatus');
      res.status(existing ? 409 : 404).json({
        success: false,
        error: existing
          ? existing.status !== 'completed'
            ? 'Only completed analyses can be marked reviewed.'
            : 'This analysis has already been reviewed.'
          : 'Analysis not found.',
      });
      return;
    }
    await recordAdminActivity({
      actorId: req.auth!.userId,
      action: 'ai_analysis_reviewed',
      entityType: 'ai_analysis',
      entityId: String(analysis._id),
      entityLabel: `Analysis ${String(analysis._id).slice(-8)}`,
      summary: 'Recorded human review of a completed AI analysis.',
    });
    res.json({ success: true, data: await adminAnalysisDetails(analysis) });
  } catch (error) {
    if (error instanceof AdminActivityLogError) {
      auditWriteFailure(res);
      return;
    }
    console.error('Marking admin AI analysis reviewed failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to save human review.' });
  }
}

export async function ingestAIAnalysis(req: Request, res: Response): Promise<void> {
  const validated = validateAIAnalysisInput(requestBody(req));
  if (!validated.success) {
    res.status(400).json({ success: false, error: validated.error });
    return;
  }

  let claimReserved = false;
  let analysisCreated = false;
  try {
    const claim = await Claim.findOneAndUpdate(
      { _id: validated.data.claimId },
      { $inc: { analysisCount: 1 } },
      { new: true },
    ).select('createdBy');
    if (!claim) {
      res.status(404).json({ success: false, error: 'Claim not found.' });
      return;
    }
    claimReserved = true;

    const { model, ...analysisFields } = validated.data;
    const analysis = await AIAnalysis.create({
      ...analysisFields,
      modelName: model,
      provider: 'Gemini',
      createdBy: claim.createdBy,
      humanReviewStatus: validated.data.status === 'completed' ? 'required' : 'not_ready',
    });
    analysisCreated = true;
    res.status(201).json({
      success: true,
      data: {
        id: String(analysis._id),
        sourceId: analysis.sourceId,
        status: analysis.status,
        humanReviewStatus: analysis.humanReviewStatus,
      },
    });
  } catch (error) {
    if (claimReserved && !analysisCreated) {
      try {
        await Claim.updateOne(
          { _id: validated.data.claimId, analysisCount: { $gt: 0 } },
          { $inc: { analysisCount: -1 } },
        );
      } catch {
        console.error('Unable to restore the claim analysis counter after ingestion failed.');
      }
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      res.status(409).json({ success: false, error: 'This analysis source ID already exists.' });
      return;
    }
    console.error('Ingesting AI analysis failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to ingest AI analysis.' });
  }
}

export async function updateIngestedAIAnalysis(req: Request, res: Response): Promise<void> {
  const body = requestBody(req);
  if (typeof req.params.sourceId !== 'string' || body.sourceId !== req.params.sourceId) {
    res.status(400).json({ success: false, error: 'Analysis source ID in the path and body must match.' });
    return;
  }
  const validated = validateAIAnalysisInput(body);
  if (!validated.success) {
    res.status(400).json({ success: false, error: validated.error });
    return;
  }

  try {
    const analysis = await AIAnalysis.findOne({
      sourceId: validated.data.sourceId,
      claimId: validated.data.claimId,
    });
    if (!analysis) {
      const sourceExists = await AIAnalysis.exists({ sourceId: validated.data.sourceId });
      res.status(sourceExists ? 409 : 404).json({
        success: false,
        error: sourceExists
          ? 'Analysis source ID is already associated with a different claim.'
          : 'Analysis record not found.',
      });
      return;
    }

    analysis.modelName = validated.data.model;
    analysis.status = validated.data.status;
    analysis.denialCode = validated.data.denialCode;
    analysis.denialExplanation = validated.data.denialExplanation;
    analysis.recommendations = validated.data.recommendations;
    analysis.missingDocuments = validated.data.missingDocuments;
    analysis.humanReviewStatus = validated.data.status === 'completed' ? 'required' : 'not_ready';
    analysis.humanReviewedBy = undefined;
    analysis.humanReviewedAt = undefined;
    analysis.reviewNote = undefined;
    await analysis.save();

    res.json({
      success: true,
      data: {
        id: String(analysis._id),
        sourceId: analysis.sourceId,
        status: analysis.status,
        humanReviewStatus: analysis.humanReviewStatus,
      },
    });
  } catch (error) {
    console.error('Updating ingested AI analysis failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to update AI analysis.' });
  }
}
