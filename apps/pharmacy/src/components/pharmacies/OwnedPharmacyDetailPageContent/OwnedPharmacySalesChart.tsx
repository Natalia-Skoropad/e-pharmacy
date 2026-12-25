'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  normalizeOrderSalesStatistics,
  type OrderSalesStatisticsQueryParams,
  parseApiResponseData,
} from '@e-pharmacy/api-client/response';

import { appendQueryParams } from '@e-pharmacy/api-client/transport';
import { localApiRequest } from '@e-pharmacy/next-api/browser';

import type { OrderSalesStatistics } from '@e-pharmacy/types/orders';
import type { PharmacyStatus } from '@e-pharmacy/types/pharmacies';

import {
  getSalesPeriodDateRange,
  SalesPeriodFilters,
  SalesValueChart,
  type SalesPeriodMonth,
} from '@e-pharmacy/ui/charts';

import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import { pharmacyApiRoutes } from '@/lib/api/routes/pharmacy-api-routes';
import { buildOwnedPharmacyDetailUrl } from '@/lib/pharmacies/owned-pharmacy-url';

import {
  buildSalesChartPath,
  getSalesChartYear,
  parseSalesChartSegments,
} from '@/lib/statistics/sales-chart-paths';

import { SalesChartFilterToolbar } from '@/components/statistics/SalesChartFilterToolbar';

//===================================================================

async function getOwnedPharmacySales(
  pharmacyId: string,
  params: OrderSalesStatisticsQueryParams,
  signal: AbortSignal
): Promise<OrderSalesStatistics> {
  const url = appendQueryParams(
    pharmacyApiRoutes.pharmacies.ownedSalesStatistics(pharmacyId),
    params
  );

  return parseApiResponseData(
    await localApiRequest(url, { signal }),

    normalizeOrderSalesStatistics,

    { url, method: 'GET' }
  );
}

//===================================================================

/** Pharmacy-specific sales chart, mounted only on the Statistics tab. */
export function OwnedPharmacySalesChart({
  pharmacyId,
  pharmacyStatus,
}: {
  pharmacyId: string;
  pharmacyStatus?: PharmacyStatus;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const base = buildOwnedPharmacyDetailUrl(pharmacyId, 'statistics');

  const segments = pathname.startsWith(`${base}/`)
    ? pathname.slice(base.length + 1).split('/')
    : [];

  const period = parseSalesChartSegments(segments);
  const year = getSalesChartYear(period);
  const month = period.month;

  const updatePeriod = (next: { year: string; month: SalesPeriodMonth }) => {
    router.push(buildSalesChartPath(base, { ...period, ...next }), {
      scroll: false,
    });
  };

  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] = useState<Readonly<{
    key: Readonly<{ scopeKey: string }>;
    data: OrderSalesStatistics | null;
    error: boolean;
  }> | null>(null);

  const scopeKey = `${pharmacyId}:${year}:${month}:${retry}:${pharmacyStatus}`;

  // A → B → A must not revive a previous result for A.
  const key = useMemo(() => ({ scopeKey }), [scopeKey]);
  const current = snapshot?.key === key ? snapshot : null;

  const hasNeverBeenActive =
    pharmacyStatus === 'new' || pharmacyStatus === 'on_verification';

  useEffect(() => {
    // Render the chart shell immediately, but retain the existing policy of
    // skipping sales requests until status is known and for never-active pharmacies.
    if (!pharmacyStatus || hasNeverBeenActive) return;

    const controller = new AbortController();

    void getOwnedPharmacySales(
      pharmacyId,
      getSalesPeriodDateRange(year, month),
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setSnapshot({ key, data, error: false });
      })

      .catch(() => {
        if (!controller.signal.aborted)
          setSnapshot({ key, data: null, error: true });
      });

    return () => controller.abort();
  }, [pharmacyStatus, hasNeverBeenActive, key, pharmacyId, year, month, retry]);

  const contentState = hasNeverBeenActive ? null : !current ? (
    <ProfileResourceState
      variant="loading"
      title="Loading pharmacy sales statistics"
      description="The pharmacy sales chart is being loaded."
    />
  ) : current.error || !current.data ? (
    <ProfileResourceState
      variant="error"
      title="Sales statistics could not be loaded"
      description="The chart is temporarily unavailable. Please try again."
      retryLabel="Try again"
      sideActionOnDesktop
      onRetry={() => setRetry((n) => n + 1)}
    />
  ) : null;

  return (
    <SalesValueChart
      data={
        current?.data ?? {
          currency: '₴',
          groupBy: 'month',
          categories: [],
          points: [],
        }
      }
      contentState={contentState}
      headerContent={
        <SalesChartFilterToolbar
          hasFilters={Boolean(period.year || period.month !== 'all')}
          onReset={() => router.push(base, { scroll: false })}
        >
          <SalesPeriodFilters
            idPrefix="owned-pharmacy-sales"
            year={year}
            month={month}
            onYearChange={(value) => updatePeriod({ year: value, month })}
            onMonthChange={(value) => updatePeriod({ year, month: value })}
          />
        </SalesChartFilterToolbar>
      }
    />
  );
}
