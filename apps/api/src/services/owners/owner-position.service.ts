import mongoose, { Types, type ClientSession } from 'mongoose';

import { USER_ROLES, USER_STATUSES } from '../../constants/auth/auth';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../constants/admin/audit/admin-audit';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import {
  normalizeSettingsDictionaryName,
  normalizeSettingsDictionaryNameKey,
} from '../../constants/admin/settings/settings-dictionary';

import { User } from '../../models/accounts/user.model';
import { PharmacyPosition } from '../../models/settings/pharmacy-position.model';

import type {
  AdminSettingsDictionaryListQuery,
  CreateAdminSettingsDictionaryItemInput,
} from '../../schemas/admin/settings/admin-settings.schema';

import type {
  AdminPositionDto,
  AdminPositionsListDto,
} from '../../types/admin/settings/admin-settings';

import { httpError } from '../../utils/http/httpError';
import { isMongoDuplicateKeyError } from '../../utils/database/mongoError';
import { createFlexibleSearchRegExp } from '../../utils/validation/regexp';

import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';
import { buildCreatedAtFilter } from '../admin/settings/admin-settings-date-filters';

import {
  serializePosition,
  zeroPositionUsage,
  type LeanPosition,
} from '../admin/settings/admin-settings-position-projection';

//===============================================================

async function requireOwner(userId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(userId))
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Position access is forbidden.');

  const ownerUserId = new Types.ObjectId(userId);

  const user = await User.findOne({
    _id: ownerUserId,
    role: USER_ROLES.PHARMACY,
    status: { $in: [USER_STATUSES.NEW, USER_STATUSES.ACTIVE] },
  })
    .select('_id')
    .session(session ?? null)
    .lean();

  if (!user)
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Position access is forbidden.');

  return ownerUserId;
}

//===============================================================

export async function listOwnerPositionsService(
  userId: string,
  query: AdminSettingsDictionaryListQuery
): Promise<AdminPositionsListDto> {
  const ownerUserId = await requireOwner(userId);
  const filter: Record<string, unknown> = { ownerUserId };
  const keyword = query.keyword?.trim();
  const createdAt = buildCreatedAtFilter(query);

  if (keyword) filter.name = createFlexibleSearchRegExp(keyword);
  if (createdAt) filter.createdAt = createdAt;

  const [total, positions, earliest] = await Promise.all([
    PharmacyPosition.countDocuments(filter),

    PharmacyPosition.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.perPage)
      .limit(query.perPage)
      .lean<LeanPosition[]>(),

    PharmacyPosition.findOne({ ownerUserId })
      .sort({ createdAt: 1, _id: 1 })
      .select('createdAt')
      .lean<{ createdAt: Date } | null>(),
  ]);

  return {
    items: positions.map(serializePosition),
    page: query.page,
    perPage: query.perPage,
    total,
    totalPages: Math.ceil(total / query.perPage),
    earliestCreatedAt: earliest?.createdAt.toISOString().slice(0, 10) ?? null,
  };
}

//===============================================================

// All mutations use the same owner guard and transaction. Ensure the unique
// index exists before writing; never run syncIndexes/dropIndexes here.
async function mutatePosition<T>(
  userId: string,
  work: (ownerUserId: Types.ObjectId, session: ClientSession) => Promise<T>
): Promise<T> {
  await requireOwner(userId);
  await PharmacyPosition.init();

  const session = await mongoose.startSession();

  try {
    return await session.withTransaction(async () =>
      work(await requireOwner(userId, session), session)
    );
  } catch (error) {
    if (isMongoDuplicateKeyError(error))
      throw httpError(
        HTTP_STATUS.CONFLICT,
        'A position with this name already exists.'
      );
    throw error;
  } finally {
    await session.endSession();
  }
}

//===============================================================

function positionIdOrNotFound(positionId: string) {
  if (!Types.ObjectId.isValid(positionId))
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Position was not found.');

  return new Types.ObjectId(positionId);
}

//===============================================================

