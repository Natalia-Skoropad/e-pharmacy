import { Types, type PipelineStage } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { User } from '../../../models/accounts/user.model';
import { Order } from '../../../models/orders/order.model';
import { Product } from '../../../models/catalog/product.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type {
  AdminClientSalesQuery,
  AdminClientListQuery,
  AdminClientOptionsQuery,
  AdminProductClientsQuery,
} from '../../../schemas/clients/admin-client-read.schema';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import type { ClientAccountStatus } from '../../../types/accounts/user';

import {
  getBusinessCalendarDate,
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import { httpError } from '../../../utils/http/httpError';
import { createSafeRegExp } from '../../../utils/validation/regexp';

import { getOrderSalesStatisticsForPharmaciesService } from '../../orders/order-sales-statistics.service';
import { loadClientOrderStatistics } from '../../clients/client-order-statistics';

import { getAdminClientAccess } from './admin-client-access';

//===================================================================

// Account identity is global; scoped queries use CURRENT persisted pharmacy
// ownership only. Deleted pharmacies remain in unfiltered order history.
type Scope =
  | Readonly<{ kind: 'global' }>
  | Readonly<{
      kind: 'pharmacies';
      pharmacyIds: Types.ObjectId[];
    }>;

//===================================================================

type ClientRow = {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  firstOrderAt: Date | null;
  name: string;
  email: string;
  phone: string;
  address: string;
  photoUrl: string | null;
  status: ClientAccountStatus;
  statusReason: string | null;
  isDefault: boolean;
  pharmacyId: string | null;
  pharmacyName: string | null;
  successfulOrdersCount: number;
  successfulOrdersAmount: number;
  productQuantity?: number;
  lastOrderAt?: Date;
};

//===================================================================

type RegistryStatistics = { total: number; active: number; blocked: number };

//===================================================================

type RegistryFacet = {
  items: ClientRow[];
  total: { count: number }[];
  statistics: (RegistryStatistics & { earliestCreatedAt: Date | null })[];
  dates: { days: string[] }[];
};

//===================================================================

type ClientOption = Pick<
  ClientRow,
  'id' | 'name' | 'photoUrl' | 'isDefault' | 'pharmacyName'
>;

//===================================================================

type OptionsFacet = { items: ClientOption[]; total: { count: number }[] };

//===================================================================

const sort = { createdAt: -1, id: 1 } as const;

//===================================================================

async function resolveScope(query: {
  ownerId?: string;
  pharmacyId?: string;
}): Promise<Scope> {
  if (!query.ownerId) {
    if (query.pharmacyId) {
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Select an owner before filtering by pharmacy.'
      );
    }

    return { kind: 'global' };
  }

  const pharmacies = await Pharmacy.find({
    ownerId: new Types.ObjectId(query.ownerId),

    ...(query.pharmacyId ? { _id: new Types.ObjectId(query.pharmacyId) } : {}),
  })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>();

  if (query.pharmacyId && pharmacies.length === 0) {
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Pharmacy does not belong to the selected owner.'
    );
  }

  return {
    kind: 'pharmacies',
    pharmacyIds: pharmacies.map((item) => item._id),
  };
}

//===================================================================

function buildOrderMetricsLookup(
  scope: Scope,
  mode: 'metrics' | 'options',
  productId?: Types.ObjectId,
  localField = '_id'
): PipelineStage.Lookup {
  const pipeline: NonNullable<PipelineStage.Lookup['$lookup']['pipeline']> = [];

  if (scope.kind === 'pharmacies') {
    pipeline.push({ $match: { pharmacyId: { $in: scope.pharmacyIds } } });
  }

  if (productId) {
    pipeline.push({
      $match: { status: 'successful', 'items.productId': productId },
    });
  }

  if (mode === 'metrics') {
    if (productId) {
      pipeline.push(
        {
          $set: {
            matchingProductItems: {
              $filter: {
                input: '$items',
                as: 'item',
                cond: { $eq: ['$$item.productId', productId] },
              },
            },
          },
        },
        {
          $set: {
            productOrderAmount: { $sum: '$matchingProductItems.totalPrice' },
            productOrderQuantity: { $sum: '$matchingProductItems.quantity' },
          },
        }
      );
    }

    pipeline.push({
      $group: {
        _id: null,
        firstOrderAt: { $min: '$createdAt' },

        successfulOrdersCount: {
          $sum: { $cond: [{ $eq: ['$status', 'successful'] }, 1, 0] },
        },

        successfulOrdersAmount: {
          $sum: productId
            ? '$productOrderAmount'
            : {
                $cond: [{ $eq: ['$status', 'successful'] }, '$totalPrice', 0],
              },
        },

        ...(productId
          ? {
              productQuantity: { $sum: '$productOrderQuantity' },
              lastOrderAt: { $max: '$createdAt' },
            }
          : {}),
      },
    });
  } else {
    pipeline.push({ $limit: 1 }, { $project: { _id: 1 } });
  }

  return {
    $lookup: {
      from: Order.collection.name,
      localField,
      foreignField: 'userId',
      pipeline,
      as: 'orderMetrics',
    },
  };
}

