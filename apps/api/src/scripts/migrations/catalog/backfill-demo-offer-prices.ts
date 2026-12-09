import 'dotenv/config';
import mongoose, { Types, type ClientSession } from 'mongoose';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { Order } from '../../../models/orders/order.model';
import { Cart } from '../../../models/cart/cart.model';
import { Product } from '../../../models/catalog/product.model';

import {
  initialDemoOfferPrice,
  isUntouchedInitialArrival,
} from '../../../utils/catalog/demo-offer-price';

import { lockActiveProduct } from '../../../services/catalog/product-inventory-lock';

//===================================================================

// Explicitly scoped test-data correction. Preview by default; never edits orders,
// historical stock movements, existing positive prices, or stock quantities.
type Offer = {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  pharmacyId: Types.ObjectId;
  price: number;
  totalQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  updatedAt?: Date;
};

//===================================================================

type Movement = {
  productId: Types.ObjectId;
  pharmacyId: Types.ObjectId;
  productOfferId: Types.ObjectId;
  eventType: string;
  source: string;
  comment: string;
  orderId?: Types.ObjectId;
  stockDelta: number;
  reservedDelta: number;
  availableDelta: number;
  stockAfter: number;
  reservedAfter: number;
  availableAfter: number;
  unitPrice: number;
};

//===================================================================

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const idArgs = args.filter((arg) => arg.startsWith('--product-id='));
  const id = idArgs[0]?.slice('--product-id='.length) ?? '';

  const allowed = [
    '--apply',
    '--maintenance-approved',
    '--production-approved',
    '--test-db',
  ];

  if (
    idArgs.length !== 1 ||
    !/^[a-f0-9]{24}$/i.test(id) ||
    args.some(
      (arg) => !arg.startsWith('--product-id=') && !allowed.includes(arg)
    )
  )
    throw new Error(
      'Supply exactly one --product-id=<24 hex characters>; unknown arguments are not allowed.'
    );

  const apply = args.includes('--apply');
  const testDb = args.includes('--test-db');

  const uri = (
    testDb ? process.env.E_PHARMACY_TEST_MONGODB_URI : process.env.MONGODB_URI
  )?.trim();

  if (!uri) throw new Error('Selected MongoDB URI is required.');

  if (testDb && uri === process.env.MONGODB_URI?.trim())
    throw new Error('Test URI must differ from application URI.');

  if (
    apply &&
    (!args.includes('--maintenance-approved') ||
      (!testDb && !args.includes('--production-approved')))
  )
    throw new Error(
      'Stop database writers, verify a backup, and explicitly approve application database writes.'
    );

  await mongoose.connect(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10000,
  });

  try {
    const db = mongoose.connection.db;

    if (!db) throw new Error('Database connection unavailable.');

    const productId = new Types.ObjectId(id);

    const products = db.collection<{
      _id: Types.ObjectId;
      name: string;
      status: string;
      price?: number;
    }>(Product.collection.name);

    const offers = db.collection<Offer>(ProductOffer.collection.name);
    const movements = db.collection<Movement>(StockMovement.collection.name);

    const pharmacies = db.collection<{ _id: Types.ObjectId; name: string }>(
      Pharmacy.collection.name
    );

    const orders = db.collection(Order.collection.name);
    const carts = db.collection(Cart.collection.name);

    async function inspect(session?: ClientSession) {
      const product = await products.findOne({ _id: productId }, { session });

      if (!product || product.status !== 'active')
        throw new Error('Selected product must exist and be Active.');

      const rows = await offers
        .find({ productId }, { session })
        .sort({ _id: 1 })
        .toArray();

      const result: {
        offerId: string;
        pharmacyId: string;
        pharmacyName: string;
        oldPrice: number;
        proposedPrice: number | null;
        status: string;
      }[] = [];

      for (const offer of rows) {
        const pharmacy = await pharmacies.findOne(
          { _id: offer.pharmacyId },
          { session, projection: { name: 1 } }
        );

        const entry = {
          offerId: String(offer._id),
          pharmacyId: String(offer.pharmacyId),
          pharmacyName: pharmacy?.name ?? '(not found)',
          oldPrice: offer.price,
          proposedPrice: null as number | null,
          status: 'unchanged',
        };

        if (offer.price !== 0) entry.status = 'skipped: non-zero price';
        else if (!pharmacy) entry.status = 'skipped: pharmacy not found';
        else if (
          await orders.findOne(
            { 'items.productOfferId': offer._id },
            { session, projection: { _id: 1 } }
          )
        )
          entry.status = 'skipped: order history';
        else if (
          await carts.findOne(
            { 'items.productOfferId': offer._id },
            { session, projection: { _id: 1 } }
          )
        )
          entry.status = 'skipped: cart reference';
        else if (
          !isUntouchedInitialArrival(
            offer,
            await movements
              .find({ productOfferId: offer._id }, { session })
              .limit(2)
              .toArray()
          )
        )
          entry.status = 'skipped: not an untouched synthetic arrival';
        else {
          entry.proposedPrice = initialDemoOfferPrice(
            id,
            String(offer.pharmacyId),
            product.price
          );

          entry.status = 'eligible';

          if (apply) {
            const updated = await offers.updateOne(
              {
                _id: offer._id,
                productId,
                price: 0,
                totalQuantity: offer.totalQuantity,
                availableQuantity: offer.availableQuantity,
                reservedQuantity: 0,
              },
              { $set: { price: entry.proposedPrice, updatedAt: new Date() } },
              { session }
            );

            if (updated.modifiedCount !== 1)
              throw new Error('Offer changed; no correction committed.');

            entry.status = 'updated';
          }
        }

        result.push(entry);
      }

      return { product: product.name, offers: result };
    }

    let result: Awaited<ReturnType<typeof inspect>>;

    if (apply) {
      const session = await mongoose.startSession();

      try {
        result = await session.withTransaction(async () => {
          await lockActiveProduct(productId, session);

          return inspect(session);
        });
      } finally {
        await session.endSession();
      }
    } else result = await inspect();

    console.log(
      JSON.stringify({
        database: db.databaseName,
        mode: apply ? 'apply' : 'preview',
        productId: id,
        ...result,
      })
    );
  } finally {
    await mongoose.disconnect();
  }
}

//===================================================================

main().catch((error: unknown) => {
  // Do not log connection strings or raw database errors.
  console.error(
    'Demo offer price correction failed.',
    error instanceof Error ? error.name : 'Error'
  );

  process.exitCode = 1;
});
