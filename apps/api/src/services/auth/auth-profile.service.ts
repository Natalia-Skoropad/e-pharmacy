// S10.4: Canonical Auth profile domain.
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../constants/admin/audit/admin-audit';

import {
  AUTH_ERROR_CODES,
  USER_ROLES,
  USER_STATUSES,
} from '../../constants/auth/auth';

import { API_MESSAGES } from '../../constants/shared/messages';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { User } from '../../models/accounts/user.model';

import type {
  AuthUserResponse,
  UpdateProfileInput,
} from '../../types/auth/auth';

import { httpError } from '../../utils/http/httpError';
import { isDuplicatePhoneError } from '../../utils/database/mongoError';
import { toAuthUserResponse } from '../../utils/accounts/userResponse';

import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import {
  normalizePhoneForLookup,
  ensurePhoneIsAvailable,
} from './auth-user-fields';

//===============================================================

export async function getUserByIdService(
  userId: string,
  options: Readonly<{ includePictureUrl?: boolean }> = {}
): Promise<AuthUserResponse> {
  // Authentication runs on every private request. Profile pictures may be
  // large data URLs, but only /auth/current needs one in its response.
  // Preserve all authorization-relevant and ordinary account fields.
  const user = await User.findById(userId).select(
    options.includePictureUrl === false
      ? '_id name email phone address role status updatedAt isDefaultPharmacyClient defaultClientPharmacyId'
      : '_id name email phone address pictureUrl role status updatedAt isDefaultPharmacyClient defaultClientPharmacyId'
  );

  if (!user) {
    throw httpError(
      HTTP_STATUS.UNAUTHORIZED,
      API_MESSAGES.USER_NOT_FOUND,
      undefined,

      AUTH_ERROR_CODES.SESSION_INVALID
    );
  }

  if (user.status === USER_STATUSES.BLOCKED) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      API_MESSAGES.USER_BLOCKED,
      undefined,

      AUTH_ERROR_CODES.USER_BLOCKED
    );
  }

  if (user.isDefaultPharmacyClient || user.defaultClientPharmacyId) {
    throw httpError(
      HTTP_STATUS.UNAUTHORIZED,
      API_MESSAGES.INVALID_TOKEN,
      undefined,
      AUTH_ERROR_CODES.SESSION_INVALID
    );
  }

  return toAuthUserResponse(user);
}

//===============================================================

