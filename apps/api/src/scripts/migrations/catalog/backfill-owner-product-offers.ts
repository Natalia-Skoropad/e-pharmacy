import 'dotenv/config';
import mongoose, { Types, type ClientSession } from 'mongoose';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { initialDemoOfferPrice } from '../../../utils/catalog/demo-offer-price';
import { planOwnerCatalogMigration } from '../../../utils/catalog/owner-catalog-migration-plan';

import { Order } from '../../../models/orders/order.model';

import {
  readOwnerCatalogSnapshot,
  readOwnerCatalogUniqueIndexes,
} from '../../diagnostics/owner-catalog-snapshot';

//===================================================================

// Phase 2: add only missing, empty pharmacy offers. All database writers must
// remain stopped from preview/backup through apply and verification.
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  const allowed = [
    '--apply',
    '--maintenance-approved',
    '--production-approved',
    '--test-db',
  ];

  const countArgs = args.filter((arg) => arg.startsWith('--expected-missing='));
  const expected = countArgs[0]?.slice('--expected-missing='.length) ?? '';
  const apply = args.includes('--apply');
  const testDb = args.includes('--test-db');

  if (
    args.some(
      (arg) => !allowed.includes(arg) && !arg.startsWith('--expected-missing=')
    ) ||
    new Set(args).size !== args.length ||
    countArgs.length > 1 ||
    (countArgs.length > 0 &&
      (!/^\d+$/.test(expected) || !Number.isSafeInteger(Number(expected))))
  ) {
    throw new Error('Invalid arguments.');
  }

  if (
    apply &&
    (!args.includes('--maintenance-approved') ||
      (!testDb && !args.includes('--production-approved')) ||
      countArgs.length !== 1)
  ) {
    throw new Error(
      'Apply requires maintenance and database approval and the exact expected missing count.'
    );
  }

  const uri = (
    testDb ? process.env.E_PHARMACY_TEST_MONGODB_URI : process.env.MONGODB_URI
  )?.trim();

  if (!uri) throw new Error('Selected MongoDB URI is required.');

  if (testDb && uri === process.env.MONGODB_URI?.trim())
    throw new Error('Test URI must differ from application URI.');

  await mongoose.connect(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    const connectedDb = mongoose.connection.db;

    if (!connectedDb) throw new Error('Database connection unavailable.');

    const db = connectedDb;
    const indexes = await readOwnerCatalogUniqueIndexes(db);

    async function inspect(session?: ClientSession) {
      const { snapshot, products } = await readOwnerCatalogSnapshot(
        db,
        session
      );

      const plan = planOwnerCatalogMigration(snapshot, {
        includeMissingOffers: true,
      });

      const rows = plan.missingOfferRows ?? [];
      const blockingIssues = { ...plan.blockingIssues };

      if (plan.missingSelections !== 0)
        blockingIssues.missing_owner_selections = plan.missingSelections;

      // A missing offer with operational history may require recovery of the
      // original offer ID/balance, not insertion of a new empty record.
      // Batch by pharmacy, retaining exact pharmacy/product membership.
      const byPharmacy = new Map<string, Types.ObjectId[]>();

      for (const row of rows) {
        const ids = byPharmacy.get(row.pharmacyId) ?? [];

        ids.push(new Types.ObjectId(row.productId));
        byPharmacy.set(row.pharmacyId, ids);
      }

      const pairs = Array.from(byPharmacy, ([pharmacyId, productIds]) => ({
        pharmacyId: new Types.ObjectId(pharmacyId),
        productIds,
      }));

      // Limit each query to a small set of pharmacies. Count documents, not
      // missing pairs; one order may include several affected products.
      for (let offset = 0; offset < pairs.length; offset += 50) {
        const batch = pairs.slice(offset, offset + 50);

        const movements = await db
          .collection(StockMovement.collection.name)
          .countDocuments(
            {
              $or: batch.map(({ pharmacyId, productIds }) => ({
                pharmacyId,
                productId: { $in: productIds },
              })),
            },
            { session }
          );

        const orders = await db
          .collection(Order.collection.name)
          .countDocuments(
            {
              $or: batch.map(({ pharmacyId, productIds }) => ({
                pharmacyId,
                $or: [
                  { 'items.productId': { $in: productIds } },
                  { 'activityHistory.productId': { $in: productIds } },
                ],
              })),
            },
            { session }
          );

        if (movements)
          blockingIssues.missing_offer_with_stock_history =
            (blockingIssues.missing_offer_with_stock_history ?? 0) + movements;

        if (orders)
          blockingIssues.missing_offer_with_order_history =
            (blockingIssues.missing_offer_with_order_history ?? 0) + orders;
      }

      return { plan, rows, products, blockingIssues };
    }

    const report = await inspect();

    const summary = ({ plan, blockingIssues }: typeof report) => ({
      database: db.databaseName,
      phase: 'pharmacy-offers-only',
      target: testDb ? 'test' : 'application',
      uniqueIndexes: indexes,
      selections: plan.scanned.selections,
      expectedSelections: plan.expectedSelections,
      missingSelections: plan.missingSelections,
      offers: plan.scanned.offers,
      expectedOffers: plan.expectedOffers,
      missingOffers: plan.missingOffers,
      missingOffersByPharmacyStatus: plan.missingOffersByPharmacyStatus,
      missingOffersByProductStatus: plan.missingOffersByProductStatus,
      initialQuantity: 0,
      initialPricePolicy: 'existing-demo-offer-price',
      blockingIssues,
      warnings: plan.warnings,
      missingOfferSamples: plan.missingOfferSamples,

      ready:
        indexes.ownerProduct &&
        indexes.pharmacyProduct &&
        Object.keys(blockingIssues).length === 0 &&
        Object.keys(plan.warnings).length === 0,
    });

    if (!apply) {
      console.log(
        JSON.stringify(
          {
            mode: 'read-only-preview',
            consistency: 'point-in-time-not-guaranteed',
            ...summary(report),
          },
          null,
          2
        )
      );
      return;
    }

    if (
      !summary(report).ready ||
      report.plan.missingOffers !== Number(expected)
    ) {
      console.log(
        JSON.stringify({ mode: 'apply-refused', ...summary(report) }, null, 2)
      );

      process.exitCode = 1;
      return;
    }

    const session = await mongoose.startSession();

    try {
      const result = await session.withTransaction(
        async () => {
          const current = await inspect(session);
          const { plan, rows, products } = current;

          if (
            !summary(current).ready ||
            rows.length !== Number(expected) ||
            plan.missingOffers !== rows.length
          )
            throw new Error(
              'Catalog changed or contains issues. Repeat preview.'
            );

          const metadata = new Map(
            products.map((product) => [String(product._id), product] as const)
          );

          const now = new Date();

          const documents = rows.map((row) => {
            const product = metadata.get(row.productId);

            if (!product) throw new Error('Product metadata missing.');

            return {
              _id: new Types.ObjectId(),
              productId: new Types.ObjectId(row.productId),
              pharmacyId: new Types.ObjectId(row.pharmacyId),

              price: initialDemoOfferPrice(
                row.productId,
                row.pharmacyId,
                typeof product.price === 'number' ? product.price : undefined
              ),

              totalQuantity: 0,
              reservedQuantity: 0,
              availableQuantity: 0,
              createdAt: now,
              updatedAt: now,
            };
          });

          // Insert only. No existing offer, selection or history is updated.
          const collection = db.collection(ProductOffer.collection.name);

          if (documents.length) {
            const inserted = await collection.insertMany(documents, {
              session,
              ordered: true,
            });

            if (inserted.insertedCount !== documents.length)
              throw new Error('Unexpected insert count.');

            const emptyOffers = await collection.countDocuments(
              {
                _id: { $in: documents.map((row) => row._id) },
                totalQuantity: 0,
                reservedQuantity: 0,
                availableQuantity: 0,
                price: { $gt: 0 },
              },
              { session }
            );

            if (emptyOffers !== documents.length)
              throw new Error('New offer verification failed.');
          }

          const verified = await inspect(session);

          if (
            !summary(verified).ready ||
            verified.plan.missingOffers !== 0 ||
            verified.plan.scanned.offers !==
              plan.scanned.offers + rows.length ||
            verified.plan.scanned.selections !== plan.scanned.selections ||
            verified.plan.expectedSelections !== plan.expectedSelections ||
            verified.plan.expectedOffers !== plan.expectedOffers
          )
            throw new Error(
              'Post-insert verification failed; aborting transaction.'
            );

          return {
            mode: 'applied',
            insertedOffers: rows.length,
            ...summary(verified),
          };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }
      );

      console.log(JSON.stringify(result, null, 2));
    } finally {
      await session.endSession();
    }
  } finally {
    await mongoose.disconnect();
  }
}

//===================================================================

main().catch((error: unknown) => {
  // Never print driver messages or connection URIs.
  console.error(
    'Pharmacy offer backfill failed. Repeat preview and inspect the database before retrying.',
    error instanceof Error ? error.name : 'Error'
  );

  process.exitCode = 1;
});
