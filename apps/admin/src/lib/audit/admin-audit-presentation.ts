import {
  PHARMACY_STATUS_PRESENTATION,
  PRODUCT_REQUEST_STATUS_PRESENTATION,
  type StatusPresentationTone,
} from '@e-pharmacy/config/presentation';

import { ADMIN_ROUTES } from '@/lib/routes';

import type {
  AdminAuditAction,
  AdminAuditActor,
  AdminAuditActorType,
  AdminAuditEntityType,
  AdminAuditListItem,
  AdminAuditSection,
  AdminAuditValue,
} from './admin-audit';

//===================================================================

const ACTION_LABELS: Record<AdminAuditAction, string> = {
  'pharmacy.created': 'Pharmacy created',
  'pharmacy.deleted': 'Pharmacy draft deleted',
  'pharmacy.status.changed': 'Pharmacy status changed',
  'pharmacy.reactivation.reviewed': 'Pharmacy reactivation reviewed',
  'pharmacy.verification.withdrawn': 'Pharmacy verification cancelled',
  'pharmacy.moderation.withdrawn': 'Pharmacy moderation cancelled',
  'pharmacy.reactivation.withdrawn': 'Pharmacy reactivation cancelled',
  'pharmacy.reactivation.requested': 'Pharmacy reactivation requested',
  'pharmacy.reactivation.rejected': 'Pharmacy reactivation rejected',
  'pharmacy.profile.updated': 'Pharmacy profile updated',
  'pharmacy.moderation.submitted': 'Pharmacy submitted for moderation',
  'pharmacy.comment.created': 'Pharmacy admin comment created',
  'pharmacy.comment.deleted': 'Pharmacy admin comment deleted',
  'client.comment.created': 'Client comment created',
  'client.comment.deleted': 'Client comment deleted',
  'pharmacy.corrections.requested': 'Pharmacy corrections requested',
  'pharmacy.registrationDocuments.attached': 'Registration documents attached',
  'pharmacyOwner.account.created': 'Pharmacy owner account created',

  'pharmacyOwner.registrationDocuments.attached':
    'Owner registration documents attached',

  'pharmacyOwner.profile.updated': 'Pharmacy owner profile updated',
  'pharmacyOwner.photo.updated': 'Pharmacy owner photo updated',
  'pharmacyOwner.status.changed': 'Pharmacy owner status changed',
  'pharmacyOwner.document.uploaded': 'Pharmacy owner document uploaded',
  'pharmacyOwner.document.replaced': 'Pharmacy owner document replaced',
  'pharmacyOwner.document.deleted': 'Pharmacy owner document deleted',
  'pharmacyOwner.comment.created': 'Pharmacy owner comment created',
  'pharmacyOwner.comment.deleted': 'Pharmacy owner comment deleted',
  'productRequest.status.changed': 'Product request status changed',
  'productRequest.created': 'Product request created',
  'productRequest.updated': 'Product request data updated',
  'productRequest.deleted': 'Product request draft deleted',
  'productRequest.comment.created': 'Product request Admin comment created',
  'productRequest.comment.deleted': 'Product request Admin comment deleted',
  'admin.platformOwner.granted': 'Platform Owner granted',
  'admin.platformOwner.revoked': 'Platform Owner removed',
  'adminEmployee.profile.updated': 'Admin profile updated',
  'adminEmployee.document.uploaded': 'Admin document uploaded',
  'adminEmployee.document.replaced': 'Admin document replaced',
  'adminEmployee.document.deleted': 'Admin document deleted',
  'productCategory.created': 'Product category created',
  'productCategory.updated': 'Product category updated',
  'productCategory.deleted': 'Product category deleted',
  'position.created': 'Position created',
  'position.updated': 'Position updated',
  'position.deleted': 'Position deleted',
};

//===================================================================

const STATUS_PRESENTATION_BY_VALUE = {
  active: PHARMACY_STATUS_PRESENTATION.active,
  blocked: PHARMACY_STATUS_PRESENTATION.blocked,
  new: PHARMACY_STATUS_PRESENTATION.new,
  on_verification: PHARMACY_STATUS_PRESENTATION.on_verification,
  on_moderation: PHARMACY_STATUS_PRESENTATION.on_moderation,
  on_reactivation: PHARMACY_STATUS_PRESENTATION.on_reactivation,
  draft: PRODUCT_REQUEST_STATUS_PRESENTATION.new,
  in_progress: PRODUCT_REQUEST_STATUS_PRESENTATION.on_moderation,
  approved: PRODUCT_REQUEST_STATUS_PRESENTATION.approved,
  rejected: PRODUCT_REQUEST_STATUS_PRESENTATION.rejected,
} as const;

//===================================================================

