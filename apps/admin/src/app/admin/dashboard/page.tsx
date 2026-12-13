import { LayoutDashboard } from 'lucide-react';

import { PageHeader } from '@e-pharmacy/ui/layout';

//===================================================================

export default function AdminDashboardPage() {
  return (
    <main aria-labelledby="admin-dashboard-title">
      <PageHeader
        title="Dashboard"
        titleId="admin-dashboard-title"
        icon={<LayoutDashboard size={23} aria-hidden="true" />}
      />
    </main>
  );
}
