import type { AdminAuditValue } from '../../types/admin/audit/admin-audit';
import type { LeanAuditLog } from '../admin/audit/admin-audit-projection';

//===============================================================

// Explicit action/entity pairs. New Admin events are private by default.
const policies = [
  {
    entityType: 'order',
    section: 'orders',

    actions: [
      'order.created',
      'order.updated',
      'order.status.changed',
      'order.comment.created',
      'order.comment.deleted',
    ],

    fields: [
      'orderProducts',
      'deliveryMethod',
      'paymentMethod',
      'orderStatus',
      'rejectionReason',
      'rejectedByType',
      'exists',
      'commentId',
    ],
  },
  {
    entityType: 'position',
    section: 'positions',
    actions: ['position.created', 'position.updated', 'position.deleted'],
    fields: ['exists', 'name'],
  },
  {
    entityType: 'pharmacy',
    section: 'pharmacies',

    actions: [
      'pharmacy.created',
      'pharmacy.deleted',
      'pharmacy.profile.updated',
      'pharmacy.status.changed',
      'pharmacy.corrections.requested',
      'pharmacy.moderation.submitted',
      'pharmacy.verification.withdrawn',
      'pharmacy.moderation.withdrawn',
      'pharmacy.reactivation.requested',
      'pharmacy.reactivation.reviewed',
      'pharmacy.reactivation.rejected',
      'pharmacy.reactivation.withdrawn',
      'pharmacy.registrationDocuments.attached',
    ],

    fields: [
      'exists',
      'name',
      'phone',
      'email',
      'description',
      'shortDescription',
      'workingHours',
      'location.address',
      'location.settlement',
      'location.region',
      'location.countryCode',
      'status',
      'reviewState',
      'blockSource',
      'reviewFeedback',
      'statusReason',
      'event',
      'documentList',
      'registrationDocuments',
      'documentCount',
      'documentMimeTypes',
      'documentSizesBytes',
      'totalDocumentSizeBytes',
      'photoFingerprint',
    ],
  },
  {
    entityType: 'pharmacyPharmacyComment',
    section: 'pharmacies',

    actions: [
      'pharmacy.pharmacyComment.created',
      'pharmacy.pharmacyComment.deleted',
    ],

    fields: [
      'exists',
      'pharmacyId',
      'ownerUserId',
      'createdBy',
      'authorName',
      'text',
      'createdAt',
    ],
  },
  {
    entityType: 'pharmacyOwner',
    section: 'pharmacyOwners',

    actions: [
      'pharmacyOwner.account.created',
      'pharmacyOwner.registrationDocuments.attached',
      'pharmacyOwner.profile.updated',
      'pharmacyOwner.photo.updated',
      'pharmacyOwner.status.changed',
    ],

    fields: [
      'exists',
      'name',
      'email',
      'phone',
      'address',
      'status',
      'profilePhotoChanged',
      'registrationDocuments',
      'documentCount',
      'documentMimeTypes',
      'documentSizesBytes',
      'totalDocumentSizeBytes',
    ],
  },
  {
    entityType: 'pharmacyOwnerDocument',
    section: 'pharmacyOwners',

    actions: [
      'pharmacyOwner.document.uploaded',
      'pharmacyOwner.document.replaced',
      'pharmacyOwner.document.deleted',
    ],

    fields: ['exists', 'name', 'size', 'type'],
  },
  {
    entityType: 'productRequest',
    section: 'productRequests',

    actions: [
      'productRequest.created',
      'productRequest.updated',
      'productRequest.deleted',
      'productRequest.status.changed',
    ],

    fields: [
      'exists',
      'name',
      'article',
      'categoryMode',
      'categoryId',
      'categoryName',
      'categoryIcon',
      'categoryIconSource',
      'customCategory',
      'status',
      'reviewState',
      'cancelledBy',
      'productId',
      'brand',
      'series',
      'manufacturer',
      'releaseForm',
      'activeIngredients',
      'activeIngredientCount',
      'fullDescription',
      'pharmacyComment',
      'rejectionReason',
      'productImageFingerprint',
      'productImageName',
      'additionalFiles',
    ],
  },
  {
    entityType: 'productRequestPharmacyComment',
    section: 'productRequests',

    actions: [
      'productRequest.pharmacyComment.created',
      'productRequest.pharmacyComment.deleted',
    ],

    fields: [
      'exists',
      'productRequestId',
      'ownerUserId',
      'createdBy',
      'authorName',
      'text',
      'createdAt',
    ],
  },
  {
    entityType: 'ownProductComment',
    section: 'ownProducts',
    actions: ['ownProduct.comment.created', 'ownProduct.comment.deleted'],

    fields: [
      'exists',
      'productId',
      'ownerUserId',
      'authorName',
      'createdBy',
      'createdAt',
      'text',
    ],
  },
  {
    entityType: 'pharmacyEmployee',
    section: 'employees',

    actions: [
      'pharmacyEmployee.created',
      'pharmacyEmployee.updated',
      'pharmacyEmployee.deleted',
      'pharmacyEmployee.status.changed',
    ],

    fields: [
      'exists',
      'name',
      'email',
      'phone',
      'status',
      'positionId',
      'profilePhotoChanged',
    ],
  },
  {
    entityType: 'pharmacyEmployeeComment',
    section: 'employees',

    actions: [
      'pharmacyEmployee.comment.created',
      'pharmacyEmployee.comment.deleted',
    ],

    fields: [
      'exists',
      'employeeId',
      'ownerUserId',
      'authorName',
      'createdBy',
      'createdAt',
      'text',
    ],
  },
  {
    entityType: 'clientComment',
    section: 'clients',
    actions: ['client.comment.created', 'client.comment.deleted'],

    fields: [
      'exists',
      'clientId',
      'actorId',
      'ownerUserId',
      'authorName',
      'createdBy',
      'createdAt',
      'text',
    ],
  },
] as const;

