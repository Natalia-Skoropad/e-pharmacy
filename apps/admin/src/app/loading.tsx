'use client';

import { usePathname } from 'next/navigation';

import { PageLoader } from '@e-pharmacy/ui/status-pages';

//===================================================================

function Loading() {
  const pathname = usePathname();

  // The nested profile route owns its in-shell skeleton.
  if (pathname === '/admin/profile' || pathname.startsWith('/admin/profile/'))
    return null;

  return <PageLoader label="Loading admin cabinet..." />;
}

export default Loading;