//===================================================================

const orderMetricFields = {
  firstOrderAt: {
    $ifNull: [{ $arrayElemAt: ['$orderMetrics.firstOrderAt', 0] }, null],
  },

  successfulOrdersCount: {
    $ifNull: [{ $arrayElemAt: ['$orderMetrics.successfulOrdersCount', 0] }, 0],
  },

  successfulOrdersAmount: {
    $ifNull: [{ $arrayElemAt: ['$orderMetrics.successfulOrdersAmount', 0] }, 0],
  },
};

//===================================================================

// One row per User; no order-first union or duplicate account. Restrict the
// order lookup BEFORE grouping. Options need only an existence check and do
// not load order history when the registry is unscoped.
function accountMembershipStages(
  scope: Scope,
  mode: 'metrics' | 'options',
  clientId?: string,
  productId?: Types.ObjectId
): PipelineStage[] {
  // An empty owner scope has neither buyers nor bound Walk-in accounts.
  // Never widen it to global scope or scan every client's orders.
  if (scope.kind === 'pharmacies' && scope.pharmacyIds.length === 0) {
    return [{ $match: { _id: { $in: [] } } }];
  }

  const stages: PipelineStage[] = [
    {
      $match: {
        role: USER_ROLES.CLIENT,

        ...(clientId ? { _id: new Types.ObjectId(clientId) } : {}),
      },
    },
    {
      $project: {
        name: 1,
        email: 1,
        phone: 1,
        address: 1,
        pictureUrl: 1,
        status: 1,
        statusReason: 1,
        createdAt: 1,
        updatedAt: 1,
        isDefaultPharmacyClient: 1,
        defaultClientPharmacyId: 1,
      },
    },

    {
      $set: {
        isDefault: {
          $or: [
            { $eq: ['$isDefaultPharmacyClient', true] },
            { $ne: [{ $ifNull: ['$defaultClientPharmacyId', null] }, null] },
          ],
        },
      },
    },
  ];

  if (mode === 'metrics' || scope.kind === 'pharmacies' || productId) {
    stages.push(buildOrderMetricsLookup(scope, mode, productId));
  }

  if (productId) {
    // Actual buyers only: never include a Walk-in account without a sale.
    stages.push({ $match: { 'orderMetrics.0': { $exists: true } } });
  } else if (scope.kind === 'pharmacies') {
    stages.push({
      $match: {
        $or: [
          { 'orderMetrics.0': { $exists: true } },
          {
            isDefault: true,
            defaultClientPharmacyId: { $in: scope.pharmacyIds },
          },
        ],
      },
    });
  }

  return stages;
}

//===================================================================

export async function countAdminOwnerClientsService(ownerId: string) {
  const scope = await resolveScope({ ownerId });

  const [result] = await User.aggregate<{ total: number; valid: number }>([
    ...accountMembershipStages(scope, 'options'),

    {
      $group: {
        _id: null,
        total: { $sum: 1 },

        valid: {
          $sum: { $cond: [{ $in: ['$status', ['active', 'blocked']] }, 1, 0] },
        },
      },
    },
  ]);

  if (result && result.total !== result.valid) {
    throw httpError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      'Invalid persisted client status.'
    );
  }

  return result?.total ?? 0;
}

