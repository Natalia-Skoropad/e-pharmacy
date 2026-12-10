import { Types, type PipelineStage } from 'mongoose';

import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';
import { ProductCategory } from '../../../models/catalog/productCategory.model';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type { AdminProductReadQuery } from '../../../schemas/catalog/admin-product-read.schema';

import {
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import { createSafeRegExp } from '../../../utils/validation/regexp';

import { activeProductHasUnpublishedChanges } from '../../catalog/product-publication';
import { RATING_BOUNDS } from '../../pharmacies/registry/pharmacy-registry.constants';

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
    status: query.status ?? {
      $in:
        query.ownerId || query.pharmacyId
          ? ['active', 'blocked']
          : ['new', 'active', 'blocked'],
    },
  };

  if (query.productId) match._id = new Types.ObjectId(query.productId);
  if (query.categoryId) match.categoryId = new Types.ObjectId(query.categoryId);

  if (query.rating) {
    const { min, max, inclusiveMax } = RATING_BOUNDS[query.rating];
    const value = { $ifNull: ['$rating', 0] };

    match.$expr = {
      $and: [
        { $gte: [value, min] },
        inclusiveMax ? { $lte: [value, max] } : { $lt: [value, max] },
      ],
    };
  }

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
  hasUnpublishedChanges: activeProductHasUnpublishedChanges,
  unpublishedSections: 1,
  publishedName: 1,
} as const;

//===================================================================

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

//===================================================================

export function adminProductMetricsStages(): PipelineStage.FacetPipelineStage[] {
  // No pharmacy/owner status filter: even stock in blocked pharmacies prevents deactivation.
  // Detect invalid balances separately; never let a missing/negative balance make a product eligible.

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

type OfferScope = Pick<AdminProductReadQuery, 'ownerId' | 'pharmacyId'>;

//===================================================================

/** Both filters intersect at the same offer, not at unrelated pharmacies. */
export function adminProductOfferScope(
  scope: OfferScope
): PipelineStage.FacetPipelineStage[] {
  const stages: PipelineStage.FacetPipelineStage[] = [];

  if (scope.pharmacyId)
    stages.push({
      $match: { pharmacyId: new Types.ObjectId(scope.pharmacyId) },
    });

  if (scope.ownerId)
    stages.push(
      {
        $lookup: {
          from: Pharmacy.collection.name,
          localField: 'pharmacyId',
          foreignField: '_id',
          as: 'scopePharmacy',

          pipeline: [
            { $match: { ownerId: new Types.ObjectId(scope.ownerId) } },
            { $project: { _id: 1 } },
          ],
        },
      },
      { $match: { 'scopePharmacy.0': { $exists: true } } },
      { $unset: 'scopePharmacy' }
    );

  return stages;
}

//===================================================================

export function adminProductScopeStages(
  scope: OfferScope
): PipelineStage.FacetPipelineStage[] {
  if (!scope.ownerId && !scope.pharmacyId) return [];

  const stages: PipelineStage.FacetPipelineStage[] = [
    {
      $lookup: {
        from: ProductOffer.collection.name,
        localField: '_id',
        foreignField: 'productId',
        as: 'selectedOffer',

        pipeline: [
          ...adminProductOfferScope(scope),
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
      },
    },
  ];

  // Match the owner cabinet's catalog: an explicit owner selection survives
  // even if it currently has no pharmacy offer. A pharmacy filter always
  // requires an actual offer; when both IDs are present they must intersect.
  if (scope.ownerId && !scope.pharmacyId) {
    stages.push(
      {
        $lookup: {
          from: OwnerProductSelection.collection.name,
          localField: '_id',
          foreignField: 'productId',
          as: 'selectedOwnerProduct',
          pipeline: [
            { $match: { ownerId: new Types.ObjectId(scope.ownerId) } },
            { $limit: 1 },
            { $project: { _id: 1 } },
          ],
        },
      },
      {
        $match: {
          $or: [
            { 'selectedOffer.0': { $exists: true } },
            { 'selectedOwnerProduct.0': { $exists: true } },
          ],
        },
      },
      { $unset: ['selectedOffer', 'selectedOwnerProduct'] }
    );
  } else {
    stages.push(
      { $match: { 'selectedOffer.0': { $exists: true } } },
      { $unset: 'selectedOffer' }
    );
  }

  return stages;
}

//===================================================================

/** Only list rows use scoped inventory; deactivation always uses global metrics. */
export function adminProductScopeInventoryStages(
  scope: OfferScope
): PipelineStage.FacetPipelineStage[] {
  return [
    {
      $lookup: {
        from: ProductOffer.collection.name,
        localField: '_id',
        foreignField: 'productId',
        as: 'scopeInventoryRows',

        pipeline: [
          ...adminProductOfferScope(scope),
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

              availableQuantity: {
                $sum: { $cond: [validBalance, '$availableQuantity', 0] },
              },

              price: {
                $avg: {
                  $cond: [
                    {
                      $and: [{ $isNumber: '$price' }, { $gte: ['$price', 0] }],
                    },
                    '$price',
                    null,
                  ],
                },
              },
            },
          },
          { $project: { _id: 0 } },
        ],
      },
    },
    {
      $set: {
        scopeInventory: {
          $ifNull: [
            { $first: '$scopeInventoryRows' },
            {
              pharmaciesCount: 0,
              stockQuantity: 0,
              reservedQuantity: 0,
              availableQuantity: 0,
              price: null,
            },
          ],
        },
      },
    },
    { $unset: 'scopeInventoryRows' },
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

  stages.push(...adminProductScopeStages(q));

  if (q.categorySlug) {
    stages.push(
      {
        $lookup: {
          from: ProductCategory.collection.name,
          localField: 'categoryId',
          foreignField: '_id',
          as: 'selectedCategory',

          pipeline: [
            { $match: { slug: q.categorySlug } },
            { $project: { _id: 1 } },
          ],
        },
      },
      { $match: { 'selectedCategory.0': { $exists: true } } },
      { $unset: 'selectedCategory' }
    );
  }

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
