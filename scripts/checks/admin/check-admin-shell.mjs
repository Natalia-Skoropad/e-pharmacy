import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

//===================================================================

const CURRENT_FILE = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(CURRENT_FILE), '..', '..', '..');

//===================================================================

const read = (...segments) =>
  readFile(path.join(ROOT_DIR, ...segments), 'utf8');

//===================================================================

const exists = async (...segments) => {
  try {
    await access(path.join(ROOT_DIR, ...segments));

    return true;
  } catch {
    return false;
  }
};

//===================================================================

const adminRead = (...segments) => read('apps', 'admin', ...segments);

//===================================================================

const requiredFiles = [
  ['src', 'components', 'layout', 'AdminShell', 'AdminShell.tsx'],
  ['src', 'components', 'layout', 'AdminHeader', 'AdminHeader.tsx'],
  ['src', 'components', 'layout', 'AdminSidebar', 'AdminSidebar.tsx'],
  ['src', 'components', 'layout', 'AdminMobileMenu', 'AdminMobileMenu.tsx'],
  ['src', 'components', 'layout', 'hooks', 'useAdminLogoutController.ts'],
  ['src', 'components', 'layout', 'hooks', 'admin-logout-lifecycle.ts'],
  ['src', 'lib', 'layout', 'navigation.ts'],
  ['src', 'lib', 'layout', 'breadcrumbs.ts'],
];

//===================================================================

for (const file of requiredFiles) {
  assert.equal(
    await exists('apps', 'admin', ...file),

    true,
    `Stage 7 file must exist: ${file.join('/')}`
  );
}

const adminLayout = await adminRead('src', 'app', 'admin', 'layout.tsx');

const shell = await adminRead(
  'src',
  'components',
  'layout',
  'AdminShell',
  'AdminShell.tsx'
);

const header = await adminRead(
  'src',
  'components',
  'layout',
  'AdminHeader',
  'AdminHeader.tsx'
);

const sidebar = await adminRead(
  'src',
  'components',
  'layout',
  'AdminSidebar',
  'AdminSidebar.tsx'
);

const mobile = await adminRead(
  'src',
  'components',
  'layout',
  'AdminMobileMenu',
  'AdminMobileMenu.tsx'
);

const navigation = await adminRead('src', 'lib', 'layout', 'navigation.ts');
const breadcrumbs = await adminRead('src', 'lib', 'layout', 'breadcrumbs.ts');
const routes = await adminRead('src', 'lib', 'routes', 'admin-routes.ts');

const testResolver = await read(
  'scripts',
  'test-runners',
  'typescript-resolver-loader.mjs'
);

//===================================================================

