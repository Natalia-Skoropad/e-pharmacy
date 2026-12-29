import { Types } from 'mongoose';

import {
  getAdminAuditFilterActionValues,
  getAdminPharmacyOwnerActionGroup,
  getAdminPharmacyOwnerFilterActions,
  ADMIN_AUDIT_ACTION_VALUES,
  isAdminAuditSection,
  normalizeStoredAdminAuditAction,
  type AdminAuditAction,
  type AdminAuditSection,
} from '../../../constants/admin/audit/admin-audit';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import {
  recoverBlockSourceFromStatusChange,
  resolvePreviousPharmacyBlockSources,
} from '../../pharmacies/pharmacy-block-source-read.service';

import type { AdminAuditListQuery } from '../../../schemas/admin/audit/admin-audit.schema';

import type {
  AdminAuditDetailsDto,
  AdminAuditListResponseDto,
} from '../../../types/admin/audit/admin-audit';

import { httpError } from '../../../utils/http/httpError';

import {
  getBusinessCalendarDate,
  getEndOfBusinessDay,
  getStartOfBusinessDay,
} from '../../../utils/dates/date-range';

import { resolveProductRequestAuditCategoryNames } from './admin-audit-product-request-category';
import { getAuditActorIdsByType } from './admin-audit-actors.service';

import {
  getAdminAuditPhotoSides,
  getRecoverableLegacyAuditPhotoSides,
} from './admin-audit-photo.service';

import {
  applyAuditSectionFilter,
  buildAdminAuditVisibilityFilter,
  buildExactAuditScopeFilter,
  assertOrderAuditScopeAccess,
  buildAdminAuditOwnerFilter,
  type ExactAuditScope,
} from './admin-audit-filters';

import {
  serializeAuditDetails,
  serializeAuditListItem,
  type LeanAuditLog,
} from './admin-audit-projection';

import {
  canIncludeOwnerAuditPairs,
  listAdminAuditWithOwnerPairs,
  resolveAdminOwnerAuditDetails,
} from './admin-owner-audit-read-model';

//===============================================================

type AuditListScope = ExactAuditScope;

//===============================================================

