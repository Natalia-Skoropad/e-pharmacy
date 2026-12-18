import { Types } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type { AdminOrderOption } from '../../../types/admin/orders/admin-order-read';

import type { resolveAdminOrderOptionsScope } from './admin-order-scope';
import { serializeAdminOrderOption } from './admin-order-options-query';

//===============================================================

type ResolvedOptions = Awaited<
  ReturnType<typeof resolveAdminOrderOptionsScope>
>;

//===============================================================

type RestoreUser = {
  _id: Types.ObjectId;
  name?: string;
  pictureUrl?: string;
  isDefaultPharmacyClient?: boolean;
  defaultClientPharmacyId?: Types.ObjectId;
};

type RestorePharmacy = {
  _id: Types.ObjectId;
  name?: string;
  imageUrl?: string;
};

//===============================================================

function option(
  id: Types.ObjectId,
  label: string,
  photoUrl?: string
): AdminOrderOption {
  return serializeAdminOrderOption({ id: String(id), label, photoUrl });
}

//===============================================================

// A no-Order restore is NOT a directory option query. Only one exact ID,
// with entity.view and verifiable membership. For client/product fixed
// parent membership without scoped Orders there is no proof, so return null.
export async function restoreAdminOrderOptionWithoutOrders(
  scope: ResolvedOptions,
  match: Record<string, unknown>
): Promise<AdminOrderOption | null> {
  const { query, fixedScope, optionEntityFilters: filters } = scope;

  if (!scope.mayCheckSelectedEntityWithoutOrders || !query.selectedId)
    return null;

  const _id = new Types.ObjectId(query.selectedId);

  if (query.kind === 'owner' && fixedScope.kind === 'global') {
    const owner = await User.findOne({ _id, role: USER_ROLES.PHARMACY })
      .select('_id name pictureUrl')
      .lean<RestoreUser | null>();

    return owner
      ? option(owner._id, owner.name || 'Pharmacy owner', owner.pictureUrl)
      : null;
  }

  if (
    query.kind === 'pharmacy' &&
    (fixedScope.kind === 'global' || fixedScope.kind === 'owner') &&
    filters.ownerId
  ) {
    if (!match.pharmacyId) return null;

    const ownerId = new Types.ObjectId(filters.ownerId);

    // Reuse the actual owner-scoped pharmacy IDs established by the query.
    // Invalid/absent owner yields an empty set, not an unrestricted lookup.
    const pharmacy = await Pharmacy.findOne({
      $and: [{ _id, ownerId }, { _id: match.pharmacyId }],
    })
      .select('_id name imageUrl')
      .lean<RestorePharmacy | null>();

    return pharmacy
      ? option(pharmacy._id, pharmacy.name || 'Pharmacy', pharmacy.imageUrl)
      : null;
  }

  if (
    query.kind !== 'client' ||
    fixedScope.kind === 'product' ||
    fixedScope.kind === 'client'
  )
    return null;

  // Never broaden a missing dependent restriction to a global account lookup.
  if ((filters.ownerId || filters.pharmacyId) && !match.pharmacyId) return null;

  // Ordinary accounts have no pharmacy membership except scoped Orders.
  // Walk-ins do have an explicit defaultClientPharmacyId relation, so a
  // scoped Walk-in can be restored even before its first Order.
  const client = await User.findOne({
    _id,
    role: USER_ROLES.CLIENT,

    ...(match.pharmacyId
      ? {
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: match.pharmacyId,
        }
      : {}),
  })
    .select(
      '_id name pictureUrl isDefaultPharmacyClient defaultClientPharmacyId'
    )
    .lean<RestoreUser | null>();

  if (!client) return null;

  if (!client.isDefaultPharmacyClient)
    return option(client._id, client.name || 'Client', client.pictureUrl);

  const pharmacy = client.defaultClientPharmacyId
    ? await Pharmacy.findOne({
        $and: [
          { _id: client.defaultClientPharmacyId },
          ...(match.pharmacyId ? [{ _id: match.pharmacyId }] : []),
        ],
      })
        .select('_id name imageUrl')
        .lean<RestorePharmacy | null>()
    : null;

  if (match.pharmacyId && !pharmacy) return null;

  return option(
    client._id,
    pharmacy?.name ? `Walk-in client (${pharmacy.name})` : 'Walk-in client',
    pharmacy?.imageUrl
  );
}
