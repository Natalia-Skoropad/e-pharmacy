import { Types, type ClientSession } from 'mongoose';

import { USER_ROLES, PHARMACY_STATUSES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { ProductOffer } from '../../models/inventory/productOffer.model';

import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';
import { Product } from '../../models/catalog/product.model';

import { httpError } from '../../utils/http/httpError';
import { initialDemoOfferPrice } from '../../utils/catalog/demo-offer-price';

import { recordInitialStockArrival } from '../inventory/stock-movement-write.service';

import {
  lockActiveProduct,
  lockPublishedProduct,
  withProductInventoryTransaction,
} from './product-inventory-lock';

//===================================================================

export const OWNER_CATALOG_ELIGIBLE_STATUSES = [
  PHARMACY_STATUSES.ACTIVE,
  PHARMACY_STATUSES.ON_MODERATION,
] as const;

//===================================================================

// Install the new unique index even when a deployment disables automatic indexes.
let ownerSelectionIndexPromise: Promise<unknown> | null = null;

//===================================================================

async function ensureOwnerSelectionIndex(): Promise<void> {
  ownerSelectionIndexPromise ??= OwnerProductSelection.createIndexes().catch(
    (error: unknown) => {
      ownerSelectionIndexPromise = null;
      throw error;
    }
  );

  await ownerSelectionIndexPromise;
}

//===================================================================

/** The account owns the catalog; the selected pharmacy header never grants access. */
export async function assertOwnerCatalogAccess(userId: string): Promise<void> {
  if (!Types.ObjectId.isValid(userId))
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Access denied.');

  const account = await User.findById(userId).select('role status').lean();

  if (
    !account ||
    account.role !== USER_ROLES.PHARMACY ||
    account.status === 'blocked'
  )
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
  // Only the authenticated user's own pharmacies can receive owner catalog choices.
  // Manager memberships never expand the receiving owner scope.
}

//===================================================================

export async function getOwnerSelectedProductIds(
  ownerId: string,
  session?: ClientSession
): Promise<Types.ObjectId[]> {
  const pharmacyIds = await Pharmacy.distinct('_id', { ownerId }).session(
    session ?? null
  );

  const selected = await OwnerProductSelection.distinct('productId', {
    ownerId,
  }).session(session ?? null);

  const legacy = await ProductOffer.distinct('productId', {
    pharmacyId: { $in: pharmacyIds },
  }).session(session ?? null);

  return [
    ...new Map(
      [...selected, ...legacy].map((id) => [
        String(id),
        new Types.ObjectId(String(id)),
      ])
    ).values(),
  ];
}

//===================================================================

function initialQuantity(id: Types.ObjectId): number {
  const suffix = Number.parseInt(id.toHexString().slice(-2), 16);

  return 100 + (Number.isNaN(suffix) ? 0 : suffix % 35);
}

//===================================================================

/** Idempotent synchronization; never overwrites an existing pharmacy's price or stock. */
export async function ensureOwnerProductOffers(
  ownerId: string,
  pharmacyId: Types.ObjectId,
  session?: ClientSession
): Promise<void> {
  if (!session)
    return withProductInventoryTransaction(undefined, (ownedSession) =>
      ensureOwnerProductOffers(ownerId, pharmacyId, ownedSession)
    );

  const selectedIds = await getOwnerSelectedProductIds(ownerId, session);

  if (!selectedIds.length) return;

  const products = await Product.find({
    _id: { $in: selectedIds },
    status: { $in: ['active', 'blocked'] },
  })
    .select('_id price status +reactivatedAt')
    .sort({ _id: 1 })
    .session(session ?? null)
    .lean();

  for (const product of products) {
    // Also lock Blocked rows before skipping them, so a concurrent Product
    // reactivation cannot miss this newly activated pharmacy.
    if (product.status !== 'active' && product.status !== 'blocked') continue;

    await lockPublishedProduct(product._id, session, product.status);

    if (product.status !== 'active') continue;

    const quantity = product.reactivatedAt ? 0 : initialQuantity(product._id);
    const now = new Date();

    const result = await ProductOffer.updateOne(
      { productId: product._id, pharmacyId },
      {
        $setOnInsert: {
          price: initialDemoOfferPrice(
            String(product._id),
            String(pharmacyId),
            product.price
          ),

          totalQuantity: quantity,
          availableQuantity: quantity,
          reservedQuantity: 0,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, session, timestamps: false }
    );

    const insertedOfferId = result.upsertedId ?? undefined;

    if (!insertedOfferId) continue;

    const offer = await ProductOffer.findById(insertedOfferId)
      .session(session ?? null)
      .lean();

    if (!offer) throw new Error('Created product offer was not found.');
    if (quantity === 0) continue;

    await recordInitialStockArrival(
      {
        _id: offer._id,
        productId: offer.productId as unknown as Types.ObjectId,
        pharmacyId: offer.pharmacyId as unknown as Types.ObjectId,
        price: offer.price,
        totalQuantity: offer.totalQuantity,
        availableQuantity: offer.availableQuantity,
        reservedQuantity: offer.reservedQuantity,
      },
      'Initial stock added from the owner-wide product catalog.',
      session
    );
  }
}

//===================================================================

export async function addOwnerCatalogProduct(
  productId: string,
  ownerId: string
) {
  await assertOwnerCatalogAccess(ownerId);

  const product = await Product.findById(productId).lean();

  if (!product) throw httpError(HTTP_STATUS.NOT_FOUND, 'Product not found.');

  if (product.status !== 'active')
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Blocked products cannot be added.'
    );

  const activePharmacies = await Pharmacy.find({
    ownerId,
    status: { $in: OWNER_CATALOG_ELIGIBLE_STATUSES },
  })
    .select('_id')
    .lean();

  if (activePharmacies.length === 0) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'At least one Active or On moderation pharmacy is required to add a product.'
    );
  }

  await ensureOwnerSelectionIndex();

  await withProductInventoryTransaction(undefined, async (session) => {
    await lockActiveProduct(product._id, session);

    await OwnerProductSelection.updateOne(
      { ownerId: new Types.ObjectId(ownerId), productId: product._id },
      {
        $setOnInsert: {
          ownerId: new Types.ObjectId(ownerId),
          productId: product._id,
        },
      },
      { upsert: true, session }
    );

    for (const pharmacy of activePharmacies) {
      await ensureOwnerProductOffers(ownerId, pharmacy._id, session);
    }
  });

  return { message: 'Product added to all active pharmacies.' };
}
