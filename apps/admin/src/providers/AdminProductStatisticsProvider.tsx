'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@e-pharmacy/auth/react';
import type { AdminProductStatistics } from '@e-pharmacy/types/products';

import { getAdminProductStatistics } from '@/lib/api/browser/admin-products.api';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import {
  requestProductNavigationRefresh,
  subscribeToProductNavigationRefresh,
} from '@/lib/products/product-navigation-refresh';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

//===============================================================

type Snapshot = Readonly<{ statistics: AdminProductStatistics | null }>;

type ProductStatisticsState = Readonly<{
  statistics: AdminProductStatistics | null;
  loading: boolean;
  retry: () => void;
}>;

const ProductStatisticsContext = createContext<ProductStatisticsState | null>(
  null
);

//===============================================================

// The keyed scope below discards even same-account snapshots after access loss.
function ProductStatisticsScope({
  userId,
  children,
}: Readonly<{ userId: string | null; children: ReactNode }>) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!userId) return;

    let version = 0;
    let active: AbortController | null = null;

    const refresh = async () => {
      const currentVersion = ++version;

      active?.abort();

      const controller = new AbortController();

      active = controller;

      try {
        const statistics = await getAdminProductStatistics({
          signal: controller.signal,
        });

        if (controller.signal.aborted || currentVersion !== version) return;

        setSnapshot({ statistics });
      } catch {
        if (controller.signal.aborted || currentVersion !== version) return;

        // Unavailable or forbidden statistics are not a count of zero.
        setSnapshot({ statistics: null });
      } finally {
        if (active === controller) active = null;
      }
    };

    const onFocus = () => {
      if (!active) void refresh();
    };

    const unsubscribe = subscribeToProductNavigationRefresh(() => {
      setSnapshot(null);
      void refresh();
    });

    window.addEventListener('focus', onFocus);

    void refresh();

    return () => {
      version += 1;
      active?.abort();
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, [userId]);

  return (
    <ProductStatisticsContext.Provider
      value={{
        statistics: userId ? (snapshot?.statistics ?? null) : null,
        loading: Boolean(userId && snapshot === null),
        retry: requestProductNavigationRefresh,
      }}
    >
      {children}
    </ProductStatisticsContext.Provider>
  );
}

//===============================================================

export function AdminProductStatisticsProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { access } = useAdminAuthorization();
  const { user } = useAuth();
  const canView = canAdmin(access, ADMIN_PERMISSIONS.products.view);
  const userId = canView ? (user?.id ?? null) : null;

  return (
    <ProductStatisticsScope key={userId ?? 'unavailable'} userId={userId}>
      {children}
    </ProductStatisticsScope>
  );
}

//===============================================================

export function useAdminProductStatistics(): ProductStatisticsState {
  const value = useContext(ProductStatisticsContext);

  if (!value) {
    throw new Error(
      'useAdminProductStatistics requires AdminProductStatisticsProvider.'
    );
  }

  return value;
}

//===============================================================

// Global menu statistics stay independent of the optional list scope.
export function useScopedAdminProductStatistics(
  ownerId: string,
  pharmacyId: string,
  enabled: boolean
): ProductStatisticsState {
  const global = useAdminProductStatistics();
  const { user } = useAuth();

  const scopeKey =
    enabled && user?.id && (ownerId || pharmacyId)
      ? `${user.id}:${ownerId}:${pharmacyId}`
      : '';

  const [snapshot, setSnapshot] = useState<Readonly<{
    key: string;
    statistics: AdminProductStatistics | null;
  }> | null>(null);

  useEffect(() => {
    if (!scopeKey) return;

    let active: AbortController | null = null;

    const refresh = async () => {
      active?.abort();

      const controller = new AbortController();

      active = controller;

      try {
        const statistics = await getAdminProductStatistics(
          { signal: controller.signal },
          { ownerId: ownerId || undefined, pharmacyId: pharmacyId || undefined }
        );

        if (!controller.signal.aborted)
          setSnapshot({ key: scopeKey, statistics });
      } catch {
        if (!controller.signal.aborted)
          setSnapshot({ key: scopeKey, statistics: null });
      } finally {
        if (active === controller) active = null;
      }
    };

    const onFocus = () => {
      if (!active) void refresh();
    };

    const unsubscribe = subscribeToProductNavigationRefresh(() => {
      setSnapshot(null);
      void refresh();
    });

    window.addEventListener('focus', onFocus);

    void refresh();

    return () => {
      active?.abort();
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, [scopeKey, ownerId, pharmacyId]);

  if (!enabled)
    return { statistics: null, loading: false, retry: global.retry };

  if (!scopeKey) return global;

  return {
    statistics: snapshot?.key === scopeKey ? snapshot.statistics : null,
    loading: snapshot?.key !== scopeKey,
    retry: global.retry,
  };
}
