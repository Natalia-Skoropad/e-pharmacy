export const ADMIN_AUDIT_ACTIONS = {
  PHARMACY_STATUS_CHANGED: 'pharmacy.status.changed',
  PHARMACY_CORRECTIONS_REQUESTED: 'pharmacy.corrections.requested',
  PHARMACY_REACTIVATION_REVIEWED: 'pharmacy.reactivation.reviewed',
  PHARMACY_VERIFICATION_WITHDRAWN: 'pharmacy.verification.withdrawn',
  PHARMACY_MODERATION_WITHDRAWN: 'pharmacy.moderation.withdrawn',
  PHARMACY_REACTIVATION_WITHDRAWN: 'pharmacy.reactivation.withdrawn',
  PHARMACY_REACTIVATION_REQUESTED: 'pharmacy.reactivation.requested',
  PHARMACY_REACTIVATION_REJECTED: 'pharmacy.reactivation.rejected',
  PHARMACY_PROFILE_UPDATED: 'pharmacy.profile.updated',
  PHARMACY_CREATED: 'pharmacy.created',
  PHARMACY_DELETED: 'pharmacy.deleted',
  PHARMACY_MODERATION_SUBMITTED: 'pharmacy.moderation.submitted',
  PHARMACY_COMMENT_CREATED: 'pharmacy.comment.created',
  PHARMACY_COMMENT_DELETED: 'pharmacy.comment.deleted',
  PHARMACY_PRIVATE_COMMENT_CREATED: 'pharmacy.pharmacyComment.created',
  PHARMACY_PRIVATE_COMMENT_DELETED: 'pharmacy.pharmacyComment.deleted',
  OWN_PRODUCT_COMMENT_CREATED: 'ownProduct.comment.created',
  OWN_PRODUCT_COMMENT_DELETED: 'ownProduct.comment.deleted',
  PHARMACY_EMPLOYEE_CREATED: 'pharmacyEmployee.created',
  PHARMACY_EMPLOYEE_UPDATED: 'pharmacyEmployee.updated',
  PHARMACY_EMPLOYEE_DELETED: 'pharmacyEmployee.deleted',
  PHARMACY_EMPLOYEE_STATUS_CHANGED: 'pharmacyEmployee.status.changed',
  PHARMACY_EMPLOYEE_COMMENT_CREATED: 'pharmacyEmployee.comment.created',
  PHARMACY_EMPLOYEE_COMMENT_DELETED: 'pharmacyEmployee.comment.deleted',
  CLIENT_ACCOUNT_CREATED: 'client.account.created',
  CLIENT_PROFILE_UPDATED: 'client.profile.updated',
  CLIENT_STATUS_CHANGED: 'client.status.changed',
  CLIENT_ADMIN_COMMENT_CREATED: 'client.adminComment.created',
  CLIENT_ADMIN_COMMENT_DELETED: 'client.adminComment.deleted',
  CLIENT_COMMENT_CREATED: 'client.comment.created',
  CLIENT_COMMENT_DELETED: 'client.comment.deleted',

  PHARMACY_REGISTRATION_DOCUMENTS_ATTACHED:
    'pharmacy.registrationDocuments.attached',

  PHARMACY_OWNER_ACCOUNT_CREATED: 'pharmacyOwner.account.created',

  PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED:
    'pharmacyOwner.registrationDocuments.attached',

  PHARMACY_OWNER_PROFILE_UPDATED: 'pharmacyOwner.profile.updated',
  PHARMACY_OWNER_PHOTO_UPDATED: 'pharmacyOwner.photo.updated',
  PHARMACY_OWNER_STATUS_CHANGED: 'pharmacyOwner.status.changed',
  PHARMACY_OWNER_DOCUMENT_UPLOADED: 'pharmacyOwner.document.uploaded',
  PHARMACY_OWNER_DOCUMENT_REPLACED: 'pharmacyOwner.document.replaced',
  PHARMACY_OWNER_DOCUMENT_DELETED: 'pharmacyOwner.document.deleted',
  PHARMACY_OWNER_COMMENT_CREATED: 'pharmacyOwner.comment.created',
  PHARMACY_OWNER_COMMENT_DELETED: 'pharmacyOwner.comment.deleted',
  PRODUCT_REQUEST_STATUS_CHANGED: 'productRequest.status.changed',
  PRODUCT_CREATED: 'product.created',
  PRODUCT_UPDATED: 'product.updated',
  PRODUCT_PUBLISHED: 'product.published',
  PRODUCT_STATUS_CHANGED: 'product.status.changed',
  PRODUCT_DELETED: 'product.deleted',
  PRODUCT_COMMENT_CREATED: 'product.comment.created',
  PRODUCT_COMMENT_DELETED: 'product.comment.deleted',
  PRODUCT_REQUEST_CREATED: 'productRequest.created',
  PRODUCT_REQUEST_UPDATED: 'productRequest.updated',
  PRODUCT_REQUEST_DELETED: 'productRequest.deleted',
  PRODUCT_REQUEST_COMMENT_CREATED: 'productRequest.comment.created',
  PRODUCT_REQUEST_COMMENT_DELETED: 'productRequest.comment.deleted',

  PRODUCT_REQUEST_PHARMACY_COMMENT_CREATED:
    'productRequest.pharmacyComment.created',

  PRODUCT_REQUEST_PHARMACY_COMMENT_DELETED:
    'productRequest.pharmacyComment.deleted',

  PLATFORM_OWNER_GRANTED: 'admin.platformOwner.granted',
  PLATFORM_OWNER_REVOKED: 'admin.platformOwner.revoked',
  ADMIN_EMPLOYEE_PROFILE_UPDATED: 'adminEmployee.profile.updated',
  ADMIN_EMPLOYEE_DOCUMENT_UPLOADED: 'adminEmployee.document.uploaded',
  ADMIN_EMPLOYEE_DOCUMENT_REPLACED: 'adminEmployee.document.replaced',
  ADMIN_EMPLOYEE_DOCUMENT_DELETED: 'adminEmployee.document.deleted',
  PRODUCT_CATEGORY_CREATED: 'productCategory.created',
  PRODUCT_CATEGORY_UPDATED: 'productCategory.updated',
  PRODUCT_CATEGORY_DELETED: 'productCategory.deleted',
  POSITION_CREATED: 'position.created',
  POSITION_UPDATED: 'position.updated',
  POSITION_DELETED: 'position.deleted',
  ORDER_CREATED: 'order.created',
  ORDER_UPDATED: 'order.updated',
  ORDER_COMMENT_CREATED: 'order.comment.created',
  ORDER_COMMENT_DELETED: 'order.comment.deleted',
  ORDER_STATUS_CHANGED: 'order.status.changed',
  ORDER_PRODUCT_ADDED: 'order.product.added',
  ORDER_PRODUCT_REMOVED: 'order.product.removed',
  ORDER_QUANTITY_INCREASED: 'order.quantity.increased',
  ORDER_QUANTITY_DECREASED: 'order.quantity.decreased',
} as const;

