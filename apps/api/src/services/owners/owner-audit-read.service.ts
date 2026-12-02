import { Types } from 'mongoose';

import {
  getBusinessCalendarDate,
  getEndOfBusinessDay,
  getStartOfBusinessDay,
} from '../../utils/dates/date-range';

import { httpError } from '../../utils/http/httpError';

import { USER_ROLES, USER_STATUSES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import {
  getAdminAuditFilterActionValues,
  normalizeStoredAdminAuditAction,
  type AdminAuditAction,
} from '../../constants/admin/audit/admin-audit';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { Order } from '../../models/orders/order.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';
import { ProductRequest } from '../../models/catalog/productRequest.model';

import type {
  OwnerAuditListQuery,
  OwnerAuditScopeQuery,
} from '../../schemas/owners/owner-audit.schema';

import { sharedPictureUrlSchema } from '../../schemas/shared/shared-validation.schema';
import type { OrderManagerCommentEntity } from '../../types/orders/order';

import {
  serializeAuditDetails,
  serializeAuditListItem,
  type LeanAuditLog,
} from '../admin/audit/admin-audit-projection';

import {
  getAdminAuditPhotoSides,
  getRecoverableLegacyAuditPhotoSides,
  readAuthorizedAuditPharmacyPhoto,
  type AuditPhotoSide,
} from '../admin/audit/admin-audit-photo.service';

import { resolveProductRequestAuditCategoryNames } from '../admin/audit/admin-audit-product-request-category';
import { snapshotAuditComment } from '../admin/audit/comment-audit';
import { buildPharmacyAuditScopeFilter } from '../admin/audit/admin-audit-filters';

import { resolveClientNoteScope } from '../clients/client-note.service';
import { resolveOwnerProductNoteScope } from '../products/owner-product-note.service';
import { requirePharmacyCapability } from '../pharmacies/pharmacy-membership.service';

import {
  buildOwnerAuditScopeFilter,
  buildOwnerAuditVisibilityFilter,
  buildOwnerAuditSectionFilter,
  ownerAuditSectionsForActions,
  redactOwnerAuditLog,
} from './owner-audit-policy';

//===================================================================

const statusActions = [
  'productRequest.created',
  'productRequest.status.changed',
  'pharmacy.created',
  'pharmacy.status.changed',
  'pharmacy.moderation.submitted',
  'pharmacy.corrections.requested',
  'pharmacy.reactivation.requested',
  'pharmacy.reactivation.reviewed',
  'pharmacy.reactivation.rejected',
  'pharmacy.reactivation.withdrawn',
  'pharmacy.verification.withdrawn',
  'pharmacy.moderation.withdrawn',
  'pharmacyOwner.status.changed',
];

//===================================================================

// Owner account events predate the Employees registry. Group them under the
// corresponding employee action without changing the immutable audit record.
function getOwnerAuditFilterActions(
  action: AdminAuditAction
): readonly string[] {
  switch (action) {
    case 'pharmacyEmployee.created':
      return [action, 'pharmacyOwner.account.created'];
    case 'pharmacyEmployee.updated':
      return [
        action,
        'pharmacyOwner.profile.updated',
        'pharmacyOwner.photo.updated',
        'pharmacyOwner.registrationDocuments.attached',
        'pharmacyOwner.document.uploaded',
        'pharmacyOwner.document.replaced',
        'pharmacyOwner.document.deleted',
      ];
    case 'pharmacyEmployee.status.changed':
      return [action, 'pharmacyOwner.status.changed'];
    default:
      return getAdminAuditFilterActionValues(action);
  }
}

//===================================================================

async function authorizedScope(userId: string, query: OwnerAuditScopeQuery) {
  if (!Types.ObjectId.isValid(userId))
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Owner activity access is forbidden.'
    );

  const ownerId = new Types.ObjectId(userId);

  if (query.clientId || query.productId) {
    const account = await User.findOne({
      _id: ownerId,
      role: USER_ROLES.PHARMACY,
      status: { $in: [USER_STATUSES.NEW, USER_STATUSES.ACTIVE] },
    })
      .select('_id')
      .lean();

    if (!account)
      throw httpError(
        HTTP_STATUS.FORBIDDEN,
        'Owner activity access is forbidden.'
      );

    const actor = { id: userId, role: USER_ROLES.PHARMACY };

    const resolved = query.clientId
      ? await resolveClientNoteScope(actor, query.clientId)
      : await resolveOwnerProductNoteScope(actor, query.productId!, false);

    const scopedOwnerId = String(resolved.ownerObjectId);
    const target = query.clientId ? 'clientId' : 'productId';
    const id = (query.clientId ?? query.productId!).toLowerCase();

    return {
      ownerId: scopedOwnerId,

      filter: {
        $and: [
          buildOwnerAuditVisibilityFilter(),
          {
            entityType: query.clientId ? 'clientComment' : 'ownProductComment',
            scopeEntityType: 'pharmacyOwner',
            scopeEntityId: scopedOwnerId,
            $or: [{ [`before.${target}`]: id }, { [`after.${target}`]: id }],
          },
        ],
      },
    };
  }

  if (query.orderId) {
    const order = await Order.findById(query.orderId)
      .select('pharmacyId')
      .lean<{ pharmacyId: Types.ObjectId } | null>();

    if (!order) throw httpError(HTTP_STATUS.NOT_FOUND, 'Order was not found.');

    const { pharmacy } = await requirePharmacyCapability(
      userId,
      'read_orders',
      { pharmacyId: String(order.pharmacyId) }
    );

    return {
      ownerId: String(pharmacy.ownerId),

      filter: {
        $and: [
          buildOwnerAuditVisibilityFilter(),
          {
            section: 'orders',
            entityType: 'order',
            entityId: query.orderId.toLowerCase(),
            scopeEntityType: 'pharmacyOwner',
            scopeEntityId: String(pharmacy.ownerId),
            pharmacyId: String(order.pharmacyId),
          },
        ],
      },
    };
  }

  const user = await User.findOne({
    _id: ownerId,
    role: USER_ROLES.PHARMACY,
    status: { $in: [USER_STATUSES.NEW, USER_STATUSES.ACTIVE] },
  })
    .select('_id')
    .lean();

  if (!user)
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Owner activity access is forbidden.'
    );

  // Never expand manager memberships into the owner scope.
  const pharmacies = await Pharmacy.distinct('_id', {
    ownerId,
    ...(query.pharmacyId ? { _id: new Types.ObjectId(query.pharmacyId) } : {}),
  });

  const pharmacyIds = pharmacies.map(String);

  if (
    query.pharmacyId &&
    !pharmacyIds.includes(query.pharmacyId.toLowerCase())
  ) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Pharmacy was not found.');
  }

  const requests = query.pharmacyId
    ? []
    : await ProductRequest.distinct('_id', {
        ...(query.productRequestId
          ? { _id: new Types.ObjectId(query.productRequestId) }
          : {}),

        $or: [
          { ownerId },
          {
            ownerId: { $exists: false },
            pharmacyId: { $in: pharmacies },
          },
        ],
      });

  const filters: Record<string, unknown>[] = [
    buildOwnerAuditVisibilityFilter(),

    buildOwnerAuditScopeFilter(
      String(ownerId),
      pharmacyIds,
      requests.map(String)
    ),
  ];

  if (query.pharmacyId)
    filters.push(
      { entityType: { $in: ['pharmacy', 'pharmacyPharmacyComment'] } },
      buildPharmacyAuditScopeFilter(query.pharmacyId)
    );

  if (query.productRequestId) {
    const id = query.productRequestId.toLowerCase();

    filters.push({
      $or: [
        { entityType: 'productRequest', entityId: id },
        {
          entityType: 'productRequestPharmacyComment',
          scopeEntityType: 'productRequest',
          scopeEntityId: id,
        },
      ],
    });
  }

  return { ownerId: String(ownerId), filter: { $and: filters } };
}

