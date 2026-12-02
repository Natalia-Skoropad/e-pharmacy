import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

//===================================================================

async function readSource(path: string): Promise<string> {
  return readFile(new URL(path, import.meta.url), 'utf8');
}

//===================================================================

test('cabinet summary is provider-owned while personal owner profile needs no pharmacy data', async () => {
  const provider = await readSource(
    './providers/PharmacyProfileProvider/PharmacyProfileProvider.tsx'
  );

  const profilePage = await readSource(
    './components/profile/PharmacyProfilePageContent/PharmacyProfilePageContent.tsx'
  );

  assert.match(provider, /getCurrentPharmacySummary/);
  assert.doesNotMatch(provider, /getMyPharmacyProfile/);
  assert.match(provider, /identityRef/);
  assert.match(provider, /requestVersionRef/);

  assert.match(
    provider,
    /const syncProfile[\s\S]*?invalidatePendingRequest\(\)[\s\S]*?setSnapshot/
  );

  assert.doesNotMatch(
    profilePage,
    /getMyPharmacyProfile|usePharmacyProfile|setPharmacy\(/
  );

  assert.match(profilePage, /<ProfileTabsLayout/);
  assert.match(profilePage, /<OwnerDocumentsPanel/);
});

//===================================================================

test('list and detail effects use AbortController rather than mounted flags', async () => {
  const sources = await Promise.all([
    readSource('./components/orders/OrdersPageContent/OrdersPageContent.tsx'),

    readSource(
      './components/clients/ClientsPageContent/ClientsPageContent.tsx'
    ),

    readSource(
      './components/product-requests/ProductRequestsPageContent/ProductRequestsPageContent.tsx'
    ),

    readSource(
      './components/product-requests/NewProductRequestPageContent/NewProductRequestPageContent.tsx'
    ),

    readSource('./components/layout/PharmacySidebar/PharmacySidebar.tsx'),

    readSource(
      './components/comments/EntityComments/useEntityCommentsResource.ts'
    ),
  ]);

  for (const source of sources) {
    assert.doesNotMatch(source, /let (?:isMounted|isCancelled) =/);
    assert.match(source, /AbortController/);
  }
});

//===================================================================

test('URL filters use shared timing hooks and header delegates dropdown lifecycle to shared Cabinet UI', async () => {
  const orders = await readSource(
    './components/orders/OrdersPageContent/OrdersPageContent.tsx'
  );

  const header = await readSource(
    './components/layout/PharmacyHeader/PharmacyHeader.tsx'
  );

  // Text search now lives in a paginated, debounced OrderScopeSearch select.
  const orderSearch = await readSource(
    './components/orders/OrderScopeSearch/OrderScopeSearch.tsx'
  );

  assert.match(orderSearch, /@e-pharmacy\/hooks\/timing/);
  assert.match(orderSearch, /useDebouncedValue/);
  assert.match(orders, /<OrderScopeSearch/);

  assert.match(header, /@e-pharmacy\/ui\/cabinet/);
  assert.match(header, /UserDropdown/);

  // The mobile menu shares the desktop breakpoint subscription with Client.
  // UserDropdown still owns its own outside-pointer and disclosure lifecycle.
  assert.match(
    header,
    /import\s*\{\s*subscribeToDesktopBreakpoint\s*\}\s*from\s*['"]@e-pharmacy\/hooks\/dom['"]/
  );

  assert.match(
    header,
    /return\s+subscribeToDesktopBreakpoint\(mediaQuery,\s*\(\)\s*=>\s*\{\s*setIsMenuOpen\(false\);?\s*\}\)/
  );

  assert.doesNotMatch(header, /useOutsidePointerDown/);
});

//===================================================================

test('sidebar storage and breadcrumb dispatch remain hydration and timer safe', async () => {
  const shell = await readSource(
    './components/layout/PharmacyShell/PharmacyShell.tsx'
  );

  const breadcrumbs = await readSource('./lib/layout/breadcrumbs.ts');

  const breadcrumbLabelEvent = await readSource(
    './lib/layout/breadcrumb-label-event.ts'
  );

  assert.match(shell, /useSyncExternalStore/);
  assert.match(shell, /getServerSidebarCollapsedSnapshot/);
  assert.match(breadcrumbs, /dispatchPharmacyBreadcrumbLabel/);
  assert.doesNotMatch(breadcrumbLabelEvent, /setTimeout/);
  assert.match(breadcrumbLabelEvent, /queueMicrotask|Promise\.resolve/);
});

//===================================================================

test('comments error state retries the exact failed page', async () => {
  const [comments, resource] = await Promise.all([
    readSource('./components/comments/EntityComments/EntityComments.tsx'),

    readSource(
      './components/comments/EntityComments/useEntityCommentsResource.ts'
    ),
  ]);

  assert.match(resource, /const retryPageRef = useRef\(1\)/);
  assert.match(resource, /retryPageRef\.current = page/);
  assert.match(resource, /retryPageRef\.current/);
  assert.match(comments, /comments\.retry\(\)/);
  assert.match(comments, /Retry comments/);
});