export async function listAdminAuditLogsService(
  query: AdminAuditListQuery,
  exactScope?: AuditListScope,
  includeOrders = true,
  includeClients = false
): Promise<AdminAuditListResponseDto> {
  if (!exactScope && query.orderId) exactScope = { orderId: query.orderId };

  assertOrderAuditScopeAccess(exactScope, includeOrders);

  const clientVisibility = exactScope
    ? 'clientId' in exactScope
    : includeClients;

  const filter: Record<string, unknown> = buildAdminAuditVisibilityFilter(
    clientVisibility,
    includeOrders
  );

  const ownerFilter = query.ownerUserId
    ? await buildAdminAuditOwnerFilter(query.ownerUserId)
    : null;

  const filterActions = query.action
    ? (getAdminPharmacyOwnerFilterActions(query.action) ??
      getAdminAuditFilterActionValues(query.action))
    : undefined;

  if (filterActions) filter.action = { $in: filterActions };

  // One user-facing status category encompasses all lifecycle audit actions.
  // Keep the filtering on MongoDB to preserve accurate pagination and totals.
  const ownerChangeType =
    query.changeType &&
    (query.section === 'pharmacyOwners' ||
      (exactScope && 'ownerId' in exactScope));

  const ownerChangeActions = ownerChangeType
    ? getAdminPharmacyOwnerFilterActions(
        query.changeType === 'status'
          ? 'pharmacyOwner.status.changed'
          : 'pharmacyOwner.profile.updated'
      )
    : undefined;

  if (ownerChangeActions) {
    filter.action = { $in: ownerChangeActions };
  } else if (query.changeType) {
    const statusActions = ADMIN_AUDIT_ACTION_VALUES.filter(
      (action) =>
        action === 'client.account.created' ||
        action === 'client.status.changed' ||
        action === 'productRequest.created' ||
        action === 'productRequest.status.changed' ||
        action === 'pharmacy.created' ||
        action === 'pharmacy.status.changed' ||
        action === 'pharmacy.moderation.submitted' ||
        action === 'pharmacy.corrections.requested' ||
        action.startsWith('pharmacy.reactivation.') ||
        action === 'pharmacy.verification.withdrawn' ||
        action === 'pharmacy.moderation.withdrawn'
    );

    filter.action =
      query.changeType === 'status'
        ? { $in: statusActions }
        : { $nin: statusActions };
  }

  if (query.section) applyAuditSectionFilter(filter, query.section);
  else if (query.changeType && !exactScope && !ownerChangeType) {
    applyAuditSectionFilter(filter, 'pharmacies');
  }

  if (query.entityType) filter.entityType = query.entityType;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.scopeEntityType) filter.scopeEntityType = query.scopeEntityType;
  if (query.scopeEntityId) filter.scopeEntityId = query.scopeEntityId;

  if (query.actorType) {
    const actorIds = await getAuditActorIdsByType(query.actorType, true);

    if (query.actorUserId) {
      const actorUserId = new Types.ObjectId(query.actorUserId);
      const matchesActorType = actorIds.some((id) => id.equals(actorUserId));

      filter.actorUserId = matchesActorType ? actorUserId : { $in: [] };
    } else {
      filter.actorUserId = { $in: actorIds };
    }
  } else if (query.actorUserId) {
    filter.actorUserId = new Types.ObjectId(query.actorUserId);
  }

  if (query.requestId) filter.requestId = query.requestId;

  if (query.dateFrom || query.dateTo) {
    filter.createdAt = {
      ...(query.dateFrom
        ? { $gte: getStartOfBusinessDay(query.dateFrom) }
        : {}),

      ...(query.dateTo ? { $lte: getEndOfBusinessDay(query.dateTo) } : {}),
    };
  }

  const exactPharmacyFilter = exactScope
    ? buildExactAuditScopeFilter(exactScope)
    : null;

  const constraints = [exactPharmacyFilter, ownerFilter].filter(Boolean);

  if (constraints.length) filter.$and = constraints;

  const skip = (query.page - 1) * query.perPage;

  // Keep the calendar bounds and action facets scoped to the selected owner,
  // but independent of pagination and the currently selected filters.
  const scopeFilter: Record<string, unknown> = {
    ...buildAdminAuditVisibilityFilter(clientVisibility, includeOrders),
    ...(constraints.length ? { $and: constraints } : {}),
  };

  if (query.scopeEntityType)
    scopeFilter.scopeEntityType = query.scopeEntityType;

  if (query.scopeEntityId) scopeFilter.scopeEntityId = query.scopeEntityId;

  if (
    query.scopeEntityType === 'pharmacyOwner' &&
    query.section === 'pharmacyOwners'
  ) {
    applyAuditSectionFilter(scopeFilter, 'pharmacyOwners');
  }

  const useOwnerReadModel =
    canIncludeOwnerAuditPairs(
      query.section,
      exactScope ? 'ownerId' in exactScope : undefined,
      ownerChangeActions ?? filterActions,
      query.entityType,
      query.scopeEntityType
    ) &&
    (!query.changeType || Boolean(ownerChangeType));

  // Keep the established indexed query for unrelated audit scopes.
  const resultPromise = useOwnerReadModel
    ? listAdminAuditWithOwnerPairs(filter, skip, query.perPage)
    : Promise.all([
        AdminAuditLog.countDocuments(filter),
        AdminAuditLog.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip(skip)
          .limit(query.perPage)
          .lean<LeanAuditLog[]>(),
      ]).then(([total, items]) => ({ total, items }));

  const [{ total, items }, earliestLog, storedActions, storedSections] =
    await Promise.all([
      resultPromise,

      AdminAuditLog.findOne(scopeFilter)
        .sort({ createdAt: 1, _id: 1 })
        .select('createdAt')
        .lean<{ createdAt: Date } | null>(),

      AdminAuditLog.distinct('action', scopeFilter),
      AdminAuditLog.distinct('section', scopeFilter),
    ]);

  return {
    items: items.map((item) => serializeAuditListItem(item)),
    page: query.page,
    perPage: query.perPage,
    total,
    totalPages: Math.ceil(total / query.perPage),

    earliestCreatedAt: earliestLog
      ? getBusinessCalendarDate(earliestLog.createdAt)
      : null,

    availableSections: storedSections.filter(
      (section): section is AdminAuditSection => isAdminAuditSection(section)
    ),

    availableActions: storedActions
      .map((action) => normalizeStoredAdminAuditAction(String(action)))
      .filter((action): action is AdminAuditAction => action !== null)
      .map((action) => getAdminPharmacyOwnerActionGroup(action) ?? action)
      .filter((action, index, actions) => actions.indexOf(action) === index),
  };
}

//===============================================================

