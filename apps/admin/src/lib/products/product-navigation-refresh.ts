const PRODUCT_NAVIGATION_REFRESH_EVENT = 'admin:product-navigation-refresh';

//===============================================================

export function requestProductNavigationRefresh(): void {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(new Event(PRODUCT_NAVIGATION_REFRESH_EVENT));
}

//===============================================================

export function subscribeToProductNavigationRefresh(
  listener: () => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  window.addEventListener(PRODUCT_NAVIGATION_REFRESH_EVENT, listener);

  return () =>
    window.removeEventListener(PRODUCT_NAVIGATION_REFRESH_EVENT, listener);
}
