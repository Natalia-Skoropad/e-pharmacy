'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { useAuth } from '@e-pharmacy/auth/react';
import type { OwnedPharmacyOption } from '@e-pharmacy/types/pharmacies';

import {
  getOwnedPharmacyMemberships,
  getOwnedPharmacyOptions,
} from '@/lib/api/browser/owned-pharmacy-registry.api';

import {
  getPharmacyIdFromDetailPath,
  resolveSelectedPharmacyId,
  setAuthorizedPharmacySelection,
  stripLegacyPharmacyQuery,
} from '@/lib/pharmacies/selected-pharmacy-scope';

//===================================================================

const OPTIONS_PAGE_SIZE = 20;

//===================================================================

type Membership = Readonly<{
  id: string;
  membershipRole: 'owner' | 'manager';
}>;

type MembershipSnapshot = Readonly<{
  identity: string;
  memberships: readonly Membership[];
  options: readonly OwnedPharmacyOption[];
  error: boolean;
}>;

type SelectionContext = Readonly<{
  selectedId: string | null;
  memberships: readonly Membership[];
  options: readonly OwnedPharmacyOption[];
  isLoading: boolean;
  isInvalid: boolean;
}>;

//===================================================================

const EMPTY_MEMBERSHIPS: readonly Membership[] = [];
const EMPTY_OPTIONS: readonly OwnedPharmacyOption[] = [];

const Context = createContext<SelectionContext | null>(null);

//===================================================================

export function PharmacySelectionProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { user, canRenderAuthenticatedContent } = useAuth();

  const identity =
    canRenderAuthenticatedContent && user?.role === 'pharmacy' ? user.id : null;

  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();

  const [snapshot, setSnapshot] = useState<MembershipSnapshot | null>(null);

  useEffect(() => {
    setAuthorizedPharmacySelection(null);

    if (!identity) return;

    const controller = new AbortController();

    void getOwnedPharmacyMemberships({ signal: controller.signal })
      .then((memberships) => {
        if (controller.signal.aborted) return;

        setSnapshot({
          identity,
          memberships,
          options: EMPTY_OPTIONS,
          error: false,
        });

        // Labels are optional: they must not delay membership authorization.
        // The registry accepts at most 20 options per page. Keep the verified
        // membership allow-list independent of this best-effort lookup.
        void (async () => {
          const maxPages = Math.min(
            10_000,
            Math.ceil(memberships.length / OPTIONS_PAGE_SIZE)
          );

          const options: OwnedPharmacyOption[] = [];

          for (let page = 1; page <= maxPages; page += 1) {
            if (controller.signal.aborted) return;

            const result = await getOwnedPharmacyOptions(
              { limit: OPTIONS_PAGE_SIZE, page },
              { signal: controller.signal }
            );

            if (controller.signal.aborted) return;

            options.push(...result.items);

            setSnapshot((current) =>
              current?.identity === identity
                ? { ...current, options: [...options] }
                : current
            );

            if (!result.hasMore) break;
          }
        })().catch(() => {
          // Keep loaded labels and use safe ID fallbacks for missing names.
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSnapshot({
            identity,
            memberships: EMPTY_MEMBERSHIPS,
            options: EMPTY_OPTIONS,
            error: true,
          });
        }
      });

    return () => controller.abort();
  }, [identity]);

  const validSnapshot = snapshot?.identity === identity ? snapshot : null;
  const memberships = validSnapshot?.memberships ?? EMPTY_MEMBERSHIPS;
  const explicitId = getPharmacyIdFromDetailPath(pathname);

  const selectedId =
    validSnapshot && !validSnapshot.error
      ? resolveSelectedPharmacyId(explicitId, memberships)
      : null;

  const isInvalid = Boolean(explicitId && validSnapshot && !selectedId);

  // Parent layout effects commit before child resource effects, so requests
  // for a newly selected tab cannot carry the previous pharmacy header.
  useLayoutEffect(() => {
    setAuthorizedPharmacySelection(selectedId);
    return () => setAuthorizedPharmacySelection(null);
  }, [selectedId]);

  // Never create or restore a global selection query on any cabinet route.
  useEffect(() => {
    const canonical = stripLegacyPharmacyQuery(pathname, search);

    if (canonical) router.replace(canonical, { scroll: false });
  }, [pathname, router, search]);

  const value = useMemo(
    () => ({
      selectedId,
      memberships,
      options: validSnapshot?.options ?? EMPTY_OPTIONS,
      isLoading: Boolean(identity && !validSnapshot),
      isInvalid,
    }),
    [selectedId, memberships, validSnapshot, identity, isInvalid]
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

//===================================================================

export function usePharmacySelection(): SelectionContext {
  const context = useContext(Context);

  if (!context) {
    throw new Error('usePharmacySelection requires PharmacySelectionProvider.');
  }

  return context;
}
