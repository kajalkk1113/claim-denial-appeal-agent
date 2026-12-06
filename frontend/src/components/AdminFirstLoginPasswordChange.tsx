'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { HeartPulse, KeyRound, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api, getApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';

export default function AdminFirstLoginPasswordChange() {
  const { user, updateUser, replaceToken } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword.length < 8 || new TextEncoder().encode(newPassword).length > 72) {
      setError('New password must be at least 8 characters and no more than 72 bytes.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.patch<{ data: { message: string; token: string } }>('/admin/settings/password', {
        currentPassword,
        newPassword,
      });
      replaceToken(data.data.token);
      if (user) updateUser({ ...user, mustChangePassword: false });
      showToast('Password changed. Your administrator account is ready.');
      router.replace('/admin/dashboard');
    } catch (cause) {
      setError(getApiError(cause, 'Unable to change your password. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        <div className="admin-login-brand" aria-label="ClaimFlow AI">
          <span><HeartPulse size={22} /></span>
          <strong>ClaimFlow <i>AI</i></strong>
        </div>
        <div className="admin-login-icon"><ShieldCheck size={22} /></div>
        <div className="admin-login-eyebrow">ACCOUNT SECURITY</div>
        <h1>Choose a new password</h1>
        <p className="admin-login-description">For security, change your initial password before using the administrator dashboard.</p>

        <form className="admin-login-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor="admin-current-password">Current password</label>
          <span className="admin-login-input">
            <LockKeyhole size={17} />
            <input
              id="admin-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              maxLength={72}
              required
              disabled={submitting}
            />
          </span>
          <label htmlFor="admin-new-password">New password</label>
          <span className="admin-login-input">
            <KeyRound size={17} />
            <input
              id="admin-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              maxLength={72}
              required
              disabled={submitting}
            />
          </span>
          <label htmlFor="admin-confirm-password">Confirm new password</label>
          <span className="admin-login-input">
            <KeyRound size={17} />
            <input
              id="admin-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={8}
              maxLength={72}
              required
              disabled={submitting}
            />
          </span>
          {error && <div className="admin-login-error" role="alert">{error}</div>}
          <button type="submit" className="admin-login-submit" disabled={submitting}>
            {submitting ? <><LoaderCircle size={17} className="spin" /> Updating…</> : 'Change password'}
          </button>
        </form>

        <div className="admin-login-footnote"><ShieldCheck size={15} /> Other administrator sessions are revoked when the password changes.</div>
      </section>
    </main>
  );
}
