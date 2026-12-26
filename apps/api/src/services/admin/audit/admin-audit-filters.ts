import { Types } from 'mongoose';

import { httpError } from '../../../utils/http/httpError';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ACTION_VALUES,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
  type AdminAuditEntityType,
  type AdminAuditSection,
} from '../../../constants/admin/audit/admin-audit';

import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';

//===============================================================

// Client account and Admin comment events are allowed only in the canonical
// Clients scope. Never infer access from an untyped entity ID or actor ID.
export function buildAdminClientAuditScopeFilter(
  clientId?: string
): Record<string, unknown> {
  if (clientId !== undefined && !Types.ObjectId.isValid(clientId))
    throw new TypeError('Invalid client audit scope.');

  const id = clientId?.toLowerCase();

  return {
    section: ADMIN_AUDIT_SECTIONS.CLIENTS,
    scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
    scopeEntityId: id ?? { $regex: '^[a-f0-9]{24}$' },

    $or: [
      {
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,

        action: {
          $in: [
            ADMIN_AUDIT_ACTIONS.CLIENT_ACCOUNT_CREATED,
            ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
            ADMIN_AUDIT_ACTIONS.CLIENT_STATUS_CHANGED,
          ],
        },

        ...(id
          ? { entityId: id }
          : { $expr: { $eq: ['$entityId', '$scopeEntityId'] } }),
      },
      {
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
        action: ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,

        ...(id
          ? { 'after.clientId': id }
          : { $expr: { $eq: ['$after.clientId', '$scopeEntityId'] } }),
      },
      {
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
        action: ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_DELETED,

        ...(id
          ? { 'before.clientId': id }
          : { $expr: { $eq: ['$before.clientId', '$scopeEntityId'] } }),
      },
    ],
  };
}

//===============================================================

// Private Pharmacy comments must not enter Admin list, detail or actor queries.
export function buildAdminAuditVisibilityFilter(
  includeClients = false,
  includeOrders = true
): Record<string, unknown> {
  return {
    $nor: [
      ...(!includeOrders
        ? [
            { section: ADMIN_AUDIT_SECTIONS.ORDERS },
            { scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.ORDER },
            { entityType: ADMIN_AUDIT_ENTITY_TYPES.ORDER },
            {
              action: {
                $in: ADMIN_AUDIT_ACTION_VALUES.filter((action) =>
                  action.startsWith('order.')
                ),
              },
            },
          ]
        : []),

      { entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST_PHARMACY_COMMENT },
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_PRIVATE_COMMENT },
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT },

      // Even with Clients permission, malformed or mismatched client events
      // must not bypass the canonical scope or action/entity pairing.
      {
        $and: [
          {
            $or: [
              // Treat section and scope markers as sensitive too: an old or
              // malformed record can carry a client scope with an unrelated
              // action/entity type. Such a record must never bypass this gate.
              { section: ADMIN_AUDIT_SECTIONS.CLIENTS },
              { scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT },
              {
                entityType: {
                  $in: [
                    ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
                    ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
                  ],
                },
              },
              {
                action: {
                  $in: [
                    ADMIN_AUDIT_ACTIONS.CLIENT_ACCOUNT_CREATED,
                    ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
                    ADMIN_AUDIT_ACTIONS.CLIENT_STATUS_CHANGED,
                    ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,
                    ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_DELETED,
                  ],
                },
              },
            ],
          },

          ...(includeClients
            ? [{ $nor: [buildAdminClientAuditScopeFilter()] }]
            : []),
        ],
      },
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.OWN_PRODUCT_COMMENT },
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_EMPLOYEE },
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_EMPLOYEE_COMMENT },
      {
        action: {
          $in: [
            'productRequest.pharmacyComment.created',
            'productRequest.pharmacyComment.deleted',
            'pharmacy.pharmacyComment.created',
            'pharmacy.pharmacyComment.deleted',
            'client.comment.created',
            'client.comment.deleted',
            'ownProduct.comment.created',
            'ownProduct.comment.deleted',

            // Order comments share entityType 'order' with public lifecycle
            // events. Exclude the private actions themselves in every scope.
            ADMIN_AUDIT_ACTIONS.ORDER_COMMENT_CREATED,
            ADMIN_AUDIT_ACTIONS.ORDER_COMMENT_DELETED,
            'pharmacyEmployee.created',
            'pharmacyEmployee.updated',
            'pharmacyEmployee.deleted',
            'pharmacyEmployee.status.changed',
            'pharmacyEmployee.comment.created',
            'pharmacyEmployee.comment.deleted',
          ],
        },
      },
    ],
  };
}

