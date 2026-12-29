import { isCalendarDateString } from '../dates';

//===================================================================

export const ADMIN_AUDIT_ACTIONS = [
  'pharmacy.created',
  'pharmacy.deleted',
  'pharmacy.status.changed',
  'pharmacy.reactivation.reviewed',
  'pharmacy.verification.withdrawn',
  'pharmacy.moderation.withdrawn',
  'pharmacy.reactivation.withdrawn',
  'pharmacy.reactivation.requested',
  'pharmacy.reactivation.rejected',
  'pharmacy.profile.updated',
  'pharmacy.moderation.submitted',
  'pharmacy.comment.created',
  'pharmacy.comment.deleted',
  'pharmacy.pharmacyComment.created',
  'pharmacy.pharmacyComment.deleted',
  'ownProduct.comment.created',
  'ownProduct.comment.deleted',
  'pharmacyEmployee.created',
  'pharmacyEmployee.updated',
  'pharmacyEmployee.deleted',
  'pharmacyEmployee.status.changed',
  'pharmacyEmployee.comment.created',
  'pharmacyEmployee.comment.deleted',
  'client.account.created',
  'client.profile.updated',
  'client.status.changed',
  'client.adminComment.created',
  'client.adminComment.deleted',
  'client.comment.created',
  'client.comment.deleted',
  'pharmacy.corrections.requested',
  'pharmacy.registrationDocuments.attached',
  'pharmacyOwner.account.created',
  'pharmacyOwner.registrationDocuments.attached',
  'pharmacyOwner.profile.updated',
  'pharmacyOwner.photo.updated',
  'pharmacyOwner.status.changed',
  'pharmacyOwner.document.uploaded',
  'pharmacyOwner.document.replaced',
  'pharmacyOwner.document.deleted',
  'pharmacyOwner.comment.created',
  'pharmacyOwner.comment.deleted',
  'productRequest.status.changed',
  'product.created',
  'product.updated',
  'product.published',
  'product.status.changed',
  'product.deleted',
  'product.comment.created',
  'product.comment.deleted',
  'productRequest.created',
  'productRequest.updated',
  'productRequest.deleted',
  'productRequest.comment.created',
  'productRequest.comment.deleted',
  'productRequest.pharmacyComment.created',
  'productRequest.pharmacyComment.deleted',
  'admin.platformOwner.granted',
  'admin.platformOwner.revoked',
  'adminEmployee.profile.updated',
  'adminEmployee.document.uploaded',
  'adminEmployee.document.replaced',
  'adminEmployee.document.deleted',
  'productCategory.created',
  'productCategory.updated',
  'productCategory.deleted',
  'position.created',
  'position.updated',
  'position.deleted',
  'order.created',
  'order.updated',
  'order.comment.created',
  'order.comment.deleted',
  // Read-model actions for existing order history entries.
  'order.status.changed',
  'order.product.added',
  'order.product.removed',
  'order.quantity.increased',
  'order.quantity.decreased',
] as const;

//===================================================================

export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number];

//===================================================================

// Canonical Admin Owner Activity groups. Keep technical actions available
// for immutable records and legacy links; the representative action is the
// filter value, not a new persisted audit action.
export const ADMIN_PHARMACY_OWNER_ACTIVITY_ACTIONS = [
  'pharmacyOwner.account.created',
  'pharmacyOwner.status.changed',
  'pharmacyOwner.profile.updated',
  'pharmacyOwner.comment.created',
  'pharmacyOwner.comment.deleted',
] as const satisfies readonly AdminAuditAction[];

//===================================================================

export function getAdminPharmacyOwnerActivityAction(
  action: AdminAuditAction | ''
): (typeof ADMIN_PHARMACY_OWNER_ACTIVITY_ACTIONS)[number] | '' {
  switch (action) {
    case 'pharmacyOwner.account.created':

    case 'pharmacyOwner.registrationDocuments.attached':
      return 'pharmacyOwner.account.created';

    case 'pharmacyOwner.status.changed':
      return 'pharmacyOwner.status.changed';

    case 'pharmacyOwner.profile.updated':
    case 'pharmacyOwner.photo.updated':
    case 'pharmacyOwner.document.uploaded':
    case 'pharmacyOwner.document.replaced':

    case 'pharmacyOwner.document.deleted':
      return 'pharmacyOwner.profile.updated';

    case 'pharmacyOwner.comment.created':
      return 'pharmacyOwner.comment.created';

    case 'pharmacyOwner.comment.deleted':
      return 'pharmacyOwner.comment.deleted';

    default:
      return '';
  }
}