//===============================================================

export type AdminAuditAction =
  (typeof ADMIN_AUDIT_ACTIONS)[keyof typeof ADMIN_AUDIT_ACTIONS];

//===============================================================

export const ADMIN_AUDIT_ACTION_VALUES = Object.freeze(
  Object.values(ADMIN_AUDIT_ACTIONS) as AdminAuditAction[]

  //===============================================================
);

const ADMIN_AUDIT_ACTION_SET = new Set<string>(ADMIN_AUDIT_ACTION_VALUES);

//===============================================================

export function isAdminAuditAction(value: unknown): value is AdminAuditAction {
  return typeof value === 'string' && ADMIN_AUDIT_ACTION_SET.has(value);
}

//===============================================================

const LEGACY_ADMIN_AUDIT_ACTION_ALIASES: Readonly<
  Record<string, AdminAuditAction>
> = {
  'admin.employeeDocument.uploaded':
    ADMIN_AUDIT_ACTIONS.ADMIN_EMPLOYEE_DOCUMENT_UPLOADED,

  'admin.employeeDocument.replaced':
    ADMIN_AUDIT_ACTIONS.ADMIN_EMPLOYEE_DOCUMENT_REPLACED,

  'admin.employeeDocument.deleted':
    ADMIN_AUDIT_ACTIONS.ADMIN_EMPLOYEE_DOCUMENT_DELETED,
};

//===============================================================

export function normalizeStoredAdminAuditAction(
  value: unknown
): AdminAuditAction | null {
  if (isAdminAuditAction(value)) return value;
  if (typeof value !== 'string') return null;

  return LEGACY_ADMIN_AUDIT_ACTION_ALIASES[value] ?? null;
}

//===============================================================

export function getStoredAdminAuditActionValues(
  action: AdminAuditAction
): readonly string[] {
  const legacyAliases = Object.entries(LEGACY_ADMIN_AUDIT_ACTION_ALIASES)
    .filter(([, canonicalAction]) => canonicalAction === action)
    .map(([legacyAction]) => legacyAction);

  return [action, ...legacyAliases];
}

//===============================================================

