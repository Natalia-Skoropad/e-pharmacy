import { Types } from 'mongoose';

import {
  ADMIN_AUDIT_ACTOR_TYPES,
  ADMIN_AUDIT_ENTITY_TYPES,
  type AdminAuditActorType,
} from '../../../constants/admin/audit/admin-audit';

import { USER_ROLES } from '../../../constants/auth/auth';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';

import type {
  AdminAuditActorDto,
  AdminAuditActorsResponseDto,
} from '../../../types/admin/audit/admin-audit';

import { buildIdAwareSearchConditions } from '../owners/admin-pharmacy-owner-filters';

import {
  applyAuditSectionFilter,
  buildExactAuditScopeFilter,
  buildAdminAuditVisibilityFilter,
  buildAdminAuditOwnerFilter,
  type ExactAuditScope,
} from './admin-audit-filters';

//===============================================================

export async function listAdminAuditActorsService(
  exactScope?:
    | ExactAuditScope
    | Readonly<{ ownerId: string }>
    | Readonly<{ ownerUserId: string }>,

  includeOrders = true,
  includeClients = false
): Promise<AdminAuditActorsResponseDto> {
  // Derive the allowed IDs from the exact pharmacy scope first. Resolve their
  // profiles using the same global audit context as /admin/settings/activity,
  // so role, photo and status don't depend on which action was logged here.
  const scopeFilter: Record<string, unknown> = {};
  const clientScope = Boolean(exactScope && 'clientId' in exactScope);

  const visibility = {
    ...buildAdminAuditVisibilityFilter(
      exactScope ? clientScope : includeClients
    ),

    ...(!includeOrders ? { entityType: { $ne: 'order' } } : {}),
  };

  if (exactScope) {
    if ('ownerId' in exactScope) {
      scopeFilter.scopeEntityType = ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER;
      scopeFilter.scopeEntityId = exactScope.ownerId;
      applyAuditSectionFilter(scopeFilter, 'pharmacyOwners');
    } else if ('ownerUserId' in exactScope)
      Object.assign(
        scopeFilter,

        await buildAdminAuditOwnerFilter(exactScope.ownerUserId)
      );
    else Object.assign(scopeFilter, buildExactAuditScopeFilter(exactScope));
  }

  const scopedActorIds = exactScope
    ? await AdminAuditLog.distinct('actorUserId', {
        $and: [visibility, scopeFilter],
      })
    : null;

  if (scopedActorIds && scopedActorIds.length === 0) return { items: [] };

  const actors = await AdminAuditLog.aggregate<{
    _id: Types.ObjectId;
    actorType: AdminAuditActorType;

    user: {
      _id: Types.ObjectId;
      name: string;
      email: string;
      phone: string;
      pictureUrl?: string;
      role: 'admin' | 'pharmacy' | 'client';
      status: 'new' | 'active' | 'blocked';
    };
  }>([
    {
      $match: {
        ...visibility,
        ...(scopedActorIds ? { actorUserId: { $in: scopedActorIds } } : {}),
        ...(clientScope ? { $and: [scopeFilter] } : {}),
      },
    },
    {
      $group: {
        _id: '$actorUserId',
        auditedActions: { $addToSet: '$action' },
        auditedEntities: { $addToSet: '$entityType' },
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: '_id',
        foreignField: '_id',

        pipeline: [
          // Do not materialize unrelated user profile/documents for each
          // actor. The avatar is the only additional profile field needed.
          {
            $project: {
              name: 1,
              email: 1,
              phone: 1,
              pictureUrl: 1,
              role: 1,
              status: 1,
            },
          },
        ],
        as: 'users',
      },
    },
    { $unwind: '$users' },
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField: '_id',
        foreignField: 'ownerId',

        // Presence is enough to determine the owner role; never transfer
        // the entire set of owned pharmacies into the audit actor pipeline.
        pipeline: [{ $limit: 1 }, { $project: { _id: 1 } }],
        as: 'ownedPharmacies',
      },
    },

    // A pharmacy owner may have audit entries before the first pharmacy is linked
    // (registration documents, for example). Do not hide this actor from history.
    {
      $match: {
        'users.role': {
          $in: clientScope
            ? [USER_ROLES.ADMIN, USER_ROLES.CLIENT]
            : exactScope &&
                !('orderId' in exactScope) &&
                !('ownerUserId' in exactScope)
              ? [USER_ROLES.ADMIN, USER_ROLES.PHARMACY]
              : [USER_ROLES.ADMIN, USER_ROLES.PHARMACY, USER_ROLES.CLIENT],
        },
      },
    },
    {
      $project: {
        _id: 1,

        user: {
          _id: '$users._id',
          name: '$users.name',
          email: '$users.email',
          phone: '$users.phone',
          pictureUrl: '$users.pictureUrl',
          role: '$users.role',
          status: '$users.status',
        },

        actorType: {
          $cond: [
            { $eq: ['$users.role', USER_ROLES.ADMIN] },

            ADMIN_AUDIT_ACTOR_TYPES.EMPLOYEE,

            {
              $cond: [
                { $eq: ['$users.role', USER_ROLES.CLIENT] },
                ADMIN_AUDIT_ACTOR_TYPES.CLIENT,
                {
                  $cond: [
                    {
                      $or: [
                        { $gt: [{ $size: '$ownedPharmacies' }, 0] },
                        {
                          $in: [
                            ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
                            '$auditedEntities',
                          ],
                        },
                        {
                          $in: [
                            ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
                            '$auditedEntities',
                          ],
                        },
                        {
                          $in: [
                            ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_DOCUMENT,
                            '$auditedEntities',
                          ],
                        },
                        {
                          $in: [
                            'pharmacy.registrationDocuments.attached',
                            '$auditedActions',
                          ],
                        },
                        {
                          $in: [
                            'pharmacyOwner.registrationDocuments.attached',
                            '$auditedActions',
                          ],
                        },
                      ],
                    },

                    ADMIN_AUDIT_ACTOR_TYPES.PHARMACY_OWNER,
                    ADMIN_AUDIT_ACTOR_TYPES.PHARMACY_EMPLOYEE,
                  ],
                },
              ],
            },
          ],
        },
      },
    },
    { $sort: { 'user.name': 1, _id: 1 } },
  ]);

  const items: AdminAuditActorDto[] = actors.map(({ user, actorType }) => ({
    id: String(user._id),
    name: user.name,
    email: user.role === USER_ROLES.CLIENT ? '' : user.email,
    phone: user.role === USER_ROLES.CLIENT ? '' : user.phone,

    ...(user.pictureUrl ? { pictureUrl: user.pictureUrl } : {}),

    role: user.role,
    actorType,
    status: user.status,
  }));

  const resolvedIds = new Set(items.map((actor) => actor.id));

  const missingIds = (scopedActorIds ?? []).filter(
    (id) => !resolvedIds.has(String(id))
  );

  const snapshots =
    !exactScope || missingIds.length
      ? await AdminAuditLog.aggregate<{ _id: Types.ObjectId; name: string }>([
          {
            $match: {
              ...visibility,

              ...(exactScope
                ? {
                    $and: [scopeFilter, { actorUserId: { $in: missingIds } }],
                  }
                : { actorUserId: { $nin: actors.map((actor) => actor._id) } }),
            },
          },
          { $sort: { createdAt: -1, _id: -1 } },
          {
            $group: {
              _id: '$actorUserId',
              name: { $first: '$actorNameSnapshot' },
            },
          },
        ])
      : [];

  return {
    items,

    historicalActors: snapshots.map((actor) => ({
      id: String(actor._id),
      name: actor.name || 'Account',
    })),
  };
}

