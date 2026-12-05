'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Clock3,
  FileCheck2,
  LoaderCircle,
  MessageSquareText,
  Send,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { api, getApiError, type AdminAppealRecord, type AppealStatus } from '@/lib/api';
import { useToast } from '@/lib/toast';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date);
}

function formatDateTime(value?: string): string {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function statusClass(status: AppealStatus): string {
  return `appeal-status status-${status.toLowerCase().replaceAll(' ', '-')}`;
}

function historyLabel(action: string): string {
  switch (action) {
    case 'created': return 'Draft created';
    case 'edited': return 'Draft edited';
    case 'submitted': return 'Submitted for review';
    case 'approved': return 'Appeal approved';
    case 'changes_requested': return 'Changes requested';
    case 'rejected': return 'Appeal rejected';
    case 'marked_submitted': return 'Marked submitted to payer';
    default: return 'Appeal updated';
  }
}

export default function AdminAppealDetails() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [appeal, setAppeal] = useState<AdminAppealRecord | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminAppealRecord }>(`/admin/appeals/${id}`)
      .then(({ data }) => {
        if (!active) return;
        setAppeal(data.data);
        setReviewNote('');
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load appeal details.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, refreshKey, showToast]);

  async function review(decision: 'approve' | 'request_changes' | 'reject') {
    if (!appeal) return;
    const note = reviewNote.trim();
    if ((decision === 'request_changes' || decision === 'reject') && !note) {
      showToast('Add a review note before requesting changes or rejecting this appeal.', 'error');
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.patch<{ data: AdminAppealRecord }>(`/admin/appeals/${id}/review`, { decision, note });
      setAppeal(data.data);
      setReviewNote('');
      showToast(decision === 'approve' ? 'Appeal approved.' : decision === 'request_changes' ? 'Changes requested from the user.' : 'Appeal rejected.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to save appeal review.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function markSubmitted() {
    setSaving(true);
    try {
      const { data } = await api.patch<{ data: AdminAppealRecord }>(`/admin/appeals/${id}/status`, { status: 'Submitted' });
      setAppeal(data.data);
      showToast('Appeal marked as submitted to the payer.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to update appeal status.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="admin-claim-detail-loading" role="status"><LoaderCircle size={20} className="spin" /> Loading appeal details…</div>;
  if (!appeal) {
    return (
      <div className="admin-appeals-page">
        <Link className="admin-back-link" href="/admin/appeals"><ArrowLeft size={15} /> Back to appeals</Link>
        <div className="admin-load-error" role="alert"><FileCheck2 size={19} /><div><strong>Appeal details could not be loaded</strong><span>{loadError || 'Appeal not found.'}</span></div><button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button></div>
      </div>
    );
  }

  return (
    <div className="admin-appeals-page">
      <Link className="admin-back-link" href="/admin/appeals"><ArrowLeft size={15} /> Back to appeals</Link>
      <div className="admin-page-heading admin-appeal-detail-heading">
        <div><div className="admin-eyebrow">LETTER REVIEW</div><h1>{appeal.title}</h1><p>Created {formatDate(appeal.createdAt)} · Last updated {formatDate(appeal.updatedAt)}</p></div>
        <span className={statusClass(appeal.status)}>{appeal.status}</span>
      </div>

      <div className="admin-appeal-detail-grid">
        <div className="admin-appeal-detail-main">
          <section className="admin-panel admin-letter-preview-panel">
            <header className="admin-detail-panel-heading"><span><FileCheck2 size={16} /></span><div><h2>Appeal letter preview</h2><p>User-authored plain text · Not AI-generated</p></div></header>
            <article className="admin-letter-preview">{appeal.content}</article>
          </section>

          <section className="admin-panel admin-activity-panel">
            <header className="admin-detail-panel-heading"><span><Clock3 size={16} /></span><div><h2>Appeal activity</h2><p>Draft changes and administrator decisions</p></div></header>
            {appeal.reviewHistory.length ? (
              <ol className="admin-claim-timeline">
                {[...appeal.reviewHistory].reverse().map((entry) => (
                  <li key={entry.id || `${entry.action}-${entry.createdAt}`}>
                    <span className={`admin-timeline-dot ${entry.actorRole}`} />
                    <div><strong>{historyLabel(entry.action)}</strong><small>{entry.actorName} · {formatDateTime(entry.createdAt)}</small>{entry.note && <p>{entry.note}</p>}</div>
                  </li>
                ))}
              </ol>
            ) : <div className="admin-detail-empty">No activity has been recorded.</div>}
          </section>
        </div>

        <aside className="admin-appeal-detail-side">
          <section className="admin-panel admin-review-panel">
            <header className="admin-detail-panel-heading"><span><MessageSquareText size={16} /></span><div><h2>Administrator review</h2><p>Decisions are recorded in appeal history</p></div></header>
            {appeal.status === 'Pending Review' ? (
              <div className="admin-review-form">
                <label><span>Review note <small>(required for changes or rejection)</small></span><textarea rows={5} maxLength={2000} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} disabled={saving} placeholder="Explain the requested changes or rejection reason." /><small className="admin-review-count">{reviewNote.length}/2,000 characters</small></label>
                <p className="admin-review-note"><ShieldCheck size={14} /> Approving this letter does not submit it to the insurer. Submission is recorded separately.</p>
                <div className="admin-appeal-review-actions">
                  <button type="button" className="admin-review-save" disabled={saving} onClick={() => void review('approve')}>{saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Approve</button>
                  <button type="button" className="admin-review-change" disabled={saving || !reviewNote.trim()} onClick={() => void review('request_changes')}>{saving ? <LoaderCircle size={15} className="spin" /> : <MessageSquareText size={15} />} Request changes</button>
                  <button type="button" className="admin-review-reject" disabled={saving || !reviewNote.trim()} onClick={() => void review('reject')}>{saving ? <LoaderCircle size={15} className="spin" /> : <X size={15} />} Reject</button>
                </div>
              </div>
            ) : appeal.status === 'Approved' ? (
              <div className="admin-review-form">
                <div className="admin-review-result approved"><Check size={16} /><span><strong>Approved</strong><small>This letter is ready to be submitted to the payer.</small></span></div>
                <button type="button" className="admin-review-save" disabled={saving} onClick={() => void markSubmitted()}>{saving ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />} Mark as submitted</button>
              </div>
            ) : (
              <div className="admin-review-form">
                <div className={`admin-review-result ${appeal.status.toLowerCase().replaceAll(' ', '-')}`}>
                  <ShieldCheck size={16} />
                  <span><strong>{appeal.status}</strong><small>{appeal.status === 'Draft' ? 'The user may revise and resubmit this letter.' : appeal.status === 'Submitted' ? 'This letter has been marked as submitted to the payer.' : 'This appeal was rejected.'}</small></span>
                </div>
                {appeal.reviewerNote && <div className="admin-review-feedback"><strong>Latest review note</strong><p>{appeal.reviewerNote}</p></div>}
              </div>
            )}
          </section>

          <section className="admin-panel admin-appeal-related-panel">
            <header className="admin-detail-panel-heading"><span><UserRound size={16} /></span><div><h2>Related claim and user</h2><p>Appeal ownership and denial context</p></div></header>
            {appeal.claim && (
              <div className="admin-appeal-claim-facts">
                <div><span>Claim</span><strong>{appeal.claim.claimNumber}</strong></div>
                <div><span>Patient reference</span><strong>{appeal.claim.patientName} · {appeal.claim.patientId}</strong></div>
                <div><span>Insurance provider</span><strong>{appeal.claim.insuranceProvider}</strong></div>
                <div><span>Denial code</span><strong>{appeal.claim.denialCode}</strong></div>
                <div><span>Claim amount</span><strong>{currency.format(appeal.claim.claimAmount)}</strong></div>
                <div><span>Denied amount</span><strong>{currency.format(appeal.claim.deniedAmount)}</strong></div>
                <div className="admin-appeal-denial"><span>Denial reason</span><p>{appeal.claim.denialReason}</p></div>
                <Link className="admin-appeal-claim-link" href={`/admin/claims/${appeal.claim.id}`}>Open claim record <ArrowLeft size={14} /></Link>
              </div>
            )}
            {!appeal.claim && <div className="admin-detail-empty">Related claim is unavailable.</div>}
            <div className="admin-appeal-owner-card"><span className="admin-user-avatar">{appeal.owner?.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() ?? '?'}</span><span><strong>{appeal.owner?.name ?? 'Account unavailable'}</strong><small>{appeal.owner?.email ?? ''}</small></span></div>
          </section>
        </aside>
      </div>
    </div>
  );
}
