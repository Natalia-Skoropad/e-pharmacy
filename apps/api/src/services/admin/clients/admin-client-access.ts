import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';
import type { AdminAuthorization } from '../../../types/admin/access/admin-access';

import { hasAdminPermission } from '../access/admin-permission-evaluator';

//===================================================================

// Clients view is required even when an employee has the edit permission.
export function getAdminClientAccess(
  authorization: AdminAuthorization | null | undefined
) {
  const canView = hasAdminPermission(
    authorization,
    ADMIN_PERMISSIONS.clients.view
  );

  return {
    canView,

    canEdit:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.clients.edit),

    canViewActivity:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.audit.view),

    canViewOwners:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.pharmacyOwners.view),

    canViewPharmacies:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.pharmacies.view),

    canViewProducts:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.products.view),
  };
}
