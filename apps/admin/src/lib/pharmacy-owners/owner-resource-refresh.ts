const OWNER_RESOURCE_REFRESH_EVENT = 'admin:pharmacy-owner-resource-refresh';

//===================================================================

type OwnerResource = 'status' | 'comments';

//===================================================================

const browserTarget = () => (typeof window === 'undefined' ? null : window);

//===================================================================

type OwnerResourceRefresh = Readonly<{
  ownerId: string;
  resource: OwnerResource;
}>;

//===================================================================

// Only mounted consumers of the affected owner refresh. Closed tabs fetch
// fresh data when mounted, without subscriptions or background prefetching.
export function requestOwnerResourceRefresh(
  ownerId: string,
  resource: OwnerResource,
  target: EventTarget | null = browserTarget()
): void {
  if (!target) return;

  target.dispatchEvent(
    new CustomEvent<OwnerResourceRefresh>(OWNER_RESOURCE_REFRESH_EVENT, {
      detail: { ownerId: ownerId.toLowerCase(), resource },
    })
  );
}

//===================================================================

export function subscribeToOwnerResourceRefresh(
  ownerId: string,
  listener: (resource: OwnerResource) => void,
  target: EventTarget | null = browserTarget()
): () => void {
  if (!target) return () => undefined;

  const handle = (event: Event) => {
    const detail = (event as CustomEvent<OwnerResourceRefresh>).detail;

    if (detail?.ownerId === ownerId.toLowerCase()) listener(detail.resource);
  };

  target.addEventListener(OWNER_RESOURCE_REFRESH_EVENT, handle);

  return () => target.removeEventListener(OWNER_RESOURCE_REFRESH_EVENT, handle);
}
