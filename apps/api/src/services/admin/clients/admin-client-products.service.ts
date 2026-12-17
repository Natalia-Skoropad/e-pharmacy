import { Types } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { User } from '../../../models/accounts/user.model';
import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type { AdminClientProductsQuery } from '../../../schemas/clients/admin-client-read.schema';
import { httpError } from '../../../utils/http/httpError';

import { buildClientProductsAggregationPipeline } from '../../clients/client-purchases-aggregation';
import type { ClientPurchasedProductsAggregationResult } from '../../clients/client-types';

//===================================================================

type CategorySnapshot = {
  id: string | null;
  name: string | null;
  slug: string | null;
};

//===================================================================

type AggregationResult = Omit<
  ClientPurchasedProductsAggregationResult,
  'metadata'
> & {
  metadata: (ClientPurchasedProductsAggregationResult['metadata'][number] & {
    categories?: CategorySnapshot[];
  })[];
};

//===================================================================

export async function getAdminClientProductsService(
  clientId: string,
  query: AdminClientProductsQuery
) {
  const clientObjectId = new Types.ObjectId(clientId);

  const client = await User.findOne({
    _id: clientObjectId,
    role: USER_ROLES.CLIENT,
  })
    .select('isDefaultPharmacyClient defaultClientPharmacyId')
    .lean();

  if (!client) throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');

  // Null means global history (including deleted pharmacies). An empty array
  // means an explicitly empty scope and must never fall back to global.
  let pharmacyIds: Types.ObjectId[] | null = null;

  if (query.ownerId) {
    const pharmacies = await Pharmacy.find({
      ownerId: new Types.ObjectId(query.ownerId),
    })
      .select('_id')
      .lean<{ _id: Types.ObjectId }[]>();

    pharmacyIds = pharmacies.map(({ _id }) => _id);
  }

  if (client.isDefaultPharmacyClient || client.defaultClientPharmacyId) {
    const bound = client.defaultClientPharmacyId;

    pharmacyIds =
      bound &&
      (pharmacyIds === null || pharmacyIds.some((id) => id.equals(bound)))
        ? [bound]
        : [];
  }

  const load = async (page: number) => {
    const [result] = await Order.aggregate<AggregationResult>(
      buildClientProductsAggregationPipeline(
        pharmacyIds,
        clientObjectId,
        query,
        (page - 1) * query.perPage,
        { includeCategories: true }
      )
    );

    return result;
  };

  let result = await load(query.page);

  const total = result?.total[0]?.count ?? 0;
  const totalPages = Math.ceil(total / query.perPage);
  const page = Math.min(query.page, Math.max(1, totalPages));

  if (total > 0 && page !== query.page) result = await load(page);

  const metadata = result?.metadata[0];

  const categories = new Map<
    string,
    { id?: string; name: string; slug: string }
  >();

  // Use deterministic historical category identities from the scoped,
  // unfiltered grouped purchases, not just the visible page.
  for (const category of [...(metadata?.categories ?? [])].sort(
    (a, b) =>
      (a.name ?? '').localeCompare(b.name ?? '') ||
      (a.id ?? '').localeCompare(b.id ?? '')
  )) {
    if (!category.name || !category.slug || categories.has(category.slug))
      continue;

    categories.set(category.slug, {
      ...(category.id ? { id: category.id } : {}),
      name: category.name,
      slug: category.slug,
    });
  }

  const availableFirstOrderDates = [
    ...new Set(metadata?.availableFirstOrderDates ?? []),
  ].sort();

  return {
    items: (result?.items ?? []).map((row) => ({
      id: row.id,
      productId: row.productId,
      firstOrderDate: row.firstOrderDate.toISOString(),
      photoUrl: row.photoUrl,
      article: row.article,
      name: row.name,

      ...(row.categoryName && row.categorySlug
        ? {
            category: {
              ...(row.categoryId ? { id: row.categoryId } : {}),
              name: row.categoryName,
              slug: row.categorySlug,
            },
          }
        : {}),

      quantity: row.quantity,
      totalAmount: row.totalAmount,
      ordersCount: row.ordersCount,
      currentProductExists: row.currentProductExists,
      currentStatus: row.currentStatus,
      hasUnpublishedChanges: row.hasUnpublishedChanges === true,
    })),

    total,
    totalPages,
    page,
    perPage: query.perPage,

    // Use the same Europe/Kyiv calendar keys as the date filter.
    earliestCreatedAt: availableFirstOrderDates[0] ?? null,
    availableFirstOrderDates,

    categories: [...categories.values()],
  };
}
