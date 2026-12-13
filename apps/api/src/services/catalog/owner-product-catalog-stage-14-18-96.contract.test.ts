import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

import { planOwnerCatalogMigration } from '../../utils/catalog/owner-catalog-migration-plan';

import {
  initialDemoOfferPrice,
  isUntouchedInitialArrival,
} from '../../utils/catalog/demo-offer-price';

import { lastPriceUpdateStages } from '../inventory/offer-price-history';

//===================================================================

const source = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');

//===================================================================

test('owner catalog Add requires an Active owner and includes every pharmacy regardless of status', async () => {
  const service = await source(
    'src/services/catalog/owner-product-catalog.service.ts'
  );

  const add = service.slice(
    service.indexOf('export async function addOwnerCatalogProduct(')
  );

  assert.match(service, /status: requireActive\s*\? USER_STATUSES\.ACTIVE/);
  assert.match(service, /\$inc: \{ catalogRevision: 1 \}/);
  assert.match(add, /await lockOwnerCatalog\(ownerId, session\)/);
  assert.match(add, /Pharmacy\.find\(\{ ownerId \}\)/);

  assert.doesNotMatch(
    add,
    /activePharmacies|OWNER_CATALOG_ELIGIBLE_STATUSES|pharmacies\.length === 0/
  );

  assert.match(add, /await OwnerProductSelection\.updateOne/);
  assert.match(add, /for \(const pharmacy of pharmacies\)/);
  assert.match(add, /DEMO_STOCK_PHARMACY_STATUSES\.some/);

  assert.match(
    add,
    /\?\s*initialDemoOfferStockQuantity\(product\._id\)\s*:\s*0/
  );
});

//===================================================================

test('new pharmacies inherit active and blocked products with zero inventory in the owner transaction', async () => {
  const [service, creation, deletion] = await Promise.all([
    source('src/services/catalog/owner-product-catalog.service.ts'),
    source('src/services/pharmacies/pharmacy-create.service.ts'),
    source('src/services/pharmacies/pharmacy-owner-delete-draft.service.ts'),
  ]);

  const inherit = service.slice(
    service.indexOf('export async function inheritOwnerCatalogForNewPharmacy'),
    service.indexOf('export async function addOwnerCatalogProduct')
  );

  assert.match(inherit, /status: \{ \$in: \['active', 'blocked'\] \}/);
  assert.match(inherit, /quantity: 0/);

  assert.match(
    creation,
    /await lockOwnerCatalog\(ownerUserId, session, false\)[\s\S]*?Pharmacy\.create[\s\S]*?await inheritOwnerCatalogForNewPharmacy\(\s*ownerUserId,\s*pharmacy\._id,\s*session\s*\)/
  );

  assert.match(deletion, /await lockOwnerCatalog\(userId, session, false\)/);
});

//===================================================================

