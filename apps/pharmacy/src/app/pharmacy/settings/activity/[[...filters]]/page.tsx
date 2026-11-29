import type { Metadata } from 'next';

import { ActivitySettings } from '@/components/settings/ActivitySettings/ActivitySettings';

//===================================================================

export const metadata: Metadata = {
  title: 'Activity history',
  description: 'Review activity for your pharmacy account.',
};

//===================================================================

export default function PharmacyActivityPage() {
  return <ActivitySettings />;
}
