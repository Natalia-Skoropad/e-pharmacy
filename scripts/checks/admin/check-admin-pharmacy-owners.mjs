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
  registryHook,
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

  read(
    'apps',
    'admin',
    'src',
    'lib',
    'pharmacy-owners',
    'use-owner-registry.ts'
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
  assert.match(source, /useOwnerRegistry\(\{/);
  assert.match(source, /onChange=\{changeRowsPerPage\}/);
  assert.match(source, /onPageChange=\{changePage\}/);
  assert.doesNotMatch(source, /function getStateKey\(|optimisticNavigation/);
}

assert.match(registryHook, /const committedUrl = buildUrl\(initialState\)/);
assert.match(registryHook, /reconcileOwnerRegistryNavigation\(/);
assert.match(registryHook, /router\.replace\(nextUrl, \{ scroll: false \}\)/);
assert.match(registryHook, /if \(isNavigating\) return;/);
assert.match(registryHook, /new AbortController\(\)/);
assert.match(registryHook, /controller\.signal\.aborted/);
assert.match(registryHook, /return \(\) => controller\.abort\(\)/);
assert.match(registryHook, /if \(key !== requestKey\) return/);

assert.match(
  registryHook,
  /complete\(requestKey, null, getErrorMessage\(error\)\)/
);

assert.match(
  registryHook,
  /\[getErrorMessage, isNavigating, load, requestKey, state\]/
);

assert.match(
  registryHook,
  /useMemo\(\(\) => \(\{ scopeKey \}\), \[scopeKey\]\)/
);

assert.match(registryHook, /\(\{ scope, url, reloadVersion \}\)/);

assert.match(
  registryHook,
  /result\?\.requestKey\.scope === scope \? result\.data : null/
);
assert.match(
  registryHook,
  /result\?\.requestKey === requestKey \? result\.error : null/
);

assert.match(linkedPharmaciesTab, /scopeKey: ownerId/);
assert.match(registryHook, /navigate\(\{ \.\.\.state, perPage, page: 1 \}\)/);
assert.match(badgeProvider, /statistics:\s*null,\s*error:/);

assert.doesNotMatch(
  ownersPage,
  /catch\([\s\S]{0,600}?statistics[\s\S]{0,300}?\{\s*all:\s*0,\s*new:\s*0,\s*active:\s*0,\s*blocked:\s*0/
);

//===================================================================

// Owner limits are intentionally mirrored across the independent API and
// frontend packages; do not add a frontend dependency to the API.
for (const [name, frontendFile, backendFile] of [
  [
    'ADMIN_OWNER_STATUS_REASON_MAX_LENGTH',
    'packages/config/src/reasons/index.ts',
    'apps/api/src/constants/owners/pharmacy-owner-lifecycle.ts',
  ],
  [
    'PHARMACY_OWNER_ADMIN_COMMENT_MAX_LENGTH',
    'packages/config/src/notes/index.ts',
    'apps/api/src/constants/owners/pharmacy-owner-admin-comment.ts',
  ],
]) {
  const [frontend, backend] = await Promise.all([
    read(frontendFile),
    read(backendFile),
  ]);

  const pattern = new RegExp(`export const ${name} = (\\d+);`);
  const frontendValue = frontend.match(pattern)?.[1];
  const backendValue = backend.match(pattern)?.[1];

  assert.ok(frontendValue && backendValue, `Missing ${name} constant`);

  assert.equal(
    frontendValue,
    backendValue,
    `${name} differs between frontend and API`
  );
}

const [frontendRatings, backendRatings] = await Promise.all([
  read('apps/admin/src/lib/pharmacies/admin-pharmacy.ts'),

  read(
    'apps/api/src/schemas/admin/pharmacies/admin-pharmacy-registry.schema.ts'
  ),
]);

const readRatings = (source, name) => {
  const values = source.match(
    new RegExp(`const ${name} = \\[([\\s\\S]*?)\\] as const`)
  )?.[1];

  assert.ok(values, `Missing ${name} rating intervals`);

  return [...values.matchAll(/'([^']+)'/g)].map((match) => match[1]);
};

assert.deepEqual(
  readRatings(frontendRatings, 'ADMIN_PHARMACY_RATINGS'),
  readRatings(backendRatings, 'ADMIN_PHARMACY_REGISTRY_RATINGS')
);

//===================================================================

console.log('Admin Pharmacy Owners architecture checks passed.');
