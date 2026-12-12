import type { Types, ClientSession } from 'mongoose';

import {
  PHARMACY_STATUSES,
  USER_ROLES,
  USER_STATUSES,
} from '../../constants/auth/auth';

import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';

//===============================================================

export const PUBLIC_PHARMACY_STATUSES = [
  PHARMACY_STATUSES.ACTIVE,
  PHARMACY_STATUSES.ON_MODERATION,
] as const;

//===================================================================

export const PUBLIC_PHARMACY_STATUS_FILTER = {
  $in: [...PUBLIC_PHARMACY_STATUSES],
};

//===============================================================

// Public visibility requires an Active owner, not merely an operational
// pharmacy document. Return ObjectIds for both find and aggregation filters.
export async function getActivePharmacyOwnerIds(
  session?: ClientSession
): Promise<Types.ObjectId[]> {
  return User.distinct('_id', {
    role: USER_ROLES.PHARMACY,
    status: USER_STATUSES.ACTIVE,
  }).session(session ?? null);
}

//===============================================================

export async function getPublicPharmacyIds(
  pharmacyId?: string,
  session?: ClientSession
): Promise<Types.ObjectId[]> {
  if (pharmacyId) {
    const pharmacy = await Pharmacy.findOne({
      _id: pharmacyId,
      status: PUBLIC_PHARMACY_STATUS_FILTER,
    })
      .select('_id ownerId')
      .session(session ?? null)
      .lean<{ _id: Types.ObjectId; ownerId: Types.ObjectId } | null>();

    if (!pharmacy) return [];

    const owner = await User.exists({
      _id: pharmacy.ownerId,
      role: USER_ROLES.PHARMACY,
      status: USER_STATUSES.ACTIVE,
    }).session(session ?? null);

    return owner ? [pharmacy._id] : [];
  }

  const ownerIds = await getActivePharmacyOwnerIds(session);

  return Pharmacy.distinct('_id', {
    status: PUBLIC_PHARMACY_STATUS_FILTER,
    ownerId: { $in: ownerIds },
  }).session(session ?? null);
}