//===================================================================

export const ADMIN_AUDIT_ENTITY_TYPES = [
  'pharmacy',
  'pharmacyAdminComment',
  'pharmacyPharmacyComment',
  'ownProductComment',
  'pharmacyEmployee',
  'pharmacyEmployeeComment',
  'client',
  'clientAdminComment',
  'clientComment',
  'pharmacyOwner',
  'pharmacyOwnerDocument',
  'pharmacyOwnerComment',
  'product',
  'productAdminComment',
  'productRequest',
  'productRequestAdminComment',
  'productRequestPharmacyComment',
  'adminAccess',
  'adminEmployee',
  'adminEmployeeDocument',
  'productCategory',
  'position',
  'order',
] as const;

//===================================================================

export type AdminAuditEntityType = (typeof ADMIN_AUDIT_ENTITY_TYPES)[number];

//===================================================================

export const ADMIN_AUDIT_ACTOR_TYPES = [
  'employee',
  'pharmacyOwner',
  'pharmacyEmployee',
  'client',
] as const;

export type AdminAuditActorType = (typeof ADMIN_AUDIT_ACTOR_TYPES)[number];

//===================================================================

export const ADMIN_AUDIT_SECTIONS = [
  'profile',
  'pharmacyOwners',
  'pharmacies',
  'products',
  'ownProducts',
  'productRequests',
  'clients',
  'orders',
  'productReviews',
  'pharmacyReviews',
  'employees',
  'positions',
  'sitePages',
  'categories',
] as const;

//===================================================================

export type AdminAuditSection = (typeof ADMIN_AUDIT_SECTIONS)[number];

//===================================================================

export type AdminAuditValue =
  | string
  | number
  | boolean
  | null
  | readonly string[];

//===================================================================

export type AdminAuditSnapshot = Readonly<Record<string, AdminAuditValue>>;

//===================================================================

export type AdminAuditActor = Readonly<{
  id: string;
  name: string;
  email: string;
  phone: string;
  pictureUrl?: string;
  role: 'admin' | 'pharmacy' | 'client';
  actorType: AdminAuditActorType;
  status: 'new' | 'active' | 'blocked';
}>;

//===================================================================

export type AdminAuditActorsResponse = Readonly<{
  items: readonly AdminAuditActor[];
  historicalActors?: readonly Readonly<{ id: string; name: string }>[];
}>;

//===================================================================

export type AdminAuditListItem = Readonly<{
  id: string;
  actorUserId: string;
  actorNameSnapshot: string;
  action: AdminAuditAction;
  section: AdminAuditSection;
  entityType: AdminAuditEntityType;
  entityId: string;
  entityLabelSnapshot: string;
  scopeEntityType?: AdminAuditEntityType;
  scopeEntityId?: string;
  pharmacyId?: string;
  changedFields: readonly string[];
  statusBefore?: string;
  statusAfter?: string;
  reason?: string;
  requestId: string;
  createdAt: string;
}>;

//===================================================================

export type AdminAuditDetails = AdminAuditListItem &
  Readonly<{
    before: AdminAuditSnapshot;
    after: AdminAuditSnapshot;
  }>;

//===================================================================

export type AdminAuditListResponse = Readonly<{
  items: readonly AdminAuditListItem[];
  page: number;
  perPage: 20 | 50 | 100;
  total: number;
  totalPages: number;
  earliestCreatedAt: string | null;
  availableActions?: readonly AdminAuditAction[];
  availableSections?: readonly AdminAuditSection[];
}>;

//===================================================================

export type AdminAuditDetailsResponse = Readonly<{
  auditLog: AdminAuditDetails;
}>;

//===================================================================

export type AdminAuditQueryParams = Readonly<{
  page?: number;
  perPage?: 20 | 50 | 100;
  dateFrom?: string;
  dateTo?: string;
  action?: AdminAuditAction;
  changeType?: 'status' | 'data';
  entityType?: AdminAuditEntityType;
  section?: AdminAuditSection;
  entityId?: string;
  actorUserId?: string;
  ownerUserId?: string;
  orderId?: string;
  actorType?: AdminAuditActorType;
  scopeEntityType?: AdminAuditEntityType;
  scopeEntityId?: string;
  requestId?: string;
}>;

