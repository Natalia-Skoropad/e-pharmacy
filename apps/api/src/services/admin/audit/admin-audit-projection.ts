import { Types } from 'mongoose';

import { resolvePharmacyAuditStatusContext } from '../../pharmacies/pharmacy-audit-status-context';

import {
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
  isAdminAuditSection,
  normalizeStoredAdminAuditAction,
  type AdminAuditEntityType,
  type AdminAuditSection,
} from '../../../constants/admin/audit/admin-audit';

import type {
  AdminAuditDetailsDto,
  AdminAuditListItemDto,
  AdminAuditValue,
} from '../../../types/admin/audit/admin-audit';

import { projectCommentAudit } from './comment-audit';

//===============================================================

export type LeanAuditLog = {
  _id: Types.ObjectId;
  actorUserId: Types.ObjectId;
  actorNameSnapshot: string;
  action: string;
  section?: AdminAuditSection;
  entityType: AdminAuditEntityType;
  entityId: string;
  entityLabelSnapshot: string;
  scopeEntityType?: AdminAuditEntityType;
  scopeEntityId?: string;
  pharmacyId?: string;
  before: Record<string, AdminAuditValue>;
  after: Record<string, AdminAuditValue>;
  changedFields: string[];
  reason?: string;
  requestId: string;
  createdAt: Date;
};

//===============================================================

function getLegacyAuditSection(
  entityType: AdminAuditEntityType
): AdminAuditSection {
  if (
    entityType === ADMIN_AUDIT_ENTITY_TYPES.ADMIN_EMPLOYEE ||
    entityType === ADMIN_AUDIT_ENTITY_TYPES.ADMIN_EMPLOYEE_DOCUMENT
  ) {
    return ADMIN_AUDIT_SECTIONS.EMPLOYEES;
  }

  if (entityType === ADMIN_AUDIT_ENTITY_TYPES.ADMIN_ACCESS) {
    return ADMIN_AUDIT_SECTIONS.EMPLOYEES;
  }

  if (entityType === ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST) {
    return ADMIN_AUDIT_SECTIONS.PRODUCT_REQUESTS;
  }

  return ADMIN_AUDIT_SECTIONS.PHARMACIES;
}

//===============================================================

function redactClientAccountAudit(log: LeanAuditLog): LeanAuditLog {
  if (log.entityType !== ADMIN_AUDIT_ENTITY_TYPES.CLIENT) return log;

  const fields = new Set([
    'name',
    'email',
    'phone',
    'address',
    'status',
    'profilePhotoChanged',
  ]);

  const snapshot = (value: Record<string, AdminAuditValue>) =>
    Object.fromEntries(
      Object.entries(value ?? {}).filter(
        ([key, item]) =>
          fields.has(key) &&
          (key === 'profilePhotoChanged'
            ? typeof item === 'boolean'
            : item === null || typeof item === 'string')
      )
    );

  const before = snapshot(log.before);
  const after = snapshot(log.after);

  return {
    ...log,
    before,
    after,

    changedFields: log.changedFields.filter(
      (field) =>
        fields.has(field) &&
        (Object.hasOwn(before, field) || Object.hasOwn(after, field))
    ),

    reason: log.action === 'client.status.changed' ? log.reason : undefined,
  };
}

//===============================================================

// Historic Mixed snapshots may predate the audit writer's field validation.
// Orders expose only the recorded order-change fields, never raw bank
// details, private manager notes or nested model data. Comment events keep
// their existing projection and masking.
function redactAdminOrderAudit(log: LeanAuditLog): LeanAuditLog {
  if (
    log.entityType !== ADMIN_AUDIT_ENTITY_TYPES.ORDER ||
    log.action.startsWith('order.comment.')
  )
    return log;

  const fields = new Set([
    'deliveryMethod',
    'paymentMethod',
    'orderStatus',
    'status',
    'rejectionReason',
    'rejectedByType',
  ]);

  const snapshot = (value: Record<string, AdminAuditValue>) =>
    Object.fromEntries(
      Object.entries(value ?? {}).filter(([key, item]) =>
        /^orderProducts(?:\.\d+)?$/.test(key)
          ? Array.isArray(item) &&
            item.every((entry) => typeof entry === 'string')
          : fields.has(key) && (item === null || typeof item === 'string')
      )
    );

  const before = snapshot(log.before);
  const after = snapshot(log.after);

  return {
    ...log,
    before,
    after,

    changedFields: log.changedFields.filter(
      (key) => Object.hasOwn(before, key) || Object.hasOwn(after, key)
    ),

    reason: log.action === 'order.status.changed' ? log.reason : undefined,
  };
}

//===============================================================

