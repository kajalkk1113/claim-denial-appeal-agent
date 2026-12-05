import { once } from 'node:events';
import type { Request, Response } from 'express';
import AppealLetter, { APPEAL_STATUSES, type AppealStatus } from '../models/AppealLetter';
import Claim from '../models/Claims';
import User from '../models/User';

interface ClaimTotals {
  totalClaims: number;
  pendingClaims: number;
  approvedClaims: number;
  deniedClaims: number;
  recoveredClaims: number;
  totalClaimAmount: number;
  totalDeniedAmount: number;
  totalRecoveryAmount: number;
  recoveryAmountRecords: number;
}

interface StatusCount {
  _id: string;
  count: number;
}

interface MonthlyClaimRow {
  _id: string;
  total: number;
  approved: number;
  denied: number;
}

interface MonthlyRecoveryRow {
  _id: string;
  recoveredClaims: number;
  recoveryAmountRecords: number;
  recoveryAmount: number;
}

interface ProviderRow {
  _id: string;
  claims: number;
  approved: number;
  denied: number;
  recovered: number;
  claimAmount: number;
  deniedAmount: number;
  recoveredAmount: number;
  recoveryAmountRecords: number;
}

interface UserActivityRecord {
  id: string;
  name: string;
  email: string;
  registeredAt: Date;
  claimCount: number;
  appealCount: number;
  lastActivityAt: Date | null;
}

interface ClaimActivityBucket {
  _id: string;
  count: number;
  lastActivityAt?: Date;
}

interface AppealActivityBucket {
  _id: string;
  count: number;
  lastActivityAt?: Date;
}

type ExportReport = 'claims' | 'outcomes' | 'monthly-recovery' | 'appeals' | 'providers' | 'user-activity';

function monthWindow(now = new Date()): { start: Date; end: Date; keys: string[] } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const keys = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  return { start, end, keys };
}

async function getClaimTotals(): Promise<ClaimTotals> {
  const [totals] = await Claim.aggregate<ClaimTotals>([
    {
      $group: {
        _id: null,
        totalClaims: { $sum: 1 },
        pendingClaims: {
          $sum: { $cond: [{ $in: ['$status', ['Submitted', 'Under Review']] }, 1, 0] },
        },
        approvedClaims: { $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] } },
        deniedClaims: { $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, 1, 0] } },
        recoveredClaims: { $sum: { $cond: [{ $eq: ['$status', 'Recovered'] }, 1, 0] } },
        totalClaimAmount: { $sum: '$claimAmount' },
        totalDeniedAmount: {
          $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, '$deniedAmount', 0] },
        },
        totalRecoveryAmount: { $sum: { $ifNull: ['$recoveryAmount', 0] } },
        recoveryAmountRecords: { $sum: { $cond: [{ $isNumber: '$recoveryAmount' }, 1, 0] } },
      },
    },
    { $project: { _id: 0 } },
  ]);
  return totals ?? {
    totalClaims: 0,
    pendingClaims: 0,
    approvedClaims: 0,
    deniedClaims: 0,
    recoveredClaims: 0,
    totalClaimAmount: 0,
    totalDeniedAmount: 0,
    totalRecoveryAmount: 0,
    recoveryAmountRecords: 0,
  };
}

