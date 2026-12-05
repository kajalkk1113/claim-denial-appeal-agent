'use client';

import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { api, getApiError } from '@/lib/api';
import { useToast } from '@/lib/toast';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  isActive: boolean;
  createdAt: string;
  claimsCount: number;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

const initialPagination: Pagination = { page: 1, limit: 10, total: 0, pages: 0 };

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

function initials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function AdminUsers() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [pagination, setPagination] = useState(initialPagination);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatingId, setUpdatingId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [detailsId, setDetailsId] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminUser[]; pagination: Pagination }>('/admin/users', {
      params: {
        page: pagination.page,
        limit: pagination.limit,
        search: query,
        role,
        status,
        sort,
      },
    })
      .then(({ data }) => {
        if (!active) return;
        setUsers(data.data);
        setPagination(data.pagination);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = getApiError(error, 'Could not load users.');
        setLoadError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [pagination.page, pagination.limit, query, role, status, sort, refreshKey, showToast]);

  function applyFilters(update: () => void) {
    setLoading(true);
    setPagination((current) => ({ ...current, page: 1 }));
    update();
  }

  async function toggleStatus(user: AdminUser) {
    setUpdatingId(user.id);
    try {
      const { data } = await api.patch<{ data: AdminUser }>(`/admin/users/${user.id}/status`, {
        isActive: !user.isActive,
      });
      setUsers((current) => current.map((item) => item.id === user.id ? data.data : item));
      showToast(data.data.isActive ? 'User account activated.' : 'User account deactivated.');
    } catch (error) {
      showToast(getApiError(error, 'Unable to update user status.'), 'error');
    } finally {
      setUpdatingId('');
    }
  }

  async function deleteUser() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/users/${deleteTarget.id}`);
      showToast('User account deleted.');
      setDeleteTarget(null);
      if (users.length === 1 && pagination.page > 1) {
        setLoading(true);
        setPagination((current) => ({ ...current, page: current.page - 1 }));
      } else {
        setLoading(true);
        setRefreshKey((key) => key + 1);
      }
    } catch (error) {
      showToast(getApiError(error, 'Unable to delete user.'), 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="admin-users-page">
      <div className="admin-page-heading">
        <div>
          <div className="admin-eyebrow">ACCOUNT ADMINISTRATION</div>
          <h1>User management</h1>
          <p>Review user accounts, access status, and submitted claim totals.</p>
        </div>
        <span className="admin-users-count"><UsersRound size={16} />{loading ? 'Updating…' : `${pagination.total} accounts`}</span>
      </div>

      <section className="admin-panel admin-users-panel">
        <div className="admin-users-toolbar">
          <div className="admin-users-toolbar-title"><div><h2>All users</h2><p>Search and filter registered accounts</p></div></div>
          <div className="admin-users-filters">
            <label className="admin-search-field">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => applyFilters(() => setSearch(event.target.value))}
                placeholder="Search name or email"
                aria-label="Search users by name or email"
              />
              {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}
            </label>
            <label className="admin-select-filter">
              <span className="sr-only">Filter by role</span>
              <select value={role} onChange={(event) => applyFilters(() => setRole(event.target.value))}>
                <option value="">All roles</option>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label className="admin-select-filter">
              <span className="sr-only">Filter by account status</span>
              <select value={status} onChange={(event) => applyFilters(() => setStatus(event.target.value))}>
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <button type="button" className="admin-sort-button" onClick={() => { setLoading(true); setSort((current) => current === 'newest' ? 'oldest' : 'newest'); }}>
              {sort === 'newest' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
              {sort === 'newest' ? 'Newest' : 'Oldest'}
            </button>
          </div>
        </div>

        <div className="admin-retention-note"><ShieldCheck size={14} /><span>Accounts with claims must be deactivated instead of deleted. Administrator accounts are read-only here.</span></div>

        {loading ? <UsersTableSkeleton /> : loadError ? (
          <div className="admin-users-error" role="alert">
            <ShieldCheck size={19} /><div><strong>Users could not be loaded</strong><span>{loadError}</span></div>
            <button type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1); }}>Try again</button>
          </div>
        ) : users.length ? (
          <div className="admin-users-table-scroll">
            <table className="admin-users-table">
              <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Claims</th><th><button type="button" onClick={() => { setLoading(true); setSort((current) => current === 'newest' ? 'oldest' : 'newest'); }}>Registered {sort === 'newest' ? <ArrowDown size={13} /> : <ArrowUp size={13} />}</button></th><th><span className="sr-only">Account actions</span></th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td><div className="admin-user-identity"><span className="admin-user-avatar">{initials(user.name)}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div></td>
                    <td><span className={`admin-role-badge ${user.role}`}>{user.role === 'admin' ? <ShieldCheck size={12} /> : <UserRound size={12} />}{user.role === 'admin' ? 'Admin' : 'User'}</span></td>
                    <td><span className={`admin-account-state ${user.isActive ? 'is-active' : 'is-inactive'}`}><i />{user.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td><span className="admin-claims-count">{user.claimsCount}</span></td>
                    <td className="admin-registration-date">{formatDate(user.createdAt)}</td>
                    <td>
                      <div className="admin-user-actions">
                        <button type="button" className="admin-row-action" aria-label={`View ${user.name} details`} title="View details" onClick={() => setDetailsId(user.id)}><Eye size={15} /></button>
                        {user.role === 'user' && <button
                          type="button"
                          className={`admin-row-action ${user.isActive ? 'deactivate-action' : 'activate-action'}`}
                          aria-label={`${user.isActive ? 'Deactivate' : 'Activate'} ${user.name}`}
                          title={user.isActive ? 'Deactivate account' : 'Activate account'}
                          disabled={updatingId === user.id}
                          onClick={() => void toggleStatus(user)}
                        >
                          {updatingId === user.id ? <LoaderCircle size={15} className="spin" /> : user.isActive ? <X size={15} /> : <ShieldCheck size={15} />}
                        </button>}
                        <button
                          type="button"
                          className="admin-row-action delete-action"
                          aria-label={`Delete ${user.name}`}
                          title={user.role === 'admin' ? 'Admin accounts cannot be deleted here' : user.claimsCount > 0 ? 'Deactivate instead; this account has claims' : 'Delete user'}
                          disabled={user.role === 'admin' || user.claimsCount > 0}
                          onClick={() => setDeleteTarget(user)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <UsersEmpty hasFilters={Boolean(query || role || status)} onReset={() => applyFilters(() => { setSearch(''); setRole(''); setStatus(''); })} />}

        <div className="admin-users-footer">
          <span>{pagination.total ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total}` : 'No results'}</span>
          <div>
            <button type="button" aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page - 1 })); }}><ChevronLeft size={15} /> Previous</button>
            <span>Page {pagination.page} of {Math.max(pagination.pages, 1)}</span>
            <button type="button" aria-label="Next page" disabled={pagination.page >= pagination.pages || loading} onClick={() => { setLoading(true); setPagination((current) => ({ ...current, page: current.page + 1 })); }}>Next <ChevronRight size={15} /></button>
          </div>
        </div>
      </section>

      {detailsId && <UserDetailsModal userId={detailsId} onClose={() => setDetailsId('')} />}
      {deleteTarget && <DeleteUserDialog
        user={deleteTarget}
        deleting={deleting}
        onCancel={() => { if (!deleting) setDeleteTarget(null); }}
        onConfirm={() => void deleteUser()}
      />}
    </div>
  );
}