//===============================================================

export function buildOwnerAuditVisibilityFilter(): Record<string, unknown> {
  return {
    $or: policies.map((policy) => ({
      entityType: policy.entityType,
      action: { $in: [...policy.actions] },

      ...([
        'order',
        'clientComment',
        'ownProductComment',
        'pharmacyEmployee',
        'pharmacyEmployeeComment',
        'position',
      ].includes(policy.entityType)
        ? { scopeEntityType: 'pharmacyOwner', scopeEntityId: { $exists: true } }
        : {}),

      ...(policy.entityType === 'pharmacyPharmacyComment'
        ? { scopeEntityType: 'pharmacy', scopeEntityId: { $exists: true } }
        : {}),

      ...(policy.entityType === 'productRequestPharmacyComment'
        ? {
            scopeEntityType: 'productRequest',
            scopeEntityId: { $exists: true },
          }
        : {}),

      $or: [{ section: policy.section }, { section: { $exists: false } }],
    })),
  };
}

//===============================================================

export function buildOwnerAuditSectionFilter(
  section: string
): Record<string, unknown> {
  return {
    $or: [
      { section },

      ...(section === 'employees'
        ? [
            {
              section: 'pharmacyOwners',
              entityType: { $in: ['pharmacyOwner', 'pharmacyOwnerDocument'] },
            },
          ]
        : []),
      {
        section: { $exists: false },

        entityType: {
          $in: policies
            .filter(
              (policy) =>
                policy.section === section ||
                (section === 'employees' && policy.section === 'pharmacyOwners')
            )
            .map((policy) => policy.entityType),
        },
      },
    ],
  };
}

//===============================================================

export function ownerAuditSectionsForActions(actions: readonly string[]) {
  return [
    ...new Set(
      policies
        .filter((policy) =>
          policy.actions.some((action) => actions.includes(action))
        )
        .map((policy) =>
          policy.section === 'pharmacyOwners' ? 'employees' : policy.section
        )
    ),
  ];
}

//===============================================================