//===================================================================

function accountStages(
  scope: Scope,
  mode: 'metrics' | 'options',
  clientId?: string,
  productId?: Types.ObjectId
): PipelineStage[] {
  const stages = accountMembershipStages(scope, mode, clientId, productId);

  stages.push(
    // Only the bound Walk-in pharmacy contributes identity/picture data.
    {
      $set: {
        boundPharmacyId: {
          $cond: [
            '$isDefault',
            { $ifNull: ['$defaultClientPharmacyId', null] },
            null,
          ],
        },
      },
    },
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField: 'boundPharmacyId',
        foreignField: '_id',
        pipeline: [{ $project: { name: 1, imageUrl: 1 } }],
        as: 'boundPharmacy',
      },
    },
    { $set: { boundPharmacy: { $arrayElemAt: ['$boundPharmacy', 0] } } },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        createdAt: 1,
        updatedAt: 1,

        ...orderMetricFields,

        name: { $cond: ['$isDefault', 'Walk-in client', '$name'] },
        email: { $cond: ['$isDefault', '', { $ifNull: ['$email', ''] }] },
        phone: { $cond: ['$isDefault', '', { $ifNull: ['$phone', ''] }] },

        // Admin never derives an address from delivery snapshots.
        address: { $cond: ['$isDefault', '', { $ifNull: ['$address', ''] }] },

        photoUrl: {
          $cond: [
            '$isDefault',
            { $ifNull: ['$boundPharmacy.imageUrl', null] },
            { $ifNull: ['$pictureUrl', null] },
          ],
        },

        status: 1,

        statusReason: {
          $cond: ['$isDefault', null, { $ifNull: ['$statusReason', null] }],
        },

        isDefault: 1,
        pharmacyId: { $toString: '$boundPharmacyId' },
        pharmacyName: { $ifNull: ['$boundPharmacy.name', null] },

        ...(productId && mode === 'metrics'
          ? {
              productQuantity: {
                $arrayElemAt: ['$orderMetrics.productQuantity', 0],
              },
              lastOrderAt: { $arrayElemAt: ['$orderMetrics.lastOrderAt', 0] },
            }
          : {}),
      },
    }
  );

  return stages;
}

//===================================================================

function selectionStages(
  query: Pick<AdminClientOptionsQuery, 'clientId' | 'search'>
): PipelineStage.FacetPipelineStage[] {
  const stages: PipelineStage.FacetPipelineStage[] = [];

  if (query.clientId)
    stages.push({ $match: { id: query.clientId.toLowerCase() } });

  if (query.search) {
    const search = createSafeRegExp(query.search);

    stages.push({
      $match: {
        $or: [
          { id: search },
          { name: search },
          { email: search },
          { phone: search },
          { address: search },
          { pharmacyName: search },
        ],
      },
    });
  }

  return stages;
}

//===================================================================

function filterStages(
  query: AdminClientListQuery,
  includeDate = true,
  dateField: 'createdAt' | 'firstOrderAt' = 'createdAt'
): PipelineStage.FacetPipelineStage[] {
  const stages = selectionStages(query);
  const match: Record<string, unknown> = {};

  if (query.status) match.status = query.status;

  if (query.successfulOrders === 'repeat')
    match.successfulOrdersCount = { $gte: 2 };

  if (query.successfulOrders === 'successful')
    match.successfulOrdersCount = { $gte: 1 };

  if (query.successfulOrders === 'other') match.successfulOrdersCount = 0;

  if (includeDate && (query.createdFrom || query.createdTo)) {
    match[dateField] = {
      ...(query.createdFrom
        ? { $gte: getStartOfBusinessDay(query.createdFrom) }
        : {}),

      ...(query.createdTo
        ? { $lte: getEndOfBusinessDay(query.createdTo) }
        : {}),
    };
  }

  if (Object.keys(match).length) stages.push({ $match: match });

  return stages;
}

//===================================================================

