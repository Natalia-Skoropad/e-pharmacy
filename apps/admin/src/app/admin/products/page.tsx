import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminProductsList } from '@/components/products/AdminProductsList';

//===================================================================

export default function AdminProductsPage() {
  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.products.view}>
      <AdminProductsList />
    </AdminPermissionGate>
  );
}
