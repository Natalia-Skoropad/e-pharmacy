import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { resolveAdminOrderDetailPath } from '@/lib/orders/admin-orders-paths';

import { ADMIN_ROUTES } from '@/lib/routes';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminOrderDetailsPageContent } from '@/components/orders/AdminOrderDetailsPageContent/AdminOrderDetailsPageContent';

//===================================================================

export const metadata: Metadata = {
  title: 'Order details',
  description: 'View order details.',
};

//===================================================================

export default async function AdminOrderDetailsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ orderSegment: string; tab?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const { orderSegment, tab = [] } = await params;

  if (Object.keys(await searchParams).length > 0) notFound();

  const route = resolveAdminOrderDetailPath([orderSegment, ...tab]);

  if (!route) notFound();

  if (
    route.canonicalPath !==
    [ADMIN_ROUTES.ORDERS, 'details', orderSegment, ...tab].join('/')
  )
    redirect(route.canonicalPath);

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.orders.view}>
      <AdminOrderDetailsPageContent
        key={route.orderId}
        orderId={route.orderId}
      />
    </AdminPermissionGate>
  );
}
