'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  KeyRound,
  LockKeyhole,
  Save,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api, getApiError, type AdminSettingsData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import AdminFirstLoginPasswordChange from './AdminFirstLoginPasswordChange';

export default function AdminSettings() {
  const { user, updateUser, replaceToken } = useAuth();
  const { showToast } = useToast();
  const [settings, setSettings] = useState<AdminSettingsData | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (user?.mustChangePassword) return;
    let active = true;
    api.get<{ data: AdminSettingsData }>('/admin/settings')
      .then(({ data }) => {
        if (!active) return;
        setSettings(data.data);
        setName(data.data.profile.name);
        setEmail(data.data.profile.email);
        setLoadError('');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = getApiError(cause, 'Could not load admin settings.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [refreshKey, showToast, user?.mustChangePassword]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingProfile(true);
    try {
      const { data } = await api.patch<{ data: { profile: AdminSettingsData['profile'] } }>('/admin/settings/profile', {
        name,
        email,
        currentPassword: profilePassword,
      });
      setSettings((current) => current ? { ...current, profile: data.data.profile } : current);
      updateUser({ ...user, ...data.data.profile });
      setName(data.data.profile.name);
      setEmail(data.data.profile.email);
      setProfilePassword('');
      showToast('Administrator profile updated.', 'success');
    } catch (cause) {
      showToast(getApiError(cause, 'Could not update administrator profile.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    if (newPassword.length < 8 || new TextEncoder().encode(newPassword).length > 72) {
      showToast('New password must be at least 8 characters and no more than 72 UTF-8 bytes.', 'error');
      return;
    }

    setChangingPassword(true);
    try {
      const { data } = await api.patch<{ data: { message: string; token: string } }>('/admin/settings/password', {
        currentPassword,
        newPassword,
      });
      replaceToken(data.data.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(data.data.message, 'success');
    } catch (cause) {
      showToast(getApiError(cause, 'Could not change administrator password.'), 'error');
    } finally {
      setChangingPassword(false);
    }
  }

  function retryLoad() {
    setLoadError('');
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }

  if (user?.mustChangePassword) return <AdminFirstLoginPasswordChange />;

  if (loadError && !settings) {
    return (
      <div className="admin-settings-page">
        <PageHeading />
        <section className="admin-load-error" role="alert">
          <Settings size={22} />
          <div><strong>Settings are unavailable</strong><span>{loadError}</span></div>
          <button type="button" onClick={retryLoad}>Try again</button>
        </section>
      </div>
    );
  }

  return (
    <div className="admin-settings-page">
      <PageHeading />
      {loading && !settings ? <div className="admin-panel admin-settings-loading" role="status">Loading administrator settings…</div> : <>
        {loadError && <div className="admin-inline-error" role="alert">{loadError}</div>}
        <div className="admin-settings-grid">
          <div className="admin-settings-main">
            <section className="admin-panel admin-settings-panel">
              <PanelHeading icon={<UserRound size={16} />} title="Administrator profile" detail="Update the name and email address associated with this admin account." />
              <form className="admin-settings-form" onSubmit={(event) => void saveProfile(event)}>
                <label><span>Full name</span><input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={100} required autoComplete="name" disabled={savingProfile} /></label>
                <label><span>Email address</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required autoComplete="email" disabled={savingProfile} /></label>
                <label><span>Current password <small>Required to confirm changes</small></span><input type="password" value={profilePassword} onChange={(event) => setProfilePassword(event.target.value)} autoComplete="current-password" required disabled={savingProfile} /></label>
                <div className="admin-settings-form-footer"><span>Changing your email updates the address used for your next sign-in.</span><button type="submit" disabled={savingProfile || loading}><Save size={14} />{savingProfile ? 'Saving…' : 'Save profile'}</button></div>
              </form>
            </section>

            <section className="admin-panel admin-settings-panel">
              <PanelHeading icon={<KeyRound size={16} />} title="Change password" detail="Confirm your current password before choosing a new one." />
              <form className="admin-settings-form" onSubmit={(event) => void changePassword(event)}>
                <label><span>Current password</span><input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required disabled={changingPassword} /></label>
                <div className="admin-settings-password-pair">
                  <label><span>New password</span><input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} autoComplete="new-password" required disabled={changingPassword} /></label>
                  <label><span>Confirm new password</span><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} autoComplete="new-password" required disabled={changingPassword} /></label>
                </div>
                <div className="admin-settings-form-footer"><span>All other administrator sessions are revoked when the password changes.</span><button type="submit" disabled={changingPassword || loading}><LockKeyhole size={14} />{changingPassword ? 'Updating…' : 'Update password'}</button></div>
              </form>
            </section>
          </div>

          <aside className="admin-settings-side">
            <section className="admin-panel admin-settings-panel">
              <PanelHeading icon={<Settings size={16} />} title="System status" detail="Read-only service configuration. No secrets are shown." />
              <div className="admin-system-status-list">
                <SystemStatus icon={<Activity size={15} />} label="Application" value={settings?.system.applicationName ?? 'Unavailable'} />
                <SystemStatus icon={<Settings size={15} />} label="Environment" value={settings?.system.environment ?? 'Unavailable'} />
                <SystemStatus icon={<CheckCircle2 size={15} />} label="API service" value={settings?.system.apiStatus ?? 'Unavailable'} positive />
                <SystemStatus icon={<Database size={15} />} label="Database" value={settings?.system.databaseStatus ?? 'Unavailable'} positive />
                <SystemStatus
                  icon={<ShieldCheck size={15} />}
                  label="AI analysis ingestion"
                  value={settings?.system.aiAnalysisIngestionConfigured ? 'Credential configured' : 'Not configured'}
                  positive={settings?.system.aiAnalysisIngestionConfigured === true}
                />
              </div>
              <p className="admin-settings-system-note">AI analysis records are supplied by a separately operated processor. The ingestion credential is never returned to the browser.</p>
            </section>
            <section className="admin-settings-security-note">
              <ShieldCheck size={17} />
              <div><strong>Administrator-only controls</strong><span>Profile and password changes are verified by protected backend endpoints. Passwords are stored as bcrypt hashes.</span></div>
            </section>
          </aside>
        </div>
        <p className="admin-settings-footnote">{settings ? `Account created ${new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(settings.profile.createdAt))}. ${settings.system.passwordPolicy}` : ''}</p>
      </>}
    </div>
  );
}

function PageHeading() {
  return <div className="admin-page-heading"><div><div className="admin-eyebrow">ADMINISTRATION</div><h1>Admin settings</h1><p>Manage your administrator profile and account security.</p></div></div>;
}

function PanelHeading({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <header className="admin-settings-panel-heading"><span>{icon}</span><div><h2>{title}</h2><p>{detail}</p></div></header>;
}

function SystemStatus({ icon, label, value, positive = false }: { icon: ReactNode; label: string; value: string; positive?: boolean }) {
  return <div className="admin-system-status-row"><span className="admin-system-status-icon">{icon}</span><span className="admin-system-status-label">{label}</span><strong className={positive ? 'positive' : ''}>{value}</strong></div>;
}
