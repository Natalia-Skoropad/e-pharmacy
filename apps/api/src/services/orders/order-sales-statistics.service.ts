import { Types } from 'mongoose';

import { USER_ROLES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { API_MESSAGES } from '../../constants/shared/messages';
import { resolveProductCategoryIcon } from '../../constants/catalog/product-category';

import { httpError } from '../../utils/http/httpError';
import { getEndOfDay, getStartOfDay } from '../../utils/dates/date-range';

import { Order } from '../../models/orders/order.model';
import { ProductCategory } from '../../models/catalog/productCategory.model';

import type { OrderSalesStatisticsQuery } from '../../schemas/orders/order.schema';

import {
  getSalesDateRangeError,
  resolveSalesDateRange,
} from '../../schemas/shared/date.schema';

import type {
  OrderSalesStatisticsDto,
  OrderSalesStatisticsGroupBy,
} from '../../types/orders/order';

import type { ProductCategoryReferenceDto } from '../../types/catalog/product-category';
import type { UserRole } from '../../types/accounts/user';

import { padDatePart } from './order-shared';
import { matchingItems } from './order-statistics-pipeline';

import {
  assertLegacyOrderRole,
  getCurrentPharmacyId,
  getOwnerOrderPharmacyIds,
} from './order-access';

//===============================================================

type OrderSalesAggregationRow = {
  _id: {
    period: string;
    categoryId: Types.ObjectId | null;
    categoryName: string | null;
    categorySlug: string | null;
  };

  quantity: number;
  amount: number;
};

//===============================================================

function addSalesPeriod(
  date: Date,
  groupBy: OrderSalesStatisticsGroupBy
): Date {
  const nextDate = new Date(date);

  if (groupBy === 'day') {
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    return nextDate;
  }

  nextDate.setUTCMonth(nextDate.getUTCMonth() + 1, 1);

  return nextDate;
}

//===============================================================

function createSalesPeriodKey(
  date: Date,
  groupBy: OrderSalesStatisticsGroupBy
): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = padDatePart(date.getUTCMonth() + 1);

  if (groupBy === 'day') {
    return `${year}-${month}-${padDatePart(date.getUTCDate())}`;
  }

  return `${year}-${month}`;
}

//===============================================================

const SALES_DAY_LABEL_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  timeZone: 'UTC',
});

//===============================================================

const SALES_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

//===============================================================

function formatSalesPeriodLabel(
  key: string,
  groupBy: OrderSalesStatisticsGroupBy
): string {
  const date = new Date(
    `${key}${groupBy === 'month' ? '-01' : ''}T00:00:00.000Z`
  );

  return groupBy === 'day'
    ? SALES_DAY_LABEL_FORMATTER.format(date)
    : SALES_MONTH_LABEL_FORMATTER.format(date);
}

//===============================================================

function createSalesPoints({
  rows,
  dateFrom,
  dateTo,
  groupBy,
  categories,
}: {
  rows: OrderSalesAggregationRow[];
  dateFrom: string;
  dateTo: string;
  groupBy: OrderSalesStatisticsGroupBy;
  categories: ProductCategoryReferenceDto[];
}): OrderSalesStatisticsDto['points'] {
  const rowMap = new Map<string, OrderSalesAggregationRow>();

  for (const row of rows) {
    const categorySlug = row._id.categorySlug;

    if (!categorySlug) continue;

    rowMap.set(`${row._id.period}:${categorySlug}`, row);
  }

  const points: OrderSalesStatisticsDto['points'] = [];

  let cursor = getStartOfDay(dateFrom);

  const endDate = getEndOfDay(dateTo);

  if (groupBy === 'month') {
    cursor = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1)
    );
  }

  while (cursor.getTime() <= endDate.getTime()) {
    const key = createSalesPeriodKey(cursor, groupBy);
    const values: OrderSalesStatisticsDto['points'][number]['values'] = {};

    for (const category of categories) {
      const row = rowMap.get(`${key}:${category.slug}`);

      values[category.slug] = {
        quantity: row?.quantity ?? 0,
        amount: row?.amount ?? 0,
      };
    }

    points.push({
      key,
      label: formatSalesPeriodLabel(key, groupBy),
      values,
    });

    cursor = addSalesPeriod(cursor, groupBy);
  }

  return points;
}

//===============================================================

export async function getOrderSalesStatisticsService(
  userId: string,
  query: OrderSalesStatisticsQuery,
  role: UserRole | undefined
): Promise<OrderSalesStatisticsDto> {
  assertLegacyOrderRole(role, USER_ROLES.PHARMACY);

  if (role === USER_ROLES.PHARMACY && query.scope === 'owner') {
    const pharmacyIds = (await getOwnerOrderPharmacyIds(userId)).map(String);

    // An owner-wide read may be narrowed only to a pharmacy owned by this user.
    // Never accept an arbitrary pharmacy ID from a browser filter.
    if (query.pharmacyId && !pharmacyIds.includes(query.pharmacyId)) {
      throw httpError(HTTP_STATUS.FORBIDDEN, 'Pharmacy access is forbidden.');
    }

    return getOrderSalesStatisticsForPharmaciesService(
      query.pharmacyId ? [query.pharmacyId] : pharmacyIds,
      query
    );
  }

  if (query.pharmacyId) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Owner pharmacy filter is unavailable.'
    );
  }

  const pharmacyId =
    role === USER_ROLES.PHARMACY ? await getCurrentPharmacyId(userId) : null;

  return getOrderSalesStatisticsForPharmacyService(
    pharmacyId?.toString() ?? null,
    query
  );
}

//===============================================================

