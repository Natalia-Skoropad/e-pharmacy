import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

//===================================================================

const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..'
);

//===================================================================

const read = (...segments) =>
  readFile(path.join(ROOT_DIR, ...segments), 'utf8');

//===================================================================

// This entrypoint covers cross-component Admin wiring only. API domain
// contracts live in the API tests and proxy contracts in the Admin BFF test.
const [
  adminLayout,
  navigation,
  sidebar,
  mobileMenu,
  badgeProvider,
  ownersPage,
  linkedPharmaciesTab,
] = await Promise.all([
  read('apps', 'admin', 'src', 'app', 'admin', 'layout.tsx'),
  read('apps', 'admin', 'src', 'lib', 'layout', 'navigation.ts'),

  read(
    'apps',
    'admin',
    'src',
    'components',
    'layout',
    'AdminSidebar',
    'AdminSidebar.tsx'
  ),

  read(
    'apps',
    'admin',
    'src',
    'components',
    'layout',
    'AdminMobileMenu',
    'AdminMobileMenu.tsx'
  ),

  read(
    'apps',
    'admin',
    'src',
    'providers',
    'AdminPharmacyOwnerNavigationBadgeProvider',
    'AdminPharmacyOwnerNavigationBadgeProvider.tsx'
  ),

  read(
    'apps',
    'admin',
    'src',
    'components',
    'pharmacy-owners',
    'PharmacyOwnersPageContent',
    'PharmacyOwnersPageContent.tsx'
  ),

  read(
    'apps',
    'admin',
    'src',
    'components',
    'pharmacy-owners',
    'PharmacyOwnerDetailsPageContent',
    'LinkedPharmaciesTab.tsx'
  ),
]);

//===================================================================
// Navigation badge is permission-gated, lightweight, shared by desktop/mobile,
// and an unavailable summary is not presented as a legitimate zero count.

assert.match(
  navigation,
  /label:\s*'Pharmacy Owners'[\s\S]*?requiredPermission:\s*ADMIN_PERMISSIONS\.pharmacyOwners\.view/
);

assert.match(adminLayout, /<AdminPharmacyOwnerNavigationBadgeProvider>/);
assert.match(badgeProvider, /ADMIN_PERMISSIONS\.pharmacyOwners\.view/);
assert.match(badgeProvider, /canAdmin\(\s*access,/);
assert.match(badgeProvider, /getAdminPharmacyOwnerSummary/);

assert.match(
  badgeProvider,
  /newOwnerCount:\s*userId \? \(snapshot\?\.statistics\?\.new \?\? null\) : null/
);

assert.match(
  badgeProvider,
  /\.catch\(\(error:\s*unknown\)\s*=>\s*\{\s*if\s*\(!controller\.signal\.aborted\)\s*setSnapshot\(\{\s*statistics:\s*null,\s*error:/
);

assert.match(
  badgeProvider,
  /<OwnerSummaryScope key=\{userId \?\? 'unavailable'\}/
);

assert.match(ownersPage, /useAdminPharmacyOwnerNavigationBadge/);
assert.doesNotMatch(ownersPage, /getAdminPharmacyOwnerSummary/);
assert.doesNotMatch(badgeProvider, /catch\([\s\S]{0,500}?newOwnerCount:\s*0/);
assert.match(sidebar, /useAdminPharmacyOwnerNavigationBadge/);
assert.match(sidebar, /item\.href === ADMIN_ROUTES\.PHARMACY_OWNERS/);
assert.match(mobileMenu, /useAdminPharmacyOwnerNavigationBadge/);
assert.match(mobileMenu, /item\.href === ADMIN_ROUTES\.PHARMACY_OWNERS/);

for (const menu of [sidebar, mobileMenu]) {
  assert.match(menu, /newOwnerCount > 99 \? '99\+' : newOwnerCount/);
}

//===================================================================
// Filter transitions are keyed to full URL state, stale requests are aborted,
// and backend errors never become empty/zero results.

for (const source of [ownersPage, linkedPharmaciesTab]) {
  assert.match(source, /function getStateKey\(/);
  assert.match(source, /new AbortController\(\)/);
  assert.match(source, /controller\.signal\.aborted/);
  assert.match(source, /requestKey/);
  assert.match(source, /data:\s*null,\s*error:/);
}

assert.match(badgeProvider, /statistics:\s*null,\s*error:/);

assert.doesNotMatch(
  ownersPage,
  /catch\([\s\S]{0,600}?statistics[\s\S]{0,300}?\{\s*all:\s*0,\s*new:\s*0,\s*active:\s*0,\s*blocked:\s*0/
);

//===================================================================

console.log('Admin Pharmacy Owners architecture checks passed.');
