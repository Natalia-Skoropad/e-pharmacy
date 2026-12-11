import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

test('product offer add/remove mutations keep relation checks and writes in transactions', async () => {
  const source = await readFile(
    resolve(
      process.cwd(),
      'src/services/catalog/product-management.service.ts'
    ),
    'utf8'
  );

  const initialization = await readFile(
    resolve(
      process.cwd(),
      'src/services/catalog/product-offer-initialization.service.ts'
    ),
    'utf8'
  );

  const ownerCatalog = await readFile(
    resolve(
      process.cwd(),
      'src/services/catalog/owner-product-catalog.service.ts'
    ),
    'utf8'
  );

  const addSource = ownerCatalog.split(
    'export async function addOwnerCatalogProduct('
  )[1]!;

  const removeSource = source.split(
    'export async function removeProductFromOwnerCatalogService('
  )[1]!;

  assert.match(
    addSource,
    /withProductInventoryTransaction\(undefined, async \(session\)/
  );

  assert.match(addSource, /lockOwnerCatalog\(ownerId, session\)/);
  assert.match(addSource, /lockActiveProduct\(product\._id, session\)/);
  assert.match(addSource, /ensureCatalogProductOffer\([\s\S]*?session\s*\)/);

  assert.match(
    initialization,
    /ProductOffer\.updateOne\([\s\S]*?upsert: true, session/
  );

  assert.match(
    initialization,
    /recordInitialStockArrival\([\s\S]*?session\s*\)/
  );

  assert.match(initialization, /if \(!insertedOfferId\) return false/);
  assert.match(removeSource, /mongoose\.startSession\(\)/);
  assert.match(removeSource, /session\.withTransaction/);
  assert.match(removeSource, /lockOwnerCatalog\(ownerId, session\)/);
  assert.match(removeSource, /lockPublishedProduct\(product\._id, session\)/);
  assert.match(removeSource, /assertOffersHaveNoStock\(offers\)/);

  assert.match(
    source,
    /offer\.totalQuantity !== 0[\s\S]*?offer\.reservedQuantity !== 0[\s\S]*?offer\.availableQuantity !== 0/
  );

  assert.match(source, /PRODUCT_MANAGEMENT_ERROR_CODES\.HAS_REMAINING_STOCK/);
  assert.match(removeSource, /Order\.exists\([\s\S]*?\.session\(session\)/);
  assert.match(removeSource, /'activityHistory\.productId': product\._id/);

  assert.match(
    removeSource,
    /ProductOffer\.deleteMany\(\{ _id: \{ \$in: offerIds \} \}, \{ session \}\)/
  );

  assert.match(removeSource, /OwnerProductSelection\.deleteOne/);

  assert.match(
    removeSource,
    /PRODUCT_MANAGEMENT_ERROR_CODES\.HAS_RELATED_ORDERS/
  );

  assert.doesNotMatch(
    source,
    /addProductToMyPharmacyService|removeProductFromMyPharmacyService|ProductOffer\.deleteOne/
  );
});
