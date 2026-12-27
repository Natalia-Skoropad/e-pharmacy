import type { AdminAccess } from '@/lib/permissions/admin-access';
import { canAdmin } from '@/lib/permissions/can-admin';

import {
  ADMIN_PERMISSIONS,
  type AdminPermission,
} from '@/lib/permissions/admin-permissions';

import type { AdminPharmacyOwnerDetailTab } from './admin-pharmacy-owner-url';

//===================================================================

const TAB_PERMISSIONS: Partial<
  Record<AdminPharmacyOwnerDetailTab, AdminPermission>
> = {
  products: ADMIN_PERMISSIONS.products.view,
  clients: ADMIN_PERMISSIONS.clients.view,
  orders: ADMIN_PERMISSIONS.orders.view,

  'product-requests': ADMIN_PERMISSIONS.productRequests.view,
};

//===================================================================

export function getPharmacyOwnerTabPermission(
  tab: AdminPharmacyOwnerDetailTab
): AdminPermission | undefined {
  return TAB_PERMISSIONS[tab];
}

//===================================================================

export function canViewPharmacyOwnerTab(
  access: AdminAccess | null | undefined,
  tab: AdminPharmacyOwnerDetailTab
): boolean {
  const permission = getPharmacyOwnerTabPermission(tab);

  return (
    canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view) &&
    (!permission || canAdmin(access, permission))
  );
}

//===================================================================

export function canManagePharmacyOwnerStatus(
  access: AdminAccess | null | undefined
): boolean {
  return (
    canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view) &&
    canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.edit)
  );
}
