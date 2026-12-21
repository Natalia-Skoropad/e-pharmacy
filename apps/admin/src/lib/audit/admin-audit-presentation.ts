import {
  getAdminAuditSectionLabel,
  type AdminAuditActor,
  type AdminAuditListItem,
  type AdminAuditSection,
} from '@e-pharmacy/validation/audit';

export {
  getAdminAuditActionLabel,
  getAdminAuditDisplayType,
  getAdminAuditActorTypeLabel,
  getAdminAuditEntityLabel,
  getAdminAuditSectionLabel,
  formatAdminAuditValue,
  getAdminAuditChangeTone,
  getAdminAuditStatusTransitionLabel,
  getAdminAuditStatusPresentation,
} from '@e-pharmacy/validation/audit';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import { buildAdminOrderHistoryPath } from '@/lib/orders/admin-orders-paths';
import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';

import { ADMIN_ROUTES } from '@/lib/routes';

//===================================================================

const SECTION_ROUTES: Record<AdminAuditSection, string> = {
  profile: ADMIN_ROUTES.PROFILE,
  pharmacyOwners: ADMIN_ROUTES.PHARMACY_OWNERS,
  pharmacies: ADMIN_ROUTES.PHARMACIES,
  products: ADMIN_ROUTES.PRODUCTS,
  ownProducts: ADMIN_ROUTES.PRODUCTS,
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
    label: getAdminAuditSectionLabel(section),

    href:
      section === 'orders'
        ? `${ADMIN_ROUTES.SETTINGS_ACTIVITY}/section-orders`
        : SECTION_ROUTES[section],
  };
}

//===================================================================

export type AdminAuditPageLocation = Readonly<{
  href?: string;
  label: string;
  section: AdminAuditSection;
  entityId: string;
}>;

//===================================================================

export function getAdminAuditPageLocation(
  item: Pick<
    AdminAuditListItem,
    | 'action'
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

  if (item.entityType === 'order')
    return {
      section,
      entityId: id,
      label: item.entityLabelSnapshot,

      ...(isValidObjectId(id) ? { href: buildAdminOrderHistoryPath(id) } : {}),
    };

  // A deleted entity retains its historical name, not a dead detail link.
  // Deleting a comment or document does not delete its parent page.
  if (
    (item.entityType === 'product' && item.action === 'product.deleted') ||
    (item.entityType === 'productRequest' &&
      item.action === 'productRequest.deleted') ||
    (item.entityType === 'pharmacy' && item.action === 'pharmacy.deleted')
  ) {
    return { section, entityId: id, label: item.entityLabelSnapshot };
  }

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

  if (section === 'clients') {
    // Never interpret a subordinate comment ID or an unrelated scope as a
    // client page. Legacy account events without scope may use their own ID.
    const isAccountEvent =
      item.entityType === 'client' &&
      (item.action === 'client.account.created' ||
        item.action === 'client.profile.updated' ||
        item.action === 'client.status.changed');

    const isAdminCommentEvent =
      item.entityType === 'clientAdminComment' &&
      (item.action === 'client.adminComment.created' ||
        item.action === 'client.adminComment.deleted');

    let clientId: string | undefined;

    if (isAccountEvent && isValidObjectId(id)) {
      const hasNoScope =
        item.scopeEntityType === undefined && item.scopeEntityId === undefined;

      const hasMatchingScope =
        item.scopeEntityType === 'client' &&
        isValidObjectId(item.scopeEntityId) &&
        item.scopeEntityId.toLowerCase() === id.toLowerCase();

      if (hasNoScope || hasMatchingScope) clientId = id.toLowerCase();
    } else if (
      isAdminCommentEvent &&
      item.scopeEntityType === 'client' &&
      isValidObjectId(item.scopeEntityId)
    ) {
      clientId = item.scopeEntityId.toLowerCase();
    }

    if (clientId)
      return {
        section,
        entityId: clientId,

        label:
          item.entityType === 'client' ? item.entityLabelSnapshot : 'Client',

        href: buildAdminClientDetailPath(clientId),
      };
  }

  if (section === 'products') {
    const productId =
      item.entityType === 'product'
        ? id
        : item.scopeEntityType === 'product'
          ? item.scopeEntityId
          : null;

    if (productId)
      return {
        section,
        entityId: productId,

        label:
          item.entityType === 'product' ? item.entityLabelSnapshot : 'Product',

        href: `${ADMIN_ROUTES.PRODUCTS}/${encodeURIComponent(productId)}`,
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
