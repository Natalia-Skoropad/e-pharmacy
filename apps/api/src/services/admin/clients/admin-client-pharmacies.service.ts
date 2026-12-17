import { Types, type PipelineStage } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { User } from '../../../models/accounts/user.model';
import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type { AdminClientPharmaciesQuery } from '../../../schemas/clients/admin-client-read.schema';
import type { PharmacyEntity } from '../../../types/pharmacies/pharmacy';

import {
  getBusinessCalendarDate,
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import { httpError } from '../../../utils/http/httpError';
import { createSafeRegExp } from '../../../utils/validation/regexp';

import { resolveMissingPharmacyBlockSources } from '../../pharmacies/pharmacy-block-source-read.service';

//===================================================================

type PharmacyRow = Pick<
  PharmacyEntity,
  | 'imageUrl'
  | 'email'
  | 'phone'
  | 'location'
  | 'status'
  | 'reviewState'
  | 'blockSource'
  | 'rating'
  | 'reviewsCount'
> & {
  pharmacyId: string;
  pharmacyName: string;
  createdAt: Date;
  firstOrderAt: Date | null;
  lastOrderAt: Date | null;
  ordersCount: number;
  successfulOrdersCount: number;
  successfulOrdersAmount: number;
  owner: { id: string; name: string; pictureUrl: string | null } | null;
};

//===================================================================

type RegistryFacet = {
  items: PharmacyRow[];
  total: { count: number }[];
  dates: { days: Date[] }[];
};

//===================================================================

function identitySearch(search: string, fields: readonly string[]) {
  const regex = createSafeRegExp(search);

  return [
    ...fields.map((field) => ({ [field]: regex })),
    { $expr: { $regexMatch: { input: { $toString: '$_id' }, regex } } },
  ];
}

//===================================================================

/** Global client relationships only; never reuse the owner-authenticated API. */
export async function getAdminClientPharmaciesService(
  clientId: string,
  query: AdminClientPharmaciesQuery
) {
  const clientObjectId = new Types.ObjectId(clientId);

  const client = await User.findOne({
    _id: clientObjectId,
    role: USER_ROLES.CLIENT,
  })
    .select('isDefaultPharmacyClient defaultClientPharmacyId')
    .lean();

  if (!client) throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');

  // Membership is independent of successful order status. Walk-in is confined
  // to its bound pharmacy, including before its first order.
  const candidateIds: Types.ObjectId[] =
    client.isDefaultPharmacyClient || client.defaultClientPharmacyId
      ? client.defaultClientPharmacyId
        ? [client.defaultClientPharmacyId]
        : []
      : await Order.distinct('pharmacyId', { userId: clientObjectId });

  const match: Record<string, unknown> = {
    _id: { $in: candidateIds },
  };

  if (query.pharmacyId) {
    match._id = {
      $in: candidateIds.filter(
        (id) => String(id) === query.pharmacyId?.toLowerCase()
      ),
    };
  }

  if (query.ownerId) match.ownerId = new Types.ObjectId(query.ownerId);
  if (query.status) match.status = query.status;

  if (query.region)
    match['location.region'] = new RegExp(
      `^${createSafeRegExp(query.region).source}$`,
      'i'
    );

  if (query.settlement)
    match['location.settlement'] = new RegExp(
      `^${createSafeRegExp(query.settlement).source}$`,
      'i'
    );

  if (query.pharmacySearch) {
    match.$or = identitySearch(query.pharmacySearch, [
      'name',
      'email',
      'phone',
      'location.address',
      'location.region',
      'location.settlement',
    ]);
  }

  const dateMatch: Record<string, Date> = {};

  if (query.createdFrom)
    dateMatch.$gte = getStartOfBusinessDay(query.createdFrom);

  if (query.createdTo) dateMatch.$lte = getEndOfBusinessDay(query.createdTo);

  const filters: PipelineStage.FacetPipelineStage[] = Object.keys(dateMatch)
    .length
    ? [{ $match: { associationDate: dateMatch } }]
    : [];

  const direction = query.sort === 'created_asc' ? 1 : -1;

  // Starting from existing Pharmacy documents excludes deleted pharmacies
  // without modifying global client order history or order statistics.
  const base: PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: User.collection.name,
        localField: 'ownerId',
        foreignField: '_id',

        pipeline: [
          { $match: { role: USER_ROLES.PHARMACY } },

          ...(query.ownerSearch
            ? [
                {
                  $match: {
                    $or: identitySearch(query.ownerSearch, [
                      'name',
                      'email',
                      'phone',
                    ]),
                  },
                },
              ]
            : []),
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              name: 1,

              pictureUrl: {
                $cond: [
                  {
                    $lte: [
                      { $strLenCP: { $ifNull: ['$pictureUrl', ''] } },
                      4096,
                    ],
                  },
                  '$pictureUrl',
                  null,
                ],
              },
            },
          },
        ],
        as: '_owners',
      },
    },

    ...(query.ownerSearch
      ? [{ $match: { '_owners.0': { $exists: true } } }]
      : []),

    {
      $lookup: {
        from: Order.collection.name,
        localField: '_id',
        foreignField: 'pharmacyId',

        pipeline: [
          { $match: { userId: clientObjectId } },
          {
            $group: {
              _id: null,
              firstOrderAt: { $min: '$createdAt' },
              lastOrderAt: { $max: '$createdAt' },
              ordersCount: { $sum: 1 },

              successfulOrdersCount: {
                $sum: { $cond: [{ $eq: ['$status', 'successful'] }, 1, 0] },
              },

              successfulOrdersAmount: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'successful'] }, '$totalPrice', 0],
                },
              },
            },
          },
        ],
        as: '_metrics',
      },
    },

    { $set: { metric: { $arrayElemAt: ['$_metrics', 0] } } },
    // Ordinary clients require a persisted order even if it was rejected.
    ...(client.isDefaultPharmacyClient
      ? []
      : [{ $match: { '_metrics.0': { $exists: true } } }]),

    {
      $set: {
        associationDate: {
          $ifNull: [
            '$metric.firstOrderAt',
            '$activatedAt',
            '$approvedAt',
            '$createdAt',
          ],
        },
      },
    },
  ];

  const load = async (page: number) => {
    const [result] = await Pharmacy.aggregate<RegistryFacet>([
      ...base,

      {
        $facet: {
          items: [
            ...filters,

            { $sort: { associationDate: direction, _id: direction } },
            { $skip: (page - 1) * query.perPage },
            { $limit: query.perPage },
            {
              $project: {
                _id: 0,
                pharmacyId: { $toString: '$_id' },
                pharmacyName: '$name',
                createdAt: '$associationDate',
                imageUrl: 1,
                email: 1,
                phone: 1,
                location: 1,
                status: 1,
                reviewState: 1,
                blockSource: 1,
                owner: { $ifNull: [{ $arrayElemAt: ['$_owners', 0] }, null] },
                rating: { $ifNull: ['$rating', 0] },
                reviewsCount: { $ifNull: ['$reviewsCount', 0] },
                firstOrderAt: { $ifNull: ['$metric.firstOrderAt', null] },
                lastOrderAt: { $ifNull: ['$metric.lastOrderAt', null] },
                ordersCount: { $ifNull: ['$metric.ordersCount', 0] },

                successfulOrdersCount: {
                  $ifNull: ['$metric.successfulOrdersCount', 0],
                },

                successfulOrdersAmount: {
                  $ifNull: ['$metric.successfulOrdersAmount', 0],
                },
              },
            },
          ],

          total: [...filters, { $count: 'count' }],

          dates: [
            { $group: { _id: null, days: { $addToSet: '$associationDate' } } },
          ],
        },
      },
    ]);
    return result;
  };

  let result = await load(query.page);
  let total = result?.total[0]?.count ?? 0;
  let totalPages = Math.ceil(total / query.perPage);
  let page = Math.min(query.page, Math.max(1, totalPages));

  if (total > 0 && page !== query.page) {
    result = await load(page);
    total = result?.total[0]?.count ?? 0;
    totalPages = Math.ceil(total / query.perPage);
    page = Math.min(page, Math.max(1, totalPages));
  }

  const availableCreatedDates = [
    ...new Set(
      (result?.dates[0]?.days ?? [])
        .map(getBusinessCalendarDate)
        .filter((day): day is string => Boolean(day))
    ),
  ].sort();

  const rows = result?.items ?? [];

  const legacyBlockSources = await resolveMissingPharmacyBlockSources(
    rows.map((row) => ({
      id: row.pharmacyId,
      ownerId: row.owner?.id,
      status: row.status,
      blockSource: row.blockSource,
    }))
  );

  return {
    items: rows.map((row) => ({
      ...row,

      ...(legacyBlockSources.has(row.pharmacyId)
        ? { blockSource: legacyBlockSources.get(row.pharmacyId) }
        : {}),

      createdAt: row.createdAt.toISOString(),
      firstOrderAt: row.firstOrderAt?.toISOString() ?? null,
      lastOrderAt: row.lastOrderAt?.toISOString() ?? null,
    })),

    total,
    totalPages,
    page,
    perPage: query.perPage,
    earliestCreatedAt: availableCreatedDates[0] ?? null,
    availableCreatedDates,
  };
}
