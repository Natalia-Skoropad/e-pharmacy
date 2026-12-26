'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@e-pharmacy/auth/react';
import { isApiError } from '@e-pharmacy/api-client/transport';
import type { AdminPharmacyOwnerStatistics } from '@e-pharmacy/types/admin';

import { getAdminPharmacyOwnerSummary } from '@/lib/api/browser/admin-pharmacy-owners.api';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import {
  requestPharmacyOwnerNavigationBadgeRefresh,
  subscribeToPharmacyOwnerNavigationBadgeRefresh,
} from '@/lib/pharmacy-owners/pharmacy-owner-navigation-badge-refresh';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

//===================================================================

type AdminPharmacyOwnerNavigationBadgeContextValue = Readonly<{
  newOwnerCount: number | null;
  statistics: AdminPharmacyOwnerStatistics | null;
  statisticsError: string | null;
  retry: () => void;
}>;

type SummarySnapshot = Readonly<{
  statistics: AdminPharmacyOwnerStatistics | null;
  error: string | null;
}>;

//===================================================================

const AdminPharmacyOwnerNavigationBadgeContext =
  createContext<AdminPharmacyOwnerNavigationBadgeContextValue | null>(null);

//===================================================================

function OwnerSummaryScope({
  userId,
  children,
}: Readonly<{ userId: string | null; children: ReactNode }>) {
  const [snapshot, setSnapshot] = useState<SummarySnapshot | null>(null);

  useEffect(() => {
    if (!userId) return;

    let active: AbortController | null = null;

    const refresh = () => {
      active?.abort();

      const controller = new AbortController();

      active = controller;

      void getAdminPharmacyOwnerSummary({ signal: controller.signal })
        .then((statistics) => {
          if (!controller.signal.aborted)
            setSnapshot({ statistics, error: null });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setSnapshot({
              statistics: null,

              error:
                isApiError(error) && error.httpStatus === 403
                  ? 'You do not have permission to view owner statistics.'
                  : 'Owner status statistics are temporarily unavailable.',
            });
        })
        .finally(() => {
          if (active === controller) active = null;
        });
    };

    const invalidate = () => {
      setSnapshot(null);
      refresh();
    };

    const onFocus = () => {
      if (!active) refresh();
    };

    const unsubscribe =
      subscribeToPharmacyOwnerNavigationBadgeRefresh(invalidate);

    window.addEventListener('focus', onFocus);
    refresh();

    return () => {
      active?.abort();
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, [userId]);

  const value = useMemo<AdminPharmacyOwnerNavigationBadgeContextValue>(
    () => ({
      newOwnerCount: userId ? (snapshot?.statistics?.new ?? null) : null,
      statistics: userId ? (snapshot?.statistics ?? null) : null,
      statisticsError: userId ? (snapshot?.error ?? null) : null,
      retry: requestPharmacyOwnerNavigationBadgeRefresh,
    }),

    [snapshot, userId]
  );

  return (
    <AdminPharmacyOwnerNavigationBadgeContext.Provider value={value}>
      {children}
    </AdminPharmacyOwnerNavigationBadgeContext.Provider>
  );
}

//===================================================================

export function AdminPharmacyOwnerNavigationBadgeProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { access } = useAdminAuthorization();
  const { user } = useAuth();
  const canViewOwners = canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view);
  const userId = canViewOwners ? (user?.id ?? null) : null;

  // Discard summary data and in-flight requests on account or access changes.
  return (
    <OwnerSummaryScope key={userId ?? 'unavailable'} userId={userId}>
      {children}
    </OwnerSummaryScope>
  );
}

//===================================================================

export function useAdminPharmacyOwnerNavigationBadge(): AdminPharmacyOwnerNavigationBadgeContextValue {
  const context = useContext(AdminPharmacyOwnerNavigationBadgeContext);

  if (!context) {
    throw new Error(
      'useAdminPharmacyOwnerNavigationBadge must be used inside AdminPharmacyOwnerNavigationBadgeProvider.'
    );
  }

  return context;
}