function serializeRow(row: ClientRow) {
  // Do not silently relabel an invalid persisted status as Active.
  if (row.status !== 'active' && row.status !== 'blocked') {
    throw httpError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      'Invalid persisted client status.'
    );
  }

  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    firstOrderAt: row.firstOrderAt?.toISOString() ?? null,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    photoUrl: row.photoUrl,
    status: row.status,
    isDefault: row.isDefault,
    pharmacyId: row.pharmacyId,
    pharmacyName: row.pharmacyName,
    successfulOrdersCount: row.successfulOrdersCount,
    successfulOrdersAmount: row.successfulOrdersAmount,

    ...(row.productQuantity !== undefined
      ? {
          productQuantity: row.productQuantity,
          lastOrderAt: row.lastOrderAt?.toISOString(),
        }
      : {}),
  };
}

//===================================================================

function pageFor(total: number, perPage: number, requested: number) {
  const totalPages = Math.ceil(total / perPage);

  return { totalPages, page: totalPages ? Math.min(requested, totalPages) : 1 };
}

//===================================================================

export async function listAdminClientsService(
  query: AdminClientListQuery,
  productId?: Types.ObjectId
) {
  const scope = await resolveScope(query);
  const dateField = productId ? 'firstOrderAt' : 'createdAt';
  const dateExpression = `$${dateField}`;
  const filters = filterStages(query, true, dateField);

  // Global account membership, registration dates and status counters do not
  // depend on orders. Only hydrate the visible page unless a filter or a
  // product/scoped registry actually needs order metrics before pagination.
  const deferOrderMetrics =
    scope.kind === 'global' && !productId && !query.successfulOrders;

  const base = accountStages(
    scope,
    deferOrderMetrics ? 'options' : 'metrics',
    undefined,
    productId
  );

  const pageMetrics: PipelineStage.FacetPipelineStage[] = deferOrderMetrics
    ? [
        { $set: { metricClientId: { $toObjectId: '$id' } } },
        buildOrderMetricsLookup(scope, 'metrics', undefined, 'metricClientId'),
        { $set: orderMetricFields },
        { $unset: ['metricClientId', 'orderMetrics'] },
      ]
    : [];

  const rowSort: PipelineStage.Sort['$sort'] = productId
    ? { firstOrderAt: -1, id: 1 }
    : sort;

  const load = async (page: number) => {
    const [result] = await User.aggregate<RegistryFacet>([
      ...base,

      {
        $facet: {
          items: [
            ...filters,

            { $sort: rowSort },
            { $skip: (page - 1) * query.perPage },
            { $limit: query.perPage },
            ...pageMetrics,
          ],

          total: [...filters, { $count: 'count' }],

          statistics: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },

                active: {
                  $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
                },

                blocked: {
                  $sum: { $cond: [{ $eq: ['$status', 'blocked'] }, 1, 0] },
                },

                earliestCreatedAt: { $min: dateExpression },
              },
            },
          ],

          dates: [
            ...filterStages(query, false, dateField),

            { $match: { [dateField]: { $type: 'date' } } },
            {
              $group: {
                _id: null,

                days: {
                  $addToSet: {
                    $dateToString: {
                      format: '%Y-%m-%d',
                      date: dateExpression,
                      timezone: 'Europe/Kyiv',
                    },
                  },
                },
              },
            },
          ],
        },
      },
    ]);

    return result;
  };

  let result = await load(query.page);
  let total = result?.total[0]?.count ?? 0;
  let pagination = pageFor(total, query.perPage, query.page);

  if (total > 0 && pagination.page !== query.page) {
    result = await load(pagination.page);
    total = result?.total[0]?.count ?? 0;
    pagination = pageFor(total, query.perPage, pagination.page);
  }

  const statistics = result?.statistics[0] ?? {
    total: 0,
    active: 0,
    blocked: 0,
    earliestCreatedAt: null,
  };

  if (statistics.total !== statistics.active + statistics.blocked) {
    throw httpError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      'Invalid persisted client status.'
    );
  }

  return {
    items: (result?.items ?? []).map(serializeRow),
    total,
    perPage: query.perPage,

    ...pagination,

    statistics: {
      total: statistics.total,
      active: statistics.active,
      blocked: statistics.blocked,
    },

    earliestCreatedAt: statistics.earliestCreatedAt
      ? getBusinessCalendarDate(statistics.earliestCreatedAt)
      : null,

    availableClientAddedDates: [...(result?.dates[0]?.days ?? [])].sort(),
  };
}

