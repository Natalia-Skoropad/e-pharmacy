import { notFound, redirect } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { ADMIN_ROUTES } from '@/lib/routes';

import {
  isAdminProductsFilterRoute,
  resolveAdminProductDetailRoute,
  buildAdminProductDetailPath,
  parseAdminProductsPath,
  buildAdminProductsPath,
} from '@/lib/products/admin-products-paths';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminProductDetails } from '@/components/products/AdminProductDetails';
import { AdminProductsList } from '@/components/products/AdminProductsList';

//===================================================================

export default async function FilteredAdminProductsPage({
  params,
}: Readonly<{ params: Promise<{ filters: string[] }> }>) {
  const { filters: segments } = await params;

  const detail = resolveAdminProductDetailRoute(segments);

  if (detail) {
    const canonical = buildAdminProductDetailPath(detail.id, detail.tab);

    if (canonical !== `${ADMIN_ROUTES.PRODUCTS}/${segments.join('/')}`)
      redirect(canonical);

    return (
      <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.view}>
        <AdminProductDetails productId={detail.id} initialTab={detail.tab} />
      </AdminPermissionGate>
    );
  }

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