//===================================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

//===================================================================

function isAdminAuditAction(value: unknown): value is AdminAuditAction {
  return (
    typeof value === 'string' &&
    (ADMIN_AUDIT_ACTIONS as readonly string[]).includes(value)
  );
}

//===================================================================

function isAdminAuditEntityType(value: unknown): value is AdminAuditEntityType {
  return (
    typeof value === 'string' &&
    (ADMIN_AUDIT_ENTITY_TYPES as readonly string[]).includes(value)
  );
}

//===================================================================

function isAdminAuditActorType(value: unknown): value is AdminAuditActorType {
  return (
    typeof value === 'string' &&
    (ADMIN_AUDIT_ACTOR_TYPES as readonly string[]).includes(value)
  );
}

//===================================================================

function isAdminAuditSection(value: unknown): value is AdminAuditSection {
  return (
    typeof value === 'string' &&
    (ADMIN_AUDIT_SECTIONS as readonly string[]).includes(value)
  );
}

//===================================================================

function parseStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new TypeError(`Invalid ${label}.`);
  }

  return [...value];
}

//===================================================================

function parseAuditValue(value: unknown, field: string): AdminAuditValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return [...value];
  }

  // A lifecycle state is always scalar: do not stringify malformed status
  // objects into a plausible user-facing status. Other historical fields (for
  // example location and bank details) can legitimately contain nested data.
  if (field === 'status' || field === 'reviewState') {
    throw new TypeError(`Invalid audit snapshot value for ${field}.`);
  }

  // Pre-field-level legacy records can contain nested data. Preserve a
  // human-readable JSON representation rather than rejecting the entire log.
  if (typeof value === 'object' && value !== null) {
    const serialized = JSON.stringify(value);

    return serialized && serialized.length > 1900
      ? `${serialized.slice(0, 1899)}…`
      : (serialized ?? null);
  }

  throw new TypeError(`Invalid audit snapshot value for ${field}.`);
}

//===================================================================

function parseAuditSnapshot(value: unknown): AdminAuditSnapshot {
  if (value == null) return {};
  if (!isRecord(value)) throw new TypeError('Invalid audit snapshot.');

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      parseAuditValue(item, key),
    ])
  );
}

//===================================================================

function parseListItem(value: unknown): AdminAuditListItem {
  if (!isRecord(value)) throw new TypeError('Invalid audit item.');

  const hasScope =
    value.scopeEntityType !== undefined || value.scopeEntityId !== undefined;

  if (
    typeof value.id !== 'string' ||
    typeof value.actorUserId !== 'string' ||
    typeof value.actorNameSnapshot !== 'string' ||
    !isAdminAuditAction(value.action) ||
    !isAdminAuditSection(value.section) ||
    !isAdminAuditEntityType(value.entityType) ||
    typeof value.entityId !== 'string' ||
    typeof value.entityLabelSnapshot !== 'string' ||
    (hasScope &&
      (!isAdminAuditEntityType(value.scopeEntityType) ||
        typeof value.scopeEntityId !== 'string')) ||
    (value.pharmacyId !== undefined &&
      (typeof value.pharmacyId !== 'string' ||
        !/^[a-f0-9]{24}$/.test(value.pharmacyId))) ||
    typeof value.requestId !== 'string' ||
    typeof value.createdAt !== 'string' ||
    Number.isNaN(Date.parse(value.createdAt)) ||
    (value.statusBefore !== undefined &&
      typeof value.statusBefore !== 'string') ||
    (value.statusAfter !== undefined &&
      typeof value.statusAfter !== 'string') ||
    (value.reason !== undefined && typeof value.reason !== 'string')
  ) {
    throw new TypeError('Invalid audit item.');
  }

  return {
    id: value.id,
    actorUserId: value.actorUserId,
    actorNameSnapshot: value.actorNameSnapshot,
    action: value.action,
    section: value.section,
    entityType: value.entityType,
    entityId: value.entityId,
    entityLabelSnapshot: value.entityLabelSnapshot,

    ...(hasScope
      ? {
          scopeEntityType: value.scopeEntityType as AdminAuditEntityType,
          scopeEntityId: value.scopeEntityId as string,
        }
      : {}),

    ...(typeof value.pharmacyId === 'string'
      ? { pharmacyId: value.pharmacyId }
      : {}),

    changedFields: parseStringArray(value.changedFields, 'changedFields'),

    ...(typeof value.statusBefore === 'string'
      ? { statusBefore: value.statusBefore }
      : {}),

    ...(typeof value.statusAfter === 'string'
      ? { statusAfter: value.statusAfter }
      : {}),

    ...(typeof value.reason === 'string' ? { reason: value.reason } : {}),

    requestId: value.requestId,
    createdAt: value.createdAt,
  };
}