//===============================================================

export async function getAuditActorIdsByType(
  actorType: AdminAuditActorType,
  groupPharmacyActors = false
): Promise<Types.ObjectId[]> {
  if (actorType === ADMIN_AUDIT_ACTOR_TYPES.CLIENT) {
    return User.find({ role: USER_ROLES.CLIENT }).distinct('_id');
  }

  if (
    groupPharmacyActors &&
    actorType === ADMIN_AUDIT_ACTOR_TYPES.PHARMACY_EMPLOYEE
  ) {
    return User.find({ role: USER_ROLES.PHARMACY }).distinct('_id');
  }

  if (actorType === ADMIN_AUDIT_ACTOR_TYPES.EMPLOYEE) {
    return User.find({ role: USER_ROLES.ADMIN }).distinct('_id');
  }

  // Owners can perform audited actions before their first pharmacy is created.
  // Keep the Changed by filter consistent with the actors returned to the UI.
  const [pharmacyOwnerIds, auditedOwnerIds] = await Promise.all([
    Pharmacy.distinct('ownerId'),

    AdminAuditLog.distinct('actorUserId', {
      ...buildAdminAuditVisibilityFilter(),

      $or: [
        {
          entityType: {
            $in: [
              ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
              ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_DOCUMENT,
              ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
            ],
          },
        },
        {
          action: {
            $in: [
              'pharmacy.registrationDocuments.attached',
              'pharmacyOwner.registrationDocuments.attached',
            ],
          },
        },
      ],
    }),
  ]);

  const ownerIds = [
    ...new Map(
      [...pharmacyOwnerIds, ...auditedOwnerIds]
        .filter(Boolean)
        .map((id) => [String(id), id] as const)
    ).values(),
  ];

  if (actorType === ADMIN_AUDIT_ACTOR_TYPES.PHARMACY_EMPLOYEE) {
    const managerUserIds = await Pharmacy.distinct('managerUserIds');

    return User.find({
      role: USER_ROLES.PHARMACY,
      _id: { $in: managerUserIds, $nin: ownerIds },
    }).distinct('_id');
  }

  return User.find({
    role: USER_ROLES.PHARMACY,
    _id: { $in: ownerIds },
  }).distinct('_id');
}

