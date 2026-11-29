import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import {
  buildScopedActivityUrl,
  parseScopedActivityUrl,
} from '@/lib/activity/owner-activity-url';

import { getPharmacyOrderTabPath } from '@/lib/routes';

import { OrderDetailsPageContent } from '@/components/orders/OrderDetailsPageContent';

//===================================================================

export const metadata: Metadata = {
  title: 'Order history',
  description: 'Review recorded order changes.',
};

//===================================================================

export default async function ScopedActivityPage({
  params,
}: Readonly<{
  params: Promise<{ orderSegment: string; filters?: string[] }>;
}>) {
  const { orderSegment, filters = [] } = await params;
  const match = /^order-id-([a-f0-9]{24})$/i.exec(orderSegment);

  if (!match) notFound();

  const id = match[1]!.toLowerCase();
  const basePath = getPharmacyOrderTabPath(id, 'history');

  const canonical = buildScopedActivityUrl(
    parseScopedActivityUrl(filters, 'orders'),
    basePath,
    'orders'
  );

  if (
    canonical !==
    (filters.length ? `${basePath}/${filters.join('/')}` : basePath)
  )
    notFound();

  return <OrderDetailsPageContent key={id} orderId={id} />;
}