// Only use legacy joins when there is no conflicting immutable owner scope.
// An actor ID alone is never evidence of ownership.
export function buildOwnerAuditScopeFilter(
  ownerId: string,
  pharmacyIds: readonly string[],
  requestIds: readonly string[]
): Record<string, unknown> {
  return {
    $or: [
      { scopeEntityType: 'pharmacyOwner', scopeEntityId: ownerId },
      {
        entityType: 'pharmacyPharmacyComment',
        scopeEntityType: 'pharmacy',

        $or: [
          { 'before.ownerUserId': ownerId },
          { 'after.ownerUserId': ownerId },
        ],
      },
      {
        entityType: 'productRequestPharmacyComment',
        scopeEntityType: 'productRequest',

        $or: [
          { 'before.ownerUserId': ownerId },
          { 'after.ownerUserId': ownerId },
        ],
      },
      {
        $and: [
          { scopeEntityType: { $ne: 'pharmacyOwner' } },
          {
            $or: [
              { entityType: 'pharmacy', entityId: { $in: [...pharmacyIds] } },
              { entityType: 'pharmacyOwner', entityId: ownerId },
              {
                entityType: 'productRequest',
                entityId: { $in: [...requestIds] },
              },
            ],
          },
        ],
      },
    ],
  };
}

//===============================================================

function safeValue(value: unknown): value is AdminAuditValue {
  const safeString = (text: string) =>
    text.length <= 2000 &&
    !/data:[^,]*;base64,|-----BEGIN .*PRIVATE KEY-----/i.test(text);

  return (
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && safeString(value)) ||
    (Array.isArray(value) &&
      value.length <= 100 &&
      value.every((item) => typeof item === 'string' && safeString(item)))
  );
}

//===============================================================

/** Never serialize the Admin DTO wholesale. Unknown fields and nested legacy
 * objects are omitted, including payment identifiers and comments belonging to Admin or another owner. */
export function redactOwnerAuditLog(
  log: LeanAuditLog,
  ownerId: string
): LeanAuditLog {
  const policy = policies.find(
    (entry) =>
      entry.entityType === log.entityType &&
      (entry.actions as readonly string[]).includes(log.action)
  );

  if (
    !policy ||
    ([
      'order',
      'clientComment',
      'ownProductComment',
      'pharmacyEmployee',
      'pharmacyEmployeeComment',
      'position',
    ].includes(log.entityType) &&
      (log.scopeEntityType !== 'pharmacyOwner' ||
        log.scopeEntityId !== ownerId)) ||
    (log.entityType === 'pharmacyPharmacyComment' &&
      (log.scopeEntityType !== 'pharmacy' ||
        (log.before?.ownerUserId !== ownerId &&
          log.after?.ownerUserId !== ownerId))) ||
    (log.entityType === 'productRequestPharmacyComment' &&
      (log.scopeEntityType !== 'productRequest' ||
        (log.before?.ownerUserId !== ownerId &&
          log.after?.ownerUserId !== ownerId)))
  ) {
    throw new TypeError('Audit event is not visible to the owner.');
  }

  const fields = new Set<string>(policy.fields);

  if (log.entityType === 'order' && log.action.startsWith('order.comment.')) {
    for (const field of [
      'orderId',
      'ownerUserId',
      'authorName',
      'createdBy',
      'createdAt',
      'text',
    ]) {
      fields.add(field);
    }
  }

  const allowedField = (key: string) =>
    fields.has(key) ||
    (log.entityType === 'order' && /^orderProducts\.\d+$/.test(key));

  const snapshot = (value: Record<string, AdminAuditValue> | undefined) =>
    Object.fromEntries(
      Object.entries(value ?? {}).filter(
        ([key, item]) => allowedField(key) && safeValue(item)
      )
    );

  const actorName =
    typeof log.actorNameSnapshot === 'string' && log.actorNameSnapshot.trim()
      ? log.actorNameSnapshot
      : 'Account';

  const before = snapshot(log.before);
  const after = snapshot(log.after);

  return {
    ...log,
    section: policy.section === 'pharmacyOwners' ? 'employees' : policy.section,

    actorNameSnapshot:
      String(log.actorUserId) !== ownerId && actorName.includes('@')
        ? 'Account'
        : actorName,

    before,
    after,

    changedFields: log.changedFields.filter(
      (field) =>
        allowedField(field) &&
        (Object.hasOwn(before, field) || Object.hasOwn(after, field))
    ),

    reason:
      log.entityType !== 'clientComment' && safeValue(log.reason)
        ? log.reason
        : undefined,
  };
}
