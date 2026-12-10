import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  initialDemoOfferPrice,
  isUntouchedInitialArrival,
} from '../../utils/catalog/demo-offer-price';

//===================================================================

const source = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');

//===================================================================

test('owner catalog Add requires an Active or On moderation pharmacy before persisting selection', async () => {
  const service = await source(
    'src/services/catalog/owner-product-catalog.service.ts'
  );

  assert.match(
    service,
    /PHARMACY_STATUSES\.ACTIVE[\s\S]*?PHARMACY_STATUSES\.ON_MODERATION/
  );

  const eligibleIndex = service.indexOf('if (activePharmacies.length === 0)');

  const selectionIndex = service.indexOf(
    'await OwnerProductSelection.updateOne(',
    eligibleIndex
  );

  assert.ok(eligibleIndex >= 0 && selectionIndex > eligibleIndex);
  assert.match(service, /HTTP_STATUS\.CONFLICT/);
});

//===================================================================

test('activation sync uses idempotent offers and never initializes existing stock again', async () => {
  const [service, offer, selection, moderation] = await Promise.all([
    source('src/services/catalog/owner-product-catalog.service.ts'),
    source('src/models/inventory/productOffer.model.ts'),
    source('src/models/catalog/ownerProductSelection.model.ts'),
    source('src/services/admin/pharmacies/admin.service.ts'),
  ]);

  assert.match(
    offer,
    /productOfferSchema\.index\(\{ productId: 1, pharmacyId: 1 \}, \{ unique: true \}\)/
  );

  assert.match(
    selection,
    /schema\.index\(\{ ownerId: 1, productId: 1 \}, \{ unique: true \}\)/
  );

  assert.match(service, /ensureOwnerSelectionIndex\(\)/);
  assert.match(service, /OwnerProductSelection\.createIndexes\(\)/);
  assert.match(service, /\$setOnInsert/);
  assert.match(service, /if \(!insertedOfferId\) continue/);
  assert.match(service, /recordInitialStockArrival/);

  assert.match(
    moderation,
    /nextStatus === PHARMACY_STATUSES\.ACTIVE\s*&&\s*previousStatus !== PHARMACY_STATUSES\.ACTIVE/
  );

  assert.match(
    moderation,
    /ensureOwnerProductOffers\(\s*String\(saved\.ownerId\),\s*saved\._id,\s*session\s*\)/
  );
});

//===================================================================

test('owner reads never require the selected pharmacy membership', async () => {
  const service = await source(
    'src/services/catalog/product-management.service.ts'
  );

  const access = await source(
    'src/services/catalog/owner-product-catalog.service.ts'
  );

  assert.match(
    service,
    /if \(query\.ownerCatalog && actor\.role === USER_ROLES\.PHARMACY\)/
  );

  assert.match(
    service,
    /offerVisibility: \{ mode: 'owner-management', pharmacyIds \}/
  );

  assert.doesNotMatch(access, /Pharmacy\.exists\(\{ ownerId: userId \}\)/);
});

//===================================================================

test('temporary offer prices preserve positive legacy prices and generate a stable positive fallback per pharmacy', () => {
  const productId = '6b197581a27fdaba42bca92a';
  const pharmacyId = '6ac75e170642845c5d27fd6c';
  const fallback = initialDemoOfferPrice(productId, pharmacyId);

  assert.equal(fallback, 290);

  for (const missing of [undefined, null, 0, -1, NaN, Infinity]) {
    assert.equal(
      initialDemoOfferPrice(productId, pharmacyId, missing),
      fallback
    );
  }

  assert.equal(initialDemoOfferPrice(productId, pharmacyId, 120.55), 120.55);

  assert.equal(
    initialDemoOfferPrice(productId.toUpperCase(), pharmacyId.toUpperCase()),
    fallback
  );

  const prices = Array.from({ length: 32 }, (_, i) =>
    initialDemoOfferPrice(productId, i.toString(16).padStart(24, '0'))
  );

  assert.ok(prices.every((price) => price >= 200 && price <= 299));
  assert.ok(new Set(prices).size > 1);
});

//===================================================================

