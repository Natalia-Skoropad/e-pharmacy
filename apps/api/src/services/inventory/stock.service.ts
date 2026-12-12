import mongoose, { Types } from 'mongoose';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { STOCK_CHANGED_ERROR_CODE } from '../../constants/inventory/stock';
import { USER_ROLES, USER_STATUSES } from '../../constants/auth/auth';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import { httpError } from '../../utils/http/httpError';

import { PUBLIC_PHARMACY_STATUS_FILTER } from '../pharmacies/pharmacy-public-status';

import {
  lockActiveProduct,
  withProductInventoryTransaction,
} from '../catalog/product-inventory-lock';

import { recordStockMovement } from './stock-movement-write.service';

import type {
  StockMovementContext,
  StockOfferSnapshot,
} from './stock-movement-types';

//===============================================================

type StockTarget = string | Types.ObjectId;

//===============================================================

function assertPositiveQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Quantity must be a positive integer.'
    );
  }
}

//===============================================================

async function recordMovementIfNeeded(
  offer: StockOfferSnapshot,

  input: {
    eventType: 'arrival' | 'reserve' | 'release' | 'write_off' | 'adjustment';
    stockDelta: number;
    reservedDelta: number;
    availableDelta: number;
  },

  context?: StockMovementContext,
  session?: mongoose.ClientSession
): Promise<void> {
  if (!context) return;

  await recordStockMovement({
    offer,
    ...input,
    context,
    session,
  });
}

//===============================================================

export async function reserveOfferStock(
  productOfferId: StockTarget,
  quantity: number,
  session?: mongoose.ClientSession,
  context?: StockMovementContext
): Promise<void> {
  assertPositiveQuantity(quantity);

  if (!session)
    return withProductInventoryTransaction(undefined, (ownedSession) =>
      reserveOfferStock(productOfferId, quantity, ownedSession, context)
    );

  const target = await ProductOffer.findById(productOfferId)
    .select('productId pharmacyId')
    .session(session)
    .lean<Pick<StockOfferSnapshot, 'productId' | 'pharmacyId'> | null>();

  if (!target)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product offer was not found.');

  await lockActiveProduct(target.productId, session);

  // A snapshot read alone permits a concurrent block/deactivation to commit.
  // Write the same account and pharmacy documents as lifecycle operations.
  // No business timestamps are changed by these internal revision locks.
  const pharmacy = await Pharmacy.findOne({
    _id: target.pharmacyId,
    status: PUBLIC_PHARMACY_STATUS_FILTER,
  })
    .select('ownerId')
    .session(session)
    .lean<{ ownerId: Types.ObjectId } | null>();

  if (!pharmacy) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Pharmacy is unavailable for new reservations.'
    );
  }

  const ownerLock = await User.updateOne(
    {
      _id: pharmacy.ownerId,
      role: USER_ROLES.PHARMACY,
      status: USER_STATUSES.ACTIVE,
    },
    { $inc: { catalogRevision: 1 } },
    { session, timestamps: false }
  );

  if (ownerLock.matchedCount !== 1) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Pharmacy owner is unavailable for new reservations.'
    );
  }

  const pharmacyLock = await Pharmacy.updateOne(
    {
      _id: target.pharmacyId,
      ownerId: pharmacy.ownerId,
      status: PUBLIC_PHARMACY_STATUS_FILTER,
    },
    { $inc: { salesRevision: 1 } },
    { session, timestamps: false }
  );

  if (pharmacyLock.matchedCount !== 1) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Pharmacy is unavailable for new reservations.'
    );
  }

  const offer = await ProductOffer.findOneAndUpdate(
    {
      _id: productOfferId,
      availableQuantity: { $gte: quantity },
      price: { $gt: 0 },
    },
    { $inc: { availableQuantity: -quantity, reservedQuantity: quantity } },
    { returnDocument: 'after', session, runValidators: true }
  ).lean<StockOfferSnapshot | null>();

  if (!offer) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Available quantity has changed. Please refresh and try again.',
      undefined,

      STOCK_CHANGED_ERROR_CODE
    );
  }

  await recordMovementIfNeeded(
    offer,

    {
      eventType: 'reserve',
      stockDelta: 0,
      reservedDelta: quantity,
      availableDelta: -quantity,
    },

    context,
    session
  );
}

//===============================================================

