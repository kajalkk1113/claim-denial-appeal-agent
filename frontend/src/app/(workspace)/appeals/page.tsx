'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, FileCheck2, FilePlus2, LoaderCircle } from 'lucide-react';
import { api, APPEAL_STATUSES, getApiError, type AppealStatus, type UserAppealListItem } from '@/lib/api';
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

export default function AppealsPage() {
  const { showToast } = useToast();
  const [appeals, setAppeals] = useState<UserAppealListItem[]>([]);
  const [pagination, setPagination] = useState(initialPagination);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get<{ data: UserAppealListItem[]; pagination: Pagination }>('/appeals', {
      params: { page: pagination.page, limit: pagination.limit, status },
    })
      .then(({ data }) => {
        if (!active) return;
        setAppeals(data.data);
        setPagination(data.pagination);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Unable to load appeals.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [pagination.page, pagination.limit, status, refreshKey, showToast]);

  function changeStatus(value: string) {
    setLoading(true);
    setPagination((current) => ({ ...current, page: 1 }));
    setStatus(value);
  }

  return (
    <div className="simple-page appeals-page">
      <div className="page-heading">
        <div><div className="eyebrow">APPEAL WORKSPACE</div><h1>Appeals</h1><p>Write appeal drafts, submit them for review, and follow their status.</p></div>
        <Link className="button button-primary" href="/appeals/new"><FilePlus2 size={16} /> New appeal draft</Link>
      </div>

      <section className="section-card simple-list-card">
        <div className="section-card-heading">
          <div><h2>Your appeal letters</h2><p>Drafts are manually written and stored securely with their claim.</p></div>
          <label className="appeal-filter">
            <span className="sr-only">Filter appeals by status</span>
            <select value={status} onChange={(event) => changeStatus(event.target.value)}>
              <option value="">All statuses</option>
              {APPEAL_STATUSES.map((appealStatus) => <option value={appealStatus} key={appealStatus}>{appealStatus}</option>)}
            </select>
          </label>
        </div>
        {loading ? (
          <div className="appeal-list-loading" role="status"><LoaderCircle size={18} className="spin" /> Loading appeal letters…</div>
        ) : loadError ? (
          <div className="appeal-list-error" role="alert"><FileCheck2 size={20} /><span><strong>Appeals could not be loaded</strong><small>{loadError}</small></span><button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button></div>
        ) : appeals.length ? (
          <>
            <div className="appeal-list">
              {appeals.map((appeal) => (
                <Link className="appeal-row" key={appeal._id} href={`/appeals/${appeal._id}`}>
                  <span className="appeal-file-icon"><FileCheck2 size={18} /></span>
                  <span className="appeal-row-copy">
                    <strong>{appeal.title}</strong>
                    <small>{appeal.claim ? `${appeal.claim.claimNumber} · ${appeal.claim.patientName} · ${appeal.claim.insuranceProvider}` : 'Related claim unavailable'}</small>
                  </span>
                  <span className={statusClass(appeal.status)}>{appeal.status}</span>
                  <time>{formatDate(appeal.updatedAt)}</time>
                  <ArrowRight size={16} className="quiet-icon appeal-row-arrow" />
                </Link>
              ))}
            </div>
            <div className="appeal-list-footer">
              <span>{pagination.total ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total}` : 'No results'}</span>
              <div>
                <button type="button" aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page - 1 })); }}><ChevronLeft size={15} /> Previous</button>
                <span>Page {pagination.page} of {Math.max(pagination.pages, 1)}</span>
                <button type="button" aria-label="Next page" disabled={pagination.page >= pagination.pages || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page + 1 })); }}>Next <ChevronRight size={15} /></button>
              </div>
            </div>
          </>
        ) : (
          <div className="empty-dashboard">
            <div className="empty-icon"><FileCheck2 size={22} /></div>
            <h3>{status ? 'No appeals match this status' : 'No appeal letters yet'}</h3>
            <p>{status ? 'Choose another status or clear the filter.' : 'Create a manual draft for a denied claim, then submit it for an administrator to review.'}</p>
            {status ? <button className="button button-outline" type="button" onClick={() => changeStatus('')}>Clear filter</button> : <Link className="button button-primary" href="/appeals/new"><FilePlus2 size={16} /> Create a draft</Link>}
          </div>
        )}
      </section>
    </div>
  );
}
