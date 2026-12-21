'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from 'react';

import { usePathname, useRouter } from 'next/navigation';
import { ShoppingBag } from 'lucide-react';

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
}: Readonly<{ scopeOwnerId?: string }> = {}) {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const { access } = useAdminAuthorization();

  const resolved = useMemo(
    () =>
      resolveAdminOrdersRegistryPathname(
        pathname,
        scopeOwnerId ? { scope: 'owner', scopeId: scopeOwnerId } : undefined
      ),
    [pathname, scopeOwnerId]
  );

  if (resolved.kind !== 'registry' || !user?.id || !isAuthenticated)
    return null;

  // The enclosing permission/auth gates unmount this resource on session
  // invalidation. Changing the actor or permissions discards the registry;
  // route changes invalidate its current list response independently.
  const actorKey = JSON.stringify([
    scopeOwnerId,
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
  const datesResource = getAdminOrderDatesResource(query, retry, snapshot);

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

        setSnapshot({ query, retry, result });
      }
    );

    return () => controller.abort();
  }, [query, retry]);

  const Container = query.scope === 'owner' ? 'div' : 'main';

  return (
    <Container className={css.page} aria-labelledby="admin-orders-page-title">
      <section className={css.card} aria-labelledby="admin-orders-page-title">
        {query.scope === 'owner' ? (
          <ProfileSectionHeader
            title="Orders"
            titleId="admin-orders-page-title"
            description="Review orders across this pharmacy owner's pharmacies."
            icon={<ShoppingBag size={23} aria-hidden="true" />}
          />
        ) : (
          <PageHeader
            title="Orders"
            titleId="admin-orders-page-title"
            icon={<ShoppingBag size={23} aria-hidden="true" />}
          />
        )}

        <AdminOrdersScopeFilters
          query={query}
          access={access}
          isNavigating={isNavigating}
          onNavigate={navigate}
        />

        <AdminOrdersResource
          query={query}
          current={current}
          onRetry={reload}
          isNavigating={isNavigating}
          onNavigate={navigate}
        />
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
