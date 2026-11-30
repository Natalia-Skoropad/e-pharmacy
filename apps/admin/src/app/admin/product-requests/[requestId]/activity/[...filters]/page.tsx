import { notFound, redirect } from 'next/navigation';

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

  if (filters.includes('changed-by-employee'))
    redirect(
      `/admin/product-requests/${requestId}/activity/${filters.map((part) => (part === 'changed-by-employee' ? 'changed-by-admin-employee' : part)).join('/')}`
    );

  const state = parseAdminActivityUrl(filters);

  const initialActivityState = {
    ...state,

    section:
      state.section === 'productRequests'
        ? ('productRequests' as const)
        : ('' as const),

    action:
      state.action.startsWith('productRequest.') &&
      !state.action.startsWith('productRequest.pharmacyComment.')
        ? state.action
        : ('' as const),

    changeType: state.action ? ('' as const) : state.changeType,
  };

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.productRequests.view}>
      <AdminProductRequestDetails
        requestId={requestId}
        activeTab="activity"
        initialActivityState={initialActivityState}
      />
    </AdminPermissionGate>
  );
}
