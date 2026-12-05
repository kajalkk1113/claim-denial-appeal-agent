'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  CircleDollarSign,
  Download,
  FileCheck2,
  FileText,
  RefreshCw,
  UsersRound,
} from 'lucide-react';
import { api, getApiError, type AdminReportsOverview, APPEAL_STATUSES } from '@/lib/api';
import { useToast } from '@/lib/toast';

type ExportReport = 'claims' | 'outcomes' | 'monthly-recovery' | 'appeals' | 'providers' | 'user-activity';

const exportReports: Array<{ value: ExportReport; label: string }> = [
  { value: 'claims', label: 'Claims report' },
  { value: 'outcomes', label: 'Claim outcomes' },
  { value: 'monthly-recovery', label: 'Monthly recovery' },
  { value: 'appeals', label: 'Appeal review outcomes' },
  { value: 'providers', label: 'Insurance provider analysis' },
  { value: 'user-activity', label: 'User activity' },
];

const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function formatDate(value: string | null): string {
  if (!value) return 'No recorded activity';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function formatPercent(value: number | null): string {
  return value == null ? 'Not available' : `${(value * 100).toFixed(1)}%`;
}

export default function AdminReports() {
  const { showToast } = useToast();
  const [report, setReport] = useState<AdminReportsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [downloading, setDownloading] = useState<ExportReport | null>(null);

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminReportsOverview }>('/admin/reports/overview')
      .then(({ data }) => {
        if (!active) return;
        setReport(data.data);
        setError('');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = getApiError(cause, 'Could not load reports.');
        setError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [refreshKey, showToast]);

  async function download(reportType: ExportReport) {
    setDownloading(reportType);
    try {
      const { data } = await api.get<Blob>(`/admin/reports/export/${reportType}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      const reportLabel = exportReports.find((item) => item.value === reportType)?.label ?? reportType;
      link.download = `${reportLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      showToast('Report downloaded.', 'success');
    } catch (cause) {
      showToast(getApiError(cause, 'Could not download report.'), 'error');
    } finally {
      setDownloading(null);
    }
  }

  if (error && !report) {
    return (
      <div className="admin-reports-page">
        <PageHeading generatedAt={null} />
        <section className="admin-load-error" role="alert">
          <BarChart3 size={22} />
          <div><strong>Reports are unavailable</strong><span>{error}</span></div>
          <button type="button" onClick={() => { setError(''); setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button>
        </section>
      </div>
    );
  }

  const data = report;
  const summaryCards = [
    { title: 'Total claims', value: data ? String(data.claims.total) : '', caption: 'All stored claims', icon: <FileText size={18} />, tone: 'blue' },
    { title: 'Pending claims', value: data ? String(data.claims.pending) : '', caption: 'Submitted or under review', icon: <Activity size={18} />, tone: 'amber' },
    { title: 'Approved claims', value: data ? String(data.claims.approved) : '', caption: 'Current approved status', icon: <CheckCircle2 size={18} />, tone: 'green' },
    { title: 'Denied claims', value: data ? String(data.claims.denied) : '', caption: 'Current denied status', icon: <ArrowDownRight size={18} />, tone: 'rose' },
    { title: 'Recovered claims', value: data ? String(data.claims.recovered) : '', caption: 'Current recovered status', icon: <ArrowUpRight size={18} />, tone: 'teal' },
    { title: 'Total claim value', value: data ? currency.format(data.claims.totalClaimAmount) : '', caption: 'Submitted claim amounts', icon: <CircleDollarSign size={18} />, tone: 'violet' },
    { title: 'Denied claim value', value: data ? currency.format(data.claims.totalDeniedAmount) : '', caption: 'Denied amounts recorded', icon: <ArrowDownRight size={18} />, tone: 'rose' },
    {
      title: 'Recorded recovery',
      value: !data ? '' : data.claims.recoveryAmount == null ? 'Not recorded' : currency.format(data.claims.recoveryAmount),
      caption: data?.claims.recoveryAmountRecords ? `${data.claims.recoveryAmountRecords} claim amounts recorded` : 'No recovery amount records',
      icon: <Activity size={18} />,
      tone: 'teal',
    },
  ];

  return (
    <div className="admin-reports-page">
      <PageHeading generatedAt={data?.generatedAt ?? null} />

      <div className="admin-report-toolbar">
        <div><strong>Database-backed analytics</strong><span>All-time claim totals · monthly trends cover the last 12 months</span></div>
        <div className="admin-report-downloads">
          {exportReports.map((item) => (
            <button type="button" key={item.value} onClick={() => void download(item.value)} disabled={loading || downloading !== null}>
              <Download size={14} />{downloading === item.value ? 'Preparing…' : item.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="admin-inline-error" role="alert">{error}</div>}

      <section className="admin-report-metrics" aria-label="Claim report summary">
        {summaryCards.map((card) => (
          <article className="admin-metric-card" key={card.title}>
            <div className="admin-metric-top"><span>{card.title}</span><span className={`admin-metric-icon ${card.tone}`}>{card.icon}</span></div>
            {loading ? <><span className="skeleton-line admin-value-skeleton" /><span className="skeleton-line admin-note-skeleton" /></> : <>
              <strong className={`admin-metric-value ${card.value === 'Not recorded' ? 'unavailable' : ''}`}>{card.value || '—'}</strong>
              <span className="admin-metric-note">{card.caption}</span>
            </>}
          </article>
        ))}
      </section>

      <section className="admin-report-chart-grid">
        <MonthlyClaims data={data?.monthlyClaims ?? []} loading={loading} />
        <MonthlyRecovery data={data?.monthlyRecovery} loading={loading} />
      </section>

      <section className="admin-report-data-grid">
        <ProviderTable rows={data?.providers ?? []} loading={loading} />
        <AppealReport appeals={data?.appeals} loading={loading} />
      </section>

      <UserActivity rows={data?.userActivity ?? []} scope={data?.userActivityScope ?? ''} loading={loading} />
      {data && <p className="admin-report-generated">Reports calculated from MongoDB · Updated {formatDate(data.generatedAt)}</p>}
    </div>
  );
}

function PageHeading({ generatedAt }: { generatedAt: string | null }) {
  return (
    <div className="admin-page-heading">
      <div><div className="admin-eyebrow">ADMINISTRATION</div><h1>Reports &amp; analytics</h1>
        <p>{generatedAt ? `Generated ${formatDate(generatedAt)} · Live database data` : 'Loading live database reports'}</p>
      </div>
      <span className={`admin-live-indicator ${generatedAt ? 'live' : 'loading'}`}><i />{generatedAt ? 'Live data' : 'Loading data'}</span>
    </div>
  );
}

function MonthlyClaims({ data, loading }: { data: AdminReportsOverview['monthlyClaims']; loading: boolean }) {
  const maxValue = Math.max(...data.map((row) => row.total), 1);
  const hasData = data.some((row) => row.total > 0);
  return (
    <section className="admin-panel admin-report-panel">
      <div className="admin-panel-heading"><div><h2>Monthly claim activity</h2><p>Submitted claims and current outcomes · UTC</p></div><span className="admin-chart-period">12 months</span></div>
      {loading ? <ChartPlaceholder /> : !hasData ? <EmptyState text="No claims were submitted in this 12-month period." /> : <>
        <div className="admin-report-legend"><span><i className="legend-total" />Other</span><span><i className="legend-approved" />Approved</span><span><i className="legend-rejected" />Denied</span></div>
        <div className="admin-report-bars" role="img" aria-label="Monthly submitted claims and current approval and denial status">
          {data.map((row) => (
            <div className="admin-report-bar-column" key={row.key} title={`${row.label}: ${row.total} claims`}>
              <span className="admin-report-bar-count">{row.total || ''}</span>
              <div className="admin-report-bar-track">
                {row.total > 0 && <div className="admin-report-bar" style={{ height: `${Math.max((row.total / maxValue) * 100, 4)}%` }}>
                  <i className="bar-approved" style={{ height: `${(row.approved / row.total) * 100}%` }} />
                  <i className="bar-rejected" style={{ height: `${(row.denied / row.total) * 100}%` }} />
                  <i className="bar-other" style={{ height: `${Math.max(100 - ((row.approved + row.denied) / row.total) * 100, 0)}%` }} />
                </div>}
              </div>
              <MonthLabel label={row.label} />
            </div>
          ))}
        </div>
        <p className="admin-report-footnote">Bars show submission volume; segments show each claim&apos;s current status, not its historical status in that month.</p>
      </>}
    </section>
  );
}

function MonthlyRecovery({ data, loading }: { data?: AdminReportsOverview['monthlyRecovery']; loading: boolean }) {
  const rows = data?.rows ?? [];
  const records = rows.reduce((sum, row) => sum + row.recoveryAmountRecords, 0);
  const recoveryClaims = rows.reduce((sum, row) => sum + row.recoveredClaims, 0);
  const maxValue = Math.max(...rows.map((row) => row.recoveryAmount), 1);
  return (
    <section className="admin-panel admin-report-panel">
      <div className="admin-panel-heading"><div><h2>Monthly recovery</h2><p>Recorded recovery amounts by recovery date</p></div><span className="admin-panel-icon"><CircleDollarSign size={17} /></span></div>
      {loading ? <ChartPlaceholder /> : !records ? <EmptyState text={recoveryClaims ? 'Recovered claims have dates, but no matching recovery amounts are recorded.' : 'No recovery amounts with recorded recovery dates are available for this period.'} /> : <>
        <div className="admin-recovery-total">{currency.format(rows.reduce((sum, row) => sum + row.recoveryAmount, 0))}<span>recorded over the last 12 months</span></div>
        <div className="admin-report-bars recovery" role="img" aria-label="Monthly recorded recovery amounts">
          {rows.map((row) => (
            <div className="admin-report-bar-column" key={row.key} title={`${row.label}: ${currency.format(row.recoveryAmount)}`}>
              <span className="admin-report-bar-count">{row.recoveryAmount ? currency.format(row.recoveryAmount) : ''}</span>
              <div className="admin-report-bar-track">
                {row.recoveryAmount > 0 && <div className="admin-report-bar recovery-bar" style={{ height: `${Math.max((row.recoveryAmount / maxValue) * 100, 4)}%` }} />}
              </div>
              <MonthLabel label={row.label} />
            </div>
          ))}
        </div>
      </>}
      {!loading && (data?.missingRecoveryDate ?? 0) > 0 && <p className="admin-report-footnote">{data?.missingRecoveryDate} recovery record{data?.missingRecoveryDate === 1 ? '' : 's'} lack a recovery date and are excluded from monthly totals.</p>}
    </section>
  );
}

function ProviderTable({ rows, loading }: { rows: AdminReportsOverview['providers']; loading: boolean }) {
  return (
    <section className="admin-panel admin-report-panel">
      <div className="admin-panel-heading"><div><h2>Insurance provider analysis</h2><p>Claim counts and documented financial amounts</p></div><span className="admin-panel-icon"><BarChart3 size={17} /></span></div>
      {loading ? <TablePlaceholder /> : !rows.length ? <EmptyState text="No insurance provider data is available." /> : <div className="admin-report-table-wrap">
        <table className="admin-report-table">
          <thead><tr><th>Provider</th><th>Claims</th><th>Approved</th><th>Denied</th><th>Claim value</th><th>Recovery</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.insuranceProvider}>
            <td>{row.insuranceProvider}</td><td>{row.claims}</td><td>{row.approved}</td><td>{row.denied}</td>
            <td>{currency.format(row.claimAmount)}</td><td>{row.recoveryAmount == null ? 'Not recorded' : currency.format(row.recoveryAmount)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p className="admin-report-footnote">Denied represents the claim&apos;s current Denied status. Recovery totals include only amounts actually entered by an administrator.</p>
    </section>
  );
}

function AppealReport({ appeals, loading }: { appeals?: AdminReportsOverview['appeals']; loading: boolean }) {
  return (
    <section className="admin-panel admin-report-panel">
      <div className="admin-panel-heading"><div><h2>Appeal review outcomes</h2><p>Administrative review status · not payer decisions</p></div><span className="admin-panel-icon"><FileCheck2 size={17} /></span></div>
      {loading ? <TablePlaceholder /> : !appeals ? <EmptyState text="Appeal report data is unavailable." /> : <>
        <div className="admin-appeal-summary"><strong>{appeals.total}</strong><span>stored appeal letters</span><strong>{formatPercent(appeals.adminReviewApprovalRate)}</strong><span>admin review approval rate{appeals.adminReviewDecisions ? ` (${appeals.adminReviewDecisions} decisions)` : ''}</span></div>
        <div className="admin-appeal-status-grid">
          {APPEAL_STATUSES.map((status) => <div key={status}><span>{status}</span><strong>{appeals.counts[status] ?? 0}</strong></div>)}
        </div>
        <div className="admin-report-caveat"><strong>Payer appeal success rate: unavailable</strong><span>Payer outcomes are not recorded in the current database. Admin approval does not mean an insurer approved the appeal.</span></div>
      </>}
    </section>
  );
}

function UserActivity({
  rows,
  scope,
  loading,
}: {
  rows: AdminReportsOverview['userActivity'];
  scope: string;
  loading: boolean;
}) {
  return (
    <section className="admin-panel admin-report-panel">
      <div className="admin-panel-heading"><div><h2>User activity</h2><p>Claim and appeal activity by registered user</p></div><span className="admin-panel-icon"><UsersRound size={17} /></span></div>
      {loading ? <TablePlaceholder /> : !rows.length ? <EmptyState text="No registered user activity is available." /> : <div className="admin-report-table-wrap">
        <table className="admin-report-table">
          <thead><tr><th>User</th><th>Registered</th><th>Claims</th><th>Appeal letters</th><th>Latest activity</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}>
            <td><span className="admin-report-user">{row.name}<small>{row.email}</small></span></td>
            <td>{formatDate(row.registeredAt)}</td><td>{row.claimCount}</td><td>{row.appealCount}</td><td>{formatDate(row.lastActivityAt)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p className="admin-report-footnote">{scope || 'Login activity is not tracked.'}</p>
    </section>
  );
}

function ChartPlaceholder() {
  return <div className="admin-report-loading-chart" role="status" aria-label="Loading report"><span /><span /><span /><span /><span /><span /><span /><span /></div>;
}

function TablePlaceholder() {
  return <div className="admin-report-table-placeholder" role="status" aria-label="Loading report"><RefreshCw size={17} /> Loading database report…</div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="admin-report-empty"><BarChart3 size={20} /><span>{text}</span></div>;
}

function MonthLabel({ label }: { label: string }) {
  const [month, year] = label.split(' ');
  return <span className="admin-report-bar-label">{month}<small>{year?.slice(-2)}</small></span>;
}
