import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

const read = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');

//===================================================================

test('owner inventory authorization never accepts an unrelated pharmacy', async () => {
  const management = await read(
    'src/services/catalog/product-management.service.ts'
  );

  assert.match(management, /if \(query\.ownerProducts\)/);
  assert.match(management, /await assertOwnerCatalogAccess\(actor\.userId\)/);

  assert.match(
    management,
    /Pharmacy\.distinct\('_id', \{ ownerId: actor\.userId \}\)/
  );

  assert.match(management, /!pharmacyIds\.includes\(query\.pharmacyId\)/);
  assert.match(management, /offerVisibility: \{\s*mode: 'owner-management'/);
});

//===================================================================

test('server restricts product and stock queries to the owner offer allow-list', async () => {
  const shared = await read('src/services/catalog/product-shared.ts');

  assert.match(shared, /if \(options\.ownedPharmacyIds\)/);
  assert.match(shared, /ProductOffer\.distinct\('productId'/);

  assert.doesNotMatch(
    shared,
    /legacyFirstAdded|\[\.\.\.ownedProductIds, \.\.\.explicitSelections/
  );

  assert.match(
    shared,
    /ownerFirstAdded = ownerWide[\s\S]*?addedAt: row\.createdAt/
  );

  assert.match(
    shared,
    /applyProductIdIncludeFilter\(\s*filter,\s*ownerWide\s*\? explicitSelections\.map/
  );

  assert.match(
    shared,
    /getOwnProductStatistics\(\s*query\.pharmacyId \? \[query\.pharmacyId\]/
  );
});

//===================================================================

test('new query option validates and never changes public query shape', async () => {
  const schema = await read('src/schemas/catalog/product.schema.ts');

  assert.match(schema, /ownerProducts: booleanQuerySchema\.optional\(\)/);
  assert.match(schema, /publicProductsQuerySchema = z\.preprocess/);
});

//===================================================================

test('owner removal keeps every stock movement and reads all pharmacy ids under the owner lock', async () => {
  const management = await read(
    'src/services/catalog/product-management.service.ts'
  );

  const remove = management.split(
    'export async function removeProductFromOwnerCatalogService('
  )[1]!;

  assert.match(
    remove,
    /lockOwnerCatalog\(ownerId, session\)[\s\S]*?Pharmacy\.distinct\('_id', \{ ownerId \}\)\.session/
  );

  assert.match(
    remove,
    /StockMovement\.exists\(\{\s*productId: product\._id,\s*pharmacyId: \{ \$in: pharmacyIds \}/
  );

  assert.doesNotMatch(remove, /StockMovement\.deleteMany|\$nor/);
});
