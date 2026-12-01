import {
  getAdminAuditSectionLabel,
  type AdminAuditSection,
  type AuditNavigation,
} from '@e-pharmacy/validation/audit';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import {
  PHARMACY_ROUTES,
  getOwnedPharmacyPath,
  getPharmacyOrderPath,
  getPharmacyProductPath,
  getPharmacyClientPath,
  getPharmacyRequestPath,
} from '@/lib/routes';

//===================================================================

export function ownerActivitySectionLabel(section: AdminAuditSection): string {
  return section === 'pharmacyOwners' || section === 'profile'
    ? 'Profile'
    : getAdminAuditSectionLabel(section);
}

//===================================================================

const routes: Partial<Record<AdminAuditSection, string>> = {
  profile: PHARMACY_ROUTES.PROFILE,
  pharmacyOwners: PHARMACY_ROUTES.PROFILE,
  pharmacies: PHARMACY_ROUTES.PHARMACIES,
  productRequests: PHARMACY_ROUTES.PRODUCT_REQUESTS,
  positions: PHARMACY_ROUTES.SETTINGS_POSITIONS,
  clients: PHARMACY_ROUTES.CLIENTS,
  orders: PHARMACY_ROUTES.ORDERS,
};

//===================================================================

export const ownerActivityNavigation: AuditNavigation = {
  orderProductHref: (id) =>
    isValidObjectId(id) ? getPharmacyProductPath(id) : null,

  actorHref: (actor) =>
    actor.actorType === 'pharmacyOwner'
      ? PHARMACY_ROUTES.PROFILE
      : actor.actorType === 'client' && isValidObjectId(actor.id)
        ? getPharmacyClientPath(actor.id)
        : null,

  sectionLocation: (item) => ({
    section: item.section,
    label: ownerActivitySectionLabel(item.section),
    href: routes[item.section],
  }),

  pageLocation: (item) => {
    const { entityType, entityId, entityLabelSnapshot: label, section } = item;
    const location = { section, entityId, label };

    if (entityType === 'pharmacyOwner')
      return { ...location, href: PHARMACY_ROUTES.PROFILE };

    if (entityType === 'pharmacyOwnerDocument')
      return { ...location, href: `${PHARMACY_ROUTES.PROFILE}/documents` };

    if (entityType === 'position')
      return { ...location, href: PHARMACY_ROUTES.SETTINGS_POSITIONS };

    if (
      entityType === 'productRequestPharmacyComment' &&
      item.scopeEntityType === 'productRequest' &&
      item.scopeEntityId &&
      isValidObjectId(item.scopeEntityId)
    )
      return {
        section,
        entityId: item.scopeEntityId,
        label: 'Product request',
        href: getPharmacyRequestPath(item.scopeEntityId),
      };

    if (
      entityType === 'pharmacyPharmacyComment' &&
      item.scopeEntityType === 'pharmacy' &&
      item.scopeEntityId &&
      isValidObjectId(item.scopeEntityId)
    )
      return {
        section,
        entityId: item.scopeEntityId,
        label: 'Pharmacy',
        href: getOwnedPharmacyPath(item.scopeEntityId),
      };

    if (entityType === 'order' && isValidObjectId(entityId))
      return { ...location, href: getPharmacyOrderPath(entityId) };

    if (!isValidObjectId(entityId) || item.action.endsWith('.deleted'))
      return location;

    if (entityType === 'pharmacy')
      return { ...location, href: getOwnedPharmacyPath(entityId) };

    if (entityType === 'productRequest')
      return { ...location, href: getPharmacyRequestPath(entityId) };

    // A client-comment entity ID is not a client ID; do not invent a detail route.
    return null;
  },
};
