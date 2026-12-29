import { Types } from 'mongoose';

import { httpError } from '../../../utils/http/httpError';
import type { PharmacyLocationDraft } from '../../../types/pharmacies/pharmacy';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';

import type {
  AdminPharmacyOwnerLinkedPharmacyOptionsQuery,
  AdminPharmacyOwnerPharmaciesQuery,
} from '../../../schemas/admin/owners/admin-pharmacy-owner.schema';

import { resolveMissingPharmacyBlockSources } from '../../pharmacies/pharmacy-block-source-read.service';
import { buildPagedPharmacyItemsPipeline } from '../../pharmacies/registry/pharmacy-registry-query';

import {
  buildAdminPharmacyStatisticsStages,
  EMPTY_ADMIN_PHARMACY_STATISTICS,
  listAdminPharmacyLocationsService,
  listAdminPharmacyOptionsService,
} from '../pharmacies/admin-pharmacy-registry-read.service';

import { buildPharmacyMatch } from './admin-pharmacy-owner-filters';

//===============================================================

type OwnerPharmacyAggregateRow = Readonly<{
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  location: PharmacyLocationDraft | null;
  imageUrl: string | null;
  createdAt: Date;

  status:
    | 'new'
    | 'on_verification'
    | 'on_moderation'
    | 'on_reactivation'
    | 'active'
    | 'blocked';

  reviewState: 'pending' | 'changes_requested' | null;
  blockSource: 'owner_deactivated' | 'admin_blocked' | null;
  activeClientsCount: number;
  addedProductsCount: number;
  successfulOrdersCount: number;
  successfulRevenue: number;
  rating: number;
  reviewsCount: number;
}>;

//===============================================================

type OwnerPharmaciesAggregateResult = Readonly<{
  items: OwnerPharmacyAggregateRow[];
  total: Array<{ count: number }>;

  statistics: Array<
    Record<keyof typeof EMPTY_ADMIN_PHARMACY_STATISTICS, number>
  >;
}>;

//===============================================================

async function requirePharmacyOwner(ownerId: string) {
  const ownerObjectId = new Types.ObjectId(ownerId);

  const ownerExists = await User.exists({
    _id: ownerObjectId,
    role: USER_ROLES.PHARMACY,
  });

  if (!ownerExists) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Pharmacy owner was not found.');
  }

  return ownerObjectId;
}

//===============================================================

export async function listAdminPharmacyOwnerLinkedPharmacyOptionsService(
  ownerId: string,
  query: AdminPharmacyOwnerLinkedPharmacyOptionsQuery
) {
  const ownerObjectId = await requirePharmacyOwner(ownerId);

  return listAdminPharmacyOptionsService({
    ...query,
    ownerId: ownerObjectId.toHexString(),
  });
}

//===============================================================

export async function listAdminPharmacyOwnerLinkedPharmacyLocationsService(
  ownerId: string
) {
  const ownerObjectId = await requirePharmacyOwner(ownerId);

  return listAdminPharmacyLocationsService(ownerObjectId.toHexString());
}

//===============================================================

export async function listAdminPharmacyOwnerPharmaciesService(
  ownerId: string,
  query: AdminPharmacyOwnerPharmaciesQuery
) {
  const ownerObjectId = await requirePharmacyOwner(ownerId);
  const skip = (query.page - 1) * query.perPage;

  // Like Owner Clients, cards describe the fixed owner/selected-pharmacy
  // scope, independently of table filters and pagination.
  const scope = {
    ownerId: ownerObjectId,
    ...(query.pharmacyId ? { _id: new Types.ObjectId(query.pharmacyId) } : {}),
  };

  const match = buildPharmacyMatch(ownerObjectId, query);

  const [result] = await Pharmacy.aggregate<OwnerPharmaciesAggregateResult>([
    { $match: scope },
    {
      $facet: {
        items: [
          { $match: match },
          ...buildPagedPharmacyItemsPipeline(skip, query.perPage),
        ],

        total: [{ $match: match }, { $count: 'count' }],
        statistics: buildAdminPharmacyStatisticsStages(),
      },
    },
  ]);

  const total = result?.total[0]?.count ?? 0;
  const items = result?.items ?? [];

  const legacyBlockSources = await resolveMissingPharmacyBlockSources(
    items.map((pharmacy) => ({
      id: pharmacy.id,
      ownerId: ownerObjectId.toHexString(),
      status: pharmacy.status,
      blockSource: pharmacy.blockSource,
    }))
  );

  return {
    items: items.map((pharmacy) => ({
      id: pharmacy.id,
      name: pharmacy.name,

      ...(pharmacy.email ? { email: pharmacy.email } : {}),
      ...(pharmacy.phone ? { phone: pharmacy.phone } : {}),

      ...(pharmacy.location ? { location: pharmacy.location } : {}),
      ...(pharmacy.imageUrl ? { imageUrl: pharmacy.imageUrl } : {}),

      createdAt: pharmacy.createdAt.toISOString(),
      status: pharmacy.status,

      ...(pharmacy.reviewState ? { reviewState: pharmacy.reviewState } : {}),
      ...(pharmacy.blockSource === 'owner_deactivated' ||
      pharmacy.blockSource === 'admin_blocked'
        ? { blockSource: pharmacy.blockSource }
        : legacyBlockSources.get(pharmacy.id)
          ? { blockSource: legacyBlockSources.get(pharmacy.id) }
          : {}),

      activeClientsCount: pharmacy.activeClientsCount,
      addedProductsCount: pharmacy.addedProductsCount,
      successfulOrdersCount: pharmacy.successfulOrdersCount,
      successfulRevenue: pharmacy.successfulRevenue,
      rating: pharmacy.rating,
      reviewsCount: pharmacy.reviewsCount,
    })),

    page: query.page,
    perPage: query.perPage,
    total,
    totalPages: Math.ceil(total / query.perPage),
    statistics: result?.statistics[0] ?? EMPTY_ADMIN_PHARMACY_STATISTICS,
  };
}
