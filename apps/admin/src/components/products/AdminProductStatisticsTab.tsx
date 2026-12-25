'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ChartNoAxesCombined } from 'lucide-react';

import type { AdminProductSales } from '@e-pharmacy/types/products';
import type { OrderSalesStatistics } from '@e-pharmacy/types/orders';

import {
  SalesPeriodFilters,
  SalesValueChart,
  getSalesPeriodDateRange,
} from '@e-pharmacy/ui/charts';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { ProductEditorSection } from '@e-pharmacy/ui/product-editor';

import { getAdminProductSales } from '@/lib/api/browser/admin-products.api';

import {
  buildAdminProductDetailPath,
  buildAdminProductSalesPath,
  parseAdminProductSalesPath,
} from '@/lib/products/admin-products-paths';

import { getSalesChartYear } from '@/lib/pharmacy-owners/owner-sales-chart-paths';
import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import css from './AdminProductsList.module.css';

//===================================================================

// Adapt the generic chart's series structure locally. This is a display-only
// series, not a product category; historical sales never depend on category.
function chartData(
  productId: string,
  data: AdminProductSales | null
): OrderSalesStatistics {
  const hasSales = data?.points.some(
    ({ quantity, amount }) => quantity > 0 || amount > 0
  );

  return {
    currency: '₴',
    groupBy: data?.groupBy ?? 'month',

    categories: hasSales
      ? [{ id: productId, slug: 'product_sales', name: 'Product sales' }]
      : [],

    points:
      data?.points.map(({ key, label, quantity, amount }) => ({
        key,
        label,
        values: { product_sales: { quantity, amount } },
      })) ?? [],
  };
}

//===================================================================

// Keep the existing statistics access policy; a presentation change must not
// silently grant new access to sales information.
export function canViewAdminProductStatistics(
  access: Parameters<typeof canAdmin>[0]
) {
  return [
    ADMIN_PERMISSIONS.products.view,
    ADMIN_PERMISSIONS.orders.view,
    ADMIN_PERMISSIONS.clients.view,
    ADMIN_PERMISSIONS.pharmacyOwners.view,
    ADMIN_PERMISSIONS.pharmacies.view,
  ].every((permission) => canAdmin(access, permission));
}

//===================================================================

export function AdminProductStatisticsTab({
  productId,
}: Readonly<{ productId: string }>) {
  const pathname = usePathname();
  const router = useRouter();
  const { access } = useAdminAuthorization();
  const mayViewStatistics = canViewAdminProductStatistics(access);
  const base = buildAdminProductDetailPath(productId, 'statistics');

  const period = parseAdminProductSalesPath(
    pathname.startsWith(`${base}/`)
      ? pathname.slice(base.length + 1).split('/')
      : []
  );

  const year = getSalesChartYear(period);
  const { ownerId, pharmacyId, month } = period;
  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] = useState<{
    key: Readonly<{ scopeKey: string }>;
    data: AdminProductSales | null;
  } | null>(null);

  const scopeKey = `${productId}:${ownerId}:${pharmacyId ?? ''}:${year}:${month}:${retry}:${mayViewStatistics}`;

  // A → B → A must not revive a previous result for A.
  const key = useMemo(() => ({ scopeKey }), [scopeKey]);
  const current = mayViewStatistics && snapshot?.key === key ? snapshot : null;
  const data = current?.data ?? null;

  const update = (next: Partial<typeof period>) =>
    router.push(buildAdminProductSalesPath(productId, { ...period, ...next }), {
      scroll: false,
    });

  useEffect(() => {
    if (!mayViewStatistics) return;

    const controller = new AbortController();

    void getAdminProductSales(
      productId,
      {
        ...getSalesPeriodDateRange(year, month),
        ownerId: ownerId || undefined,
        pharmacyId: pharmacyId || undefined,
      },
      { signal: controller.signal }
    )
      .then((data) => {
        if (!controller.signal.aborted) setSnapshot({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot({ key, data: null });
      });
    return () => controller.abort();
  }, [mayViewStatistics, productId, ownerId, pharmacyId, year, month, key]);

  const filters = (
    <SalesPeriodFilters
      idPrefix="admin-product-sales"
      year={year}
      month={month}
      onYearChange={(value) => update({ year: value })}
      onMonthChange={(value) => update({ year, month: value })}
      yearsBack={Math.max(2, new Date().getFullYear() - Number(year))}
      onReset={
        period.year || month !== 'all' || ownerId
          ? () => router.push(base, { scroll: false })
          : undefined
      }
    />
  );

  return (
    <ProductEditorSection titleId="product-statistics-title">
      <ProfileSectionHeader
        title="Product statistics"
        titleId="product-statistics-title"
        description="Review successful sales of this product for the selected period and pharmacies. Historical order prices are preserved."
        icon={<ChartNoAxesCombined size={23} aria-hidden="true" />}
      />
      {!mayViewStatistics ? (
        <ProfileResourceState
          variant="error"
          title="Permission required"
          description="You need access to products, orders, clients, pharmacy owners and pharmacies to view these statistics."
        />
      ) : (
        <div className={css.scopedProducts}>
          <div className={css.scopeGrid}>
            <PharmacyOwnerSearch
              requireOwnerForPharmacy
              value={ownerId}
              onChange={(value) =>
                update({ ownerId: value, pharmacyId: undefined })
              }
            />

            <PharmacySearch
              key={ownerId}
              id="admin-product-sales-pharmacy"
              disabled={!ownerId}
              ownerId={ownerId || undefined}
              value={pharmacyId ?? ''}
              onChange={(value) => {
                if (ownerId) update({ pharmacyId: value || undefined });
              }}
            />
          </div>

          <SalesValueChart
            data={chartData(productId, data)}
            title="Product sales statistics"
            description="Successful sales value for this product in the selected period (Kyiv time)."
            categoryControlsLabel="Product sales shown on the chart"
            headerContent={filters}
            contentState={
              !current ? (
                <ProfileResourceState
                  variant="loading"
                  title="Loading product sales"
                  description="Sales statistics are being loaded."
                />
              ) : !data ? (
                <ProfileResourceState
                  variant="error"
                  title="Product sales could not be loaded"
                  description="The statistics are temporarily unavailable."
                  retryLabel="Try again"
                  onRetry={() => setRetry((value) => value + 1)}
                />
              ) : null
            }
          />
        </div>
      )}
    </ProductEditorSection>
  );
}
