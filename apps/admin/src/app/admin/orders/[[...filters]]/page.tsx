import { notFound, redirect } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { ADMIN_ROUTES } from '@/lib/routes';
import { resolveAdminOrdersPath } from '@/lib/orders/admin-orders-paths';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminOrdersPageContent } from '@/components/orders/AdminOrdersPageContent/AdminOrdersPageContent';

//===================================================================

export default async function AdminOrdersPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ filters?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const { filters = [] } = await params;

  // Orders filters are path segments, not query-string aliases.
  if (Object.keys(await searchParams).length > 0) notFound();

  const resolved = resolveAdminOrdersPath(filters);

  if (resolved.kind === 'invalid') notFound();

  if (resolved.canonicalPath !== [ADMIN_ROUTES.ORDERS, ...filters].join('/'))
    redirect(resolved.canonicalPath);

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.orders.view}>
      <AdminOrdersPageContent />
    </AdminPermissionGate>
  );
}