type KnownAuditStatus = keyof typeof STATUS_PRESENTATION_BY_VALUE;

//===================================================================

const CREATE_ACTIONS: ReadonlySet<AdminAuditAction> = new Set([
  'pharmacy.created',
  'productRequest.created',
  'pharmacy.registrationDocuments.attached',
  'pharmacyOwner.account.created',
  'pharmacyOwner.registrationDocuments.attached',
  'admin.platformOwner.granted',
  'adminEmployee.document.uploaded',
  'pharmacyOwner.document.uploaded',
  'pharmacyOwner.comment.created',
  'pharmacy.comment.created',
  'productRequest.comment.created',
  'client.comment.created',
  'productCategory.created',
  'position.created',
]);

const DELETE_ACTIONS: ReadonlySet<AdminAuditAction> = new Set([
  'pharmacy.deleted',
  'productRequest.deleted',
  'admin.platformOwner.revoked',
  'adminEmployee.document.deleted',
  'pharmacyOwner.document.deleted',
  'pharmacyOwner.comment.deleted',
  'pharmacy.comment.deleted',
  'productRequest.comment.deleted',
  'client.comment.deleted',
  'productCategory.deleted',
  'position.deleted',
]);

const UPDATE_ACTIONS: ReadonlySet<AdminAuditAction> = new Set([
  'pharmacy.corrections.requested',
  'pharmacy.reactivation.reviewed',
  'pharmacy.verification.withdrawn',
  'pharmacy.moderation.withdrawn',
  'pharmacy.reactivation.withdrawn',
  'pharmacy.reactivation.requested',
  'pharmacy.reactivation.rejected',
  'pharmacy.profile.updated',
  'productRequest.updated',
  'pharmacy.moderation.submitted',
  'adminEmployee.profile.updated',
  'pharmacyOwner.profile.updated',
  'pharmacyOwner.document.replaced',
  'pharmacyOwner.photo.updated',
  'adminEmployee.document.replaced',
  'productCategory.updated',
  'position.updated',
]);

//===================================================================

const ENTITY_LABELS: Record<AdminAuditEntityType, string> = {
  pharmacy: 'Pharmacy',
  pharmacyAdminComment: 'Pharmacy admin comment',
  clientComment: 'Client comment',
  pharmacyOwner: 'Pharmacy owner',
  pharmacyOwnerDocument: 'Pharmacy owner document',
  pharmacyOwnerComment: 'Pharmacy owner comment',
  productRequest: 'Product request',
  productRequestAdminComment: 'Product request Admin comment',
  adminAccess: 'Admin access',
  adminEmployee: 'Admin employee',
  adminEmployeeDocument: 'Admin document',
  productCategory: 'Product category',
  position: 'Position',
};

//===================================================================

const SECTION_LABELS: Record<AdminAuditSection, string> = {
  profile: 'Employees',
  pharmacyOwners: 'Pharmacy owners',
  pharmacies: 'Pharmacies',
  products: 'Products',
  productRequests: 'Product requests',
  clients: 'Clients',
  orders: 'Orders',
  productReviews: 'Product reviews',
  pharmacyReviews: 'Pharmacy reviews',
  employees: 'Employees',
  positions: 'Positions',
  sitePages: 'Site pages',
  categories: 'Product categories',
};

//===================================================================

const SECTION_ROUTES: Record<AdminAuditSection, string> = {
  profile: ADMIN_ROUTES.PROFILE,
  pharmacyOwners: ADMIN_ROUTES.PHARMACY_OWNERS,
  pharmacies: ADMIN_ROUTES.PHARMACIES,
  products: ADMIN_ROUTES.PRODUCTS,
  productRequests: ADMIN_ROUTES.PRODUCT_REQUESTS,
  clients: ADMIN_ROUTES.CLIENTS,
  orders: ADMIN_ROUTES.ORDERS,
  productReviews: ADMIN_ROUTES.REVIEWS_PRODUCTS,
  pharmacyReviews: ADMIN_ROUTES.REVIEWS_PHARMACIES,
  employees: ADMIN_ROUTES.SETTINGS_EMPLOYEES,
  positions: ADMIN_ROUTES.SETTINGS_POSITIONS,
  sitePages: ADMIN_ROUTES.SETTINGS_SITE_PAGES,
  categories: ADMIN_ROUTES.SETTINGS_PRODUCT_CATEGORIES,
};

//===================================================================

export type AdminAuditLocation = Readonly<{
  section: AdminAuditSection;
  label: string;
  href: string;
}>;

//===================================================================

