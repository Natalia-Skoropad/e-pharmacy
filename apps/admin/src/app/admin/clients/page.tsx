import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminClientsList } from '@/components/clients/AdminClientsList/AdminClientsList';

//===================================================================

export default function AdminClientsPage() {
  return (
    <AdminPermissionGate permission={ADMIN_PERMISSIONS.clients.view}>
      <AdminClientsList />
    </AdminPermissionGate>
  );
}
