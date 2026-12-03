import type { AdminProductAccess } from '@e-pharmacy/types/products';

import { ApiError } from '../transport/api-error';
import type { ApiResponseContext } from './api-envelope';

//===================================================================

export function parseAdminProductAccess(
  value: unknown,
  context: ApiResponseContext = {}
): AdminProductAccess {
  function invalid(): never {
    throw new ApiError('Invalid Admin Products access response.', {
      transportCode: 'INVALID_RESPONSE',
      ...context,
    });
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid();
  }

  const record = value as Record<string, unknown>;

  function read(key: keyof AdminProductAccess): boolean {
    const field = record[key];
    if (
      !Object.prototype.hasOwnProperty.call(record, key) ||
      typeof field !== 'boolean'
    ) {
      return invalid();
    }

    return field;
  }

  const access: AdminProductAccess = {
    canView: read('canView'),
    canCreate: read('canCreate'),
    canEdit: read('canEdit'),
    canDelete: read('canDelete'),
    canCreateFromRequest: read('canCreateFromRequest'),
    canActivateFromRequest: read('canActivateFromRequest'),
    canDeleteFromRequest: read('canDeleteFromRequest'),
    canViewPharmacies: read('canViewPharmacies'),
    canViewOwners: read('canViewOwners'),
    canViewClients: read('canViewClients'),
    canViewOrders: read('canViewOrders'),
    canViewRequests: read('canViewRequests'),
    canViewReviews: read('canViewReviews'),
    canViewActivity: read('canViewActivity'),
  };

  // The endpoint itself requires view; fail closed on inconsistent data.
  if (
    !access.canView ||
    (access.canCreateFromRequest && !access.canCreate) ||
    (access.canActivateFromRequest && !access.canEdit) ||
    (access.canDeleteFromRequest && !access.canDelete) ||
    ((access.canCreateFromRequest ||
      access.canActivateFromRequest ||
      access.canDeleteFromRequest) &&
      !access.canViewRequests)
  ) {
    return invalid();
  }

  return access;
}