async function updateAccountProfileWithAudit(
  userId: string,
  input: UpdateProfileInput,
  role: typeof USER_ROLES.PHARMACY | typeof USER_ROLES.CLIENT,
  auditRequestId: string
): Promise<AuthUserResponse> {
  const isClient = role === USER_ROLES.CLIENT;

  const auditScope = isClient
    ? {
        section: ADMIN_AUDIT_SECTIONS.CLIENTS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
      }
    : {
        section: ADMIN_AUDIT_SECTIONS.PHARMACY_OWNERS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
      };

  const normalizedPhone =
    typeof input.phone === 'string'
      ? normalizePhoneForLookup(input.phone)
      : undefined;

  if (normalizedPhone) {
    await ensurePhoneIsAvailable(normalizedPhone, userId);
  }

  const expectedRevision = new Date(input.expectedRevision);
  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async () => {
      const user = await User.findOne({
        _id: userId,
        role,
      }).session(session);

      if (!user) {
        throw httpError(
          HTTP_STATUS.UNAUTHORIZED,
          API_MESSAGES.USER_NOT_FOUND,
          undefined,

          AUTH_ERROR_CODES.SESSION_INVALID
        );
      }

      if (isClient && user.status === USER_STATUSES.BLOCKED) {
        throw httpError(
          HTTP_STATUS.FORBIDDEN,
          API_MESSAGES.USER_BLOCKED,
          undefined,
          AUTH_ERROR_CODES.USER_BLOCKED
        );
      }

      if (
        isClient &&
        (user.isDefaultPharmacyClient || user.defaultClientPharmacyId)
      ) {
        throw httpError(
          HTTP_STATUS.UNAUTHORIZED,
          'Walk-in client profile cannot be changed.',
          undefined,
          AUTH_ERROR_CODES.SESSION_INVALID
        );
      }

      if (user.updatedAt.getTime() !== expectedRevision.getTime()) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Profile changed in another session. Reload the latest data and try again.',
          undefined,

          AUTH_ERROR_CODES.PROFILE_CONFLICT
        );
      }

      const beforeProfile: Record<string, string | boolean | null> = {};
      const afterProfile: Record<string, string | boolean | null> = {};
      const changedProfileFields: string[] = [];

      if (typeof input.name === 'string' && input.name !== user.name) {
        beforeProfile.name = user.name;
        afterProfile.name = input.name;
        changedProfileFields.push('name');
        user.name = input.name;
      }

      if (normalizedPhone && normalizedPhone !== user.phone) {
        beforeProfile.phone = user.phone;
        afterProfile.phone = normalizedPhone;
        changedProfileFields.push('phone');
        user.phone = normalizedPhone;
      }

      if ('address' in input) {
        const beforeAddress = user.address ?? null;
        const afterAddress = input.address ?? null;

        if (beforeAddress !== afterAddress) {
          beforeProfile.address = beforeAddress;
          afterProfile.address = afterAddress;
          changedProfileFields.push('address');
          user.address = input.address ?? undefined;
        }
      }

      const pictureChanged =
        'pictureUrl' in input &&
        (user.pictureUrl ?? null) !== (input.pictureUrl ?? null);

      if (pictureChanged) {
        user.pictureUrl = input.pictureUrl ?? undefined;
      }

      if (changedProfileFields.length === 0 && !pictureChanged) {
        return toAuthUserResponse(user);
      }

      await user.save({ session });

      // Store only an explicit change marker, never raw picture data or URLs.
      // Client profile edits, including a photo-only edit, are one event.
      if (isClient && pictureChanged) {
        beforeProfile.profilePhotoChanged = false;
        afterProfile.profilePhotoChanged = true;
        changedProfileFields.push('profilePhotoChanged');
      }

      const accountId = String(user._id);

      if (changedProfileFields.length > 0) {
        await appendAdminAuditLog({
          actorUserId: accountId,

          action: isClient
            ? ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED
            : ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,

          ...auditScope,

          entityId: accountId,
          entityLabel: user.name,
          scopeEntityId: accountId,
          before: beforeProfile,
          after: afterProfile,
          changedFields: changedProfileFields,
          requestId: auditRequestId,
          session,
        });
      }

      if (pictureChanged && !isClient) {
        await appendAdminAuditLog({
          actorUserId: userId,
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
          section: ADMIN_AUDIT_SECTIONS.PHARMACY_OWNERS,
          entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
          entityId: userId,
          entityLabel: user.name,
          scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
          scopeEntityId: userId,
          before: { profilePhotoChanged: false },
          after: { profilePhotoChanged: true },
          changedFields: ['profilePhotoChanged'],
          requestId: auditRequestId,
          session,
        });
      }

      return toAuthUserResponse(user);
    });

    if (!result) {
      throw new Error(
        'Account profile transaction completed without a result.'
      );
    }

    return result;
  } catch (error) {
    if (isDuplicatePhoneError(error)) {
      throw httpError(
        HTTP_STATUS.CONFLICT,
        API_MESSAGES.PHONE_IN_USE,
        undefined,

        AUTH_ERROR_CODES.PHONE_CONFLICT
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

//===============================================================

export async function updateUserProfileService(
  userId: string,
  input: UpdateProfileInput,
  auditRequestId?: string
): Promise<AuthUserResponse> {
  // An owner account exists independently of any Pharmacy (Stage 14.18.2).
  // Identify owner profiles by User.role, so a zero-pharmacy owner still
  // receives the same audit and optimistic-concurrency guarantees.
  const isPharmacyOwner = await User.exists({
    _id: userId,
    role: USER_ROLES.PHARMACY,
  });

  if (isPharmacyOwner) {
    if (!auditRequestId) {
      throw new TypeError('Owner profile updates require an audit request ID.');
    }

    return updateAccountProfileWithAudit(
      userId,
      input,
      USER_ROLES.PHARMACY,
      auditRequestId
    );
  }

  const isClient = await User.exists({ _id: userId, role: USER_ROLES.CLIENT });

  if (isClient) {
    return updateAccountProfileWithAudit(
      userId,
      input,
      USER_ROLES.CLIENT,
      auditRequestId?.trim() || `service-profile:${randomUUID()}`
    );
  }

  const update: Record<string, unknown> = {};
  const unset: Record<string, ''> = {};

  if (typeof input.name === 'string') update.name = input.name;

  if (typeof input.phone === 'string') {
    const phone = normalizePhoneForLookup(input.phone);

    await ensurePhoneIsAvailable(phone, userId);

    update.phone = phone;
  }

  if ('address' in input) {
    if (typeof input.address === 'string') update.address = input.address;
    else if (input.address === null) unset.address = '';
  }

  if ('pictureUrl' in input) {
    if (input.pictureUrl) update.pictureUrl = input.pictureUrl;
    else unset.pictureUrl = '';
  }

  const updateQuery: Record<string, unknown> = {};

  if (Object.keys(update).length > 0) updateQuery.$set = update;
  if (Object.keys(unset).length > 0) updateQuery.$unset = unset;

  const expectedRevision = new Date(input.expectedRevision);

  try {
    const user = await User.findOneAndUpdate(
      { _id: userId, updatedAt: expectedRevision },
      updateQuery,
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );

    if (!user) {
      const userExists = await User.exists({ _id: userId });

      if (userExists) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Profile changed in another session. Reload the latest data and try again.',
          undefined,

          AUTH_ERROR_CODES.PROFILE_CONFLICT
        );
      }

      throw httpError(
        HTTP_STATUS.UNAUTHORIZED,
        API_MESSAGES.USER_NOT_FOUND,
        undefined,

        AUTH_ERROR_CODES.SESSION_INVALID
      );
    }

    return toAuthUserResponse(user);
  } catch (error) {
    if (isDuplicatePhoneError(error)) {
      throw httpError(
        HTTP_STATUS.CONFLICT,
        API_MESSAGES.PHONE_IN_USE,
        undefined,

        AUTH_ERROR_CODES.PHONE_CONFLICT
      );
    }

    throw error;
  }
}
