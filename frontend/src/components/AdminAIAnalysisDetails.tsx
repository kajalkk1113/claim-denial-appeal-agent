'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  AlertTriangle,
  Check,
  FileText,
  LoaderCircle,
  Microscope,
  ShieldCheck,
} from 'lucide-react';
import { api, getApiError, type AdminAIAnalysisRecord, type AIAnalysisStatus } from '@/lib/api';
import { useToast } from '@/lib/toast';

function formatDateTime(value?: string): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function statusClass(status: AIAnalysisStatus): string {
  return `admin-ai-status status-${status}`;
}

export default function AdminAIAnalysisDetails() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [analysis, setAnalysis] = useState<AdminAIAnalysisRecord | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminAIAnalysisRecord }>(`/admin/ai-analyses/${id}`)
      .then(({ data }) => {
        if (!active) return;
        setAnalysis(data.data);
        setReviewNote('');
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load AI analysis details.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, refreshKey, showToast]);

  async function markReviewed() {
    if (!analysis) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ data: AdminAIAnalysisRecord }>(`/admin/ai-analyses/${id}/review`, { reviewNote });
      setAnalysis(data.data);
      setReviewNote('');
      showToast('Human review recorded.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to record human review.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="admin-claim-detail-loading" role="status"><LoaderCircle size={20} className="spin" /> Loading AI analysis…</div>;
  if (!analysis) {
    return (
      <div className="admin-ai-page">
        <Link className="admin-back-link" href="/admin/ai-analysis"><ArrowLeft size={15} /> Back to AI analysis</Link>
        <div className="admin-load-error" role="alert"><Microscope size={19} /><div><strong>Analysis details could not be loaded</strong><span>{loadError || 'Analysis not found.'}</span></div><button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button></div>
      </div>
    );
  }

  return (
    <div className="admin-ai-page">
      <Link className="admin-back-link" href="/admin/ai-analysis"><ArrowLeft size={15} /> Back to AI analysis</Link>
      <div className="admin-page-heading admin-ai-detail-heading">
        <div><div className="admin-eyebrow">AI RESULT INSPECTION</div><h1>{analysis.claim?.claimNumber ?? 'Claim unavailable'}</h1><p>{analysis.provider} · {analysis.model} · Recorded {formatDateTime(analysis.createdAt)}</p></div>
        <span className={statusClass(analysis.status)}>{analysis.status}</span>
      </div>

      <div className="admin-ai-safety-banner"><AlertTriangle size={17} /><span><strong>AI-generated content — human review required</strong><small>These results are decision support only, may be inaccurate or incomplete, and must not be used or submitted without appropriate human review.</small></span></div>

      <div className="admin-ai-detail-grid">
        <div className="admin-ai-detail-main">
          <section className="admin-panel admin-ai-result-panel">
            <header className="admin-detail-panel-heading"><span><Microscope size={16} /></span><div><h2>Recorded analysis results</h2><p>Source ID: {analysis.sourceId}</p></div></header>
            <div className="admin-ai-result-facts">
              <div><span>Denial code</span><strong>{analysis.denialCode || analysis.claim?.denialCode || 'Not recorded'}</strong></div>
              <div className="admin-ai-explanation"><span>Denial explanation</span><p>{analysis.denialExplanation || 'No explanation was recorded for this analysis.'}</p></div>
            </div>
          </section>

          <section className="admin-panel admin-ai-result-panel">
            <header className="admin-detail-panel-heading"><span><Check size={16} /></span><div><h2>AI-generated recommendations</h2><p>Suggestions are not verified findings</p></div></header>
            {analysis.recommendations.length ? <ul className="admin-ai-suggestion-list">{analysis.recommendations.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <div className="admin-detail-empty">No recommendations were recorded.</div>}
          </section>

          <section className="admin-panel admin-ai-result-panel">
            <header className="admin-detail-panel-heading"><span><FileText size={16} /></span><div><h2>Missing-document suggestions</h2><p>Suggestions from the recorded AI result</p></div></header>
            {analysis.missingDocuments.length ? <ul className="admin-ai-suggestion-list missing">{analysis.missingDocuments.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <div className="admin-detail-empty">No missing-document suggestions were recorded.</div>}
          </section>
        </div>

        <aside className="admin-ai-detail-side">
          <section className="admin-panel admin-review-panel">
            <header className="admin-detail-panel-heading"><span><ShieldCheck size={16} /></span><div><h2>Human review</h2><p>Record an administrator&apos;s inspection</p></div></header>
            <div className="admin-review-form">
              {analysis.humanReviewStatus === 'reviewed' ? (
                <>
                  <div className="admin-ai-review-result reviewed"><Check size={16} /><span><strong>Reviewed by {analysis.humanReviewedBy?.name ?? 'administrator'}</strong><small>{formatDateTime(analysis.humanReviewedAt)}</small></span></div>
                  {analysis.reviewNote && <div className="admin-review-feedback"><strong>Review note</strong><p>{analysis.reviewNote}</p></div>}
                </>
              ) : analysis.status === 'completed' ? (
                <>
                  <label><span>Review note <small>(optional)</small></span><textarea rows={5} maxLength={2000} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} disabled={saving} placeholder="Record what you checked or any limitations." /><small className="admin-review-count">{reviewNote.length}/2,000 characters</small></label>
                  <p className="admin-review-note"><ShieldCheck size={14} /> This records that an administrator inspected the analysis; it does not endorse or submit the recommendations.</p>
                  <button type="button" className="admin-review-save" disabled={saving} onClick={() => void markReviewed()}>{saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Mark reviewed</button>
                </>
              ) : <div className={`admin-ai-review-result ${analysis.status}`}><AlertTriangle size={16} /><span><strong>Review not available</strong><small>Only completed analyses can be marked reviewed.</small></span></div>}
            </div>
          </section>

          <section className="admin-panel admin-appeal-related-panel">
            <header className="admin-detail-panel-heading"><span><FileText size={16} /></span><div><h2>Related claim</h2><p>Claim data linked to this analysis record</p></div></header>
            {analysis.claim ? (
              <div className="admin-appeal-claim-facts">
                <div><span>Claim</span><strong>{analysis.claim.claimNumber}</strong></div>
                <div><span>Patient reference</span><strong>{analysis.claim.patientName} · {analysis.claim.patientId}</strong></div>
                <div><span>Provider</span><strong>{analysis.claim.providerName}</strong></div>
                <div><span>Insurer</span><strong>{analysis.claim.insuranceProvider}</strong></div>
                <div><span>Recorded denial code</span><strong>{analysis.claim.denialCode}</strong></div>
                <div className="admin-appeal-denial"><span>Claim denial reason</span><p>{analysis.claim.denialReason}</p></div>
                <Link className="admin-appeal-claim-link" href={`/admin/claims/${analysis.claim.id}`}>Open claim record <ArrowLeft size={14} /></Link>
              </div>
            ) : <div className="admin-detail-empty">Related claim is unavailable.</div>}
            {analysis.owner && <div className="admin-appeal-owner-card"><span className="admin-user-avatar">{analysis.owner.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span><span><strong>{analysis.owner.name}</strong><small>{analysis.owner.email}</small></span></div>}
          </section>
        </aside>
      </div>
    </div>
  );
}
