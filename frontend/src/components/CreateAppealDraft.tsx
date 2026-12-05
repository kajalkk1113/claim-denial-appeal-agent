'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, FileCheck2, LoaderCircle, ShieldCheck } from 'lucide-react';
import { api, getApiError, type ClaimRecord } from '@/lib/api';
import { useToast } from '@/lib/toast';

export default function CreateAppealDraft() {
  const router = useRouter();
  const { showToast } = useToast();
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [claimId, setClaimId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ data: ClaimRecord[] }>('/claims', {
      params: { limit: 100, status: 'Denied,Appeal Drafted,Appealed' },
    })
      .then(({ data }) => {
        if (!active) return;
        setClaims(data.data);
        setClaimId(data.data[0]?._id ?? '');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load eligible claims.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showToast]);

  async function createDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!claimId) return;
    setSaving(true);
    try {
      const { data } = await api.post<{ data: { _id: string } }>('/appeals', {
        claimId,
        title,
        content,
      });
      showToast('Appeal draft created.');
      router.push(`/appeals/${data.data._id}`);
    } catch (error) {
      showToast(getApiError(error, 'Unable to create appeal draft.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="simple-page appeals-page">
      <Link className="back-link" href="/appeals"><ArrowLeft size={16} /> Back to appeals</Link>
      <div className="page-heading"><div><div className="eyebrow">MANUAL APPEAL WORKFLOW</div><h1>Create an appeal draft</h1><p>Write a draft based on the claim and denial details, then submit it for administrator review.</p></div></div>
      <section className="section-card appeal-editor-card">
        <div className="section-card-heading"><div><h2>Draft letter</h2><p>Your draft is not sent to an insurer when submitted for review.</p></div><FileCheck2 className="quiet-icon" size={20} /></div>
        {loading ? <div className="appeal-list-loading" role="status"><LoaderCircle size={18} className="spin" /> Loading eligible claims…</div> : loadError ? (
          <div className="appeal-list-error" role="alert"><FileCheck2 size={20} /><span><strong>Claims could not be loaded</strong><small>{loadError}</small></span></div>
        ) : !claims.length ? (
          <div className="empty-dashboard"><div className="empty-icon"><FileCheck2 size={22} /></div><h3>No appealable claims found</h3><p>Only claims currently marked denied or in an appeal stage can be linked to a draft.</p><Link className="button button-outline" href="/claims">Review your claims</Link></div>
        ) : (
          <form className="appeal-editor-form" onSubmit={(event) => void createDraft(event)}>
            <label>
              <span>Claim</span>
              <select required value={claimId} onChange={(event) => setClaimId(event.target.value)} disabled={saving}>
                {claims.map((claim) => <option value={claim._id} key={claim._id}>{claim.claimNumber} · {claim.patientName} · {claim.insuranceProvider}</option>)}
              </select>
            </label>
            <label>
              <span>Letter title</span>
              <input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="For example: Appeal of claim denial" disabled={saving} />
              <small>{title.length}/160 characters</small>
            </label>
            <label>
              <span>Appeal letter</span>
              <textarea required maxLength={15000} rows={16} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Write the appeal letter. Include only information appropriate for your organization's workflow." disabled={saving} />
              <small>{content.length}/15,000 characters · Plain text only</small>
            </label>
            <div className="appeal-editor-notice"><ShieldCheck size={16} /><span><strong>Manual draft — no AI-generated text</strong><small>Submitting this draft creates a review request for an administrator; it does not transmit the letter to an insurer.</small></span></div>
            <div className="appeal-editor-actions">
              <Link href="/appeals" className="button button-outline">Cancel</Link>
              <button type="submit" className="button button-primary" disabled={saving || !title.trim() || !content.trim()}>
                {saving ? <><LoaderCircle size={15} className="spin" /> Creating…</> : 'Save draft'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
