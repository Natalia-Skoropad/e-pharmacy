'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

import { Container } from '@e-pharmacy/ui/layout';
import { StatusBanner } from '@e-pharmacy/ui/statistics';

import { PHARMACY_ROUTES } from '@/lib/routes';
import { isExplicitOrderCreatePath } from '@/lib/pharmacies/selected-pharmacy-scope';

import { usePharmacySelection } from '@/providers/PharmacySelectionProvider';

import { CreateOrderLoading } from '@/components/orders/OrderDetailsPageContent/OrderDetailsLoadingSkeleton';

//===================================================================

/** Creation uses only the membership-authorized pharmacy in the canonical path. */
export function ExplicitOrderPharmacyScope({
  children,
}: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();
  const { selectedId, isLoading, isInvalid } = usePharmacySelection();

  if (!isExplicitOrderCreatePath(pathname)) return children;
  if (isLoading) return <CreateOrderLoading />;

  if (isInvalid || !selectedId) {
    return (
      <Container>
        <StatusBanner
          tone="warning"
          title="Pharmacy access unavailable"
          message="The requested pharmacy is not part of this account, or your memberships could not be verified."
          meta={<Link href={PHARMACY_ROUTES.PHARMACIES}>Open pharmacies</Link>}
        />
      </Container>
    );
  }

  return <div key={selectedId}>{children}</div>;
}
