'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@e-pharmacy/auth/react';

import { getPharmacyOrders } from '@/lib/api/browser/orders.api';
import { usePharmacyProductRequestStatistics } from '@/providers/PharmacyProductRequestStatisticsProvider';

import { subscribeToOrderCounterRefresh } from '@/lib/orders/order-counter-refresh';
import { parseOrdersSegments } from '@/lib/orders/order-paths';

import {
  INITIAL_ORDER_COUNTER_STATE,
  createReadyOrderCounterState,
  createUnavailableOrderCounterState,
  getVisibleOrderCounts,
  type OrderCounterState,
} from '@/lib/orders/order-counter-state';

import { isOwnerOrdersListPath } from '@/lib/pharmacies/selected-pharmacy-scope';

//===================================================================

export function useOrderNavigationCounts(enabled = true) {
  const pathname = usePathname();
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;

  // The Orders registry may explicitly narrow its counts to one pharmacy.
  // Outside that registry, navigation shows totals for the entire owner.
  const orderScopePharmacyId = isOwnerOrdersListPath(pathname)
    ? parseOrdersSegments({ filters: pathname.split('/').slice(3) }).pharmacyId
    : '';

  const orderCounterScopeKey = `${currentUserId ?? ''}:${orderScopePharmacyId}`;

  const [orderCounterState, setOrderCounterState] = useState<{
    scopeKey: string;
    value: OrderCounterState;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !currentUserId) return;

    let requestVersion = 0;
    let activeController: AbortController | null = null;

    const loadOrderCounts = async () => {
      const currentVersion = ++requestVersion;

      activeController?.abort();

      const controller = new AbortController();

      activeController = controller;

      try {
        const response = await getPharmacyOrders(
          {
            scope: 'owner' as const,

            ...(orderScopePharmacyId
              ? { pharmacyId: orderScopePharmacyId }
              : {}),

            page: 1,
            perPage: 1,
          },
          { signal: controller.signal }
        );

        if (controller.signal.aborted || currentVersion !== requestVersion) {
          return;
        }

        setOrderCounterState({
          scopeKey: orderCounterScopeKey,

          value: createReadyOrderCounterState({
            new: response.statistics.new.count,
            inProgress: response.statistics.in_progress.count,
          }),
        });
      } catch {
        if (controller.signal.aborted || currentVersion !== requestVersion) {
          return;
        }

        setOrderCounterState({
          scopeKey: orderCounterScopeKey,
          value: createUnavailableOrderCounterState(),
        });
      } finally {
        if (activeController === controller) activeController = null;
      }
    };

    const onFocus = () => {
      if (!activeController) void loadOrderCounts();
    };

    void loadOrderCounts();

    const unsubscribe = subscribeToOrderCounterRefresh(() => {
      void loadOrderCounts();
    });

    window.addEventListener('focus', onFocus);

    return () => {
      requestVersion += 1;
      activeController?.abort();
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, currentUserId, orderCounterScopeKey, orderScopePharmacyId]);

  return getVisibleOrderCounts(
    enabled && orderCounterState?.scopeKey === orderCounterScopeKey
      ? orderCounterState.value
      : INITIAL_ORDER_COUNTER_STATE
  );
}

//===================================================================

export type ProductRequestNavigationCounts = Readonly<{
  new: number;
  onModeration: number;
}>;

//===================================================================

export function useProductRequestNavigationCounts(
  enabled = true
): ProductRequestNavigationCounts | null {
  const { data: stats } = usePharmacyProductRequestStatistics(enabled);

  return stats ? { new: stats.new, onModeration: stats.on_moderation } : null;
}