assert.doesNotMatch(adminLayout, /['"]use client['"]/);
assert.match(adminLayout, /AdminProtectedRoute/);
assert.match(adminLayout, /AdminShell/);

assert.match(
  adminLayout,
  /<AdminProtectedRoute>[\s\S]*<AdminShell>\{children\}<\/AdminShell>[\s\S]*<\/AdminProtectedRoute>/
);

assert.match(shell, /^\s*['"]use client['"];?/);
assert.match(shell, /getAdminBreadcrumbsByPathname/);
assert.match(shell, /<AdminSidebar/);
assert.match(shell, /<AdminHeader/);
assert.match(shell, /getAdminNavigationForAccess/);

assert.doesNotMatch(
  shell,
  /\bfetch\s*\(|localApiRequest|['\"]Authorization['\"]|accessToken|refreshToken|getDashboard|getOrders|getPharmacies|getReviews|getEmployees/
);

assert.doesNotMatch(
  shell,
  /canAccessAdminPrivateRoutes|user\.role|user\.status/
);

//===================================================================

for (const sharedName of [
  'CabinetTopBar',
  'FullscreenButton',
  'UserDropdown',
]) {
  assert.match(header, new RegExp(`\\b${sharedName}\\b`));
}

assert.match(header, /@e-pharmacy\/ui\/cabinet/);
assert.match(header, /UserBadge/);
assert.match(header, /useAuth/);
assert.match(header, /useAdminLogoutController/);
assert.match(header, /getClientAppDestination/);
assert.match(header, /AdminMobileMenu/);
assert.match(header, /triggerLabel=['"]Open admin account menu['"]/);

assert.doesNotMatch(
  header,
  /requestFullscreen|exitFullscreen|fullscreenchange|useOutsidePointerDown|document\.addEventListener\(['"](?:mousedown|pointerdown|keydown)['"]/
);

assert.doesNotMatch(header, /\bfetch\s*\(|localApiRequest/);
assert.doesNotMatch(header, /NEXT_PUBLIC_CLIENT_APP_URL/);

//===================================================================

assert.match(sidebar, /CabinetSidebar/);
assert.match(sidebar, /items=\{items\}/);
assert.match(sidebar, /activePath=\{pathname\}/);
assert.doesNotMatch(sidebar, /PHARMACY_NAVIGATION|PharmacySidebar/);

assert.match(mobile, /SideMenu/);
assert.match(mobile, /items=\{items\}/);
assert.match(mobile, /onNavigate=\{onClose\}/);
assert.match(mobile, /MobileOffcanvasBase/);
assert.match(mobile, /UserBadge/);
assert.match(mobile, /LogoutButton/);
assert.doesNotMatch(mobile, /PHARMACY_NAVIGATION|PharmacyMobileMenu/);

//===================================================================

for (const label of [
  'Dashboard',
  'Pharmacy Owners',
  'Pharmacies',
  'Products',
  'Product Requests',
  'Clients',
  'Orders',
  'Reviews',
  'Pharmacy reviews',
  'Product reviews',
  'Settings',
  'Employees',
  'Positions',
  'Site pages',
  'Product categories',
]) {
  assert.match(
    navigation,
    new RegExp(
      `label:\\s*['"]${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`
    )
  );
}

assert.match(
  navigation,
  /type:\s*['"]group['"][\s\S]*label:\s*['"]Reviews['"]/
);

assert.match(
  navigation,
  /type:\s*['"]group['"][\s\S]*label:\s*['"]Settings['"]/
);

assert.doesNotMatch(navigation, /label:\s*['"]Roles['"]/);

for (const routeName of [
  'DASHBOARD',
  'PHARMACY_OWNERS',
  'PHARMACIES',
  'PRODUCTS',
  'PRODUCT_REQUESTS',
  'CLIENTS',
  'ORDERS',
  'REVIEWS_PHARMACIES',
  'REVIEWS_PRODUCTS',
  'SETTINGS_EMPLOYEES',
  'SETTINGS_POSITIONS',
  'SETTINGS_SITE_PAGES',
  'SETTINGS_PRODUCT_CATEGORIES',
]) {
  assert.match(navigation, new RegExp(`ADMIN_ROUTES\\.${routeName}`));
  assert.match(routes, new RegExp(`${routeName}:`));
}

assert.match(breadcrumbs, /getAdminBreadcrumbsByPathname/);
assert.match(breadcrumbs, /ADMIN_ROUTES/);
assert.doesNotMatch(breadcrumbs, /useState|selected|activeItem/);

assert.match(
  testResolver,
  /client\|pharmacy\|admin/,
  'TypeScript test resolver must support the admin @/ alias'
);

//===================================================================

// Stage 14 now owns a real pharmacy registry; it is not a Stage 7 placeholder.
const registryPage = await read(
  'apps',
  'admin',
  'src',
  'app',
  'admin',
  'pharmacies',
  'page.tsx'
);

assert.match(registryPage, /AdminPermissionGate/);
assert.match(registryPage, /ADMIN_PERMISSIONS\.pharmacies\.view/);

const requestsPage = await read(
  'apps',
  'admin',
  'src',
  'app',
  'admin',
  'product-requests',
  'page.tsx'
);

assert.match(requestsPage, /AdminPermissionGate/);
assert.match(requestsPage, /ADMIN_PERMISSIONS\.productRequests\.view/);

//===================================================================

// Stage 15.9 owns a functional, permission-gated Products registry.
for (const suffix of [['page.tsx'], ['[...filters]', 'page.tsx']]) {
  const productsPage = await read(
    'apps',
    'admin',
    'src',
    'app',
    'admin',
    'products',
    ...suffix
  );

  assert.match(productsPage, /AdminPermissionGate/);
  assert.match(productsPage, /ADMIN_PERMISSIONS\.products\.view/);
  assert.match(productsPage, /AdminProductsList/);
}

//===================================================================

// Final Stage 15 acceptance explicitly permits an empty Dashboard route.
// Its shared header and lack of data loading are checked by check-admin-app-shell.
assert.equal(
  await exists('apps', 'admin', 'src', 'app', 'admin', 'dashboard', 'page.tsx'),
  true,
  'Admin Dashboard route must exist'
);

assert.equal(
  await exists('apps', 'admin', 'src', 'app', 'admin', 'clients', 'page.tsx'),
  true,
  'Admin Clients route must exist'
);

//===================================================================

const adminOrdersPage = await read(
  'apps',
  'admin',
  'src',
  'app',
  'admin',
  'orders',
  '[[...filters]]',
  'page.tsx'
);

assert.match(adminOrdersPage, /AdminPermissionGate/);
assert.match(adminOrdersPage, /ADMIN_PERMISSIONS\.orders\.view/);
assert.match(adminOrdersPage, /AdminOrdersPageContent/);
assert.match(adminOrdersPage, /resolveAdminOrdersPath/);
assert.match(adminOrdersPage, /notFound\(\)/);
assert.match(adminOrdersPage, /redirect\(resolved\.canonicalPath\)/);

const legacyOrderHistory = await read(
  'apps',
  'admin',
  'src',
  'app',
  'admin',
  'orders',
  '[orderId]',
  'history',
  '[[...filters]]',
  'page.tsx'
);

//===================================================================

// The legacy route redirects only; authorization is on the single canonical
// detail surface and its independently permissioned audit endpoints.
assert.match(
  legacyOrderHistory,
  /resolveAdminOrderLegacyHistoryPath\(orderId, filters\)/
);

assert.match(legacyOrderHistory, /redirect\(canonical\)/);
assert.doesNotMatch(legacyOrderHistory, /<ActivityHistory|fetch\(/);

const orderDetailPage = await read(
  'apps',
  'admin',
  'src',
  'app',
  'admin',
  'orders',
  'details',
  '[orderSegment]',
  '[[...tab]]',
  'page.tsx'
);

assert.match(
  orderDetailPage,
  /<AdminPermissionGate permission=\{ADMIN_PERMISSIONS\.orders\.view\}>/
);

const orderDetailsContent = await read(
  'apps',
  'admin',
  'src',
  'components',
  'orders',
  'AdminOrderDetailsPageContent',
  'AdminOrderDetailsPageContent.tsx'
);

assert.match(
  orderDetailsContent,
  /canAdmin\(access, ADMIN_PERMISSIONS\.orders\.view\)\s*&&\s*canAdmin\(access, ADMIN_PERMISSIONS\.audit\.view\)/
);

assert.match(orderDetailsContent, /activeTab === 'history' && canViewHistory/);

assert.match(
  orderDetailsContent,
  /<ActivityHistory[\s\S]*?scopeOrderId=\{orderId\}/
);

//===================================================================

for (const futurePage of [
  ['reviews', 'pharmacies', 'page.tsx'],
  ['reviews', 'products', 'page.tsx'],
  ['settings', 'employees', 'page.tsx'],
  ['settings', 'site-pages', 'page.tsx'],
]) {
  assert.equal(
    await exists('apps', 'admin', 'src', 'app', 'admin', ...futurePage),

    false,
    `Stage 7 must not create placeholder page ${futurePage.join('/')}`
  );
}

//===================================================================

const rootPackage = JSON.parse(await read('package.json'));
const stage7Check = 'pnpm check:admin-shell';

assert.equal(
  rootPackage.scripts['check:admin-shell'],
  'node scripts/checks/admin/check-admin-shell.mjs'
);

for (const scriptName of ['check:source:admin']) {
  const steps = rootPackage.scripts[scriptName].split(/\s*&&\s*/);

  assert.equal(
    steps.filter((step) => step === stage7Check).length,
    1,
    `${stage7Check} must run exactly once in ${scriptName}`
  );

  assert.ok(
    steps.indexOf(stage7Check) >
      steps.indexOf('pnpm check:admin-protected-route'),
    `${stage7Check} must follow the protected-route contract`
  );
}

//===================================================================

assert.ok(
  rootPackage.scripts['check:source:admin']
    .split(/\s*&&\s*/)
    .indexOf(stage7Check) <
    rootPackage.scripts['check:source:admin']
      .split(/\s*&&\s*/)
      .indexOf('pnpm --filter @e-pharmacy/admin lint')
);

//===================================================================

console.log('Admin Stage 7 shell structural check passed.');
