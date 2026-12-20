'use client';

import { useMemo, useState } from 'react';

import { FiltersButton } from '@e-pharmacy/ui/primitives';

import {
  buildAdminOrderDrawerPath,
  buildAdminOrdersResetPath,
  countAdminOrderActiveFilters,
} from '@/lib/orders/admin-orders-drawer-filters';

import type { AdminOrdersRouteQuery } from '@/lib/orders/admin-orders-paths';

import {
  buildAdminOrderScopeChangePath,
  getAdminOrderScopeOptionContext,
} from '@/lib/orders/admin-order-scope-options';

import type { AdminAccess } from '@/lib/permissions/admin-access';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import { AdminOrderScopeSelect } from '../AdminOrderScopeSelect/AdminOrderScopeSelect';

import { AdminOrdersFiltersDrawer } from './AdminOrdersFiltersDrawer';
import type { AdminOrderDatesResource } from './admin-orders-resource';

import css from './AdminOrdersPageContent.module.css';

//===================================================================

export function AdminOrdersSearchFilters({
  query,
  access,
  isNavigating,
  onNavigate,
  datesResource,
  onRetry,
}: Readonly<{
  query: AdminOrdersRouteQuery;
  access: AdminAccess;
  isNavigating: boolean;
  onNavigate: (path: string) => void;
  datesResource: AdminOrderDatesResource;
  onRetry: () => void;
}>) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeCount = countAdminOrderActiveFilters(query);

  const {
    scope,
    scopeId,
    ownerId,
    pharmacyId,
    clientId,
    orderId,
    orderNumber,
  } = query;

  // Client options depend on the owner/pharmacy, never the order.
  const clientContext = useMemo(
    () =>
      getAdminOrderScopeOptionContext(
        { scope, scopeId, ownerId, pharmacyId },
        'client'
      ),
    [scope, scopeId, ownerId, pharmacyId]
  );

  const orderContext = useMemo(
    () =>
      getAdminOrderScopeOptionContext(
        { scope, scopeId, ownerId, pharmacyId, clientId },
        'order'
      ),
    [scope, scopeId, ownerId, pharmacyId, clientId]
  );

  const navigate = (kind: 'client' | 'order', value: string) => {
    const path = buildAdminOrderScopeChangePath(query, kind, value);

    onNavigate(path);
  };

  return (
    <section className={css.card} aria-label="Orders search">
      <div className={clientContext ? css.searchGrid : css.searchGridClient}>
        {clientContext ? (
          <AdminOrderScopeSelect
            key={JSON.stringify([clientContext, clientId])}
            kind="client"
            context={clientContext}
            value={clientId ?? ''}
            maySearchProfile={canAdmin(access, ADMIN_PERMISSIONS.clients.view)}
            isNavigating={isNavigating}
            onChange={(value) => navigate('client', value)}
          />
        ) : null}

        <AdminOrderScopeSelect
          key={JSON.stringify([orderContext, orderId, orderNumber])}
          kind="order"
          context={orderContext}
          value={orderId ?? ''}
          legacyOrderNumber={orderNumber}
          maySearchProfile={false}
          isNavigating={isNavigating}
          onChange={(value) => navigate('order', value)}
        />

        <div className={css.searchAction}>
          <FiltersButton
            activeCount={activeCount}
            controlsId={filtersOpen ? 'admin-orders-filters-panel' : undefined}
            isExpanded={filtersOpen}
            disabled={isNavigating}
            onClick={() => setFiltersOpen(true)}
            className={css.filterButton}
          />
        </div>
      </div>

      {filtersOpen ? (
        <AdminOrdersFiltersDrawer
          query={query}
          datesResource={datesResource}
          hasActiveFilters={activeCount > 0}
          isNavigating={isNavigating}
          onChange={(filters) =>
            onNavigate(buildAdminOrderDrawerPath(query, filters))
          }
          onClose={() => setFiltersOpen(false)}
          onReset={() => onNavigate(buildAdminOrdersResetPath(query))}
          onRetry={onRetry}
        />
      ) : null}
    </section>
  );
}