test('all three offer initialization paths use the same fallback only on insertion', async () => {
  const [owner, single, reactivation] = await Promise.all([
    source('src/services/catalog/owner-product-catalog.service.ts'),
    source('src/services/catalog/product-management.service.ts'),
    source('src/services/admin/catalog/admin-product-status.service.ts'),
  ]);

  assert.match(owner, /\$setOnInsert:\s*\{\s*price: initialDemoOfferPrice\(/);

  assert.match(
    single,
    /ProductOffer\.create\([\s\S]*?price: initialDemoOfferPrice\(/
  );

  assert.match(
    reactivation,
    /\$setOnInsert:\s*\{\s*price: initialDemoOfferPrice\([\s\S]*?totalQuantity: 0/
  );

  assert.match(owner, /product\.reactivatedAt \? 0 : initialQuantity/);
  assert.match(single, /current\.reactivatedAt\s*\? 0/);
});

//===================================================================

test('existing demo price repair is opt-in, product-scoped and excludes used offers', async () => {
  const migration = await source(
    'src/scripts/migrations/catalog/backfill-demo-offer-prices.ts'
  );

  assert.match(migration, /--product-id=/);
  assert.match(migration, /args\.includes\('--apply'\)/);
  assert.match(migration, /--maintenance-approved/);
  assert.match(migration, /--production-approved/);

  assert.match(
    migration,
    /offers\s*\.find\(\s*\{\s*productId\s*\}\s*,\s*\{\s*session\s*\}\s*\)/
  );

  assert.match(migration, /offer\.price !== 0/);
  assert.match(migration, /orders\.findOne/);
  assert.match(migration, /carts\.findOne/);
  assert.match(migration, /isUntouchedInitialArrival/);
  assert.match(migration, /if \(apply\) \{[\s\S]*?offers\.updateOne/);
  assert.match(migration, /session\.withTransaction/);

  assert.doesNotMatch(
    migration,
    /movements\.(?:updateOne|updateMany|deleteOne|deleteMany)|orders\.(?:updateOne|updateMany|deleteOne|deleteMany)/
  );
});

//===================================================================

test('demo repair accepts only a matching untouched zero-price synthetic arrival', () => {
  const productId = '6b197581a27fdaba42bca92a';
  const pharmacyId = '6ac75e170642845c5d27fd6c';

  const offer = {
    productId,
    pharmacyId,
    price: 0,
    totalQuantity: 107,
    reservedQuantity: 0,
    availableQuantity: 107,
  };

  const movement = {
    productId,
    pharmacyId,
    eventType: 'arrival',
    source: 'pharmacy_stock',
    comment: 'Initial stock added from the owner-wide product catalog.',
    unitPrice: 0,
    stockDelta: 107,
    reservedDelta: 0,
    availableDelta: 107,
    stockAfter: 107,
    reservedAfter: 0,
    availableAfter: 107,
  };

  assert.equal(isUntouchedInitialArrival(offer, [movement]), true);
  assert.equal(isUntouchedInitialArrival(offer, []), false);
  assert.equal(isUntouchedInitialArrival(offer, [movement, movement]), false);

  assert.equal(
    isUntouchedInitialArrival({ ...offer, price: 25 }, [movement]),
    false
  );

  assert.equal(
    isUntouchedInitialArrival(
      { ...offer, reservedQuantity: 1, availableQuantity: 106 },
      [movement]
    ),
    false
  );

  assert.equal(
    isUntouchedInitialArrival({ ...offer, totalQuantity: 100 }, [movement]),
    false
  );

  assert.equal(
    isUntouchedInitialArrival(offer, [{ ...movement, orderId: 'order' }]),
    false
  );

  assert.equal(
    isUntouchedInitialArrival(offer, [{ ...movement, pharmacyId: 'other' }]),
    false
  );

  assert.equal(
    isUntouchedInitialArrival(offer, [
      { ...movement, comment: 'Manual arrival' },
    ]),
    false
  );

  assert.equal(
    isUntouchedInitialArrival(offer, [{ ...movement, unitPrice: 100 }]),
    false
  );
});