// Admin read groups use existing canonical action IDs, not new persisted
// actions. Legacy action URLs/queries resolve to the same five groups.
export const ADMIN_PHARMACY_OWNER_ACTION_GROUPS = {
  [ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED]: [
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
  ],
  [ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED]: [
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
  ],
  [ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED]: [
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_UPLOADED,
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_REPLACED,
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_DELETED,
  ],
  [ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_CREATED]: [
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_CREATED,
  ],
  [ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_DELETED]: [
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_DELETED,
  ],
} as const satisfies Partial<
  Record<AdminAuditAction, readonly AdminAuditAction[]>
>;

//===============================================================

export function getAdminPharmacyOwnerActionGroup(
  action: AdminAuditAction
): keyof typeof ADMIN_PHARMACY_OWNER_ACTION_GROUPS | undefined {
  return (
    Object.keys(ADMIN_PHARMACY_OWNER_ACTION_GROUPS) as Array<
      keyof typeof ADMIN_PHARMACY_OWNER_ACTION_GROUPS
    >
  ).find((group) =>
    (
      ADMIN_PHARMACY_OWNER_ACTION_GROUPS[group] as readonly AdminAuditAction[]
    ).includes(action)
  );
}

//===============================================================

export function getAdminPharmacyOwnerFilterActions(
  action: AdminAuditAction
): readonly AdminAuditAction[] | undefined {
  const group = getAdminPharmacyOwnerActionGroup(action);

  return group ? ADMIN_PHARMACY_OWNER_ACTION_GROUPS[group] : undefined;
}

//===============================================================

/** User-facing pharmacy filters group related events; exact stored action
 * normalization and the audit detail presentation remain unchanged. */
export function getAdminAuditFilterActionValues(
  action: AdminAuditAction
): readonly string[] {
  if (action === ADMIN_AUDIT_ACTIONS.PHARMACY_STATUS_CHANGED) {
    return [
      action,
      ADMIN_AUDIT_ACTIONS.PHARMACY_MODERATION_SUBMITTED,
      ADMIN_AUDIT_ACTIONS.PHARMACY_CORRECTIONS_REQUESTED,
      ADMIN_AUDIT_ACTIONS.PHARMACY_VERIFICATION_WITHDRAWN,
      ADMIN_AUDIT_ACTIONS.PHARMACY_MODERATION_WITHDRAWN,
      ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_REQUESTED,
      ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_REVIEWED,
      ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_REJECTED,
      ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_WITHDRAWN,
    ];
  }

  if (action === ADMIN_AUDIT_ACTIONS.PHARMACY_PROFILE_UPDATED) {
    return [
      action,
      ADMIN_AUDIT_ACTIONS.PHARMACY_REGISTRATION_DOCUMENTS_ATTACHED,
    ];
  }

  return getStoredAdminAuditActionValues(action);
}

//===============================================================

export const ADMIN_AUDIT_ENTITY_TYPES = {
  PHARMACY: 'pharmacy',
  PHARMACY_COMMENT: 'pharmacyAdminComment',
  PHARMACY_PRIVATE_COMMENT: 'pharmacyPharmacyComment',
  OWN_PRODUCT_COMMENT: 'ownProductComment',
  PHARMACY_EMPLOYEE: 'pharmacyEmployee',
  PHARMACY_EMPLOYEE_COMMENT: 'pharmacyEmployeeComment',
  CLIENT: 'client',
  CLIENT_ADMIN_COMMENT: 'clientAdminComment',
  CLIENT_COMMENT: 'clientComment',
  PHARMACY_OWNER: 'pharmacyOwner',
  PHARMACY_OWNER_DOCUMENT: 'pharmacyOwnerDocument',
  PHARMACY_OWNER_COMMENT: 'pharmacyOwnerComment',
  PRODUCT: 'product',
  PRODUCT_COMMENT: 'productAdminComment',
  PRODUCT_REQUEST: 'productRequest',
  PRODUCT_REQUEST_COMMENT: 'productRequestAdminComment',
  PRODUCT_REQUEST_PHARMACY_COMMENT: 'productRequestPharmacyComment',
  ADMIN_ACCESS: 'adminAccess',
  ADMIN_EMPLOYEE: 'adminEmployee',
  ADMIN_EMPLOYEE_DOCUMENT: 'adminEmployeeDocument',
  PRODUCT_CATEGORY: 'productCategory',
  POSITION: 'position',
  ORDER: 'order',
} as const;

//===============================================================

export type AdminAuditEntityType =
  (typeof ADMIN_AUDIT_ENTITY_TYPES)[keyof typeof ADMIN_AUDIT_ENTITY_TYPES];

