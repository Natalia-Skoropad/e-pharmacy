import mongoose from 'mongoose';

import { PHARMACY_STATUSES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../constants/admin/audit/admin-audit';

import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { PharmacyDocumentFile } from '../../models/pharmacies/pharmacyDocumentFile.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { StockMovement } from '../../models/inventory/stockMovement.model';

import { Order } from '../../models/orders/order.model';
import { Cart } from '../../models/cart/cart.model';
import { PharmacyReview } from '../../models/reviews/pharmacyReview.model';
import { ProductRequest } from '../../models/catalog/productRequest.model';

import { httpError } from '../../utils/http/httpError';

import { lockOwnerCatalog } from '../catalog/owner-product-catalog.service';
import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import { releasePharmacyIdentifierReservations } from './pharmacy-payment-uniqueness.service';
import { getPharmacyMembership } from './pharmacy-membership.service';

//===================================================================

/** Permanently remove a never-submitted draft and its private files, not an operational pharmacy. */
export async function deleteOwnedPharmacyDraftService(
  userId: string,
  pharmacyId: string,
  expectedRevision: string,
  requestId: string
) {
  const session = await mongoose.startSession();

  try {
    return await session.withTransaction(async () => {
      const { pharmacy, membershipRole } = await getPharmacyMembership(
        userId,
        pharmacyId,
        { session }
      );

      if (membershipRole !== 'owner') {
        throw httpError(
          HTTP_STATUS.FORBIDDEN,
          'Only the pharmacy owner can delete a draft.'
        );
      }

      await lockOwnerCatalog(userId, session, false);

      if (pharmacy.status !== PHARMACY_STATUSES.NEW) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Only a New pharmacy draft can be deleted.'
        );
      }

      if (pharmacy.updatedAt.toISOString() !== expectedRevision) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'The pharmacy was updated. Refresh and retry.'
        );
      }

      // Never delete operational resources, even if a legacy record has status NEW.
      // MongoDB transactions do not support parallel operations on the
      // same session. Perform each safety check in sequence.
      const orders = await Order.exists({ pharmacyId: pharmacy._id }).session(
        session
      );

      const requests = await ProductRequest.exists({
        pharmacyId: pharmacy._id,
      }).session(session);

      // Empty inherited offers are relationships, not operational history.
      // Missing or invalid balance fields also fail this check.
      const nonEmptyOffer = await ProductOffer.exists({
        pharmacyId: pharmacy._id,

        $or: [
          { totalQuantity: { $ne: 0 } },
          { availableQuantity: { $ne: 0 } },
          { reservedQuantity: { $ne: 0 } },
        ],
      }).session(session);

      const offerIds = await ProductOffer.distinct('_id', {
        pharmacyId: pharmacy._id,
      }).session(session);

      const carts = await Cart.exists({
        'items.productOfferId': { $in: offerIds },
      }).session(session);

      const productNotes = await PharmacyNote.exists({
        pharmacyId: pharmacy._id,
        entityType: 'product',
      }).session(session);

      const reviews = await PharmacyReview.exists({
        pharmacyId: pharmacy._id,
      }).session(session);

      const stock = await StockMovement.exists({
        pharmacyId: pharmacy._id,
      }).session(session);

      if (
        orders ||
        requests ||
        nonEmptyOffer ||
        carts ||
        productNotes ||
        reviews ||
        stock
      ) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'This draft has linked operational records and cannot be deleted.'
        );
      }

      const removed = await Pharmacy.deleteOne({
        _id: pharmacy._id,
        ownerId: userId,
        status: PHARMACY_STATUSES.NEW,
        updatedAt: pharmacy.updatedAt,
      }).session(session);

      if (removed.deletedCount !== 1) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'The draft changed. Refresh and retry.'
        );
      }

      // Delete only the zero-balance offers of this draft, never the owner's
      // catalog or offers in another pharmacy. Concurrent modifications of
      // these documents cause transaction write conflicts rather than data loss.
      const deletedOffers = await ProductOffer.deleteMany({
        pharmacyId: pharmacy._id,
        _id: { $in: offerIds },
        totalQuantity: 0,
        availableQuantity: 0,
        reservedQuantity: 0,
      }).session(session);

      if (deletedOffers.deletedCount !== offerIds.length) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'The draft product offers changed. Refresh and retry.'
        );
      }

      await PharmacyDocumentFile.deleteMany({
        pharmacyId: pharmacy._id,
      }).session(session);

      await PharmacyNote.deleteMany({ pharmacyId: pharmacy._id }).session(
        session
      );

      // Preserve a shared identifier reservation if another pharmacy of the
      // same owner still uses it. Otherwise another owner could claim it.
      await releasePharmacyIdentifierReservations(
        pharmacy._id,
        pharmacy.ownerId,
        session
      );

      await appendAdminAuditLog({
        actorUserId: userId,
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_DELETED,
        section: ADMIN_AUDIT_SECTIONS.PHARMACIES,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY,
        entityId: pharmacyId,
        entityLabel: pharmacy.name,
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
        scopeEntityId: String(pharmacy.ownerId),
        before: { status: PHARMACY_STATUSES.NEW, exists: true },
        after: { exists: false },
        changedFields: ['exists'],
        reason: 'Owner permanently deleted a New pharmacy draft.',
        requestId,
        session,
      });

      return { deleted: true as const };
    });
  } finally {
    await session.endSession();
  }
}
