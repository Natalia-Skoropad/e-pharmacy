import { notFound } from 'next/navigation';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminCreateProduct } from '@/components/products/AdminCreateProduct';

//===================================================================

// Source-prefilled creation is intentionally enabled only in Stage 15.14.
export default async function CreateAdminProductPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const query = await searchParams;

  if (query.source !== undefined) notFound();

  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.view}>
      <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.create}>
        <AdminCreateProduct />
      </AdminPermissionGate>
    </AdminPermissionGate>
  );
}
