'use client';

import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HeartPulse, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api, getApiError } from '@/lib/api';
import { useToast } from '@/lib/toast';

const PASSWORD_MIN_LENGTH = 8;
const BCRYPT_MAX_BYTES = 72;

function subscribeToInvitationHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getInvitationToken(): string {
  return window.location.hash.slice(1);
}

export default function AdminInviteAcceptance() {
  const { showToast } = useToast();
  const router = useRouter();
  const token = useSyncExternalStore(subscribeToInvitationHash, getInvitationToken, () => '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (token) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!token) {
      setError('This invitation link is invalid or expired.');
      return;
    }
    if (
      password.length < PASSWORD_MIN_LENGTH ||
      new TextEncoder().encode(password).length > BCRYPT_MAX_BYTES
    ) {
      setError('Password must be at least 8 characters and no more than 72 bytes.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/admin/auth/accept-invite', { token, password, confirmPassword });
      setPassword('');
      setConfirmPassword('');
      showToast('Admin account created. Sign in with your new password.');
      router.replace('/admin/login');
    } catch (cause) {
      setError(getApiError(cause, 'Unable to accept this invitation.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        <Link href="/" className="admin-login-brand" aria-label="ClaimFlow AI home">
          <span><HeartPulse size={22} /></span>
          <strong>ClaimFlow <i>AI</i></strong>
        </Link>
        <div className="admin-login-icon"><ShieldCheck size={22} /></div>
        <div className="admin-login-eyebrow">SECURE ADMINISTRATION</div>
        <h1>Set your Admin password</h1>
        <p className="admin-login-description">Create a password to activate your administrator account.</p>

        <form className="admin-login-form" onSubmit={submit}>
          <label htmlFor="invite-password">Password</label>
          <span className="admin-login-input">
            <LockKeyhole size={17} />
            <input
              id="invite-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={BCRYPT_MAX_BYTES}
              required
              disabled={!token || submitting}
            />
          </span>
          <label htmlFor="invite-confirm-password">Confirm password</label>
          <span className="admin-login-input">
            <LockKeyhole size={17} />
            <input
              id="invite-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={BCRYPT_MAX_BYTES}
              required
              disabled={!token || submitting}
            />
          </span>
          {!token && <div className="admin-login-error" role="alert">This invitation link is invalid or expired.</div>}
          {error && <div className="admin-login-error" role="alert">{error}</div>}
          <button type="submit" className="admin-login-submit" disabled={!token || submitting}>
            {submitting ? <><LoaderCircle size={17} className="spin" /> Creating account…</> : 'Accept invitation'}
          </button>
        </form>

        <div className="admin-login-footnote"><ShieldCheck size={15} /> Invitation links can only be used once.</div>
        <Link href="/admin/login" className="admin-login-return">Return to Admin sign in</Link>
      </section>
      <footer className="admin-login-footer">ClaimFlow AI · Administrator portal</footer>
    </main>
  );
}
