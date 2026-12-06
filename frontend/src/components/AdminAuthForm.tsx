'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, HeartPulse, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { getApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';

const ADMIN_LOGIN_PASSWORD_MIN_LENGTH = 1;
const BCRYPT_MAX_BYTES = 72;

export default function AdminAuthForm() {
  const { user, loading, loginAdmin } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && user?.role === 'admin') {
      router.replace(user.mustChangePassword ? '/admin/settings' : '/admin/dashboard');
    }
  }, [loading, user, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (
      password.length < ADMIN_LOGIN_PASSWORD_MIN_LENGTH ||
      new TextEncoder().encode(password).length > BCRYPT_MAX_BYTES
    ) {
      setError('Enter a password of no more than 72 bytes.');
      return;
    }

    setSubmitting(true);
    try {
      const admin = await loginAdmin(email.trim(), password);
      showToast('Administrator sign-in successful.');
      router.replace(admin.mustChangePassword ? '/admin/settings' : '/admin/dashboard');
    } catch (requestError) {
      setError(getApiError(requestError, 'Unable to sign in. Please try again.'));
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
        <h1>Admin sign in</h1>
        <p className="admin-login-description">Sign in with an administrator account to continue to the control panel.</p>

        <form className="admin-login-form" onSubmit={submit} autoComplete="off">
          <label htmlFor="admin-email">Email address</label>
          <span className="admin-login-input">
            <Mail size={17} />
            <input
              id="admin-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={254}
              required
            />
          </span>
          <label htmlFor="admin-password">Password</label>
          <span className="admin-login-input">
            <LockKeyhole size={17} />
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={ADMIN_LOGIN_PASSWORD_MIN_LENGTH}
              maxLength={BCRYPT_MAX_BYTES}
              required
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
          {error && <div className="admin-login-error" role="alert">{error}</div>}
          <button type="submit" className="admin-login-submit" disabled={submitting}>
            {submitting ? <><LoaderCircle size={17} className="spin" /> Verifying…</> : 'Sign in securely'}
          </button>
        </form>

        <div className="admin-login-footnote"><ShieldCheck size={15} /> Administrator access is verified by the server.</div>
        <Link href="/login" className="admin-login-return">Return to user sign in</Link>
      </section>
      <footer className="admin-login-footer">ClaimFlow AI · Administrator portal</footer>
    </main>
  );
}
