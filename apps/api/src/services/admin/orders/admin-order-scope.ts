import { Types } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { API_MESSAGES } from '../../../constants/shared/messages';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { Product } from '../../../models/catalog/product.model';

import {
  adminOrderListQuerySchema,
  adminOrderOptionsQuerySchema,
  type AdminOrderListQuery,
  type AdminOrderOptionsQuery,
} from '../../../schemas/admin/orders/admin-order-read.schema';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import { httpError } from '../../../utils/http/httpError';

import { assertAdminOrderReadAccess } from './admin-order-access';

//===============================================================

type FixedScope =
  | Readonly<{ kind: 'global' }>
  | Readonly<{ kind: 'owner' | 'pharmacy' | 'product' | 'client'; id: string }>;

//===============================================================

export type AdminOrderEntityFilters = Readonly<{
  ownerId?: string;
  pharmacyId?: string;
  productId?: string;
  clientId?: string;
  orderId?: string;
  orderNumber?: string;
}>;

//===============================================================

async function resolveFixedScope(
  query: AdminOrderListQuery | AdminOrderOptionsQuery
): Promise<FixedScope> {
  if (query.scope === 'global') return Object.freeze({ kind: 'global' });

  // Schema validation has already rejected missing IDs and extra scope IDs.
  if (!query.scopeId)
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR);

  const _id = new Types.ObjectId(query.scopeId);

  const exists = await (() => {
    switch (query.scope) {
      case 'owner':
        return User.exists({ _id, role: USER_ROLES.PHARMACY });
      case 'pharmacy':
        return Pharmacy.exists({ _id });
      case 'product':
        return Product.exists({ _id });
      case 'client':
        return User.exists({ _id, role: USER_ROLES.CLIENT });
    }
  })();

  if (!exists)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Order scope was not found.');

  return Object.freeze({ kind: query.scope, id: query.scopeId });
}

function buildEntityFilters(
  query: AdminOrderListQuery | AdminOrderOptionsQuery,
  fixed: FixedScope
): AdminOrderEntityFilters {
  return Object.freeze({
    ownerId: fixed.kind === 'owner' ? fixed.id : query.ownerId,
    pharmacyId: fixed.kind === 'pharmacy' ? fixed.id : query.pharmacyId,
    productId: fixed.kind === 'product' ? fixed.id : undefined,
    clientId: fixed.kind === 'client' ? fixed.id : query.clientId,
    orderId: query.orderId,
    orderNumber: query.orderNumber,
  });
}

//===============================================================

async function resolveScope<
  T extends AdminOrderListQuery | AdminOrderOptionsQuery,
>(authorization: AdminAuthorization | null | undefined, query: T) {
  const access = assertAdminOrderReadAccess(authorization, query.scope);
  const fixedScope = await resolveFixedScope(query);
  const entityFilters = buildEntityFilters(query, fixedScope);

  // A selected pharmacy is meaningful only under its actual owner. Never
  // ignore a mismatched pair or broaden it to all pharmacies.
  if (query.pharmacyId && entityFilters.ownerId) {
    const ownerId = new Types.ObjectId(entityFilters.ownerId);

    const [owner, pharmacy] = await Promise.all([
      fixedScope.kind === 'owner'
        ? true
        : User.exists({ _id: ownerId, role: USER_ROLES.PHARMACY }),

      Pharmacy.exists({ _id: new Types.ObjectId(query.pharmacyId), ownerId }),
    ]);

    if (!owner || !pharmacy) {
      throw httpError(
        HTTP_STATUS.FORBIDDEN,
        'Pharmacy does not belong to the selected owner.'
      );
    }
  }

  // No status checks: historical Orders survive blocked entities.
  // A bare optional owner filter remains a restriction; Stage 17.4 must
  // intersect it with actual Pharmacy.ownerId and an existing owner User.
  // Never turn absent/deleted optional entities into an unfiltered query.
  return Object.freeze({
    query: Object.freeze(query),
    access,
    fixedScope,
    entityFilters,
  });
}

//===============================================================

export async function resolveAdminOrderListScope(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
) {
  assertAdminOrderReadAccess(authorization, 'global');

  const parsed = adminOrderListQuerySchema.safeParse(input);

  if (!parsed.success)
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR);

  return resolveScope(authorization, parsed.data);
}

//===============================================================

export async function resolveAdminOrderOptionsScope(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
) {
  assertAdminOrderReadAccess(authorization, 'global');

  const parsed = adminOrderOptionsQuerySchema.safeParse(input);

  if (!parsed.success)
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR);

  const resolved = await resolveScope(authorization, parsed.data);
  const { fixedScope, entityFilters, access } = resolved;

  // The selector must keep its fixed parent but not restrict its candidates
  // by its own selection or dependent selections. The actual lookup must
  // additionally be order-scoped, including selectedId restore.
  const { kind } = parsed.data;

  const optionEntityFilters: AdminOrderEntityFilters = Object.freeze({
    ownerId: kind === 'owner' ? undefined : entityFilters.ownerId,

    pharmacyId:
      kind === 'owner' || kind === 'pharmacy'
        ? undefined
        : entityFilters.pharmacyId,

    clientId:
      fixedScope.kind === 'client' || kind === 'order'
        ? entityFilters.clientId
        : undefined,

    productId: entityFilters.productId,
  });

  // These flags allow only the *attempt* to perform a scoped lookup in
  // Stage 17.4. They never establish that the selected entity exists or is
  // part of the fixed parent/owner scope.
  const hasEntityView =
    kind === 'owner'
      ? access.canViewOwners
      : kind === 'pharmacy'
        ? access.canViewPharmacies
        : kind === 'client'
          ? access.canViewClients
          : false;

  return Object.freeze({
    ...resolved,
    optionEntityFilters,
    maySearchCurrentProfile: hasEntityView,

    mayCheckSelectedEntityWithoutOrders:
      Boolean(parsed.data.selectedId) && hasEntityView,
  });
}