export function getAdminAuditActionLabel(action: AdminAuditAction): string {
  if (
    action.startsWith('pharmacy.') &&
    (action === 'pharmacy.created' ||
      action === 'pharmacy.status.changed' ||
      action === 'pharmacy.moderation.submitted' ||
      action === 'pharmacy.corrections.requested' ||
      action.startsWith('pharmacy.reactivation.') ||
      action === 'pharmacy.verification.withdrawn' ||
      action === 'pharmacy.moderation.withdrawn')
  )
    return 'Pharmacy status changed';
  return ACTION_LABELS[action];
}

//===================================================================

/** Pharmacy changes have exactly two filter/display categories. The stored
 * action remains precise in the audit database and API for traceability. */
export function getAdminAuditDisplayType(action: AdminAuditAction): string {
  if (action.startsWith('pharmacy.')) {
    return getAdminAuditActionLabel(action) === 'Pharmacy status changed'
      ? 'Pharmacy status changed'
      : 'Pharmacy data changed';
  }

  return getAdminAuditActionLabel(action);
}

//===================================================================

export function getAdminAuditActorTypeLabel(
  actorType: AdminAuditActorType
): string {
  if (actorType === 'employee') return 'employee';
  if (actorType === 'pharmacyOwner') return 'pharmacy owner';

  return 'pharmacy employee';
}

//===================================================================

export function getAdminAuditActorHref(
  actor: Pick<AdminAuditActor, 'id' | 'actorType'>
): string | null {
  if (actor.actorType === 'employee') {
    return `${ADMIN_ROUTES.SETTINGS_EMPLOYEES}/${encodeURIComponent(actor.id)}`;
  }

  if (actor.actorType === 'pharmacyOwner') {
    return `${ADMIN_ROUTES.PHARMACY_OWNERS}/${encodeURIComponent(actor.id)}`;
  }

  return null;
}

//===================================================================

export function getAdminAuditEntityLabel(
  entityType: AdminAuditEntityType
): string {
  return ENTITY_LABELS[entityType];
}

//===================================================================

export function getAdminAuditSectionLabel(section: AdminAuditSection): string {
  return SECTION_LABELS[section];
}

//===================================================================

export function getAdminAuditLocation(
  item: Pick<AdminAuditListItem, 'section'> &
    Partial<
      Pick<
        AdminAuditListItem,
        'entityType' | 'scopeEntityType' | 'scopeEntityId'
      >
    >
): AdminAuditLocation {
  const section = item.section === 'profile' ? 'employees' : item.section;

  // Owner dictionaries are not the global Admin Positions registry.
  if (
    section === 'positions' &&
    item.entityType === 'position' &&
    item.scopeEntityType === 'pharmacyOwner' &&
    item.scopeEntityId
  ) {
    return {
      section,
      label: 'Pharmacy positions',
      href: ADMIN_ROUTES.PHARMACY_OWNERS,
    };
  }

  return {
    section,
    label: SECTION_LABELS[section],
    href: SECTION_ROUTES[section],
  };
}

//===================================================================

export type AdminAuditPageLocation = Readonly<{
  href: string;
  label: string;
  section: AdminAuditSection;
  entityId: string;
}>;

//===================================================================

