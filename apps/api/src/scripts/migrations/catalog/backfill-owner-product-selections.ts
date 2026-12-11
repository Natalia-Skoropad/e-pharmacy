import 'dotenv/config';
import mongoose, { Types, type ClientSession } from 'mongoose';

import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';
import { planOwnerCatalogMigration } from '../../../utils/catalog/owner-catalog-migration-plan';

import {
  readOwnerCatalogSnapshot,
  readOwnerCatalogUniqueIndexes,
} from '../../diagnostics/owner-catalog-snapshot';

//===================================================================

// Phase 1 only: record existing legacy owner membership. Do not create offers,
// alter stock, or switch runtime reads until the lifecycle cutover is ready.
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  const allowed = [
    '--apply',
    '--maintenance-approved',
    '--production-approved',
    '--test-db',
  ];

  const countArgs = args.filter((arg) => arg.startsWith('--expected-missing='));

  const expected =
    countArgs.length === 1
      ? countArgs[0].slice('--expected-missing='.length)
      : '';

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
      'Apply requires maintenance approval, exact expected missing count, and application database approval when applicable.'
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
      const { snapshot } = await readOwnerCatalogSnapshot(db, session);

      return planOwnerCatalogMigration(snapshot, {
        includeMissingSelections: true,
      });
    }

    const report = await inspect();

    const summary = (plan: typeof report) => ({
      database: db.databaseName,
      phase: 'owner-selections-only',
      target: testDb ? 'test' : 'application',
      uniqueIndexes: indexes,
      selections: plan.scanned.selections,
      expectedSelections: plan.expectedSelections,
      missingSelections: plan.missingSelections,
      offers: plan.scanned.offers,
      missingOffers: plan.missingOffers,
      blockingIssues: plan.blockingIssues,
      warnings: plan.warnings,
      missingSelectionSamples: plan.missingSelectionSamples,

      ready:
        indexes.ownerProduct &&
        indexes.pharmacyProduct &&
        Object.keys(plan.blockingIssues).length === 0 &&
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

    // The application and other database writers must remain stopped through
    // preview, backup, apply and verification. A transaction alone cannot lock
    // every absent legacy relation against concurrent application mutations.
    if (
      !summary(report).ready ||
      report.missingSelections !== Number(expected)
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
          const plan = await inspect(session);
          const rows = plan.missingSelectionRows;

          if (
            !summary(plan).ready ||
            !rows ||
            rows.length !== Number(expected) ||
            plan.missingSelections !== rows.length
          )
            throw new Error(
              'Catalog changed or contains issues. Repeat preview.'
            );

          if (rows.some((row) => !row.earliestKnownDate))
            throw new Error('Missing historical creation date.');

          // Only inserts in OwnerProductSelection; existing records, including
          // dates, are never overwritten. Unique compound index rejects collisions.
          const collection = db.collection(
            OwnerProductSelection.collection.name
          );

          const now = new Date();

          if (rows.length) {
            const inserted = await collection.insertMany(
              rows.map((row) => ({
                ownerId: new Types.ObjectId(row.ownerId),
                productId: new Types.ObjectId(row.productId),
                createdAt: new Date(row.earliestKnownDate!),
                updatedAt: now,
              })),

              { session, ordered: true }
            );

            if (inserted.insertedCount !== rows.length)
              throw new Error('Unexpected insert count.');
          }

          const verified = await inspect(session);

          if (
            !summary(verified).ready ||
            verified.missingSelections !== 0 ||
            verified.scanned.selections !==
              plan.scanned.selections + rows.length ||
            verified.scanned.offers !== plan.scanned.offers ||
            verified.missingOffers !== plan.missingOffers ||
            verified.expectedSelections !== plan.expectedSelections
          )
            throw new Error(
              'Post-insert verification failed; aborting transaction.'
            );

          return {
            mode: 'applied',
            insertedSelections: rows.length,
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
    'Owner selection backfill failed. Repeat preview and inspect the database before retrying.',
    error instanceof Error ? error.name : 'Error'
  );

  process.exitCode = 1;
});
