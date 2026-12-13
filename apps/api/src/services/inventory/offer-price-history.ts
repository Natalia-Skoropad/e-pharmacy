import type { PipelineStage } from 'mongoose';

import { DEMO_INITIAL_ARRIVAL_COMMENTS } from '../../utils/catalog/demo-offer-price';

//===================================================================

/** Shared, read-only projection for Admin and authorized product details.
 * Legacy demo repairs set the offer price but deliberately preserve the original
 * zero-price ledger entry. Its arrival date is reconstructed, not the actual
 * correction timestamp. Never substitute offer.updatedAt or an order event.
 */
export function lastPriceUpdateStages(
  collection: string,
  localField: string
): PipelineStage.FacetPipelineStage[] {
  return [
    {
      $lookup: {
        from: collection,
        localField,
        foreignField: 'productOfferId',
        as: 'lastArrival',

        pipeline: [
          {
            $match: {
              eventType: 'arrival',
              source: 'pharmacy_stock',
              stockDelta: { $gt: 0 },
            },
          },
          { $sort: { occurredAt: -1, _id: -1 } },
          { $limit: 1 },
          {
            $project: {
              _id: 0,
              occurredAt: 1,
              unitPrice: 1,
              comment: 1,
              orderId: 1,
              stockDelta: 1,
              reservedDelta: 1,
              availableDelta: 1,
              stockAfter: 1,
              reservedAfter: 1,
              availableAfter: 1,
            },
          },
        ],
      },
    },
    { $set: { lastArrival: { $first: '$lastArrival' } } },
    {
      $set: {
        lastPriceUpdateReconstructed: {
          $and: [
            { $gt: ['$price', 0] },
            { $lte: ['$price', Number.MAX_VALUE] },
            { $eq: [{ $type: '$lastArrival.occurredAt' }, 'date'] },
            { $eq: ['$lastArrival.unitPrice', 0] },
            {
              $in: ['$lastArrival.comment', [...DEMO_INITIAL_ARRIVAL_COMMENTS]],
            },
            { $eq: [{ $ifNull: ['$lastArrival.orderId', null] }, null] },
            { $eq: ['$lastArrival.reservedDelta', 0] },
            { $eq: ['$lastArrival.reservedAfter', 0] },
            { $eq: ['$lastArrival.stockDelta', '$lastArrival.stockAfter'] },
            { $eq: ['$lastArrival.stockDelta', '$lastArrival.availableDelta'] },
            { $eq: ['$lastArrival.stockDelta', '$lastArrival.availableAfter'] },
          ],
        },
      },
    },
    {
      $set: {
        lastPriceUpdate: {
          $cond: [
            {
              $and: [
                { $gt: ['$price', 0] },
                { $lte: ['$price', Number.MAX_VALUE] },
                { $eq: [{ $type: '$lastArrival.occurredAt' }, 'date'] },
                {
                  $or: [
                    { $eq: ['$lastArrival.unitPrice', '$price'] },
                    '$lastPriceUpdateReconstructed',
                  ],
                },
              ],
            },
            '$lastArrival.occurredAt',
            null,
          ],
        },
      },
    },
    { $unset: 'lastArrival' },
  ];
}