export async function getOrderSalesStatisticsForPharmacyService(
  pharmacyId: string | null,
  query: OrderSalesStatisticsQuery
): Promise<OrderSalesStatisticsDto> {
  return getOrderSalesStatisticsForPharmaciesService(
    pharmacyId ? [pharmacyId] : [],
    query
  );
}

//===============================================================

export async function getOrderSalesStatisticsForPharmaciesService(
  pharmacyIds: readonly string[] | null,
  query: OrderSalesStatisticsQuery,
  clientId?: string
): Promise<OrderSalesStatisticsDto> {
  const { dateFrom, dateTo } = resolveSalesDateRange(query);
  const rangeError = getSalesDateRangeError({ dateFrom, dateTo });

  // Protect internal callers and the empty-scope path as well as HTTP reads.
  if (rangeError) {
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR, {
      dateTo: [rangeError],
    });
  }

  const groupBy = query.groupBy;

  if (pharmacyIds !== null && !pharmacyIds.length) {
    return {
      currency: '₴',
      groupBy,
      categories: [],

      points: createSalesPoints({
        rows: [],
        dateFrom,
        dateTo,
        groupBy,
        categories: [],
      }),
    };
  }

  if (pharmacyIds === null && !clientId) {
    throw new TypeError('Global client sales require a client ID.');
  }

  const successfulAtRange = {
    $gte: getStartOfDay(dateFrom),
    $lte: getEndOfDay(dateTo),
  };

  const matchFilter: Record<string, unknown> = {
    ...(pharmacyIds === null
      ? {}
      : {
          pharmacyId: { $in: pharmacyIds.map((id) => new Types.ObjectId(id)) },
        }),

    status: 'successful',

    ...(clientId ? { userId: new Types.ObjectId(clientId) } : {}),

    $or: [{ successfulAt: successfulAtRange }, { successfulAt: null }],
  };

  const productId = query.productId
    ? new Types.ObjectId(query.productId)
    : undefined;

  if (productId) {
    matchFilter['items.productId'] = productId;
  }

  const rows = await Order.aggregate<OrderSalesAggregationRow>([
    { $match: matchFilter },
    {
      $set: {
        _salesSuccessfulAt: {
          $ifNull: [
            '$successfulAt',
            {
              $let: {
                vars: {
                  successfulHistory: {
                    $filter: {
                      input: { $ifNull: ['$statusHistory', []] },
                      as: 'history',
                      cond: { $eq: ['$$history.status', 'successful'] },
                    },
                  },
                },

                in: {
                  $arrayElemAt: [
                    {
                      $map: {
                        input: '$$successfulHistory',
                        as: 'history',
                        in: '$$history.changedAt',
                      },
                    },
                    -1,
                  ],
                },
              },
            },
          ],
        },
      },
    },
    { $match: { _salesSuccessfulAt: successfulAtRange } },
    // Keep one input per matching historical line, without unwinding other
    // products or carrying the full Order into the grouped sales calculation.
    {
      $project: {
        _salesSuccessfulAt: 1,

        ...(productId
          ? { items: matchingItems(productId) }
          : {
              'items.quantity': 1,
              'items.totalPrice': 1,
              'items.productSnapshot.categoryId': 1,
              'items.productSnapshot.categoryNameSnapshot': 1,
              'items.productSnapshot.categorySlugSnapshot': 1,
            }),
      },
    },
    { $unwind: '$items' },
    {
      $group: {
        _id: {
          period: {
            $dateToString: {
              date: '$_salesSuccessfulAt',
              format: groupBy === 'day' ? '%Y-%m-%d' : '%Y-%m',
              timezone: 'UTC',
            },
          },

          categoryId: {
            $ifNull: ['$items.productSnapshot.categoryId', null],
          },

          categoryName: {
            $ifNull: ['$items.productSnapshot.categoryNameSnapshot', null],
          },

          categorySlug: {
            $ifNull: ['$items.productSnapshot.categorySlugSnapshot', null],
          },
        },

        quantity: { $sum: '$items.quantity' },
        amount: { $sum: '$items.totalPrice' },
      },
    },
    { $sort: { '_id.period': 1, '_id.categorySlug': 1 } },
  ]);

  const categories = [
    ...new Map(
      rows
        .filter(
          (row) =>
            row.amount > 0 &&
            row._id.categoryId &&
            row._id.categoryName &&
            row._id.categorySlug
        )

        .map((row) => [
          `${String(row._id.categoryId)}:${row._id.categorySlug}`,
          {
            id: String(row._id.categoryId),
            name: row._id.categoryName!,
            slug: row._id.categorySlug!,
          },
        ])
    ).values(),
  ].sort((left, right) =>
    left.name.localeCompare(right.name, 'en', { sensitivity: 'base' })
  );

  // Keep historical names and slugs from the order snapshots. Load current
  // visual metadata together so dictionary changes apply without extra reads.
  const currentCategories = categories.length
    ? await ProductCategory.find({
        _id: {
          $in: categories.map((category) => new Types.ObjectId(category.id)),
        },
      })
        .select('_id color icon')
        .lean<Array<{ _id: Types.ObjectId; color?: string; icon?: string }>>()
    : [];

  const metadataById = new Map(
    currentCategories.map((item) => [String(item._id), item] as const)
  );

  const enrichedCategories = categories.map((category) => {
    const metadata = metadataById.get(category.id);

    return {
      ...category,
      ...(metadata?.color ? { color: metadata.color } : {}),

      icon: resolveProductCategoryIcon({
        slug: category.slug,
        icon: metadata?.icon,
      }),
    };
  });

  return {
    currency: '₴',
    groupBy,
    categories: enrichedCategories,
    points: createSalesPoints({ rows, dateFrom, dateTo, groupBy, categories }),
  };
}
