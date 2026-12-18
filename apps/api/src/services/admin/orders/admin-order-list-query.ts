import { Types, type PipelineStage } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import {
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import { escapeRegExp } from '../../../utils/validation/regexp';

import type {
  AdminOrderEntityFilters,
  resolveAdminOrderListScope,
} from './admin-order-scope';

//===============================================================

type ResolvedListScope = Awaited<ReturnType<typeof resolveAdminOrderListScope>>;
type OrderMatch = Record<string, unknown>;

//===============================================================

// The guard has already validated fixed parents and selected pairs. Resolve
// owner through the current Pharmacy.ownerId and an actual owner-role User;
// absent/deleted owners or empty pharmacy sets must mean no matches.
export async function buildAdminOrderEntityMatch(
  filters: AdminOrderEntityFilters
) {
  const datesMatch: OrderMatch = {};

  if (filters.ownerId) {
    const ownerId = new Types.ObjectId(filters.ownerId);

    const ownerExists = await User.exists({
      _id: ownerId,
      role: USER_ROLES.PHARMACY,
    });

    const pharmacies = ownerExists
      ? await Pharmacy.find({
          ownerId,

          ...(filters.pharmacyId
            ? { _id: new Types.ObjectId(filters.pharmacyId) }
            : {}),
        })
          .select('_id')
          .lean<Array<{ _id: Types.ObjectId }>>()
      : [];

    datesMatch.pharmacyId = { $in: pharmacies.map(({ _id }) => _id) };
  } else if (filters.pharmacyId) {
    datesMatch.pharmacyId = new Types.ObjectId(filters.pharmacyId);
  }

  if (filters.clientId)
    datesMatch.userId = new Types.ObjectId(filters.clientId);

  const productId = filters.productId
    ? new Types.ObjectId(filters.productId)
    : undefined;

  if (productId) datesMatch['items.productId'] = productId;

  return { datesMatch, productId };
}

//===============================================================

export async function buildAdminOrderListMatches(scope: ResolvedListScope) {
  const { query, entityFilters: filters } = scope;
  const { datesMatch, productId } = await buildAdminOrderEntityMatch(filters);

  // The calendar remains scoped to parent + entity dependencies. It is not
  // restricted by order selection, date range, methods, status, or pagination.
  const statisticsMatch: OrderMatch = { ...datesMatch };

  if (filters.orderId)
    statisticsMatch._id = new Types.ObjectId(filters.orderId);

  if (filters.orderNumber) {
    statisticsMatch.orderNumber = new RegExp(
      `^${escapeRegExp(filters.orderNumber)}$`,
      'i'
    );
  }

  if (query.dateFrom || query.dateTo) {
    statisticsMatch.createdAt = {
      ...(query.dateFrom
        ? { $gte: getStartOfBusinessDay(query.dateFrom) }
        : {}),

      ...(query.dateTo ? { $lte: getEndOfBusinessDay(query.dateTo) } : {}),
    };
  }

  if (query.deliveryMethod)
    statisticsMatch['delivery.method'] = query.deliveryMethod;

  if (query.paymentMethod) statisticsMatch.paymentMethod = query.paymentMethod;
  if (query.createdByType) statisticsMatch.createdByType = query.createdByType;

  const rowsMatch: OrderMatch = {
    ...statisticsMatch,
    ...(query.status ? { status: query.status } : {}),
  };

  return { datesMatch, statisticsMatch, rowsMatch, productId };
}

//===============================================================

function matchingItems(productId: Types.ObjectId) {
  return {
    $filter: {
      input: '$items',
      as: 'item',
      cond: { $eq: ['$$item.productId', productId] },
    },
  };
}

//===============================================================

function sumItemField(items: unknown, field: 'quantity' | 'totalPrice') {
  return {
    $sum: { $map: { input: items, as: 'item', in: `$$item.${field}` } },
  };
}

//===============================================================

// No unwind: each Order remains one row and one contribution to the count,
// even if historical data has several items for the same productId.
function productSelection(productId: Types.ObjectId) {
  return {
    $let: {
      vars: { matching: matchingItems(productId) },
      in: {
        $let: {
          vars: {
            prices: {
              $setUnion: [
                {
                  $map: {
                    input: '$$matching',
                    as: 'item',
                    in: '$$item.unitPrice',
                  },
                },
                [],
              ],
            },
          },

          in: {
            productId: { $literal: productId },
            quantity: sumItemField('$$matching', 'quantity'),
            amount: sumItemField('$$matching', 'totalPrice'),

            unitPrice: {
              $cond: [
                { $eq: [{ $size: '$$prices' }, 1] },
                { $arrayElemAt: ['$$prices', 0] },
                null,
              ],
            },

            multipleUnitPrices: { $gt: [{ $size: '$$prices' }, 1] },
          },
        },
      },
    },
  };
}

//===============================================================

export function buildAdminOrderStatisticsPipeline(
  match: OrderMatch,
  productId?: Types.ObjectId
): PipelineStage[] {
  return [
    { $match: match },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },

        amount: {
          $sum: productId
            ? sumItemField(matchingItems(productId), 'totalPrice')
            : '$totalPrice',
        },
      },
    },
  ];
}

//===============================================================

export function buildAdminOrderDatesPipeline(
  match: OrderMatch
): PipelineStage[] {
  return [
    { $match: match },
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$createdAt',
            timezone: 'Europe/Kyiv',
          },
        },
      },
    },
    { $sort: { _id: 1 } },
  ];
}

//===============================================================

export function buildAdminOrderRowsPipeline(
  match: OrderMatch,
  page: number,
  perPage: number,
  productId?: Types.ObjectId
): PipelineStage[] {
  return [
    { $match: match },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: (page - 1) * perPage },
    { $limit: perPage },
    {
      $project: {
        _id: 1,
        userId: 1,
        pharmacyId: 1,
        orderNumber: 1,
        createdAt: 1,
        status: 1,
        createdByType: 1,
        paymentMethod: 1,
        deliveryMethod: '$delivery.method',
        totalItems: 1,
        totalPrice: 1,
        currency: 1,
        clientComment: '$comment',
        rejectedByType: 1,
        'clientSnapshot.name': 1,
        'clientSnapshot.pictureUrl': 1,
        'clientSnapshot.isDefaultPharmacyClient': 1,
        'pharmacySnapshot.name': 1,
        'pharmacySnapshot.imageUrl': 1,

        ...(productId ? { productSelection: productSelection(productId) } : {}),
      },
    },
  ];
}