//===================================================================

export async function listAdminClientOptionsService(
  query: AdminClientOptionsQuery,
  productId?: Types.ObjectId
) {
  const scope = await resolveScope(query);

  const base = [
    ...accountStages(scope, 'options', query.clientId, productId),
    ...selectionStages(query),
  ];

  const load = async (page: number) => {
    const [result] = await User.aggregate<OptionsFacet>([
      ...base,

      {
        $facet: {
          items: [
            { $sort: sort },
            { $skip: (page - 1) * query.perPage },
            { $limit: query.perPage },
            {
              $project: {
                id: 1,
                name: 1,
                photoUrl: 1,
                isDefault: 1,
                pharmacyName: 1,
              },
            },
          ],

          total: [{ $count: 'count' }],
        },
      },
    ]);

    return result;
  };

  let result = await load(query.page);
  let total = result?.total[0]?.count ?? 0;
  let pagination = pageFor(total, query.perPage, query.page);

  if (total > 0 && pagination.page !== query.page) {
    result = await load(pagination.page);
    total = result?.total[0]?.count ?? 0;
    pagination = pageFor(total, query.perPage, pagination.page);
  }

  return {
    items: result?.items ?? [],
    total,
    perPage: query.perPage,

    ...pagination,
  };
}

//===================================================================

export async function getAdminClientDetailService(
  clientId: string,
  authorization: AdminAuthorization | undefined
) {
  const [row] = await User.aggregate<ClientRow>(
    accountStages({ kind: 'global' }, 'metrics', clientId)
  );

  if (!row) throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');

  const access = getAdminClientAccess(authorization);

  return {
    client: {
      ...serializeRow(row),

      revision: row.updatedAt.toISOString(),
      statusReason: row.statusReason,
    },

    access: { ...access, canChangeStatus: access.canEdit && !row.isDefault },
  };
}

//===================================================================

export async function getAdminClientOrderStatisticsService(clientId: string) {
  const clientObjectId = new Types.ObjectId(clientId);

  if (!(await User.exists({ _id: clientObjectId, role: USER_ROLES.CLIENT }))) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');
  }

  // No pharmacy lookup here: even removed pharmacy history belongs to the
  // account's global order statistics. Owner service keeps its own scope.
  return loadClientOrderStatistics(clientObjectId, { kind: 'global' });
}

//===================================================================

export async function getAdminClientSalesStatisticsService(
  clientId: string,
  query: AdminClientSalesQuery
) {
  if (
    !(await User.exists({
      _id: new Types.ObjectId(clientId),
      role: USER_ROLES.CLIENT,
    }))
  ) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');
  }

  const scope = await resolveScope(query);

  // Global history includes orders from removed pharmacies. An explicit empty
  // owner scope remains empty and never falls back to the global history.
  return getOrderSalesStatisticsForPharmaciesService(
    scope.kind === 'global' ? null : scope.pharmacyIds.map(String),
    query,
    clientId
  );
}

//===================================================================

async function requireExistingProduct(productId: string) {
  const id = new Types.ObjectId(productId);

  if (!(await Product.exists({ _id: id }))) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
  }

  return id;
}

//===================================================================

// Product identity is fixed by the route, never by a registry query.
export async function listAdminProductClientsService(
  productId: string,
  query: AdminProductClientsQuery
) {
  const { firstOrderFrom, firstOrderTo, ...filters } = query;

  const { earliestCreatedAt, availableClientAddedDates, ...result } =
    await listAdminClientsService(
      { ...filters, createdFrom: firstOrderFrom, createdTo: firstOrderTo },

      await requireExistingProduct(productId)
    );

  return {
    ...result,

    earliestFirstOrderDate: earliestCreatedAt,
    availableFirstOrderDates: availableClientAddedDates,
  };
}

//===================================================================

export async function listAdminProductClientOptionsService(
  productId: string,
  query: AdminClientOptionsQuery
) {
  return listAdminClientOptionsService(
    query,

    await requireExistingProduct(productId)
  );
}
