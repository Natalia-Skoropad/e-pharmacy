import { notFound, redirect } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { ADMIN_ROUTES } from '@/lib/routes';
import { resolveAdminClientsPath } from '@/lib/clients/admin-clients-paths';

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
