import mongoose, { Types } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../constants/admin/audit/admin-audit';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { PRODUCT_REQUEST_ERROR_CODES } from '../../constants/catalog/product-request';

import { ProductRequest } from '../../models/catalog/productRequest.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';

import type { ProductRequestModerationInput } from '../../schemas/catalog/product-request.schema';

import type { ProductCategoryReferenceDto } from '../../types/catalog/product-category';
import type { ProductRequestStatus } from '../../types/catalog/product-request';

import { httpError } from '../../utils/http/httpError';

import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import {
  getProductRequestHistoryActorName,
  serializeProductRequestDetail,
} from './product-request-history-actor';

import {
  getProductCategoryReferenceMap,
  getProductCategoryReferenceOrThrow,
} from './product-category.service';

import { getStatusHistoryCopy } from './product-request-projection';
import type { ProductRequestDocument } from './product-request-projection';
import { assertNoSourceDraft } from './product-request-articles';

//===============================================================

function canTransitionProductRequest(
  currentStatus: ProductRequestStatus,
  reviewState: 'changes_requested' | undefined,
  nextStatus: ProductRequestModerationInput['status']
): boolean {
  return (
    currentStatus === 'on_moderation' &&
    !reviewState &&
    (nextStatus === 'approved' ||
      nextStatus === 'rejected' ||
      nextStatus === 'on_moderation')
  );
}

//===============================================================

export async function moderateProductRequestByAdminService(
  productRequestId: string,
  input: ProductRequestModerationInput,
  adminUserId: string,
  auditRequestId?: string
) {
  if (
    !Types.ObjectId.isValid(productRequestId) ||
    !Types.ObjectId.isValid(adminUserId)
  ) {
    throw httpError(
      HTTP_STATUS.NOT_FOUND,
      'Product request was not found.',
      undefined,

      PRODUCT_REQUEST_ERROR_CODES.NOT_FOUND
    );
  }

  const session = await mongoose.startSession();

  try {
    const moderatedRequest = await session.withTransaction(async () => {
      const request =
        await ProductRequest.findById(productRequestId).session(session);

      if (!request) {
        throw httpError(
          HTTP_STATUS.NOT_FOUND,
          'Product request was not found.',
          undefined,

          PRODUCT_REQUEST_ERROR_CODES.NOT_FOUND
        );
      }

      const previousStatus = request.status;
      const previousReviewState = request.reviewState ?? null;
      const previousCancelledBy = request.cancelledBy ?? null;
      const previousReason = request.rejectionReason ?? null;

      const previousProductId = request.productId
        ? String(request.productId)
        : null;

      const previousCategoryId = request.categoryId
        ? String(request.categoryId)
        : null;

      if (
        !canTransitionProductRequest(
          request.status,
          request.reviewState,
          input.status
        )
      ) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          `Product request cannot transition from ${request.status} to ${input.status}.`,
          undefined,

          PRODUCT_REQUEST_ERROR_CODES.INVALID_TRANSITION
        );
      }

      if (input.status === 'rejected' && !input.reason?.trim()) {
        throw httpError(
          HTTP_STATUS.BAD_REQUEST,
          'Rejection reason is required.',
          undefined,

          PRODUCT_REQUEST_ERROR_CODES.REJECTION_REASON_REQUIRED
        );
      }

      await assertNoSourceDraft(productRequestId, session);

      if (input.status === 'approved')
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Create and activate a Product draft to approve this request.',
          undefined,
          PRODUCT_REQUEST_ERROR_CODES.APPROVAL_PRODUCT_CONFLICT
        );

      request.status = input.status;

      request.reviewState =
        input.status === 'on_moderation' ? 'changes_requested' : undefined;

      if (input.status === 'on_moderation') {
        request.rejectionReason = input.reason?.trim();
      } else if (input.status === 'rejected') {
        request.rejectionReason = input.reason?.trim();
        request.cancelledBy = 'admin';
      }

      const historyCopy =
        input.status === 'on_moderation'
          ? {
              title: 'Changes requested',
              description: input.reason?.trim() || 'Admin requested changes.',
            }
          : getStatusHistoryCopy(input.status, request.rejectionReason);

      request.history = [
        ...(request.history ?? []),

        {
          status: input.status,
          ...historyCopy,
          createdAt: new Date(),

          actorNameSnapshot: await getProductRequestHistoryActorName(
            adminUserId,
            session
          ),
        },
      ];

      await request.save({ session });

      if (auditRequestId) {
        const nextProductId = request.productId
          ? String(request.productId)
          : null;

        const nextCategoryId = request.categoryId
          ? String(request.categoryId)
          : null;

        const productChanged = previousProductId !== nextProductId;
        const categoryChanged = previousCategoryId !== nextCategoryId;

        // Resolve the persisted tenant inside the same moderation transaction.
        const legacyPharmacy =
          !request.ownerId && request.pharmacyId
            ? await Pharmacy.findById(request.pharmacyId)
                .select('ownerId')
                .session(session)
                .lean<{ ownerId: Types.ObjectId } | null>()
            : null;

        const auditOwnerId = request.ownerId ?? legacyPharmacy?.ownerId;

        await appendAdminAuditLog({
          ...(auditOwnerId
            ? {
                scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
                scopeEntityId: String(auditOwnerId),
              }
            : {}),

          actorUserId: adminUserId,
          action: ADMIN_AUDIT_ACTIONS.PRODUCT_REQUEST_STATUS_CHANGED,
          section: ADMIN_AUDIT_SECTIONS.PRODUCT_REQUESTS,
          entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
          entityId: String(request._id),
          entityLabel: request.name,

          before: {
            status: previousStatus,
            reviewState: previousReviewState,
            cancelledBy: previousCancelledBy,
            rejectionReason: previousReason,

            ...(productChanged ? { productId: previousProductId } : {}),
            ...(categoryChanged ? { categoryId: previousCategoryId } : {}),
          },

          after: {
            status: request.status,
            reviewState: request.reviewState ?? null,
            cancelledBy: request.cancelledBy ?? null,
            rejectionReason: request.rejectionReason ?? null,

            ...(productChanged ? { productId: nextProductId } : {}),
            ...(categoryChanged ? { categoryId: nextCategoryId } : {}),
          },

          changedFields: [
            ...(previousStatus !== request.status ? ['status'] : []),

            ...(previousReviewState !== (request.reviewState ?? null)
              ? ['reviewState']
              : []),

            ...(previousCancelledBy !== (request.cancelledBy ?? null)
              ? ['cancelledBy']
              : []),

            ...(previousReason !== (request.rejectionReason ?? null)
              ? ['rejectionReason']
              : []),

            ...(productChanged ? ['productId'] : []),
            ...(categoryChanged ? ['categoryId'] : []),
          ],

          ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),

          requestId: auditRequestId,
          session,
        });
      }

      return request.toObject() as unknown as ProductRequestDocument;
    });

    if (!moderatedRequest) {
      throw new Error(
        'Product request moderation transaction returned no request.'
      );
    }

    const categoryMap = moderatedRequest.categoryId
      ? await getProductCategoryReferenceMap([moderatedRequest.categoryId])
      : new Map<string, ProductCategoryReferenceDto>();

    return {
      request: await serializeProductRequestDetail(
        moderatedRequest,
        0,

        moderatedRequest.categoryId
          ? getProductCategoryReferenceOrThrow(
              categoryMap,
              moderatedRequest.categoryId
            )
          : undefined
      ),
    };
  } finally {
    await session.endSession();
  }
}