function UsersTableSkeleton() {
  return (
    <div className="admin-users-skeleton" role="status" aria-label="Loading users">
      {Array.from({ length: 5 }, (_, index) => <div key={index}><span /><span /><span /><span /></div>)}
    </div>
  );
}

function UsersEmpty({ hasFilters, onReset }: { hasFilters: boolean; onReset: () => void }) {
  return (
    <div className="admin-users-empty">
      <span><UsersRound size={22} /></span>
      <h3>{hasFilters ? 'No matching users' : 'No registered users yet'}</h3>
      <p>{hasFilters ? 'Try another search or clear the selected filters.' : 'Newly registered accounts will appear here.'}</p>
      {hasFilters && <button type="button" onClick={onReset}>Clear filters</button>}
    </div>
  );
}

function UserDetailsModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { showToast } = useToast();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ data: AdminUser }>(`/admin/users/${userId}`)
      .then(({ data }) => {
        if (active) setUser(data.data);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        const message = getApiError(requestError, 'Unable to load user details.');
        setError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [userId, showToast]);

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="admin-user-modal" role="dialog" aria-modal="true" aria-labelledby="admin-user-modal-title">
        <header><div><span className="admin-modal-icon"><UserRound size={18} /></span><span><strong id="admin-user-modal-title">User details</strong><small>Account information</small></span></div><button type="button" aria-label="Close user details" onClick={onClose}><X size={18} /></button></header>
        {loading ? <div className="admin-modal-loading"><LoaderCircle size={18} className="spin" /> Loading account…</div> : error ? <div className="admin-modal-error" role="alert">{error}</div> : user ? <>
          <div className="admin-modal-user">
            <span className="admin-user-avatar">{initials(user.name)}</span>
            <span><strong>{user.name}</strong><small>{user.email}</small></span>
            <span className={`admin-account-state ${user.isActive ? 'is-active' : 'is-inactive'}`}><i />{user.isActive ? 'Active' : 'Inactive'}</span>
          </div>
          <div className="admin-user-detail-grid">
            <Detail label="Role" value={user.role === 'admin' ? 'Administrator' : 'User'} />
            <Detail label="Registered" value={formatDate(user.createdAt)} />
            <Detail label="Claims submitted" value={String(user.claimsCount)} />
            <Detail label="Account status" value={user.isActive ? 'Active' : 'Inactive'} />
          </div>
        </> : null}
      </section>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

function DeleteUserDialog({
  user,
  deleting,
  onCancel,
  onConfirm,
}: {
  user: AdminUser;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section className="admin-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-user-title" aria-describedby="delete-user-description">
        <span className="admin-delete-icon"><Trash2 size={20} /></span>
        <h2 id="delete-user-title">Delete this user?</h2>
        <p id="delete-user-description">The account for <strong>{user.name}</strong> ({user.email}) will be permanently deleted. Only accounts with no claims can be deleted; accounts with claims must be deactivated instead.</p>
        <div><button type="button" className="admin-cancel-button" disabled={deleting} onClick={onCancel}>Cancel</button><button type="button" className="admin-confirm-delete" disabled={deleting} onClick={onConfirm}>{deleting ? <><LoaderCircle size={15} className="spin" /> Deleting…</> : 'Delete user'}</button></div>
      </section>
    </div>
  );
}
