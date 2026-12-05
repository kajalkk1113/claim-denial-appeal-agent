import { Suspense, type ReactNode } from 'react';
import AdminRouteGuard from '@/components/AdminRouteGuard';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="auth-loading" role="status" aria-label="Loading admin page"><span className="skeleton-line" /></div>}>
      <AdminRouteGuard>{children}</AdminRouteGuard>
    </Suspense>
  );
}