//===================================================================

async function scopedActors(scope: Record<string, unknown>, ownerId: string) {
  const actors = await AdminAuditLog.aggregate<{
    _id: Types.ObjectId;
    name: string;
  }>([
    { $match: scope },
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: { _id: '$actorUserId', name: { $first: '$actorNameSnapshot' } } },
  ]);

  const users = await User.find({
    _id: { $in: actors.map((actor) => actor._id) },
  })
    .select('_id role status pictureUrl')
    .lean<
      Array<{
        _id: Types.ObjectId;
        role: string;
        status: string;
        pictureUrl?: string;
      }>
    >();

  const userMap = new Map(users.map((user) => [String(user._id), user]));

  const items = actors
    .flatMap((actor) => {
      const id = String(actor._id);
      const user = userMap.get(id);

      // Deleted/unknown users remain visible through the immutable list snapshot.
      // Never invent a role or status to satisfy the actor DTO.
      if (
        !user ||
        (user.role !== USER_ROLES.ADMIN &&
          user.role !== USER_ROLES.PHARMACY &&
          user.role !== USER_ROLES.CLIENT) ||
        ![USER_STATUSES.NEW, USER_STATUSES.ACTIVE, USER_STATUSES.BLOCKED].some(
          (status) => status === user.status
        )
      )
        return [];

      const actorType =
        user.role === USER_ROLES.ADMIN
          ? 'employee'
          : user.role === USER_ROLES.CLIENT
            ? 'client'
            : id === ownerId
              ? 'pharmacyOwner'
              : 'pharmacyEmployee';

      const name =
        typeof actor.name === 'string' && actor.name.trim()
          ? actor.name
          : 'Account';

      return [
        {
          id,
          name: id !== ownerId && name.includes('@') ? 'Account' : name,
          role: user.role,
          actorType,
          status: user.status,

          ...(user.pictureUrl &&
          sharedPictureUrlSchema.safeParse(user.pictureUrl).success
            ? { pictureUrl: user.pictureUrl }
            : {}),
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const resolvedIds = new Set(items.map((actor) => actor.id));

  const historicalActors = actors
    .filter((actor) => !resolvedIds.has(String(actor._id)))
    .map((actor) => ({
      id: String(actor._id),

      name:
        typeof actor.name === 'string' &&
        actor.name.trim() &&
        !actor.name.includes('@')
          ? actor.name
          : 'Account',
    }));

  return { items, historicalActors };
}

//===================================================================

export async function listOwnerAuditActorsService(
  userId: string,
  query: OwnerAuditScopeQuery
) {
  const { filter: scope, ownerId } = await authorizedScope(userId, query);

  return scopedActors(scope, ownerId);
}

//===================================================================

export async function listOwnerAuditLogsService(
  userId: string,
  query: OwnerAuditListQuery
) {
  const { filter: scope, ownerId } = await authorizedScope(userId, query);
  const filters: Record<string, unknown>[] = [scope];

  if (query.action)
    filters.push({
      action: { $in: getOwnerAuditFilterActions(query.action) },
    });

  if (query.changeType)
    filters.push({
      action:
        query.changeType === 'status'
          ? { $in: statusActions }
          : { $nin: statusActions },
    });

  if (query.section) filters.push(buildOwnerAuditSectionFilter(query.section));

  if (query.actorUserId)
    filters.push({ actorUserId: new Types.ObjectId(query.actorUserId) });

  if (query.actorType) {
    // Only IDs are needed for filtering. Do not load actor photos or sort
    // every audit event by timestamp when the UI selects an actor type.
    const actorIds = await AdminAuditLog.distinct('actorUserId', scope);

    const role =
      query.actorType === 'employee'
        ? USER_ROLES.ADMIN
        : query.actorType === 'client'
          ? USER_ROLES.CLIENT
          : USER_ROLES.PHARMACY;

    const matchingIds = await User.distinct('_id', {
      _id: {
        $in: actorIds,

        ...(query.actorType === 'pharmacyOwner'
          ? { $eq: new Types.ObjectId(ownerId) }
          : {}),
      },

      role,

      status: {
        $in: [USER_STATUSES.NEW, USER_STATUSES.ACTIVE, USER_STATUSES.BLOCKED],
      },
    });

    filters.push({ actorUserId: { $in: matchingIds } });
  }

  if (query.requestId) filters.push({ requestId: query.requestId });

  if (query.dateFrom || query.dateTo)
    filters.push({
      createdAt: {
        ...(query.dateFrom
          ? { $gte: getStartOfBusinessDay(query.dateFrom) }
          : {}),

        ...(query.dateTo ? { $lte: getEndOfBusinessDay(query.dateTo) } : {}),
      },
    });

  const filter = { $and: filters };

  const [total, logs, earliest, actions] = await Promise.all([
    AdminAuditLog.countDocuments(filter),

    AdminAuditLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.perPage)
      .limit(query.perPage)
      .lean<LeanAuditLog[]>(),

    AdminAuditLog.findOne(scope)
      .sort({ createdAt: 1, _id: 1 })
      .select('createdAt')
      .lean<{ createdAt: Date } | null>(),

    AdminAuditLog.distinct('action', scope),
  ]);

  return {
    items: logs.map((log) =>
      serializeAuditListItem(redactOwnerAuditLog(log, ownerId), 'owner')
    ),

    total,
    page: query.page,
    perPage: query.perPage,
    totalPages: Math.ceil(total / query.perPage),

    earliestCreatedAt: earliest
      ? getBusinessCalendarDate(earliest.createdAt)
      : null,

    availableActions: actions
      .map(normalizeStoredAdminAuditAction)
      .filter(
        (action: AdminAuditAction | null): action is AdminAuditAction =>
          action !== null
      ),

    availableSections: query.orderId
      ? ['orders']
      : query.clientId
        ? ['clients']
        : query.productId
          ? ['ownProducts']
          : query.pharmacyId
            ? ['pharmacies']
            : query.productRequestId
              ? ['productRequests']
              : [
                  ...new Set([
                    ...ownerAuditSectionsForActions(actions),
                    'orders',
                    'clients',
                    'ownProducts',
                    'employees',
                    'positions',
                    'pharmacies',
                    'productRequests',
                  ]),
                ],
  };
}

//===================================================================

async function findAuthorizedOwnerAuditLog(
  userId: string,
  auditLogId: string,
  query: OwnerAuditScopeQuery
) {
  if (!Types.ObjectId.isValid(auditLogId))
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Audit record was not found.');

  const { filter: scope, ownerId } = await authorizedScope(userId, query);

  const log = await AdminAuditLog.findOne({
    $and: [scope, { _id: new Types.ObjectId(auditLogId) }],
  }).lean<LeanAuditLog | null>();

  if (!log)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Audit record was not found.');

  return { log, ownerId };
}

//===================================================================

// Re-authorize each binary request, including direct URLs and stale sessions.
export async function getOwnerAuditPhotoService(
  userId: string,
  auditLogId: string,
  side: AuditPhotoSide,
  query: OwnerAuditScopeQuery
) {
  const { log, ownerId } = await findAuthorizedOwnerAuditLog(
    userId,
    auditLogId,
    query
  );

  if (
    log.entityType !== 'pharmacy' ||
    !log.changedFields.includes('photoFingerprint')
  )
    throw httpError(
      HTTP_STATUS.NOT_FOUND,
      'Historical pharmacy photo was not found.'
    );

  return readAuthorizedAuditPharmacyPhoto(auditLogId, side, log, ownerId);
}

//===================================================================

export async function getOwnerAuditLogService(
  userId: string,
  auditLogId: string,
  query: OwnerAuditScopeQuery
) {
  const { log, ownerId } = await findAuthorizedOwnerAuditLog(
    userId,
    auditLogId,
    query
  );

  let safeLog = redactOwnerAuditLog(log, ownerId);
  // Earlier order/client audit entries stored only IDs. Recover an existing
  // immutable comment on demand, only after owner authorization. Deleted
  // historical notes without a snapshot remain unknown.
  if (
    typeof safeLog.after.text !== 'string' &&
    safeLog.scopeEntityId === ownerId
  ) {
    if (
      safeLog.action === 'order.comment.created' &&
      typeof safeLog.after.commentId === 'string' &&
      Types.ObjectId.isValid(safeLog.after.commentId) &&
      Types.ObjectId.isValid(safeLog.entityId) &&
      safeLog.pharmacyId &&
      Types.ObjectId.isValid(safeLog.pharmacyId)
    ) {
      const order = await Order.findOne({
        _id: safeLog.entityId,
        pharmacyId: safeLog.pharmacyId,
      })
        .select('managerComments')
        .lean<{ managerComments?: OrderManagerCommentEntity[] } | null>();

      const comment = order?.managerComments?.find(
        (item) =>
          String(item._id) === safeLog.after.commentId &&
          String(item.createdBy) === String(safeLog.actorUserId)
      );

      if (comment)
        safeLog = redactOwnerAuditLog(
          {
            ...safeLog,
            after: {
              ...safeLog.after,

              ...snapshotAuditComment({
                authorName: comment.authorDisplayName,
                createdAt: comment.createdAt,
                createdBy: String(comment.createdBy),
                text: comment.text,
              }),
            },
          },
          ownerId
        );
    } else if (
      safeLog.action === 'client.comment.created' &&
      Types.ObjectId.isValid(safeLog.entityId) &&
      typeof safeLog.after.clientId === 'string' &&
      Types.ObjectId.isValid(safeLog.after.clientId)
    ) {
      const note = await PharmacyNote.findOne({
        _id: safeLog.entityId,
        ownerId,
        entityType: 'client',
        entityId: safeLog.after.clientId,
        createdBy: safeLog.actorUserId,
      })
        .select('authorDisplayName createdAt createdBy text')
        .lean<{
          authorDisplayName?: string;
          createdAt: Date;
          createdBy: Types.ObjectId;
          text: string;
        } | null>();

      if (note)
        safeLog = redactOwnerAuditLog(
          {
            ...safeLog,
            after: {
              ...safeLog.after,

              ...snapshotAuditComment({
                authorName: note.authorDisplayName,
                createdAt: note.createdAt,
                createdBy: String(note.createdBy),
                text: note.text,
              }),
            },
          },
          ownerId
        );
    }
  }

  const details = serializeAuditDetails(safeLog, 'owner');

  if (
    details.entityType === 'productRequest' &&
    details.changedFields.some(
      (field) => field === 'categoryId' || field === 'categoryMode'
    )
  ) {
    await resolveProductRequestAuditCategoryNames(
      details.before,
      details.after,
      { legacyRead: true }
    );
  }

  if (
    safeLog.entityType === 'pharmacy' &&
    safeLog.changedFields.includes('photoFingerprint')
  ) {
    const archivedSides = await getAdminAuditPhotoSides(log._id);

    const legacySides = await getRecoverableLegacyAuditPhotoSides(
      log.entityId,

      {
        before: safeLog.before.photoFingerprint,
        after: safeLog.after.photoFingerprint,
      },

      archivedSides,
      ownerId
    );

    const querySuffix = query.pharmacyId
      ? `?pharmacyId=${encodeURIComponent(query.pharmacyId)}`
      : '';

    const photoBase = `/api/pharmacy-owners/me/activity/${auditLogId}/photos`;

    for (const side of [...new Set([...archivedSides, ...legacySides])]) {
      details[side].photoPreviewUrl = `${photoBase}/${side}${querySuffix}`;
    }
  }

  return details;
}
