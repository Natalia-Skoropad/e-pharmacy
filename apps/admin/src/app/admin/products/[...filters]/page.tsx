import { notFound, redirect } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { ADMIN_ROUTES } from '@/lib/routes';

import {
  isAdminProductsFilterRoute,
  parseAdminProductsPath,
  buildAdminProductsPath,
} from '@/lib/products/admin-products-paths';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminProductsList } from '@/components/products/AdminProductsList';

//===================================================================

export default async function FilteredAdminProductsPage({
  params,
}: Readonly<{ params: Promise<{ filters: string[] }> }>) {
  const { filters: segments } = await params;

  if (!isAdminProductsFilterRoute(segments)) notFound();

  const { filters, pagination } = parseAdminProductsPath(segments);
  const canonical = buildAdminProductsPath(filters, pagination);

  if (canonical !== `${ADMIN_ROUTES.PRODUCTS}/${segments.join('/')}`)
    redirect(canonical);

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.view}>
      <AdminProductsList />
    </AdminPermissionGate>
  );
}
