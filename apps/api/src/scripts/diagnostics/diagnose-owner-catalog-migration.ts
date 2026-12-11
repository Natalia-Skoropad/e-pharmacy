import 'dotenv/config';
import mongoose, { Types } from 'mongoose';

import { Order } from '../../models/orders/order.model';
import { planOwnerCatalogMigration } from '../../utils/catalog/owner-catalog-migration-plan';

import {
  readOwnerCatalogSnapshot,
  readOwnerCatalogUniqueIndexes,
} from './owner-catalog-snapshot';

//===================================================================

// Deliberately no apply mode. Old runtime deletion/activation rules cannot
// safely coexist with the new all-pharmacy offer topology.
const id = (value: unknown) =>
  value instanceof Types.ObjectId ? value.toHexString() : '';

//===================================================================

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length > 1 || args.some((arg) => arg !== '--test-db'))
    throw new Error(
      'Only --test-db is accepted; this diagnostic has no write mode.'
    );

  const testDb = args.includes('--test-db');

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
    const db = mongoose.connection.db;

    if (!db) throw new Error('Database connection unavailable.');

    const { snapshot, products } = await readOwnerCatalogSnapshot(db);
    const result = planOwnerCatalogMigration(snapshot);

    const affectedIds = result.blockedProductStockDetails.map(
      (row) => new Types.ObjectId(row.productId)
    );

    const orderCounts = affectedIds.length
      ? await db
          .collection(Order.collection.name)
          .aggregate<{
            _id: Types.ObjectId;
            orders: number;
            unfinishedOrders: number;
          }>([
            { $match: { 'items.productId': { $in: affectedIds } } },
            { $unwind: '$items' },
            { $match: { 'items.productId': { $in: affectedIds } } },
            {
              $group: {
                _id: {
                  productId: '$items.productId',
                  orderId: '$_id',
                  status: '$status',
                },
              },
            },
            {
              $group: {
                _id: '$_id.productId',
                orders: { $sum: 1 },

                unfinishedOrders: {
                  $sum: {
                    $cond: [
                      { $in: ['$_id.status', ['new', 'in_progress']] },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ])
          .toArray()
      : [];

    const productMetadata = new Map(
      products.map((row) => [id(row._id), row] as const)
    );

    const ordersByProduct = new Map(
      orderCounts.map((row) => [id(row._id), row] as const)
    );

    const blockedProductStockDetails = result.blockedProductStockDetails.map(
      (row) => ({
        ...row,
        productName: productMetadata.get(row.productId)?.name ?? null,
        article: productMetadata.get(row.productId)?.article ?? null,
        orders: ordersByProduct.get(row.productId)?.orders ?? 0,

        unfinishedOrders:
          ordersByProduct.get(row.productId)?.unfinishedOrders ?? 0,
      })
    );

    console.log(
      JSON.stringify(
        {
          database: db.databaseName,
          mode: 'read-only-preview',
          target: testDb ? 'test' : 'application',

          // Multiple reads, not a transaction snapshot. Stop writers for a stable
          // migration plan and repeat the preview before an eventual apply.
          consistency: 'point-in-time-not-guaranteed',
          uniqueIndexes: await readOwnerCatalogUniqueIndexes(db),
          ...result,
          blockedProductStockDetails,
        },
        null,
        2
      )
    );
  } finally {
    await mongoose.disconnect();
  }
}

//===================================================================

main().catch((error: unknown) => {
  // Raw driver errors may contain connection details.
  console.error(
    'Owner catalog preview failed.',
    error instanceof Error ? error.name : 'Error'
  );

  process.exitCode = 1;
});