test('owner catalog writes are idempotent and status changes never create offers', async () => {
  const [service, offer, selection, moderation, initialization] =
    await Promise.all([
      source('src/services/catalog/owner-product-catalog.service.ts'),
      source('src/models/inventory/productOffer.model.ts'),
      source('src/models/catalog/ownerProductSelection.model.ts'),
      source('src/services/admin/pharmacies/admin.service.ts'),
      source('src/services/catalog/product-offer-initialization.service.ts'),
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
  assert.match(service, /await ensureCatalogProductOffer\(/);
  assert.match(initialization, /\$setOnInsert/);
  assert.match(initialization, /if \(!insertedOfferId\) return false/);
  assert.match(initialization, /if \(quantity === 0\) return true/);
  assert.match(initialization, /recordInitialStockArrival/);

  assert.doesNotMatch(
    moderation,
    /ensureOwnerProductOffers|ensureCatalogProductOffer/
  );

  assert.doesNotMatch(service, /ensureOwnerProductOffers/);

  const productStatus = await source(
    'src/services/admin/catalog/admin-product-status.service.ts'
  );

  assert.doesNotMatch(
    productStatus,
    /restoreMissingOffers|ensureCatalogProductOffer/
  );

  const selectionRead = service
    .split('export async function getOwnerSelectedProductIds')[1]!
    .split('export async function inheritOwnerCatalogForNewPharmacy')[0]!;

  assert.match(selectionRead, /OwnerProductSelection\.distinct\('productId'/);
  assert.doesNotMatch(selectionRead, /ProductOffer\.|Pharmacy\.distinct/);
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

test('adding to the owner catalog and creating a pharmacy share one insertion-only writer', async () => {
  const [owner, initialization] = await Promise.all([
    source('src/services/catalog/owner-product-catalog.service.ts'),
    source('src/services/catalog/product-offer-initialization.service.ts'),
  ]);

  assert.match(initialization, /session\.inTransaction\(\)/);

  assert.match(
    initialization,
    /\$setOnInsert:\s*\{\s*price:\s*quantity > 0\s*\? initialDemoOfferPrice\([\s\S]*?: 0,/
  );

  assert.doesNotMatch(initialization, /\$set:\s*\{/);
  assert.match(initialization, /upsert: true, session, timestamps: false/);

  assert.match(
    initialization,
    /if \(!insertedOfferId\) return false[\s\S]*?if \(quantity === 0\) return true[\s\S]*?recordInitialStockArrival/
  );

  assert.match(initialization, /quantity > 0 && !arrivalComment/);

  const inherit = owner
    .split('export async function inheritOwnerCatalogForNewPharmacy')[1]!
    .split('export async function addOwnerCatalogProduct')[0]!;

  const add = owner.split('export async function addOwnerCatalogProduct')[1]!;

  for (const caller of [inherit, add]) {
    assert.match(caller, /ensureCatalogProductOffer\(/);
    assert.doesNotMatch(
      caller,
      /initialDemoOfferPrice\(|recordInitialStockArrival\(|ProductOffer\.create\(|ProductOffer\.updateOne\(/
    );
  }

  assert.match(inherit, /quantity: 0/);

  assert.match(
    add,
    /!product\.reactivatedAt\s*&&\s*DEMO_STOCK_PHARMACY_STATUSES\.some/
  );

  assert.match(
    add,
    /\?\s*initialDemoOfferStockQuantity\(product\._id\)\s*:\s*0/
  );
});

//===================================================================

test('development seed creates canonical selections and complete zero-stock inherited offers', async () => {
  const seed = await source('src/scripts/seeds/seed.ts');

  assert.match(seed, /OwnerProductSelection\.deleteMany\(\{\}\)/);
  assert.match(seed, /status === 'blocked'\s*\? 0/);
  assert.match(seed, /index < 2 && !remainingStock && !unfinishedOrder/);

  const finalize = seed
    .split('async function seedOwnerCatalogRelations')[1]!
    .split('async function seedDatabase')[0]!;

  assert.match(finalize, /session\.withTransaction/);

  assert.match(
    finalize,
    /collection\(OwnerProductSelection\.collection\.name\)\.insertMany/
  );

  assert.match(
    finalize,
    /collection\(ProductOffer\.collection\.name\)\.insertMany[\s\S]*?totalQuantity: 0,\s*reservedQuantity: 0,\s*availableQuantity: 0/
  );

  assert.match(
    finalize,
    /verified\.missingSelections\s*\|\|\s*verified\.missingOffers/
  );

  assert.doesNotMatch(
    finalize,
    /StockMovement\.insertMany|ProductOffer\.update/
  );

  assert.match(seed, /await seedOwnerCatalogRelations\(\)/);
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

  const stages = lastPriceUpdateStages('stockmovements', 'offerId');
  const lookup = stages[0];

  assert.ok('$lookup' in lookup);
  assert.equal(lookup.$lookup.localField, 'offerId');

  assert.deepEqual(lookup.$lookup.pipeline?.[0], {
    $match: {
      eventType: 'arrival',
      source: 'pharmacy_stock',
      stockDelta: { $gt: 0 },
    },
  });

  assert.deepEqual(lookup.$lookup.pipeline?.[1], {
    $sort: { occurredAt: -1, _id: -1 },
  });

  const serialized = JSON.stringify(stages);

  assert.match(
    serialized,
    /Initial stock added from the owner-wide product catalog/
  );

  assert.match(serialized, /lastPriceUpdateReconstructed/);
  assert.doesNotMatch(serialized, /updatedAt/);

  const admin = await source(
    'src/services/admin/catalog/admin-product-pharmacies.service.ts'
  );

  assert.match(
    admin,
    /lastPriceUpdateStages\(StockMovement.collection.name, 'offerId'\)/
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

//===================================================================

const migrationId = (value: number) => value.toString(16).padStart(24, '0');
const migrationDate = new Date('2026-01-01T10:00:00Z');

//===================================================================

function migrationFixture() {
  const ownerId = migrationId(1);
  const otherOwnerId = migrationId(2);
  const productId = migrationId(100);
  const blockedProductId = migrationId(101);

  const statuses = [
    'active',
    'on_moderation',
    'new',
    'on_verification',
    'blocked',
    'on_reactivation',
  ];

  return {
    owners: [
      { id: ownerId, status: 'active' },
      { id: otherOwnerId, status: 'blocked' },
    ],

    pharmacies: statuses.map((status, i) => ({
      id: migrationId(i + 10),
      ownerId,
      status,
    })),

    products: [
      { id: productId, status: 'active' },
      { id: blockedProductId, status: 'blocked' },
    ],

    selections: [
      {
        id: migrationId(200),
        ownerId,
        productId: blockedProductId,
        createdAt: migrationDate,
      },
    ],

    offers: [
      {
        id: migrationId(300),
        pharmacyId: migrationId(10),
        productId,
        createdAt: migrationDate,
        price: 290,
        totalQuantity: 107,
        reservedQuantity: 2,
        availableQuantity: 105,
      },
    ],
  };
}

//===================================================================

test('migration preview preserves the legacy union and plans offers across every pharmacy status', () => {
  const fixture = migrationFixture();
  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.expectedSelections, 2);
  assert.equal(result.expectedOffers, 12);
  assert.equal(result.missingSelections, 1);
  assert.equal(result.missingOffers, 11);
  assert.equal(result.ownersNeedingBackfill, 1);

  assert.deepEqual(result.missingOffersByPharmacyStatus, {
    on_moderation: 2,
    new: 2,
    on_verification: 2,
    blocked: 2,
    on_reactivation: 2,
    active: 1,
  });

  assert.deepEqual(result.missingOffersByProductStatus, {
    blocked: 6,
    active: 5,
  });

  assert.deepEqual(result.blockingIssues, {});

  assert.deepEqual(result.missingSelectionSamples, [
    {
      ownerId: migrationId(1),
      productId: migrationId(100),
      earliestKnownDate: migrationDate.toISOString(),
    },
  ]);

  assert.equal(fixture.offers[0].price, 290);
  assert.equal(fixture.offers[0].totalQuantity, 107);
  assert.equal(fixture.offers[0].reservedQuantity, 2);
});

//===================================================================

test('migration preview retains selection-only owners, including blocked owners without pharmacies', () => {
  const fixture = migrationFixture();

  fixture.selections.push({
    id: migrationId(201),
    ownerId: migrationId(2),
    productId: migrationId(100),
    createdAt: migrationDate,
  });

  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.expectedSelections, 3);
  assert.equal(result.expectedOffers, 12);
  assert.equal(result.ownersWithoutPharmacies, 1);
  assert.equal(result.selectionsWithoutPharmacies, 1);
  assert.equal(result.missingOffers, 11);
  assert.deepEqual(result.blockingIssues, {});
});

//===================================================================

test('legacy selection backfill uses the earliest known offer creation date without modifying an existing selection', () => {
  const fixture = migrationFixture();
  const earlier = new Date('2025-06-01T12:00:00Z');

  fixture.offers.push({
    ...fixture.offers[0],
    id: migrationId(301),
    pharmacyId: migrationId(11),
    createdAt: earlier,
  });

  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.missingSelections, 1);

  assert.equal(
    result.missingSelectionSamples[0].earliestKnownDate,
    earlier.toISOString()
  );

  assert.equal(fixture.selections[0].createdAt, migrationDate);
  assert.equal(result.missingOffers, 10);
});

//===================================================================

test('preview reports malformed links, duplicate relations, invalid stock and missing dates without proposing invented data', () => {
  const fixture = migrationFixture();

  fixture.selections.push({ ...fixture.selections[0], id: migrationId(201) });

  fixture.selections.push({
    ...fixture.selections[0],
    id: migrationId(202),
    productId: migrationId(999),
  });

  fixture.offers[0].createdAt = new Date(NaN);
  fixture.offers[0].availableQuantity = 5;
  fixture.offers.push({ ...fixture.offers[0], id: migrationId(301) });

  fixture.offers.push({
    ...fixture.offers[0],
    id: migrationId(302),
    pharmacyId: migrationId(999),
  });

  fixture.offers.push({
    ...fixture.offers[0],
    id: migrationId(303),
    pharmacyId: migrationId(12),
    productId: migrationId(101),
    createdAt: migrationDate,
  });

  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.blockingIssues.duplicate_owner_selection, 1);
  assert.equal(result.blockingIssues.invalid_owner_selection_reference, 1);
  assert.equal(result.blockingIssues.duplicate_pharmacy_offer, 1);
  assert.equal(result.blockingIssues.invalid_offer_reference, 1);
  assert.equal(result.blockingIssues.invalid_stock_invariant, 3);
  assert.equal(result.blockingIssues.blocked_product_with_stock, 1);
  assert.equal(result.blockingIssues.draft_pharmacy_with_stock, 1);
  assert.equal(result.blockingIssues.missing_selection_without_known_date, 1);
  assert.equal(result.missingSelectionSamples[0].earliestKnownDate, null);
});

//===================================================================

test('migration preview is clean after all owner and pharmacy relations exist, including zero-stock placeholders', () => {
  const fixture = migrationFixture();

  fixture.selections.push({
    id: migrationId(201),
    ownerId: migrationId(1),
    productId: migrationId(100),
    createdAt: migrationDate,
  });

  for (const pharmacy of fixture.pharmacies) {
    for (const product of fixture.products) {
      if (
        fixture.offers.some(
          (offer) =>
            offer.pharmacyId === pharmacy.id && offer.productId === product.id
        )
      )
        continue;

      fixture.offers.push({
        id: migrationId(400 + fixture.offers.length),
        pharmacyId: pharmacy.id,
        productId: product.id,
        createdAt: migrationDate,
        price: 0,
        totalQuantity: 0,
        reservedQuantity: 0,
        availableQuantity: 0,
      });
    }
  }

  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.missingSelections, 0);
  assert.equal(result.missingOffers, 0);
  assert.equal(result.ownersNeedingBackfill, 0);
  assert.deepEqual(result.warnings, {});
  assert.deepEqual(result.blockingIssues, {});
});

//===================================================================

test('diagnostic only reads projected catalog data and has no apply or index creation mode', async () => {
  const script = await source(
    'src/scripts/diagnostics/diagnose-owner-catalog-migration.ts'
  );

  assert.match(script, /arg !== '--test-db'/);
  assert.match(script, /autoIndex: false/);
  assert.match(script, /autoCreate: false/);

  assert.match(
    script,
    /testDb && uri === process\.env\.MONGODB_URI\?\.trim\(\)/
  );

  assert.match(script, /mode: 'read-only-preview'/);

  const snapshotReader = await source(
    'src/scripts/diagnostics/owner-catalog-snapshot.ts'
  );

  assert.match(snapshotReader, /\.indexes\(\)/);

  assert.doesNotMatch(
    snapshotReader,
    /\.(?:insertMany|updateOne|deleteOne|createIndex|createIndexes|bulkWrite)\s*\(/
  );

  assert.doesNotMatch(
    script,
    /\.(?:updateOne|updateMany|insertOne|insertMany|deleteOne|deleteMany|bulkWrite|createIndex|createIndexes|createCollection|dropIndex|dropIndexes|save)\s*\(/
  );

  assert.doesNotMatch(script, /\$(?:out|merge)\b/);
});

//===================================================================

test('blocked product stock report lists every affected offer, including beyond the sample limit', () => {
  const fixture = migrationFixture();
  const productId = migrationId(101);

  for (let i = 0; i < 25; i++) {
    const pharmacyId = migrationId(500 + i);

    fixture.pharmacies.push({
      id: pharmacyId,
      ownerId: migrationId(1),
      status: 'blocked',
    });

    fixture.offers.push({
      ...fixture.offers[0],
      id: migrationId(600 + i),
      pharmacyId,
      productId,
    });
  }

  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.blockingIssues.blocked_product_with_stock, 25);
  assert.equal(result.issueSamples.length, 20);
  assert.equal(result.blockedProductStockDetails.length, 1);

  const [group] = result.blockedProductStockDetails;

  assert.equal(group.productId, productId);
  assert.equal(group.affectedOffers, 25);
  assert.equal(group.totalQuantity, 2675);
  assert.equal(group.reservedQuantity, 50);
  assert.equal(group.availableQuantity, 2625);
  assert.equal(group.offers.length, 25);
  assert.equal(group.offers[24].offerId, migrationId(624));
  assert.equal(group.offers[24].pharmacyStatus, 'blocked');
  assert.equal(fixture.offers[25].totalQuantity, 107);
});

//===================================================================

test('blocked product report does not invent a total for malformed stock', () => {
  const fixture = migrationFixture();

  fixture.offers[0].productId = migrationId(101);
  fixture.offers[0].totalQuantity = NaN;

  const result = planOwnerCatalogMigration(fixture);

  assert.equal(result.blockingIssues.invalid_stock_invariant, 1);
  assert.equal(result.blockedProductStockDetails[0].totalQuantity, null);
});

//===================================================================

test('blocked product order diagnostics count distinct orders rather than matching order lines', async () => {
  const script = await source(
    'src/scripts/diagnostics/diagnose-owner-catalog-migration.ts'
  );

  assert.match(script, /Order\.collection\.name/);

  assert.match(
    script,
    /productId: '\$items\.productId',\s*orderId: '\$_id',\s*status: '\$status'/
  );

  assert.match(script, /\['new', 'in_progress'\]/);
  assert.match(script, /blockedProductStockDetails,/);
});

//===================================================================

test('selection backfill plan includes every missing owner pair beyond diagnostic sample limit', () => {
  const fixture = migrationFixture();

  for (let i = 0; i < 25; i++) {
    const productId = migrationId(1000 + i);

    fixture.products.push({ id: productId, status: 'active' });

    fixture.offers.push({
      ...fixture.offers[0],
      id: migrationId(2000 + i),
      productId,
    });
  }

  const preview = planOwnerCatalogMigration(fixture);

  const full = planOwnerCatalogMigration(fixture, {
    includeMissingSelections: true,
  });

  assert.equal(preview.missingSelectionRows, undefined);
  assert.equal(full.missingSelectionSamples.length, 20);
  assert.equal(full.missingSelectionRows?.length, 26);

  for (const row of full.missingSelectionRows ?? []) {
    assert.equal(row.ownerId, migrationId(1));
    assert.equal(row.earliestKnownDate, migrationDate.toISOString());
  }

  assert.equal(fixture.selections.length, 1);
  assert.equal(fixture.offers.length, 26);
});

//===================================================================

test('selection-only migration requires explicit maintenance approval and writes only inside a verified transaction', async () => {
  const script = await source(
    'src/scripts/migrations/catalog/backfill-owner-product-selections.ts'
  );

  assert.match(script, /--expected-missing=/);
  assert.match(script, /--maintenance-approved/);
  assert.match(script, /--production-approved/);
  assert.match(script, /if \(!apply\)/);
  assert.match(script, /read-only-preview/);
  assert.match(script, /session\.withTransaction/);

  assert.match(
    script,
    /db\.collection\(\s*OwnerProductSelection\.collection\.name\s*\)/
  );

  assert.match(script, /collection\.insertMany/);
  assert.match(script, /verified\.missingSelections !== 0/);
  assert.match(script, /verified\.scanned\.offers !== plan\.scanned\.offers/);

  assert.doesNotMatch(
    script,
    /\.(?:updateOne|updateMany|deleteOne|deleteMany|bulkWrite|createIndex|createIndexes)\s*\(/
  );
});

//===================================================================

test('offer backfill plans every missing pair beyond the sample limit and never changes existing inventory', () => {
  const fixture = migrationFixture();

  fixture.selections.push({
    id: migrationId(201),
    ownerId: migrationId(1),
    productId: migrationId(100),
    createdAt: migrationDate,
  });

  for (let i = 0; i < 25; i++) {
    fixture.pharmacies.push({
      id: migrationId(500 + i),
      ownerId: migrationId(1),
      status: 'blocked',
    });
  }

  const original = structuredClone(fixture);
  const preview = planOwnerCatalogMigration(fixture);

  const full = planOwnerCatalogMigration(fixture, {
    includeMissingOffers: true,
  });

  assert.equal(preview.missingOfferRows, undefined);
  assert.equal(full.missingSelections, 0);
  assert.equal(full.missingOfferSamples.length, 20);
  assert.equal(full.missingOfferRows?.length, 61);
  assert.equal(full.missingOffers, 61);
  assert.deepEqual(fixture, original);

  const rows = full.missingOfferRows ?? [];

  assert.equal(
    new Set(rows.map((row) => `${row.pharmacyId}:${row.productId}`)).size,
    61
  );

  assert.ok(rows.some((row) => row.productStatus === 'blocked'));
  assert.ok(rows.some((row) => row.pharmacyStatus === 'new'));

  assert.ok(
    !rows.some(
      (row) =>
        row.pharmacyId === fixture.offers[0].pharmacyId &&
        row.productId === fixture.offers[0].productId
    )
  );

  for (const row of rows) {
    fixture.offers.push({
      id: migrationId(1000 + fixture.offers.length),
      pharmacyId: row.pharmacyId,
      productId: row.productId,
      createdAt: migrationDate,
      price: 0,
      totalQuantity: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
    });
  }

  const verified = planOwnerCatalogMigration(fixture, {
    includeMissingOffers: true,
  });

  assert.equal(verified.scanned.offers, 62);
  assert.equal(verified.missingOffers, 0);
  assert.deepEqual(verified.missingOfferRows, []);
  assert.deepEqual(verified.blockingIssues, {});
  assert.deepEqual(verified.warnings, {});
  assert.deepEqual(fixture.offers[0], original.offers[0]);
  assert.deepEqual(fixture.selections, original.selections);
});

//===================================================================

test('offer-only migration refuses incomplete selection backfill and missing offers with historical operations', async () => {
  const script = await source(
    'src/scripts/migrations/catalog/backfill-owner-product-offers.ts'
  );

  assert.match(script, /includeMissingOffers: true/);
  assert.match(script, /plan\.missingSelections !== 0/);
  assert.match(script, /blockingIssues\.missing_owner_selections/);
  assert.match(script, /StockMovement\.collection\.name/);
  assert.match(script, /Order\.collection\.name/);
  assert.match(script, /'activityHistory\.productId'/);
  assert.match(script, /missing_offer_with_stock_history/);
  assert.match(script, /missing_offer_with_order_history/);
  assert.match(script, /Object\.keys\(blockingIssues\)\.length === 0/);
  assert.match(script, /--maintenance-approved/);
  assert.match(script, /--production-approved/);
  assert.match(script, /--expected-missing=/);
  assert.match(script, /mode: 'read-only-preview'/);
  assert.match(script, /session\.withTransaction/);
  assert.match(script, /db\.collection\(ProductOffer\.collection\.name\)/);
  assert.match(script, /collection\.insertMany/);
  assert.match(script, /price: 0,/);
  assert.doesNotMatch(script, /initialDemoOfferPrice\(/);

  assert.match(
    script,
    /totalQuantity: 0,\s*reservedQuantity: 0,\s*availableQuantity: 0/
  );

  assert.match(script, /verified\.plan\.missingOffers !== 0/);

  assert.match(
    script,
    /verified\.plan\.scanned\.selections !== plan\.scanned\.selections/
  );

  assert.doesNotMatch(
    script,
    /\.(?:updateOne|updateMany|deleteOne|deleteMany|bulkWrite|createIndex|createIndexes)\s*\(/
  );

  assert.doesNotMatch(script, /recordInitialStockArrival/);
});

//===================================================================

test('empty offer repair is opt-in and preserves genuine movements and order history', async () => {
  const script = await source(
    'src/scripts/migrations/catalog/repair-empty-offer-prices.ts'
  );

  assert.match(script, /read-only-preview/);
  assert.match(script, /--expected-count=/);
  assert.match(script, /session\.withTransaction/);

  assert.match(
    script,
    /totalQuantity: 0,\s*reservedQuantity: 0,\s*availableQuantity: 0/
  );

  assert.match(script, /rows\.length !== fabricated\.length/);
  assert.match(script, /activityHistory\.productOfferId/);
  assert.match(script, /stockDelta: 0/);
  assert.match(script, /preActivationWithStock !== 0/);
  assert.match(script, /\$set: \{ price: 0 \}/);
});
