import type { Request, Response } from 'express';
import AppealLetter from '../models/AppealLetter';
import Claim from '../models/Claims';
import User from '../models/User';

interface ClaimSummary {
  totalClaims: number;
  pendingClaims: number;
  approvedClaims: number;
  rejectedClaims: number;
  recoveredClaims: number;
  totalRecoveryAmount: number;
  recoveryAmountRecords: number;
}

interface MonthlyClaimBucket {
  _id: string;
  total: number;
  approved: number;
  rejected: number;
}

export async function getAdminDashboardOverview(_req: Request, res: Response): Promise<void> {
  const now = new Date();
  const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  try {
    const [
      registeredUsers,
      recentUsers,
      summaryRows,
      monthlyRows,
      recentClaims,
      appealsGenerated,
      pendingAppealLetters,
    ] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      User.find({ role: 'user' })
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .select('name email role isActive createdAt')
        .lean(),
      Claim.aggregate<ClaimSummary>([
        {
          $group: {
            _id: null,
            totalClaims: { $sum: 1 },
            pendingClaims: {
              $sum: {
                $cond: [{ $in: ['$status', ['Submitted', 'Under Review']] }, 1, 0],
              },
            },
            approvedClaims: {
              $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] },
            },
            rejectedClaims: {
              $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, 1, 0] },
            },
            recoveredClaims: {
              $sum: { $cond: [{ $eq: ['$status', 'Recovered'] }, 1, 0] },
            },
            totalRecoveryAmount: { $sum: { $ifNull: ['$recoveryAmount', 0] } },
            recoveryAmountRecords: {
              $sum: { $cond: [{ $isNumber: '$recoveryAmount' }, 1, 0] },
            },
          },
        },
        { $project: { _id: 0 } },
      ]),
      Claim.aggregate<MonthlyClaimBucket>([
        {
          $match: {
            submissionDate: { $gte: firstMonth, $lt: nextMonth },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: '%Y-%m',
                date: '$submissionDate',
                timezone: 'UTC',
              },
            },
            total: { $sum: 1 },
            approved: {
              $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] },
            },
            rejected: {
              $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Claim.find()
        .sort({ updatedAt: -1, _id: -1 })
        .limit(6)
        .select('claimNumber insuranceProvider status updatedAt')
        .lean(),
      AppealLetter.countDocuments(),
      AppealLetter.find({ status: 'Pending Review' })
        .sort({ updatedAt: -1, _id: -1 })
        .limit(5)
        .select('title claimId status updatedAt')
        .lean(),
    ]);
    const pendingAppealClaims = pendingAppealLetters.length
      ? await Claim.find({ _id: { $in: pendingAppealLetters.map((appeal) => appeal.claimId) } })
          .select('claimNumber insuranceProvider')
          .lean()
      : [];
    const pendingClaimsById = new Map(pendingAppealClaims.map((claim) => [String(claim._id), claim]));

    const monthlyByKey = new Map(monthlyRows.map((row) => [row._id, row]));
    const monthlyClaims = Array.from({ length: 6 }, (_, index) => {
      const month = new Date(Date.UTC(
        firstMonth.getUTCFullYear(),
        firstMonth.getUTCMonth() + index,
        1,
      ));
      const key = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, '0')}`;
      const row = monthlyByKey.get(key);
      return {
        key,
        label: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(month),
        total: row?.total ?? 0,
        approved: row?.approved ?? 0,
        rejected: row?.rejected ?? 0,
      };
    });

    const summary = summaryRows[0] ?? {
      totalClaims: 0,
      pendingClaims: 0,
      approvedClaims: 0,
      rejectedClaims: 0,
      recoveredClaims: 0,
      totalRecoveryAmount: 0,
      recoveryAmountRecords: 0,
    };

    res.json({
      success: true,
      data: {
        summary: {
          registeredUsers,
          ...summary,
          appealsGenerated,
          totalRecoveryAmount: summary.recoveryAmountRecords ? summary.totalRecoveryAmount : null,
        },
        monthlyClaims,
        recentUsers: recentUsers.map((user) => ({
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive !== false,
          createdAt: user.createdAt,
        })),
        recentClaims: recentClaims.map((claim) => ({
          id: String(claim._id),
          claimNumber: claim.claimNumber,
          insuranceProvider: claim.insuranceProvider,
          status: claim.status,
          updatedAt: claim.updatedAt,
        })),
        pendingAppeals: pendingAppealLetters.map((appeal) => {
          const claim = pendingClaimsById.get(String(appeal.claimId));
          return {
            id: String(appeal._id),
            title: appeal.title,
            claimNumber: claim?.claimNumber ?? null,
            insuranceProvider: claim?.insuranceProvider ?? null,
            status: appeal.status,
            updatedAt: appeal.updatedAt,
          };
        }),
      },
    });
  } catch (error) {
    console.error('Loading admin dashboard overview failed:', error);
    res.status(500).json({ success: false, error: 'Unable to load admin dashboard data.' });
  }
}