export async function getAdminAuditLogService(
  auditLogId: string,
  exactScope?: AuditListScope,
  includeOrders = true,
  includeClients = false
): Promise<AdminAuditDetailsDto> {
  assertOrderAuditScopeAccess(exactScope, includeOrders);

  if (!Types.ObjectId.isValid(auditLogId)) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Audit record was not found.');
  }

  const authorizationFilter = {
    ...buildAdminAuditVisibilityFilter(
      exactScope ? 'clientId' in exactScope : includeClients,
      includeOrders
    ),

    ...(exactScope ? { $and: [buildExactAuditScopeFilter(exactScope)] } : {}),
  };

  let auditLog = await AdminAuditLog.findOne({
    _id: new Types.ObjectId(auditLogId),
    ...authorizationFilter,
  }).lean<LeanAuditLog | null>();

  if (!auditLog) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Audit record was not found.');
  }

  auditLog = await resolveAdminOwnerAuditDetails(auditLog, authorizationFilter);

  let details = serializeAuditDetails(auditLog);

  if (
    (details.entityType === 'productRequest' ||
      details.entityType === 'product') &&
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

  // Legacy blocking audit records may predate blockSource snapshots. Recover
  // provenance from the immutable blocking actor + the owner ID, only if
  // those identities are available. This also works for deleted actors.
  if (
    auditLog.entityType === 'pharmacy' &&
    details.action === 'pharmacy.status.changed' &&
    auditLog.after?.status === 'blocked' &&
    auditLog.after?.blockSource !== 'owner_deactivated' &&
    auditLog.after?.blockSource !== 'admin_blocked'
  ) {
    const ownerIdFromAudit =
      auditLog.scopeEntityType === 'pharmacyOwner'
        ? auditLog.scopeEntityId
        : undefined;

    const currentPharmacy =
      ownerIdFromAudit || !Types.ObjectId.isValid(auditLog.entityId)
        ? null
        : await Pharmacy.findById(auditLog.entityId)
            .select('ownerId')
            .lean<{ ownerId: Types.ObjectId } | null>();

    const recovered = recoverBlockSourceFromStatusChange(
      {
        entityId: auditLog.entityId,
        actorUserId: auditLog.actorUserId,
        after: {
          status: 'blocked',
        },
      },

      ownerIdFromAudit ??
        (currentPharmacy ? String(currentPharmacy.ownerId) : undefined)
    );

    if (recovered) {
      details = {
        ...details,
        after: { ...details.after, blockSource: recovered },
      };
    }
  }

  // Reactivation requests made before blockSource was included in audit
  // snapshots must show the source of the preceding block, not the owner who
  // submitted the reactivation request. Keep the stored audit immutable.
  if (
    auditLog.entityType === 'pharmacy' &&
    auditLog.before?.status === 'blocked' &&
    auditLog.before?.blockSource !== 'owner_deactivated' &&
    auditLog.before?.blockSource !== 'admin_blocked'
  ) {
    const ownerIdFromAudit =
      auditLog.scopeEntityType === 'pharmacyOwner'
        ? auditLog.scopeEntityId
        : undefined;

    const currentPharmacy =
      ownerIdFromAudit || !Types.ObjectId.isValid(auditLog.entityId)
        ? null
        : await Pharmacy.findById(auditLog.entityId)
            .select('ownerId')
            .lean<{ ownerId: Types.ObjectId } | null>();

    const sources = await resolvePreviousPharmacyBlockSources(
      auditLog.entityId,

      ownerIdFromAudit ??
        (currentPharmacy ? String(currentPharmacy.ownerId) : undefined),
      [{ id: String(auditLog._id), createdAt: auditLog.createdAt }]
    );

    const source = sources.get(String(auditLog._id));

    if (source) {
      details = {
        ...details,
        before: { ...details.before, blockSource: source },
      };
    }
  }

  if (
    auditLog.entityType !== 'pharmacy' ||
    !auditLog.changedFields.includes('photoFingerprint')
  ) {
    return details;
  }

  const archivedSides = await getAdminAuditPhotoSides(auditLog._id);

  const legacySides = await getRecoverableLegacyAuditPhotoSides(
    auditLog.entityId,
    {
      before: auditLog.before?.photoFingerprint,
      after: auditLog.after?.photoFingerprint,
    },
    archivedSides
  );

  const sides = [...new Set([...archivedSides, ...legacySides])];

  if (!sides.length) return details;

  // These same-origin, permission-gated URLs return the frozen photo bytes,
  // never the current image of a pharmacy. This also works when a scoped
  // pharmacy activity viewer does not have the global audit.view permission.
  const photoBase =
    exactScope && 'pharmacyId' in exactScope
      ? `/api/admin/pharmacies/${exactScope.pharmacyId}/activity/${auditLogId}/photos`
      : `/api/admin/audit/${auditLogId}/photos`;

  const photoUrl = (side: 'before' | 'after') => `${photoBase}/${side}`;

  return {
    ...details,

    before: {
      ...details.before,

      ...(sides.includes('before')
        ? { photoPreviewUrl: photoUrl('before') }
        : {}),
    },

    after: {
      ...details.after,

      ...(sides.includes('after')
        ? { photoPreviewUrl: photoUrl('after') }
        : {}),
    },
  };
}
