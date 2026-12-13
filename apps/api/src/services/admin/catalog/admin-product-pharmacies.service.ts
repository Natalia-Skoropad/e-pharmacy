import { Types, type PipelineStage } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';

import { USER_ROLES, USER_STATUSES } from '../../../constants/auth/auth';
import { PHARMACY_OPERATIONAL_STATUSES } from '../../../constants/pharmacies/pharmacy-status';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { createCanonicalLocationRegExp } from '../../../utils/validation/regexp';
import { httpError } from '../../../utils/http/httpError';

import type { AdminProductPharmaciesQuery } from '../../../schemas/catalog/admin-product-read.schema';

import { validBalance as adminProductValidBalance } from './admin-product-read-pipeline';

//===================================================================

// Paginated canonical pharmacy inventory, without sales or inventory summary metrics.
export async function getAdminProductPharmaciesService(
  productId: string,
  query: AdminProductPharmaciesQuery
) {
  const id = new Types.ObjectId(productId);
  const product = await Product.findById(id).select('status').lean();

  if (!product) throw httpError(HTTP_STATUS.NOT_FOUND, 'Product not found.');

  const scope: PipelineStage[] = [
    {
      $match: {
        productId: id,

        ...(query.ownerId
          ? { ownerId: new Types.ObjectId(query.ownerId) }
          : {}),
      },
    },
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField: 'ownerId',
        foreignField: 'ownerId',
        as: 'pharmacy',

        pipeline: [
          ...(query.pharmacyId
            ? [{ $match: { _id: new Types.ObjectId(query.pharmacyId) } }]
            : []),

          {
            $project: {
              name: 1,
              ownerId: 1,
              imageUrl: 1,
              location: 1,
              status: 1,
              reviewState: 1,
              blockSource: 1,
            },
          },
        ],
      },
    },

    { $unwind: '$pharmacy' },

    // The canonical relation includes every pharmacy of a selected owner.
    // A missing offer is an integrity error, not an empty inventory balance.
    {
      $lookup: {
        from: ProductOffer.collection.name,
        localField: 'pharmacy._id',
        foreignField: 'pharmacyId',
        as: 'offers',

        pipeline: [
          { $match: { productId: id } },
          { $limit: 2 },
          {
            $project: {
              createdAt: 1,
              price: 1,
              totalQuantity: 1,
              reservedQuantity: 1,
              availableQuantity: 1,
            },
          },
        ],
      },
    },
    {
      $set: {
        offerCount: { $size: '$offers' },
        offer: { $first: '$offers' },
        pharmacyId: '$pharmacy._id',
      },
    },
    {
      $set: {
        createdAt: '$offer.createdAt',
        offerId: '$offer._id',
        price: '$offer.price',
        totalQuantity: '$offer.totalQuantity',
        reservedQuantity: '$offer.reservedQuantity',
        availableQuantity: '$offer.availableQuantity',
      },
    },
    { $unset: ['offers', 'offer'] },
  ];

  const rowFields: PipelineStage[] = [
    {
      $lookup: {
        from: User.collection.name,
        localField: 'pharmacy.ownerId',
        foreignField: '_id',
        as: 'owner',
        pipeline: [{ $project: { name: 1, role: 1, status: 1 } }],
      },
    },
    { $set: { owner: { $first: '$owner' } } },
    {
      $project: {
        _id: 0,
        offerCount: 1,
        id: { $toString: '$pharmacyId' },
        ownerId: { $toString: '$pharmacy.ownerId' },
        ownerName: { $ifNull: ['$owner.name', null] },
        name: '$pharmacy.name',

        imageUrl: {
          $cond: [
            {
              $lte: [
                { $strLenCP: { $ifNull: ['$pharmacy.imageUrl', ''] } },
                4096,
              ],
            },
            {
              $cond: [
                { $eq: [{ $ifNull: ['$pharmacy.imageUrl', ''] }, ''] },
                null,
                '$pharmacy.imageUrl',
              ],
            },
            null,
          ],
        },

        region: { $ifNull: ['$pharmacy.location.region', ''] },
        settlement: { $ifNull: ['$pharmacy.location.settlement', ''] },
        status: '$pharmacy.status',
        reviewState: { $ifNull: ['$pharmacy.reviewState', null] },
        blockSource: { $ifNull: ['$pharmacy.blockSource', null] },
        addedAt: '$createdAt',
        offerId: 1,

        addedDate: {
          $dateToString: {
            date: '$createdAt',
            format: '%Y-%m-%d',
            timezone: 'Europe/Kyiv',
          },
        },

        price: 1,
        stock: '$totalQuantity',
        reserved: '$reservedQuantity',
        available: '$availableQuantity',

        maySell: {
          $and: [
            { $literal: product.status === 'active' },
            { $eq: ['$owner.role', USER_ROLES.PHARMACY] },
            { $eq: ['$owner.status', USER_STATUSES.ACTIVE] },

            adminProductValidBalance,

            { $in: ['$pharmacy.status', PHARMACY_OPERATIONAL_STATUSES] },
          ],
        },
      },
    },
    {
      $set: {
        availability: {
          $switch: {
            branches: [
              { case: { $not: ['$maySell'] }, then: 'unavailable' },
              { case: { $eq: ['$stock', 0] }, then: 'out-of-stock' },
              {
                case: {
                  $not: [
                    {
                      $and: [
                        { $isNumber: '$price' },
                        { $gt: ['$price', 0] },
                        { $lte: ['$price', Number.MAX_VALUE] },
                      ],
                    },
                  ],
                },
                then: 'unavailable',
              },
              { case: { $gt: ['$available', 0] }, then: 'available' },
              { case: { $gt: ['$reserved', 0] }, then: 'reserved' },
            ],
            default: 'out-of-stock',
          },
        },
      },
    },
    { $set: { sellable: { $eq: ['$availability', 'available'] } } },
  ];

  const match = {
    ...(query.status ? { status: query.status } : {}),

    ...(query.region
      ? { region: createCanonicalLocationRegExp(query.region) }
      : {}),

    ...(query.settlement
      ? { settlement: createCanonicalLocationRegExp(query.settlement) }
      : {}),

    ...(query.dateFrom || query.dateTo
      ? {
          addedDate: {
            ...(query.dateFrom ? { $gte: query.dateFrom } : {}),
            ...(query.dateTo ? { $lte: query.dateTo } : {}),
          },
        }
      : {}),

    ...(query.stock ? { availability: query.stock } : {}),
  };

  const emptyOptions = {
    dates: [] as string[],
    locations: [] as { region: string; settlement: string }[],
  };

  if (product.status === 'new')
    return {
      items: [],
      page: 1,
      perPage: query.perPage,
      total: 0,
      totalPages: 0,
      filterOptions: emptyOptions,
    };

  type Row = {
    id: string;
    ownerId: string;
    ownerName: string | null;
    name: string;
    imageUrl: string | null;
    status: string;
    reviewState: string | null;
    blockSource: string | null;
    addedAt: Date;
    lastPriceUpdate: Date | null;
    price: number;
    stock: number;
    reserved: number;
    available: number;
    sellable: boolean;
  };

  const readPage = async (page: number) => {
    const [result] = await OwnerProductSelection.aggregate<{
      items: Row[];
      totals: { count: number }[];
      integrity: { count: number }[];
      dates: { _id: string }[];
      locations: { _id: { region: string; settlement: string } }[];
    }>([
      ...scope,
      ...rowFields,

      {
        $facet: {
          integrity: [
            { $match: { offerCount: { $ne: 1 } } },
            { $count: 'count' },
          ],

          items: [
            { $match: { offerCount: 1, ...match } },
            { $sort: { addedAt: -1, id: -1 } },
            { $skip: (page - 1) * query.perPage },
            { $limit: query.perPage },
            // Only positive stock arrivals can establish the current price.
            // Reserve/release/write-off events and metadata edits do not.
            {
              $lookup: {
                from: StockMovement.collection.name,
                localField: 'offerId',
                foreignField: 'productOfferId',
                as: 'lastArrival',

                pipeline: [
                  {
                    $match: {
                      eventType: 'arrival',
                      source: 'pharmacy_stock',
                      stockDelta: { $gt: 0 },
                      unitPrice: { $gt: 0 },
                    },
                  },
                  { $sort: { occurredAt: -1, _id: -1 } },
                  { $limit: 1 },
                  { $project: { _id: 0, occurredAt: 1, unitPrice: 1 } },
                ],
              },
            },
            { $set: { lastArrival: { $first: '$lastArrival' } } },
            {
              $set: {
                lastPriceUpdate: {
                  $cond: [
                    {
                      $and: [
                        { $gt: ['$price', 0] },
                        { $eq: ['$lastArrival.unitPrice', '$price'] },
                      ],
                    },
                    { $ifNull: ['$lastArrival.occurredAt', null] },
                    null,
                  ],
                },
              },
            },
            {
              $unset: [
                'offerId',
                'lastArrival',
                'offerCount',
                'region',
                'settlement',
                'addedDate',
                'availability',
                'maySell',
              ],
            },
          ],

          totals: [
            { $match: { offerCount: 1, ...match } },
            { $count: 'count' },
          ],

          dates: [
            { $match: { offerCount: 1, addedDate: { $type: 'string' } } },
            { $group: { _id: '$addedDate' } },
            { $sort: { _id: 1 } },
          ],

          locations: [
            { $match: { offerCount: 1, region: { $ne: '' } } },
            {
              $group: { _id: { region: '$region', settlement: '$settlement' } },
            },
          ],
        },
      },
    ]).allowDiskUse(true);

    if (result?.integrity[0]?.count)
      throw httpError(
        HTTP_STATUS.CONFLICT,
        'Product pharmacy offers are inconsistent with the owner catalog.'
      );

    return {
      items: result?.items ?? [],
      total: result?.totals[0]?.count ?? 0,

      filterOptions: {
        dates: result?.dates.map((row) => row._id) ?? [],
        locations: result?.locations.map((row) => row._id) ?? [],
      },
    };
  };

  let page = query.page;
  let result = await readPage(page);

  const safePage = Math.min(
    page,
    Math.max(1, Math.ceil(result.total / query.perPage))
  );

  if (safePage !== page) {
    page = safePage;
    result = await readPage(page);
  }

  return {
    ...result,

    items: result.items.map((row) => ({
      ...row,
      addedAt: row.addedAt.toISOString(),
      lastPriceUpdate: row.lastPriceUpdate?.toISOString() ?? null,
    })),

    page,
    perPage: query.perPage,
    totalPages: Math.ceil(result.total / query.perPage),
  };
}
