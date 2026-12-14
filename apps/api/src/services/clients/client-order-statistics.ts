import type { Types } from 'mongoose';

import { Order } from '../../models/orders/order.model';

//===============================================================

// Scope is explicit: an empty pharmacy set never becomes a global query.
// Callers must authorize the client and resolve their permitted scope first.
export async function loadClientOrderStatistics(
  clientObjectId: Types.ObjectId,

  scope:
    | Readonly<{ kind: 'global' }>
    | Readonly<{ kind: 'pharmacies'; pharmacyIds: readonly Types.ObjectId[] }>
) {
  const counts = {
    new: { count: 0, amount: 0 },
    in_progress: { count: 0, amount: 0 },
    successful: { count: 0, amount: 0 },
    rejected: { count: 0, amount: 0 },
  };

  if (scope.kind === 'pharmacies' && !scope.pharmacyIds.length) return counts;

  const rows = await Order.aggregate<{
    _id: keyof typeof counts;
    count: number;
    amount: number;
  }>([
    {
      $match: {
        userId: clientObjectId,

        ...(scope.kind === 'pharmacies'
          ? { pharmacyId: { $in: scope.pharmacyIds } }
          : {}),
      },
    },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        amount: { $sum: '$totalPrice' },
      },
    },
  ]);

  for (const row of rows) {
    if (Object.prototype.hasOwnProperty.call(counts, row._id)) {
      counts[row._id] = { count: row.count, amount: row.amount };
    }
  }

  return counts;
}
