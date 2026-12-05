'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileCheck2,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import { api, APPEAL_STATUSES, getApiError, type AdminAppealListItem, type AppealStatus } from '@/lib/api';
import { useToast } from '@/lib/toast';

interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

const initialPagination: Pagination = { page: 1, limit: 10, total: 0, pages: 0 };

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function statusClass(status: AppealStatus): string {
  return `appeal-status status-${status.toLowerCase().replaceAll(' ', '-')}`;
}

export default function AdminAppeals() {
  const { showToast } = useToast();
  const [appeals, setAppeals] = useState<AdminAppealListItem[]>([]);
  const [pagination, setPagination] = useState(initialPagination);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminAppealListItem[]; pagination: Pagination }>('/admin/appeals', {
      params: { page: pagination.page, limit: pagination.limit, search: query, status, sort },
    })
      .then(({ data }) => {
        if (!active) return;
        setAppeals(data.data);
        setPagination(data.pagination);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load appeal letters.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [pagination.page, pagination.limit, query, status, sort, refreshKey, showToast]);

  function applyFilters(update: () => void) {
    setLoading(true);
    setPagination((current) => ({ ...current, page: 1 }));
    update();
  }

  const hasFilters = Boolean(query || status);

  return (
    <div className="admin-appeals-page">
      <div className="admin-page-heading">
        <div><div className="admin-eyebrow">APPEAL OPERATIONS</div><h1>Appeal management</h1><p>Review user-authored appeal letters and track their decisions.</p></div>
        <span className="admin-users-count"><FileCheck2 size={16} />{loading ? 'Updating…' : `${pagination.total} appeal letters`}</span>
      </div>

      <section className="admin-panel admin-users-panel">
        <div className="admin-users-toolbar">
          <div className="admin-users-toolbar-title"><div><h2>All appeal letters</h2><p>Search by title, claim, patient reference, or insurance provider</p></div></div>
          <div className="admin-users-filters">
            <label className="admin-search-field admin-appeals-search">
              <Search size={16} />
              <input value={search} onChange={(event) => applyFilters(() => setSearch(event.target.value))} placeholder="Title, claim, patient, insurer" aria-label="Search appeals" />
              {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}
            </label>
            <label className="admin-select-filter">
              <span className="sr-only">Filter by appeal status</span>
              <select value={status} onChange={(event) => applyFilters(() => setStatus(event.target.value))}>
                <option value="">All statuses</option>
                {APPEAL_STATUSES.map((appealStatus) => <option value={appealStatus} key={appealStatus}>{appealStatus}</option>)}
              </select>
            </label>
            <button type="button" className="admin-sort-button" onClick={() => { setLoading(true); setSort((current) => current === 'newest' ? 'oldest' : 'newest'); }}>
              {sort === 'newest' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
              {sort === 'newest' ? 'Newest' : 'Oldest'}
            </button>
          </div>
        </div>

        {loading ? <div className="admin-users-skeleton" role="status" aria-label="Loading appeal letters">{Array.from({ length: 5 }, (_, index) => <div key={index}><span /><span /><span /><span /></div>)}<LoaderCircle size={16} className="admin-claims-loading spin" /></div> : loadError ? (
          <div className="admin-users-error" role="alert"><FileCheck2 size={19} /><div><strong>Appeals could not be loaded</strong><span>{loadError}</span></div><button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button></div>
        ) : appeals.length ? (
          <div className="admin-users-table-scroll">
            <table className="admin-users-table admin-appeals-table">
              <thead><tr><th>Appeal letter</th><th>Related claim</th><th>Submitted by</th><th>Status</th><th>Last updated</th><th><span className="sr-only">Appeal details</span></th></tr></thead>
              <tbody>
                {appeals.map((appeal) => (
                  <tr key={appeal._id}>
                    <td><div className="admin-appeal-identity"><span className="admin-claim-icon"><FileCheck2 size={15} /></span><span><strong>{appeal.title}</strong><small>Created {formatDate(appeal.createdAt)}</small></span></div></td>
                    <td><span className="admin-appeal-claim">{appeal.claim?.claimNumber ?? 'Claim unavailable'}</span><small className="admin-appeal-claim-sub">{appeal.claim ? `${appeal.claim.patientName} · ${appeal.claim.insuranceProvider}` : 'Related claim unavailable'}</small></td>
                    <td><span className="admin-appeal-owner">{appeal.owner?.name ?? 'Account unavailable'}</span><small className="admin-appeal-claim-sub">{appeal.owner?.email ?? ''}</small></td>
                    <td><span className={statusClass(appeal.status)}>{appeal.status}</span></td>
                    <td className="admin-registration-date">{formatDate(appeal.updatedAt)}</td>
                    <td><Link className="admin-row-action admin-claim-view" href={`/admin/appeals/${appeal._id}`} aria-label={`Review ${appeal.title}`} title="Review appeal"><Eye size={15} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-users-empty">
            <span><FileCheck2 size={22} /></span><h3>{hasFilters ? 'No matching appeals' : 'No appeal letters yet'}</h3>
            <p>{hasFilters ? 'Try another search or clear the selected status.' : 'User-authored drafts will appear here after they are submitted for review.'}</p>
            {hasFilters && <button type="button" onClick={() => applyFilters(() => { setSearch(''); setStatus(''); })}>Clear filters</button>}
          </div>
        )}

        <div className="admin-users-footer">
          <span>{pagination.total ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total}` : 'No results'}</span>
          <div>
            <button type="button" aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page - 1 })); }}><ChevronLeft size={15} /> Previous</button>
            <span>Page {pagination.page} of {Math.max(pagination.pages, 1)}</span>
            <button type="button" aria-label="Next page" disabled={pagination.page >= pagination.pages || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page + 1 })); }}>Next <ChevronRight size={15} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}
