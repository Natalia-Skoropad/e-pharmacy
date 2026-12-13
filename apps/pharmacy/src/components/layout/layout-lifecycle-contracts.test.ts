import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

async function readLayoutSource(relativePath: string): Promise<string> {
  return readFile(new URL(relativePath, import.meta.url), 'utf8');
}

//===================================================================

test('desktop and mobile logout share one pharmacy application lifecycle owner', async () => {
  const [header, mobileMenu, controller] = await Promise.all([
    readLayoutSource('./PharmacyHeader/PharmacyHeader.tsx'),
    readLayoutSource('./PharmacyMobileMenu/PharmacyMobileMenu.tsx'),
    readLayoutSource('./hooks/usePharmacyLogoutController.ts'),
  ]);

  assert.match(header, /usePharmacyLogoutController\(logout\)/);
  assert.match(header, /isLogoutPending=\{isLogoutPending\}/);
  assert.match(header, /onLogout=\{logoutFromPharmacy\}/);
  assert.doesNotMatch(mobileMenu, /getSharedLoginUrl/);
  assert.doesNotMatch(mobileMenu, /setIsLogoutLoading/);
  assert.match(mobileMenu, /onLogout\(onClose\)/);

  assert.match(
    controller,
    /window\.location\.replace\(getSharedLoginUrl\(\)\)/
  );

  assert.doesNotMatch(controller, /window\.location\.assign/);
});

//===================================================================

test('shared fullscreen UI is capability-gated and cleans up browser subscriptions', async () => {
  const [header, fullscreenButton] = await Promise.all([
    readLayoutSource('./PharmacyHeader/PharmacyHeader.tsx'),

    readLayoutSource(
      '../../../../../packages/ui/src/cabinet/FullscreenButton/FullscreenButton.tsx'
    ),
  ]);

  assert.match(header, /FullscreenButton/);

  assert.doesNotMatch(
    header,
    /fullscreenchange|isFullscreenAvailable|toggleFullscreen/
  );

  assert.match(fullscreenButton, /isFullscreenAvailable\(document\)/);

  assert.match(
    fullscreenButton,
    /document\.addEventListener\('fullscreenchange', handleFullscreenChange\)/
  );

  assert.match(
    fullscreenButton,
    /document\.removeEventListener\('fullscreenchange', handleFullscreenChange\)/
  );

  assert.doesNotMatch(fullscreenButton, /console\.error/);
});

//===================================================================

test('sidebar hides counters after a current-generation request failure', async () => {
  const sidebar = await readLayoutSource(
    './PharmacySidebar/PharmacySidebar.tsx'
  );

  const hook = await readLayoutSource(
    '../../hooks/usePharmacyNavigationCounters.ts'
  );

  assert.match(hook, /createUnavailableOrderCounterState/);

  // Ignore unrelated catch blocks and guard only the order-counter request.
  const orderCounterFailure = hook.match(
    /catch \{([\s\S]*?)\n      \} finally/
  );

  assert.ok(orderCounterFailure, 'Order-counter errors must be handled');

  assert.match(
    orderCounterFailure[1] ?? '',
    /controller\.signal\.aborted \|\| currentVersion !== requestVersion/
  );

  assert.match(
    orderCounterFailure[1] ?? '',
    /value: createUnavailableOrderCounterState\(\)/
  );

  assert.match(hook, /return getVisibleOrderCounts\(/);
  assert.match(sidebar, /useSyncExternalStore\(/);
  assert.match(sidebar, /useProductRequestNavigationCounts\(isDesktop\)/);
  assert.match(sidebar, /useEffect\(\(\) => \{\s*if \(!isDesktop\) return;/);
  assert.match(sidebar, /\}, \[isDesktop\]\);/);
  assert.match(sidebar, /media\.removeEventListener\('change', onChange\)/);

  assert.match(
    sidebar,
    /const orderCounts = useOrderNavigationCounts\(isDesktop\)/
  );
});

//===================================================================

test('settings bypass selected-pharmacy summary and optional labels respect bounded API paging', async () => {
  const [boundary, provider, schema] = await Promise.all([
    readLayoutSource('./PharmacyShell/PharmacyCabinetBoundary.tsx'),

    readLayoutSource(
      '../../providers/PharmacySelectionProvider/PharmacySelectionProvider.tsx'
    ),

    readLayoutSource(
      '../../../../api/src/schemas/owners/owned-pharmacy-registry.schema.ts'
    ),
  ]);

  assert.match(boundary, /isOwnerSettingsPath\(pathname\)/);

  assert.ok(
    boundary.indexOf('isOwnerSettingsPath(pathname)') <
      boundary.indexOf('if (!profile && isLoading)')
  );

  assert.match(provider, /stripLegacyPharmacyQuery\(pathname, search\)/);
  assert.match(provider, /const OPTIONS_PAGE_SIZE = 20;/);

  assert.match(
    schema,
    /limit: z\.coerce\.number\(\)\.int\(\)\.min\(1\)\.max\(20\)/
  );

  assert.match(
    provider,
    /getOwnedPharmacyOptions\(\s*\{ limit: OPTIONS_PAGE_SIZE, page \}/
  );

  assert.match(provider, /if \(!result\.hasMore\) break;/);

  assert.match(
    provider,
    /Math\.ceil\(memberships\.length \/ OPTIONS_PAGE_SIZE\)/
  );

  assert.match(provider, /options: \[\.\.\.options\]/);
  assert.doesNotMatch(provider, /limit: 50/);
});
