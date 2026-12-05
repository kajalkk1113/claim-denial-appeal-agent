'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  FileCheck2,
  FileText,
  Hourglass,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { api, getApiError, type AdminDashboardOverview } from '@/lib/api';
import { useToast } from '@/lib/toast';
import StatusBadge from './StatusBadge';

function currency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

function initials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function AdminDashboard() {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminDashboardOverview }>('/admin/dashboard/overview')
      .then(({ data }) => {
        if (!active) return;
        setOverview(data.data);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load admin dashboard data.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [refreshKey, showToast]);

  if (loadError) {
    return (
      <div className="admin-dashboard-page">
        <PageHeading status="error" />
        <section className="admin-load-error" role="alert">
          <FileText size={22} />
          <div><strong>Dashboard data is unavailable</strong><span>{loadError}</span></div>
          <button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button>
        </section>
      </div>
    );
  }

  const summary = overview?.summary;
  const metrics = [
    { title: 'Registered users', value: summary ? String(summary.registeredUsers) : '', note: 'Active user accounts', icon: <UsersRound size={18} />, tone: 'teal' },
    { title: 'Total claims', value: summary ? String(summary.totalClaims) : '', note: 'Across all workspaces', icon: <ClipboardList size={18} />, tone: 'blue' },
    { title: 'Pending claims', value: summary ? String(summary.pendingClaims) : '', note: 'Submitted or under review', icon: <Hourglass size={18} />, tone: 'amber' },
    { title: 'Approved claims', value: summary ? String(summary.approvedClaims) : '', note: 'Current approved status', icon: <CheckCircle2 size={18} />, tone: 'green' },
    { title: 'Rejected claims', value: summary ? String(summary.rejectedClaims) : '', note: 'Stored as denied', icon: <ArrowDownRight size={18} />, tone: 'rose' },
    {
      title: 'Appeals generated',
      value: summary?.appealsGenerated == null ? '—' : String(summary.appealsGenerated),
      note: summary?.appealsGenerated == null ? 'Appeal letter records are unavailable' : 'Stored manual appeal letters',
      icon: <FileCheck2 size={18} />,
      tone: 'violet',
    },
    { title: 'Recovered claims', value: summary ? String(summary.recoveredClaims) : '', note: 'Current recovered status', icon: <ArrowUpRight size={18} />, tone: 'green' },
    {
      title: 'Total recovery amount',
      value: summary?.totalRecoveryAmount == null ? '—' : currency(summary.totalRecoveryAmount),
      note: summary?.totalRecoveryAmount == null ? 'Recovery amounts are not recorded yet' : 'Recorded recovery total',
      icon: <CircleDollarSign size={18} />,
      tone: 'teal',
    },
  ];

  return (
    <div className="admin-dashboard-page">
      <PageHeading status={loading ? 'loading' : 'live'} />

      <section className="admin-welcome-banner">
        <div className="admin-banner-orb admin-banner-orb-one" />
        <div className="admin-banner-orb admin-banner-orb-two" />
        <div className="admin-welcome-copy">
          <span className="admin-banner-eyebrow"><i /> LIVE DATABASE OVERVIEW</span>
          <h2>Claims operations, at a glance.</h2>
          <p>These figures are calculated from the current MongoDB records. No sample dashboard data is shown.</p>
        </div>
        <div className="admin-banner-art" aria-hidden="true">
          <span><ClipboardList size={22} /></span>
          <div><i /><i /><i /><i /></div>
        </div>
      </section>

      <section className="admin-metric-grid" aria-label="System summary">
        {metrics.map((metric) => (
          <MetricCard key={metric.title} {...metric} loading={loading} />
        ))}
      </section>

      <section className="admin-chart-grid">
        <MonthlyClaimsChart data={overview?.monthlyClaims ?? []} loading={loading} />
        <ApprovalRejectionChart
          approved={summary?.approvedClaims ?? 0}
          rejected={summary?.rejectedClaims ?? 0}
          loading={loading}
        />
      </section>

      <section className="admin-data-grid">
        <DataCard
          title="Recent registrations"
          description="Latest user accounts created"
          icon={<UsersRound size={18} />}
          loading={loading}
          isEmpty={!loading && !overview?.recentUsers.length}
          emptyText="No user registrations yet."
        >
          {overview?.recentUsers.map((user) => (
            <div className="admin-user-row" key={user.id}>
              <span className="admin-user-avatar">{initials(user.name)}</span>
              <span className="admin-user-copy"><strong>{user.name}</strong><small>{user.email}</small></span>
              <span className={`admin-account-state ${user.isActive ? 'is-active' : 'is-inactive'}`}>
                {user.isActive ? 'Active' : 'Inactive'}
              </span>
              <time>{formatDate(user.createdAt)}</time>
            </div>
          ))}
        </DataCard>

        <DataCard
          title="Recent claim updates"
          description="Latest modified claim records"
          icon={<FileText size={18} />}
          loading={loading}
          isEmpty={!loading && !overview?.recentClaims.length}
          emptyText="No claims have been submitted yet."
        >
          {overview?.recentClaims.map((claim) => (
            <div className="admin-claim-row" key={claim.id}>
              <span className="admin-claim-icon"><FileText size={17} /></span>
              <span className="admin-claim-copy">
                <strong>{claim.claimNumber}</strong>
                <small>{claim.insuranceProvider}</small>
              </span>
              <StatusBadge status={claim.status} />
              <time>{formatDate(claim.updatedAt)}</time>
            </div>
          ))}
        </DataCard>
      </section>

      <DataCard
        title="Appeals requiring attention"
        description="Appeal letters waiting for administrator review"
        icon={<FileCheck2 size={18} />}
        loading={loading}
        isEmpty={!loading && !overview?.pendingAppeals.length}
        emptyText="No appeal letters are waiting for review."
        wide
      >
        {overview?.pendingAppeals.map((appeal) => (
          <Link className="admin-appeal-row" href={`/admin/appeals/${appeal.id}`} key={appeal.id}>
            <span className="admin-claim-icon"><FileCheck2 size={17} /></span>
            <span className="admin-claim-copy">
              <strong>{appeal.title}</strong>
              <small>{appeal.claimNumber ? `${appeal.claimNumber} · ${appeal.insuranceProvider ?? 'Insurer unavailable'}` : 'Related claim unavailable'}</small>
            </span>
            <span className="admin-claim-status status-pending-review">{appeal.status}</span>
            <span className="admin-appeal-updated">Updated {formatDate(appeal.updatedAt)}</span>
          </Link>
        ))}
        <p className="admin-data-note">This list contains user-authored appeal letters submitted for administrator review. AI-generated letters are not enabled.</p>
      </DataCard>
    </div>
  );
}

