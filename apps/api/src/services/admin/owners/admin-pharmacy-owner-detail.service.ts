import { Types } from 'mongoose';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import { httpError } from '../../../utils/http/httpError';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
} from '../../../constants/admin/audit/admin-audit';

import { USER_ROLES } from '../../../constants/auth/auth';
import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { Order } from '../../../models/orders/order.model';
import { PharmacyOwnerAdminComment } from '../../../models/admin/comments/pharmacyOwnerAdminComment.model';
import { PharmacyOwnerDocument } from '../../../models/owners/pharmacyOwnerDocument.model';
import { User } from '../../../models/accounts/user.model';

import { hasAdminPermission } from '../access/admin-permission-evaluator';
import { buildExactAuditScopeFilter } from '../audit/admin-audit-filters';
import { countAdminOwnerClientsService } from '../clients/admin-client-read.service';

import { getAdminProductStatisticsService } from '../catalog/admin-product-read.service';
import { getAdminProductRequestStatisticsService } from '../../catalog/product-request-read.service';

import {
  buildAdminOrderEntityMatch,
  buildAdminOrderStatisticsPipeline,
} from '../orders/admin-order-list-query';

//===============================================================

type OwnerDetailAggregateRow = Readonly<{
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string | null;
  pictureUrl: string | null;
  status: 'new' | 'active' | 'blocked';
  statusReason: string | null;

  latestStatusActivity: Readonly<{
    action?: unknown;
    before?: unknown;
    after?: unknown;
    actorNameSnapshot?: unknown;
    reason?: unknown;
    createdAt?: unknown;
  }> | null;

  registeredAt: Date;
  lastPersonalDataUpdateAt: Date;

  tabCounts: Readonly<{
    documents: number;
    comments: number;
  }>;
}>;

//===============================================================

// Only report a recorded lifecycle event that still matches the account.
function projectOwnerStatusActivity(owner: OwnerDetailAggregateRow) {
  const latest = owner.latestStatusActivity;

  if (
    !latest ||
    latest.after !== owner.status ||
    !(latest.createdAt instanceof Date) ||
    !Number.isFinite(latest.createdAt.getTime())
  ) {
    return null;
  }

  const recordedText = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value : null;

  const metadata = {
    actorName: recordedText(latest.actorNameSnapshot),
    reason: recordedText(latest.reason),
    createdAt: latest.createdAt.toISOString(),
  };

  if (latest.action === ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED) {
    // A legacy backfill may contain an already active/blocked account.
    // Never turn that snapshot into a fabricated initial New status.
    if (
      latest.after !== 'new' ||
      (latest.before !== undefined && latest.before !== null)
    ) {
      return null;
    }

    return { created: true, before: null, after: 'new', ...metadata } as const;
  }

  if (
    latest.action !== ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED ||
    (latest.after !== 'active' && latest.after !== 'blocked') ||
    latest.before === latest.after
  ) {
    return null;
  }

  const before =
    latest.before === 'new' ||
    latest.before === 'active' ||
    latest.before === 'blocked'
      ? latest.before
      : null;

  return { created: false, before, after: latest.after, ...metadata } as const;
}

//===============================================================

async function getOwnerSuccessfulOrders(ownerId: string) {
  const { datesMatch } = await buildAdminOrderEntityMatch({ ownerId });

  const [result] = await Order.aggregate<{ count: number; amount: number }>(
    buildAdminOrderStatisticsPipeline({ ...datesMatch, status: 'successful' })
  );

  return { count: result?.count ?? 0, amount: result?.amount ?? 0 };
}

//===============================================================

async function getOwnerOverviewStatistics(
  ownerId: string,
  authorization: AdminAuthorization | null | undefined
) {
  // Missing permission means the metric is neither queried nor serialized.
  const [pharmacies, clients, orders, products, productRequests] =
    await Promise.all([
      hasAdminPermission(authorization, ADMIN_PERMISSIONS.pharmacies.view)
        ? Pharmacy.countDocuments({ ownerId: new Types.ObjectId(ownerId) })
        : undefined,

      hasAdminPermission(authorization, ADMIN_PERMISSIONS.clients.view)
        ? countAdminOwnerClientsService(ownerId)
        : undefined,

      hasAdminPermission(authorization, ADMIN_PERMISSIONS.orders.view)
        ? getOwnerSuccessfulOrders(ownerId)
        : undefined,

      hasAdminPermission(authorization, ADMIN_PERMISSIONS.products.view)
        ? getAdminProductStatisticsService({ ownerId }).then(
            (data) => data.total
          )
        : undefined,

      hasAdminPermission(authorization, ADMIN_PERMISSIONS.productRequests.view)
        ? getAdminProductRequestStatisticsService(ownerId).then((data) =>
            Object.values(data).reduce((total, count) => total + count, 0)
          )
        : undefined,
    ]);

  return {
    ...(pharmacies !== undefined ? { pharmacies } : {}),
    ...(clients !== undefined ? { clients } : {}),
    ...(orders !== undefined ? { orders } : {}),
    ...(products !== undefined ? { products } : {}),
    ...(productRequests !== undefined ? { productRequests } : {}),
  };
}

