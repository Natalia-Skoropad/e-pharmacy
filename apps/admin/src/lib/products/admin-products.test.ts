import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

import { isISODateTimeString } from '@e-pharmacy/validation/dates';
import { PRODUCT_REQUEST_INITIAL_VALUES } from '@e-pharmacy/validation/product-requests';
import { normalizeAdminProductDraft } from '@e-pharmacy/validation/products';

import { parseAdminProductDetail } from '@e-pharmacy/api-client/response';

import {
  productEditorValues,
  publishedEditorValues,
  mergeProductEditorChanges,
  productPublicationChanges,
  productSourceValues,
  productSourceCreatePayload,
  sourceDocumentIndex,
  productUpdateForm,
  validateProductEdit,
} from './admin-product-editor';

import {
  getProductStatusActions,
  productActivationProblems,
  productDeactivationProblems,
} from './admin-product-status';

import {
  getAdminProductThumbnail,
  getAdminProductDisplayImage,
} from './admin-product-image';

import {
  adminProductQuery,
  adminScopedProductQuery,
  buildAdminScopedProductsPath,
  parseAdminScopedProductsPath,
  buildAdminProductsPath,
  countProductFilters,
  DEFAULT_PRODUCT_FILTERS,
  DEFAULT_PRODUCT_PAGINATION,
  isAdminProductsFilterRoute,
  parseAdminProductsPath,
  resolveAdminProductDetailRoute,
  buildAdminProductDetailPath,
  buildAdminProductSalesPath,
  buildAdminProductPharmaciesPath,
  buildAdminProductClientsPath,
  parseAdminProductClientsPath,
  countAdminProductClientFilters,
  DEFAULT_ADMIN_PRODUCT_CLIENTS_ROUTE,
  parseAdminProductPharmaciesPath,
  DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,
  countAdminProductPharmacyFilters,
  parseAdminProductSalesPath,
  isAdminProductInternalPath,
  isAdminProductSameTabPath,
} from './admin-products-paths';

//===============================================================

const root = '/admin/products';

//===============================================================

const productId = '507f1f77bcf86cd799439011';
const categoryId = '507f1f77bcf86cd799439012';
const pharmacyId = '507f1f77bcf86cd799439013';

//===============================================================

const segments = (path: string) =>
  path.slice(root.length).split('/').filter(Boolean);

//===============================================================

test('Admin Products canonical URL round-trips all filters and pagination', () => {
  const path = `${root}/owner-id-${categoryId}/pharmacy-id-${pharmacyId}/product-id-${productId}/category-medical_devices/status-blocked/rating-4-5/created-from-2026-01-01/created-to-2026-02-01/page-3/per-page-50`;
  const { filters, pagination } = parseAdminProductsPath(segments(path));

  assert.equal(buildAdminProductsPath(filters, pagination), path);
  assert.equal(countProductFilters(filters), 7);

  assert.deepEqual(adminProductQuery(filters, pagination), {
    productId,
    categorySlug: 'medical_devices',
    ownerId: categoryId,
    pharmacyId,
    status: 'blocked',
    rating: '4-5',
    createdFrom: '2026-01-01',
    createdTo: '2026-02-01',
    page: 3,
    perPage: 50,
  });
});

//===============================================================

test('Admin Products defaults and invalid filters normalize without confusing future detail and create paths', () => {
  assert.deepEqual(parseAdminProductsPath([]), {
    filters: DEFAULT_PRODUCT_FILTERS,
    pagination: DEFAULT_PRODUCT_PAGINATION,
  });

  assert.equal(buildAdminProductsPath(DEFAULT_PRODUCT_FILTERS), root);

  for (const route of [[productId], ['new'], [productId, 'product-data']])
    assert.equal(isAdminProductsFilterRoute(route), false);

  const parsed = parseAdminProductsPath([
    'product-id-invalid',
    'status-draft',
    'category-id-xxx',
    'pharmacy-id-bad',
    'page-1000001',
    'per-page-101',
    'created-from-2026-04-01',
    'created-to-2026-03-01',
    'updated-from-2026-02-30',
  ]);

  assert.equal(buildAdminProductsPath(parsed.filters, parsed.pagination), root);
  assert.equal(countProductFilters(parsed.filters), 0);
});

//===============================================================

test('Admin Products uses real dates, partial ranges, bounded page sizes and case-normalized IDs', () => {
  const parsed = parseAdminProductsPath([
    `product-id-${productId.toUpperCase()}`,
    'page-1',
    'per-page-10',
    'created-to-2026-02-28',
    'updated-to-2026-02-28',
    'added-to-pharmacies-added',
    `category-id-${categoryId}`,
  ]);

  assert.equal(
    buildAdminProductsPath(parsed.filters, parsed.pagination),
    `${root}/product-id-${productId}/created-to-2026-02-28`
  );

  assert.equal(
    adminProductQuery(parsed.filters, parsed.pagination).createdFrom,
    undefined
  );

  assert.equal(parsed.pagination.perPage, 20);

  assert.equal(
    parseAdminProductsPath(['category-medical-devices']).filters.category,
    'medical_devices'
  );

  assert.equal(parseAdminProductsPath(['rating-9-10']).filters.rating, 'all');

  for (const perPage of [20, 50, 100])
    assert.equal(
      parseAdminProductsPath([`per-page-${perPage}`]).pagination.perPage,
      perPage
    );
});

//===============================================================

