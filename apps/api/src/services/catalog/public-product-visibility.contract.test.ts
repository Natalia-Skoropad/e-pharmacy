import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

test('public product endpoints are active-only while blocked lifecycle access is management-only', async () => {
  const [
    routes,
    service,
    reviews,
    projections,
    pharmacyService,
    publicCatalogService,
  ] = await Promise.all([
    readFile(
      resolve(process.cwd(), 'src/routes/catalog/product.routes.ts'),
      'utf8'
    ),

    readFile(
      resolve(process.cwd(), 'src/services/catalog/product-shared.ts'),
      'utf8'
    ),

    readFile(
      resolve(process.cwd(), 'src/services/catalog/product-reviews.service.ts'),
      'utf8'
    ),

    readFile(
      resolve(process.cwd(), 'src/services/catalog/product-projections.ts'),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/pharmacies/pharmacy-public-status.ts'
      ),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/pharmacies/pharmacy-public-catalog.service.ts'
      ),
      'utf8'
    ),
  ]);

  assert.match(
    routes,
    /productRoutes\.get\(\s*'\/'[\s\S]*?query:\s*publicProductsQuerySchema/
  );

  const filtersStart = routes.indexOf("productRoutes.get(\n  '/filters'");
  const managementStart = routes.indexOf("productRoutes.get(\n  '/management'");

  assert.ok(filtersStart >= 0 && managementStart > filtersStart);

  const filtersRoute = routes.slice(filtersStart, managementStart);

  assert.match(filtersRoute, /productFiltersQuerySchema/);

  assert.doesNotMatch(
    filtersRoute,
    /\bauthenticate\b|\boptionalAuthenticate\b|\bauthorizeRoles\b/
  );

  assert.match(
    routes,
    /productRoutes\.get\(\s*'\/management'[\s\S]*?authenticate[\s\S]*?authorizeRoles\(USER_ROLES\.PHARMACY, USER_ROLES\.ADMIN\)[\s\S]*?managedProductsQuerySchema/
  );

  assert.match(
    routes,
    /productRoutes\.get\(\s*'\/management\/:productId\/reviews'[\s\S]*?authenticate[\s\S]*?authorizeRoles\(USER_ROLES\.PHARMACY, USER_ROLES\.ADMIN\)/
  );

  assert.match(
    service,
    /scope === 'public' \? 'active' : \(query\.status \?\? tableStatusFilter\)/
  );

  assert.match(
    service,
    /status:\s*scope === 'public' \? 'active' : \{ \$in: \['active', 'blocked'\] \}/
  );

  assert.match(reviews, /getProductReviewsService[\s\S]*?status:\s*'active'/);

  assert.match(
    reviews,
    /getManagedProductReviewsService[\s\S]*?getManagedProductDetailsService[\s\S]*?getApprovedProductReviews/
  );

  assert.match(
    pharmacyService,
    /const PUBLIC_PHARMACY_STATUSES = \[[\s\S]*?PHARMACY_STATUSES\.ACTIVE[\s\S]*?PHARMACY_STATUSES\.ON_MODERATION[\s\S]*?\] as const/
  );

  assert.match(
    projections,
    /const PUBLIC_PRODUCT_OFFER_PHARMACY_STATUSES = \[[\s\S]*?PHARMACY_STATUSES\.ACTIVE[\s\S]*?PHARMACY_STATUSES\.ON_MODERATION[\s\S]*?\] as const/
  );

  assert.match(
    projections,
    /visibility\.mode === 'public'[\s\S]*?pharmacyFilter\.status = \{ \$in: PUBLIC_PRODUCT_OFFER_PHARMACY_STATUSES \}/
  );

  // Public pharmacy product counts query the offers once per product, and
  // join only active product IDs. The filtered lookup must never count
  // blocked products or materialize large product images/descriptions.
  const availableProductsCount =
    publicCatalogService
      .split('async function getAvailableProductsCountMap(')[1]
      ?.split('function serializePharmacyCardSummary(')[0] ?? '';

  assert.match(availableProductsCount, /ProductOffer\.aggregate/);
  assert.match(availableProductsCount, /availableQuantity: \{ \$gt: 0 \}/);
  assert.match(availableProductsCount, /\$group:\s*\{\s*_id: '\$productId'/);

  assert.match(
    availableProductsCount,
    /\$lookup:\s*\{[\s\S]*?from: Product\.collection\.name[\s\S]*?pipeline:\s*\[\{ \$match: \{ status: 'active' \} \}, \{ \$project: \{ _id: 1 \} \}\]/
  );

  assert.match(
    availableProductsCount,
    /\$match: \{ 'product\.0': \{ \$exists: true \} \}/
  );

  assert.match(availableProductsCount, /\$unwind: '\$pharmacyIds'/);
});

//===================================================================

test('pharmacy-scoped public product summaries expose only current pharmacy stock', async () => {
  const [projection, service] = await Promise.all([
    readFile(
      resolve(process.cwd(), 'src/services/catalog/product-projections.ts'),
      'utf8'
    ),

    readFile(
      resolve(process.cwd(), 'src/services/catalog/product-shared.ts'),
      'utf8'
    ),
  ]);

  assert.match(projection, /pharmacyScoped && offerSummary/);

  assert.match(
    projection,
    /availableQuantity: offerSummary\.availableQuantity/
  );

  assert.match(projection, /if \(pharmacyId\) match\.pharmacyId/);

  assert.match(
    service,
    /summaryMap\.get\(String\(product\._id\)\),\s*favorites\.products,\s*Boolean\(query\.pharmacyId\)/
  );
});

//===============================================================

test('public offer and pharmacy reads share the active-owner visibility gate', async () => {
  const read = (path: string) =>
    readFile(resolve(process.cwd(), 'src/services', path), 'utf8');

  const [
    status,
    list,
    projection,
    filters,
    pharmacyCatalog,
    options,
    cart,
    stock,
  ] = await Promise.all([
    read('pharmacies/pharmacy-public-status.ts'),
    read('catalog/product-shared.ts'),
    read('catalog/product-projections.ts'),
    read('catalog/product-public.service.ts'),
    read('pharmacies/pharmacy-public-catalog.service.ts'),
    read('pharmacies/pharmacy-search-options.service.ts'),
    read('cart/cart.service.ts'),
    read('inventory/stock.service.ts'),
  ]);

  assert.match(
    status,
    /role: USER_ROLES\.PHARMACY,\s*status: USER_STATUSES\.ACTIVE/
  );

  assert.match(list, /getPublicPharmacyIds\(query\.pharmacyId\)/);
  assert.match(list, /getPublicPharmacyIds\(\)/);
  assert.match(filters, /getPublicPharmacyIds\(query\.pharmacyId\)/);

  assert.match(
    projection,
    /'pharmacy\.ownerId': \{ \$in: await getActivePharmacyOwnerIds\(\) \}/
  );

  assert.match(
    pharmacyCatalog,
    /ownerId: \{ \$in: await getActivePharmacyOwnerIds\(\) \}/
  );

  assert.match(options, /ownerId: \{ \$in: activeOwnerIds \}/);
  assert.match(cart, /getPublicPharmacyIds\(pharmacyId, session\)/);
  assert.match(cart, /ownerActive: Boolean/);

  const reserve =
    stock
      .split('export async function reserveOfferStock')[1]
      ?.split('export async function releaseOfferStock')[0] ?? '';

  assert.match(reserve, /User\.updateOne[\s\S]*?status: USER_STATUSES\.ACTIVE/);

  assert.match(
    reserve,
    /Pharmacy\.updateOne[\s\S]*?\$inc: \{ salesRevision: 1 \}/
  );

  assert.match(reserve, /price: \{ \$gt: 0 \}/);
});
