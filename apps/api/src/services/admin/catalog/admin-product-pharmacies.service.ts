import { Types, type PipelineStage } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';
import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';
import { Order } from '../../../models/orders/order.model';

import { USER_ROLES, USER_STATUSES } from '../../../constants/auth/auth';
import { PHARMACY_OPERATIONAL_STATUSES } from '../../../constants/pharmacies/pharmacy-status';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { httpError } from '../../../utils/http/httpError';
import type { AdminProductPharmaciesQuery } from '../../../schemas/catalog/admin-product-read.schema';

import { validBalance as adminProductValidBalance } from './admin-product-read-pipeline';

//===================================================================

// Inventory totals apply to the entire filtered relation, not the visible page.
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
        price: '$offer.price',
        totalQuantity: '$offer.totalQuantity',
        reservedQuantity: '$offer.reservedQuantity',
        availableQuantity: '$offer.availableQuantity',
      },
    },
    { $unset: ['offers', 'offer'] },
  ];

  const orderMetrics: PipelineStage.FacetPipelineStage[] = [
    {
      $lookup: {
        from: Order.collection.name,
        localField: 'pharmacyId',
        foreignField: 'pharmacyId',
        as: 'sales',

        pipeline: [
          { $match: { status: 'successful', 'items.productId': id } },
          {
            $project: {
              lines: {
                $filter: {
                  input: '$items',
                  as: 'line',
                  cond: { $eq: ['$$line.productId', id] },
                },
              },

              saleDate: {
                $ifNull: [
                  '$successfulAt',
                  {
                    $arrayElemAt: [
                      {
                        $map: {
                          input: {
                            $filter: {
                              input: { $ifNull: ['$statusHistory', []] },
                              as: 'history',
                              cond: { $eq: ['$$history.status', 'successful'] },
                            },
                          },
                          as: 'history',
                          in: '$$history.changedAt',
                        },
                      },
                      -1,
                    ],
                  },
                ],
              },
            },
          },
          {
            $group: {
              _id: null,
              ordersCount: { $sum: 1 },
              soldQuantity: { $sum: { $sum: '$lines.quantity' } },
              salesAmount: { $sum: { $sum: '$lines.totalPrice' } },
              lastOrderAt: { $max: '$saleDate' },
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: 'pharmacy.ownerId',
        foreignField: '_id',
        as: 'owner',
        pipeline: [{ $project: { name: 1, role: 1, status: 1 } }],
      },
    },
    { $set: { sales: { $first: '$sales' }, owner: { $first: '$owner' } } },
    {
      $project: {
        _id: 0,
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
        address: { $ifNull: ['$pharmacy.location.address', ''] },
        status: '$pharmacy.status',
        reviewState: { $ifNull: ['$pharmacy.reviewState', null] },
        blockSource: { $ifNull: ['$pharmacy.blockSource', null] },
        addedAt: '$createdAt',
        price: 1,
        stock: '$totalQuantity',
        reserved: '$reservedQuantity',
        available: '$availableQuantity',

        sellable: {
          $and: [
            { $literal: product.status === 'active' },
            { $eq: ['$owner.role', USER_ROLES.PHARMACY] },
            { $eq: ['$owner.status', USER_STATUSES.ACTIVE] },

            adminProductValidBalance,

            { $isNumber: '$price' },
            { $in: ['$pharmacy.status', PHARMACY_OPERATIONAL_STATUSES] },
            { $gt: ['$availableQuantity', 0] },
            { $gt: ['$price', 0] },
            { $lte: ['$price', Number.MAX_VALUE] },
          ],
        },

        ordersCount: { $ifNull: ['$sales.ordersCount', 0] },
        soldQuantity: { $ifNull: ['$sales.soldQuantity', 0] },
        salesAmount: { $ifNull: ['$sales.salesAmount', 0] },
        lastOrderAt: { $ifNull: ['$sales.lastOrderAt', null] },
      },
    },
  ];

  const emptyStatistics = {
    pharmacies: 0,
    averagePrice: null,
    stock: 0,
    reserved: 0,
    available: 0,
    stockValue: 0,
  };

  if (product.status === 'new')
    return {
      items: [],
      page: 1,
      perPage: query.perPage,
      total: 0,
      totalPages: 0,
      statistics: emptyStatistics,
    };

  type Summary = Omit<typeof emptyStatistics, 'averagePrice'> & {
    averagePrice: number | null;
  };

  type Row = {
    id: string;
    ownerId: string;
    ownerName: string | null;
    name: string;
    imageUrl: string | null;
    region: string;
    settlement: string;
    address: string;
    status: string;
    reviewState: string | null;
    blockSource: string | null;
    addedAt: Date;
    price: number;
    stock: number;
    reserved: number;
    available: number;
    sellable: boolean;
    ordersCount: number;
    soldQuantity: number;
    salesAmount: number;
    lastOrderAt: Date | null;
  };

  const readPage = async (page: number) => {
    const [result] = await OwnerProductSelection.aggregate<{
      items: Row[];
      statistics: Summary[];
      integrity: { count: number }[];
    }>([
      ...scope,

      {
        $facet: {
          items: [
            { $match: { offerCount: 1 } },
            { $sort: { createdAt: -1, pharmacyId: -1 } },
            { $skip: (page - 1) * query.perPage },
            { $limit: query.perPage },
            ...orderMetrics,
          ],

          integrity: [
            { $match: { offerCount: { $ne: 1 } } },
            { $count: 'count' },
          ],

          statistics: [
            {
              $group: {
                _id: null,
                pharmacies: { $sum: 1 },
                averagePrice: { $avg: '$price' },
                stock: { $sum: '$totalQuantity' },
                reserved: { $sum: '$reservedQuantity' },
                available: { $sum: '$availableQuantity' },

                stockValue: {
                  $sum: { $multiply: ['$price', '$totalQuantity'] },
                },
              },
            },
            { $project: { _id: 0 } },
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
      statistics: result?.statistics[0] ?? emptyStatistics,
    };
  };

  let page = query.page;
  let result = await readPage(page);

  const safePage = Math.min(
    page,
    Math.max(1, Math.ceil(result.statistics.pharmacies / query.perPage))
  );

  if (safePage !== page) {
    page = safePage;
    result = await readPage(page);
  }

  const total = result.statistics.pharmacies;

  return {
    items: result.items.map((row) => ({
      ...row,
      addedAt: row.addedAt.toISOString(),
      lastOrderAt: row.lastOrderAt?.toISOString() ?? null,
    })),

    page,
    perPage: query.perPage,
    total,
    totalPages: Math.ceil(total / query.perPage),
    statistics: result.statistics,
  };
}
