'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import { api, CLAIM_STATUSES, getApiError, type AdminClaimListItem, type ClaimStatus } from '@/lib/api';
import { useToast } from '@/lib/toast';

interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

const initialPagination: Pagination = { page: 1, limit: 10, total: 0, pages: 0 };
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function formatDate(value?: string | null): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function statusClass(status: ClaimStatus): string {
  return `admin-claim-status status-${status.toLowerCase().replaceAll(' ', '-')}`;
}

export default function AdminClaims() {
  const { showToast } = useToast();
  const [claims, setClaims] = useState<AdminClaimListItem[]>([]);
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
    api.get<{ data: AdminClaimListItem[]; pagination: Pagination }>('/admin/claims', {
      params: {
        page: pagination.page,
        limit: pagination.limit,
        search: query,
        status,
        sort,
      },
    })
      .then(({ data }) => {
        if (!active) return;
        setClaims(data.data);
        setPagination(data.pagination);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load claims.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [pagination.page, pagination.limit, query, status, sort, refreshKey, showToast]);

  function applyFilters(update: () => void) {
    setLoading(true);
    setPagination((current) => ({ ...current, page: 1 }));
    update();
  }

  const hasFilters = Boolean(query || status);

  return (
    <div className="admin-claims-page">
      <div className="admin-page-heading">
        <div>
          <div className="admin-eyebrow">CLAIMS OPERATIONS</div>
          <h1>Claim management</h1>
          <p>Review submitted claims, denial details, supporting documents, and appeal activity.</p>
        </div>
        <span className="admin-users-count"><FileText size={16} />{loading ? 'Updating…' : `${pagination.total} claims`}</span>
      </div>

      <section className="admin-panel admin-users-panel">
        <div className="admin-users-toolbar">
          <div className="admin-users-toolbar-title"><div><h2>All claims</h2><p>Search by claim ID, patient reference, or insurance provider</p></div></div>
          <div className="admin-users-filters">
            <label className="admin-search-field admin-claims-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => applyFilters(() => setSearch(event.target.value))}
                placeholder="Claim, patient, or insurer"
                aria-label="Search claims"
              />
              {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}
            </label>
            <label className="admin-select-filter">
              <span className="sr-only">Filter by claim status</span>
              <select value={status} onChange={(event) => applyFilters(() => setStatus(event.target.value))}>
                <option value="">All statuses</option>
                {CLAIM_STATUSES.map((claimStatus) => <option value={claimStatus} key={claimStatus}>{claimStatus}</option>)}
              </select>
            </label>
            <button type="button" className="admin-sort-button" onClick={() => { setLoading(true); setSort((current) => current === 'newest' ? 'oldest' : 'newest'); }}>
              {sort === 'newest' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
              {sort === 'newest' ? 'Newest' : 'Oldest'}
            </button>
          </div>
        </div>

        {loading ? <ClaimsTableSkeleton /> : loadError ? (
          <div className="admin-users-error" role="alert">
            <FileText size={19} /><div><strong>Claims could not be loaded</strong><span>{loadError}</span></div>
            <button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button>
          </div>
        ) : claims.length ? (
          <div className="admin-users-table-scroll">
            <table className="admin-users-table admin-claims-table">
              <thead><tr><th>Claim / patient</th><th>Insurance provider</th><th>Status</th><th>Claim amount</th><th>Submitted</th><th>Appeal date</th><th><span className="sr-only">Claim details</span></th></tr></thead>
              <tbody>
                {claims.map((claim) => (
                  <tr key={claim._id}>
                    <td><div className="admin-claim-identity"><span className="admin-claim-icon"><FileText size={15} /></span><span><strong>{claim.claimNumber}</strong><small>{claim.patientName} · Ref {claim.patientId}</small></span></div></td>
                    <td className="admin-claim-provider">{claim.insuranceProvider}</td>
                    <td><span className={statusClass(claim.status)}>{claim.status}</span></td>
                    <td className="admin-claim-amount">{currency.format(claim.claimAmount)}</td>
                    <td className="admin-registration-date">{formatDate(claim.submissionDate)}</td>
                    <td className="admin-registration-date">{formatDate(claim.appealDate)}</td>
                    <td><Link className="admin-row-action admin-claim-view" href={`/admin/claims/${claim._id}`} aria-label={`View claim ${claim.claimNumber}`} title="View claim"><Eye size={15} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-users-empty">
            <span><FileText size={22} /></span>
            <h3>{hasFilters ? 'No matching claims' : 'No claims submitted yet'}</h3>
            <p>{hasFilters ? 'Try another search or clear the selected filters.' : 'Submitted claims will appear here when available.'}</p>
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

function ClaimsTableSkeleton() {
  return (
    <div className="admin-users-skeleton" role="status" aria-label="Loading claims">
      {Array.from({ length: 5 }, (_, index) => <div key={index}><span /><span /><span /><span /></div>)}
      <LoaderCircle size={16} className="admin-claims-loading spin" />
    </div>
  );
}
