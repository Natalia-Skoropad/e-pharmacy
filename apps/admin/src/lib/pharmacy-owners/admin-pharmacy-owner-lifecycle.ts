import { isApiError } from '@e-pharmacy/api-client/transport';

import { ADMIN_ACCOUNT_REACTIVATION_REASONS } from '@e-pharmacy/config/reasons';
import type { AdminPharmacyOwnerReactivationReasonCode } from '@e-pharmacy/types/admin';

//===================================================================

export function isAdminPharmacyOwnerReactivationReasonCode(
  code: string
): code is AdminPharmacyOwnerReactivationReasonCode {
  return ADMIN_ACCOUNT_REACTIVATION_REASONS.some(
    (option) => option.code === code
  );
}

//===================================================================

export function getAdminPharmacyOwnerStatusMutationErrorMessage(
  error: unknown
): string {
  if (!isApiError(error)) {
    return 'The owner account status could not be updated. Please try again.';
  }

  if (error.backendCode === 'OWNER_HAS_ACTIVE_ORDERS') {
    return 'This owner cannot be deactivated while at least one linked pharmacy has an active order. Finish or cancel those orders first.';
  }

  if (error.backendCode === 'PHARMACY_OWNER_STATUS_TRANSITION_INVALID') {
    return 'The owner account status has changed, so this action is no longer available. Refresh the owner details and try again.';
  }

  if (error.httpStatus === 409) {
    return 'The owner account or a linked resource has changed. Refresh the owner details and try again.';
  }

  if (error.httpStatus === 403) {
    return 'You do not have permission to change pharmacy owner account status.';
  }

  if (error.httpStatus === 404) {
    return 'This pharmacy owner no longer exists.';
  }

  if (error.transportCode === 'NETWORK_ERROR') {
    return 'Could not reach the server. Check your connection and try again.';
  }

  if (error.transportCode === 'TIMEOUT') {
    return 'The request took too long. Please try again.';
  }

  return 'The owner account status could not be updated. Please try again.';
}
