import type { Metadata } from 'next';

import { PositionsSettings } from '@/components/settings/PositionsSettings/PositionsSettings';

//===================================================================

export const metadata: Metadata = {
  title: 'Positions',
  description: 'Manage employee positions for your pharmacy account.',
};

//===================================================================

export default function PharmacyPositionsPage() {
  return <PositionsSettings />;
}