test('Admin Products registry protects the routes and pharmacy scope, separates statistics and options, and links to real detail routes', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [
    page,
    filteredPage,
    list,
    search,
    table,
    ownerSearch,
    pharmacySearch,
    drawer,
  ] = await Promise.all([
    read('../../app/admin/products/page.tsx'),
    read('../../app/admin/products/[...filters]/page.tsx'),
    read('../../components/products/AdminProductsList.tsx'),
    read('../../components/products/AdminProductSearch.tsx'),
    read('../../components/products/AdminProductsTable.tsx'),

    read(
      '../../components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch.tsx'
    ),

    read('../../components/pharmacies/PharmacySearch/PharmacySearch.tsx'),
    read('../../components/products/AdminProductsFiltersDrawer.tsx'),
  ]);

  for (const route of [page, filteredPage])
    assert.match(route, /permission=\{ADMIN_PERMISSIONS\.products\.view\}/);

  assert.match(
    filteredPage,
    /if\s*\(!isAdminProductsFilterRoute\(segments\)\)\s*notFound\(\)/
  );

  assert.match(list, /if\s*\(forbiddenScope\)\s*return/);
  assert.match(list, /useScopedAdminProductStatistics\(/);
  assert.doesNotMatch(list, /getAdminProductStatistics\(/);
  assert.match(list, /getAdminProducts\(params,/);
  assert.match(list, /getAdminProductCategoryOptions\(categoryScope,/);
  assert.match(list, /<PharmacyOwnerSearch[\s\S]*<PharmacySearch/);

  // Unique component identities prevent duplicated selects when both scope IDs are empty.
  assert.match(list, /key=\{`owner-search:\$\{filters\.pharmacyId\}`\}/);
  assert.match(list, /key=\{`pharmacy-search:\$\{filters\.ownerId\}`\}/);
  assert.match(list, /requireOwnerForPharmacy/);
  assert.match(ownerSearch, /requireOwnerForPharmacy\s*\?\s*\[/);

  assert.match(
    ownerSearch,
    /Pharmacy search is disabled until you select a pharmacy owner/
  );

  const entitySearch = await read('../search/use-admin-entity-search.ts');

  assert.match(
    pharmacySearch,
    /useAdminEntitySearch\(\{[\s\S]*?disabled: isDisabled/
  );

  assert.match(entitySearch, /if \(disabled \|\| !queryReady\) return/);

  assert.match(
    entitySearch,
    /if \(disabled \|\| !value \|\| selected\) return/
  );

  assert.match(list, /disabled=\{!mayViewOwners\s*\|\|\s*!filters\.ownerId\}/);

  // Owner changes clear only the dependent pharmacy, retaining product selection.
  assert.match(
    list,
    /changeFilters\(\s*\{\s*\.\.\.filters,\s*ownerId,\s*pharmacyId:\s*''\s*,?\s*\}\s*\)/
  );

  assert.match(
    list,
    /if\s*\(mayViewOwners\s*&&\s*filters\.ownerId\)\s*\{?\s*changeFilters\(\s*\{\s*\.\.\.filters,\s*pharmacyId\s*,?\s*\}\s*\)/
  );

  assert.match(
    list,
    /getAdminPharmacyRegistryOwnerOptions\(\s*\{\s*\.\.\.params,\s*pharmacyId:\s*selectedPharmacyId\s*,?\s*\}/
  );

  assert.match(
    list,
    /<PharmacySearch[\s\S]*?ownerId=\{filters\.ownerId\s*\|\|\s*undefined\}/
  );

  assert.match(
    drawer,
    /onReset=\{\(\)\s*=>\s*\{\s*changeFilters\(DEFAULT_PRODUCT_FILTERS\)/
  );

  const ownerOnly = parseAdminProductsPath([`owner-id-${categoryId}`]).filters;

  assert.equal(countProductFilters(ownerOnly), 1);

  const orphan = parseAdminProductsPath([
    `pharmacy-id-${pharmacyId}`,
    `product-id-${productId}`,
    'page-2',
  ]);

  assert.equal(orphan.filters.pharmacyId, '');
  assert.equal(orphan.pagination.page, 1);

  assert.equal(
    buildAdminProductsPath(orphan.filters, orphan.pagination),
    `${root}/product-id-${productId}`
  );

  assert.equal(
    adminProductQuery(
      { ...DEFAULT_PRODUCT_FILTERS, pharmacyId },
      DEFAULT_PRODUCT_PAGINATION
    ).pharmacyId,
    undefined
  );

  assert.match(
    search,
    /getAdminProductOptions\(\s*\{\s*\.\.\.fixedScope,\s*productId:\s*value,\s*page:\s*1,\s*perPage:\s*1,?\s*\}/
  );

  assert.doesNotMatch(list, /Loading product categories/);

  assert.match(
    list,
    /!forbiddenScope\s*&&\s*categories\?\.key\s*===\s*categoryKey\s*&&\s*!directory/
  );

  assert.match(list, /StatsLoadingSkeleton\s+count=\{statusCards.length\}/);

  assert.match(
    list,
    /STAT_CARDS\.filter\(\s*\(\{ status \}\) => !scoped \|\| status !== 'new'\s*\)/
  );

  assert.match(list, /<AdminProductsFiltersDrawer\s+scoped=\{scoped\}/);

  assert.match(
    table,
    /singlePharmacy && !row\.scopeInventory\.pharmaciesCount/
  );

  const scopedNew = parseAdminProductsPath([
    `owner-id-${categoryId}`,
    `product-id-${productId}`,
    'status-new',
    'page-2',
  ]);

  assert.equal(scopedNew.filters.status, 'all');
  assert.equal(scopedNew.filters.productId, productId);
  assert.equal(scopedNew.pagination.page, 1);

  assert.equal(
    adminProductQuery(scopedNew.filters, scopedNew.pagination).status,
    undefined
  );

  assert.equal(
    buildAdminProductsPath({ ...scopedNew.filters, status: 'new' }),
    `/admin/products/owner-id-${categoryId}/product-id-${productId}`
  );

  assert.equal(parseAdminProductsPath(['status-new']).filters.status, 'new');
  assert.match(list, /window\.history\.replaceState/);
  assert.match(list, /window\.history\.pushState/);
  assert.match(search, /getAdminProductOptions\(/);
  assert.match(search, /PAGE_SIZE\s*=\s*50/);
  assert.match(search, /controller\.abort\(\)/);
  assert.doesNotMatch(table, /skeletonRows=/);
  assert.doesNotMatch(table, /key:\s*'(updatedAt|ownersCount|requestsCount)'/);

  assert.match(
    table,
    /key:\s*'price'[\s\S]*?key:\s*'rating'[\s\S]*?key:\s*'status'/
  );

  assert.match(table, /singlePharmacy\s*\?\s*'Current'\s*:\s*'Average'/);

  assert.match(
    drawer,
    /<DateFilter[\s\S]*?id="products-created-date"[\s\S]*?id="products-category"[\s\S]*?id="products-rating"/
  );

  assert.doesNotMatch(drawer, /id="products-(updated-date|added)"/);
  assert.match(list, /<AdminProductsFiltersDrawer/);
  assert.match(list, /className=\{css.createButton\}/);

  assert.equal(
    (table.match(/href=\{buildAdminProductDetailPath\(row\.id\)\}/g) ?? [])
      .length,
    3
  );

  assert.match(
    filteredPage,
    /<AdminProductDetails[\s\S]*productId=\{detail.id\}/
  );
});

//===============================================================

test('New product thumbnails use protected product routes, never raw GridFS IDs', () => {
  const product = {
    id: productId,
    name: 'Draft',
    article: null,
    category: null,
    status: 'new' as const,
    imageUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  assert.equal(getAdminProductThumbnail(product), undefined);

  assert.equal(
    getAdminProductThumbnail({ ...product, privatePhotoAvailable: true }),
    `/api/admin/products/${productId}/photo/thumb`
  );

  assert.equal(
    getAdminProductThumbnail({
      ...product,
      privatePhotoAvailable: true,
      id: 'invalid',
    }),
    undefined
  );

  assert.equal(
    getAdminProductThumbnail({
      ...product,
      status: 'active',
      imageUrl: '/api/media/507f1f77bcf86cd799439014/large',
    }),
    '/api/media/507f1f77bcf86cd799439014/large'
  );
});

//===================================================================

test('Products statistics and the New navigation badge share one authorized, cancellable provider', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [layout, provider, list, desktop, mobile, badge, styles, api] =
    await Promise.all([
      read('../../app/admin/layout.tsx'),
      read('../../providers/AdminProductStatisticsProvider.tsx'),
      read('../../components/products/AdminProductsList.tsx'),
      read('../../components/layout/AdminSidebar/AdminSidebar.tsx'),
      read('../../components/layout/AdminMobileMenu/AdminMobileMenu.tsx'),

      read(
        '../../components/layout/ProductNavigationBadge/ProductNavigationBadge.tsx'
      ),

      read(
        '../../components/layout/PharmacyNavigationBadges/PharmacyNavigationBadges.module.css'
      ),

      read('../api/browser/admin-products.api.ts'),
    ]);

  assert.match(
    layout,
    /<AdminAuthorizationProvider>[\s\S]*<AdminProductStatisticsProvider>[\s\S]*<AdminShell>/
  );

  assert.match(
    provider,
    /canAdmin\(access, ADMIN_PERMISSIONS\.products\.view\)/
  );

  assert.match(
    provider,
    /const userId = canView \?\s*\(?user\?\.id \?\? null\)?\s*: null/
  );

  assert.match(
    provider,
    /<ProductStatisticsScope key=\{userId \?\? 'unavailable'\} userId=\{userId\}/
  );

  assert.match(provider, /if \(!userId\) return/);

  assert.match(
    provider,
    /getAdminProductStatistics\(\{\s*signal: controller\.signal,?\s*\}\)/
  );

  assert.equal(
    (provider.match(/getAdminProductStatistics\(/g) ?? []).length,
    2
  );

  assert.match(
    provider,
    /controller\.signal\.aborted \|\| currentVersion !== version/
  );

  assert.match(provider, /active\?\.abort\(\)/);
  assert.match(provider, /setSnapshot\(\{ statistics: null \}\)/);

  assert.match(
    provider,
    /statistics: userId \?\s*\(?snapshot\?\.statistics \?\? null\)?\s*: null/
  );

  assert.match(
    provider,
    /subscribeToProductNavigationRefresh\(\(\) => \{\s*setSnapshot\(null\);\s*void refresh\(\)/
  );

  assert.match(provider, /window\.addEventListener\('focus', onFocus\)/);
  assert.match(provider, /unsubscribe\(\)/);
  assert.match(provider, /window\.removeEventListener\('focus', onFocus\)/);
  assert.match(list, /useScopedAdminProductStatistics\(/);
  assert.match(list, /onRetry=\{retryStatistics\}/);
  assert.doesNotMatch(list, /getAdminProductStatistics\(/);

  for (const menu of [desktop, mobile]) {
    assert.match(menu, /item\.href === ADMIN_ROUTES\.PRODUCTS/);
    assert.match(menu, /useAdminProductStatistics\(\)/);
    assert.match(menu, /newProductCount = statistics\?\.new \?\? null/);
    assert.doesNotMatch(menu, /getAdminProductStatistics\(/);
  }

  assert.match(
    desktop,
    /<ProductNavigationBadge\s+count=\{newProductCount\}\s+collapsed=\{isCollapsed\}/
  );

  assert.match(mobile, /<ProductNavigationBadge\s+count=\{newProductCount\}/);
  assert.match(mobile, /if \(isOpen\) requestProductNavigationRefresh\(\)/);
  assert.match(badge, /if \(count === null \|\| count <= 0\) return null/);
  assert.match(badge, /count > 99 \? '99\+' : count/);
  assert.match(badge, /\$\{count\} new products/);
  assert.match(badge, /css\.collapsedBadges/);
  assert.match(badge, /css\.dot.*css\.new/);
  assert.match(styles, /\.new\s*\{\s*background-color: var\(--color-info\)/);
  assert.match(styles, /\.collapsedBadges\s*\{[^}]*left: 50%/);

  for (const name of ['createAdminProductDraft', 'updateAdminProductStatus']) {
    const mutation = api
      .split(`export async function ${name}(`)[1]
      ?.split(
        '//==================================================================='
      )[0];

    assert.ok(mutation);

    assert.match(
      mutation,
      /const result = parseApiResponseData\([\s\S]*await localApiRequest\([\s\S]*requestProductNavigationRefresh\(\);[\s\S]*return result;/
    );
  }

  assert.match(
    api,
    /if \(payload\.action === 'activate'\) requestProductRequestNavigationRefresh\(\)/
  );

  const deletion = api
    .split('export async function deleteAdminProductDraft(')[1]
    ?.split(
      '//==================================================================='
    )[0];

  assert.ok(deletion);

  assert.match(
    deletion,
    /appendQueryParams\(adminApiRoutes\.products\.details\(id\), \{\s*expectedRevision,?\s*\}\)/
  );

  assert.match(
    deletion,
    /await localApiRequest\(path, \{[\s\S]*method: 'DELETE',[\s\S]*responseType: 'no-content',[\s\S]*\}\);\s*requestProductNavigationRefresh\(\)/
  );
});

//===================================================================

test('Products navigation refresh is isolated from request counters and releases listeners', async () => {
  const {
    requestProductNavigationRefresh,
    subscribeToProductNavigationRefresh,
  } = await import('./product-navigation-refresh');

  const {
    requestProductRequestNavigationRefresh,
    subscribeToProductRequestNavigationRefresh,
  } = await import('../product-requests/product-request-navigation-refresh');

  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: new EventTarget(),
  });

  try {
    let products = 0;
    let requests = 0;

    const stopProducts = subscribeToProductNavigationRefresh(() => {
      products += 1;
    });

    const stopRequests = subscribeToProductRequestNavigationRefresh(() => {
      requests += 1;
    });

    requestProductNavigationRefresh();
    assert.deepEqual([products, requests], [1, 0]);
    requestProductRequestNavigationRefresh();
    assert.deepEqual([products, requests], [1, 1]);
    stopProducts();
    requestProductNavigationRefresh();
    assert.deepEqual([products, requests], [1, 1]);
    stopRequests();
    requestProductRequestNavigationRefresh();
    assert.deepEqual([products, requests], [1, 1]);
  } finally {
    if (previousWindow)
      Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

//===================================================================

test('Create Product page uses the protected shared draft editor and a real post-save destination', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [route, editor, list, api, guard, panels] = await Promise.all([
    read('../../app/admin/products/new/page.tsx'),
    read('../../components/products/AdminCreateProduct.tsx'),
    read('../../components/products/AdminProductsList.tsx'),
    read('../api/browser/admin-products.api.ts'),

    read('../../../../../packages/hooks/src/dom/useUnsavedEditorNavigation.ts'),

    read(
      '../../../../../packages/ui/src/product-editor/ProductEditorPanels.tsx'
    ),
  ]);

  assert.match(route, /permission=\{ADMIN_PERMISSIONS\.products\.view\}/);
  assert.match(route, /permission=\{ADMIN_PERMISSIONS\.products\.create\}/);

  assert.match(
    route,
    /permission=\{ADMIN_PERMISSIONS\.productRequests\.view\}/
  );

  assert.match(
    route,
    /permission=\{ADMIN_PERMISSIONS\.productRequests\.moderate\}/
  );

  assert.match(
    route,
    /typeof source !== 'string' \|\| !isValidObjectId\(source\)/
  );

  assert.match(
    list,
    /mayCreate\s*&&\s*\([\s\S]*?<LinkButton[\s\S]*?href=\{`\$\{ADMIN_ROUTES\.PRODUCTS\}\/new`\}/
  );

  assert.doesNotMatch(list, /Product creation is not available yet/);
  assert.match(editor, /<ProductEditorPanels\s+variant="product"/);
  assert.match(editor, /productEditorLayout\.editorCard/);

  // Request loading uses the same full create editor shell, never an isolated
  // heading or a temporary empty editor that can create an unrelated draft.
  assert.match(
    editor,
    /if \(!current\)\s*return <AdminProductEditor[^>]*sourceLoading/
  );

  assert.match(editor, /const canSave =\s*!sourceLoading &&/);

  const errorBranch = editor
    .split('title="Source request unavailable"')[1]
    ?.split('</section>')[0];

  assert.ok(errorBranch);
  assert.doesNotMatch(errorBranch, /Back to product request/);

  assert.match(
    editor,
    /sourceLoading \|\| reloadState === 'loading'[\s\S]*?<ProductSectionState/
  );

  assert.doesNotMatch(
    editor,
    /Loading source request|Based on product request|Open source request/
  );

  assert.match(
    editor,
    /source\?\.values\.customCategory[\s\S]*?!values\.categoryId/
  );

  const createTabs = editor.split('const tabs:')[1]?.split('];')[0];

  assert.ok(createTabs);

  assert.deepEqual(
    Array.from(createTabs.matchAll(/value: '([^']+)'/g), (match) => match[1]),
    ['product-data', 'characteristics', 'full-description', 'documents']
  );

  // Detail-only tabs must never enter the create editor state, including
  // any tabs introduced by future detail sections.
  assert.match(editor, /if \(!isDetail\) return tabs;/);

  assert.match(
    editor,
    /const createTabItem = tabs\.find\(\(item\) => item\.value === value\);\s*if \(createTabItem\) setCreateTab\(createTabItem\.value\);/
  );

  assert.match(editor, /validateAdminProductForm\(values, 'draft', context\)/);

  assert.match(
    editor,
    /!canSave \|\| saveOperation\.current \|\| fileOperation\.current/
  );

  assert.match(
    editor,
    /createAdminProductDraft\(\s*source\s*\? productSourceCreatePayload\([\s\S]*?\)\s*:\s*\{ form \},\s*\{\s*signal: controller\.signal\s*,?\s*\}\s*,?\s*\)/
  );

  assert.match(
    editor,
    /router\.replace\(buildAdminProductDetailPath\(result\.id\)\)/
  );

  assert.match(editor, /setUnknownOutcome\(true\)/);
  assert.match(editor, /!unknownOutcome/);

  assert.match(
    editor,
    /useUnsavedEditorNavigation\(dirty, pathname, isInternalPath\)/
  );

  assert.match(editor, /Leave product editor\?/);
  assert.match(editor, /allowNavigationRef\.current = true/);
  assert.match(guard, /window\.addEventListener\('beforeunload'/);
  assert.match(guard, /window\.addEventListener\('popstate'/);
  assert.match(editor, /readFileAsDataUrl\(normalized, controller\.signal\)/);
  assert.doesNotMatch(editor, /uploadManagedPhoto|\/api\/media/);

  assert.match(
    panels,
    /if \(!isRequest\) return validateProductRequestImageFile\(file\)/
  );

  assert.match(editor, /uploadAdminProductDocument\(/);

  assert.match(
    editor,
    /documents\.every\(\s*\(file\) =>\s*Boolean\(file\.documentId\) \|\| getSourceIndex\(file\) !== undefined\s*\)/
  );

  assert.match(api, /adminApiRoutes\.products\.uploadDocument/);
  assert.match(api, /!isValidObjectId\(documentId\)/);
  assert.match(api, /size !== payload\.size/);
});

//===============================================================

test('Product detail URLs distinguish all twelve tabs from filters and creation', () => {
  for (const tab of [
    'details',
    'product-data',
    'characteristics',
    'full-description',
    'documents',
    'statistics',
    'pharmacies',
    'clients',
    'related-orders',
    'reviews',
    'comments',
    'activity',
  ] as const) {
    const path = buildAdminProductDetailPath(productId, tab);

    assert.deepEqual(resolveAdminProductDetailRoute(segments(path)), {
      id: productId,
      tab,
    });

    assert.equal(isAdminProductsFilterRoute(segments(path)), false);
  }

  const related = [
    productId,
    'related-orders',
    `owner-id-${categoryId}`,
    `pharmacy-id-${pharmacyId}`,
    'per-page-50',
    'page-2',
  ];

  assert.deepEqual(resolveAdminProductDetailRoute(related), {
    id: productId,
    tab: 'related-orders',
  });

  assert.equal(
    isAdminProductSameTabPath(
      productId,
      'related-orders',
      `${root}/${related.join('/')}`
    ),
    true
  );

  assert.equal(
    resolveAdminProductDetailRoute([
      productId,
      'related-orders',
      `pharmacy-id-${pharmacyId}`,
    ]),
    null
  );

  assert.equal(resolveAdminProductDetailRoute([...related, 'page-3']), null);

  assert.equal(
    resolveAdminProductDetailRoute([...related, `product-id-${categoryId}`]),
    null
  );

  assert.equal(resolveAdminProductDetailRoute(['new']), null);
  assert.equal(resolveAdminProductDetailRoute([productId, 'bad']), null);

  assert.equal(
    resolveAdminProductDetailRoute([productId, 'documents', 'extra']),
    null
  );

  assert.equal(
    isAdminProductInternalPath(
      productId,
      `${root}/${productId}/documents?view=1#files`
    ),
    true
  );

  assert.equal(
    isAdminProductInternalPath(productId, `${root}/${productId}`),
    true
  );

  assert.equal(
    isAdminProductInternalPath(productId, `${root}/${categoryId}/documents`),
    false
  );

  assert.equal(
    isAdminProductInternalPath(productId, `${root}/product-id-${productId}`),
    false
  );

  assert.equal(
    isAdminProductInternalPath(productId, `${root}/${productId}/bad`),
    false
  );

  assert.equal(
    isAdminProductInternalPath(undefined, `${root}/${productId}`),
    false
  );
});

//===============================================================

test('Product details use revision-checked PATCH, retain stored media, support read-only, and reload saved data', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [editor, resource, api, guard] = await Promise.all([
    read('../../components/products/AdminCreateProduct.tsx'),
    read('../../components/products/AdminProductDetails.tsx'),
    read('../api/browser/admin-products.api.ts'),
    read('../../../../../packages/hooks/src/dom/useUnsavedEditorNavigation.ts'),
  ]);

  assert.match(editor, /expectedRevision: detail.updatedAt/);
  assert.match(editor, /removePhoto: photoRemoved/);

  assert.match(
    editor,
    /image\[0\]\?\.dataUrl\s*\?\s*toProductRequestFileMetadata/
  );

  assert.match(editor, /!detail \|\| documentsChanged/);
  assert.match(editor, /canEdit\s*&&\s*\(!detail \|\| changed\)/);
  assert.match(editor, /if \(detail\) onReload\?\.\(\)/);

  assert.match(
    editor,
    /const destination = buildAdminProductDetailPath\(productId, value\)/
  );

  assert.match(
    editor,
    /if \(dirty\) \{\s*setPendingPath\(destination\);\s*return;/
  );

  assert.match(editor, /router\.push\(destination, \{ scroll: false \}\)/);

  assert.match(
    resource,
    /key=\{`\$\{productId\}:\$\{resource\.detail\.updatedAt\}:\$\{resource\.attempt\}:\$\{tab\}`\}/
  );

  assert.match(editor, /else router\.push\(pendingPath, \{ scroll: false \}\)/);
  assert.match(resource, /mayEdit && resource.detail.canEdit/);
  assert.match(resource, /return \(\) => controller.abort\(\)/);

  assert.match(
    api,
    /export async function updateAdminProduct\([\s\S]*method: 'PATCH'/
  );

  assert.match(guard, /isInternalPath\?\.\(destination\)/);
});

//===============================================================

test('Saved product edits preserve untouched legacy strings and explicit file deletion semantics', () => {
  const documentId = '507f1f77bcf86cd799439014';

  const saved = parseAdminProductDetail({
    id: productId,
    name: 'Старий товар',
    article: 'OLD-1',
    category: null,
    categoryId,
    status: 'active',
    imageUrl: null,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    rating: 0,
    reviewsCount: 0,
    pharmaciesCount: 0,
    ownersCount: 0,
    requestsCount: 0,
    stockQuantity: 0,
    reservedQuantity: 0,
    pharmaciesWithStock: 0,
    invalidBalances: 0,
    newOrders: 0,
    inProgressOrders: 0,
    eligibleForDeactivation: true,
    lastSuccessfulOrderAt: null,
    lastAddedToPharmacyAt: null,
    sourceRequestId: null,
    canEdit: true,
    canDelete: false,
    hasDeleteDependencies: false,
    statusActivity: null,
    customCategory: null,
    brand: 'стара марка',
    series: null,
    manufacturer: null,
    releaseForm: null,
    activeIngredients: null,
    activeIngredientCount: null,
    description: 'Старий опис',
    noteForAdmin: 'old note',
    productImage: null,

    additionalFiles: [
      { name: 'info.pdf', type: 'application/pdf', size: 10, documentId },
    ],

    createdBy: null,
    updatedBy: null,
    lastStockMovementAt: null,
    missingActivationFields: [],
  });

  const withPending = parseAdminProductDetail({
    ...saved,
    name: 'Working name',
    brand: 'Working brand',
    hasUnpublishedChanges: true,

    publishedValues: {
      name: saved.name,
      article: saved.article,
      categoryId,
      category: null,
      brand: saved.brand,
      series: null,
      manufacturer: null,
      releaseForm: null,
      activeIngredients: null,
      activeIngredientCount: null,
      description: saved.description,
      productImage: null,
      imageUrl: null,
    },
  });

  assert.equal(
    getAdminProductDisplayImage({
      ...withPending,
      imageUrl: null,

      publishedValues: {
        ...withPending.publishedValues!,
        imageUrl: '/api/media/507f1f77bcf86cd799439014/large',
      },
    }),
    '/api/media/507f1f77bcf86cd799439014/large'
  );

  const baseline = publishedEditorValues(withPending);

  assert.equal(baseline.name, saved.name);

  const merged = mergeProductEditorChanges(
    { ...baseline, releaseForm: 'Tablets' },
    baseline,
    withPending
  );

  assert.equal(merged.name, 'Working name');
  assert.equal(merged.brand, 'Working brand');
  assert.equal(merged.releaseForm, 'Tablets');

  assert.deepEqual(
    productPublicationChanges(withPending).map((change) => change.field),
    ['name', 'brand']
  );

  assert.deepEqual(productPublicationChanges(saved), []);

  const values = { ...productEditorValues(saved), releaseForm: 'Tablets' };

  const errors = validateProductEdit(values, saved, {
    additionalFiles: saved.additionalFiles,
  });

  assert.deepEqual(errors, {});

  const form = productUpdateForm(values, saved, {});

  assert.equal(form.name, saved.name);
  assert.equal(form.brand, saved.brand);
  assert.equal(form.description, saved.description);
  assert.equal(form.noteForAdmin, undefined);
  assert.equal(form.releaseForm, 'Tablets');
  assert.equal(values.noteForAdmin, '');
  assert.equal(form.productImage, undefined);
  assert.equal(form.additionalFiles, undefined);
  assert.equal(form.sourceRequestId, undefined);

  assert.ok(
    validateProductEdit({ ...values, name: 'Новий товар' }, saved, {}).name
  );

  assert.ok(validateProductEdit({ ...values, brand: '' }, saved, {}).brand);

  assert.ok(
    validateProductEdit(values, saved, { additionalFiles: [] }).additionalFiles
  );

  const draft = {
    ...saved,
    status: 'new' as const,
    name: 'New product',
    brand: null,
    description: null,
  };

  assert.deepEqual(
    productUpdateForm(productEditorValues(draft), draft, {
      additionalFiles: [],
    }).additionalFiles,
    []
  );

  const legacyDraft = { ...draft, article: null };
  const legacyValues = productEditorValues(legacyDraft);

  assert.ok(validateProductEdit(legacyValues, legacyDraft, {}).article);

  assert.equal(
    validateProductEdit({ ...legacyValues, article: 'NEW-1' }, legacyDraft, {})
      .article,
    undefined
  );
});

//===============================================================

test('Product status actions use persisted eligibility, independent delete rights, and saved-only activation', () => {
  const revision = '2026-12-03T00:00:00.000Z';
  const photoId = '507f1f77bcf86cd799439014';
  const documentId = '507f1f77bcf86cd799439015';

  const draft = parseAdminProductDetail({
    id: productId,
    name: 'Medical Product',
    article: 'MED-123',
    categoryId,
    category: null,
    status: 'new',
    imageUrl: null,
    createdAt: revision,
    updatedAt: revision,
    rating: 0,
    reviewsCount: 0,
    pharmaciesCount: 0,
    ownersCount: 0,
    requestsCount: 0,
    stockQuantity: 0,
    reservedQuantity: 0,
    pharmaciesWithStock: 0,
    invalidBalances: 0,
    newOrders: 0,
    inProgressOrders: 0,
    eligibleForDeactivation: false,
    lastSuccessfulOrderAt: null,
    lastAddedToPharmacyAt: null,
    sourceRequestId: null,
    canEdit: true,
    canDelete: true,
    hasDeleteDependencies: false,
    statusActivity: null,
    customCategory: null,
    brand: 'Medical',
    series: 'Basic',
    manufacturer: 'Medical Company',
    releaseForm: null,
    activeIngredients: null,
    activeIngredientCount: null,

    description:
      'Medical product specification with information about the product, its materials, packaging and intended use.'.repeat(
        2
      ),

    noteForAdmin: null,

    productImage: {
      name: 'photo.png',
      type: 'image/png',
      size: 100,
      mediaId: photoId,
    },

    additionalFiles: [
      { name: 'info.pdf', type: 'application/pdf', size: 100, documentId },
    ],

    createdBy: null,
    updatedBy: null,
    lastStockMovementAt: null,
    missingActivationFields: [],
  });

  assert.deepEqual(productActivationProblems(draft), []);

  const largeMaster = { ...draft.productImage!, size: 3 * 1024 * 1024 };

  assert.deepEqual(
    productActivationProblems({ ...draft, productImage: largeMaster }),
    []
  );

  assert.ok(
    productActivationProblems({
      ...draft,
      productImage: { ...largeMaster, size: 10 * 1024 * 1024 + 1 },
    }).includes('Product photo')
  );

  assert.equal(
    validateProductEdit(productEditorValues(draft), draft, {
      productImage: largeMaster,
      storedProductImage: true,
    }).productImage,
    undefined
  );

  assert.ok(
    validateProductEdit(productEditorValues(draft), draft, {
      productImage: largeMaster,
    }).productImage
  );

  assert.deepEqual(
    getProductStatusActions(draft, true, true, '').map((v) => [
      v.action,
      v.problems.length,
    ]),

    [
      ['activate', 0],
      ['delete', 0],
    ]
  );

  assert.deepEqual(
    getProductStatusActions(draft, false, true, '').map((v) => v.action),
    ['delete']
  );

  assert.deepEqual(
    getProductStatusActions(
      { ...draft, canDelete: false, canEdit: false },
      true,
      true,
      ''
    ),
    []
  );

  assert.deepEqual(
    getProductStatusActions(draft, true, true, 'Unsaved changes').map(
      (v) => v.problems
    ),

    [['Unsaved changes'], ['Unsaved changes']]
  );

  // A draft can be deleted even when its fields or selected files are invalid
  // or unsaved. Activation still requires saved, valid data.
  for (const problem of ['Unsaved changes', 'File errors']) {
    assert.deepEqual(
      getProductStatusActions(draft, true, true, problem, '').map(
        (choice) => choice.problems
      ),

      [[problem], []]
    );
  }

  assert.deepEqual(
    getProductStatusActions(draft, true, true, 'Busy', 'Busy').map(
      (choice) => choice.problems
    ),

    [['Busy'], ['Busy']]
  );

  assert.deepEqual(
    getProductStatusActions(
      { ...draft, hasDeleteDependencies: true },
      false,
      true,
      ''
    )[0].problems,
    ['This product has dependent business records.']
  );

  assert.ok(
    productActivationProblems({
      ...draft,
      productImage: null,
      missingActivationFields: ['categoryId'],
    }).includes('Active catalog category')
  );

  assert.ok(
    productActivationProblems({ ...draft, brand: 'Марка' }).includes('Brand')
  );

  assert.ok(
    productActivationProblems({ ...draft, additionalFiles: [] }).includes(
      'Documents'
    )
  );

  const active = {
    ...draft,

    status: 'active' as const,
    eligibleForDeactivation: true,
    canDelete: false,
    imageUrl: `/api/media/${photoId}/large`,
  };

  assert.deepEqual(
    getProductStatusActions(active, true, true, '').map((v) => [
      v.action,
      v.problems.length,
    ]),

    [
      ['publish', 1],
      ['deactivate', 0],
    ]
  );

  const pending = { ...active, hasUnpublishedChanges: true };

  assert.deepEqual(
    getProductStatusActions(pending, true, true, '').map((v) => [
      v.action,
      v.problems.length,
    ]),

    [
      ['publish', 0],
      ['deactivate', 0],
    ]
  );

  assert.equal(
    getProductStatusActions(pending, true, true, 'Unsaved changes')[0]
      ?.problems[0],
    'Unsaved changes'
  );

  assert.equal(getProductStatusActions(pending, false, true, '').length, 0);

  const ineligible = {
    ...active,

    eligibleForDeactivation: false,
    stockQuantity: 9,
    reservedQuantity: 2,
    newOrders: 1,
    inProgressOrders: 3,
    invalidBalances: 1,
  };

  assert.deepEqual(productDeactivationProblems(ineligible), [
    'Stock quantity: 9',
    'Reserved quantity: 2',
    'New orders: 1',
    'In progress orders: 3',
    'Invalid stock balances: 1',
  ]);

  assert.ok(
    productDeactivationProblems({ ...active, eligibleForDeactivation: false })
      .length
  );

  const blocked = {
    ...active,

    status: 'blocked' as const,
    eligibleForDeactivation: false,
  };

  assert.deepEqual(
    getProductStatusActions(blocked, true, true, '').map((v) => [
      v.action,
      v.problems.length,
    ]),

    [['reactivate', 0]]
  );

  assert.ok(
    productActivationProblems({ ...blocked, imageUrl: '/old.jpg' }).includes(
      'Product photo'
    )
  );
});

//===============================================================

test('Status mutations use saved revision, prevent repeat operations and keep the navigation predicate compiler-compatible', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [editor, actions, overview, api] = await Promise.all([
    read('../../components/products/AdminCreateProduct.tsx'),
    read('../../components/products/AdminProductStatusActions.tsx'),
    read('../../components/products/AdminProductOverview.tsx'),
    read('../api/browser/admin-products.api.ts'),
  ]);

  assert.doesNotMatch(editor, /const isInternalPath\s*=\s*useCallback/);

  assert.match(
    editor,
    /isAdminProductSameTabPath\(productId, tab, destination\)/
  );

  assert.match(
    editor,
    /runStatusAction[\s\S]*?saveOperation\.current \|\| fileOperation\.current/
  );

  assert.match(editor, /deleteAdminProductDraft\(detail.id, detail.updatedAt/);

  // The UI must trust the server's real dependency state, not comment counts.
  assert.doesNotMatch(
    editor,
    /commentsTotal|commentDependencyCheck|statusDetail|hasDeleteDependencies\s*:/
  );

  assert.match(editor, /<PharmacyCommentsTab[\s\S]*?resource="product"/);
  assert.match(editor, /<AdminProductStatusActions[\s\S]*?detail=\{detail\}/);
  assert.match(editor, /deleteUnavailable=\{deleteUnavailable\}/);

  assert.match(
    editor,
    /getProductStatusActions\(\s*detail,\s*canEdit,\s*canDelete,\s*statusUnavailable,\s*deleteUnavailable\s*,?\s*\)/
  );

  assert.match(
    actions,
    /getProductStatusActions\(\s*detail,\s*canEdit,\s*canDelete,\s*unavailable,\s*deleteUnavailable\s*,?\s*\)/
  );

  const deleteGuard = editor.slice(
    editor.indexOf('const deleteUnavailable ='),
    editor.indexOf('const statusUnavailable =')
  );

  assert.ok(deleteGuard.includes('statusBusy'));
  assert.ok(deleteGuard.includes('refreshRequired'));
  assert.doesNotMatch(deleteGuard, /\b(?:changed|imageError|documentError)\b/);
  assert.match(actions, /Any unsaved changes will be lost/);

  assert.match(
    editor,
    /updateAdminProductStatus\(\s*detail\.id,\s*\{\s*action,\s*expectedRevision: detail\.updatedAt/
  );

  assert.match(editor, /!statusBusy/);
  assert.match(editor, /setRefreshRequired\(true\)/);
  assert.match(actions, /Manage product status/);
  assert.match(actions, /reasonOptions=\{ADMIN_PRODUCT_DEACTIVATION_REASONS\}/);
  assert.match(actions, /onValueChange=\{setReason\}/);
  assert.match(actions, /<ReasonModal[\s\S]*?maxLength=\{1000\}/);
  assert.match(actions, /<ConfirmationModal/);
  assert.match(overview, /Product status activity/);

  assert.match(
    overview,
    /<StatusActivityCard\s+heading="Product status activity"/
  );

  assert.match(overview, /detail.statusActivity.actorName/);
  assert.match(api, /result\.id !== id\s*\|\|\s*result\.status !==/);
});

//===============================================================

test('source product creation copies editable fields and selected source resources without attaching foreign document IDs', () => {
  const values = productSourceValues({
    ...PRODUCT_REQUEST_INITIAL_VALUES,

    name: 'Source product',
    article: 'SOURCE-1',
    pharmacyComment: 'Source note',
    categoryMode: 'custom',
    customCategory: 'New category',
  });

  assert.equal(values.name, 'Source product');
  assert.equal(values.noteForAdmin, '');
  assert.equal('pharmacyComment' in values, false);
  assert.equal(values.categoryMode, 'catalog');
  assert.equal(values.customCategory, '');
  assert.equal(values.categoryId, '');

  const revision = '2026-12-06T12:00:00.000Z';

  assert.ok(isISODateTimeString(revision));

  const source = { id: productId, updatedAt: revision, files: [{}, {}, {}] };

  const uploaded = {
    documentId: categoryId,
    name: 'new.pdf',
    type: 'application/pdf',
    size: 10,
  };

  const form = normalizeAdminProductDraft(values, {
    additionalFiles: [uploaded],
  });

  const payload = productSourceCreatePayload(
    form,
    source,
    ['source-document-0', 'source-document-2', categoryId],
    true
  );

  assert.equal(payload.form.sourceRequestId, productId);
  assert.equal(payload.expectedSourceRevision, revision);
  assert.equal(payload.copySourcePhoto, true);
  assert.deepEqual(payload.sourceDocumentIndexes, [0, 2]);
  assert.deepEqual(payload.form.additionalFiles, [uploaded]);

  const removed = productSourceCreatePayload(form, source, [categoryId], false);

  assert.deepEqual(removed.sourceDocumentIndexes, []);
  assert.equal(removed.copySourcePhoto, false);

  for (const id of [
    'source-document-3',
    'source-document--1',
    'source-document-01',
    categoryId,
  ])
    assert.equal(sourceDocumentIndex(id, 3), undefined);
});

//===================================================================

test('saved products expose private Comments and Activity history without a request-only note tab', async () => {
  const id = '507f191e810c19729de860e1';

  assert.deepEqual(
    resolveAdminProductDetailRoute([
      id,
      'activity',
      'change-type-product-comment-created',
    ]),

    { id, tab: 'activity' }
  );

  assert.equal(resolveAdminProductDetailRoute([id, 'note-for-admin']), null);

  assert.equal(
    buildAdminProductDetailPath(id, 'comments'),
    `/admin/products/${id}/comments`
  );
});

//===============================================================

test('saved product loading keeps the canonical tabs and header visible and uses the active section resource state', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [editor, resource, overview, styles, layout, panels] =
    await Promise.all([
      read('../../components/products/AdminCreateProduct.tsx'),
      read('../../components/products/AdminProductDetails.tsx'),
      read('../../components/products/AdminProductOverview.tsx'),
      read('../../components/products/AdminCreateProduct.module.css'),

      read(
        '../../../../../packages/ui/src/product-editor/ProductEditorLayout.module.css'
      ),

      read(
        '../../../../../packages/ui/src/product-editor/ProductEditorPanels.tsx'
      ),
    ]);

  assert.match(
    resource,
    /if\s*\(!resource\?\.detail\)\s*return\s*\(\s*<AdminProductDetailLoading/
  );

  const shell = editor
    .split('export function AdminProductDetailLoading(')[1]!
    .split('export function AdminCreateProduct(')[0]!;

  assert.match(
    shell,
    /<PageHeader[\s\S]*?<Tabs<ProductDetailTab>[\s\S]*?<ProductSectionState/
  );

  assert.match(
    shell,
    /items=\{productEditorTabs\(\s*true,\s*mayViewActivity,\s*mayViewStatistics,\s*mayViewPharmacies,\s*mayViewClients,\s*mayViewOrders,?\s*\)\}/
  );

  assert.match(resource, /resourceProductId=\{productId\}/);
  assert.match(resource, /key=\{`\$\{productId\}:\$\{attempt\}:\$\{tab\}`\}/);

  assert.doesNotMatch(
    editor,
    /if \(!error && \(tab === 'comments' \|\| tab === 'activity'\)\) return null/
  );

  assert.match(shell, /buildAdminProductDetailPath\(productId, value\)/);

  assert.match(
    editor,
    /items=\{productEditorTabs\(\s*Boolean\(productId\),\s*mayViewActivity,\s*mayViewStatistics,\s*mayViewPharmacies,\s*mayViewClients,\s*mayViewOrders,?\s*\)\}/
  );

  for (const label of [
    'Loading product details',
    'Loading product data',
    'Loading characteristics',
    'Loading product description',
    'Loading documents',
  ])
    assert.ok(editor.includes(label));

  assert.match(
    editor,
    /<ProductEditorSection[\s\S]*?<ProfileSectionHeader[\s\S]*?<ProfileResourceState/
  );

  assert.match(
    editor,
    /<PharmacyCommentsTab\s+pharmacyId=\{productId\}[\s\S]*?<ProductActivityPanel productId=\{productId\}/
  );

  assert.match(
    editor,
    /reloadState === 'loading'\s*\?\s*\(?\s*<ProductSectionState tab=\{tab\}/
  );

  assert.match(
    editor,
    /categoriesLoading\s*\?\s*\(?\s*<ProductSectionState tab=\{tab\}/
  );

  assert.match(
    editor,
    /titleDetails=\{[\s\S]*?<RatingSummary[\s\S]*?rating=\{detail.rating\}[\s\S]*?reviewsCount=\{detail.reviewsCount\}/
  );

  assert.match(overview, /formatShortDate\(detail.createdAt\)/);
  assert.match(overview, /formatShortDate\(detail.updatedAt\)/);

  assert.doesNotMatch(
    overview,
    /<dt>(Rating|Created by \(ID\)|Updated by \(ID\))<\/dt>/
  );

  assert.match(
    layout,
    /\.page \.contentCard \.detailHeader\s*\{[^}]*align-items:\s*start/
  );

  assert.match(
    styles,
    /\.saveError\s*\{[^}]*background-color:\s*var\(--color-error-soft\)/
  );

  assert.match(editor, /<p role="alert" className=\{css.saveError\}>\s*<Info/);
  assert.match(editor, /error.message.trim\(\) \|\| fallback/);

  assert.match(
    panels,
    /<div className=\{css.fieldGroup\}>\s*\{isRequest\s*\?\s*\(\s*<div className=\{`\$\{css.fieldsGrid\} \$\{css.categoryFieldsGrid\}`}>([\s\S]*?)\)\s*:\s*\(?\s*categoryField/
  );
});

//===============================================================

test('saved product tab navigation guards changes across every tab, but not within a tab', () => {
  const tabs = [
    'details',
    'product-data',
    'characteristics',
    'full-description',
    'documents',
    'comments',
    'activity',
  ] as const;

  for (const from of tabs) {
    for (const to of tabs) {
      assert.equal(
        isAdminProductSameTabPath(
          productId,
          from,
          buildAdminProductDetailPath(productId, to)
        ),

        from === to
      );
    }

    assert.equal(
      isAdminProductSameTabPath(
        productId,
        from,
        buildAdminProductDetailPath(categoryId, from)
      ),
      false
    );
  }

  assert.equal(
    isAdminProductSameTabPath(
      productId,
      'activity',
      `${root}/${productId}/activity/section-products/change-type-product-created`
    ),
    true
  );

  assert.equal(
    isAdminProductSameTabPath(
      productId,
      'product-data',
      `${root}/${productId}/product-data?x=1`
    ),
    true
  );

  assert.equal(
    isAdminProductSameTabPath(
      undefined,
      'product-data',
      `${root}/${productId}/product-data`
    ),
    false
  );
});

//===================================================================

test('published product headers and review controls match their intended read models and pharmacy reference styles', async () => {
  const [editor, overview, review, styles, reference] = await Promise.all([
    readFile(
      new URL(
        '../../components/products/AdminCreateProduct.tsx',
        import.meta.url
      ),
      'utf8'
    ),

    readFile(
      new URL(
        '../../components/products/AdminProductOverview.tsx',
        import.meta.url
      ),
      'utf8'
    ),

    readFile(
      new URL(
        '../../components/products/AdminProductPublicationReview.tsx',
        import.meta.url
      ),
      'utf8'
    ),

    readFile(
      new URL(
        '../../components/products/AdminCreateProduct.module.css',
        import.meta.url
      ),
      'utf8'
    ),

    readFile(
      new URL(
        '../../../../pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.module.css',
        import.meta.url
      ),
      'utf8'
    ),
  ]);

  assert.match(
    editor,
    /dispatchAdminBreadcrumbLabel\(detail\.publishedValues\?\.name \?\? detail\.name\)/
  );

  assert.match(overview, /const display = detail\.publishedValues \?\? detail/);
  assert.match(overview, /getAdminProductDisplayImage\(detail\)/);

  assert.match(
    review,
    /<ProductRequestCategoryLabel[\s\S]*?icon=\{version\.category\?\.icon\}/
  );

  for (const selector of [
    '.reviewGrid',
    '.reviewItem',
    '.reviewValues',
    '.reviewItemHeading',
    '.reviewRemoveButton',
    '.reviewItemHeading > button',
  ]) {
    const block = (css: string) =>
      css.split(`${selector} {`)[1]?.split('}')[0]?.trim();

    assert.ok(block(reference), selector);
    assert.equal(block(styles), block(reference), selector);
  }

  assert.match(
    styles,
    /\.reviewItemHeading \.reviewRemoveButton:hover:not\(:disabled\)/
  );

  assert.doesNotMatch(styles, /\.reviewItem \+ \.reviewItem/);
});

//===================================================================

test('owner and pharmacy Products tabs share permission-gated published scoped inventory', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [owner, pharmacy, scoped, table] = await Promise.all([
    read(
      '../../components/pharmacy-owners/PharmacyOwnerDetailsPageContent/OwnerDetailTabPanel.tsx'
    ),

    read(
      '../../components/pharmacies/PharmacyDetailsPageContent/PharmacyDetailsPageContent.tsx'
    ),

    read('../../components/products/AdminScopedProductsTable.tsx'),
    read('../../components/products/AdminProductsTable.tsx'),
  ]);

  assert.match(
    owner,
    /<AdminScopedProductsTable key=\{ownerId\} ownerId=\{ownerId\}/
  );

  assert.match(
    pharmacy,
    /<AdminScopedProductsTable\s+key=\{pharmacyId\}\s+pharmacyId=\{pharmacyId\}/
  );

  assert.match(scoped, /permission=\{ADMIN_PERMISSIONS\.products\.view\}/);
  assert.match(scoped, /getAdminProducts\(params,/);

  assert.match(
    scoped,
    /if \(!isValidObjectId\(scope\.ownerId \?\? scope\.pharmacyId\)\) return null/
  );

  assert.match(scoped, /singlePharmacy=\{Boolean\(selectedPharmacyId\)\}/);
  assert.match(scoped, /controller\.abort\(\)/);
  assert.match(scoped, /parseAdminScopedProductsPath\(/);
  assert.match(scoped, /<RowsPerPageSelect/);
  assert.match(scoped, /<PaginationView/);
  assert.match(table, /row\.scopeInventory\.stockQuantity/);
  assert.match(table, /row\.scopeInventory\.price/);
  assert.match(table, /singlePharmacy \? 'Current' : 'Average'/);
});

//===================================================================

test('scoped Products URLs round-trip filters, preserve parent scope and normalize New and legacy pagination', () => {
  for (const scope of [{ ownerId: categoryId }, { pharmacyId }] as const) {
    const base = scope.ownerId
      ? `/admin/pharmacy-owners/${scope.ownerId}/products`
      : `/admin/pharmacies/${scope.pharmacyId}/products`;

    const suffix = `product-id-${productId}/category-aromatherapy/status-active/rating-0-0.9/created-from-2026-12-01/created-to-2026-12-10/page-2/per-page-50`;
    const parsed = parseAdminScopedProductsPath(scope, suffix.split('/'));

    assert.equal(
      buildAdminScopedProductsPath(scope, parsed.filters, parsed.pagination),
      `${base}/${suffix}`
    );

    assert.deepEqual(
      adminScopedProductQuery(scope, parsed.filters, parsed.pagination),
      {
        productId,
        categorySlug: 'aromatherapy',
        status: 'active',
        rating: '0-0.9',
        createdFrom: '2026-12-01',
        createdTo: '2026-12-10',
        page: 2,
        perPage: 50,
        ownerId: scope.ownerId,
        pharmacyId: scope.pharmacyId,
      }
    );

    const bad = parseAdminScopedProductsPath(scope, [
      'status-new',
      `owner-id-${productId}`,
      'pharmacy-id-invalid',
      ...(scope.ownerId ? [] : [`pharmacy-id-${productId}`]),
    ]);

    assert.equal(
      buildAdminScopedProductsPath(scope, bad.filters, bad.pagination),
      base
    );

    const legacy = parseAdminScopedProductsPath(scope, [], {
      page: '2',
      perPage: '50',
    });

    assert.equal(
      buildAdminScopedProductsPath(scope, legacy.filters, legacy.pagination),
      `${base}/page-2/per-page-50`
    );

    assert.equal(
      buildAdminScopedProductsPath(scope, DEFAULT_PRODUCT_FILTERS),
      base
    );
  }

  const ownerScope = { ownerId: categoryId };
  const ownerBase = `/admin/pharmacy-owners/${categoryId}/products`;

  const scoped = parseAdminScopedProductsPath(ownerScope, [
    `owner-id-${productId}`, // Cannot override the parent identity.
    `product-id-${productId}`,
    `pharmacy-id-${pharmacyId.toUpperCase()}`,
    'page-3',
    'per-page-100',
  ]);

  assert.equal(scoped.filters.ownerId, '');
  assert.equal(scoped.filters.pharmacyId, pharmacyId);
  assert.equal(scoped.filters.productId, productId);
  assert.equal(countProductFilters(scoped.filters), 2);
  assert.deepEqual(scoped.pagination, { page: 3, perPage: 100 });

  assert.equal(
    buildAdminScopedProductsPath(ownerScope, scoped.filters, scoped.pagination),
    `${ownerBase}/pharmacy-id-${pharmacyId}/product-id-${productId}/page-3/per-page-100`
  );

  const query = adminScopedProductQuery(
    ownerScope,
    scoped.filters,
    scoped.pagination
  );

  assert.equal(query.ownerId, categoryId);
  assert.equal(query.pharmacyId, pharmacyId);
  assert.equal(query.productId, productId);
  assert.equal(query.page, 3);
  assert.equal(query.perPage, 100);

  const resetPagination = { page: 1, perPage: scoped.pagination.perPage };

  assert.equal(
    buildAdminScopedProductsPath(
      ownerScope,
      DEFAULT_PRODUCT_FILTERS,
      resetPagination
    ),
    `${ownerBase}/per-page-100`
  );

  const resetQuery = adminScopedProductQuery(
    ownerScope,
    DEFAULT_PRODUCT_FILTERS,
    resetPagination
  );

  assert.equal(resetQuery.pharmacyId, undefined);
  assert.equal(resetQuery.ownerId, categoryId);

  // A fixed pharmacy route ignores attempts to select another pharmacy.
  const fixedScope = { pharmacyId };

  const fixed = parseAdminScopedProductsPath(fixedScope, [
    `pharmacy-id-${productId}`,
    `owner-id-${categoryId}`,
  ]);

  assert.equal(fixed.filters.pharmacyId, '');

  assert.equal(
    adminScopedProductQuery(fixedScope, fixed.filters, fixed.pagination)
      .pharmacyId,
    pharmacyId
  );
});

//===================================================================

test('scoped Products reuses catalog filter drawer and keeps all reads scoped', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [scoped, drawer, ownerRoute, pharmacyRoute, search] = await Promise.all(
    [
      read('../../components/products/AdminScopedProductsTable.tsx'),
      read('../../components/products/AdminProductsFiltersDrawer.tsx'),
      read('../../app/admin/pharmacy-owners/[ownerId]/[...filters]/page.tsx'),
      read('../../app/admin/pharmacies/[...filters]/page.tsx'),
      read('../../components/products/AdminProductSearch.tsx'),
    ]
  );

  assert.match(
    scoped,
    /<PharmacySearch[\s\S]*?ownerId=\{ownerId\}[\s\S]*?ownerScoped[\s\S]*?<AdminProductSearch/
  );

  assert.match(scoped, /<AdminProductSearch[\s\S]*fixedScope=\{fixedScope\}/);

  assert.match(
    scoped,
    /onMissingSelection=\{ownerId \? clearMissingProduct : undefined\}/
  );

  assert.match(scoped, /if \(forbiddenScope\) return;/);

  assert.match(
    search,
    /!selected\.failed && !selected\.row\)\s*onMissingSelection\?\.\(value\)/
  );

  assert.match(search, /if \(selectionFailed\) setSelected\(null\)/);
  assert.match(scoped, /getAdminProductCategoryOptions\(categoryScope,/);
  assert.match(scoped, /<AdminProductsFiltersDrawer\s+scoped/);
  assert.match(drawer, /scoped\s*\? \(\['active', 'blocked'\]/);
  assert.match(scoped, /navigate\(next, \{ page: 1, perPage \}\)/);

  for (const route of [ownerRoute, pharmacyRoute])
    assert.match(route, /buildAdminScopedProductsPath\(/);
});

//===================================================================

test('scoped product filters and table use the same separate card styles as linked pharmacies', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [scoped, styles, linkedStyles, table, overview] = await Promise.all([
    read('../../components/products/AdminScopedProductsTable.tsx'),
    read('../../components/products/AdminProductsList.module.css'),

    read(
      '../../components/pharmacy-owners/PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.module.css'
    ),

    read('../../components/products/AdminProductsTable.tsx'),
    read('../../components/products/AdminProductOverview.tsx'),
  ]);

  assert.match(
    scoped,
    /<section className=\{css\.scopedSectionCard\} aria-label="Product filters">[\s\S]*?<AdminProductSearch[\s\S]*?<FiltersButton[\s\S]*?<\/section>/
  );

  assert.match(
    scoped,
    /<section className=\{css\.scopedSectionCard\} aria-label="Products table">[\s\S]*?<RowsPerPageSelect[\s\S]*?<AdminProductsTable[\s\S]*?<PaginationView[\s\S]*?<\/section>/
  );

  assert.equal(
    styles.match(/\.scopedSectionCard\s*\{([^}]+)\}/)?.[1],
    linkedStyles.match(/\.tabSectionCard\s*\{([^}]+)\}/)?.[1]
  );

  for (const source of [table, overview]) {
    assert.match(
      source,
      /<ProductStatusBadges[\s\S]*?hasUnpublishedChanges=\{/
    );
  }
});

//===================================================================

test('Product sales URLs preserve owner-first scope and canonical period', () => {
  const base = `${root}/${productId}/statistics`;

  const state = parseAdminProductSalesPath([
    `owner-id-${categoryId}`,
    `pharmacy-id-${pharmacyId}`,
    'year-2026',
    'month-2',
  ]);

  const path = `${base}/owner-id-${categoryId}/pharmacy-id-${pharmacyId}/year-2026/month-02`;

  assert.equal(buildAdminProductSalesPath(productId, state), path);

  assert.equal(
    buildAdminProductSalesPath(productId, parseAdminProductSalesPath([])),
    base
  );

  assert.deepEqual(resolveAdminProductDetailRoute(segments(path)), {
    id: productId,
    tab: 'statistics',
  });

  assert.equal(
    resolveAdminProductDetailRoute(
      segments(`${base}/pharmacy-id-${pharmacyId}`)
    ),
    null
  );

  assert.equal(
    resolveAdminProductDetailRoute(segments(`${base}/year-2026/month-13`)),
    null
  );

  assert.equal(
    resolveAdminProductDetailRoute(segments(`${base}/year-2026/year-2025`)),
    null
  );

  assert.equal(
    resolveAdminProductDetailRoute(
      segments(`${base}/owner-id-${categoryId}/owner-id-${pharmacyId}`)
    ),
    null
  );

  assert.equal(isAdminProductSameTabPath(productId, 'statistics', path), true);

  assert.equal(
    isAdminProductSameTabPath(productId, 'product-data', path),
    false
  );
});

//===================================================================

test('Product statistics retains owner and pharmacy chart filters without summary cards and uses the owner statistics icon', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [
    tab,
    editor,
    owner,
    ownerPanel,
    ownerTabs,
    pharmacyChart,
    clientChart,
  ] = await Promise.all([
    read('../../components/products/AdminProductStatisticsTab.tsx'),
    read('../../components/products/AdminCreateProduct.tsx'),

    read(
      '../../components/pharmacy-owners/PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
    ),

    read(
      '../../components/pharmacy-owners/PharmacyOwnerDetailsPageContent/OwnerDetailTabPanel.tsx'
    ),

    read(
      '../../components/pharmacy-owners/PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs.tsx'
    ),

    read(
      '../../components/pharmacies/PharmacyDetailsPageContent/PharmacySalesChart.tsx'
    ),

    read(
      '../../components/clients/AdminClientDetailsPlaceholder/AdminClientSalesChart.tsx'
    ),
  ]);

  assert.match(tab, /<SalesValueChart[\s\S]*?headerContent=\{filters\}/);
  assert.match(tab, /<SalesPeriodFilters/);
  assert.match(tab, /signal: controller\.signal/);
  assert.match(tab, /controller\.abort\(\)/);
  assert.doesNotMatch(tab, /StatsCard|StatsGrid|StatsLoadingSkeleton/);

  assert.match(
    tab,
    /<PharmacyOwnerSearch[\s\S]*?requireOwnerForPharmacy[\s\S]*?update\(\{ ownerId: value, pharmacyId: undefined \}\)/
  );

  assert.match(
    tab,
    /<PharmacySearch[\s\S]*?disabled=\{!ownerId\}[\s\S]*?ownerId=\{ownerId \|\| undefined\}/
  );

  assert.match(
    tab,
    /getAdminProductSales\([\s\S]*?ownerId: ownerId \|\| undefined,[\s\S]*?pharmacyId: pharmacyId \|\| undefined/
  );

  assert.match(
    tab,
    /const scopeKey\s*=\s*`\$\{productId\}:\$\{ownerId\}:\$\{pharmacyId/
  );

  // Every Admin Sales chart must isolate A → B → A generations.
  for (const chart of [tab, pharmacyChart, clientChart]) {
    assert.match(
      chart,
      /useMemo\(\s*\(\)\s*=>\s*\(\{\s*scopeKey\s*\}\),\s*\[scopeKey\]\s*,?\s*\)/
    );

    assert.match(chart, /snapshot\?\.key\s*===\s*key/);
    assert.match(chart, /if\s*\(!controller\.signal\.aborted\)/);
    assert.match(chart, /controller\.abort\(\)/);
  }

  assert.match(tab, /icon=\{<ChartNoAxesCombined size=\{23\}/);

  assert.match(
    editor,
    /label: 'Statistics',[\s\S]*?icon: <ChartNoAxesCombined size=\{17\}/
  );

  assert.match(owner, /<PharmacyOwnerDetailTabs\s/);

  assert.match(
    ownerTabs,
    /label: 'Statistics',\s*icon: <ChartNoAxesCombined size=\{17\}/
  );

  assert.match(ownerPanel, /icon=\{<ChartNoAxesCombined size=\{23\}/);
});

//===================================================================

test('Product Pharmacies has one owner-first canonical table route', () => {
  const base = `${root}/${productId}/pharmacies`;

  const state = {
    ...DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,

    ownerId: categoryId,
    pharmacyId,
    page: 2,
    perPage: 50 as const,
  };

  const path = buildAdminProductPharmaciesPath(productId, state);

  assert.equal(
    path,
    `${base}/owner-id-${categoryId}/pharmacy-id-${pharmacyId}/page-2/per-page-50`
  );

  assert.deepEqual(
    parseAdminProductPharmaciesPath(segments(path).slice(2)),
    state
  );

  assert.deepEqual(resolveAdminProductDetailRoute(segments(path)), {
    id: productId,
    tab: 'pharmacies',
  });

  assert.equal(
    resolveAdminProductDetailRoute([productId, 'pharmacy-owners']),
    null
  );

  assert.equal(
    resolveAdminProductDetailRoute([productId, 'pharmacies', 'year-2026']),
    null
  );

  assert.equal(
    parseAdminProductPharmaciesPath([`pharmacy-id-${pharmacyId}`]).pharmacyId,
    ''
  );

  assert.equal(isAdminProductSameTabPath(productId, 'pharmacies', path), true);

  const filtered = {
    ...state,

    status: 'on_verification' as const,
    stock: 'unavailable' as const,
    region: 'Odesa Region',
    settlement: 'Odesa',
    date: { from: '2026-01-01', to: '2026-12-31' },
  };

  const filteredPath = buildAdminProductPharmaciesPath(productId, filtered);

  assert.match(filteredPath, /settlement-odesa\/region-odesa-region/);

  assert.deepEqual(
    parseAdminProductPharmaciesPath(segments(filteredPath).slice(2)),
    {
      ...filtered,
      region: 'odesa-region',
      settlement: 'odesa',
    }
  );

  assert.equal(
    buildAdminProductPharmaciesPath(
      productId,
      parseAdminProductPharmaciesPath(['region-Lviv%20region'])
    ),

    `${base}/region-lviv-region`
  );

  assert.equal(
    buildAdminProductPharmaciesPath(
      productId,

      parseAdminProductPharmaciesPath([
        'region-Cherkasy region',
        'settlement-Cherkasy',
      ])
    ),

    `${base}/settlement-cherkasy/region-cherkasy-region`
  );

  assert.equal(
    countAdminProductPharmacyFilters(DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE),
    0
  );

  assert.equal(countAdminProductPharmacyFilters(state), 2);
  assert.equal(countAdminProductPharmacyFilters(filtered), 7);

  assert.equal(
    buildAdminProductPharmaciesPath(productId, {
      ...DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,
      perPage: state.perPage,
    }),

    `${base}/per-page-50`
  );

  assert.equal(
    resolveAdminProductDetailRoute([productId, 'product-requests']),
    null
  );

  assert.throws(() => parseAdminProductPharmaciesPath(['settlement-Odesa']));
});

//===================================================================

test('Product Pharmacies uses one read-only table and server totals independent of paging', async () => {
  const source = await readFile(
    new URL(
      '../../components/products/AdminProductPharmaciesTab.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.equal((source.match(/<DataTable\b/g) ?? []).length, 1);
  assert.match(source, /<PharmacyOwnerSearch\s+requireOwnerForPharmacy/);
  assert.match(source, /disabled=\{!ownerId\}/);

  assert.match(
    source,
    /navigate\(\{[\s\S]*?DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE[\s\S]*?ownerId: value/
  );

  assert.match(
    source,
    /getAdminProductPharmacyOptions\(\s*\{ productId, ownerId/
  );

  assert.doesNotMatch(
    source,
    /InventoryStatistics|StatsLoadingSkeleton|data\.statistics/
  );

  assert.match(source, /<AdminProductPharmaciesFiltersDrawer/);
  assert.match(source, /key: 'lastPriceUpdate'/);
  assert.match(source, /parts=\{\['Last price', 'update'\]\}/);
  assert.match(source, /className=\{registry\.filterButton\}/);

  assert.match(
    source,
    /activeCount=\{countAdminProductPharmacyFilters\(state\)\}/
  );

  assert.match(
    source,
    /onReset=\{\(\) =>\s*navigate\(\{\s*\.\.\.DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,\s*perPage,\s*\}\)/
  );

  const drawer = await readFile(
    new URL(
      '../../components/products/AdminProductPharmaciesFiltersDrawer.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(
    drawer,
    /const active = countAdminProductPharmacyFilters\(state\) > 0/
  );

  assert.doesNotMatch(drawer, /Physical stock and sale/);

  assert.doesNotMatch(
    source,
    /key: '(?:region|settlement|address|availability|orders|sold|sales|lastOrder)'/
  );

  assert.match(source, /controller\.abort\(\)/);
  assert.match(source, /<RowsPerPageSelect/);
  assert.match(source, /<PaginationView/);

  assert.doesNotMatch(
    source,
    /createAdminProduct|updateAdminProduct|deleteAdminProduct/
  );
});

//===================================================================

test('product reactivation uses the same green accent confirmation as activation', async () => {
  const actions = await readFile(
    new URL(
      '../../components/products/AdminProductStatusActions.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(
    actions,
    /common && action \? \([\s\S]*?withoutReason\s+tone="accent"/
  );

  assert.doesNotMatch(actions, /tone=\{action === 'reactivate'/);
});

//===============================================================

test('Product Clients canonical URL validates owner scope, dates, pagination and product identity', () => {
  const base = `${root}/${productId}/clients`;
  const path = `${base}/owner-id-${categoryId}/pharmacy-id-${pharmacyId}/client-id-${productId}/status-blocked/date-from-2026-01-01/date-to-2026-02-01/page-3/per-page-50`;
  const state = parseAdminProductClientsPath(segments(path).slice(2));

  assert.equal(buildAdminProductClientsPath(productId, state), path);
  assert.equal(countAdminProductClientFilters(state), 5);

  assert.deepEqual(resolveAdminProductDetailRoute(segments(path)), {
    id: productId,
    tab: 'clients',
  });

  assert.equal(isAdminProductSameTabPath(productId, 'clients', path), true);
  assert.equal(isAdminProductSameTabPath(productId, 'pharmacies', path), false);

  assert.equal(
    buildAdminProductClientsPath(
      productId,
      DEFAULT_ADMIN_PRODUCT_CLIENTS_ROUTE
    ),
    base
  );

  assert.equal(
    buildAdminProductClientsPath(
      productId,

      parseAdminProductClientsPath([
        'page-1',
        'per-page-20',
        `owner-id-${categoryId.toUpperCase()}`,
      ])
    ),

    `${base}/owner-id-${categoryId}`
  );

  for (const invalid of [
    [`pharmacy-id-${pharmacyId}`],
    ['owner-id-invalid'],
    ['client-id-invalid'],
    ['status-walk-in'],
    ['date-from-2026-02-30'],
    ['date-from-2026-02-01', 'date-to-2026-01-01'],
    ['per-page-30'],
    ['page-1000001'],
    ['page-2', 'page-3'],
    ['page-0'],
    ['product-id-other'],
    ['successful-orders-other'],
    ['unknown-filter'],
  ]) {
    assert.throws(() => parseAdminProductClientsPath(invalid));

    assert.equal(
      resolveAdminProductDetailRoute([productId, 'clients', ...invalid]),
      null
    );
  }
});

//===============================================================

test('Product Clients uses guarded buyer reads, shared table and scoped canonical filters', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [tab, editor, resource, search, table, shared, drawer, page] =
    await Promise.all([
      read('../../components/products/AdminProductClientsTab.tsx'),
      read('../../components/products/AdminCreateProduct.tsx'),
      read('../../components/products/AdminProductDetails.tsx'),
      read('../../components/clients/AdminClientSearch/AdminClientSearch.tsx'),
      read('../../components/clients/AdminClientsTable/AdminClientsTable.tsx'),

      read(
        '../../../../../packages/ui/src/cabinet/ClientRegistryTable/ClientRegistryTable.tsx'
      ),

      read(
        '../../components/clients/AdminClientsFiltersDrawer/AdminClientsFiltersDrawer.tsx'
      ),

      read('../../app/admin/products/[...filters]/page.tsx'),
    ]);

  for (const permission of [
    'products',
    'clients',
    'pharmacyOwners',
    'pharmacies',
  ])
    assert.ok(tab.includes(`ADMIN_PERMISSIONS.${permission}.view`));

  assert.match(tab, /user\?\.id && canViewAdminProductClients\(access\)/);

  assert.match(
    tab,
    /getAdminProductClients\(productId, state, \{ signal: controller.signal \}\)/
  );

  assert.match(tab, /controller\.abort\(\)/);
  assert.match(tab, /response.page !== state.page/);
  assert.match(tab, /<AdminClientsTable\s+productScoped/);
  assert.match(tab, /<AdminClientSearch[\s\S]*?productId=\{productId\}/);

  assert.match(
    search,
    /getAdminProductClientOptions\(productId, params, options\)/
  );

  assert.match(tab, /disabled=\{!ownerId\}/);

  assert.match(
    tab,
    /ownerId: value \|\| undefined,\s*pharmacyId: undefined,\s*clientId: undefined/
  );

  assert.match(tab, /<RowsPerPageSelect/);
  assert.match(tab, /<PaginationView/);
  assert.match(tab, /availableFirstOrderDates/);

  assert.match(
    tab,
    /const scopeKey = JSON.stringify\(\[productId, ownerId, pharmacyId\]\)/
  );

  assert.match(
    tab,
    /const datesKey = JSON.stringify\(\[scopeKey, clientId, status\]\)/
  );

  assert.match(tab, /snapshot\?\.scopeKey === scopeKey/);
  assert.match(tab, /snapshot\?\.datesKey === datesKey/);
  assert.match(tab, /const current = snapshot\?\.key === key/);
  assert.match(tab, /<AdminClientsFiltersDrawer\s+productScoped/);
  assert.match(tab, /resetHref=\{buildAdminProductClientsPath/);
  assert.match(drawer, /!productScoped \? \(/);
  assert.match(table, /getAddedDate=\{getAddedDate\}/);

  assert.match(
    table,
    /const getAddedDate = \(client: AdminClientRow\) => client.createdAt/
  );

  assert.doesNotMatch(table, /getLastOrderDate=|addedDateLabel=/);
  assert.match(table, /buildAdminClientDetailPath\(client.id\)/);
  assert.match(shared, /getLastOrderDate/);
  assert.match(shared, /showProductQuantity/);
  assert.match(editor, /\.\.\.\(mayViewClients/);
  assert.match(editor, /<AdminProductClientsTab productId=\{productId\}/);
  assert.match(resource, /tab === 'clients' \|\|/);
  assert.match(resource, /tab === 'related-orders' \|\|/);

  assert.match(
    page,
    /orders\?\.kind === 'registry'\s+&&\s+Object\.keys\(await searchParams\)\.length > 0/
  );

  assert.match(editor, /canAdmin\(access, ADMIN_PERMISSIONS.orders.view\)/);
  assert.match(editor, /<AdminOrdersPageContent scopeProductId=\{productId\}/);

  assert.match(
    page,
    /detail.tab === 'clients'[\s\S]*?buildAdminProductClientsPath/
  );
});
