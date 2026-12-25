'use client';

import { useMemo } from 'react';

import {
  buildAdminOrderScopeChangePath,
  getAdminOrderScopeOptionContext,
  type AdminOrderScopeSelectorKind,
} from '@/lib/orders/admin-order-scope-options';

import type { AdminOrdersRouteQuery } from '@/lib/orders/admin-orders-paths';

import type { AdminAccess } from '@/lib/permissions/admin-access';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import { AdminOrderScopeSelect } from '../AdminOrderScopeSelect/AdminOrderScopeSelect';

import css from './AdminOrdersPageContent.module.css';

//===================================================================

export function AdminOrdersScopeFilters({
  query,
  access,
  isNavigating,
  onNavigate,
}: Readonly<{
  query: AdminOrdersRouteQuery;
  access: AdminAccess;
  isNavigating: boolean;
  onNavigate: (path: string) => void;
}>) {
  const { scope, scopeId, ownerId, pharmacyId } = query;

  const ownerContext = useMemo(
    () => getAdminOrderScopeOptionContext({ scope, scopeId }, 'owner'),
    [scope, scopeId]
  );

  const pharmacyContext = useMemo(
    () =>
      getAdminOrderScopeOptionContext({ scope, scopeId, ownerId }, 'pharmacy'),
    [scope, scopeId, ownerId]
  );

  const navigate = (kind: AdminOrderScopeSelectorKind, value: string) => {
    const path = buildAdminOrderScopeChangePath(query, kind, value);

    onNavigate(path);
  };

  return (
    <div className={scope === 'owner' ? css.scopeGridOwner : css.scopeGrid}>
      {ownerContext ? (
        <AdminOrderScopeSelect
          key={JSON.stringify([ownerContext, ownerId])}
          kind="owner"
          clientScoped={scope === 'client'}
          context={ownerContext}
          value={ownerId ?? ''}
          maySearchProfile={canAdmin(
            access,
            ADMIN_PERMISSIONS.pharmacyOwners.view
          )}
          isNavigating={isNavigating}
          onChange={(value) => navigate('owner', value)}
        />
      ) : null}

      {scope !== 'pharmacy' ? (
        <AdminOrderScopeSelect
          key={JSON.stringify([
            'pharmacy',
            scope,
            scopeId,
            ownerId,
            pharmacyId,
          ])}
          kind="pharmacy"
          productScoped={scope === 'product'}
          clientScoped={scope === 'client'}
          context={pharmacyContext}
          value={pharmacyId ?? ''}
          maySearchProfile={canAdmin(access, ADMIN_PERMISSIONS.pharmacies.view)}
          isNavigating={isNavigating}
          onChange={(value) => navigate('pharmacy', value)}
        />
      ) : null}
    </div>
  );
}