export async function releaseOfferStock(
  productOfferId: StockTarget,
  quantity: number,
  session?: mongoose.ClientSession,
  strict = true,
  context?: StockMovementContext
): Promise<void> {
  assertPositiveQuantity(quantity);

  const offer = await ProductOffer.findOneAndUpdate(
    { _id: productOfferId, reservedQuantity: { $gte: quantity } },
    { $inc: { availableQuantity: quantity, reservedQuantity: -quantity } },
    { returnDocument: 'after', session, runValidators: true }
  ).lean<StockOfferSnapshot | null>();

  if (!offer) {
    if (!strict) return;

    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Product reservation could not be released. Please refresh and try again.',
      undefined,

      STOCK_CHANGED_ERROR_CODE
    );
  }

  await recordMovementIfNeeded(
    offer,

    {
      eventType: 'release',
      stockDelta: 0,
      reservedDelta: -quantity,
      availableDelta: quantity,
    },

    context,
    session
  );
}

//===============================================================

export async function commitReservedStock(
  productOfferId: StockTarget,
  quantity: number,
  session: mongoose.ClientSession,
  context?: StockMovementContext
): Promise<void> {
  assertPositiveQuantity(quantity);

  const offer = await ProductOffer.findOneAndUpdate(
    {
      _id: productOfferId,
      reservedQuantity: { $gte: quantity },
      totalQuantity: { $gte: quantity },
    },
    { $inc: { reservedQuantity: -quantity, totalQuantity: -quantity } },
    { returnDocument: 'after', session, runValidators: true }
  ).lean<StockOfferSnapshot | null>();

  if (!offer) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Product reservation is no longer available. Please refresh and try again.',
      undefined,

      STOCK_CHANGED_ERROR_CODE
    );
  }

  await recordMovementIfNeeded(
    offer,

    {
      eventType: 'write_off',
      stockDelta: -quantity,
      reservedDelta: -quantity,
      availableDelta: 0,
    },

    context,
    session
  );
}

//===============================================================

export async function restoreCommittedStock(
  productOfferId: StockTarget,
  quantity: number,
  session: mongoose.ClientSession,
  context?: StockMovementContext
): Promise<void> {
  assertPositiveQuantity(quantity);

  const target = await ProductOffer.findById(productOfferId)
    .select('productId')
    .session(session)
    .lean<Pick<StockOfferSnapshot, 'productId'> | null>();

  if (!target)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product offer was not found.');

  await lockActiveProduct(target.productId, session);

  const offer = await ProductOffer.findOneAndUpdate(
    { _id: productOfferId },
    { $inc: { totalQuantity: quantity, availableQuantity: quantity } },
    { returnDocument: 'after', session, runValidators: true }
  ).lean<StockOfferSnapshot | null>();

  if (!offer) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product offer was not found.');
  }

  await recordMovementIfNeeded(
    offer,

    {
      eventType: 'adjustment',
      stockDelta: quantity,
      reservedDelta: 0,
      availableDelta: quantity,
    },

    context,
    session
  );
}

//===============================================================

export async function setPharmacyOfferStock(
  productOfferId: StockTarget,
  nextTotalQuantity: number,
  session?: mongoose.ClientSession,
  context?: StockMovementContext
): Promise<void> {
  if (!Number.isInteger(nextTotalQuantity) || nextTotalQuantity < 0) {
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Stock quantity must be a non-negative integer.'
    );
  }

  if (!session)
    return withProductInventoryTransaction(undefined, (ownedSession) =>
      setPharmacyOfferStock(
        productOfferId,
        nextTotalQuantity,
        ownedSession,
        context
      )
    );

  const currentOffer = await ProductOffer.findById(productOfferId)
    .session(session ?? null)
    .lean<StockOfferSnapshot | null>();

  if (!currentOffer) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product offer was not found.');
  }

  if (nextTotalQuantity < currentOffer.reservedQuantity) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Stock cannot be lower than the quantity already reserved in client orders.',
      undefined,

      STOCK_CHANGED_ERROR_CODE
    );
  }

  const stockDelta = nextTotalQuantity - currentOffer.totalQuantity;

  if (stockDelta === 0) return;
  if (stockDelta > 0) await lockActiveProduct(currentOffer.productId, session);

  const offer = await ProductOffer.findByIdAndUpdate(
    currentOffer._id,
    {
      $set: {
        totalQuantity: nextTotalQuantity,
        availableQuantity: nextTotalQuantity - currentOffer.reservedQuantity,
      },
    },
    { returnDocument: 'after', session, runValidators: true }
  ).lean<StockOfferSnapshot | null>();

  if (!offer) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product offer was not found.');
  }

  await recordMovementIfNeeded(
    offer,

    {
      eventType: stockDelta > 0 ? 'arrival' : 'adjustment',
      stockDelta,
      reservedDelta: 0,
      availableDelta: stockDelta,
    },

    context,
    session
  );
}
