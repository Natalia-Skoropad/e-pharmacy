import { Types } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { User } from '../../../models/accounts/user.model';

import type { AdminPharmacyOwnerActivityQuery } from '../../../schemas/admin/owners/admin-pharmacy-owner.schema';

import { httpError } from '../../../utils/http/httpError';

import {
  getAdminAuditLogService,
  listAdminAuditLogsService,
} from '../audit/admin-audit-read.service';

import { listAdminAuditActorsService } from '../audit/admin-audit-actors.service';

//===============================================================

async function assertOwnerExists(ownerId: string) {
  const ownerExists = await User.exists({
    _id: new Types.ObjectId(ownerId),
    role: USER_ROLES.PHARMACY,
  });

  if (!ownerExists) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Pharmacy owner was not found.');
  }
}

//===============================================================

export async function listAdminPharmacyOwnerActivityService(
  ownerId: string,
  query: AdminPharmacyOwnerActivityQuery
) {
  await assertOwnerExists(ownerId);

  const { page, perPage, dateFrom, dateTo, action, actorUserId, actorType } =
    query;

  return listAdminAuditLogsService(
    { page, perPage, dateFrom, dateTo, action, actorUserId, actorType },
    { ownerId },

    false,
    false
  );
}

//===============================================================

export async function listAdminPharmacyOwnerActivityActorsService(
  ownerId: string
) {
  await assertOwnerExists(ownerId);

  return listAdminAuditActorsService({ ownerId }, false, false);
}

//===============================================================

export async function getAdminPharmacyOwnerActivityDetailsService(
  ownerId: string,
  auditLogId: string
) {
  await assertOwnerExists(ownerId);

  return getAdminAuditLogService(auditLogId, { ownerId }, false, false);
}
