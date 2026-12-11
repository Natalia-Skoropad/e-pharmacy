import { Types, type PipelineStage } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';
import { Order } from '../../../models/orders/order.model';

import { PHARMACY_OPERATIONAL_STATUSES } from '../../../constants/pharmacies/pharmacy-status';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { httpError } from '../../../utils/http/httpError';

import type { AdminProductPharmaciesQuery } from '../../../schemas/catalog/admin-product-read.schema';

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

        ...(query.pharmacyId
          ? { pharmacyId: new Types.ObjectId(query.pharmacyId) }
          : {}),
      },
    },
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField: 'pharmacyId',
        foreignField: '_id',
        as: 'pharmacy',

        pipeline: [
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

    ...(query.ownerId
      ? [{ $match: { 'pharmacy.ownerId': new Types.ObjectId(query.ownerId) } }]
      : []),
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
        pipeline: [{ $project: { name: 1 } }],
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
            { $in: ['$pharmacy.status', PHARMACY_OPERATIONAL_STATUSES] },
            { $gt: ['$availableQuantity', 0] },
            { $gt: ['$price', 0] },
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
    const [result] = await ProductOffer.aggregate<{
      items: Row[];
      statistics: Summary[];
    }>([
      ...scope,

      {
        $facet: {
          items: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $skip: (page - 1) * query.perPage },
            { $limit: query.perPage },
            ...orderMetrics,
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
