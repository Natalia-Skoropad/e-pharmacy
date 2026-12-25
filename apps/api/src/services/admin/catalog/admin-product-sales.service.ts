import { Types, type PipelineStage } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { Order } from '../../../models/orders/order.model';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { API_MESSAGES } from '../../../constants/shared/messages';

import { httpError } from '../../../utils/http/httpError';

import {
  getStartOfDay,
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import type { AdminProductSalesQuery } from '../../../schemas/catalog/admin-product-read.schema';
import { getSalesDateRangeError } from '../../../schemas/shared/date.schema';

import { matchingItems } from '../../orders/order-statistics-pipeline';

//===================================================================

// The chart reads only historical values of the selected product's order lines.
type SalesPoint = { _id: string; quantity: number; amount: number };

//===================================================================

export async function getAdminProductSalesService(
  productId: string,
  query: AdminProductSalesQuery
) {
  const rangeError = getSalesDateRangeError(query);

  if (rangeError) {
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR, {
      dateTo: [rangeError],
    });
  }

  const id = new Types.ObjectId(productId);
  const product = await Product.findById(id).select('status').lean();

  if (!product) throw httpError(HTTP_STATUS.NOT_FOUND, 'Product not found.');

  const range = {
    $gte: getStartOfBusinessDay(query.dateFrom),
    $lte: getEndOfBusinessDay(query.dateTo),
  };

  const periodFormat = query.groupBy === 'day' ? '%Y-%m-%d' : '%Y-%m';

  const match: PipelineStage.Match['$match'] = {
    status: 'successful',
    'items.productId': id,

    ...(query.pharmacyId
      ? { pharmacyId: new Types.ObjectId(query.pharmacyId) }
      : {}),

    $or: [{ successfulAt: range }, { successfulAt: null }],
  };

  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $set: {
        salesDate: {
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
    { $match: { salesDate: range } },
  ];

  // Only scoped reads need the current pharmacy-owner relation. Unscoped
  // reads must retain historical sales even if the pharmacy no longer exists.
  if (query.ownerId) {
    pipeline.push(
      {
        $lookup: {
          from: Pharmacy.collection.name,
          localField: 'pharmacyId',
          foreignField: '_id',
          as: 'salesPharmacy',
          pipeline: [{ $project: { ownerId: 1 } }],
        },
      },
      { $match: { 'salesPharmacy.ownerId': new Types.ObjectId(query.ownerId) } }
    );
  }

  pipeline.push(
    { $project: { salesDate: 1, items: matchingItems(id) } },
    { $unwind: '$items' },
    {
      $group: {
        _id: {
          $dateToString: {
            date: '$salesDate',
            format: periodFormat,
            timezone: 'Europe/Kyiv',
          },
        },

        quantity: { $sum: '$items.quantity' },
        amount: { $sum: '$items.totalPrice' },
      },
    }
  );

  const result =
    product.status === 'new'
      ? []
      : await Order.aggregate<SalesPoint>(pipeline).allowDiskUse(true);

  const values = new Map(result.map((point) => [point._id, point]));
  const points = [];
  const cursor = getStartOfDay(query.dateFrom);
  const end = getStartOfDay(query.dateTo);

  if (query.groupBy === 'month') cursor.setUTCDate(1);

  const formatter = new Intl.DateTimeFormat('en-GB', {
    ...(query.groupBy === 'day'
      ? { day: '2-digit', month: 'short' }
      : { month: 'short', year: 'numeric' }),
    timeZone: 'UTC',
  });

  while (cursor <= end) {
    const key = cursor.toISOString().slice(0, query.groupBy === 'day' ? 10 : 7);
    const value = values.get(key);

    points.push({
      key,
      label: formatter.format(cursor),
      quantity: value?.quantity ?? 0,
      amount: value?.amount ?? 0,
    });

    if (query.groupBy === 'day') cursor.setUTCDate(cursor.getUTCDate() + 1);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return {
    currency: '₴' as const,
    groupBy: query.groupBy,
    points,
  };
}
