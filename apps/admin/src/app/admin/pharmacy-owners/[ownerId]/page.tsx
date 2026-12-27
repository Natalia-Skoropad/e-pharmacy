import { notFound, redirect } from 'next/navigation';

import { buildAdminOwnerClientsPath } from '@/lib/clients/admin-clients-paths';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import {
  buildAdminPharmacyOwnerPharmaciesUrl,
  parseAdminPharmacyOwnerDetailSearchParams,
  parseAdminPharmacyOwnerPharmaciesSearchParams,
  parseAdminPharmacyOwnersListSegments,
  resolveAdminPharmacyOwnersRoute,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { PharmacyOwnerDetailsPageContent } from '@/components/pharmacy-owners/PharmacyOwnerDetailsPageContent';
import { PharmacyOwnersPageContent } from '@/components/pharmacy-owners/PharmacyOwnersPageContent/PharmacyOwnersPageContent';

//===================================================================

type AdminPharmacyOwnerDetailsPageProps = Readonly<{
  params: Promise<{ ownerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

//===================================================================

export default async function AdminPharmacyOwnerDetailsPage({
  params,
  searchParams,
}: AdminPharmacyOwnerDetailsPageProps) {
  const [{ ownerId }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  const route = resolveAdminPharmacyOwnersRoute([ownerId]);

  if (route.kind === 'invalid') {
    notFound();
  }

  if (route.kind === 'filters') {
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

  const initialState =
    parseAdminPharmacyOwnerDetailSearchParams(resolvedSearchParams);

  if (initialState.tab === 'clients')
    redirect(buildAdminOwnerClientsPath(route.ownerId));

  const initialPharmaciesState =
    parseAdminPharmacyOwnerPharmaciesSearchParams(resolvedSearchParams);

  if (initialState.tab === 'pharmacies')
    redirect(
      buildAdminPharmacyOwnerPharmaciesUrl(
        route.ownerId,
        initialPharmaciesState
      )
    );

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.pharmacyOwners.view}>
      <PharmacyOwnerDetailsPageContent
        key={route.ownerId}
        ownerId={route.ownerId}
        initialState={initialState}
        initialPharmaciesState={initialPharmaciesState}
      />
    </AdminPermissionGate>
  );
}