export function serializeAuditListItem(
  log: LeanAuditLog,
  audience: 'admin' | 'owner' = 'admin'
): AdminAuditListItemDto {
  log = redactClientAccountAudit(log);
  if (audience === 'admin') log = redactAdminOrderAudit(log);
  const action = normalizeStoredAdminAuditAction(log.action);

  if (!action) {
    throw new TypeError('Stored admin audit action is invalid.');
  }

  const storedSection = log.section ?? getLegacyAuditSection(log.entityType);

  const section =
    storedSection === ADMIN_AUDIT_SECTIONS.PROFILE
      ? ADMIN_AUDIT_SECTIONS.EMPLOYEES
      : storedSection;

  const hasStatusChange =
    log.changedFields.includes('status') ||
    log.changedFields.includes('orderStatus') ||
    ((log.entityType === ADMIN_AUDIT_ENTITY_TYPES.PHARMACY ||
      log.entityType === ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST) &&
      log.changedFields.includes('reviewState'));

  const reviewContext =
    hasStatusChange && log.entityType === ADMIN_AUDIT_ENTITY_TYPES.PHARMACY
      ? resolvePharmacyAuditStatusContext({
          action,
          before: log.before,
          after: log.after,
        })
      : null;

  const statusBefore = hasStatusChange
    ? (reviewContext?.previousStatus ??
      (typeof log.before.orderStatus === 'string'
        ? log.before.orderStatus
        : typeof log.before.status === 'string'
          ? log.before.status
          : undefined))
    : undefined;

  const statusAfter = hasStatusChange
    ? (reviewContext?.nextStatus ??
      (typeof log.after.orderStatus === 'string'
        ? log.after.orderStatus
        : typeof log.after.status === 'string'
          ? log.after.status
          : undefined))
    : undefined;

  if (!isAdminAuditSection(section)) {
    throw new TypeError('Stored admin audit section is invalid.');
  }

  const comment = projectCommentAudit(log, audience);
  const orderStatusChange = action === 'order.status.changed';

  const reason = comment
    ? undefined
    : (log.reason ??
      (orderStatusChange && typeof log.after?.rejectionReason === 'string'
        ? log.after.rejectionReason
        : undefined));

  return {
    id: String(log._id),
    actorUserId: String(log.actorUserId),
    actorNameSnapshot: log.actorNameSnapshot,
    action,
    section,
    entityType: log.entityType,
    entityId: log.entityId,
    entityLabelSnapshot: log.entityLabelSnapshot,

    ...(log.scopeEntityType && log.scopeEntityId
      ? {
          scopeEntityType: log.scopeEntityType,
          scopeEntityId: log.scopeEntityId,
        }
      : {}),

    ...(log.pharmacyId ? { pharmacyId: log.pharmacyId } : {}),

    changedFields:
      comment?.changedFields ??
      log.changedFields.filter(
        (field) =>
          (!orderStatusChange ||
            (field !== 'rejectionReason' && field !== 'rejectedByType')) &&
          (log.entityType !== ADMIN_AUDIT_ENTITY_TYPES.PRODUCT ||
            field !== 'sourceRequestId' ||
            Boolean(log.before?.sourceRequestId || log.after?.sourceRequestId))
      ),

    ...(statusBefore ? { statusBefore } : {}),
    ...(statusAfter ? { statusAfter } : {}),
    ...(reason ? { reason } : {}),

    requestId: log.requestId,
    createdAt: log.createdAt.toISOString(),
  };
}

//===============================================================

/** Historical Mixed snapshots are not guaranteed to satisfy AdminAuditValue.
 * Sanitize only the read DTO; never mutate the immutable audit record. */
function serializeAuditSnapshot(
  snapshot: Record<string, AdminAuditValue> | null | undefined
): Record<string, AdminAuditValue> {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(snapshot).map(([field, original]) => {
      const value: unknown = original;

      if (
        value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && Number.isFinite(value))
      ) {
        return [field, value];
      }

      if (
        Array.isArray(value) &&
        value.every((item) => typeof item === 'string')
      ) {
        return [field, value];
      }

      // Older audit writers could persist nested document metadata or dates.
      // Express JSON responses must remain parseable by the canonical Admin UI.
      const json = JSON.stringify(value);

      return [
        field,
        typeof json === 'string'
          ? json.length > 1900
            ? `${json.slice(0, 1899)}…`
            : json
          : null,
      ];
    })
  ) as Record<string, AdminAuditValue>;
}

//===============================================================

export function serializeAuditDetails(
  log: LeanAuditLog,
  audience: 'admin' | 'owner' = 'admin'
): AdminAuditDetailsDto {
  log = redactClientAccountAudit(log);

  if (audience === 'admin') log = redactAdminOrderAudit(log);

  const comment = projectCommentAudit(log, audience);

  return {
    ...serializeAuditListItem(log, audience),

    before: serializeAuditSnapshot(comment?.before ?? log.before),
    after: serializeAuditSnapshot(comment?.after ?? log.after),
  };
}
