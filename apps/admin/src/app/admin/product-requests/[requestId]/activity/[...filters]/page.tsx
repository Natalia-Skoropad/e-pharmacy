import { notFound, redirect } from 'next/navigation';

import { buildActivityUrl } from '@e-pharmacy/validation/audit';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { parseAdminActivityUrl } from '@/lib/audit/admin-activity-url';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminProductRequestDetails } from '@/components/product-requests/AdminProductRequests';

//===================================================================

export default async function Page({
  params,
}: {
  params: Promise<{ requestId: string; filters: string[] }>;
}) {
  const { requestId, filters } = await params;

  if (!isValidObjectId(requestId)) notFound();

  const state = parseAdminActivityUrl(filters, true);
  const basePath = `/admin/product-requests/${requestId}/activity`;

  const canonical = buildActivityUrl(state, basePath, true, {
    cabinet: 'Admin',
    productRequestScoped: true,
  });

  if (canonical !== `${basePath}/${filters.join('/')}`) redirect(canonical);

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.productRequests.view}>
      <AdminProductRequestDetails
        requestId={requestId}
        activeTab="activity"
        initialActivityState={state}
      />
    </AdminPermissionGate>
  );
}
