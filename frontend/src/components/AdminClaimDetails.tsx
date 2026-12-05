'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  FileCheck2,
  FileText,
  LoaderCircle,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api, CLAIM_STATUSES, getApiError, type AdminClaimRecord, type ClaimStatus } from '@/lib/api';
import { useToast } from '@/lib/toast';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

function formatDate(value?: string | null): string {
  if (!value) return 'Not recorded';
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date);
}

function formatDateTime(value?: string): string {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function dateInputValue(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function statusClass(status: ClaimStatus): string {
  return `admin-claim-status status-${status.toLowerCase().replaceAll(' ', '-')}`;
}

export default function AdminClaimDetails({ claimId }: { claimId: string }) {
  const { showToast } = useToast();
  const [claim, setClaim] = useState<AdminClaimRecord | null>(null);
  const [status, setStatus] = useState<ClaimStatus>('Submitted');
  const [appealDate, setAppealDate] = useState('');
  const [recoveryDate, setRecoveryDate] = useState('');
  const [recoveryAmount, setRecoveryAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [documentError, setDocumentError] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminClaimRecord }>(`/admin/claims/${claimId}`)
      .then(({ data }) => {
        if (!active) return;
        setClaim(data.data);
        setStatus(data.data.status);
        setAppealDate(dateInputValue(data.data.appealDate));
        setRecoveryDate(dateInputValue(data.data.recoveryDate));
        setRecoveryAmount(data.data.recoveryAmount == null ? '' : String(data.data.recoveryAmount));
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load claim details.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [claimId, showToast]);

  useEffect(() => {
    if (!claim?.uploadedDocument) return;
    let active = true;
    let objectUrl = '';
    api.get<Blob>(`/admin/claims/${claimId}/document`, { responseType: 'blob' })
      .then(({ data }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(data);
        setDocumentUrl(objectUrl);
        setDocumentError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load the claim document.');
        setDocumentError(message);
        showToast(message, 'error');
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setDocumentUrl('');
    };
  }, [claim?.uploadedDocument, claimId, showToast]);

  async function saveReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!claim) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ data: AdminClaimRecord }>(`/admin/claims/${claimId}/status`, {
        status,
        appealDate: appealDate || null,
        ...(status === 'Recovered'
          ? {
              recoveryDate: recoveryDate || null,
              recoveryAmount: recoveryAmount === '' ? null : Number(recoveryAmount),
            }
          : {}),
      });
      setClaim(data.data);
      setStatus(data.data.status);
      setAppealDate(dateInputValue(data.data.appealDate));
      setRecoveryDate(dateInputValue(data.data.recoveryDate));
      setRecoveryAmount(data.data.recoveryAmount == null ? '' : String(data.data.recoveryAmount));
      showToast('Claim review details saved.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to save claim review.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="admin-claim-detail-loading" role="status"><LoaderCircle size={20} className="spin" /> Loading claim details…</div>;
  }

  if (loadError || !claim) {
    return (
      <div className="admin-claims-page">
        <Link className="admin-back-link" href="/admin/claims"><ArrowLeft size={15} /> Back to claims</Link>
        <div className="admin-load-error" role="alert">
          <FileText size={19} /><div><strong>Claim details could not be loaded</strong><span>{loadError || 'Claim not found.'}</span></div>
          <button type="button" onClick={() => window.location.reload()}>Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-claims-page">
      <Link className="admin-back-link" href="/admin/claims"><ArrowLeft size={15} /> Back to claims</Link>

      <div className="admin-page-heading admin-claim-detail-heading">
        <div>
          <div className="admin-eyebrow">CLAIM REVIEW</div>
          <h1>{claim.claimNumber}</h1>
          <p>Submitted {formatDate(claim.submissionDate)} · Last updated {formatDate(claim.updatedAt)}</p>
        </div>
        <span className={statusClass(claim.status)}>{claim.status}</span>
      </div>

      <div className="admin-claim-detail-grid">
        <div className="admin-claim-detail-main">
          <section className="admin-panel admin-claim-info-panel">
            <header className="admin-detail-panel-heading"><span><UserRound size={16} /></span><div><h2>Claim and patient information</h2><p>Claim data from the submitting account</p></div></header>
            <div className="admin-claim-facts">
              <ClaimFact label="Claim ID" value={claim.claimNumber} />
              <ClaimFact label="Patient name" value={claim.patientName} />
              <ClaimFact label="Patient reference" value={claim.patientId} />
              <ClaimFact label="Provider" value={claim.providerName} />
              <ClaimFact label="Insurance provider" value={claim.insuranceProvider} />
              <ClaimFact label="Policy number" value={claim.policyNumber || 'Not provided'} />
              <ClaimFact label="Date of service" value={formatDate(claim.serviceDate)} />
              <ClaimFact label="Submission date" value={formatDate(claim.submissionDate)} />
              <ClaimFact label="Claim amount" value={currency.format(claim.claimAmount)} emphasized />
              <ClaimFact label="Denied amount" value={currency.format(claim.deniedAmount)} emphasized />
              <ClaimFact label="Recorded recovery amount" value={claim.recoveryAmount == null ? 'Not recorded' : currency.format(claim.recoveryAmount)} emphasized />
              <ClaimFact label="Recovery date" value={formatDate(claim.recoveryDate)} />
              <ClaimFact label="Diagnosis code" value={claim.diagnosisCode} />
              <ClaimFact label="Claim owner" value={claim.createdBy ? `${claim.createdBy.name} · ${claim.createdBy.email}` : 'Account unavailable'} />
            </div>
          </section>

          <section className="admin-panel admin-denial-panel">
            <header className="admin-detail-panel-heading"><span className="denial-icon"><ShieldCheck size={16} /></span><div><h2>Denial information</h2><p>Recorded insurer response</p></div></header>
            <div className="admin-denial-facts">
              <div><span>Denial code</span><strong>{claim.denialCode}</strong></div>
              <div><span>Denial reason</span><p>{claim.denialReason}</p></div>
            </div>
          </section>

          <section className="admin-panel admin-document-panel">
            <header className="admin-detail-panel-heading"><span><FileCheck2 size={16} /></span><div><h2>Supporting document</h2><p>Private claim attachment, accessible to administrators</p></div></header>
            {claim.uploadedDocument ? (
              <>
                <div className="admin-document-file"><FileText size={16} /><span><strong>{claim.uploadedDocument.originalName}</strong><small>{(claim.uploadedDocument.size / 1024 / 1024).toFixed(2)} MB · PDF</small></span></div>
                {documentError ? <div className="admin-document-error" role="alert">{documentError}</div> : documentUrl ? <iframe className="admin-document-preview" src={documentUrl} title={`Supporting document for ${claim.claimNumber}`} /> : <div className="admin-document-loading"><LoaderCircle size={16} className="spin" /> Loading secure preview…</div>}
              </>
            ) : <div className="admin-detail-empty">No supporting document was uploaded with this claim.</div>}
          </section>
        </div>

        <aside className="admin-claim-detail-side">
          <section className="admin-panel admin-review-panel">
            <header className="admin-detail-panel-heading"><span><Check size={16} /></span><div><h2>Review and update</h2><p>Changes are recorded in the claim history</p></div></header>
            <form onSubmit={(event) => void saveReview(event)} className="admin-review-form">
              <label>
                <span>Claim status</span>
                <select value={status} onChange={(event) => setStatus(event.target.value as ClaimStatus)} disabled={saving}>
                  {CLAIM_STATUSES.map((claimStatus) => <option value={claimStatus} key={claimStatus}>{claimStatus}</option>)}
                </select>
              </label>
              <label>
                <span>Appeal date <small>(optional)</small></span>
                <input type="date" value={appealDate} onChange={(event) => setAppealDate(event.target.value)} disabled={saving} />
              </label>
              {status === 'Recovered' && <>
                <label>
                  <span>Recorded recovery amount <small>(optional)</small></span>
                  <input type="number" min="0" step="0.01" value={recoveryAmount} onChange={(event) => setRecoveryAmount(event.target.value)} disabled={saving} placeholder="Enter documented amount" />
                </label>
                <label>
                  <span>Recovery date <small>(optional)</small></span>
                  <input type="date" value={recoveryDate} onChange={(event) => setRecoveryDate(event.target.value)} disabled={saving} />
                </label>
              </>}
              <p className="admin-review-note"><ShieldCheck size={14} /> Status updates are stored with the reviewing administrator and timestamp.</p>
              <button type="submit" className="admin-review-save" disabled={saving}>
                {saving ? <><LoaderCircle size={15} className="spin" /> Saving…</> : <><Check size={15} /> Save review</>}
              </button>
            </form>
          </section>

          <section className="admin-panel admin-activity-panel">
            <header className="admin-detail-panel-heading"><span><Clock3 size={16} /></span><div><h2>Claim activity</h2><p>Recorded user and administrator actions</p></div></header>
            {claim.activityHistory.length ? (
              <ol className="admin-claim-timeline">
                {[...claim.activityHistory].reverse().map((activity) => (
                  <li key={activity.id || `${activity.action}-${activity.createdAt}`}>
                    <span className={`admin-timeline-dot ${activity.actorRole}`} />
                    <div>
                      <strong>{activity.action === 'created' ? 'Claim submitted' : activity.action === 'status_changed' ? 'Status changed' : 'Claim updated'}</strong>
                      {activity.action === 'status_changed' && activity.fromStatus && activity.toStatus && <p>{activity.fromStatus} <i>→</i> {activity.toStatus}</p>}
                      <small>{activity.actorName} · {formatDateTime(activity.createdAt)}</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : <div className="admin-detail-empty">No activity history has been recorded for this claim yet.</div>}
          </section>

          <section className="admin-claim-date-card">
            <CalendarDays size={17} />
            <span><small>Appeal date</small><strong>{formatDate(claim.appealDate)}</strong></span>
          </section>
        </aside>
      </div>
    </div>
  );
}

function ClaimFact({ label, value, emphasized = false }: { label: string; value: string; emphasized?: boolean }) {
  return <div className="admin-claim-fact"><span>{label}</span><strong className={emphasized ? 'emphasized' : ''}>{value}</strong></div>;
}
