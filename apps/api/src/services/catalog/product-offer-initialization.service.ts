import type { ClientSession, Types } from 'mongoose';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { initialDemoOfferPrice } from '../../utils/catalog/demo-offer-price';

import { recordInitialStockArrival } from '../inventory/stock-movement-write.service';

//===================================================================

/** Temporary test stock policy. The caller decides whether stock may be seeded. */
export function initialDemoOfferStockQuantity(
  productId: Types.ObjectId
): number {
  const suffix = Number.parseInt(productId.toHexString().slice(-2), 16);

  return 100 + (Number.isNaN(suffix) ? 0 : suffix % 35);
}

//===================================================================

type OfferInitialization = {
  productId: string | Types.ObjectId;
  pharmacyId: Types.ObjectId;
  legacyPrice?: number | null;
  quantity: number;
  arrivalComment?: string;
};

//===================================================================

/**
 * Insert an absent offer, and only then record an initial arrival, atomically.
 * The caller must hold the Product inventory lock (or own its status mutation)
 * and authorize the pharmacy relationship in the same transaction. This helper
 * deliberately has no pharmacy-status policy and never changes existing offers.
 */
export async function ensureCatalogProductOffer(
  input: OfferInitialization,
  session: ClientSession
): Promise<boolean> {
  if (!session.inTransaction())
    throw new Error('Offer initialization requires an active transaction.');

  const { productId, pharmacyId, legacyPrice, quantity, arrivalComment } =
    input;

  if (!Number.isSafeInteger(quantity) || quantity < 0)
    throw new Error('Invalid initial offer quantity.');

  if (quantity > 0 && !arrivalComment)
    throw new Error('Initial stock requires an arrival comment.');

  const now = new Date();

  const result = await ProductOffer.updateOne(
    { productId, pharmacyId },
    {
      $setOnInsert: {
        price:
          quantity > 0
            ? initialDemoOfferPrice(
                String(productId),
                String(pharmacyId),
                legacyPrice
              )
            : 0,

        totalQuantity: quantity,
        availableQuantity: quantity,
        reservedQuantity: 0,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true, session, timestamps: false, setDefaultsOnInsert: true }
  );

  const insertedOfferId = result.upsertedId ?? undefined;

  if (!insertedOfferId) return false;
  if (quantity === 0) return true;

  const offer = await ProductOffer.findById(insertedOfferId)
    .session(session)
    .lean();

  if (!offer) throw new Error('Created product offer was not found.');

  await recordInitialStockArrival(
    {
      _id: offer._id as Types.ObjectId,
      productId: offer.productId as unknown as Types.ObjectId,
      pharmacyId: offer.pharmacyId as unknown as Types.ObjectId,
      price: offer.price,
      totalQuantity: offer.totalQuantity,
      availableQuantity: offer.availableQuantity,
      reservedQuantity: offer.reservedQuantity,
    },

    arrivalComment,
    session
  );

  return true;
}
