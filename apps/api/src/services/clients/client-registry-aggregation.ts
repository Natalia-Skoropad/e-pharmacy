import { Types, type PipelineStage } from 'mongoose';

import { USER_ROLES } from '../../constants/auth/auth';

import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import type { ClientsQuery } from '../../schemas/clients/client.schema';

import { buildClientFilterStages } from './client-registry-filters';

import type {
  ClientRow,
  ClientStatistics,
  ClientAggregationResult,
} from './client-types';

//===============================================================

export async function getClientRowsForPharmacy(
  pharmacyId: Types.ObjectId,
  query: ClientsQuery,
  exactClientId?: Types.ObjectId
) {
  return getClientRowsForPharmacies([pharmacyId], query, exactClientId);
}

//===============================================================

/** One database aggregation and one pagination across authorized pharmacies. */
export async function getClientRowsForPharmacies(
  pharmacyIds: readonly Types.ObjectId[],
  query: ClientsQuery,
  exactClientId?: Types.ObjectId
): Promise<{
  items: ClientRow[];
  total: number;
  statistics: ClientStatistics;
  earliestCreatedAt: string | null;
  availableClientAddedDates?: string[];
}> {
  if (pharmacyIds.length === 0) {
    return {
      items: [],
      total: 0,
      statistics: { total: 0, repeat: 0, active: 0, blocked: 0 },
      earliestCreatedAt: null,
      availableClientAddedDates: [],
    };
  }

  const filterStages = buildClientFilterStages(query);
  const skip = (query.page - 1) * query.perPage;

  // Available days must be computed from every eligible buyer, not just the
  // current page, and must remain selectable when the date range changes.
  const clientAddedDatesFacet: PipelineStage.FacetPipelineStage[] = [
    ...buildClientFilterStages({
      ...query,
      firstOrderFrom: undefined,
      firstOrderTo: undefined,
    }),
    { $match: { firstOrderAt: { $type: 'date' } } },
    {
      $group: {
        _id: null,
        days: {
          $addToSet: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$firstOrderAt',
              timezone: 'Europe/Kyiv',
            },
          },
        },
      },
    },
    { $project: { _id: 0, days: 1 } },
  ];

  const itemsFacet: PipelineStage.FacetPipelineStage[] = [
    ...filterStages,

    { $sort: { isDefault: -1, firstOrderAt: -1 } },
    { $skip: skip },
    { $limit: query.perPage },
  ];

  const totalFacet: PipelineStage.FacetPipelineStage[] = [
    ...filterStages,

    { $count: 'count' },
  ];

  const statisticsFacet: PipelineStage.FacetPipelineStage[] = [
    {
      $group: {
        _id: null,
        total: { $sum: 1 },

        repeat: {
          $sum: {
            $cond: [{ $gte: ['$successfulOrdersCount', 2] }, 1, 0],
          },
        },

        active: {
          $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
        },

        blocked: {
          $sum: { $cond: [{ $eq: ['$status', 'blocked'] }, 1, 0] },
        },

        // Walk-in clients have no orders before their first counter sale,
        // but they do have a creation/activation date and must enable the
        // Client added date filter in both owner and pharmacy views.
        earliestOrderAt: { $min: '$firstOrderAt' },
      },
    },
    {
      $project: {
        _id: 0,
        total: 1,
        repeat: 1,
        active: 1,
        blocked: 1,

        earliestOrderAt: 1,
      },
    },
  ];

  const pipeline: PipelineStage[] = [
    {
      $match: {
        pharmacyId: { $in: pharmacyIds },
        ...(exactClientId ? { userId: exactClientId } : {}),

        ...(query.productId
          ? {
              status: 'successful',
              'items.productId': new Types.ObjectId(query.productId),
            }
          : {}),
      },
    },

    {
      $set: {
        latestDeliveryAddressCandidate: {
          $cond: [
            {
              $and: [
                { $eq: ['$delivery.method', 'postal_delivery'] },
                {
                  $gt: [
                    {
                      $strLenCP: {
                        $ifNull: ['$delivery.details.address', ''],
                      },
                    },
                    0,
                  ],
                },
              ],
            },
            '$delivery.details.address',
            null,
          ],
        },

        hasDeliveryAddressCandidate: {
          $cond: [
            {
              $and: [
                { $eq: ['$delivery.method', 'postal_delivery'] },
                {
                  $gt: [
                    {
                      $strLenCP: {
                        $ifNull: ['$delivery.details.address', ''],
                      },
                    },
                    0,
                  ],
                },
              ],
            },
            1,
            0,
          ],
        },
      },
    },

    // Product-specific clients are actual buyers only. Each matching
    // successful order contributes one order, but only this product's
    // line items contribute quantity and revenue (not the order total).
    ...(query.productId
      ? [
          {
            $set: {
              matchingProductItems: {
                $filter: {
                  input: '$items',
                  as: 'item',
                  cond: {
                    $eq: [
                      '$$item.productId',
                      new Types.ObjectId(query.productId),
                    ],
                  },
                },
              },
            },
          } as PipelineStage,
        ]
      : []),

    {
      $sort: {
        userId: 1,
        pharmacyId: 1,
        hasDeliveryAddressCandidate: -1,
        createdAt: -1,
      },
    },

    {
      $group: {
        // One client per owner regardless of how many pharmacies served them.
        _id: '$userId',
        pharmacyId: { $first: '$pharmacyId' },
        firstOrderAt: { $min: '$createdAt' },
        earliestOrderAt: { $min: '$createdAt' },

        successfulOrdersCount: {
          $sum: { $cond: [{ $eq: ['$status', 'successful'] }, 1, 0] },
        },

        successfulOrdersAmount: {
          $sum: query.productId
            ? {
                $sum: {
                  $map: {
                    input: '$matchingProductItems',
                    as: 'item',
                    in: '$$item.totalPrice',
                  },
                },
              }
            : { $cond: [{ $eq: ['$status', 'successful'] }, '$totalPrice', 0] },
        },

        // Total units sold, regardless of how many orders the client placed.
        productQuantity: {
          $sum: query.productId
            ? {
                $sum: {
                  $map: {
                    input: '$matchingProductItems',
                    as: 'item',
                    in: '$$item.quantity',
                  },
                },
              }
            : 0,
        },

        latestDeliveryAddress: { $first: '$latestDeliveryAddressCandidate' },
      },
    },

    {
      $lookup: {
        from: User.collection.name,
        localField: '_id',
        foreignField: '_id',

        pipeline: [
          {
            $project: {
              role: 1,
              name: 1,
              email: 1,
              phone: 1,
              address: 1,
              pictureUrl: 1,
              status: 1,
              statusReason: 1,
              isDefaultPharmacyClient: 1,
              defaultClientPharmacyId: 1,
            },
          },
        ],
        as: 'user',
      },
    },

    { $unwind: '$user' },
    {
      $match: {
        'user.role': USER_ROLES.CLIENT,
        $or: [
          {
            'user.isDefaultPharmacyClient': { $ne: true },
            'user.defaultClientPharmacyId': null,
          },
          { 'user.defaultClientPharmacyId': { $in: pharmacyIds } },
        ],
      },
    },

    // Product buyers are already grouped by user. No zero-order Walk-in
    // union or second sort/group is needed when a product is selected.
    ...(query.productId
      ? []
      : ([
          { $set: { sourcePriority: 1 } },

          {
            $unionWith: {
              coll: User.collection.name,
              pipeline: [
                {
                  $match: {
                    role: USER_ROLES.CLIENT,
                    defaultClientPharmacyId: { $in: pharmacyIds },
                    ...(exactClientId ? { _id: exactClientId } : {}),
                  },
                },

                {
                  $project: {
                    _id: '$_id',
                    pharmacyId: '$defaultClientPharmacyId',
                    firstOrderAt: { $literal: null },
                    earliestOrderAt: { $literal: null },
                    successfulOrdersCount: { $literal: 0 },
                    successfulOrdersAmount: { $literal: 0 },
                    productQuantity: { $literal: 0 },
                    latestDeliveryAddress: { $literal: null },
                    sourcePriority: { $literal: 0 },

                    user: {
                      _id: '$_id',
                      name: '$name',
                      email: '$email',
                      phone: '$phone',
                      address: '$address',
                      pictureUrl: '$pictureUrl',
                      status: '$status',
                      statusReason: '$statusReason',
                      isDefaultPharmacyClient: '$isDefaultPharmacyClient',
                      defaultClientPharmacyId: '$defaultClientPharmacyId',
                    },
                  },
                },
              ],
            },
          },

          { $sort: { _id: 1, sourcePriority: -1 } },

          {
            $group: {
              _id: '$_id',
              row: { $first: '$$ROOT' },
            },
          },

          { $replaceRoot: { newRoot: '$row' } },
        ] satisfies PipelineStage[])),
    {
      $set: {
        isDefault: {
          $or: [
            { $eq: ['$user.isDefaultPharmacyClient', true] },
            {
              $ne: [{ $ifNull: ['$user.defaultClientPharmacyId', null] }, null],
            },
          ],
        },

        pharmacyId: {
          $ifNull: ['$user.defaultClientPharmacyId', '$pharmacyId'],
        },
      },
    },
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField: 'pharmacyId',
        foreignField: '_id',
        as: 'pharmacy',
      },
    },
    { $unwind: '$pharmacy' },

    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        pharmacyId: { $toString: '$pharmacyId' },
        pharmacyName: '$pharmacy.name',

        photoUrl: {
          $cond: [
            '$isDefault',
            { $ifNull: ['$pharmacy.imageUrl', null] },
            { $ifNull: ['$user.pictureUrl', null] },
          ],
        },

        firstOrderAt: {
          $cond: [
            '$isDefault',
            {
              $ifNull: [
                '$pharmacy.activatedAt',
                { $ifNull: ['$pharmacy.approvedAt', '$pharmacy.createdAt'] },
              ],
            },
            '$firstOrderAt',
          ],
        },

        earliestOrderAt: 1,
        name: { $cond: ['$isDefault', 'Walk-in client', '$user.name'] },
        email: { $cond: ['$isDefault', '', '$user.email'] },
        phone: { $cond: ['$isDefault', '', '$user.phone'] },

        address: {
          $cond: [
            '$isDefault',
            '',
            {
              $cond: [
                { $gt: [{ $strLenCP: { $ifNull: ['$user.address', ''] } }, 0] },
                '$user.address',
                { $ifNull: ['$latestDeliveryAddress', 'Not specified'] },
              ],
            },
          ],
        },

        successfulOrdersCount: 1,
        successfulOrdersAmount: 1,
        productQuantity: 1,

        status: {
          $cond: [
            '$isDefault',
            'active',
            {
              $cond: [
                { $eq: ['$user.status', 'blocked'] },
                'blocked',
                'active',
              ],
            },
          ],
        },

        statusReason: {
          $cond: [
            '$isDefault',
            null,
            { $ifNull: ['$user.statusReason', null] },
          ],
        },

        isDefault: 1,
      },
    },

    ...(query.orderPharmacyId
      ? [
          {
            $match: {
              status: 'active',
              $or: [
                { isDefault: false },
                {
                  isDefault: true,
                  pharmacyId: query.orderPharmacyId.toLowerCase(),
                },
              ],
            },
          },
        ]
      : []),
    {
      $facet: {
        items: itemsFacet,
        total: totalFacet,
        statistics: statisticsFacet,
        clientAddedDates: clientAddedDatesFacet,
      },
    },
  ];

  const [result] = await Order.aggregate<ClientAggregationResult>(pipeline);
  const total = result?.total[0]?.count ?? 0;

  const statistics = result?.statistics[0] ?? {
    total: 0,
    repeat: 0,
    active: 0,
    blocked: 0,
    earliestOrderAt: null,
  };

  return {
    items: (result?.items ?? []).map((client) => ({
      id: client.id,
      pharmacyId: client.pharmacyId,
      pharmacyName: client.pharmacyName,
      photoUrl: client.photoUrl,
      firstOrderAt: client.firstOrderAt.toISOString(),

      name: client.name,
      email: client.email,
      phone: client.phone,
      address: client.address,

      successfulOrdersCount: client.successfulOrdersCount,
      successfulOrdersAmount: client.successfulOrdersAmount,

      ...(query.productId ? { productQuantity: client.productQuantity } : {}),

      status: client.status,

      ...(client.statusReason ? { statusReason: client.statusReason } : {}),

      isDefault: client.isDefault,
    })),

    total,

    statistics: {
      total: statistics.total,
      repeat: statistics.repeat,
      active: statistics.active,
      blocked: statistics.blocked,
    },

    earliestCreatedAt: statistics.earliestOrderAt
      ? statistics.earliestOrderAt.toISOString().slice(0, 10)
      : null,

    availableClientAddedDates: [
      ...(result?.clientAddedDates?.[0]?.days ?? []),
    ].sort(),
  };
}
