'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from 'react';

import { usePathname, useRouter } from 'next/navigation';
import { ClipboardList, ShoppingBag } from 'lucide-react';

import { useAuth } from '@e-pharmacy/auth/react';
import { ORDER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import { PageHeader } from '@e-pharmacy/ui/layout';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  OrderStatusCards,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { getAdminOrders } from '@/lib/api/browser/admin-orders.api';

import {
  buildAdminOrderStatusPath,
  resolveAdminOrdersRegistryPathname,
  type AdminOrdersRouteQuery,
} from '@/lib/orders/admin-orders-paths';

import type { AdminAccess } from '@/lib/permissions/admin-access';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import {
  loadAdminOrdersResource,
  getAdminOrdersCurrentResult,
  getAdminOrderDateScopeKey,
  getAdminOrderDatesResource,
  getAdminOrdersRedirectPath,
  type AdminOrdersSnapshot,
  type AdminOrdersResourceResult,
} from './admin-orders-resource';

import { AdminOrdersScopeFilters } from './AdminOrdersScopeFilters';
import { AdminOrdersSearchFilters } from './AdminOrdersSearchFilters';
import { AdminOrdersTableSection } from './AdminOrdersTableSection';

import css from './AdminOrdersPageContent.module.css';

//===================================================================

export function AdminOrdersPageContent({
  scopeOwnerId,
  scopePharmacyId,
  scopeProductId,
  scopeClientId,
}: Readonly<{
  scopeOwnerId?: string;
  scopePharmacyId?: string;
  scopeProductId?: string;
  scopeClientId?: string;
}> = {}) {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const { access } = useAdminAuthorization();

  const resolved = useMemo(
    () =>
      resolveAdminOrdersRegistryPathname(
        pathname,
        scopePharmacyId
          ? { scope: 'pharmacy', scopeId: scopePharmacyId }
          : scopeOwnerId
            ? { scope: 'owner', scopeId: scopeOwnerId }
            : scopeProductId
              ? { scope: 'product', scopeId: scopeProductId }
              : scopeClientId
                ? { scope: 'client', scopeId: scopeClientId }
                : undefined
      ),
    [pathname, scopeOwnerId, scopePharmacyId, scopeProductId, scopeClientId]
  );

  if (resolved.kind !== 'registry' || !user?.id || !isAuthenticated)
    return null;

  // The enclosing permission/auth gates unmount this resource on session
  // invalidation. Changing the actor or permissions discards the registry;
  // route changes invalidate its current list response independently.
  const actorKey = JSON.stringify([
    scopeOwnerId,
    scopePharmacyId,
    scopeProductId,
    scopeClientId,
    user.id,
    user.role,
    user.status,
    access.isPlatformOwner,
    [...access.permissions].sort(),
  ]);

  return (
    <AdminOrdersRegistry
      key={actorKey}
      query={resolved.query}
      pathname={resolved.canonicalPath}
      access={access}
    />
  );
}

//===================================================================

function AdminOrdersRegistry({
  query,
  pathname,
  access,
}: Readonly<{
  query: AdminOrdersRouteQuery;
  pathname: string;
  access: AdminAccess;
}>) {
  const router = useRouter();
  const [retry, setRetry] = useState(0);
  const [isNavigating, startTransition] = useTransition();
  const [snapshot, setSnapshot] = useState<AdminOrdersSnapshot | null>(null);
  const current = getAdminOrdersCurrentResult(query, retry, snapshot);
  const dateScopeKey = getAdminOrderDateScopeKey(query);
  const dateGeneration = useMemo(() => ({ key: dateScopeKey }), [dateScopeKey]);

  const datesResource = getAdminOrderDatesResource(
    query,
    retry,
    snapshot,
    dateGeneration
  );

  const reload = () => {
    if (!isNavigating) setRetry((value) => value + 1);
  };

  // One transition for every registry action, including scope, drawer,
  // status cards and server page correction. Do not navigate using an
  // older URL while a new route is being committed.
  const navigate = useCallback(
    (path: string, replace = false) => {
      if (isNavigating || path === pathname) return;

      startTransition(() => {
        if (replace) router.replace(path, { scroll: false });
        else router.push(path, { scroll: false });
      });
    },
    [isNavigating, pathname, router]
  );

  const redirectPath = getAdminOrdersRedirectPath(
    query,
    retry,
    snapshot,
    isNavigating
  );

  useEffect(() => {
    if (redirectPath) navigate(redirectPath, true);
  }, [redirectPath, navigate]);

  useEffect(() => {
    const controller = new AbortController();

    void loadAdminOrdersResource(query, controller.signal, getAdminOrders).then(
      (result) => {
        if (controller.signal.aborted || result.kind === 'aborted') return;

        setSnapshot({ query, retry, result, dateGeneration });
      }
    );

    return () => controller.abort();
  }, [query, retry, dateGeneration]);

  const Container = query.scope === 'global' ? 'main' : 'div';

  return (
    <Container className={css.page} aria-labelledby="admin-orders-page-title">
      <section className={css.card} aria-labelledby="admin-orders-page-title">
        {query.scope !== 'global' ? (
          <ProfileSectionHeader
            title={query.scope === 'product' ? 'Related orders' : 'Orders'}
            titleId="admin-orders-page-title"
            description={
              query.scope === 'product'
                ? 'Review orders containing this product.'
                : query.scope === 'pharmacy'
                  ? 'Review orders placed with this pharmacy.'
                  : query.scope === 'client'
                    ? 'Review orders placed by this client.'
                    : "Review orders across this pharmacy owner's pharmacies."
            }
            icon={
              query.scope === 'product' ? (
                <ClipboardList size={23} aria-hidden="true" />
              ) : (
                <ShoppingBag size={23} aria-hidden="true" />
              )
            }
          />
        ) : (
          <PageHeader
            title="Orders"
            titleId="admin-orders-page-title"
            icon={<ShoppingBag size={23} aria-hidden="true" />}
          />
        )}

        {query.scope !== 'pharmacy' ? (
          <AdminOrdersScopeFilters
            query={query}
            access={access}
            isNavigating={isNavigating}
            onNavigate={navigate}
          />
        ) : null}

        {query.scope !== 'client' ? (
          <AdminOrdersResource
            query={query}
            current={current}
            onRetry={reload}
            isNavigating={isNavigating}
            onNavigate={navigate}
          />
        ) : null}
      </section>

      <AdminOrdersSearchFilters
        query={query}
        access={access}
        isNavigating={isNavigating}
        onNavigate={navigate}
        datesResource={datesResource}
        onRetry={reload}
      />

      <AdminOrdersTableSection
        query={query}
        current={current}
        isNavigating={isNavigating}
        onNavigate={navigate}
        onRetry={reload}
      />
    </Container>
  );
}

//===================================================================

function AdminOrdersResource({
  query,
  current,
  onRetry,
  isNavigating,
  onNavigate,
}: Readonly<{
  query: AdminOrdersRouteQuery;
  current: AdminOrdersResourceResult | null;
  onRetry: () => void;
  isNavigating: boolean;
  onNavigate: (path: string) => void;
}>) {
  return (
    <div className={css.orderStatistics}>
      {!current ? (
        <StatsLoadingSkeleton
          count={4}
          metaCount={4}
          columns={4}
          tabletColumns={2}
          label="Loading order statistics"
        />
      ) : current.kind === 'error' ? (
        <ProfileResourceState
          variant="error"
          title="Order statistics could not be loaded"
          description={current.description}
          retryLabel="Try again"
          sideActionOnDesktop
          onRetry={onRetry}
        />
      ) : (
        <OrderStatusCards
          counts={current.data.statistics}
          statusPresentation={ORDER_STATUS_PRESENTATION}
          activeStatus={query.status}
          onStatusClick={
            isNavigating
              ? undefined
              : (status) => onNavigate(buildAdminOrderStatusPath(query, status))
          }
        />
      )}
    </div>
  );
}
