import {
  PHARMACY_STATUS_PRESENTATION,
  ORDER_STATUS_PRESENTATION,
  USER_STATUS_PRESENTATION,
  PRODUCT_REQUEST_STATUS_PRESENTATION,
  type StatusPresentationTone,
} from '@e-pharmacy/config/presentation';

import { getAdminPharmacyOwnerActivityAction } from './admin-audit';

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
  'pharmacy.profile.updated': 'Pharmacy data updated',
  'pharmacy.moderation.submitted': 'Pharmacy submitted for moderation',
  'pharmacy.comment.created': 'Pharmacy comment created',
  'pharmacy.comment.deleted': 'Pharmacy comment deleted',
  'pharmacy.pharmacyComment.created': 'Pharmacy comment created',
  'pharmacy.pharmacyComment.deleted': 'Pharmacy comment deleted',
  'ownProduct.comment.created': 'Own product comment created',
  'ownProduct.comment.deleted': 'Own product comment deleted',
  'pharmacyEmployee.created': 'Employee created',
  'pharmacyEmployee.updated': 'Employee data updated',
  'pharmacyEmployee.deleted': 'Employee deleted',
  'pharmacyEmployee.status.changed': 'Employee status changed',
  'pharmacyEmployee.comment.created': 'Employee comment created',
  'pharmacyEmployee.comment.deleted': 'Employee comment deleted',
  'client.account.created': 'Client account created',
  'client.profile.updated': 'Client data edited',
  'client.status.changed': 'Client status changed',
  'client.adminComment.created': 'Client admin comment created',
  'client.adminComment.deleted': 'Client admin comment deleted',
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
  'product.created': 'Product created',
  'product.updated': 'Product edited',
  'product.published': 'Product changes published',
  'product.status.changed': 'Product status changed',
  'product.deleted': 'Product deleted',
  'product.comment.created': 'Product comment created',
  'product.comment.deleted': 'Product comment deleted',
  'productRequest.created': 'Product request created',
  'productRequest.updated': 'Product request data updated',
  'productRequest.deleted': 'Product request draft deleted',
  'productRequest.comment.created': 'Product request comment created',
  'productRequest.comment.deleted': 'Product request comment deleted',
  'productRequest.pharmacyComment.created': 'Product request comment created',
  'productRequest.pharmacyComment.deleted': 'Product request comment deleted',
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
  'order.created': 'Order created',
  'order.updated': 'Order data updated',
  'order.comment.created': 'Order comment created',
  'order.comment.deleted': 'Order comment deleted',
  'order.status.changed': 'Order status changed',
  'order.product.added': 'Product added',
  'order.product.removed': 'Product removed',
  'order.quantity.increased': 'Quantity increased',
  'order.quantity.decreased': 'Quantity decreased',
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
  'client.account.created',
  'product.created',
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
  'pharmacy.pharmacyComment.created',
  'product.comment.created',
  'productRequest.comment.created',
  'productRequest.pharmacyComment.created',
  'client.adminComment.created',
  'client.comment.created',
  'productCategory.created',
  'position.created',
  'ownProduct.comment.created',
  'pharmacyEmployee.created',
  'pharmacyEmployee.comment.created',
  'order.created',
  'order.comment.created',
  'order.product.added',
]);

//===================================================================

const DELETE_ACTIONS: ReadonlySet<AdminAuditAction> = new Set([
  'product.deleted',
  'pharmacy.deleted',
  'productRequest.deleted',
  'admin.platformOwner.revoked',
  'adminEmployee.document.deleted',
  'pharmacyOwner.document.deleted',
  'pharmacyOwner.comment.deleted',
  'pharmacy.comment.deleted',
  'pharmacy.pharmacyComment.deleted',
  'product.comment.deleted',
  'productRequest.comment.deleted',
  'productRequest.pharmacyComment.deleted',
  'client.adminComment.deleted',
  'client.comment.deleted',
  'productCategory.deleted',
  'position.deleted',
  'ownProduct.comment.deleted',
  'pharmacyEmployee.deleted',
  'pharmacyEmployee.comment.deleted',
  'order.comment.deleted',
  'order.product.removed',
  'order.quantity.decreased',
]);

//===================================================================

const UPDATE_ACTIONS: ReadonlySet<AdminAuditAction> = new Set([
  'client.profile.updated',
  'product.updated',
  'product.published',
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
  'pharmacyEmployee.updated',
  'order.updated',
  'order.quantity.increased',
]);

//===================================================================

