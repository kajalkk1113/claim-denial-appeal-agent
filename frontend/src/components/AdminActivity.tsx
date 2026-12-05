'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Bell,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FileText,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import {
  api,
  getApiError,
  type AdminActivityLogEntry,
  type AdminActivityPagination,
  type AdminNotificationItem,
} from '@/lib/api';
import { useToast } from '@/lib/toast';

type ActivityTab = 'notifications' | 'logs';

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(date);
}

function notificationIcon(type: AdminNotificationItem['type']) {
  if (type === 'user_registration') return <UserPlus size={16} />;
  if (type === 'claim_submission') return <FileText size={16} />;
  return <FileCheck2 size={16} />;
}

function entityLabel(type: AdminActivityLogEntry['entityType']): string {
  if (type === 'ai_analysis') return 'AI analysis';
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export default function AdminActivity() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<ActivityTab>('notifications');
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [logs, setLogs] = useState<AdminActivityLogEntry[]>([]);
  const [pagination, setPagination] = useState<AdminActivityPagination>({ page: 1, limit: 20, total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [savingReadState, setSavingReadState] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<{ data: { notifications: AdminNotificationItem[]; unreadCount: number } }>('/admin/activity/notifications?limit=50'),
      api.get<{ data: AdminActivityLogEntry[]; pagination: AdminActivityPagination }>(`/admin/activity/logs?page=${page}&limit=20`),
    ])
      .then(([notificationResponse, logResponse]) => {
        if (!active) return;
        setNotifications(notificationResponse.data.data.notifications);
        setUnreadCount(notificationResponse.data.data.unreadCount);
        setLogs(logResponse.data.data);
        setPagination(logResponse.data.pagination);
        setError('');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = getApiError(cause, 'Could not load admin activity.');
        setError(message);
        showToast(message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [page, refreshKey, showToast]);

  function refresh() {
    setError('');
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }

  async function markRead(notification: AdminNotificationItem) {
    if (notification.isRead || savingReadState) return;
    setSavingReadState(true);
    try {
      await api.patch(`/admin/activity/notifications/${encodeURIComponent(notification.id)}/read`);
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, isRead: true } : item));
      setUnreadCount((count) => Math.max(count - 1, 0));
    } catch (cause) {
      showToast(getApiError(cause, 'Could not update notification status.'), 'error');
    } finally {
      setSavingReadState(false);
    }
  }

  async function markAllRead() {
    if (!unreadCount || savingReadState) return;
    setSavingReadState(true);
    try {
      await api.patch('/admin/activity/notifications/read-all');
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
      showToast('Notifications marked as read.', 'success');
    } catch (cause) {
      showToast(getApiError(cause, 'Could not update notifications.'), 'error');
    } finally {
      setSavingReadState(false);
    }
  }

  return (
    <div className="admin-activity-page">
      <div className="admin-page-heading">
        <div><div className="admin-eyebrow">ADMINISTRATION</div><h1>Notifications &amp; activity</h1><p>System events and recorded administrator actions</p></div>
        <button type="button" className="admin-activity-refresh" onClick={refresh} disabled={loading}><RefreshCw size={14} /> Refresh</button>
      </div>

      <section className="admin-panel admin-activity-panel">
        <div className="admin-activity-toolbar">
          <div className="admin-activity-tabs" role="tablist" aria-label="Activity views">
            <button type="button" role="tab" aria-selected={tab === 'notifications'} className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}>
              <Bell size={14} /> Notifications <span>{unreadCount}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'logs'} className={tab === 'logs' ? 'active' : ''} onClick={() => setTab('logs')}>
              <Activity size={14} /> Admin activity log
            </button>
          </div>
          {tab === 'notifications' && <button className="admin-mark-all-read" type="button" onClick={() => void markAllRead()} disabled={!unreadCount || savingReadState}>
            <CheckCheck size={14} /> Mark all read
          </button>}
        </div>

        {error && <div className="admin-activity-error" role="alert"><span>{error}</span><button type="button" onClick={refresh}>Try again</button></div>}

        {tab === 'notifications' ? (
          <div className="admin-notification-list" role="tabpanel">
            {loading ? <LoadingRows /> : !notifications.length ? <EmptyState title="No notifications yet" description="New account registrations, submitted claims, and appeal status changes will appear here." /> : notifications.map((notification) => (
              <article className={`admin-notification-row ${notification.isRead ? '' : 'unread'}`} key={notification.id}>
                <span className={`admin-notification-icon ${notification.type}`}>{notificationIcon(notification.type)}</span>
                <Link href={notification.href} className="admin-notification-copy" onClick={() => void markRead(notification)}>
                  <strong>{notification.title}</strong><span>{notification.description}</span>
                </Link>
                <time>{formatDateTime(notification.createdAt)}</time>
                {!notification.isRead && <button type="button" className="admin-notification-read" aria-label="Mark notification as read" title="Mark as read" onClick={() => void markRead(notification)} disabled={savingReadState}><Check size={15} /></button>}
              </article>
            ))}
          </div>
        ) : (
          <div className="admin-activity-log-wrap" role="tabpanel">
            {loading ? <LoadingRows /> : !logs.length ? <EmptyState title="No administrator actions recorded" description="User, claim, appeal, and AI analysis review actions will be recorded here." /> : <>
              <div className="admin-report-table-wrap">
                <table className="admin-report-table admin-activity-log-table">
                  <thead><tr><th>Administrator</th><th>Action</th><th>Record</th><th>Details</th><th>Date</th></tr></thead>
                  <tbody>{logs.map((log) => <tr key={log.id}>
                    <td>{log.actorName}</td>
                    <td><span className="admin-activity-action">{log.action.replaceAll('_', ' ')}</span></td>
                    <td><span className="admin-activity-entity">{entityLabel(log.entityType)}<small>{log.entityLabel}</small></span></td>
                    <td className="admin-activity-summary">{log.summary}</td>
                    <td>{formatDateTime(log.createdAt)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
              <div className="admin-activity-pagination">
                <span>{pagination.total ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total}` : 'No activity logs'}</span>
                <div>
                  <button type="button" aria-label="Previous page" onClick={() => { setLoading(true); setPage((current) => Math.max(current - 1, 1)); }} disabled={page <= 1 || loading}><ChevronLeft size={15} /></button>
                  <span>{pagination.pages ? `${pagination.page} / ${pagination.pages}` : '0 / 0'}</span>
                  <button type="button" aria-label="Next page" onClick={() => { setLoading(true); setPage((current) => Math.min(current + 1, pagination.pages)); }} disabled={page >= pagination.pages || loading}><ChevronRight size={15} /></button>
                </div>
              </div>
            </>}
          </div>
        )}
      </section>
      <p className="admin-activity-note">Notifications are derived from recorded database events. Login activity is not collected. Audit logs contain administrator changes only.</p>
    </div>
  );
}

function LoadingRows() {
  return <div className="admin-activity-loading" role="status"><span /><span /><span /><span /></div>;
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="admin-activity-empty"><span><Bell size={20} /></span><strong>{title}</strong><p>{description}</p></div>;
}
