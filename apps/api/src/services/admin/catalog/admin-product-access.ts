import { ADMIN_ACCESS_ERROR_CODES } from '../../../constants/admin/access/admin-access';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import {
  ADMIN_PERMISSIONS,
  type AdminPermission,
} from '../../../constants/admin/access/admin-permissions';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import { httpError } from '../../../utils/http/httpError';
import { hasAdminPermission } from '../access/admin-permission-evaluator';

//===================================================================

// Every operation requires Products view as well as its own permission(s).
// Source-linked operations must be selected from trusted persisted provenance,
// never a client-supplied flag that could bypass request moderation rights.
const additionalPermissions = {
  canView: [],
  canCreate: [ADMIN_PERMISSIONS.products.create],
  canEdit: [ADMIN_PERMISSIONS.products.edit],
  canDelete: [ADMIN_PERMISSIONS.products.delete],

  canCreateFromRequest: [
    ADMIN_PERMISSIONS.products.create,
    ADMIN_PERMISSIONS.productRequests.view,
    ADMIN_PERMISSIONS.productRequests.moderate,
  ],

  canActivateFromRequest: [
    ADMIN_PERMISSIONS.products.edit,
    ADMIN_PERMISSIONS.productRequests.view,
    ADMIN_PERMISSIONS.productRequests.moderate,
  ],

  canDeleteFromRequest: [
    ADMIN_PERMISSIONS.products.delete,
    ADMIN_PERMISSIONS.productRequests.view,
    ADMIN_PERMISSIONS.productRequests.moderate,
  ],

  canViewPharmacies: [ADMIN_PERMISSIONS.pharmacies.view],
  canViewOwners: [ADMIN_PERMISSIONS.pharmacyOwners.view],
  canViewClients: [ADMIN_PERMISSIONS.clients.view],
  canViewOrders: [ADMIN_PERMISSIONS.orders.view],
  canViewRequests: [ADMIN_PERMISSIONS.productRequests.view],
  canViewReviews: [ADMIN_PERMISSIONS.productReviews.view],
  canViewActivity: [ADMIN_PERMISSIONS.audit.view],
} as const satisfies Record<string, readonly AdminPermission[]>;

//===================================================================

type ProductOperation = keyof typeof additionalPermissions;
type ProductAccess = Readonly<Record<ProductOperation, boolean>>;
type Authorization = AdminAuthorization | null | undefined;

//===================================================================

function canAccessAdminProductOperation(
  authorization: Authorization,
  operation: ProductOperation
): boolean {
  if (!Object.prototype.hasOwnProperty.call(additionalPermissions, operation)) {
    return false;
  }

  const required = additionalPermissions[operation];

  return (
    hasAdminPermission(authorization, ADMIN_PERMISSIONS.products.view) &&
    required.every((permission) =>
      hasAdminPermission(authorization, permission)
    )
  );
}

//===================================================================

export function assertAdminProductOperation(
  authorization: Authorization,
  operation: ProductOperation
): void {
  if (!canAccessAdminProductOperation(authorization, operation)) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Admin permission is required.',
      undefined,
      ADMIN_ACCESS_ERROR_CODES.PERMISSION_DENIED
    );
  }
}

//===================================================================

export function getAdminProductAccess(
  authorization: Authorization
): ProductAccess {
  return {
    canView: canAccessAdminProductOperation(authorization, 'canView'),
    canCreate: canAccessAdminProductOperation(authorization, 'canCreate'),
    canEdit: canAccessAdminProductOperation(authorization, 'canEdit'),
    canDelete: canAccessAdminProductOperation(authorization, 'canDelete'),

    canCreateFromRequest: canAccessAdminProductOperation(
      authorization,
      'canCreateFromRequest'
    ),

    canActivateFromRequest: canAccessAdminProductOperation(
      authorization,
      'canActivateFromRequest'
    ),

    canDeleteFromRequest: canAccessAdminProductOperation(
      authorization,
      'canDeleteFromRequest'
    ),

    canViewPharmacies: canAccessAdminProductOperation(
      authorization,
      'canViewPharmacies'
    ),

    canViewOwners: canAccessAdminProductOperation(
      authorization,
      'canViewOwners'
    ),

    canViewClients: canAccessAdminProductOperation(
      authorization,
      'canViewClients'
    ),

    canViewOrders: canAccessAdminProductOperation(
      authorization,
      'canViewOrders'
    ),

    canViewRequests: canAccessAdminProductOperation(
      authorization,
      'canViewRequests'
    ),

    canViewReviews: canAccessAdminProductOperation(
      authorization,
      'canViewReviews'
    ),

    canViewActivity: canAccessAdminProductOperation(
      authorization,
      'canViewActivity'
    ),
  };
}