export function getAdminAuditPageLocation(
  item: Pick<
    AdminAuditListItem,
    | 'section'
    | 'entityType'
    | 'entityId'
    | 'entityLabelSnapshot'
    | 'pharmacyId'
    | 'scopeEntityType'
    | 'scopeEntityId'
    | 'actorUserId'
  >
): AdminAuditPageLocation | null {
  const section = item.section === 'profile' ? 'employees' : item.section;

  // Detail routes for pharmacies and requests must use their own entity ID,
  // not a parent owner/employee ID from the audit scope.
  const id = item.entityId;

  if (
    section === 'positions' &&
    item.entityType === 'position' &&
    item.scopeEntityType === 'pharmacyOwner' &&
    item.scopeEntityId
  ) {
    return {
      section: 'pharmacyOwners',
      entityId: item.scopeEntityId,
      label: 'Pharmacy owner',
      href: `${ADMIN_ROUTES.PHARMACY_OWNERS}/${encodeURIComponent(item.scopeEntityId)}`,
    };
  }

  if (section === 'pharmacies' && item.entityType === 'pharmacy') {
    return {
      section,
      entityId: id,
      label: item.entityLabelSnapshot,
      href: `${ADMIN_ROUTES.PHARMACIES}/${encodeURIComponent(id)}`,
    };
  }

  // A pharmacy-scoped audit event may target a comment or another subordinate
  // document, whose entity ID is NOT the page ID. Resolve the parent explicitly.
  if (
    section === 'pharmacies' &&
    (item.pharmacyId ||
      (item.scopeEntityType === 'pharmacy' ? item.scopeEntityId : null))
  ) {
    const pharmacyId = item.pharmacyId || item.scopeEntityId!;

    return {
      section,
      entityId: pharmacyId,
      label: 'Pharmacy',
      href: `${ADMIN_ROUTES.PHARMACIES}/${encodeURIComponent(pharmacyId)}`,
    };
  }

  if (section === 'pharmacyOwners') {
    const ownerId =
      item.entityType === 'pharmacyOwner'
        ? item.entityId
        : item.scopeEntityType === 'pharmacyOwner'
          ? item.scopeEntityId
          : null;

    if (ownerId)
      return {
        section,
        entityId: ownerId,

        label:
          item.entityType === 'pharmacyOwner'
            ? item.entityLabelSnapshot
            : 'Pharmacy owner',

        href: `${ADMIN_ROUTES.PHARMACY_OWNERS}/${encodeURIComponent(ownerId)}`,
      };
  }

  if (section === 'productRequests') {
    const requestId =
      item.entityType === 'productRequest'
        ? id
        : item.scopeEntityType === 'productRequest'
          ? item.scopeEntityId
          : null;

    if (requestId)
      return {
        section,
        entityId: requestId,

        label:
          item.entityType === 'productRequest'
            ? item.entityLabelSnapshot
            : 'Product request',

        href: `${ADMIN_ROUTES.PRODUCT_REQUESTS}/${encodeURIComponent(requestId)}`,
      };
  }

  if (section === 'employees') {
    const employeeId =
      item.entityType === 'adminEmployee' || item.entityType === 'adminAccess'
        ? item.entityId
        : item.scopeEntityType === 'adminEmployee'
          ? item.scopeEntityId
          : item.section === 'profile' ||
              item.entityType === 'adminEmployeeDocument'
            ? item.actorUserId
            : null;

    if (employeeId)
      return {
        section,
        entityId: employeeId,

        label:
          item.entityType === 'adminEmployee'
            ? item.entityLabelSnapshot
            : 'Employee profile',

        href: `${ADMIN_ROUTES.SETTINGS_EMPLOYEES}/${encodeURIComponent(employeeId)}`,
      };
  }
  // Positions and categories have only the parent list page (no detail route).
  return null;
}

//===================================================================

export function formatAdminAuditValue(
  value: AdminAuditValue | undefined
): string {
  if (value === undefined) return '—';
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None';

  return String(value);
}

//===================================================================

function isKnownAuditStatus(value: string): value is KnownAuditStatus {
  return Object.prototype.hasOwnProperty.call(
    STATUS_PRESENTATION_BY_VALUE,
    value
  );
}

//===================================================================

export function getAdminAuditChangeTone(
  item: Pick<AdminAuditListItem, 'action' | 'statusAfter'>
): StatusPresentationTone {
  // A verification review-state change is still a pharmacy status event,
  // even when the main status stayed On verification. This also covers
  // historical submissions without statusBefore/statusAfter in the list DTO.
  if (
    (item.action === 'pharmacy.corrections.requested' ||
      item.action === 'pharmacy.moderation.submitted') &&
    !item.statusAfter
  ) {
    return PHARMACY_STATUS_PRESENTATION.on_verification.tone;
  }

  if (item.statusAfter && isKnownAuditStatus(item.statusAfter)) {
    return STATUS_PRESENTATION_BY_VALUE[item.statusAfter].tone;
  }

  if (item.action.startsWith('pharmacy.reactivation.')) {
    return PHARMACY_STATUS_PRESENTATION.on_reactivation.tone;
  }

  if (
    item.action === 'pharmacy.corrections.requested' &&
    item.statusAfter === 'on_reactivation'
  ) {
    return PHARMACY_STATUS_PRESENTATION.on_reactivation.tone;
  }

  if (CREATE_ACTIONS.has(item.action)) return 'success';
  if (DELETE_ACTIONS.has(item.action)) return 'danger';
  if (UPDATE_ACTIONS.has(item.action)) return 'pending';

  return 'info';
}

//===================================================================

export function getAdminAuditStatusTransitionLabel(
  item: Pick<AdminAuditListItem, 'statusBefore' | 'statusAfter'>
): string | null {
  if (!item.statusBefore || !item.statusAfter) return null;

  const before = isKnownAuditStatus(item.statusBefore)
    ? STATUS_PRESENTATION_BY_VALUE[item.statusBefore].label
    : item.statusBefore;

  const after = isKnownAuditStatus(item.statusAfter)
    ? STATUS_PRESENTATION_BY_VALUE[item.statusAfter].label
    : item.statusAfter;

  return `${before} → ${after}`;
}

//===================================================================

export function getAdminAuditStatusPresentation(status: string) {
  return isKnownAuditStatus(status)
    ? STATUS_PRESENTATION_BY_VALUE[status]
    : null;
}
