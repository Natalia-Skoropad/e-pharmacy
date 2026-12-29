import { notFound, redirect } from 'next/navigation';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import {
  buildAdminScopedProductsPath,
  isAdminProductsFilterRoute,
  parseAdminScopedProductsPath,
} from '@/lib/products/admin-products-paths';

import {
  buildAdminActivityUrl,
  parseAdminActivityUrl,
  type ActivityUrlState,
} from '@/lib/audit/admin-activity-url';

import { ADMIN_ROUTES } from '@/lib/routes';

import { resolveAdminOrdersPath } from '@/lib/orders/admin-orders-paths';
import { resolveAdminOwnerClientsPath } from '@/lib/clients/admin-clients-paths';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import {
  parseAdminPharmacyOwnersListSegments,
  parseAdminPharmacyOwnerPharmaciesSearchParams,
  parseAdminPharmacyOwnerPharmaciesSegments,
  isAdminOwnerPharmaciesFilterSegment,
  buildAdminPharmacyOwnerPharmaciesUrl,
  ADMIN_PHARMACY_OWNER_DETAIL_TABS,
  resolveAdminPharmacyOwnersRoute,
  type AdminPharmacyOwnerDetailTab,
  type AdminPharmacyOwnerPharmaciesUrlState,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { getPharmacyOwnerTabPermission } from '@/lib/pharmacy-owners/admin-pharmacy-owner-permissions';

import {
  buildSalesChartPath,
  parseSalesChartSegments,
} from '@/lib/pharmacy-owners/owner-sales-chart-paths';

import {
  buildProductRequestsPath,
  isProductRequestsFilterRoute,
  parseProductRequestsSegments,
  parseProductRequestsPaginationSegments,
} from '@/lib/product-requests/admin-product-request-paths';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { PharmacyOwnerDetailsPageContent } from '@/components/pharmacy-owners/PharmacyOwnerDetailsPageContent';
import { PharmacyOwnersPageContent } from '@/components/pharmacy-owners/PharmacyOwnersPageContent/PharmacyOwnersPageContent';

//===================================================================

type AdminPharmacyOwnersFilteredPageProps = Readonly<{
  params: Promise<{ ownerId: string; filters: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

//===================================================================

function renderOwnerDetail(
  ownerId: string,
  tab: AdminPharmacyOwnerDetailTab,

  initialPharmaciesState: AdminPharmacyOwnerPharmaciesUrlState = parseAdminPharmacyOwnerPharmaciesSearchParams(
    {}
  ),

  initialActivityState?: ActivityUrlState
) {
  const permission = getPharmacyOwnerTabPermission(tab);

  const content = (
    <PharmacyOwnerDetailsPageContent
      key={ownerId}
      ownerId={ownerId}
      initialState={{ tab }}
      initialPharmaciesState={initialPharmaciesState}
      initialActivityState={initialActivityState}
    />
  );

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.pharmacyOwners.view}>
      {permission ? (
        <AdminPermissionGate permission={permission}>
          {content}
        </AdminPermissionGate>
      ) : (
        content
      )}
    </AdminPermissionGate>
  );
}

//===================================================================

export default async function AdminPharmacyOwnersFilteredPage({
  params,
  searchParams,
}: AdminPharmacyOwnersFilteredPageProps) {
  const [{ ownerId, filters }, query] = await Promise.all([
    params,
    searchParams,
  ]);

  const validOwnerId = isValidObjectId(ownerId);
  const base = `${ADMIN_ROUTES.PHARMACY_OWNERS}/${ownerId}`;
  const incoming = `${base}/${filters.join('/')}`;

  if (validOwnerId && filters[0] === 'clients') {
    const resolved = resolveAdminOwnerClientsPath(ownerId, filters.slice(1));

    if (resolved.kind !== 'registry') notFound();

    if (incoming !== resolved.canonicalPath || Object.keys(query).length)
      redirect(resolved.canonicalPath);

    return renderOwnerDetail(ownerId, 'clients');
  }

  if (validOwnerId && filters[0] === 'orders') {
    const resolved = resolveAdminOrdersPath(filters.slice(1), {
      scope: 'owner',
      scopeId: ownerId,
    });

    if (resolved.kind !== 'registry') notFound();

    if (incoming !== resolved.canonicalPath || Object.keys(query).length)
      redirect(resolved.canonicalPath);

    return renderOwnerDetail(ownerId, 'orders');
  }

  if (validOwnerId && filters[0] === 'products') {
    const segments = filters.slice(1);

    if (!isAdminProductsFilterRoute(segments)) notFound();

    const scope = { ownerId: ownerId.toLowerCase() };
    const parsed = parseAdminScopedProductsPath(scope, segments, query);

    const canonical = buildAdminScopedProductsPath(
      scope,
      parsed.filters,
      parsed.pagination
    );

    if (canonical !== incoming || Object.keys(query).length)
      redirect(canonical);

    return renderOwnerDetail(ownerId, 'products');
  }

  if (validOwnerId && filters[0] === 'product-requests') {
    const segments = filters.slice(1);

    if (!isProductRequestsFilterRoute(segments)) notFound();

    const canonical = buildProductRequestsPath(
      parseProductRequestsSegments({ filters: segments }, ownerId),
      parseProductRequestsPaginationSegments({ filters: segments }),
      ownerId
    );

    if (incoming !== canonical) redirect(canonical);

    return renderOwnerDetail(
      ownerId,
      'product-requests',
      parseAdminPharmacyOwnerPharmaciesSearchParams(query)
    );
  }

  if (
    validOwnerId &&
    (filters[0] === 'statistics' || /^(year|month)-/.test(filters[0] ?? ''))
  ) {
    let canonical: string;

    try {
      canonical = buildSalesChartPath(
        `${base}/statistics`,

        parseSalesChartSegments(
          filters[0] === 'statistics' ? filters.slice(1) : filters,
          { allowPharmacy: true }
        ),

        { allowPharmacy: true }
      );
    } catch {
      notFound();
    }

    if (incoming !== canonical) redirect(canonical);

    return renderOwnerDetail(
      ownerId,
      'statistics',
      parseAdminPharmacyOwnerPharmaciesSearchParams(query)
    );
  }

  if (validOwnerId && filters[0] === 'pharmacies') {
    const segments = filters.slice(1);

    if (
      segments.some((segment) => !isAdminOwnerPharmaciesFilterSegment(segment))
    )
      notFound();

    const parsed = parseAdminPharmacyOwnerPharmaciesSegments(segments, query);
    const canonical = buildAdminPharmacyOwnerPharmaciesUrl(ownerId, parsed);
    const encodedIncoming = `${base}/${filters.map(encodeURIComponent).join('/')}`;

    if (canonical !== encodedIncoming || Object.keys(query).length)
      redirect(canonical);

    return renderOwnerDetail(ownerId, 'pharmacies', parsed);
  }

  if (validOwnerId && filters[0] === 'activity') {
    const parsed = parseAdminActivityUrl(
      filters.slice(1),
      false,
      false,
      false,
      true
    );

    const activityState = {
      ...parsed,

      actorType:
        parsed.actorType === 'client' ? ('' as const) : parsed.actorType,
    };

    const suffix = buildAdminActivityUrl(
      activityState,
      true,
      false,
      false,
      false,
      true
    ).slice(ADMIN_ROUTES.SETTINGS_ACTIVITY.length);

    const canonical = `${base}/activity${suffix}`;

    if (canonical !== incoming) redirect(canonical);

    return renderOwnerDetail(
      ownerId,
      'activity',
      parseAdminPharmacyOwnerPharmaciesSearchParams(query),
      activityState
    );
  }

  if (
    validOwnerId &&
    filters.length === 1 &&
    (ADMIN_PHARMACY_OWNER_DETAIL_TABS as readonly string[]).includes(filters[0])
  ) {
    return renderOwnerDetail(
      ownerId,
      filters[0] as AdminPharmacyOwnerDetailTab,
      parseAdminPharmacyOwnerPharmaciesSearchParams(query)
    );
  }

  const route = resolveAdminPharmacyOwnersRoute([ownerId, ...filters]);

  if (route.kind !== 'filters') {
    notFound();
  }

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.pharmacyOwners.view}>
      <PharmacyOwnersPageContent
        initialState={parseAdminPharmacyOwnersListSegments({
          filters: route.filters,
        })}
      />
    </AdminPermissionGate>
  );
}
