import type { OrderStatisticsCounts } from '@e-pharmacy/types/orders';

import { ApiError } from '../transport/api-error';

//===================================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;

  const prototype = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

//===================================================================

export function parseClientOrderStatistics(
  value: unknown
): OrderStatisticsCounts {
  if (!isRecord(value)) {
    throw new ApiError('Invalid client order statistics.', {
      transportCode: 'INVALID_RESPONSE',
    });
  }

  const statuses = ['new', 'in_progress', 'successful', 'rejected'] as const;

  const counts = {} as Record<
    (typeof statuses)[number],
    { count: number; amount: number }
  >;

  for (const status of statuses) {
    const item = value[status];

    if (
      !isRecord(item) ||
      typeof item.count !== 'number' ||
      !Number.isSafeInteger(item.count) ||
      item.count < 0 ||
      typeof item.amount !== 'number' ||
      !Number.isFinite(item.amount) ||
      item.amount < 0
    ) {
      throw new ApiError('Invalid client order statistics.', {
        transportCode: 'INVALID_RESPONSE',
      });
    }

    counts[status] = { count: item.count, amount: item.amount };
  }

  return counts;
}