//===============================================================

const LEGACY_AUDIT_SECTION_ENTITY_TYPES: Readonly<
  Record<AdminAuditSection, readonly AdminAuditEntityType[]>
> = {
  [ADMIN_AUDIT_SECTIONS.PROFILE]: [
    ADMIN_AUDIT_ENTITY_TYPES.ADMIN_EMPLOYEE,
    ADMIN_AUDIT_ENTITY_TYPES.ADMIN_EMPLOYEE_DOCUMENT,
  ],

  [ADMIN_AUDIT_SECTIONS.PHARMACY_OWNERS]: [],
  [ADMIN_AUDIT_SECTIONS.PHARMACIES]: [ADMIN_AUDIT_ENTITY_TYPES.PHARMACY],
  [ADMIN_AUDIT_SECTIONS.PRODUCTS]: [],
  [ADMIN_AUDIT_SECTIONS.OWN_PRODUCTS]: [],

  [ADMIN_AUDIT_SECTIONS.PRODUCT_REQUESTS]: [
    ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
  ],

  [ADMIN_AUDIT_SECTIONS.CLIENTS]: [],
  [ADMIN_AUDIT_SECTIONS.ORDERS]: [],
  [ADMIN_AUDIT_SECTIONS.PRODUCT_REVIEWS]: [],
  [ADMIN_AUDIT_SECTIONS.PHARMACY_REVIEWS]: [],

  [ADMIN_AUDIT_SECTIONS.EMPLOYEES]: [
    ADMIN_AUDIT_ENTITY_TYPES.ADMIN_ACCESS,
    ADMIN_AUDIT_ENTITY_TYPES.ADMIN_EMPLOYEE,
    ADMIN_AUDIT_ENTITY_TYPES.ADMIN_EMPLOYEE_DOCUMENT,
  ],

  [ADMIN_AUDIT_SECTIONS.POSITIONS]: [],
  [ADMIN_AUDIT_SECTIONS.SITE_PAGES]: [],
  [ADMIN_AUDIT_SECTIONS.CATEGORIES]: [],
};

//===============================================================

export function applyAuditSectionFilter(
  filter: Record<string, unknown>,
  section: AdminAuditSection
): void {
  filter.$or = [
    ...(section === ADMIN_AUDIT_SECTIONS.EMPLOYEES
      ? [{ section }, { section: ADMIN_AUDIT_SECTIONS.PROFILE }]
      : [{ section }]),

    {
      section: { $exists: false },
      entityType: { $in: LEGACY_AUDIT_SECTION_ENTITY_TYPES[section] },
    },
  ];
}

//===============================================================

/** Exact server-side pharmacy scoping, including legacy rows that predate
 * pharmacyId. Neither an owner's ID nor an untyped entityId can match here. */
export function buildPharmacyAuditScopeFilter(
  pharmacyId: string
): Record<string, unknown> {
  if (!Types.ObjectId.isValid(pharmacyId)) {
    throw new TypeError('Pharmacy audit scope id is invalid.');
  }

  const id = pharmacyId.toLowerCase();

  return {
    entityType: { $ne: 'order' },

    $or: [
      { pharmacyId: id },
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY, entityId: id },
      {
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY,
        scopeEntityId: id,
        section: ADMIN_AUDIT_SECTIONS.PHARMACIES,
      },
    ],
  };
}

//===============================================================

/** Exact request scope, including historical moderation events. */
export function buildProductRequestAuditScopeFilter(
  requestId: string
): Record<string, unknown> {
  if (!Types.ObjectId.isValid(requestId))
    throw new TypeError('Product request audit scope id is invalid.');

  const id = requestId.toLowerCase();

  return {
    $or: [
      { entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST, entityId: id },
      {
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
        scopeEntityId: id,
        section: ADMIN_AUDIT_SECTIONS.PRODUCT_REQUESTS,
      },
    ],
  };
}

