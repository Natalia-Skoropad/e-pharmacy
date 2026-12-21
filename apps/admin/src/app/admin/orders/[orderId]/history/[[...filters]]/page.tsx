import { notFound, redirect } from 'next/navigation';

import { resolveAdminOrderLegacyHistoryPath } from '@/lib/orders/admin-orders-paths';

//===================================================================

// Keep bookmarked and historical audit links working; only the canonical
// detail page mounts data, with the same orders.view/audit.view guards.
export default async function AdminOrderHistoryPage({
  params,
}: Readonly<{ params: Promise<{ orderId: string; filters?: string[] }> }>) {
  const { orderId, filters = [] } = await params;

  const canonical = resolveAdminOrderLegacyHistoryPath(orderId, filters);

  if (!canonical) notFound();

  redirect(canonical);
}