const ENTITY_LABELS: Record<AdminAuditEntityType, string> = {
  pharmacy: 'Pharmacy',
  pharmacyAdminComment: 'Pharmacy Admin comment',
  pharmacyPharmacyComment: 'Pharmacy Pharmacy comment',
  ownProductComment: 'Own product comment',
  pharmacyEmployee: 'Pharmacy employee',
  pharmacyEmployeeComment: 'Employee comment',
  client: 'Client',
  clientAdminComment: 'Client admin comment',
  clientComment: 'Client comment',
  pharmacyOwner: 'Pharmacy owner',
  pharmacyOwnerDocument: 'Pharmacy owner document',
  pharmacyOwnerComment: 'Pharmacy owner comment',
  product: 'Product',
  productRequest: 'Product request',
  productAdminComment: 'Product Admin comment',
  productRequestAdminComment: 'Product request Admin comment',
  productRequestPharmacyComment: 'Product request Pharmacy comment',
  adminAccess: 'Admin access',
  adminEmployee: 'Admin employee',
  adminEmployeeDocument: 'Admin document',
  productCategory: 'Product category',
  position: 'Position',
  order: 'Order',
};

//===================================================================

const SECTION_LABELS: Record<AdminAuditSection, string> = {
  profile: 'Employees',
  pharmacyOwners: 'Pharmacy owners',
  pharmacies: 'Pharmacies',
  products: 'Products',
  ownProducts: 'Own products',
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

export function getAdminAuditActionLabel(action: AdminAuditAction): string {
  return ACTION_LABELS[action];
}

//===================================================================

export function getAdminAuditDisplayType(
  action: AdminAuditAction,
  cabinet: 'Admin' | 'Pharmacy' = 'Admin'
): string {
  if (cabinet === 'Admin') {
    switch (getAdminPharmacyOwnerActivityAction(action)) {
      case 'pharmacyOwner.account.created':
        return 'Pharmacy owner account created';
      case 'pharmacyOwner.status.changed':
        return 'Status changed';
      case 'pharmacyOwner.profile.updated':
        return 'Data changed';
      case 'pharmacyOwner.comment.created':
        return 'Comment created';
      case 'pharmacyOwner.comment.deleted':
        return 'Comment deleted';
    }
  }

  return getAdminAuditActionLabel(action);
}

//===================================================================

export function getAdminAuditActorTypeLabel(
  actorType: AdminAuditActorType
): string {
  if (actorType === 'employee') return 'Admin employee';
  if (actorType === 'client') return 'Client';

  return 'Pharmacy employee';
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
  item: Pick<AdminAuditListItem, 'action' | 'statusAfter'>,
  cabinet: 'Admin' | 'Pharmacy' = 'Admin'
): StatusPresentationTone {
  const ownerGroup =
    cabinet === 'Admin' ? getAdminPharmacyOwnerActivityAction(item.action) : '';

  if (ownerGroup) item = { ...item, action: ownerGroup };

  if (item.action === 'order.status.changed' && item.statusAfter) {
    const orderStatus = getAuditOrderStatusPresentation(item.statusAfter);

    if (orderStatus) return orderStatus.tone;
  }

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

/** Order statuses overlap with other audit entities but have their own labels and tones. */
export function getAuditOrderStatusPresentation(status: string) {
  return Object.hasOwn(ORDER_STATUS_PRESENTATION, status)
    ? ORDER_STATUS_PRESENTATION[
        status as keyof typeof ORDER_STATUS_PRESENTATION
      ]
    : null;
}

//===================================================================

/** Prefer the recorded rejection source. Legacy status events may use their
 * actual actor's known role; unknown actors must not receive a guessed badge. */
export function getAuditOrderRejectionSource(
  value: AdminAuditValue | undefined,
  legacyActorType?: AdminAuditActorType
): 'manager' | 'client' | undefined {
  if (value === 'manager' || value === 'client') return value;
  if (value !== undefined && value !== null) return undefined;
  if (legacyActorType === 'client') return 'client';

  if (
    legacyActorType === 'pharmacyOwner' ||
    legacyActorType === 'pharmacyEmployee'
  ) {
    return 'manager';
  }

  return undefined;
}

//===================================================================

export function getAdminAuditStatusPresentation(status: string) {
  return isKnownAuditStatus(status)
    ? STATUS_PRESENTATION_BY_VALUE[status]
    : null;
}

//===================================================================

export function getAuditActorStatusPresentation(
  status: AdminAuditActor['status']
) {
  return USER_STATUS_PRESENTATION[status];
}