//===============================================================

export const ADMIN_AUDIT_ENTITY_TYPE_VALUES = Object.freeze(
  Object.values(ADMIN_AUDIT_ENTITY_TYPES) as AdminAuditEntityType[]
);

//===============================================================

const ADMIN_AUDIT_ENTITY_TYPE_SET = new Set<string>(
  ADMIN_AUDIT_ENTITY_TYPE_VALUES
);

//===============================================================

export function isAdminAuditEntityType(
  value: unknown
): value is AdminAuditEntityType {
  return typeof value === 'string' && ADMIN_AUDIT_ENTITY_TYPE_SET.has(value);
}

//===============================================================

export const ADMIN_AUDIT_ACTOR_TYPES = {
  EMPLOYEE: 'employee',
  PHARMACY_OWNER: 'pharmacyOwner',
  PHARMACY_EMPLOYEE: 'pharmacyEmployee',
  CLIENT: 'client',
} as const;

//===============================================================

export type AdminAuditActorType =
  (typeof ADMIN_AUDIT_ACTOR_TYPES)[keyof typeof ADMIN_AUDIT_ACTOR_TYPES];

//===============================================================

export const ADMIN_AUDIT_ACTOR_TYPE_VALUES = Object.freeze(
  Object.values(ADMIN_AUDIT_ACTOR_TYPES) as AdminAuditActorType[]
);

//===============================================================

const ADMIN_AUDIT_ACTOR_TYPE_SET = new Set<string>(
  ADMIN_AUDIT_ACTOR_TYPE_VALUES
);

//===============================================================

export function isAdminAuditActorType(
  value: unknown
): value is AdminAuditActorType {
  return typeof value === 'string' && ADMIN_AUDIT_ACTOR_TYPE_SET.has(value);
}

//===============================================================

export const ADMIN_AUDIT_SECTIONS = {
  PROFILE: 'profile',
  PHARMACY_OWNERS: 'pharmacyOwners',
  PHARMACIES: 'pharmacies',
  PRODUCTS: 'products',
  OWN_PRODUCTS: 'ownProducts',
  PRODUCT_REQUESTS: 'productRequests',
  CLIENTS: 'clients',
  ORDERS: 'orders',
  PRODUCT_REVIEWS: 'productReviews',
  PHARMACY_REVIEWS: 'pharmacyReviews',
  EMPLOYEES: 'employees',
  POSITIONS: 'positions',
  SITE_PAGES: 'sitePages',
  CATEGORIES: 'categories',
} as const;

//===============================================================

export type AdminAuditSection =
  (typeof ADMIN_AUDIT_SECTIONS)[keyof typeof ADMIN_AUDIT_SECTIONS];

//===============================================================

export const ADMIN_AUDIT_SECTION_VALUES = Object.freeze(
  Object.values(ADMIN_AUDIT_SECTIONS) as AdminAuditSection[]
);

//===============================================================

const ADMIN_AUDIT_SECTION_SET = new Set<string>(ADMIN_AUDIT_SECTION_VALUES);

//===============================================================

export function isAdminAuditSection(
  value: unknown
): value is AdminAuditSection {
  return typeof value === 'string' && ADMIN_AUDIT_SECTION_SET.has(value);
}

//===============================================================

/**
 * Canonical, owner-scoped client comment events. Register all three fields
 * together so the writer, runtime validators and the MongoDB enum schema
 * agree even before the Owner Activity History UI has been implemented.
 * Client comments are a Clients activity, not a pharmacy-specific note.
 */
export const CLIENT_COMMENT_AUDIT_EVENTS = Object.freeze({
  CREATED: Object.freeze({
    action: ADMIN_AUDIT_ACTIONS.CLIENT_COMMENT_CREATED,
    section: ADMIN_AUDIT_SECTIONS.CLIENTS,
    entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT,
  }),

  DELETED: Object.freeze({
    action: ADMIN_AUDIT_ACTIONS.CLIENT_COMMENT_DELETED,
    section: ADMIN_AUDIT_SECTIONS.CLIENTS,
    entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT,
  }),
});

//===============================================================

export const ADMIN_AUDIT_LIMITS = {
  actorName: 160,
  entityId: 256,
  entityLabel: 240,
  reason: 1000,
  requestId: 128,
  changedFields: 50,
  fieldName: 100,
  stringValue: 2000,
  stringArray: 100,
} as const;

//===============================================================

/** MongoDB TTL retention for Activity history: at most three 365-day years. */
export const ADMIN_AUDIT_RETENTION_SECONDS = 60 * 60 * 24 * 365 * 3;
