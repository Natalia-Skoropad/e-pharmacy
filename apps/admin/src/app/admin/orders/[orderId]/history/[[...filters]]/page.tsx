import { notFound, redirect } from 'next/navigation';
import { History } from 'lucide-react';

import { ProfileSectionHeader } from '@e-pharmacy/ui/profile';
import { isValidObjectId } from '@e-pharmacy/validation/url';
import {
  buildActivityUrl,
  parseActivityUrl,
} from '@e-pharmacy/validation/audit';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { ActivityHistory } from '@/components/activity/ActivityHistory';

//===================================================================

export default async function AdminOrderHistoryPage({
  params,
}: Readonly<{ params: Promise<{ orderId: string; filters?: string[] }> }>) {
  const { orderId, filters = [] } = await params;

  if (!isValidObjectId(orderId)) notFound();

  const base = `/admin/orders/${orderId}/history`;
  const context = { cabinet: 'Admin', orderScoped: true } as const;
  const state = parseActivityUrl(filters, context);
  const canonical = buildActivityUrl(state, base, true, context);

  if (canonical !== [base, ...filters].join('/')) redirect(canonical);

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.orders.view}>
      <AdminPermissionGate permission={ADMIN_PERMISSIONS.audit.view}>
        <section aria-labelledby="admin-order-history-title">
          <ProfileSectionHeader
            title="Order history"
            titleId="admin-order-history-title"
            icon={<History size={22} aria-hidden="true" />}
            description="Review recorded changes to this order."
          />
          <ActivityHistory initialState={state} scopeOrderId={orderId} />
        </section>
      </AdminPermissionGate>
    </AdminPermissionGate>
  );
}
