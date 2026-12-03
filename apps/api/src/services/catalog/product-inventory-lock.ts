import mongoose, { type ClientSession, type Types } from 'mongoose';

import { Product } from '../../models/catalog/product.model';
import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { httpError } from '../../utils/http/httpError';

//===============================================================

// Both lifecycle changes and inventory writers write the same Product document.
// A snapshot read alone cannot serialize a new offer/order with deactivation.
export async function lockActiveProduct(
  productId: string | Types.ObjectId,
  session: ClientSession,
  required = true
): Promise<boolean> {
  if (!session.inTransaction())
    throw new Error('Product inventory lock requires a transaction.');

  const result = await Product.updateOne(
    { _id: productId, status: 'active' },
    { $inc: { inventoryRevision: 1 } },
    { session, timestamps: false }
  );

  if (result.matchedCount !== 1 && required)
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Only Active products can receive stock or new orders.'
    );

  return result.matchedCount === 1;
}

//===============================================================

// Removal and owner synchronization may touch a published Blocked product,
// but only to coordinate relationships, not to add stock.
export async function lockPublishedProduct(
  productId: string | Types.ObjectId,
  session: ClientSession,
  expectedStatus?: 'active' | 'blocked'
): Promise<void> {
  if (!session.inTransaction())
    throw new Error('Product inventory lock requires a transaction.');

  const result = await Product.updateOne(
    {
      _id: productId,
      status: expectedStatus ?? { $in: ['active', 'blocked'] },
    },
    { $inc: { inventoryRevision: 1 } },
    { session, timestamps: false }
  );

  if (result.matchedCount !== 1)
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Product status has changed. Refresh and try again.'
    );
}

//===============================================================

// Never perform an inventory-increasing write with a lock in a separate transaction.
export async function withProductInventoryTransaction<T>(
  session: ClientSession | undefined,
  work: (session: ClientSession) => Promise<T>
): Promise<T> {
  if (session) {
    if (!session.inTransaction())
      throw new Error('An active inventory transaction is required.');

    return work(session);
  }

  const ownedSession = await mongoose.startSession();

  try {
    return await ownedSession.withTransaction(() => work(ownedSession));
  } finally {
    await ownedSession.endSession();
  }
}
