import { z } from 'zod';

import { adminAuditListQuerySchema } from '../admin/audit/admin-audit.schema';
import { mongoIdSchema } from '../shared/index';

//===============================================================

const fields = adminAuditListQuerySchema.shape;

//===============================================================

export const ownerAuditScopeQuerySchema = z
  .object({
    pharmacyId: mongoIdSchema.optional(),
    productRequestId: mongoIdSchema.optional(),
    orderId: mongoIdSchema.optional(),
    clientId: mongoIdSchema.optional(),
    productId: mongoIdSchema.optional(),
  })

  .strict()

  .refine(
    (query) =>
      [
        query.pharmacyId,
        query.productRequestId,
        query.orderId,
        query.clientId,
        query.productId,
      ].filter(Boolean).length <= 1,
    {
      message: 'Select only one activity scope.',
    }
  );

//===============================================================

export const ownerAuditListQuerySchema = z
  .object({
    pharmacyId: mongoIdSchema.optional(),
    productRequestId: mongoIdSchema.optional(),
    orderId: mongoIdSchema.optional(),
    clientId: mongoIdSchema.optional(),
    productId: mongoIdSchema.optional(),
    page: fields.page,
    perPage: fields.perPage,
    dateFrom: fields.dateFrom,
    dateTo: fields.dateTo,
    action: fields.action,
    changeType: fields.changeType,
    section: fields.section,
    actorUserId: fields.actorUserId,
    actorType: fields.actorType,
    requestId: fields.requestId,
  })

  .strict()

  .superRefine((query, context) => {
    if (
      [
        query.pharmacyId,
        query.productRequestId,
        query.orderId,
        query.clientId,
        query.productId,
      ].filter(Boolean).length > 1
    ) {
      context.addIssue({
        code: 'custom',
        path: ['pharmacyId'],
        message: 'Select only one activity scope.',
      });
    }

    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
      context.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'dateTo must not be earlier than dateFrom.',
      });
    }
  });

//===============================================================

export const ownerAuditLogParamsSchema = z
  .object({ auditLogId: mongoIdSchema })
  .strict();

//===============================================================

export const ownerAuditPhotoParamsSchema = ownerAuditLogParamsSchema.extend({
  side: z.enum(['before', 'after']),
});

export type OwnerAuditScopeQuery = z.infer<typeof ownerAuditScopeQuerySchema>;
export type OwnerAuditListQuery = z.infer<typeof ownerAuditListQuerySchema>;
