'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

import type { OrderSalesStatistics } from '@e-pharmacy/types/orders';

import {
  getSalesPeriodDateRange,
  SalesPeriodFilters,
  SalesValueChart,
  type SalesPeriodMonth,
} from '@e-pharmacy/ui/charts';

import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import { getAdminClientSalesStatistics } from '@/lib/api/browser/admin-clients.api';
import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';

import {
  buildSalesChartPath,
  getSalesChartYear,
  parseSalesChartSegments,
} from '@/lib/pharmacy-owners/owner-sales-chart-paths';

import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';
import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';

import css from './AdminClientDetailsPlaceholder.module.css';

//===================================================================

const SALES_SCOPE_OPTIONS = { allowOwner: true, allowPharmacy: true };

//===================================================================

/** Global client history, narrowed by the selected current owner/pharmacy. */
export function AdminClientSalesChart({
  clientId,
  canViewOwners,
  canViewPharmacies,
}: Readonly<{
  clientId: string;
  canViewOwners: boolean;
  canViewPharmacies: boolean;
}>) {
  const pathname = usePathname();
  const base = buildAdminClientDetailPath(clientId, 'statistics');

  const segments = pathname.startsWith(`${base}/`)
    ? pathname.slice(base.length + 1).split('/')
    : [];

  const period = parseSalesChartSegments(segments, SALES_SCOPE_OPTIONS);
  const year = getSalesChartYear(period);
  const month = period.month;

  const navigate = (path: string) => {
    if (path !== pathname) window.history.pushState(null, '', path);
  };

  const updatePeriod = (next: { year: string; month: SalesPeriodMonth }) => {
    navigate(
      buildSalesChartPath(base, { ...period, ...next }, SALES_SCOPE_OPTIONS)
    );
  };

  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] = useState<Readonly<{
    key: Readonly<{ scopeKey: string }>;
    data: OrderSalesStatistics | null;
    error: boolean;
  }> | null>(null);

  const scopeKey = `${clientId}:${period.ownerId}:${period.pharmacyId}:${year}:${month}:${retry}`;

  // A → B → A must not revive a previous result for A.
  const key = useMemo(() => ({ scopeKey }), [scopeKey]);
  const current = snapshot?.key === key ? snapshot : null;

  useEffect(() => {
    const controller = new AbortController();

    void getAdminClientSalesStatistics(
      clientId,
      {
        ...getSalesPeriodDateRange(year, month),
        ownerId: period.ownerId || undefined,
        pharmacyId: period.pharmacyId || undefined,
      },
      { signal: controller.signal }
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
  }, [clientId, key, month, period.ownerId, period.pharmacyId, retry, year]);

  const contentState = !current ? (
    <ProfileResourceState
      variant="loading"
      title="Loading client sales statistics"
      description="Sales by product category are being loaded."
    />
  ) : current.error || !current.data ? (
    <ProfileResourceState
      variant="error"
      title="Client sales statistics could not be loaded"
      description="The chart is temporarily unavailable. Please try again."
      retryLabel="Try again"
      sideActionOnDesktop
      onRetry={() => setRetry((n) => n + 1)}
    />
  ) : null;

  return (
    <>
      <div className={css.salesScopeGrid}>
        <PharmacyOwnerSearch
          requireOwnerForPharmacy
          disabled={!canViewOwners}
          value={period.ownerId ?? ''}
          onChange={(ownerId) =>
            navigate(
              buildSalesChartPath(
                base,
                {
                  ...period,
                  ownerId,
                  pharmacyId:
                    ownerId === period.ownerId ? period.pharmacyId : undefined,
                },
                SALES_SCOPE_OPTIONS
              )
            )
          }
        />

        <PharmacySearch
          key={period.ownerId || ''}
          id="admin-client-sales-pharmacy"
          label="Select pharmacy"
          ownerId={period.ownerId}
          disabled={!period.ownerId || !canViewOwners || !canViewPharmacies}
          statisticsScope
          value={period.pharmacyId ?? ''}
          onChange={(pharmacyId) =>
            navigate(
              buildSalesChartPath(
                base,
                { ...period, pharmacyId },
                SALES_SCOPE_OPTIONS
              )
            )
          }
        />
      </div>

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
          <SalesPeriodFilters
            idPrefix="admin-client-sales"
            year={year}
            month={month}
            onYearChange={(value) => updatePeriod({ year: value, month })}
            onMonthChange={(value) => updatePeriod({ year, month: value })}
            onReset={
              period.ownerId ||
              period.pharmacyId ||
              period.year ||
              period.month !== 'all'
                ? () => navigate(base)
                : undefined
            }
          />
        }
      />
    </>
  );
}