// Employees/assignments do not exist yet. Keep the in-use guard at the
// mutation boundary; replace zeroPositionUsage with a transactional lookup
// when the Employees module introduces real position assignments.
function assertPositionUnused(action: 'edited' | 'deleted') {
  if (zeroPositionUsage().total > 0)
    throw httpError(
      HTTP_STATUS.CONFLICT,
      `This position is already in use and cannot be ${action}.`
    );
}

//===============================================================

export async function createOwnerPositionService(
  userId: string,
  input: CreateAdminSettingsDictionaryItemInput,
  requestId: string
): Promise<AdminPositionDto> {
  return mutatePosition(userId, async (ownerUserId, session) => {
    const [position] = await PharmacyPosition.create(
      [
        {
          ownerUserId,
          name: input.name,
          normalizedName: normalizeSettingsDictionaryNameKey(input.name),
          createdBy: ownerUserId,
          updatedBy: ownerUserId,
        },
      ],
      { session }
    );

    await appendAdminAuditLog({
      actorUserId: String(ownerUserId),
      action: ADMIN_AUDIT_ACTIONS.POSITION_CREATED,
      section: ADMIN_AUDIT_SECTIONS.POSITIONS,
      entityType: ADMIN_AUDIT_ENTITY_TYPES.POSITION,
      entityId: String(position._id),
      entityLabel: position.name,
      scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
      scopeEntityId: String(ownerUserId),
      before: { exists: false },
      after: { exists: true, name: position.name },
      changedFields: ['exists', 'name'],
      requestId,
      session,
    });

    return serializePosition(position.toObject() as LeanPosition);
  });
}

//===============================================================

export async function updateOwnerPositionService(
  userId: string,
  positionId: string,
  input: CreateAdminSettingsDictionaryItemInput,
  requestId: string
): Promise<AdminPositionDto> {
  return mutatePosition(userId, async (ownerUserId, session) => {
    const position = await PharmacyPosition.findOne({
      _id: positionIdOrNotFound(positionId),
      ownerUserId,
    }).session(session);

    if (!position)
      throw httpError(HTTP_STATUS.NOT_FOUND, 'Position was not found.');

    assertPositionUnused('edited');

    const nextName = normalizeSettingsDictionaryName(input.name);

    if (position.name === nextName)
      return serializePosition(position.toObject() as LeanPosition);

    const previousName = position.name;

    position.name = nextName;
    position.updatedBy = ownerUserId;

    await position.save({ session });

    await appendAdminAuditLog({
      actorUserId: String(ownerUserId),
      action: ADMIN_AUDIT_ACTIONS.POSITION_UPDATED,
      section: ADMIN_AUDIT_SECTIONS.POSITIONS,
      entityType: ADMIN_AUDIT_ENTITY_TYPES.POSITION,
      entityId: String(position._id),
      entityLabel: position.name,
      scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
      scopeEntityId: String(ownerUserId),
      before: { name: previousName },
      after: { name: position.name },
      changedFields: ['name'],
      requestId,
      session,
    });

    return serializePosition(position.toObject() as LeanPosition);
  });
}

//===============================================================

export async function deleteOwnerPositionService(
  userId: string,
  positionId: string,
  requestId: string
): Promise<void> {
  await mutatePosition(userId, async (ownerUserId, session) => {
    const position = await PharmacyPosition.findOne({
      _id: positionIdOrNotFound(positionId),
      ownerUserId,
    }).session(session);

    if (!position)
      throw httpError(HTTP_STATUS.NOT_FOUND, 'Position was not found.');

    assertPositionUnused('deleted');

    await PharmacyPosition.deleteOne({
      _id: position._id,
      ownerUserId,
    }).session(session);

    await appendAdminAuditLog({
      actorUserId: String(ownerUserId),
      action: ADMIN_AUDIT_ACTIONS.POSITION_DELETED,
      section: ADMIN_AUDIT_SECTIONS.POSITIONS,
      entityType: ADMIN_AUDIT_ENTITY_TYPES.POSITION,
      entityId: String(position._id),
      entityLabel: position.name,
      scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
      scopeEntityId: String(ownerUserId),
      before: { exists: true, name: position.name },
      after: { exists: false },
      changedFields: ['exists', 'name'],
      requestId,
      session,
    });
  });
}
