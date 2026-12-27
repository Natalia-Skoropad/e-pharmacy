'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { isApiError } from '@e-pharmacy/api-client/transport';
import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';

import { getAdminPharmacyOwnerDetail } from '@/lib/api/browser/admin-pharmacy-owners.api';
import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';

import { subscribeToPharmacyModerationRefresh } from '@/lib/pharmacies/pharmacy-moderation-refresh';

import {
  createOwnerRequestSlot,
  readOwnerResource,
} from '@/lib/pharmacy-owners/owner-async-operation';

import { subscribeToOwnerResourceRefresh } from '@/lib/pharmacy-owners/owner-resource-refresh';

//===================================================================

type DetailLoadError = 'not-found' | 'forbidden' | 'error' | null;

//===================================================================

function classifyLoadError(error: unknown): DetailLoadError {
  if (!isApiError(error)) return 'error';
  if (error.httpStatus === 404) return 'not-found';
  if (error.httpStatus === 403) return 'forbidden';

  return 'error';
}

//===================================================================

export function useOwnerDetail(ownerId: string) {
  const pathname = usePathname();
  const [requests] = useState(createOwnerRequestSlot);
  const [detail, setDetail] = useState<AdminPharmacyOwnerDetail | null>(null);
  const [loadError, setLoadError] = useState<DetailLoadError>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);

  const retry = useCallback(() => {
    // Invalidate immediately, not only at the next effect cleanup.
    requests.cancel();
    setIsLoading(true);
    setDetail(null);
    setLoadError(null);
    setReloadVersion((version) => version + 1);
  }, [requests]);

  useEffect(() => subscribeToPharmacyModerationRefresh(retry), [retry]);

  useEffect(
    () =>
      subscribeToOwnerResourceRefresh(ownerId, (resource) => {
        if (resource === 'status') retry();
      }),
    [ownerId, retry]
  );

  useEffect(() => {
    dispatchAdminBreadcrumbLabel(detail?.name || `Owner #${ownerId}`);
  }, [pathname, detail?.name, ownerId]);

  // Initial load, read retry and confirmed status changes all use this path.
  useEffect(() => {
    const request = requests.start();

    void readOwnerResource(
      request,
      (signal) => getAdminPharmacyOwnerDetail(ownerId, { signal }),

      (response) => {
        if (response.id !== ownerId.toLowerCase()) {
          throw new Error('Unexpected pharmacy owner detail.');
        }

        setDetail(response);
        setLoadError(null);
        setIsLoading(false);
      },

      (error) => {
        setDetail(null);
        setLoadError(classifyLoadError(error));
        setIsLoading(false);
      }
    );

    return request.cancel;
  }, [ownerId, reloadVersion, requests]);

  return { detail, isLoading, loadError, retry };
}
