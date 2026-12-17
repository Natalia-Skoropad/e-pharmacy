import { notFound, redirect } from 'next/navigation';

import {
  parseActivityUrl,
  buildActivityUrl,
} from '@e-pharmacy/validation/audit';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { ADMIN_ROUTES } from '@/lib/routes';

import {
  isAdminProductsFilterRoute,
  resolveAdminProductDetailRoute,
  buildAdminProductDetailPath,
  buildAdminProductSalesPath,
  buildAdminProductPharmaciesPath,
  buildAdminProductClientsPath,
  parseAdminProductClientsPath,
  parseAdminProductPharmaciesPath,
  parseAdminProductSalesPath,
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
    const base = buildAdminProductDetailPath(detail.id, detail.tab);

    const canonical =
      detail.tab === 'statistics'
        ? buildAdminProductSalesPath(
            detail.id,
            parseAdminProductSalesPath(segments.slice(2))
          )
        : detail.tab === 'pharmacies'
          ? buildAdminProductPharmaciesPath(
              detail.id,
              parseAdminProductPharmaciesPath(segments.slice(2))
            )
          : detail.tab === 'clients'
            ? buildAdminProductClientsPath(
                detail.id,
                parseAdminProductClientsPath(segments.slice(2))
              )
            : detail.tab === 'activity' && segments.length > 2
              ? buildActivityUrl(
                  parseActivityUrl(segments.slice(2), {
                    cabinet: 'Admin',
                    productScoped: true,
                  }),

                  base,
                  true,
                  { cabinet: 'Admin', productScoped: true }
                )
              : base;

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
