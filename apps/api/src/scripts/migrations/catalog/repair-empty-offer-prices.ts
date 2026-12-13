import 'dotenv/config';
import mongoose, { type ClientSession, Types } from 'mongoose';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

//===================================================================

// Only the exact fabricated zero-unit arrival from the old read path is removable.
const legacyComment =
  'Initial stock quantity added to the pharmacy warehouse. Legacy history was reconstructed from existing orders.';

const emptyBalance = {
  totalQuantity: 0,
  reservedQuantity: 0,
  availableQuantity: 0,
};

const falseArrival = {
  eventType: 'arrival',
  source: 'pharmacy_stock',
  comment: legacyComment,
  quantity: 0,
  stockDelta: 0,
  reservedDelta: 0,
  availableDelta: 0,
  stockAfter: 0,
  reservedAfter: 0,
  availableAfter: 0,
  orderId: { $exists: false },
};

//===================================================================

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const testDb = args.includes('--test-db');
  const countArgs = args.filter((arg) => arg.startsWith('--expected-count='));
  const expected = countArgs[0]?.slice('--expected-count='.length);

  if (
    new Set(args).size !== args.length ||
    countArgs.length > 1 ||
    args.some(
      (arg) =>
        ![
          '--apply',
          '--test-db',
          '--maintenance-approved',
          '--production-approved',
        ].includes(arg) && !arg.startsWith('--expected-count=')
    ) ||
    (expected !== undefined &&
      (!/^\d+$/.test(expected) || !Number.isSafeInteger(Number(expected))))
  )
    throw new Error('Invalid arguments.');

  if (
    apply &&
    (!args.includes('--maintenance-approved') ||
      (!testDb && !args.includes('--production-approved')) ||
      expected === undefined)
  )
    throw new Error(
      'Apply requires explicit maintenance/database approval and --expected-count from preview.'
    );

  const uri = (
    testDb ? process.env.E_PHARMACY_TEST_MONGODB_URI : process.env.MONGODB_URI
  )?.trim();

  if (!uri || (testDb && uri === process.env.MONGODB_URI?.trim()))
    throw new Error('A distinct selected database URI is required.');

  await mongoose.connect(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10000,
  });

  try {
    const db = mongoose.connection.db;

    if (!db) throw new Error('Database unavailable.');

    const offers = db.collection<{
      _id: Types.ObjectId;
      productId: Types.ObjectId;
      pharmacyId: Types.ObjectId;
      price: number;
    }>(ProductOffer.collection.name);

    type RelatedItem = {
      productOfferId?: Types.ObjectId;
      productId?: Types.ObjectId;
    };

    const movements = db.collection<{
      _id: Types.ObjectId;
      productOfferId: Types.ObjectId;
      productId: Types.ObjectId;
      pharmacyId: Types.ObjectId;
      unitPrice: number;
      eventType: string;
      source: string;
      comment: string;
      quantity?: number;
      stockDelta: number;
      reservedDelta: number;
      availableDelta: number;
      stockAfter: number;
      reservedAfter: number;
      availableAfter: number;
      orderId?: Types.ObjectId;
    }>(StockMovement.collection.name);

    const orders = db.collection<{
      pharmacyId: Types.ObjectId;
      items?: RelatedItem[];
      activityHistory?: RelatedItem[];
    }>(Order.collection.name);

    const pharmacies = db.collection(Pharmacy.collection.name);

    async function inspect(session?: ClientSession) {
      const empty = await offers.find(emptyBalance, { session }).toArray();

      const candidates: {
        offerId: Types.ObjectId;
        price: number;
        movementIds: Types.ObjectId[];
      }[] = [];

      let preservedHistory = 0;

      const pharmacyRows = await pharmacies
        .find({}, { session, projection: { _id: 1 } })
        .toArray();

      const pharmacyIds = new Set(pharmacyRows.map((row) => String(row._id)));

      // Batch reads to keep the maintenance transaction short even on a remote database.
      for (let offset = 0; offset < empty.length; offset += 100) {
        const batch = empty.slice(offset, offset + 100);
        const ids = batch.map((offer) => offer._id);

        const pairs = batch.map((offer) => ({
          productId: offer.productId,
          pharmacyId: offer.pharmacyId,
        }));

        const relations = { $or: [{ productOfferId: { $in: ids } }, ...pairs] };

        const projection = {
          _id: 1,
          productOfferId: 1,
          pharmacyId: 1,
          productId: 1,
          unitPrice: 1,
        };

        const allRows = await movements
          .find(relations, { session, projection })
          .toArray();

        const falseRows = await movements
          .find({ ...relations, ...falseArrival }, { session, projection })
          .toArray();

        const orderRows = await orders
          .find(
            {
              $or: [
                { 'items.productOfferId': { $in: ids } },
                { 'activityHistory.productOfferId': { $in: ids } },

                ...pairs.flatMap((pair) => [
                  {
                    pharmacyId: pair.pharmacyId,
                    'items.productId': pair.productId,
                  },
                  {
                    pharmacyId: pair.pharmacyId,
                    'activityHistory.productId': pair.productId,
                  },
                ]),
              ],
            },
            {
              session,
              projection: {
                pharmacyId: 1,
                'items.productOfferId': 1,
                'items.productId': 1,
                'activityHistory.productOfferId': 1,
                'activityHistory.productId': 1,
              },
            }
          )
          .toArray();

        for (const offer of batch) {
          const samePair = (row: {
            pharmacyId?: unknown;
            productId?: unknown;
          }) =>
            String(row.pharmacyId) === String(offer.pharmacyId) &&
            String(row.productId) === String(offer.productId);

          const rows = allRows.filter(
            (row) =>
              String(row.productOfferId) === String(offer._id) || samePair(row)
          );

          const fabricated = falseRows.filter(
            (row) =>
              String(row.productOfferId) === String(offer._id) &&
              samePair(row) &&
              row.unitPrice === offer.price
          );

          if (offer.price === 0 && fabricated.length === 0) continue;

          if (
            rows.length !== fabricated.length ||
            !Number.isFinite(offer.price) ||
            offer.price < 0
          ) {
            preservedHistory++;
            continue;
          }

          const historicalOrder = orderRows.some((order) =>
            [...(order.items ?? []), ...(order.activityHistory ?? [])].some(
              (item) =>
                String(item.productOfferId) === String(offer._id) ||
                samePair({
                  pharmacyId: order.pharmacyId,
                  productId: item.productId,
                })
            )
          );

          if (historicalOrder || !pharmacyIds.has(String(offer.pharmacyId))) {
            preservedHistory++;
            continue;
          }

          candidates.push({
            offerId: offer._id,
            price: offer.price,
            movementIds: fabricated.map((row) => row._id),
          });
        }
      }

      const preActivation = await pharmacies
        .find(
          { status: { $in: ['new', 'on_verification'] } },
          { session, projection: { _id: 1 } }
        )
        .toArray();

      const preActivationWithStock = await offers.countDocuments(
        {
          pharmacyId: { $in: preActivation.map((row) => row._id) },

          $or: [
            { totalQuantity: { $ne: 0 } },
            { reservedQuantity: { $ne: 0 } },
            { availableQuantity: { $ne: 0 } },
          ],
        },
        { session }
      );

      return { candidates, preservedHistory, preActivationWithStock };
    }

    const report = (result: Awaited<ReturnType<typeof inspect>>) => ({
      database: db.databaseName,
      candidates: result.candidates.length,
      pricesToReset: result.candidates.filter((row) => row.price > 0).length,

      fabricatedArrivalsToRemove: result.candidates.reduce(
        (total, row) => total + row.movementIds.length,
        0
      ),

      preservedHistory: result.preservedHistory,
      preActivationWithStock: result.preActivationWithStock,

      samples: result.candidates.slice(0, 10).map((row) => ({
        offerId: String(row.offerId),
        oldPrice: row.price,
        fabricatedArrivals: row.movementIds.length,
      })),
    });

    if (!apply) {
      console.log(
        JSON.stringify(
          { mode: 'read-only-preview', ...report(await inspect()) },
          null,
          2
        )
      );

      return;
    }

    const session = await mongoose.startSession();

    try {
      const applied = await session.withTransaction(
        async () => {
          const current = await inspect(session);

          if (
            current.candidates.length !== Number(expected) ||
            current.preActivationWithStock !== 0
          )
            throw new Error(
              'Unexpected candidate count or stock in pre-activation pharmacies. Repeat preview and investigate.'
            );

          const prices = current.candidates.filter((row) => row.price > 0);

          if (prices.length) {
            const updated = await offers.bulkWrite(
              prices.map((row) => ({
                updateOne: {
                  filter: {
                    _id: row.offerId,
                    price: row.price,
                    ...emptyBalance,
                  },

                  update: { $set: { price: 0 } },
                },
              })),
              { session }
            );

            if (updated.modifiedCount !== prices.length)
              throw new Error('Offer changed during repair.');
          }

          const arrivals = current.candidates.filter(
            (row) => row.movementIds.length
          );

          if (arrivals.length) {
            const deleted = await movements.bulkWrite(
              arrivals.map((row) => ({
                deleteMany: {
                  filter: {
                    _id: { $in: row.movementIds },
                    productOfferId: row.offerId,
                    ...falseArrival,
                  },
                },
              })),
              { session }
            );

            if (
              deleted.deletedCount !==
              arrivals.reduce((total, row) => total + row.movementIds.length, 0)
            )
              throw new Error('Movement changed during repair.');
          }

          const verified = await inspect(session);

          if (
            verified.candidates.length !== 0 ||
            verified.preActivationWithStock !== 0
          )
            throw new Error(
              'Repair verification failed; transaction rolled back.'
            );

          return report(current);
        },

        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }
      );

      console.log(
        JSON.stringify(
          {
            mode: 'applied',
            ...applied,
            verification: report(await inspect()),
          },
          null,
          2
        )
      );
    } finally {
      await session.endSession();
    }
  } finally {
    await mongoose.disconnect();
  }
}

//===================================================================

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Empty offer repair failed.'
  );

  process.exitCode = 1;
});