//===================================================================

function parseAuditActor(value: unknown): AdminAuditActor {
  if (!isRecord(value)) throw new TypeError('Invalid audit actor.');

  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    (value.email != null && typeof value.email !== 'string') ||
    (value.phone != null && typeof value.phone !== 'string') ||
    (value.pictureUrl != null && typeof value.pictureUrl !== 'string') ||
    // Actor options must never accept or retain private address data.
    Object.hasOwn(value, 'address') ||
    (value.role !== 'admin' &&
      value.role !== 'pharmacy' &&
      value.role !== 'client') ||
    !isAdminAuditActorType(value.actorType) ||
    (value.role === 'admin' && value.actorType !== 'employee') ||
    (value.role === 'client' && value.actorType !== 'client') ||
    (value.role === 'pharmacy' &&
      value.actorType !== 'pharmacyOwner' &&
      value.actorType !== 'pharmacyEmployee') ||
    (value.status !== 'new' &&
      value.status !== 'active' &&
      value.status !== 'blocked')
  ) {
    throw new TypeError('Invalid audit actor.');
  }

  return {
    id: value.id,
    name: value.name,
    email: typeof value.email === 'string' ? value.email : '',
    phone: typeof value.phone === 'string' ? value.phone : '',

    ...(typeof value.pictureUrl === 'string'
      ? { pictureUrl: value.pictureUrl }
      : {}),

    role: value.role,
    actorType: value.actorType,
    status: value.status,
  };
}

//===================================================================

export function parseAdminAuditActorsResponse(
  value: unknown
): AdminAuditActorsResponse {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new TypeError('Invalid audit actors response.');
  }

  const items = value.items.map(parseAuditActor);

  if (value.historicalActors === undefined) return { items };

  if (!Array.isArray(value.historicalActors))
    throw new TypeError('Invalid historical audit actors.');

  const historicalActors = value.historicalActors.map((actor: unknown) => {
    if (
      !isRecord(actor) ||
      typeof actor.id !== 'string' ||
      typeof actor.name !== 'string'
    )
      throw new TypeError('Invalid historical audit actor.');

    return { id: actor.id, name: actor.name };
  });

  return { items, historicalActors };
}

//===================================================================

export function parseAdminAuditListResponse(
  value: unknown
): AdminAuditListResponse {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new TypeError('Invalid audit list response.');
  }

  if (
    !Number.isInteger(value.page) ||
    !Number.isInteger(value.perPage) ||
    !Number.isInteger(value.total) ||
    !Number.isInteger(value.totalPages) ||
    (value.earliestCreatedAt !== null &&
      !isCalendarDateString(value.earliestCreatedAt)) ||
    (value.perPage !== 20 && value.perPage !== 50 && value.perPage !== 100) ||
    (value.page as number) < 1 ||
    (value.total as number) < 0 ||
    (value.totalPages as number) < 0
  ) {
    throw new TypeError('Invalid audit pagination response.');
  }

  return {
    items: value.items.map(parseListItem),
    page: value.page as number,
    perPage: value.perPage as 20 | 50 | 100,
    total: value.total as number,
    totalPages: value.totalPages as number,
    earliestCreatedAt: value.earliestCreatedAt as string | null,

    availableSections: Array.isArray(value.availableSections)
      ? value.availableSections.filter(isAdminAuditSection)
      : undefined,

    availableActions: Array.isArray(value.availableActions)
      ? value.availableActions.filter(isAdminAuditAction)
      : undefined,
  };
}

//===================================================================

export function parseAdminAuditDetailsResponse(
  value: unknown
): AdminAuditDetailsResponse {
  if (!isRecord(value) || !isRecord(value.auditLog)) {
    throw new TypeError('Invalid audit details response.');
  }

  const auditLog = parseListItem(value.auditLog);

  return {
    auditLog: {
      ...auditLog,

      before: parseAuditSnapshot(value.auditLog.before),
      after: parseAuditSnapshot(value.auditLog.after),
    },
  };
}