//===============================================================

export async function listAdminAuditOwnerOptionsService(
  query: { actorUserId?: string; search?: string; page: number; limit: number },
  includeOrders = true
) {
  const match = {
    ...buildAdminAuditVisibilityFilter(),
    ...(!includeOrders ? { entityType: { $ne: 'order' } } : {}),

    ...(query.actorUserId
      ? { actorUserId: new Types.ObjectId(query.actorUserId) }
      : {}),
  };

  const [
    owners,
    directOwners,
    pharmacyIds,
    pharmacyEntities,
    pharmacyScopes,
    requestEntities,
    requestScopes,
  ] = await Promise.all([
    AdminAuditLog.distinct('scopeEntityId', {
      ...match,
      scopeEntityType: 'pharmacyOwner',
    }),

    AdminAuditLog.distinct('entityId', {
      $and: [match, { entityType: 'pharmacyOwner' }],
    }),

    AdminAuditLog.distinct('pharmacyId', {
      ...match,
      scopeEntityType: { $ne: 'pharmacyOwner' },
    }),

    AdminAuditLog.distinct('entityId', {
      $and: [
        match,
        { entityType: 'pharmacy', scopeEntityType: { $ne: 'pharmacyOwner' } },
      ],
    }),

    AdminAuditLog.distinct('scopeEntityId', {
      ...match,
      scopeEntityType: 'pharmacy',
    }),

    AdminAuditLog.distinct('entityId', {
      $and: [
        match,
        {
          entityType: 'productRequest',
          scopeEntityType: { $ne: 'pharmacyOwner' },
        },
      ],
    }),

    AdminAuditLog.distinct('scopeEntityId', {
      ...match,
      scopeEntityType: 'productRequest',
    }),
  ]);

  const validIds = (values: readonly unknown[]) =>
    values
      .filter(
        (id): id is string =>
          typeof id === 'string' && Types.ObjectId.isValid(id)
      )
      .map((id) => new Types.ObjectId(id));

  const requests = await ProductRequest.find({
    _id: { $in: validIds([...requestEntities, ...requestScopes]) },
  })
    .select('ownerId pharmacyId')
    .lean<Array<{ ownerId?: Types.ObjectId; pharmacyId?: Types.ObjectId }>>();

  const legacyPharmacies = requests
    .filter((request) => !request.ownerId)
    .flatMap((request) => (request.pharmacyId ? [request.pharmacyId] : []));

  const pharmacyOwners = await Pharmacy.distinct('ownerId', {
    _id: {
      $in: [
        ...validIds([...pharmacyIds, ...pharmacyEntities, ...pharmacyScopes]),
        ...legacyPharmacies,
      ],
    },
  });

  const ownerIds = [
    ...validIds([...owners, ...directOwners]),
    ...pharmacyOwners,

    ...requests.flatMap((request) =>
      request.ownerId ? [request.ownerId] : []
    ),
  ];

  const items = await User.find({
    role: USER_ROLES.PHARMACY,
    _id: { $in: ownerIds },

    ...(query.search
      ? {
          $or: buildIdAwareSearchConditions(query.search, [
            'name',
            'email',
            'phone',
          ]),
        }
      : {}),
  })
    .sort({ name: 1, _id: 1 })
    .skip((query.page - 1) * query.limit)
    .limit(query.limit)
    .select('_id name email phone pictureUrl')
    .lean<
      Array<{
        _id: Types.ObjectId;
        name: string;
        email: string;
        phone: string;
        pictureUrl?: string;
      }>
    >();

  return {
    items: items.map(({ _id, ...owner }) => ({ id: String(_id), ...owner })),
  };
}
