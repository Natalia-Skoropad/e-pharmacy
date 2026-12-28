import type { Types } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type {
  OrderEntity,
  OrderClientSnapshot,
  OrderPharmacySnapshot,
  DeliveryMethod,
} from '../../../types/orders/order';

import type {
  AdminOrderRow,
  AdminOrderRelation,
  AdminOrderProductSelection,
} from '../../../types/admin/orders/admin-order-read';

import type { AdminOrderAccess } from './admin-order-access';

//===============================================================

export type AdminOrderRowSource = Pick<
  OrderEntity,
  | 'userId'
  | 'pharmacyId'
  | 'orderNumber'
  | 'createdAt'
  | 'status'
  | 'createdByType'
  | 'paymentMethod'
  | 'totalItems'
  | 'totalPrice'
  | 'currency'
  | 'rejectedByType'
> & {
  _id: Types.ObjectId;
  clientComment?: string;
  deliveryMethod: DeliveryMethod;

  clientSnapshot?: Pick<
    OrderClientSnapshot,
    'name' | 'pictureUrl' | 'isDefaultPharmacyClient'
  >;

  pharmacySnapshot?: Pick<OrderPharmacySnapshot, 'name' | 'imageUrl'>;

  productSelection?: Omit<AdminOrderProductSelection, 'productId'> & {
    productId: Types.ObjectId;
  };
};

//===============================================================

type ClientReference = {
  _id: Types.ObjectId;
  name?: string;
  pictureUrl?: string;
  isDefaultPharmacyClient?: boolean;
};

type PharmacyReference = {
  _id: Types.ObjectId;
  ownerId?: Types.ObjectId;
  name?: string;
  imageUrl?: string;
};

//===============================================================

type OwnerReference = {
  _id: Types.ObjectId;
  name?: string;
  pictureUrl?: string;
};

//===============================================================

function indexById<T extends { _id: Types.ObjectId }>(values: T[]) {
  return new Map(values.map((value) => [String(value._id), value]));
}

//===============================================================

function uniqueIds(ids: Types.ObjectId[]) {
  return [...indexById(ids.map((_id) => ({ _id }))).values()].map(
    ({ _id }) => _id
  );
}

//===============================================================

// All relation lookups are read-only and bounded by the requested page.
// Use explicit minimal projections; never read current email/phone/address,
// bank details, passwords, internal comments, or full current profiles.
async function loadReferences(
  rows: AdminOrderRowSource[],
  clientScoped: boolean,
  includeOwnerPhoto: boolean
) {
  const [clients, pharmacies] = await Promise.all([
    User.find({
      _id: { $in: uniqueIds(rows.map((row) => row.userId)) },
      role: USER_ROLES.CLIENT,
    })
      .select(
        clientScoped
          ? '_id name isDefaultPharmacyClient'
          : '_id name pictureUrl isDefaultPharmacyClient'
      )
      .lean<ClientReference[]>(),

    Pharmacy.find({
      _id: { $in: uniqueIds(rows.map((row) => row.pharmacyId)) },
    })
      .select('_id ownerId name imageUrl')
      .lean<PharmacyReference[]>(),
  ]);

  const ownerIds = uniqueIds(
    pharmacies.flatMap((pharmacy) =>
      pharmacy.ownerId ? [pharmacy.ownerId] : []
    )
  );

  const owners = ownerIds.length
    ? await User.find({ _id: { $in: ownerIds }, role: USER_ROLES.PHARMACY })
        .select(includeOwnerPhoto ? '_id name pictureUrl' : '_id name')
        .lean<OwnerReference[]>()
    : [];

  return {
    clients: indexById(clients),
    pharmacies: indexById(pharmacies),
    owners: indexById(owners),
  };
}

//===============================================================

function relation(
  id: Types.ObjectId,
  name: string,
  exists: boolean,
  allowed: boolean,
  photoUrl?: string
): AdminOrderRelation {
  return {
    id: String(id),
    name,
    exists,
    canOpen: exists && allowed,

    ...(photoUrl ? { photoUrl } : {}),
  };
}

//===============================================================

export async function projectAdminOrderRows(
  rows: AdminOrderRowSource[],
  access: AdminOrderAccess,
  clientScoped = false,
  globalRegistry = false
): Promise<AdminOrderRow[]> {
  if (!rows.length) return [];

  // A photo is needed wherever the owner column is visible. Keep owner and
  // pharmacy scoped lists (and the detail response) on the original projection.
  const includeOwnerPhoto =
    globalRegistry ||
    clientScoped ||
    rows.some((row) => row.productSelection !== undefined);

  const refs = await loadReferences(rows, clientScoped, includeOwnerPhoto);

  return rows.map((row) => {
    const client = refs.clients.get(String(row.userId));
    const pharmacy = refs.pharmacies.get(String(row.pharmacyId));

    const owner = pharmacy?.ownerId
      ? refs.owners.get(String(pharmacy.ownerId))
      : undefined;

    const pharmacyPhoto = row.pharmacySnapshot?.imageUrl || pharmacy?.imageUrl;

    const walkIn =
      row.clientSnapshot?.isDefaultPharmacyClient ??
      client?.isDefaultPharmacyClient ??
      false;

    // Keep historical snapshots first. As in the Pharmacy Orders table,
    // Walk-in uses the pharmacy photo. Do not use email as a name fallback.
    const clientName = walkIn
      ? 'Walk-in client'
      : row.clientSnapshot?.name || client?.name || 'Client';

    const clientPhoto = clientScoped
      ? undefined
      : walkIn
        ? pharmacyPhoto
        : row.clientSnapshot?.pictureUrl || client?.pictureUrl;

    return {
      id: String(row._id),
      orderNumber: row.orderNumber,
      createdAt: row.createdAt.toISOString(),
      status: row.status,
      createdByType: row.createdByType ?? 'client',
      paymentMethod: row.paymentMethod,
      deliveryMethod: row.deliveryMethod,
      totalItems: row.totalItems,
      totalPrice: row.totalPrice,
      currency: row.currency,

      ...(!clientScoped && !row.productSelection && row.clientComment
        ? { clientComment: row.clientComment }
        : {}),

      ...(row.rejectedByType ? { rejectedByType: row.rejectedByType } : {}),

      owner: owner
        ? relation(
            owner._id,
            owner.name || '—',
            true,
            access.canViewOwners,

            globalRegistry || row.productSelection || clientScoped
              ? owner.pictureUrl
              : undefined
          )
        : null,

      pharmacy: relation(
        row.pharmacyId,
        row.pharmacySnapshot?.name || pharmacy?.name || 'Pharmacy',
        Boolean(pharmacy),
        access.canViewPharmacies,
        pharmacyPhoto
      ),

      client: relation(
        row.userId,
        clientName,
        Boolean(client),
        access.canViewClients,
        clientPhoto
      ),

      ...(row.productSelection
        ? {
            productSelection: {
              productId: String(row.productSelection.productId),
              quantity: row.productSelection.quantity,
              amount: row.productSelection.amount,
              unitPrice: row.productSelection.unitPrice,
              multipleUnitPrices: row.productSelection.multipleUnitPrices,
            },
          }
        : {}),
    };
  });
}
