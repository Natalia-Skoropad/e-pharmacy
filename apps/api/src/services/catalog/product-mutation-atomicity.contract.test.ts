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

  const addStart = source.indexOf(
    'export async function addProductToMyPharmacyService'
  );

  const removeStart = source.indexOf(
    'export async function removeProductFromMyPharmacyService'
  );

  const addSource = source.slice(addStart, removeStart);

  const removeSource = source.slice(
    removeStart,

    source.indexOf(
      '//===============================================================',
      removeStart + 100
    )
  );

  assert.match(addSource, /mongoose\.startSession\(\)/);
  assert.match(addSource, /session\.withTransaction/);
  assert.match(addSource, /ensureCatalogProductOffer\([\s\S]*?session\s*\)/);

  assert.match(
    initialization,
    /ProductOffer\.updateOne\([\s\S]*?upsert: true, session/
  );

  assert.match(
    initialization,
    /recordInitialStockArrival\([\s\S]*?session\s*\)/
  );

  assert.match(addSource, /isDuplicateProductOfferError/);
  assert.match(addSource, /PRODUCT_MANAGEMENT_ERROR_CODES\.ALREADY_ADDED/);
  assert.match(removeSource, /mongoose\.startSession\(\)/);
  assert.match(removeSource, /session\.withTransaction/);
  assert.match(removeSource, /assertOffersHaveNoStock\(\[offer\]\)/);
  assert.match(addSource, /assertOffersHaveNoStock\(offers\)/);

  assert.match(
    addSource,
    /offer\.totalQuantity !== 0[\s\S]*?offer\.reservedQuantity !== 0[\s\S]*?offer\.availableQuantity !== 0/
  );

  assert.match(
    addSource,
    /PRODUCT_MANAGEMENT_ERROR_CODES\.HAS_REMAINING_STOCK/
  );

  assert.match(removeSource, /Order\.exists\([\s\S]*?\.session\(session\)/);

  assert.match(
    removeSource,
    /ProductOffer\.deleteOne\(\{ _id: offer\._id \}, \{ session \}\)/
  );

  assert.match(
    removeSource,
    /PRODUCT_MANAGEMENT_ERROR_CODES\.HAS_RELATED_ORDERS/
  );
});
