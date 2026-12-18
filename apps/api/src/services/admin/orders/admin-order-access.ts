import { ADMIN_ACCESS_ERROR_CODES } from '../../../constants/admin/access/admin-access';
import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import type { AdminOrderScope } from '../../../schemas/admin/orders/admin-order-read.schema';
import { httpError } from '../../../utils/http/httpError';

import { hasAdminPermission } from '../access/admin-permission-evaluator';

//===============================================================

// These flags gate only Order-scoped data. Entity links additionally need
// an existing entity. They never grant access to a full entity directory.
export function getAdminOrderAccess(
  authorization: AdminAuthorization | null | undefined
) {
  const canView = hasAdminPermission(
    authorization,
    ADMIN_PERMISSIONS.orders.view
  );

  const canViewPharmacies =
    canView &&
    hasAdminPermission(authorization, ADMIN_PERMISSIONS.pharmacies.view);

  return Object.freeze({
    canView,

    canViewOwners:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.pharmacyOwners.view),

    canViewPharmacies,

    canViewClients:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.clients.view),

    canViewProducts:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.products.view),

    canViewBankDetails: canViewPharmacies,

    canViewHistory:
      canView &&
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.audit.view),
  });
}

//===============================================================

export type AdminOrderAccess = ReturnType<typeof getAdminOrderAccess>;

//===============================================================

type AdminOrderReadContext =
  | AdminOrderScope
  | 'detail'
  | 'bankDetails'
  | 'history';

//===============================================================

// Used at the service boundary, independently of route middleware.
// No permission checks here allow a mutation, including for Platform Owner.
export function assertAdminOrderReadAccess(
  authorization: AdminAuthorization | null | undefined,
  context: AdminOrderReadContext
): AdminOrderAccess {
  const access = getAdminOrderAccess(authorization);

  const allowed =
    access.canView &&
    (() => {
      switch (context) {
        case 'global':
        case 'detail':
          return true;
        case 'owner':
          return access.canViewOwners;
        case 'pharmacy':
          return access.canViewPharmacies;
        case 'client':
          return access.canViewClients;
        case 'product':
          return access.canViewProducts;
        case 'bankDetails':
          return access.canViewBankDetails;
        case 'history':
          return access.canViewHistory;
        default:
          return false;
      }
    })();

  if (!allowed) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Admin permission is required.',
      undefined,
      ADMIN_ACCESS_ERROR_CODES.PERMISSION_DENIED
    );
  }

  return access;
}