function PageHeading({ status }: { status: 'loading' | 'live' | 'error' }) {
  const currentDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="admin-page-heading">
      <div><div className="admin-eyebrow">ADMINISTRATION</div><h1>Dashboard</h1><p>{currentDate} · Live system summary</p></div>
      <span className={`admin-live-indicator ${status}`}><i />{status === 'live' ? 'Live data' : status === 'error' ? 'Data unavailable' : 'Loading data'}</span>
    </div>
  );
}

function MetricCard({
  title,
  value,
  note,
  icon,
  tone,
  loading,
}: {
  title: string;
  value: string;
  note: string;
  icon: ReactNode;
  tone: string;
  loading: boolean;
}) {
  return (
    <article className="admin-metric-card">
      <div className="admin-metric-top"><span>{title}</span><span className={`admin-metric-icon ${tone}`}>{icon}</span></div>
      {loading ? <><span className="skeleton-line admin-value-skeleton" /><span className="skeleton-line admin-note-skeleton" /></> : <>
        <strong className={`admin-metric-value ${value === '—' ? 'unavailable' : ''}`}>{value}</strong>
        <span className="admin-metric-note">{note}</span>
      </>}
    </article>
  );
}

function MonthlyClaimsChart({
  data,
  loading,
}: {
  data: AdminDashboardOverview['monthlyClaims'];
  loading: boolean;
}) {
  const maximum = Math.max(...data.map((month) => month.total), 1);
  const hasClaims = data.some((month) => month.total > 0);

  return (
    <section className="admin-panel admin-monthly-panel">
      <div className="admin-panel-heading">
        <div><h2>Claims overview</h2><p>Monthly submissions and outcomes · last six months</p></div>
        <span className="admin-chart-period">6 months</span>
      </div>
      {loading ? <ChartSkeleton /> : hasClaims ? <>
        <div className="admin-chart-legend">
          <span><i className="legend-total" /> Other statuses</span>
          <span><i className="legend-approved" /> Approved</span>
          <span><i className="legend-rejected" /> Denied</span>
        </div>
        <div className="admin-monthly-chart" role="img" aria-label="Monthly claim submissions, approved claims, and denied claims">
          <div className="admin-chart-guides"><i /><i /><i /><i /></div>
          <div className="admin-chart-columns">
            {data.map((month) => {
              const height = month.total ? Math.max((month.total / maximum) * 100, 4) : 0;
              const approvedHeight = month.total ? (month.approved / month.total) * 100 : 0;
              const rejectedHeight = month.total ? (month.rejected / month.total) * 100 : 0;
              const otherHeight = Math.max(100 - approvedHeight - rejectedHeight, 0);
              return (
                <div className="admin-month-column" key={month.key} title={`${month.label}: ${month.total} claims`}>
                  <strong>{month.total || ''}</strong>
                  <div className="admin-month-track">
                    {month.total > 0 && (
                      <div className="admin-month-bar" style={{ height: `${height}%` }}>
                        <i className="bar-approved" style={{ height: `${approvedHeight}%` }} />
                        <i className="bar-rejected" style={{ height: `${rejectedHeight}%` }} />
                        <i className="bar-other" style={{ height: `${otherHeight}%` }} />
                      </div>
                    )}
                  </div>
                  <span>{month.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </> : <ChartEmpty text="No claims were submitted in the last six months." />}
    </section>
  );
}

function ApprovalRejectionChart({
  approved,
  rejected,
  loading,
}: {
  approved: number;
  rejected: number;
  loading: boolean;
}) {
  const total = approved + rejected;
  const approvedPercent = total ? (approved / total) * 100 : 0;
  const chartStyle = total
    ? { background: `conic-gradient(#11958f 0% ${approvedPercent}%, #e17b76 ${approvedPercent}% 100%)` }
    : undefined;

  return (
    <section className="admin-panel admin-outcomes-panel">
      <div className="admin-panel-heading">
        <div><h2>Approved vs. rejected</h2><p>Current claim statuses</p></div>
      </div>
      {loading ? <ChartSkeleton /> : total ? <>
        <div className="admin-outcome-content">
          <div className="admin-donut" style={chartStyle} role="img" aria-label={`${approved} approved and ${rejected} rejected claims`}>
            <div><strong>{total}</strong><span>decided</span></div>
          </div>
          <div className="admin-outcome-legend">
            <div><i className="legend-approved" /><span><small>Approved</small><strong>{approved}</strong></span></div>
            <div><i className="legend-rejected" /><span><small>Rejected <em>(denied)</em></small><strong>{rejected}</strong></span></div>
          </div>
        </div>
        <p className="admin-chart-footnote">Shows claims in Approved or Denied status; other statuses are excluded.</p>
      </> : <ChartEmpty text="No approved or denied claims to compare yet." />}
    </section>
  );
}

function ChartSkeleton() {
  return <div className="admin-chart-skeleton" role="status" aria-label="Loading chart"><span /><span /><span /><span /><span /><span /></div>;
}

function ChartEmpty({ text }: { text: string }) {
  return <div className="admin-chart-empty"><span><ClipboardList size={19} /></span><p>{text}</p></div>;
}

function DataCard({
  title,
  description,
  icon,
  loading,
  isEmpty,
  emptyText,
  wide = false,
  children,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  loading: boolean;
  isEmpty: boolean;
  emptyText: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`admin-panel admin-data-panel ${wide ? 'admin-data-panel-wide' : ''}`}>
      <div className="admin-panel-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
        <span className="admin-panel-icon">{icon}</span>
      </div>
      {loading ? <div className="admin-list-skeleton" role="status" aria-label={`Loading ${title}`}>
        {Array.from({ length: 3 }, (_, index) => <div key={index}><span /><span /><span /></div>)}
      </div> : isEmpty ? <div className="admin-list-empty"><span><UserRound size={19} /></span><p>{emptyText}</p></div> : <div className="admin-data-list">{children}</div>}
    </section>
  );
}
