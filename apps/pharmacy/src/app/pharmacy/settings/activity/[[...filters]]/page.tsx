import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import {
  buildOwnerActivityUrl,
  parseOwnerActivityUrl,
} from '@/lib/activity/owner-activity-url';

import { PHARMACY_ROUTES } from '@/lib/routes';

import { ActivitySettings } from '@/components/settings/ActivitySettings/ActivitySettings';

//===================================================================

export const metadata: Metadata = {
  title: 'Activity history',
  description: 'Review activity for your pharmacy account.',
};

//===================================================================

export default async function PharmacyActivityPage({
  params,
}: Readonly<{ params: Promise<{ filters?: string[] }> }>) {
  const { filters = [] } = await params;
  const canonical = buildOwnerActivityUrl(parseOwnerActivityUrl(filters));
  const base = PHARMACY_ROUTES.SETTINGS_ACTIVITY;

  if (canonical !== (filters.length ? `${base}/${filters.join('/')}` : base))
    redirect(canonical);

  return <ActivitySettings />;
}
