'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  Microscope,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, getApiError, type AdminAIAnalysisListItem, type AIAnalysisStatus } from '@/lib/api';
import { useToast } from '@/lib/toast';

interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

const initialPagination: Pagination = { page: 1, limit: 10, total: 0, pages: 0 };
const analysisStatuses: AIAnalysisStatus[] = ['pending', 'processing', 'completed', 'failed'];

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function statusClass(status: AIAnalysisStatus): string {
  return `admin-ai-status status-${status}`;
}

export default function AdminAIAnalyses() {
  const { showToast } = useToast();
  const [analyses, setAnalyses] = useState<AdminAIAnalysisListItem[]>([]);
  const [pagination, setPagination] = useState(initialPagination);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [reviewStatus, setReviewStatus] = useState('');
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
    api.get<{ data: AdminAIAnalysisListItem[]; pagination: Pagination }>('/admin/ai-analyses', {
      params: {
        page: pagination.page,
        limit: pagination.limit,
        search: query,
        status,
        reviewStatus,
        sort,
      },
    })
      .then(({ data }) => {
        if (!active) return;
        setAnalyses(data.data);
        setPagination(data.pagination);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load AI analysis records.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [pagination.page, pagination.limit, query, status, reviewStatus, sort, refreshKey, showToast]);

  function applyFilters(update: () => void) {
    setLoading(true);
    setPagination((current) => ({ ...current, page: 1 }));
    update();
  }

  const hasFilters = Boolean(query || status || reviewStatus);

  return (
    <div className="admin-ai-page">
      <div className="admin-page-heading">
        <div><div className="admin-eyebrow">AI OVERSIGHT</div><h1>AI analysis monitoring</h1><p>Inspect recorded Gemini results and ensure a human reviews completed recommendations.</p></div>
        <span className="admin-users-count"><Microscope size={16} />{loading ? 'Updating…' : `${pagination.total} analysis records`}</span>
      </div>

      <div className="admin-ai-safety-banner"><ShieldCheck size={17} /><span><strong>Human review required</strong><small>AI-generated analysis is informational only. A qualified human must review it before any recommendation is used or any appeal is submitted.</small></span></div>

      <section className="admin-panel admin-users-panel">
        <div className="admin-users-toolbar">
          <div className="admin-users-toolbar-title"><div><h2>Analysis records</h2><p>Search source IDs, claim details, denial codes, explanations, or recommendations</p></div></div>
          <div className="admin-users-filters">
            <label className="admin-search-field admin-ai-search"><Search size={16} /><input value={search} onChange={(event) => applyFilters(() => setSearch(event.target.value))} placeholder="Search analysis records" aria-label="Search AI analyses" />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}</label>
            <label className="admin-select-filter"><span className="sr-only">Filter by analysis status</span><select value={status} onChange={(event) => applyFilters(() => setStatus(event.target.value))}><option value="">All statuses</option>{analysisStatuses.map((value) => <option value={value} key={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
            <label className="admin-select-filter"><span className="sr-only">Filter by human review status</span><select value={reviewStatus} onChange={(event) => applyFilters(() => setReviewStatus(event.target.value))}><option value="">All review states</option><option value="not_ready">Not ready</option><option value="required">Review required</option><option value="reviewed">Reviewed</option></select></label>
            <button type="button" className="admin-sort-button" onClick={() => { setLoading(true); setSort((current) => current === 'newest' ? 'oldest' : 'newest'); }}>{sort === 'newest' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}{sort === 'newest' ? 'Newest' : 'Oldest'}</button>
          </div>
        </div>

        {loading ? <div className="admin-users-skeleton" role="status" aria-label="Loading AI analyses">{Array.from({ length: 5 }, (_, index) => <div key={index}><span /><span /><span /><span /></div>)}</div> : loadError ? (
          <div className="admin-users-error" role="alert"><Microscope size={19} /><div><strong>AI analyses could not be loaded</strong><span>{loadError}</span></div><button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button></div>
        ) : analyses.length ? (
          <div className="admin-users-table-scroll">
            <table className="admin-users-table admin-ai-table">
              <thead><tr><th>Claim / denial</th><th>AI model</th><th>Analysis status</th><th>Human review</th><th>Recorded</th><th><span className="sr-only">Analysis details</span></th></tr></thead>
              <tbody>
                {analyses.map((analysis) => (
                  <tr key={analysis._id}>
                    <td><div className="admin-ai-claim"><span className="admin-claim-icon"><Microscope size={15} /></span><span><strong>{analysis.claim?.claimNumber ?? 'Claim unavailable'}</strong><small>{analysis.claim ? `${analysis.claim.patientName} · ${analysis.denialCode ?? analysis.claim.denialCode}` : analysis.denialCode ?? 'Denial code unavailable'}</small></span></div></td>
                    <td><span className="admin-ai-model">{analysis.provider}</span><small className="admin-ai-model-name">{analysis.model}</small></td>
                    <td><span className={statusClass(analysis.status)}>{analysis.status}</span></td>
                    <td><span className={`admin-ai-review ${analysis.humanReviewStatus}`}>{analysis.humanReviewStatus === 'required' ? 'Review required' : analysis.humanReviewStatus === 'reviewed' ? 'Reviewed' : 'Not ready'}</span></td>
                    <td className="admin-registration-date">{formatDate(analysis.createdAt)}</td>
                    <td><Link className="admin-row-action admin-claim-view" href={`/admin/ai-analysis/${analysis._id}`} aria-label={`Inspect analysis for ${analysis.claim?.claimNumber ?? 'claim'}`} title="Inspect analysis"><Eye size={15} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-users-empty"><span><Microscope size={22} /></span><h3>{hasFilters ? 'No matching analyses' : 'No analysis records yet'}</h3><p>{hasFilters ? 'Try another search or clear the selected filters.' : 'No analysis has been run or recorded in the system. Results will appear here only after an approved internal analysis processor records them.'}</p>{hasFilters && <button type="button" onClick={() => applyFilters(() => { setSearch(''); setStatus(''); setReviewStatus(''); })}>Clear filters</button>}</div>
        )}

        <div className="admin-users-footer">
          <span>{pagination.total ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total}` : 'No results'}</span>
          <div><button type="button" aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page - 1 })); }}><ChevronLeft size={15} /> Previous</button><span>Page {pagination.page} of {Math.max(pagination.pages, 1)}</span><button type="button" aria-label="Next page" disabled={pagination.page >= pagination.pages || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page + 1 })); }}>Next <ChevronRight size={15} /></button></div>
        </div>
      </section>
    </div>
  );
}
