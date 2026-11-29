'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  buildScopedActivityUrl,
  parseScopedActivityUrl,
  type OwnerActivityUrlState,
  type ScopedActivitySection,
} from '@/lib/activity/owner-activity-url';

//===================================================================

export function useScopedActivityUrl(
  basePath: string,
  section: ScopedActivitySection
) {
  const pathname = usePathname();
  const router = useRouter();

  const state = useMemo(
    () =>
      parseScopedActivityUrl(
        pathname.startsWith(`${basePath}/`)
          ? pathname
              .slice(basePath.length + 1)
              .split('/')
              .filter(Boolean)
          : [],
        section
      ),
    [pathname, basePath, section]
  );

  const navigate = useCallback(
    (next: OwnerActivityUrlState) => {
      router.replace(buildScopedActivityUrl(next, basePath, section), {
        scroll: false,
      });
    },
    [router, basePath, section]
  );

  return { state, navigate };
}