//===============================================================

export async function getAdminPharmacyOwnerDetailService(
  ownerId: string,
  authorization: AdminAuthorization | null | undefined
) {
  if (
    !hasAdminPermission(authorization, ADMIN_PERMISSIONS.pharmacyOwners.view)
  ) {
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin permission is required.');
  }

  const ownerObjectId = new Types.ObjectId(ownerId);

  const [owner] = await User.aggregate<OwnerDetailAggregateRow>([
    {
      $match: {
        _id: ownerObjectId,
        role: USER_ROLES.PHARMACY,
      },
    },
    {
      $lookup: {
        from: AdminAuditLog.collection.name,
        let: { ownerId: { $toString: '$_id' } },

        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: [
                      '$scopeEntityType',
                      ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
                    ],
                  },
                  { $eq: ['$scopeEntityId', '$$ownerId'] },
                  {
                    $in: [
                      '$action',
                      [
                        ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
                        ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
                        ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
                      ],
                    ],
                  },
                ],
              },
            },
          },
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 1 },
          { $project: { _id: 0, createdAt: 1 } },
        ],

        as: 'lastPersonalDataUpdate',
      },
    },
    {
      $lookup: {
        from: AdminAuditLog.collection.name,

        pipeline: [
          {
            $match: {
              ...buildExactAuditScopeFilter({
                ownerId: ownerObjectId.toHexString(),
              }),

              action: {
                $in: [
                  ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
                  ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
                ],
              },
            },
          },

          // A recorded transition always takes precedence over account
          // creation, even if a historical registration event was backfilled
          // with a later timestamp. Keep a single, bounded scoped result.
          {
            $set: {
              statusChangePriority: {
                $eq: [
                  '$action',
                  ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
                ],
              },
            },
          },
          { $sort: { statusChangePriority: -1, createdAt: -1, _id: -1 } },
          { $limit: 1 },
          {
            $project: {
              _id: 0,
              action: 1,
              before: '$before.status',
              after: '$after.status',
              actorNameSnapshot: 1,
              reason: 1,
              createdAt: 1,
            },
          },
        ],

        as: 'ownerStatusActivity',
      },
    },
    {
      $lookup: {
        from: PharmacyOwnerDocument.collection.name,
        let: { ownerId: '$_id' },

        pipeline: [
          {
            $match: {
              $expr: { $eq: ['$ownerUserId', '$$ownerId'] },
            },
          },
          { $count: 'count' },
        ],

        as: 'documentCount',
      },
    },
    {
      $lookup: {
        from: PharmacyOwnerAdminComment.collection.name,
        let: { ownerId: '$_id' },

        pipeline: [
          {
            $match: {
              $expr: { $eq: ['$ownerUserId', '$$ownerId'] },
            },
          },
          { $count: 'count' },
        ],

        as: 'commentCount',
      },
    },
    {
      $set: {
        tabCounts: {
          documents: {
            $ifNull: [{ $arrayElemAt: ['$documentCount.count', 0] }, 0],
          },

          comments: {
            $ifNull: [{ $arrayElemAt: ['$commentCount.count', 0] }, 0],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        name: 1,
        email: 1,
        phone: 1,
        address: { $ifNull: ['$address', null] },
        pictureUrl: { $ifNull: ['$pictureUrl', null] },
        status: 1,
        statusReason: { $ifNull: ['$statusReason', null] },

        latestStatusActivity: {
          $ifNull: [{ $arrayElemAt: ['$ownerStatusActivity', 0] }, null],
        },

        registeredAt: '$createdAt',

        lastPersonalDataUpdateAt: {
          $ifNull: [
            { $arrayElemAt: ['$lastPersonalDataUpdate.createdAt', 0] },
            '$createdAt',
          ],
        },

        tabCounts: 1,
      },
    },
  ]);

  if (!owner) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Pharmacy owner was not found.');
  }

  const overviewStatistics = await getOwnerOverviewStatistics(
    owner.id,
    authorization
  );

  return {
    id: owner.id,
    name: owner.name,
    email: owner.email,
    phone: owner.phone,

    ...(owner.address ? { address: owner.address } : {}),
    ...(owner.pictureUrl ? { pictureUrl: owner.pictureUrl } : {}),

    status: owner.status,

    ...(owner.statusReason ? { statusReason: owner.statusReason } : {}),

    statusActivity: projectOwnerStatusActivity(owner),
    registeredAt: owner.registeredAt.toISOString(),
    lastPersonalDataUpdateAt: owner.lastPersonalDataUpdateAt.toISOString(),
    overviewStatistics,

    tabCounts: {
      ...owner.tabCounts,

      ...(overviewStatistics.pharmacies !== undefined
        ? { pharmacies: overviewStatistics.pharmacies }
        : {}),
    },
  };
}
