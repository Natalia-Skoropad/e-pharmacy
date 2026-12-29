import { notFound, redirect } from 'next/navigation';

import {
  buildAdminScopedProductsPath,
  parseAdminScopedProductsPath,
} from '@/lib/products/admin-products-paths';

import { resolveAdminPharmacyClientsPath } from '@/lib/clients/admin-clients-paths';
import { resolveAdminOrdersPath } from '@/lib/orders/admin-orders-paths';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import {
  buildAdminActivityUrl,
  parseAdminActivityUrl,
} from '@/lib/audit/admin-activity-url';

import { buildSalesChartPath } from '@/lib/pharmacy-owners/owner-sales-chart-paths';

import {
  buildAdminPharmaciesListUrl,
  buildAdminPharmacyDetailUrl,
  parseAdminPharmaciesListSegments,
  resolveAdminPharmaciesRoute,
} from '@/lib/pharmacies/admin-pharmacy-url';

import { ADMIN_ROUTES } from '@/lib/routes';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { PharmaciesPageContent } from '@/components/pharmacies/PharmaciesPageContent/PharmaciesPageContent';
import { PharmacyDetailsPageContent } from '@/components/pharmacies/PharmacyDetailsPageContent/PharmacyDetailsPageContent';

//===================================================================

type FilteredPharmaciesPageProps = Readonly<{
  params: Promise<{ filters: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

//===================================================================

export default async function FilteredPharmaciesPage({
  params,
  searchParams,
}: FilteredPharmaciesPageProps) {
  const [{ filters }, query] = await Promise.all([params, searchParams]);
  const route = resolveAdminPharmaciesRoute(filters);

  if (route.kind === 'invalid') return notFound();

  if (route.kind === 'detail') {
    // The pharmacy scope is enforced by the backend, independently of actor
    // filters. Preserve an explicitly selected pharmacy-owner actor in the URL.
    const initialActivityState = parseAdminActivityUrl(
      route.activitySegments,
      false,
      true
    );

    const detailUrl = buildAdminPharmacyDetailUrl(route.pharmacyId, route.tab);

    const scoped =
      route.tab === 'products'
        ? parseAdminScopedProductsPath(
            { pharmacyId: route.pharmacyId },
            route.productSegments ?? [],
            query
          )
        : null;

    const clients =
      route.tab === 'clients'
        ? resolveAdminPharmacyClientsPath(
            route.pharmacyId,
            route.clientSegments
          )
        : null;

    const orders =
      route.tab === 'orders'
        ? resolveAdminOrdersPath(route.orderSegments ?? [], {
            scope: 'pharmacy',
            scopeId: route.pharmacyId,
          })
        : null;

    if (clients?.kind === 'invalid' || orders?.kind === 'invalid')
      return notFound();

    const canonicalUrl =
      orders?.kind === 'registry'
        ? orders.canonicalPath
        : clients?.kind === 'registry'
          ? clients.canonicalPath
          : scoped
            ? buildAdminScopedProductsPath(
                { pharmacyId: route.pharmacyId },
                scoped.filters,
                scoped.pagination
              )
            : route.salesPeriod
              ? buildSalesChartPath(detailUrl, route.salesPeriod)
              : detailUrl +
                (route.tab === 'activity'
                  ? buildAdminActivityUrl(
                      initialActivityState,
                      true,
                      false,
                      true
                    ).slice(ADMIN_ROUTES.SETTINGS_ACTIVITY.length)
                  : '');

    const requestedPath = `/admin/pharmacies/${filters.join('/')}`;

    if (
      canonicalUrl !== requestedPath ||
      ((scoped || clients || orders) && Object.keys(query).length)
    )
      redirect(canonicalUrl);

    const content = (
      <PharmacyDetailsPageContent
        pharmacyId={route.pharmacyId}
        activeTab={route.tab}
        initialActivityState={initialActivityState}
      />
    );

    return (
      <AdminPermissionGate permission={ADMIN_PERMISSIONS.pharmacies.view}>
        {route.tab === 'clients' ? (
          <AdminPermissionGate permission={ADMIN_PERMISSIONS.clients.view}>
            {content}
          </AdminPermissionGate>
        ) : route.tab === 'orders' ? (
          <AdminPermissionGate permission={ADMIN_PERMISSIONS.orders.view}>
            {content}
          </AdminPermissionGate>
        ) : (
          content
        )}
      </AdminPermissionGate>
    );
  }

  const initialState = parseAdminPharmaciesListSegments(route.filters);
  const canonicalUrl = buildAdminPharmaciesListUrl(initialState);
  const requestedPath = `/admin/pharmacies/${filters.map(encodeURIComponent).join('/')}`;

  if (requestedPath !== canonicalUrl) redirect(canonicalUrl);

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.pharmacies.view}>
      <PharmaciesPageContent initialState={initialState} />
    </AdminPermissionGate>
  );
}
