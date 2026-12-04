import { Types, type PipelineStage } from 'mongoose';

import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';
import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { Order } from '../../../models/orders/order.model';

import type { AdminProductReadQuery } from '../../../schemas/catalog/admin-product-read.schema';

import {
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import { createSafeRegExp } from '../../../utils/validation/regexp';

//===================================================================

export function adminProductDateRange(from?: string, to?: string) {
  return {
    ...(from ? { $gte: getStartOfBusinessDay(from) } : {}),
    ...(to ? { $lte: getEndOfBusinessDay(to) } : {}),
  };
}

//===================================================================

export function adminProductMatch(
  query: AdminProductReadQuery
): PipelineStage.Match {
  const match: PipelineStage.Match['$match'] = {
    status: query.status ?? { $in: ['new', 'active', 'blocked'] },
  };

  if (query.productId) match._id = new Types.ObjectId(query.productId);
  if (query.categoryId) match.categoryId = new Types.ObjectId(query.categoryId);

  if (query.search) {
    const regex = createSafeRegExp(query.search);

    match.$or = [
      { name: regex },
      { article: regex },

      ...(/^[a-f\d]{24}$/i.test(query.search)
        ? [{ _id: new Types.ObjectId(query.search) }]
        : []),
    ];
  }

  if (query.createdFrom || query.createdTo)
    match.createdAt = adminProductDateRange(query.createdFrom, query.createdTo);

  if (query.updatedFrom || query.updatedTo)
    match.updatedAt = adminProductDateRange(query.updatedFrom, query.updatedTo);

  return { $match: match };
}

//===================================================================

// Explicit projection also keeps unbounded descriptions, notes and documents out of list facets.
export const adminProductListProjection = {
  _id: 1,
  name: 1,
  article: 1,
  categoryId: 1,
  status: 1,
  imageUrl: 1,

  privatePhotoAvailable: {
    $and: [
      { $eq: ['$status', 'new'] },
      { $eq: [{ $type: '$productImage.mediaId' }, 'string'] },
    ],
  },

  rating: 1,
  reviewsCount: 1,
  createdAt: 1,
  updatedAt: 1,
  sourceRequestId: 1,
} as const;

//===================================================================

export function adminProductMetricsStages(): PipelineStage.FacetPipelineStage[] {
  // No pharmacy/owner status filter: even stock in blocked pharmacies prevents deactivation.
  // Detect invalid balances separately; never let a missing/negative balance make a product eligible.
  const validBalance = {
    $and: [
      { $isNumber: '$totalQuantity' },
      { $isNumber: '$reservedQuantity' },
      { $isNumber: '$availableQuantity' },
      { $gte: ['$totalQuantity', 0] },
      { $gte: ['$reservedQuantity', 0] },
      { $gte: ['$availableQuantity', 0] },
      {
        $eq: [
          '$totalQuantity',
          {
            $add: [
              {
                $cond: [
                  { $isNumber: '$reservedQuantity' },
                  '$reservedQuantity',
                  0,
                ],
              },
              {
                $cond: [
                  { $isNumber: '$availableQuantity' },
                  '$availableQuantity',
                  0,
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  return [
    {
      $lookup: {
        from: ProductOffer.collection.name,
        localField: '_id',
        foreignField: 'productId',
        as: 'offerMetrics',

        pipeline: [
          {
            $group: {
              _id: null,
              pharmaciesCount: { $sum: 1 },

              stockQuantity: {
                $sum: { $cond: [validBalance, '$totalQuantity', 0] },
              },

              reservedQuantity: {
                $sum: { $cond: [validBalance, '$reservedQuantity', 0] },
              },

              pharmaciesWithStock: {
                $sum: {
                  $cond: [
                    { $and: [validBalance, { $gt: ['$totalQuantity', 0] }] },
                    1,
                    0,
                  ],
                },
              },

              invalidBalances: { $sum: { $cond: [validBalance, 0, 1] } },
              lastAddedToPharmacyAt: { $max: '$createdAt' },
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: OwnerProductSelection.collection.name,
        localField: '_id',
        foreignField: 'productId',
        as: 'ownerMetrics',
        pipeline: [{ $group: { _id: '$ownerId' } }, { $count: 'count' }],
      },
    },
    {
      $lookup: {
        from: ProductRequest.collection.name,

        let: {
          productId: '$_id',
          sourceId: { $ifNull: ['$sourceRequestId', null] },
        },

        as: 'requestMetrics',

        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ['$productId', '$$productId'] },
                  { $eq: ['$_id', '$$sourceId'] },
                ],
              },
            },
          },
          { $count: 'count' },
        ],
      },
    },
    {
      $lookup: {
        from: Order.collection.name,
        localField: '_id',
        foreignField: 'items.productId',
        as: 'orderMetrics',

        pipeline: [
          { $match: { status: { $in: ['new', 'in_progress', 'successful'] } } },
          {
            $group: {
              _id: null,

              newOrders: {
                $sum: { $cond: [{ $eq: ['$status', 'new'] }, 1, 0] },
              },

              inProgressOrders: {
                $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] },
              },

              lastSuccessfulOrderAt: {
                $max: {
                  $cond: [
                    { $eq: ['$status', 'successful'] },
                    '$successfulAt',
                    null,
                  ],
                },
              },
            },
          },
        ],
      },
    },
    {
      $set: {
        pharmaciesCount: {
          $ifNull: [{ $first: '$offerMetrics.pharmaciesCount' }, 0],
        },

        stockQuantity: {
          $ifNull: [{ $first: '$offerMetrics.stockQuantity' }, 0],
        },

        reservedQuantity: {
          $ifNull: [{ $first: '$offerMetrics.reservedQuantity' }, 0],
        },

        pharmaciesWithStock: {
          $ifNull: [{ $first: '$offerMetrics.pharmaciesWithStock' }, 0],
        },

        invalidBalances: {
          $ifNull: [{ $first: '$offerMetrics.invalidBalances' }, 0],
        },

        ownersCount: { $ifNull: [{ $first: '$ownerMetrics.count' }, 0] },
        requestsCount: { $ifNull: [{ $first: '$requestMetrics.count' }, 0] },
        newOrders: { $ifNull: [{ $first: '$orderMetrics.newOrders' }, 0] },

        inProgressOrders: {
          $ifNull: [{ $first: '$orderMetrics.inProgressOrders' }, 0],
        },

        lastSuccessfulOrderAt: {
          $ifNull: [{ $first: '$orderMetrics.lastSuccessfulOrderAt' }, null],
        },

        lastAddedToPharmacyAt: {
          $ifNull: [{ $first: '$offerMetrics.lastAddedToPharmacyAt' }, null],
        },
      },
    },
    {
      $set: {
        eligibleForDeactivation: {
          $and: [
            { $eq: ['$status', 'active'] },
            { $eq: ['$stockQuantity', 0] },
            { $eq: ['$reservedQuantity', 0] },
            { $eq: ['$invalidBalances', 0] },
            { $eq: ['$newOrders', 0] },
            { $eq: ['$inProgressOrders', 0] },
          ],
        },
      },
    },
    {
      $unset: [
        'offerMetrics',
        'ownerMetrics',
        'requestMetrics',
        'orderMetrics',
      ],
    },
  ];
}

//===================================================================

export function requiresMetricsFilter(q: AdminProductReadQuery): boolean {
  return Boolean(
    q.addedToPharmacies ||
    q.withoutStock ||
    q.withoutUnfinishedOrders ||
    q.eligibleForDeactivation ||
    q.lastSaleFrom ||
    q.lastSaleTo
  );
}

//===================================================================

export function adminProductFilterStages(
  q: AdminProductReadQuery
): PipelineStage[] {
  const stages: PipelineStage[] = [];

  if (q.pharmacyId)
    stages.push(
      {
        $lookup: {
          from: ProductOffer.collection.name,
          localField: '_id',
          foreignField: 'productId',
          as: 'selectedOffer',

          pipeline: [
            { $match: { pharmacyId: new Types.ObjectId(q.pharmacyId) } },
            { $limit: 1 },
            { $project: { _id: 1 } },
          ],
        },
      },
      { $match: { 'selectedOffer.0': { $exists: true } } },
      { $unset: 'selectedOffer' }
    );

  if (!requiresMetricsFilter(q)) return stages;

  stages.push(...adminProductMetricsStages());

  const match: PipelineStage.Match['$match'] = {};

  if (q.addedToPharmacies)
    match.pharmaciesCount = q.addedToPharmacies === 'added' ? { $gt: 0 } : 0;

  if (q.withoutStock)
    match.$expr =
      q.withoutStock === 'true'
        ? {
            $and: [
              { $eq: ['$stockQuantity', 0] },
              { $eq: ['$invalidBalances', 0] },
            ],
          }
        : {
            $or: [
              { $gt: ['$stockQuantity', 0] },
              { $gt: ['$invalidBalances', 0] },
            ],
          };

  if (q.withoutUnfinishedOrders) {
    match.$and = [
      q.withoutUnfinishedOrders === 'true'
        ? { newOrders: 0, inProgressOrders: 0 }
        : {
            $or: [{ newOrders: { $gt: 0 } }, { inProgressOrders: { $gt: 0 } }],
          },
    ];
  }

  if (q.eligibleForDeactivation)
    match.eligibleForDeactivation = q.eligibleForDeactivation === 'true';

  if (q.lastSaleFrom || q.lastSaleTo)
    match.lastSuccessfulOrderAt = adminProductDateRange(
      q.lastSaleFrom,
      q.lastSaleTo
    );

  stages.push({ $match: match });

  return stages;
}