async function getMonthlyClaims() {
  const { start, end, keys } = monthWindow();
  const rows = await Claim.aggregate<MonthlyClaimRow>([
    { $match: { submissionDate: { $gte: start, $lt: end } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$submissionDate', timezone: 'UTC' } },
        total: { $sum: 1 },
        approved: { $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] } },
        denied: { $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  const byMonth = new Map(rows.map((row) => [row._id, row]));
  return keys.map((key) => {
    const row = byMonth.get(key);
    const [year, month] = key.split('-').map(Number);
    return {
      key,
      label: new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(year, month - 1, 1))),
      total: row?.total ?? 0,
      approved: row?.approved ?? 0,
      denied: row?.denied ?? 0,
    };
  });
}

async function getMonthlyRecovery() {
  const { start, end, keys } = monthWindow();
  const [rows, missingRecoveryDate] = await Promise.all([
    Claim.aggregate<MonthlyRecoveryRow>([
      { $match: { recoveryDate: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$recoveryDate', timezone: 'UTC' } },
          recoveredClaims: { $sum: 1 },
          recoveryAmountRecords: { $sum: { $cond: [{ $isNumber: '$recoveryAmount' }, 1, 0] } },
          recoveryAmount: { $sum: { $ifNull: ['$recoveryAmount', 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Claim.countDocuments({
      $and: [
        { $or: [{ recoveryDate: { $exists: false } }, { recoveryDate: null }] },
        { $or: [{ status: 'Recovered' }, { recoveryAmount: { $type: 'number' } }] },
      ],
    }),
  ]);
  const byMonth = new Map(rows.map((row) => [row._id, row]));
  return {
    rows: keys.map((key) => {
      const row = byMonth.get(key);
      const [year, month] = key.split('-').map(Number);
      return {
        key,
        label: new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
          .format(new Date(Date.UTC(year, month - 1, 1))),
        recoveredClaims: row?.recoveredClaims ?? 0,
        recoveryAmountRecords: row?.recoveryAmountRecords ?? 0,
        recoveryAmount: row?.recoveryAmount ?? 0,
      };
    }),
    missingRecoveryDate,
  };
}

async function getProviderRows(): Promise<ProviderRow[]> {
  return Claim.aggregate<ProviderRow>([
    {
      $group: {
        _id: '$insuranceProvider',
        claims: { $sum: 1 },
        approved: { $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] } },
        denied: { $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, 1, 0] } },
        recovered: { $sum: { $cond: [{ $eq: ['$status', 'Recovered'] }, 1, 0] } },
        claimAmount: { $sum: '$claimAmount' },
        deniedAmount: {
          $sum: { $cond: [{ $eq: ['$status', 'Denied'] }, '$deniedAmount', 0] },
        },
        recoveredAmount: { $sum: { $ifNull: ['$recoveryAmount', 0] } },
        recoveryAmountRecords: { $sum: { $cond: [{ $isNumber: '$recoveryAmount' }, 1, 0] } },
      },
    },
    { $sort: { claims: -1, _id: 1 } },
  ]);
}

async function getAppealMetrics() {
  const [rows, total] = await Promise.all([
    AppealLetter.aggregate<StatusCount>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    AppealLetter.countDocuments(),
  ]);
  const counts = Object.fromEntries(rows.map((row) => [row._id, row.count])) as Partial<Record<AppealStatus, number>>;
  const approved = counts.Approved ?? 0;
  const rejected = counts.Rejected ?? 0;
  const decided = approved + rejected;
  return {
    total,
    counts,
    pendingReview: counts['Pending Review'] ?? 0,
    adminReviewDecisions: decided,
    adminReviewApprovalRate: decided ? approved / decided : null,
    payerOutcomesRecorded: 0,
    payerApprovalRate: null,
  };
}

async function getUserActivity(): Promise<UserActivityRecord[]> {
  const [users, claimBuckets, appealBuckets] = await Promise.all([
    User.find({ role: 'user' }).select('name email createdAt').lean(),
    Claim.aggregate<ClaimActivityBucket>([
      { $group: { _id: { $toString: '$createdBy' }, count: { $sum: 1 }, lastActivityAt: { $max: '$updatedAt' } } },
    ]),
    AppealLetter.aggregate<AppealActivityBucket>([
      { $group: { _id: { $toString: '$createdBy' }, count: { $sum: 1 }, lastActivityAt: { $max: '$updatedAt' } } },
    ]),
  ]);
  const claimsByUser = new Map(claimBuckets.map((row) => [row._id, row]));
  const appealsByUser = new Map(appealBuckets.map((row) => [row._id, row]));

  return users.map((user) => {
    const id = String(user._id);
    const claims = claimsByUser.get(id);
    const appeals = appealsByUser.get(id);
    const activityDates = [claims?.lastActivityAt, appeals?.lastActivityAt].filter(
      (value): value is Date => value instanceof Date,
    );
    return {
      id,
      name: user.name,
      email: user.email,
      registeredAt: user.createdAt,
      claimCount: claims?.count ?? 0,
      appealCount: appeals?.count ?? 0,
      lastActivityAt: activityDates.length
        ? new Date(Math.max(...activityDates.map((date) => date.getTime())))
        : null,
    };
  }).sort((left, right) =>
    right.claimCount + right.appealCount - (left.claimCount + left.appealCount) ||
    (right.lastActivityAt?.getTime() ?? 0) - (left.lastActivityAt?.getTime() ?? 0),
  );
}

export async function getAdminReportsOverview(_req: Request, res: Response): Promise<void> {
  try {
    const [claims, monthlyClaims, monthlyRecovery, providers, appeals, userActivity] = await Promise.all([
      getClaimTotals(),
      getMonthlyClaims(),
      getMonthlyRecovery(),
      getProviderRows(),
      getAppealMetrics(),
      getUserActivity(),
    ]);

    res.json({
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        claims: {
          total: claims.totalClaims,
          pending: claims.pendingClaims,
          approved: claims.approvedClaims,
          denied: claims.deniedClaims,
          recovered: claims.recoveredClaims,
          totalClaimAmount: claims.totalClaimAmount,
          totalDeniedAmount: claims.totalDeniedAmount,
          recoveryAmount: claims.recoveryAmountRecords ? claims.totalRecoveryAmount : null,
          recoveryAmountRecords: claims.recoveryAmountRecords,
        },
        monthlyClaims,
        monthlyRecovery: {
          rows: monthlyRecovery.rows,
          missingRecoveryDate: monthlyRecovery.missingRecoveryDate,
        },
        appeals,
        providers: providers.map((provider) => ({
          insuranceProvider: provider._id || 'Unknown insurer',
          claims: provider.claims,
          approved: provider.approved,
          denied: provider.denied,
          recovered: provider.recovered,
          claimAmount: provider.claimAmount,
          deniedAmount: provider.deniedAmount,
          recoveryAmount: provider.recoveryAmountRecords ? provider.recoveredAmount : null,
          recoveryAmountRecords: provider.recoveryAmountRecords,
        })),
        userActivity: userActivity.slice(0, 20),
        userActivityScope: 'Claim submissions/updates and appeal-letter creation/updates only; login activity is not tracked.',
      },
    });
  } catch (error) {
    console.error('Loading admin reports failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ success: false, error: 'Unable to load reports.' });
  }
}

function csvCell(value: unknown): string {
  let text = value instanceof Date
    ? value.toISOString()
    : value === null || typeof value === 'undefined'
      ? ''
      : String(value);
  if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(value)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvLine(values: unknown[]): string {
  return `${values.map(csvCell).join(',')}\r\n`;
}

async function writeCsvLine(res: Response, values: unknown[]): Promise<void> {
  if (!res.write(csvLine(values))) await once(res, 'drain');
}

function beginCsv(res: Response, filename: string, header: string[]): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.write(csvLine(header));
}

export async function exportAdminReportCSV(req: Request, res: Response): Promise<void> {
  const report = req.params.report as ExportReport;
  const validReports: ExportReport[] = ['claims', 'outcomes', 'monthly-recovery', 'appeals', 'providers', 'user-activity'];
  if (!validReports.includes(report)) {
    res.status(400).json({ success: false, error: 'Report type is not supported.' });
    return;
  }

  try {
    switch (report) {
      case 'claims': {
        beginCsv(res, 'claims-report.csv', [
          'Claim number', 'Insurance provider', 'Status', 'Claim amount', 'Denied amount',
          'Submission date', 'Appeal date', 'Recovery amount', 'Recovery date',
        ]);
        const cursor = Claim.find()
          .select('claimNumber insuranceProvider status claimAmount deniedAmount submissionDate appealDate recoveryAmount recoveryDate')
          .sort({ submissionDate: 1, _id: 1 })
          .lean()
          .cursor();
        for await (const claim of cursor) {
          await writeCsvLine(res, [
            claim.claimNumber,
            claim.insuranceProvider,
            claim.status,
            claim.claimAmount,
            claim.deniedAmount,
            claim.submissionDate,
            claim.appealDate,
            claim.recoveryAmount,
            claim.recoveryDate,
          ]);
        }
        res.end();
        return;
      }
      case 'outcomes': {
        const statusRows = await Claim.aggregate<StatusCount>([
          { $group: { _id: '$status', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ]);
        beginCsv(res, 'claim-outcomes-report.csv', ['Claim status', 'Claim count']);
        for (const row of statusRows) res.write(csvLine([row._id, row.count]));
        res.end();
        return;
      }
      case 'monthly-recovery': {
        const data = await getMonthlyRecovery();
        beginCsv(res, 'monthly-recovery-report.csv', [
          'Month', 'Recovered claims with recorded recovery date', 'Claims with recorded amount', 'Recovery amount',
        ]);
        for (const row of data.rows) {
          res.write(csvLine([row.label, row.recoveredClaims, row.recoveryAmountRecords, row.recoveryAmount]));
        }
        res.end();
        return;
      }
      case 'appeals': {
        const metrics = await getAppealMetrics();
        beginCsv(res, 'appeal-review-report.csv', ['Appeal status', 'Appeal count']);
        for (const status of APPEAL_STATUSES) {
          res.write(csvLine([status, metrics.counts[status] ?? 0]));
        }
        res.write(csvLine(['Admin review approval rate', metrics.adminReviewApprovalRate ?? 'Not available']));
        res.write(csvLine(['Payer outcome approval rate', 'Not recorded']));
        res.end();
        return;
      }
      case 'providers': {
        const rows = await getProviderRows();
        beginCsv(res, 'insurance-provider-report.csv', [
          'Insurance provider', 'Claims', 'Approved claims', 'Denied claims', 'Recovered claims',
          'Claim amount', 'Denied amount', 'Recorded recovery amount', 'Recovery amount records',
        ]);
        for (const row of rows) {
          res.write(csvLine([
            row._id || 'Unknown insurer', row.claims, row.approved, row.denied, row.recovered, row.claimAmount,
            row.deniedAmount, row.recoveryAmountRecords ? row.recoveredAmount : 'Not recorded',
            row.recoveryAmountRecords,
          ]));
        }
        res.end();
        return;
      }
      case 'user-activity': {
        const rows = await getUserActivity();
        beginCsv(res, 'user-activity-report.csv', [
          'User name', 'Email', 'Registration date', 'Claims submitted', 'Appeal letters created', 'Latest claim/appeal activity',
        ]);
        for (const row of rows) {
          res.write(csvLine([
            row.name, row.email, row.registeredAt, row.claimCount, row.appealCount, row.lastActivityAt,
          ]));
        }
        res.end();
      }
    }
  } catch (error) {
    console.error('Exporting admin report failed:', error instanceof Error ? error.name : 'Unknown error');
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }
    res.status(500).json({ success: false, error: 'Unable to export report.' });
  }
}
