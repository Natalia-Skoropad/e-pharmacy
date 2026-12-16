import { notFound, redirect } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { ADMIN_ROUTES } from '@/lib/routes';

import {
  buildSalesChartPath,
  parseSalesChartSegments,
} from '@/lib/pharmacy-owners/owner-sales-chart-paths';

import {
  buildAdminClientPharmaciesPath,
  parseAdminClientPharmaciesSegments,
} from '@/lib/clients/admin-client-pharmacies-path';

import {
  buildAdminClientProductsPath,
  parseAdminClientProductsSegments,
} from '@/lib/clients/admin-client-products-path';

import {
  buildAdminClientCommentsPath,
  parseAdminClientCommentsSegments,
} from '@/lib/clients/admin-client-comments-path';

import {
  buildAdminClientActivityPath,
  parseAdminClientActivitySegments,
  resolveAdminClientsPath,
} from '@/lib/clients/admin-clients-paths';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminClientsList } from '@/components/clients/AdminClientsList/AdminClientsList';
import { AdminClientDetails } from '@/components/clients/AdminClientDetailsPlaceholder/AdminClientDetailsPlaceholder';

//===================================================================

export default async function FilteredAdminClientsPage({
  params,
}: Readonly<{ params: Promise<{ filters: string[] }> }>) {
  const { filters: segments } = await params;
  const resolved = resolveAdminClientsPath(segments);

  if (resolved.kind === 'invalid') notFound();

  if (resolved.kind === 'detail') {
    if (resolved.tab === 'activity') {
      const canonical = buildAdminClientActivityPath(
        resolved.clientId,
        parseAdminClientActivitySegments(resolved.filters)
      );

      if (canonical !== `${ADMIN_ROUTES.CLIENTS}/${segments.join('/')}`)
        redirect(canonical);
    }

    if (resolved.tab === 'comments') {
      const canonical = buildAdminClientCommentsPath(
        resolved.clientId,
        parseAdminClientCommentsSegments(resolved.filters)
      );

      if (canonical !== `${ADMIN_ROUTES.CLIENTS}/${segments.join('/')}`)
        redirect(canonical);
    }

    if (resolved.tab === 'products') {
      const canonical = buildAdminClientProductsPath(
        resolved.clientId,
        parseAdminClientProductsSegments(resolved.filters)
      );

      if (canonical !== `${ADMIN_ROUTES.CLIENTS}/${segments.join('/')}`)
        redirect(canonical);
    }

    if (resolved.tab === 'pharmacies') {
      const canonical = buildAdminClientPharmaciesPath(
        resolved.clientId,
        parseAdminClientPharmaciesSegments(resolved.filters)
      );

      if (
        decodeURI(canonical) !==
        decodeURI(`${ADMIN_ROUTES.CLIENTS}/${segments.join('/')}`)
      )
        redirect(canonical);
    }

    if (resolved.tab === 'statistics') {
      const options = { allowOwner: true, allowPharmacy: true };

      const canonical = buildSalesChartPath(
        `${ADMIN_ROUTES.CLIENTS}/${resolved.clientId}/statistics`,
        parseSalesChartSegments(resolved.filters, options),
        options
      );

      if (canonical !== `${ADMIN_ROUTES.CLIENTS}/${segments.join('/')}`)
        redirect(canonical);
    }

    return (
      <AdminPermissionGate permission={ADMIN_PERMISSIONS.clients.view}>
        <AdminClientDetails
          key={resolved.clientId}
          clientId={resolved.clientId}
        />
      </AdminPermissionGate>
    );
  }

  const currentPath = `${ADMIN_ROUTES.CLIENTS}/${segments.join('/')}`;

  if (resolved.canonicalPath !== currentPath) {
    redirect(resolved.canonicalPath);
  }

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.clients.view}>
      <AdminClientsList />
    </AdminPermissionGate>
  );
}