//===============================================================

export type ExactAuditScope = Readonly<
  | { pharmacyId: string }
  | { productRequestId: string }
  | { productId: string }
  | { clientId: string }
  | { orderId: string }
  | { ownerId: string }
>;

//===============================================================

// Explicit order history requests require orders.view in addition to the
// audit.view route guard. Global Settings reads retain their redaction filter.
export function assertOrderAuditScopeAccess(
  scope: object | undefined,
  includeOrders: boolean
): void {
  if (scope && 'orderId' in scope && !includeOrders)
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin permission is required.');
}

//===============================================================

export function buildExactAuditScopeFilter(scope: ExactAuditScope) {
  if ('clientId' in scope)
    return buildAdminClientAuditScopeFilter(scope.clientId);

  if ('productId' in scope) {
    if (!Types.ObjectId.isValid(scope.productId))
      throw new TypeError('Invalid product audit scope.');

    const id = scope.productId.toLowerCase();

    return {
      section: ADMIN_AUDIT_SECTIONS.PRODUCTS,

      $or: [
        { entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT, entityId: id },
        {
          entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_COMMENT,
          scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT,
          scopeEntityId: id,
        },
      ],
    };
  }

  if ('ownerId' in scope) {
    if (!Types.ObjectId.isValid(scope.ownerId))
      throw new TypeError('Invalid owner audit scope.');

    const id = scope.ownerId.toLowerCase();

    return {
      section: ADMIN_AUDIT_SECTIONS.PHARMACY_OWNERS,
      scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
      scopeEntityId: id,

      $or: [
        {
          entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
          entityId: id,

          action: {
            $in: [
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
            ],
          },
        },
        {
          entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_DOCUMENT,

          action: {
            $in: [
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_UPLOADED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_REPLACED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_DELETED,
            ],
          },
        },
        {
          entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_COMMENT,

          action: {
            $in: [
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_CREATED,
              ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_DELETED,
            ],
          },
        },
      ],
    };
  }

  return 'pharmacyId' in scope
    ? buildPharmacyAuditScopeFilter(scope.pharmacyId)
    : 'productRequestId' in scope
      ? buildProductRequestAuditScopeFilter(scope.productRequestId)
      : {
          section: 'orders',
          entityType: 'order',
          entityId: scope.orderId.toLowerCase(),

          action: {
            $in: ADMIN_AUDIT_ACTION_VALUES.filter((action) =>
              action.startsWith('order.')
            ),
          },
        };
}

//===============================================================

/** Owner filter refers to the affected tenant, not the author of a change. */
export async function buildAdminAuditOwnerFilter(
  ownerUserId: string
): Promise<Record<string, unknown>> {
  const id = ownerUserId.toLowerCase();

  const pharmacyIds = await Pharmacy.distinct('_id', {
    ownerId: new Types.ObjectId(id),
  });

  const requestIds = await ProductRequest.distinct('_id', {
    $or: [
      { ownerId: new Types.ObjectId(id) },
      { ownerId: { $exists: false }, pharmacyId: { $in: pharmacyIds } },
    ],
  });

  const pharmacies = pharmacyIds.map(String);
  const requests = requestIds.map(String);

  return {
    $or: [
      { scopeEntityType: 'pharmacyOwner', scopeEntityId: id },
      { entityType: 'pharmacyOwner', entityId: id },
      {
        $and: [
          { scopeEntityType: { $ne: 'pharmacyOwner' } },
          {
            $or: [
              { pharmacyId: { $in: pharmacies } },
              { entityType: 'pharmacy', entityId: { $in: pharmacies } },
              {
                scopeEntityType: 'pharmacy',
                scopeEntityId: { $in: pharmacies },
              },
              { entityType: 'productRequest', entityId: { $in: requests } },
              {
                scopeEntityType: 'productRequest',
                scopeEntityId: { $in: requests },
              },
            ],
          },
        ],
      },
    ],
  };
}
