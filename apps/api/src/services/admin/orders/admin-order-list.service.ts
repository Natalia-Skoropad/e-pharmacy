import { Order } from '../../../models/orders/order.model';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';

import type {
  AdminOrderListResponse,
  AdminOrderStatistics,
} from '../../../types/admin/orders/admin-order-read';

import type { OrderStatus } from '../../../types/orders/order';

import { resolveAdminOrderListScope } from './admin-order-scope';

import {
  buildAdminOrderListMatches,
  buildAdminOrderStatisticsPipeline,
  buildAdminOrderDatesPipeline,
  buildAdminOrderRowsPipeline,
} from './admin-order-list-query';

import {
  projectAdminOrderRows,
  type AdminOrderRowSource,
} from './admin-order-row-projection';

//===============================================================

type StatusAggregate = { _id: OrderStatus; count: number; amount: number };

//===============================================================

function emptyStatistics(): AdminOrderStatistics {
  return {
    new: { count: 0, amount: 0 },
    in_progress: { count: 0, amount: 0 },
    successful: { count: 0, amount: 0 },
    rejected: { count: 0, amount: 0 },
  };
}

//===============================================================

export async function listAdminOrdersService(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
): Promise<AdminOrderListResponse> {
  // Mandatory service boundary, not only route middleware or UI.
  const scope = await resolveAdminOrderListScope(authorization, input);
  const { query, access } = scope;
  const matches = await buildAdminOrderListMatches(scope);

  const [groups, dates] = await Promise.all([
    Order.aggregate<StatusAggregate>(
      buildAdminOrderStatisticsPipeline(
        matches.statisticsMatch,
        matches.productId
      )
    ),

    Order.aggregate<{ _id: string }>(
      buildAdminOrderDatesPipeline(matches.datesMatch)
    ),
  ]);

  const statistics = emptyStatistics();

  for (const group of groups) {
    if (Object.hasOwn(statistics, group._id)) {
      statistics[group._id] = { count: group.count, amount: group.amount };
    }
  }

  // Status is the sole extra rows-only filter. Derive total from the same
  // grouped count instead of doing a separate count query with drifting filters.
  const total = query.status
    ? statistics[query.status].count
    : groups.reduce((sum, group) => sum + group.count, 0);

  const totalPages = Math.ceil(total / query.perPage);
  const page = totalPages === 0 ? 1 : Math.min(query.page, totalPages);

  const rows = total
    ? await Order.aggregate<AdminOrderRowSource>(
        buildAdminOrderRowsPipeline(
          matches.rowsMatch,
          page,
          query.perPage,
          matches.productId,
          query.scope === 'client'
        )
      )
    : [];

  const availableOrderDates = dates.map((date) => date._id);

  return {
    items: await projectAdminOrderRows(
      rows,
      access,
      query.scope === 'client',
      query.scope === 'global'
    ),

    page,
    perPage: query.perPage,
    total,
    totalPages,
    statistics,
    earliestCreatedAt: availableOrderDates[0] ?? null,
    availableOrderDates,
  };
}
