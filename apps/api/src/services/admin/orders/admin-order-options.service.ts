import { Order } from '../../../models/orders/order.model';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';

import type {
  AdminOrderOption,
  AdminOrderOptionsResponse,
} from '../../../types/admin/orders/admin-order-read';

import { resolveAdminOrderOptionsScope } from './admin-order-scope';
import { buildAdminOrderEntityMatch } from './admin-order-list-query';

import {
  adminOrderOptionProjection,
  serializeAdminOrderOption,
  type AdminOrderOptionAggregate,
  buildAdminOrderOptionCandidates,
  buildAdminOrderOptionPage,
} from './admin-order-options-query';

import { restoreAdminOrderOptionWithoutOrders } from './admin-order-option-restore';

//===============================================================

type OptionsFacet = {
  items: AdminOrderOptionAggregate[];
  total: Array<{ count: number }>;
};

//===============================================================

export async function listAdminOrderOptionsService(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
): Promise<AdminOrderOptionsResponse> {
  const scope = await resolveAdminOrderOptionsScope(authorization, input);
  const { query, optionEntityFilters, maySearchCurrentProfile } = scope;

  const { datesMatch: match } =
    await buildAdminOrderEntityMatch(optionEntityFilters);

  const candidates = buildAdminOrderOptionCandidates(
    query.kind,
    match,
    optionEntityFilters.ownerId,
    query.search,
    maySearchCurrentProfile
  );

  const loadPage = async (page: number) => {
    const [result] = await Order.aggregate<OptionsFacet>(
      buildAdminOrderOptionPage(candidates, query.kind, page, query.perPage)
    );

    return result;
  };

  let result = await loadPage(query.page);
  let total = result?.total[0]?.count ?? 0;
  let totalPages = Math.ceil(total / query.perPage);
  let page = totalPages === 0 ? 1 : Math.min(query.page, totalPages);

  if (totalPages > 0 && page !== query.page) {
    result = await loadPage(page);
    total = result?.total[0]?.count ?? 0;
    totalPages = Math.ceil(total / query.perPage);
    page = totalPages === 0 ? 1 : Math.min(page, totalPages);
  }

  const items = (result?.items ?? []).map(serializeAdminOrderOption);

  let selected: AdminOrderOption | null = null;

  if (query.selectedId) {
    selected = items.find((item) => item.id === query.selectedId) ?? null;

    if (!selected) {
      // Independent of the text search, page and own/downstream filters.
      // Still restricted by the same fixed parent & upstream dependencies.
      const selectedMatch =
        query.kind === 'owner'
          ? (
              await buildAdminOrderEntityMatch({
                ...optionEntityFilters,
                ownerId: query.selectedId,
              })
            ).datesMatch
          : match;

      const [row] = await Order.aggregate<AdminOrderOptionAggregate>([
        ...buildAdminOrderOptionCandidates(
          query.kind,
          selectedMatch,
          optionEntityFilters.ownerId,
          undefined,
          false,
          query.selectedId
        ),

        { $limit: 1 },
        adminOrderOptionProjection,
      ]);

      selected = row
        ? serializeAdminOrderOption(row)
        : await restoreAdminOrderOptionWithoutOrders(scope, match);
    }
  }

  return { items, total, totalPages, page, perPage: query.perPage, selected };
}
