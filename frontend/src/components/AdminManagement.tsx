'use client';

import { useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import {
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  ShieldCheck,
  UserMinus,
  UsersRound,
  X,
} from 'lucide-react';
import { api, getApiError, type AdminAccount } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';

type AdminDialog =
  | { type: 'create' }
  | { type: 'promote'; name: string; email: string; existingName: string }
  | { type: 'invitation'; name: string; email: string; inviteUrl: string; expiresAt: string }
  | { type: 'status'; admin: AdminAccount; nextIsActive: boolean }
  | { type: 'view'; admin: AdminAccount }
  | { type: 'edit'; admin: AdminAccount }
  | { type: 'reset'; admin: AdminAccount }
  | { type: 'remove'; admin: AdminAccount };

interface AdminFormValues {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

type CreateAdminResponse =
  | { kind: 'promoted'; account: AdminAccount }
  | { kind: 'invited'; name: string; email: string; invitationToken: string; expiresAt: string };

function formatDate(value: string | null): string {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function initials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function AdminManagement() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialog, setDialog] = useState<AdminDialog | null>(null);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminAccount[] }>('/admin/admins')
      .then(({ data }) => {
        if (!active) return;
        setAdmins(data.data);
        setLoadError('');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = getApiError(cause, 'Could not load administrator accounts.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [refreshKey, showToast]);

  function retryLoad() {
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }

  async function saveAccount(values: AdminFormValues) {
    if (!dialog || (dialog.type !== 'create' && dialog.type !== 'edit' && dialog.type !== 'reset')) return;
    if (dialog.type === 'reset' && values.password !== values.confirmPassword) {
      showToast('Password and confirmation do not match.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (dialog.type === 'create') {
        const { data } = await api.post<{ data: CreateAdminResponse }>('/admin/admins', {
          name: values.name,
          email: values.email,
        });
        if (data.data.kind === 'promoted') {
          const account = data.data.account;
          setAdmins((current) => [account, ...current]);
          setDialog(null);
          showToast('Existing account promoted to Admin. Its password and active status were preserved.');
        } else {
          const inviteUrl = `${window.location.origin}/accept-admin-invite#${encodeURIComponent(data.data.invitationToken)}`;
          setDialog({
            type: 'invitation',
            name: data.data.name,
            email: data.data.email,
            inviteUrl,
            expiresAt: data.data.expiresAt,
          });
          showToast('Admin invitation created. Copy the invitation link before closing this dialog.');
        }
      } else if (dialog.type === 'edit') {
        const { data } = await api.patch<{ data: AdminAccount }>(`/admin/admins/${dialog.admin.id}`, {
          name: values.name,
          email: values.email,
        });
        setAdmins((current) => current.map((admin) => admin.id === data.data.id ? data.data : admin));
        showToast('Admin details updated.');
      } else {
        const { data } = await api.patch<{ data: AdminAccount }>(`/admin/admins/${dialog.admin.id}/password`, {
          password: values.password,
          confirmPassword: values.confirmPassword,
        });
        setAdmins((current) => current.map((admin) => admin.id === data.data.id ? data.data : admin));
        showToast('Admin password reset. They must change it at their next login.');
      }
      if (dialog.type !== 'create') setDialog(null);
    } catch (cause) {
      if (
        dialog.type === 'create' &&
        axios.isAxiosError<{ code?: string; existingName?: string }>(cause) &&
        cause.response?.data.code === 'PROMOTION_CONFIRMATION_REQUIRED'
      ) {
        setDialog({
          type: 'promote',
          name: values.name,
          email: values.email,
          existingName: cause.response.data.existingName ?? values.name,
        });
        return;
      }
      showToast(getApiError(cause, 'Unable to save administrator account.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmPromotion() {
    if (dialog?.type !== 'promote') return;
    setSaving(true);
    try {
      const { data } = await api.post<{ data: CreateAdminResponse }>('/admin/admins', {
        name: dialog.name,
        email: dialog.email,
        confirmPromotion: true,
      });
      if (data.data.kind !== 'promoted') {
        throw new Error('The account changed. Retry the admin invitation.');
      }
      const account = data.data.account;
      setAdmins((current) => [account, ...current.filter((item) => item.id !== account.id)]);
      setDialog(null);
      showToast('Existing account promoted to Admin. Its password and active status were preserved.');
    } catch (cause) {
      showToast(getApiError(cause, 'Unable to promote this account.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(admin: AdminAccount, isActive: boolean) {
    setUpdatingId(admin.id);
    try {
      const { data } = await api.patch<{ data: AdminAccount }>(`/admin/admins/${admin.id}/status`, {
        isActive,
      });
      setAdmins((current) => current.map((item) => item.id === admin.id ? data.data : item));
      showToast(data.data.isActive ? 'Admin account activated.' : 'Admin account deactivated.');
      setDialog(null);
    } catch (cause) {
      showToast(getApiError(cause, 'Unable to update admin status.'), 'error');
    } finally {
      setUpdatingId('');
    }
  }

  async function copyInvitationLink(inviteUrl: string) {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      showToast('Invitation link copied.');
    } catch {
      showToast('Could not access the clipboard. Select and copy the invitation link manually.', 'error');
    }
  }

  async function removeAdminAccess(admin: AdminAccount) {
    setSaving(true);
    try {
      await api.delete(`/admin/admins/${admin.id}/access`);
      setAdmins((current) => current.filter((item) => item.id !== admin.id));
      setDialog(null);
      showToast('Admin access removed. The account remains available as a regular User.');
    } catch (cause) {
      showToast(getApiError(cause, 'Unable to remove admin access.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  function isLastActiveSuperAdmin(admin: AdminAccount): boolean {
    return admin.isSuperAdmin && admin.isActive &&
      admins.filter((item) => item.isSuperAdmin && item.isActive).length <= 1;
  }

  const canManage = user?.isSuperAdmin === true;

  return (
    <div className="admin-users-page admin-management-page">
      <div className="admin-page-heading">
        <div>
          <div className="admin-eyebrow">ACCOUNT ADMINISTRATION</div>
          <h1>Admin Management</h1>
          <p>Create and manage administrator access for your organization.</p>
        </div>
        <div className="admin-management-heading-actions">
          <span className="admin-users-count"><UsersRound size={16} />{loading ? 'Updating…' : `${admins.length} admins`}</span>
          <button type="button" className="admin-management-add-button" onClick={() => setDialog({ type: 'create' })} disabled={!canManage}>
            <Plus size={16} /> Add New Admin
          </button>
        </div>
      </div>

      <section className="admin-panel admin-users-panel">
        <div className="admin-users-toolbar">
          <div className="admin-users-toolbar-title"><div><h2>Administrator accounts</h2><p>Only the Super Admin can change administrator access.</p></div></div>
        </div>
        <div className="admin-retention-note"><ShieldCheck size={14} /><span>Removing Admin Access preserves the account and its records by changing its role to User. The last active Super Admin is protected.</span></div>

        {loading ? <AdminTableSkeleton /> : loadError ? (
          <div className="admin-users-error" role="alert">
            <ShieldCheck size={19} /><div><strong>Admin accounts could not be loaded</strong><span>{loadError}</span></div>
            <button type="button" onClick={retryLoad}>Try again</button>
          </div>
        ) : admins.length ? (
          <div className="admin-users-table-scroll">
            <table className="admin-users-table admin-management-table">
              <thead><tr><th>Admin Name</th><th>Email Address</th><th>Role</th><th>Account Status</th><th>Created Date</th><th>Last Login</th><th>Actions</th></tr></thead>
              <tbody>
                {admins.map((admin) => {
                  const protectsLastSuperAdmin = isLastActiveSuperAdmin(admin);
                  const isSelf = admin.id === user?.id;
                  return (
                    <tr key={admin.id}>
                      <td><div className="admin-user-identity"><span className="admin-user-avatar">{initials(admin.name)}</span><span><strong>{admin.name}</strong>{admin.isSuperAdmin && <small className="admin-management-super-label">Super Admin</small>}</span></div></td>
                      <td>{admin.email}</td>
                      <td><span className="admin-role-badge admin"><ShieldCheck size={12} /> Admin</span></td>
                      <td><span className={`admin-account-state ${admin.isActive ? 'is-active' : 'is-inactive'}`}><i />{admin.isActive ? 'Active' : 'Inactive'}</span></td>
                      <td className="admin-registration-date">{formatDate(admin.createdAt)}</td>
                      <td className="admin-registration-date">{formatDate(admin.lastLoginAt)}</td>
                      <td>
                        <div className="admin-user-actions">
                          <button type="button" className="admin-row-action" aria-label={`View ${admin.name}`} title="View Admin" onClick={() => setDialog({ type: 'view', admin })}><Eye size={15} /></button>
                          <button type="button" className="admin-row-action" aria-label={`Edit ${admin.name}`} title="Edit Admin Details" onClick={() => setDialog({ type: 'edit', admin })}><Pencil size={15} /></button>
                          <button
                            type="button"
                            className={`admin-row-action ${admin.isActive ? 'deactivate-action' : 'activate-action'}`}
                            aria-label={`${admin.isActive ? 'Deactivate' : 'Activate'} ${admin.name}`}
                            title={protectsLastSuperAdmin ? 'The last active Super Admin cannot be deactivated' : isSelf && admin.isActive ? 'You cannot deactivate your own account' : admin.isActive ? 'Deactivate Admin' : 'Activate Admin'}
                            disabled={updatingId === admin.id || (isSelf && admin.isActive) || protectsLastSuperAdmin}
                            onClick={() => setDialog({ type: 'status', admin, nextIsActive: !admin.isActive })}
                          >
                            {updatingId === admin.id ? <LoaderCircle size={15} className="spin" /> : <ShieldCheck size={15} />}
                          </button>
                          <button type="button" className="admin-row-action" aria-label={`Reset password for ${admin.name}`} title="Reset Password" onClick={() => setDialog({ type: 'reset', admin })}><KeyRound size={15} /></button>
                          <button
                            type="button"
                            className="admin-row-action delete-action"
                            aria-label={`Remove Admin Access for ${admin.name}`}
                            title={protectsLastSuperAdmin ? 'The last active Super Admin cannot lose Admin access' : isSelf ? 'You cannot remove your own Admin access' : 'Remove Admin Access'}
                            disabled={isSelf || protectsLastSuperAdmin}
                            onClick={() => setDialog({ type: 'remove', admin })}
                          >
                            <UserMinus size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="admin-users-empty"><span><UsersRound size={22} /></span><h3>No admin accounts yet</h3><p>Add an administrator to share access to the Admin Dashboard.</p></div>}
      </section>

      {dialog?.type === 'view' && <AdminDetailsDialog adminId={dialog.admin.id} onClose={() => setDialog(null)} />}
      {(dialog?.type === 'create' || dialog?.type === 'edit' || dialog?.type === 'reset') && (
        <AdminAccountFormDialog
          key={`${dialog.type}-${dialog.type === 'create' ? 'new' : dialog.admin.id}`}
          mode={dialog.type}
          admin={dialog.type === 'create' ? undefined : dialog.admin}
          saving={saving}
          onClose={() => { if (!saving) setDialog(null); }}
          onSubmit={(values) => void saveAccount(values)}
        />
      )}
      {dialog?.type === 'promote' && (
        <PromoteExistingAdminDialog
          name={dialog.existingName}
          email={dialog.email}
          saving={saving}
          onCancel={() => { if (!saving) setDialog(null); }}
          onConfirm={() => void confirmPromotion()}
        />
      )}
      {dialog?.type === 'invitation' && (
        <AdminInvitationDialog
          name={dialog.name}
          email={dialog.email}
          inviteUrl={dialog.inviteUrl}
          expiresAt={dialog.expiresAt}
          onCopy={() => void copyInvitationLink(dialog.inviteUrl)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'status' && (
        <AdminStatusDialog
          admin={dialog.admin}
          nextIsActive={dialog.nextIsActive}
          saving={updatingId === dialog.admin.id}
          onCancel={() => { if (updatingId !== dialog.admin.id) setDialog(null); }}
          onConfirm={() => void toggleStatus(dialog.admin, dialog.nextIsActive)}
        />
      )}
      {dialog?.type === 'remove' && (
        <RemoveAdminDialog
          admin={dialog.admin}
          saving={saving}
          onCancel={() => { if (!saving) setDialog(null); }}
          onConfirm={() => void removeAdminAccess(dialog.admin)}
        />
      )}
    </div>
  );
}

function AdminTableSkeleton() {
  return <div className="admin-users-skeleton admin-management-skeleton" role="status" aria-label="Loading administrator accounts">{Array.from({ length: 4 }, (_, index) => <div key={index}><span /><span /><span /><span /></div>)}</div>;
}

function PromoteExistingAdminDialog({
  name,
  email,
  saving,
  onCancel,
  onConfirm,
}: {
  name: string;
  email: string;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="admin-modal-backdrop" role="presentation">
      <section className="admin-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="promote-admin-title">
        <span className="admin-modal-icon"><ShieldCheck size={18} /></span>
        <h2 id="promote-admin-title">Promote existing User?</h2>
        <p><strong>{name}</strong> ({email}) already has an account. Promoting it preserves its password and active status.</p>
        <div>
          <button type="button" className="admin-cancel-button" disabled={saving} onClick={onCancel}>Cancel</button>
          <button type="button" className="admin-management-submit" disabled={saving} onClick={onConfirm}>
            {saving ? <><LoaderCircle size={14} className="spin" /> Promoting…</> : 'Promote to Admin'}
          </button>
        </div>
      </section>
    </div>
  );
}

function AdminInvitationDialog({
  name,
  email,
  inviteUrl,
  expiresAt,
  onCopy,
  onClose,
}: {
  name: string;
  email: string;
  inviteUrl: string;
  expiresAt: string;
  onCopy: () => void;
  onClose: () => void;
}) {
  return (
    <div className="admin-modal-backdrop" role="presentation">
      <section className="admin-management-modal admin-invitation-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-invitation-title">
        <header>
          <div><span className="admin-modal-icon"><ShieldCheck size={18} /></span><span><strong id="admin-invitation-title">Admin invitation created</strong><small>Share this one-time link with {name}</small></span></div>
          <button type="button" aria-label="Close invitation" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="admin-management-form">
          <p className="admin-management-form-note">The invitation is for {email} and expires {formatDate(expiresAt)}. This link is shown only once; closing this dialog clears it from the page.</p>
          <label>
            <span>One-time invitation link</span>
            <input aria-label="One-time invitation link" value={inviteUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
          </label>
          <div className="admin-management-form-footer">
            <a className="admin-cancel-button" href={inviteUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open link</a>
            <button type="button" className="admin-management-submit" onClick={onCopy}><Copy size={14} /> Copy link</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function AdminStatusDialog({
  admin,
  nextIsActive,
  saving,
  onCancel,
  onConfirm,
}: {
  admin: AdminAccount;
  nextIsActive: boolean;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const action = nextIsActive ? 'Activate' : 'Deactivate';
  return (
    <div className="admin-modal-backdrop" role="presentation">
      <section className="admin-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="admin-status-title">
        <span className="admin-modal-icon"><ShieldCheck size={18} /></span>
        <h2 id="admin-status-title">{action} Admin account?</h2>
        <p><strong>{admin.name}</strong> will {nextIsActive ? 'be able to sign in' : 'no longer be able to sign in'} as an Admin.</p>
        <div>
          <button type="button" className="admin-cancel-button" disabled={saving} onClick={onCancel}>Cancel</button>
          <button type="button" className={nextIsActive ? 'admin-management-submit' : 'admin-confirm-delete'} disabled={saving} onClick={onConfirm}>
            {saving ? <><LoaderCircle size={14} className="spin" /> Saving…</> : `${action} Admin`}
          </button>
        </div>
      </section>
    </div>
  );
}

function AdminAccountFormDialog({
  mode,
  admin,
  saving,
  onClose,
  onSubmit,
}: {
  mode: 'create' | 'edit' | 'reset';
  admin?: AdminAccount;
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: AdminFormValues) => void;
}) {
  const { showToast } = useToast();
  const [name, setName] = useState(admin?.name ?? '');
  const [email, setEmail] = useState(admin?.email ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'reset' && password !== confirmPassword) {
      showToast('Password and confirmation do not match.', 'error');
      return;
    }
    if (mode === 'reset' &&
      (password.length < 8 || new TextEncoder().encode(password).length > 72)) {
      showToast('Password must be at least 8 characters and no more than 72 bytes.', 'error');
      return;
    }
    onSubmit({ name, email, password, confirmPassword });
  }

  const title = mode === 'create' ? 'Add New Admin' : mode === 'edit' ? 'Edit Admin Details' : 'Reset Admin Password';

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="admin-management-modal" role="dialog" aria-modal="true" aria-labelledby="admin-management-modal-title">
        <header><div><span className="admin-modal-icon"><ShieldCheck size={18} /></span><span><strong id="admin-management-modal-title">{title}</strong><small>{mode === 'reset' ? 'The Admin must set a new password at next sign-in.' : 'Administrator account details'}</small></span></div><button type="button" aria-label="Close dialog" onClick={onClose} disabled={saving}><X size={18} /></button></header>
        <form className="admin-management-form" onSubmit={submit}>
          {(mode === 'create' || mode === 'edit') && <>
            <label><span>Full Name</span><input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={100} autoComplete="name" required disabled={saving} /></label>
            <label><span>Email Address</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} autoComplete="email" required disabled={saving} /></label>
            {mode === 'create' && <label><span>Role</span><input value="Admin" readOnly aria-readonly="true" /></label>}
            {mode === 'create' && <p className="admin-management-form-note">Existing users require confirmation. New users receive a one-time invitation link.</p>}
          </>}
          {mode === 'reset' && <>
            <label><span>New Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" required disabled={saving} /></label>
            <label><span>Confirm Password</span><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" required disabled={saving} /></label>
          </>}
          <div className="admin-management-form-footer">
            <button type="button" className="admin-cancel-button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-management-submit" disabled={saving}>
              {saving ? <><LoaderCircle size={14} className="spin" /> Saving…</> : mode === 'create' ? 'Create Admin' : mode === 'edit' ? 'Save Changes' : 'Reset Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function AdminDetailsDialog({ adminId, onClose }: { adminId: string; onClose: () => void }) {
  const { showToast } = useToast();
  const [admin, setAdmin] = useState<AdminAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminAccount }>(`/admin/admins/${adminId}`)
      .then(({ data }) => { if (active) setAdmin(data.data); })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = getApiError(cause, 'Unable to load administrator details.');
        setError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [adminId, showToast]);

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="admin-user-modal" role="dialog" aria-modal="true" aria-labelledby="admin-details-title">
        <header><div><span className="admin-modal-icon"><ShieldCheck size={18} /></span><span><strong id="admin-details-title">Admin details</strong><small>Account information</small></span></div><button type="button" aria-label="Close admin details" onClick={onClose}><X size={18} /></button></header>
        {loading ? <div className="admin-modal-loading"><LoaderCircle size={18} className="spin" /> Loading account…</div> : error ? <div className="admin-modal-error" role="alert">{error}</div> : admin ? <>
          <div className="admin-modal-user">
            <span className="admin-user-avatar">{initials(admin.name)}</span>
            <span><strong>{admin.name}</strong><small>{admin.email}</small></span>
            <span className={`admin-account-state ${admin.isActive ? 'is-active' : 'is-inactive'}`}><i />{admin.isActive ? 'Active' : 'Inactive'}</span>
          </div>
          <div className="admin-user-detail-grid">
            <Detail label="Role" value={admin.isSuperAdmin ? 'Super Admin' : 'Admin'} />
            <Detail label="Account status" value={admin.isActive ? 'Active' : 'Inactive'} />
            <Detail label="Created date" value={formatDate(admin.createdAt)} />
            <Detail label="Last login" value={formatDate(admin.lastLoginAt)} />
          </div>
        </> : null}
      </section>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

function RemoveAdminDialog({
  admin,
  saving,
  onCancel,
  onConfirm,
}: {
  admin: AdminAccount;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onCancel(); }}>
      <section className="admin-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="remove-admin-title" aria-describedby="remove-admin-description">
        <span className="admin-delete-icon"><UserMinus size={20} /></span>
        <h2 id="remove-admin-title">Remove Admin Access?</h2>
        <p id="remove-admin-description"><strong>{admin.name}</strong> ({admin.email}) will be changed to a regular User. Their account and existing records will be preserved.</p>
        <div><button type="button" className="admin-cancel-button" disabled={saving} onClick={onCancel}>Cancel</button><button type="button" className="admin-confirm-delete" disabled={saving} onClick={onConfirm}>{saving ? <><LoaderCircle size={15} className="spin" /> Removing…</> : 'Remove Admin Access'}</button></div>
      </section>
    </div>
  );
}
