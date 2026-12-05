'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Check, Clock3, FileCheck2, LoaderCircle, Send, ShieldCheck } from 'lucide-react';
import { api, getApiError, type AppealStatus, type UserAppealRecord } from '@/lib/api';
import { useToast } from '@/lib/toast';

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

export default function UserAppealDetails() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [appeal, setAppeal] = useState<UserAppealRecord | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get<{ data: UserAppealRecord }>(`/appeals/${id}`)
      .then(({ data }) => {
        if (!active) return;
        setAppeal(data.data);
        setTitle(data.data.title);
        setContent(data.data.content);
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

  async function saveDraft(): Promise<UserAppealRecord> {
    if (!appeal) throw new Error('Appeal details are unavailable.');
    const { data } = await api.put<{ data: UserAppealRecord }>(`/appeals/${id}`, { title, content });
    setAppeal(data.data);
    setTitle(data.data.title);
    setContent(data.data.content);
    return data.data;
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await saveDraft();
      showToast('Appeal draft saved.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to save appeal draft.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function submitForReview() {
    if (!appeal) return;
    setSaving(true);
    try {
      if (title !== appeal.title || content !== appeal.content) await saveDraft();
      const { data } = await api.post<{ data: UserAppealRecord }>(`/appeals/${id}/submit`);
      setAppeal(data.data);
      setTitle(data.data.title);
      setContent(data.data.content);
      showToast('Appeal submitted for administrator review.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to submit appeal for review.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading-page" role="status"><LoaderCircle size={18} className="spin" /> Loading appeal…</div>;
  if (!appeal) {
    return (
      <div className="not-found-card">
        <div className="empty-icon"><FileCheck2 size={22} /></div><h2>{loadError ? 'Unable to load appeal' : 'Appeal not found'}</h2>
        <p>{loadError || 'This appeal may have been removed or is not in your workspace.'}</p>
        {loadError && <button className="button button-outline" type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button>}
        <Link className="button button-outline" href="/appeals"><ArrowLeft size={16} /> Back to appeals</Link>
      </div>
    );
  }

  const editable = appeal.status === 'Draft';
  const hasChanges = title !== appeal.title || content !== appeal.content;

  return (
    <div className="simple-page appeals-page">
      <Link className="back-link" href="/appeals"><ArrowLeft size={16} /> Back to appeals</Link>
      <div className="page-heading appeal-detail-heading">
        <div><div className="eyebrow">APPEAL LETTER</div><h1>{appeal.title}</h1><p>Last updated {formatDate(appeal.updatedAt)}</p></div>
        <span className={statusClass(appeal.status)}>{appeal.status}</span>
      </div>

      <div className="user-appeal-layout">
        <div className="user-appeal-main">
          {appeal.reviewerNote && (
            <section className="appeal-review-note" role="status"><ShieldCheck size={18} /><div><strong>Administrator feedback</strong><p>{appeal.reviewerNote}</p></div></section>
          )}
          <section className="section-card appeal-editor-card">
            <div className="section-card-heading"><div><h2>{editable ? 'Edit your draft' : 'Appeal letter'}</h2><p>{editable ? 'Update your letter before submitting it for review.' : 'This letter is read-only while it is under review or after a decision.'}</p></div><FileCheck2 className="quiet-icon" size={20} /></div>
            {editable ? (
              <form className="appeal-editor-form" onSubmit={(event) => void handleSave(event)}>
                <label><span>Letter title</span><input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} disabled={saving} /><small>{title.length}/160 characters</small></label>
                <label><span>Appeal letter</span><textarea required maxLength={15000} rows={18} value={content} onChange={(event) => setContent(event.target.value)} disabled={saving} /><small>{content.length}/15,000 characters · Plain text only</small></label>
                <div className="appeal-editor-notice"><ShieldCheck size={16} /><span><strong>Manual draft — no AI-generated text</strong><small>Sending for review does not submit the letter to an insurer.</small></span></div>
                <div className="appeal-editor-actions">
                  <button type="submit" className="button button-outline" disabled={saving || !hasChanges}>{saving ? <><LoaderCircle size={15} className="spin" /> Saving…</> : <><Check size={15} /> Save draft</>}</button>
                  <button type="button" className="button button-primary" disabled={saving || !title.trim() || !content.trim()} onClick={() => void submitForReview()}>{saving ? <><LoaderCircle size={15} className="spin" /> Working…</> : <><Send size={15} /> Submit for review</>}</button>
                </div>
              </form>
            ) : <article className="appeal-letter-preview">{appeal.content}</article>}
          </section>
        </div>

        <aside className="user-appeal-side">
          <section className="section-card appeal-related-card">
            <div className="section-card-heading"><div><h2>Related claim</h2><p>Appeal correspondence context</p></div></div>
            {appeal.claim ? (
              <div className="appeal-related-content">
                <strong>{appeal.claim.claimNumber}</strong><span>{appeal.claim.patientName} · Ref {appeal.claim.patientId}</span><span>{appeal.claim.insuranceProvider} · Denial {appeal.claim.denialCode}</span>
                <Link href={`/claims/${appeal.claim.id}`} className="text-link">View claim <ArrowLeft size={14} /></Link>
              </div>
            ) : <div className="appeal-related-content"><span>Related claim is unavailable.</span></div>}
          </section>

          <section className="section-card appeal-history-card">
            <div className="section-card-heading"><div><h2>Activity history</h2><p>Letter edits and review decisions</p></div><Clock3 className="quiet-icon" size={18} /></div>
            {appeal.reviewHistory.length ? (
              <ol className="appeal-history-list">
                {[...appeal.reviewHistory].reverse().map((entry) => (
                  <li key={entry.id || `${entry.action}-${entry.createdAt}`}>
                    <span className={`appeal-history-dot ${entry.actorRole}`} />
                    <div><strong>{historyLabel(entry.action)}</strong><small>{entry.actorName} · {formatDateTime(entry.createdAt)}</small>{entry.note && <p>{entry.note}</p>}</div>
                  </li>
                ))}
              </ol>
            ) : <div className="appeal-history-empty">No activity has been recorded.</div>}
          </section>
        </aside>
      </div>
    </div>
  );
}
