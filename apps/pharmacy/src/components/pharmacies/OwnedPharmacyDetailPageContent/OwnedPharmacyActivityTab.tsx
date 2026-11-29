import { ScopedOwnerActivity } from '@/components/settings/ActivitySettings/ActivitySettings';

//===================================================================

// The parent page supplies the section header and authorized pharmacy identity.
export function OwnedPharmacyActivityTab({
  pharmacyId,
}: Readonly<{ pharmacyId: string }>) {
  return <ScopedOwnerActivity key={pharmacyId} pharmacyId={pharmacyId} />;
}
