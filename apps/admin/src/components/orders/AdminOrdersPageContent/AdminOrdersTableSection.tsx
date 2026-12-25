'use client';

import { useMemo } from 'react';

import {
  ADMIN_ORDER_LIST_PER_PAGE_VALUES,
  ADMIN_ORDER_MAX_PAGE,
} from '@e-pharmacy/config/orders';

import {
  DELIVERY_METHOD_LABELS,
  ORDER_CREATED_BY_LABELS,
  ORDER_STATUS_PRESENTATION,
  PAYMENT_METHOD_LABELS,
} from '@e-pharmacy/config/presentation';

import {
  OrderRegistryTable,
  type OrderRegistryPresentation,
} from '@e-pharmacy/ui/cabinet';

import { CountLabel } from '@e-pharmacy/ui/data-display';
import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import { countAdminOrderActiveFilters } from '@/lib/orders/admin-orders-drawer-filters';

import {
  buildAdminOrdersPagePath,
  buildAdminOrdersPerPagePath,
  type AdminOrdersRouteQuery,
} from '@/lib/orders/admin-orders-paths';

import type { AdminOrdersResourceResult } from './admin-orders-resource';
import { toAdminOrderTableRow } from './admin-order-table-row';

import css from './AdminOrdersPageContent.module.css';

//===================================================================

const presentation = {
  deliveryLabels: DELIVERY_METHOD_LABELS,
  paymentLabels: PAYMENT_METHOD_LABELS,
  createdByLabels: ORDER_CREATED_BY_LABELS,
  statusPresentation: ORDER_STATUS_PRESENTATION,
} satisfies OrderRegistryPresentation;

//===================================================================

export function AdminOrdersTableSection({
  query,
  current,
  isNavigating,
  onNavigate,
  onRetry,
}: Readonly<{
  query: AdminOrdersRouteQuery;
  current: AdminOrdersResourceResult | null;
  isNavigating: boolean;
  onNavigate: (path: string) => void;
  onRetry: () => void;
}>) {
  const data = current?.kind === 'success' ? current.data : null;

  const rows = useMemo(
    () => data?.items.map(toAdminOrderTableRow) ?? [],
    [data]
  );

  return (
    <section className={css.card} aria-label="Orders table">
      <div className={css.toolbar}>
        <div className={css.rowsControl}>
          <RowsPerPageSelect
            id="admin-orders-rows-per-page"
            value={query.perPage}
            options={ADMIN_ORDER_LIST_PER_PAGE_VALUES}
            disabled={isNavigating}
            onChange={(perPage) =>
              onNavigate(buildAdminOrdersPerPagePath(query, perPage))
            }
          />
        </div>

        {current?.kind !== 'error' ? (
          <CountLabel
            shown={rows.length}
            total={data?.total ?? 0}
            label="orders"
            fullWidthOnMobile
            className={css.countLabel}
          />
        ) : null}
      </div>

      {current?.kind === 'error' ? (
        <ProfileResourceState
          variant="error"
          title="Orders could not be loaded"
          description={current.description}
          retryLabel="Try again"
          sideActionOnDesktop
          onRetry={onRetry}
        />
      ) : (
        <OrderRegistryTable
          orders={rows}
          presentation={presentation}
          isLoading={!current}
          emptyMessage={
            countAdminOrderActiveFilters(query) > 0
              ? 'No orders found for the selected filters.'
              : 'No orders yet.'
          }
          showOwner={query.scope !== 'owner' && query.scope !== 'pharmacy'}
          showPharmacy={query.scope !== 'pharmacy'}
          productScoped={query.scope === 'product'}
          clientScoped={query.scope === 'client'}
          hideClient={query.scope === 'client'}
          hideClientComment
        />
      )}

      {data ? (
        <PaginationView
          currentPage={data.page}
          totalPages={Math.min(data.totalPages, ADMIN_ORDER_MAX_PAGE)}
          disabled={isNavigating}
          onPageChange={(page) =>
            onNavigate(buildAdminOrdersPagePath(query, page))
          }
        />
      ) : null}
    </section>
  );
}
