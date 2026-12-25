import mongoose, { Types } from 'mongoose';

import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import { USER_ROLES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { API_MESSAGES } from '../../constants/shared/messages';
import { isPharmacyOperationalStatus } from '../../constants/pharmacies/pharmacy-status';

import { httpError } from '../../utils/http/httpError';

import type { PharmacyEntity } from '../../types/pharmacies/pharmacy';
import type { UserRole } from '../../types/accounts/user';

import {
  requirePharmacyCapability,
  isPharmacyMembershipMissing,
} from '../pharmacies/pharmacy-membership.service';

import type { OrderDocument } from './order-shared';

//===============================================================

/** Legacy order services are never an Admin read or mutation entry point. */
export function assertLegacyOrderRole(
  role: UserRole | undefined,
  ...allowedRoles: Array<Exclude<UserRole, 'admin'>>
): void {
  if (
    role === undefined ||
    role === USER_ROLES.ADMIN ||
    !allowedRoles.some((allowed) => allowed === role)
  ) {
    throw httpError(HTTP_STATUS.FORBIDDEN, API_MESSAGES.FORBIDDEN_ROLE);
  }
}

//===============================================================

export function assertValidOrderId(orderId: string): void {
  if (!Types.ObjectId.isValid(orderId)) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Order was not found');
  }
}

//===============================================================

async function getAuthorizedPharmacyOrderStatus(
  actor: { id: string; role: UserRole },
  order: OrderDocument,
  session?: mongoose.ClientSession,
  capability: 'read_orders' | 'manage_orders' = 'read_orders'
): Promise<PharmacyEntity['status']> {
  assertLegacyOrderRole(actor.role, USER_ROLES.PHARMACY);

  const { pharmacy } = await requirePharmacyCapability(actor.id, capability, {
    pharmacyId: String(order.pharmacyId),
    ...(session ? { session } : {}),
  });

  return pharmacy.status;
}

//===============================================================

export async function assertCanAccessPharmacyOrder(
  actor: { id: string; role: UserRole },
  order: OrderDocument,
  session?: mongoose.ClientSession
): Promise<void> {
  await getAuthorizedPharmacyOrderStatus(actor, order, session);
}

//===============================================================

export async function assertCanEditPharmacyOrder(
  actor: { id: string; role: UserRole },
  order: OrderDocument,
  session: mongoose.ClientSession
): Promise<void> {
  const pharmacyStatus = await getAuthorizedPharmacyOrderStatus(
    actor,
    order,
    session,
    'manage_orders'
  );

  if (!isPharmacyOperationalStatus(pharmacyStatus)) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Order changes are unavailable while the pharmacy is not active.'
    );
  }
}

//===============================================================

export async function getCurrentPharmacyId(userId: string) {
  try {
    const { pharmacy } = await requirePharmacyCapability(userId, 'read_orders');

    return pharmacy._id;
  } catch (error) {
    if (isPharmacyMembershipMissing(error)) return null;

    throw error;
  }
}

//===============================================================

/** Owner-wide read scope, including deactivated/blocked pharmacies so past
 * orders are not lost from historical product reporting. Not for mutations. */
export async function getOwnerOrderPharmacyIds(userId: string) {
  if (!mongoose.isValidObjectId(userId))
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Owner access is forbidden.');

  const owner = await User.findById(userId).select('role status').lean();

  if (
    !owner ||
    owner.role !== USER_ROLES.PHARMACY ||
    owner.status === 'blocked'
  ) {
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Owner access is forbidden.');
  }

  return Pharmacy.distinct('_id', {
    ownerId: new mongoose.Types.ObjectId(userId),
  });
}
