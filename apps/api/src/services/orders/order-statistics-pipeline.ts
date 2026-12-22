import type { Types, PipelineStage } from 'mongoose';

//===============================================================

export function matchingItems(productId: Types.ObjectId) {
  return {
    $filter: {
      input: '$items',
      as: 'item',
      cond: { $eq: ['$$item.productId', productId] },
    },
  };
}

//===============================================================

export function sumItemField(items: unknown, field: 'quantity' | 'totalPrice') {
  return {
    $sum: { $map: { input: items, as: 'item', in: `$$item.${field}` } },
  };
}

//===============================================================

// Keep one group contribution per order, including repeated product lines.
export function buildOrderStatisticsPipeline(
  match: Record<string, unknown>,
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
