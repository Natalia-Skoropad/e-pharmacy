import mongoose, { Types } from 'mongoose';

import { User } from '../../../models/accounts/user.model';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../../constants/admin/audit/admin-audit';

import { httpError } from '../../../utils/http/httpError';

import {
  adminClientStatusSchema,
  type AdminClientStatusInput,
} from '../../../schemas/clients/admin-client-read.schema';

import { revokeAllUserSessionsService } from '../../auth/auth-sessions.service';

import { appendAdminAuditLog } from '../audit/admin-audit-write.service';

//===================================================================

export async function updateAdminClientStatusService(
  clientId: string,
  input: AdminClientStatusInput,
  actorUserId: string,
  requestId: string
) {
  const payload = adminClientStatusSchema.parse(input);

  const reasonLabels = {
    policy_violation: 'Violation of platform rules',
    security_concern: 'Account security concern',
    fraud_risk: 'Suspected fraud or misuse',
    customer_request: 'Customer requested restriction',
    verification_required: 'Account verification required',
    issue_resolved: 'Reported issue resolved',
    verification_completed: 'Account verification completed',
    restriction_reviewed: 'Previous restriction reviewed',
    security_restored: 'Account security restored',
    customer_request_resolved: 'Customer requested access restoration',
  };

  const reason =
    payload.reasonCode === 'other'
      ? payload.explanation
      : reasonLabels[payload.reasonCode];

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const client = await User.findOne({
        _id: clientId,
        role: 'client',
      }).session(session);

      if (!client) throw httpError(HTTP_STATUS.NOT_FOUND, 'Client not found.');

      if (client.isDefaultPharmacyClient || client.defaultClientPharmacyId)
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Walk-in client status cannot be changed.'
        );

      const previousStatus = client.status;

      if (client.updatedAt.toISOString() !== payload.expectedRevision)
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Client details have changed. Reload and try again.'
        );

      if (
        previousStatus !== (payload.status === 'blocked' ? 'active' : 'blocked')
      ) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Client status has changed. Reload the client and try again.'
        );
      }

      client.status = payload.status;
      client.statusReason = payload.status === 'blocked' ? reason : undefined;
      client.updatedBy = new Types.ObjectId(actorUserId);

      await client.save({ session });

      if (payload.status === 'blocked')
        await revokeAllUserSessionsService(clientId, 'user_blocked', session);

      await appendAdminAuditLog({
        actorUserId,
        requestId,
        session,
        action: ADMIN_AUDIT_ACTIONS.CLIENT_STATUS_CHANGED,
        section: ADMIN_AUDIT_SECTIONS.CLIENTS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
        entityId: String(client._id),
        entityLabel: client.name,
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
        scopeEntityId: String(client._id),
        before: { status: previousStatus },
        after: { status: payload.status },
        changedFields: ['status'],
        reason: `${payload.reasonCode}: ${reason}`,
      });
    });
  } finally {
    await session.endSession();
  }
}
