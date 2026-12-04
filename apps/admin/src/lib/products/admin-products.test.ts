import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

import { getAdminProductThumbnail } from './admin-product-image';

import {
  adminProductQuery,
  buildAdminProductsPath,
  countProductFilters,
  DEFAULT_PRODUCT_FILTERS,
  DEFAULT_PRODUCT_PAGINATION,
  isAdminProductsFilterRoute,
  parseAdminProductsPath,
} from './admin-products-paths';

//===============================================================

const root = '/admin/products';
const productId = '507f1f77bcf86cd799439011';
const categoryId = '507f1f77bcf86cd799439012';
const pharmacyId = '507f1f77bcf86cd799439013';

//===============================================================

const segments = (path: string) =>
  path.slice(root.length).split('/').filter(Boolean);

//===============================================================

test('Admin Products canonical URL round-trips all filters and pagination', () => {
  const path = `${root}/product-id-${productId}/category-id-${categoryId}/pharmacy-id-${pharmacyId}/status-blocked/added-to-pharmacies-not-added/created-from-2026-01-01/created-to-2026-02-01/updated-from-2026-03-01/updated-to-2026-04-01/page-3/per-page-50`;
  const { filters, pagination } = parseAdminProductsPath(segments(path));

  assert.equal(buildAdminProductsPath(filters, pagination), path);
  assert.equal(countProductFilters(filters), 7);

  assert.deepEqual(adminProductQuery(filters, pagination), {
    productId,
    categoryId,
    pharmacyId,
    status: 'blocked',
    addedToPharmacies: 'not-added',
    createdFrom: '2026-01-01',
    createdTo: '2026-02-01',
    updatedFrom: '2026-03-01',
    updatedTo: '2026-04-01',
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
    'updated-to-2026-02-28',
  ]);

  assert.equal(
    buildAdminProductsPath(parsed.filters, parsed.pagination),
    `${root}/product-id-${productId}/updated-to-2026-02-28`
  );

  assert.equal(
    adminProductQuery(parsed.filters, parsed.pagination).updatedFrom,
    undefined
  );

  for (const perPage of [10, 20, 50, 100])
    assert.equal(
      parseAdminProductsPath([`per-page-${perPage}`]).pagination.perPage,
      perPage
    );
});

//===============================================================

test('Admin Products registry protects the routes and pharmacy scope, separates statistics and options, and avoids dead detail links', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [page, filteredPage, list, search, table] = await Promise.all([
    read('../../app/admin/products/page.tsx'),
    read('../../app/admin/products/[...filters]/page.tsx'),
    read('../../components/products/AdminProductsList.tsx'),
    read('../../components/products/AdminProductSearch.tsx'),
    read('../../components/products/AdminProductsTable.tsx'),
  ]);

  for (const route of [page, filteredPage])
    assert.match(route, /permission=\{ADMIN_PERMISSIONS\.products\.view\}/);

  assert.match(
    filteredPage,
    /if\s*\(!isAdminProductsFilterRoute\(segments\)\)\s*notFound\(\)/
  );

  assert.match(list, /if\s*\(forbiddenScope\)\s*return/);
  assert.match(list, /getAdminProductStatistics\(\s*\{\s*signal:/);
  assert.match(list, /getAdminProducts\(params,/);
  assert.match(list, /getAdminProductCategoryOptions\(categoryScope,/);
  assert.match(list, /getAdminProductPharmacyOptions\(/);
  assert.match(list, /StatsLoadingSkeleton\s+count=\{4\}/);
  assert.match(list, /window\.history\.replaceState/);
  assert.match(list, /window\.history\.pushState/);
  assert.match(search, /getAdminProductOptions\(/);
  assert.match(search, /PAGE_SIZE\s*=\s*50/);
  assert.match(search, /controller\.abort\(\)/);
  assert.match(table, /skeletonRows=\{5\}/);
  assert.doesNotMatch(table, /href=/);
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
