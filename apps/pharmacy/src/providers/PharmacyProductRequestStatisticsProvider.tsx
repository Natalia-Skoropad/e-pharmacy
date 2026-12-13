'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@e-pharmacy/auth/react';

import { getPharmacyProductRequestStatistics } from '@/lib/product-requests/product-request-statistics';
import type { ProductRequestStatisticsCounts } from '@/lib/product-requests/product-requests';

import {
  dispatchProductRequestCounterRefresh,
  subscribeToProductRequestCounterRefresh,
} from '@/lib/product-requests/product-request-counter-refresh';

//===================================================================

type Resource = Readonly<{
  data: ProductRequestStatisticsCounts | null;
  isLoading: boolean;
  error: boolean;
  retry: () => void;
}>;

//===================================================================

type Demand = { count: number; epoch: number };

//===================================================================

const Context = createContext<
  (Resource & { register: () => () => void }) | null
>(null);

//===================================================================

// Demand is shared, but data belongs only to this keyed owner scope.
function StatisticsScope({
  children,
  ownerId,
}: Readonly<{
  children: ReactNode;
  ownerId: string | null;
}>) {
  const [demand, setDemand] = useState<Demand>({ count: 0, epoch: 0 });

  const [snapshot, setSnapshot] = useState<{
    epoch: number;
    data: ProductRequestStatisticsCounts | null;
  } | null>(null);

  const register = useCallback(() => {
    setDemand((previous) => ({
      count: previous.count + 1,
      epoch: previous.epoch + (previous.count === 0 ? 1 : 0),
    }));

    return () =>
      setDemand((previous) => ({ ...previous, count: previous.count - 1 }));
  }, []);

  const enabled = Boolean(ownerId && demand.count > 0);
  const epoch = demand.epoch;

  useEffect(() => {
    if (!enabled) return;

    let active: AbortController | null = null;

    const refresh = async () => {
      active?.abort();

      const controller = new AbortController();

      active = controller;

      try {
        const data = await getPharmacyProductRequestStatistics({
          signal: controller.signal,
        });

        if (!controller.signal.aborted) setSnapshot({ epoch, data });
      } catch {
        if (!controller.signal.aborted) setSnapshot({ epoch, data: null });
      } finally {
        if (active === controller) active = null;
      }
    };

    const onFocus = () => {
      if (!active) void refresh();
    };

    const unsubscribe = subscribeToProductRequestCounterRefresh(() => {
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
  }, [enabled, epoch]);

  const current = enabled && snapshot?.epoch === epoch ? snapshot : null;

  return (
    <Context.Provider
      value={{
        register,
        data: current?.data ?? null,
        isLoading: !current,
        error: current !== null && current.data === null,
        retry: dispatchProductRequestCounterRefresh,
      }}
    >
      {children}
    </Context.Provider>
  );
}

//===================================================================

export function PharmacyProductRequestStatisticsProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { user } = useAuth();
  const ownerId = user?.id ?? null;

  return (
    <StatisticsScope key={ownerId ?? 'unavailable'} ownerId={ownerId}>
      {children}
    </StatisticsScope>
  );
}

//===================================================================

export function usePharmacyProductRequestStatistics(enabled = true): Resource {
  const value = useContext(Context);

  if (!value)
    throw new Error('Product request statistics provider is required.');

  const { register, data, isLoading, error, retry } = value;

  useEffect(() => {
    if (enabled) return register();
  }, [enabled, register]);

  return enabled
    ? { data, isLoading, error, retry }
    : { data: null, isLoading: false, error: false, retry };
}
