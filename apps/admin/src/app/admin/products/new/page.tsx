import { notFound } from 'next/navigation';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminCreateProduct } from '@/components/products/AdminCreateProduct';

//===================================================================

export default async function CreateAdminProductPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const query = await searchParams;
  const source = query.source;

  if (
    source !== undefined &&
    (typeof source !== 'string' || !isValidObjectId(source))
  )
    notFound();

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.view}>
      <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.create}>
        {typeof source === 'string' ? (
          <AdminPermissionGate
            permission={ADMIN_PERMISSIONS.productRequests.view}
          >
            <AdminPermissionGate
              permission={ADMIN_PERMISSIONS.productRequests.moderate}
            >
              <AdminCreateProduct sourceRequestId={source.toLowerCase()} />
            </AdminPermissionGate>
          </AdminPermissionGate>
        ) : (
          <AdminCreateProduct />
        )}
      </AdminPermissionGate>
    </AdminPermissionGate>
  );
}
