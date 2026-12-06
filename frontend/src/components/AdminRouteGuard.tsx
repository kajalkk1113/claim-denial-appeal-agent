'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Activity,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UsersRound,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';

export default function AdminRouteGuard({ children }: { children: ReactNode }) {
  const { user, loading, logoutAdmin } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isLoginPage = pathname === '/admin/login';
  const isPasswordChangeRequired = user?.role === 'admin' && user.mustChangePassword === true;
  const isAdminSettingsPage = pathname === '/admin/settings';
  const isAdminManagementPage = pathname.startsWith('/admin/admins');

  useEffect(() => {
    if (isLoginPage || loading) return;
    if (!user) router.replace('/admin/login');
    else if (user.role !== 'admin') router.replace('/dashboard');
    else if (user.mustChangePassword && !isAdminSettingsPage) router.replace('/admin/settings');
    else if (isAdminManagementPage && !user.isSuperAdmin) router.replace('/admin/dashboard');
  }, [isLoginPage, isAdminSettingsPage, isAdminManagementPage, loading, user, router]);

  if (isLoginPage || (isPasswordChangeRequired && isAdminSettingsPage)) return children;
  if (loading || !user || user.role !== 'admin' || isPasswordChangeRequired) {
    return (
      <div className="auth-loading" role="status" aria-label="Verifying administrator access">
        <div className="loading-mark"><ShieldCheck size={24} /></div>
        <span className="skeleton-line" />
      </div>
    );
  }

  const navigation = [
    { label: 'Dashboard', icon: LayoutDashboard, href: '/admin/dashboard' },
    { label: 'Users', icon: UsersRound, href: '/admin/users' },
    ...(user.isSuperAdmin ? [{ label: 'Admin Management', icon: ShieldCheck, href: '/admin/admins' }] : []),
    { label: 'Claims', icon: FileText, href: '/admin/claims' },
    { label: 'Appeals', icon: FileCheck2, href: '/admin/appeals' },
    { label: 'AI analysis', icon: Activity, href: '/admin/ai-analysis' },
    { label: 'Reports', icon: BarChart3, href: '/admin/reports' },
    { label: 'Activity logs', icon: Bell, href: '/admin/activity' },
    { label: 'Settings', icon: Settings, href: '/admin/settings' },
  ];

  return (
    <div className="admin-shell">
      {sidebarOpen && <button className="admin-sidebar-backdrop" type="button" aria-label="Close admin menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`admin-sidebar ${sidebarOpen ? 'admin-sidebar-open' : ''}`}>
        <div className="admin-brand">
          <span className="admin-brand-mark"><Activity size={19} /></span>
          <span><strong>ClaimFlow <i>AI</i></strong><small>ADMIN CONSOLE</small></span>
          <button className="admin-sidebar-close" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>

        <div className="admin-side-label">WORKSPACE</div>
        <nav className="admin-side-nav" aria-label="Admin navigation">
          {navigation.map(({ label, icon: Icon, href }) => {
            const active = href !== null && (pathname === href || pathname.startsWith(`${href}/`));
            return href ? (
              <Link
                key={label}
                href={href}
                onClick={() => setSidebarOpen(false)}
                className={`admin-side-link ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} /><span>{label}</span>{active && <ChevronRight size={15} className="admin-side-chevron" />}
              </Link>
            ) : (
              <span className="admin-side-link admin-side-link-disabled" key={label} aria-disabled="true" title="Available in a later implementation phase">
                <Icon size={18} /><span>{label}</span><LockKeyhole size={13} className="admin-side-lock" />
              </span>
            );
          })}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-security-note"><ShieldCheck size={16} /><span><strong>Restricted access</strong><small>Administrator role verified by the API</small></span></div>
          <div className="admin-profile">
            <span className="admin-profile-avatar">{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
            <span className="admin-profile-copy"><strong>{user.name}</strong><small>Administrator</small></span>
            <button type="button" aria-label="Sign out of admin console" title="Sign out" onClick={() => { void logoutAdmin(); }}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button className="admin-mobile-menu" type="button" aria-label="Open admin navigation" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <div className="admin-breadcrumb"><span>Administration</span><i>/</i><strong>{pathname.startsWith('/admin/admins') ? 'Admin Management' : pathname.startsWith('/admin/claims') ? 'Claims' : pathname.startsWith('/admin/appeals') ? 'Appeals' : pathname.startsWith('/admin/ai-analysis') ? 'AI analysis' : pathname.startsWith('/admin/reports') ? 'Reports' : pathname.startsWith('/admin/activity') ? 'Notifications & activity' : pathname.startsWith('/admin/settings') ? 'Settings' : pathname.startsWith('/admin/users') ? 'Users' : 'Dashboard'}</strong></div>
          <div className="admin-topbar-right"><Link className="admin-notification-shortcut" href="/admin/activity" aria-label="View notifications and activity"><Bell size={17} /><span>Notifications</span></Link><span className="admin-access-chip"><CheckCircle2 size={14} /> Admin access</span><span className="admin-top-avatar">{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span></div>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
