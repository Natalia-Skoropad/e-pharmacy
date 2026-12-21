import { z } from 'zod';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_LIMITS,
  isAdminAuditAction,
  isAdminAuditActorType,
  isAdminAuditEntityType,
  isAdminAuditSection,
  type AdminAuditAction,
  type AdminAuditActorType,
  type AdminAuditEntityType,
  type AdminAuditSection,
} from '../../../constants/admin/audit/admin-audit';

import { mongoIdSchema } from '../../shared/index';

//===============================================================

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

//===============================================================

const calendarDateSchema = z
  .string()
  .refine(isValidCalendarDate, 'Expected a valid YYYY-MM-DD date.');

const auditActionSchema = z.custom<AdminAuditAction>(isAdminAuditAction, {
  message: 'Unknown audit action.',
});

const auditEntityTypeSchema = z.custom<AdminAuditEntityType>(
  isAdminAuditEntityType,
  { message: 'Unknown audit entity type.' }
);

const auditActorTypeSchema = z.custom<AdminAuditActorType>(
  isAdminAuditActorType,
  {
    message: 'Unknown audit actor type.',
  }
);

const auditSectionSchema = z.custom<AdminAuditSection>(isAdminAuditSection, {
  message: 'Unknown audit section.',
});

//===============================================================

export const adminAuditListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    perPage: z.coerce
      .number()
      .int()
      .refine((value) => value === 20 || value === 50 || value === 100, {
        message: 'perPage must be 20, 50, or 100.',
      })
      .default(20),

    dateFrom: calendarDateSchema.optional(),
    dateTo: calendarDateSchema.optional(),
    action: auditActionSchema.optional(),
    changeType: z.enum(['status', 'data']).optional(),
    entityType: auditEntityTypeSchema.optional(),
    section: auditSectionSchema.optional(),

    entityId: z
      .string()
      .trim()
      .min(1)
      .max(ADMIN_AUDIT_LIMITS.entityId)
      .optional(),

    actorUserId: mongoIdSchema.optional(),
    ownerUserId: mongoIdSchema.optional(),
    orderId: mongoIdSchema.optional(),
    actorType: auditActorTypeSchema.optional(),
    scopeEntityType: auditEntityTypeSchema.optional(),

    scopeEntityId: z
      .string()
      .trim()
      .min(1)
      .max(ADMIN_AUDIT_LIMITS.entityId)
      .optional(),

    requestId: z
      .string()
      .trim()
      .min(1)
      .max(ADMIN_AUDIT_LIMITS.requestId)
      .optional(),
  })

  .superRefine((query, context) => {
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
      context.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'dateTo must not be earlier than dateFrom.',
      });
    }

    if (
      query.orderId &&
      (query.page > 10000 ||
        query.ownerUserId ||
        query.scopeEntityId ||
        query.scopeEntityType ||
        (query.entityType && query.entityType !== 'order') ||
        (query.entityId &&
          query.entityId.toLowerCase() !== query.orderId.toLowerCase()) ||
        (query.section && query.section !== 'orders') ||
        (query.action && !query.action.startsWith('order.')) ||
        query.changeType)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['orderId'],
        message: 'Invalid order history scope or filter.',
      });
    }

    if (Boolean(query.scopeEntityType) !== Boolean(query.scopeEntityId)) {
      context.addIssue({
        code: 'custom',
        path: query.scopeEntityType ? ['scopeEntityId'] : ['scopeEntityType'],
        message: 'scopeEntityType and scopeEntityId must be provided together.',
      });
    }
  });

//===============================================================

// A client scope is provided only by the route, never by the query string.
export const adminClientActivityQuerySchema = z
  .strictObject({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    perPage: adminAuditListQuerySchema.shape.perPage,
    dateFrom: calendarDateSchema.optional(),
    dateTo: calendarDateSchema.optional(),

    action: z
      .enum([
        ADMIN_AUDIT_ACTIONS.CLIENT_ACCOUNT_CREATED,
        ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
        ADMIN_AUDIT_ACTIONS.CLIENT_STATUS_CHANGED,
        ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,
        ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_DELETED,
      ])
      .optional(),

    section: z.literal('clients').optional(),
    actorUserId: mongoIdSchema.optional(),
    actorType: z.enum(['employee', 'client']).optional(),
  })

  .refine(
    (query) =>
      !(query.dateFrom && query.dateTo && query.dateFrom > query.dateTo),

    {
      path: ['dateTo'],
      message: 'dateTo must not be earlier than dateFrom.',
    }
  );

//===============================================================

export const adminAuditActorsQuerySchema = z
  .object({
    scopeOwnerId: mongoIdSchema.optional(),
    ownerUserId: mongoIdSchema.optional(),
    orderId: mongoIdSchema.optional(),
    actorUserId: mongoIdSchema.optional(),
    ownerOptions: z.literal('true').optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })

  .refine(
    (query) =>
      !(
        query.orderId &&
        (query.scopeOwnerId || query.ownerUserId || query.ownerOptions)
      ),
    {
      path: ['orderId'],
      message: 'Select only one activity scope.',
    }
  );

//===============================================================

export const adminAuditDetailsQuerySchema = z
  .object({
    orderId: mongoIdSchema.optional(),
    scopeOwnerId: mongoIdSchema.optional(),
  })

  .strict()

  .refine((query) => !(query.orderId && query.scopeOwnerId), {
    message: 'Select only one activity scope.',
  });

//===============================================================

export type AdminAuditDetailsQuery = z.infer<
  typeof adminAuditDetailsQuerySchema
>;

//===============================================================

export type AdminAuditActorsQuery = z.infer<typeof adminAuditActorsQuerySchema>;

//===============================================================

export const adminAuditLogParamsSchema = z.object({
  auditLogId: mongoIdSchema,
});

//===============================================================

export const adminAuditPhotoParamsSchema = adminAuditLogParamsSchema.extend({
  side: z.enum(['before', 'after']),
});

//===============================================================

export const adminPharmacyAuditPhotoParamsSchema = z.object({
  pharmacyId: mongoIdSchema,
  auditLogId: mongoIdSchema,
  side: z.enum(['before', 'after']),
});

//===============================================================

export const adminPharmacyAuditLogParamsSchema = z.object({
  pharmacyId: mongoIdSchema,
  auditLogId: mongoIdSchema,
});

//===============================================================

export type AdminAuditListQuery = z.infer<typeof adminAuditListQuerySchema>;
export type AdminAuditLogParams = z.infer<typeof adminAuditLogParamsSchema>;
export type AdminAuditPhotoParams = z.infer<typeof adminAuditPhotoParamsSchema>;

//===============================================================

export type AdminPharmacyAuditPhotoParams = z.infer<
  typeof adminPharmacyAuditPhotoParamsSchema
>;
