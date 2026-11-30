import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import {
  buildScopedActivityUrl,
  parseScopedActivityUrl,
} from '@/lib/activity/owner-activity-url';

import { getPharmacyRequestPath } from '@/lib/routes';

import { ProductRequestDetailsPageContent } from '@/components/product-requests/ProductRequestDetailsPageContent';

//===================================================================

export const metadata: Metadata = {
  title: 'Product request activity',
  description: 'Review recorded product request changes.',
};

//===================================================================

export default async function ScopedActivityPage({
  params,
}: Readonly<{ params: Promise<{ requestId: string; filters?: string[] }> }>) {
  const { requestId, filters = [] } = await params;

  if (!isValidObjectId(requestId)) notFound();

  const id = requestId.toLowerCase();
  const basePath = `${getPharmacyRequestPath(id)}/activity`;

  const canonical = buildScopedActivityUrl(
    parseScopedActivityUrl(filters, 'productRequests'),
    basePath,
    'productRequests'
  );

  if (
    canonical !==
    (filters.length ? `${basePath}/${filters.join('/')}` : basePath)
  )
    redirect(canonical);

  return (
    <ProductRequestDetailsPageContent requestId={id} initialTab="activity" />
  );
}
