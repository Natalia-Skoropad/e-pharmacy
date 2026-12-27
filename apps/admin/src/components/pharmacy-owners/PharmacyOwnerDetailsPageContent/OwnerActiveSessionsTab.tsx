'use client';

import { useCallback, useEffect, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';

import type { ActiveSession } from '@e-pharmacy/types/auth';
import { ActiveSessionsPanel } from '@e-pharmacy/ui/profile';

import { getAdminPharmacyOwnerSessions } from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  createOwnerRequestSlot,
  readOwnerResource,
} from '@/lib/pharmacy-owners/owner-async-operation';

import { subscribeToOwnerResourceRefresh } from '@/lib/pharmacy-owners/owner-resource-refresh';

//===================================================================

export function OwnerActiveSessionsTab({
  ownerId,
}: Readonly<{ ownerId: string }>) {
  const [ownerSessions, setOwnerSessions] = useState<readonly ActiveSession[]>(
    []
  );

  const [sessionsStatus, setSessionsStatus] = useState<
    'loading' | 'success' | 'error'
  >('loading');

  const [sessionsReloadKey, setSessionsReloadKey] = useState(0);
  const [requests] = useState(createOwnerRequestSlot);

  const retry = useCallback(() => {
    requests.cancel();
    setOwnerSessions([]);
    setSessionsStatus('loading');
    setSessionsReloadKey((value) => value + 1);
  }, [requests]);

  useEffect(
    () =>
      subscribeToOwnerResourceRefresh(ownerId, (resource) => {
        if (resource === 'status') retry();
      }),

    [ownerId, retry]
  );

  useEffect(() => {
    const request = requests.start();

    void readOwnerResource(
      request,
      (signal) => getAdminPharmacyOwnerSessions(ownerId, { signal }),

      (response) => {
        setOwnerSessions(response.sessions);
        setSessionsStatus('success');
      },

      () => {
        setOwnerSessions([]);
        setSessionsStatus('error');
      }
    );

    return request.cancel;
  }, [ownerId, sessionsReloadKey, requests]);

  return (
    <ActiveSessionsPanel
      sessions={ownerSessions}
      status={sessionsStatus}
      idPrefix="owner-active-sessions"
      title="Active sessions and devices"
      showIp
      emptyIcon={<MonitorSmartphone size={24} />}
      description="Read-only login sessions for this pharmacy owner. Administrators cannot revoke sessions here."
      onRetry={retry}
    />
  );
}
