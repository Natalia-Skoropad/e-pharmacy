import { Types, type ClientSession } from 'mongoose';

import {
  USER_ROLES,
  USER_STATUSES,
  PHARMACY_STATUSES,
} from '../../constants/auth/auth';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';

import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';
import { Product } from '../../models/catalog/product.model';

import { httpError } from '../../utils/http/httpError';

import {
  ensureCatalogProductOffer,
  initialDemoOfferStockQuantity,
} from './product-offer-initialization.service';

import {
  lockActiveProduct,
  lockPublishedProduct,
  withProductInventoryTransaction,
} from './product-inventory-lock';

//===================================================================

const DEMO_STOCK_PHARMACY_STATUSES = [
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

/** Write the account document, not just a snapshot read. This serializes
 * owner catalog edits with draft creation/deletion and account status writes. */
export async function lockOwnerCatalog(
  ownerId: string,
  session: ClientSession,
  requireActive = true
): Promise<void> {
  if (!session.inTransaction())
    throw new Error('Owner catalog lock requires an active transaction.');

  const result = await User.updateOne(
    {
      _id: ownerId,
      role: USER_ROLES.PHARMACY,
      status: requireActive
        ? USER_STATUSES.ACTIVE
        : { $in: [USER_STATUSES.NEW, USER_STATUSES.ACTIVE] },
    },
    { $inc: { catalogRevision: 1 } },
    { session, timestamps: false }
  );

  if (result.matchedCount !== 1)
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Only an Active pharmacy owner can manage the catalog.'
    );

  const owns = await Pharmacy.exists({ ownerId }).session(session);

  const manages = await Pharmacy.exists({ managerUserIds: ownerId }).session(
    session
  );

  if (manages && !owns)
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Pharmacy employees cannot manage the owner catalog.'
    );
}

//===================================================================

export async function getOwnerSelectedProductIds(
  ownerId: string,
  session?: ClientSession
): Promise<Types.ObjectId[]> {
  return OwnerProductSelection.distinct('productId', { ownerId }).session(
    session ?? null
  );
}

//===================================================================

/** A newly created draft inherits the entire catalog, including Blocked
 * products. No inventory arrival is generated for a never-active pharmacy.
 * Caller holds the owner catalog lock in the pharmacy creation transaction. */
export async function inheritOwnerCatalogForNewPharmacy(
  ownerId: string,
  pharmacyId: Types.ObjectId,
  session: ClientSession
): Promise<void> {
  const selectedIds = await getOwnerSelectedProductIds(ownerId, session);

  const products = await Product.find({
    _id: { $in: selectedIds },
    status: { $in: ['active', 'blocked'] },
  })
    .select('_id price status')
    .sort({ _id: 1 })
    .session(session)
    .lean();

  for (const product of products) {
    if (product.status !== 'active' && product.status !== 'blocked') continue;

    await lockPublishedProduct(product._id, session, product.status);

    await ensureCatalogProductOffer(
      {
        productId: product._id,
        pharmacyId,
        legacyPrice: product.price,
        quantity: 0,
      },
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
  await ensureOwnerSelectionIndex();

  await withProductInventoryTransaction(undefined, async (session) => {
    await lockOwnerCatalog(ownerId, session);

    const product = await Product.findById(productId)
      .select('_id price status +reactivatedAt')
      .session(session)
      .lean();

    if (!product) throw httpError(HTTP_STATUS.NOT_FOUND, 'Product not found.');

    if (product.status !== 'active')
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Only Active products can be added.'
      );

    await lockActiveProduct(product._id, session);

    // Status is not a membership predicate. It only controls temporary demo stock.
    const pharmacies = await Pharmacy.find({ ownerId })
      .select('_id status')
      .sort({ _id: 1 })
      .session(session)
      .lean();

    await OwnerProductSelection.updateOne(
      { ownerId: new Types.ObjectId(ownerId), productId: product._id },
      {
        $setOnInsert: {
          ownerId: new Types.ObjectId(ownerId),
          productId: product._id,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true, session, timestamps: false, setDefaultsOnInsert: true }
    );

    for (const pharmacy of pharmacies) {
      const quantity =
        !product.reactivatedAt &&
        DEMO_STOCK_PHARMACY_STATUSES.some(
          (status) => status === pharmacy.status
        )
          ? initialDemoOfferStockQuantity(product._id)
          : 0;

      await ensureCatalogProductOffer(
        {
          productId: product._id,
          pharmacyId: pharmacy._id,
          legacyPrice: product.price,
          quantity,
          arrivalComment:
            'Initial stock added from the owner-wide product catalog.',
        },
        session
      );
    }
  });

  return { message: 'Product added to your catalog and all your pharmacies.' };
}
