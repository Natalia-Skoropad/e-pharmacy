import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

const source = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');

//===================================================================

test('public category DTO and Admin categories use one canonical icon fallback', async () => {
  const [constants, publicService, adminProjection] = await Promise.all([
    source('../api/src/constants/catalog/product-category.ts'),
    source('../api/src/services/catalog/product-category.service.ts'),

    source(
      '../api/src/services/admin/settings/admin-settings-category-projection.ts'
    ),
  ]);

  assert.match(constants, /export function resolveProductCategoryIcon\(/);
  assert.match(constants, /PRODUCT_CATEGORY_SEED_DEFINITIONS\.find\(/);
  assert.match(publicService, /icon: resolveProductCategoryIcon\(category\)/);
  assert.match(adminProjection, /icon: resolveProductCategoryIcon\(category\)/);
});

//===================================================================

test('both All products category views consume the canonical API directory', async () => {
  const [page, table, drawer, categoryRoute] = await Promise.all([
    source(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    source('src/components/all-products/AllProductsTable/AllProductsTable.tsx'),

    source(
      'src/components/all-products/AllProductsFiltersDrawer/AllProductsFiltersDrawer.tsx'
    ),

    source('src/app/api/product-categories/route.ts'),
  ]);

  assert.doesNotMatch(table, /key: 'categoryColor'/);
  assert.match(page, /getProductCategories/);
  assert.match(page, /categoryDirectory\.map\(\(category\)/);
  assert.match(page, /icon: category\.icon/);
  assert.match(page, /setCategoryDirectory\(options\)/);
  assert.match(page, /categoryDirectory=\{categoryDirectory\}/);
  assert.match(page, /categoryOptions=\{categoryOptions\}/);

  assert.match(
    table,
    /resolveOwnerCatalogCategory\(\s*product\.category,\s*categoryDirectory\s*\)/
  );

  assert.match(drawer, /CategoryIcon name=\{option\.icon\}/);
  assert.match(categoryRoute, /revalidate: 0/);
  assert.match(categoryRoute, /staleWhileRevalidate: 0/);
});

//===================================================================

test('Add confirmation uses shared profile modal with icon-labelled actions', async () => {
  const [page, confirmation] = await Promise.all([
    source(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    source(
      'src/components/all-products/OwnerAddProductConfirmation/OwnerAddProductConfirmation.tsx'
    ),
  ]);

  assert.match(page, /<OwnerAddProductConfirmation/);
  assert.match(page, /isLoading=\{Boolean\(addingProductId\)\}/);
  assert.match(confirmation, /<ConfirmationModal/);
  assert.match(confirmation, /eyebrow="ALL PRODUCTS"/);
  assert.match(confirmation, /confirmIconLeft=\{<PackagePlus/);
  assert.match(confirmation, /cancelIconLeft=\{<X/);
  assert.match(confirmation, /closeOnBackdrop=\{!isLoading\}/);
});
