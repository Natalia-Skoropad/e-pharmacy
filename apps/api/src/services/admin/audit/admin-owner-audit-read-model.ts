import type { PipelineStage } from 'mongoose';

import { ADMIN_AUDIT_ACTIONS } from '../../../constants/admin/audit/admin-audit';
import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';

import type { LeanAuditLog } from './admin-audit-projection';

//===============================================================

const {
  PHARMACY_OWNER_ACCOUNT_CREATED,
  PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
  PHARMACY_OWNER_PROFILE_UPDATED,
  PHARMACY_OWNER_PHOTO_UPDATED,
} = ADMIN_AUDIT_ACTIONS;

const PRIMARY_ACTIONS = [
  PHARMACY_OWNER_ACCOUNT_CREATED,
  PHARMACY_OWNER_PROFILE_UPDATED,
];

const PAIRED_ACTIONS = [
  ...PRIMARY_ACTIONS,
  PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
  PHARMACY_OWNER_PHOTO_UPDATED,
];

//===============================================================

// Only the two known legacy writer pairs may be merged. Never pair a
// standalone document mutation, another tenant, or a different author.
const candidateFilter = {
  section: 'pharmacyOwners',
  entityType: 'pharmacyOwner',
  scopeEntityType: 'pharmacyOwner',
  action: { $in: PAIRED_ACTIONS },
  requestId: { $type: 'string', $regex: /\S/ },
  actorUserId: { $type: 'objectId' },
  $expr: { $eq: ['$entityId', '$scopeEntityId'] },
  scopeEntityId: { $type: 'string', $regex: /^[a-f0-9]{24}$/ },
};

//===============================================================

// Keep malformed/ambiguous historical snapshots separate instead of
// silently overwriting information. Array/object checks also guard Mixed
// snapshots written before the canonical writer's validation.
function objectKeys(path: string) {
  return {
    $map: {
      input: {
        $objectToArray: {
          $cond: [{ $eq: [{ $type: path }, 'object'] }, path, {}],
        },
      },

      as: 'field',
      in: '$$field.k',
    },
  };
}

//===============================================================

function disjointObjects(field: 'before' | 'after') {
  const primary = `$primary.${field}`;
  const secondary = `$secondary.${field}`;

  return {
    $and: [
      { $eq: [{ $type: primary }, 'object'] },
      { $eq: [{ $type: secondary }, 'object'] },
      {
        $eq: [
          {
            $size: {
              $setIntersection: [objectKeys(primary), objectKeys(secondary)],
            },
          },
          0,
        ],
      },
    ],
  };
}

//===============================================================

function safeArray(path: string) {
  return { $cond: [{ $isArray: path }, path, []] };
}

//===============================================================

const REGISTRATION_ACCOUNT_FIELDS = ['status', 'name', 'email', 'phone'];

//===============================================================

const REGISTRATION_DOCUMENT_FIELDS = [
  'registrationDocuments',
  'documentCount',
  'documentMimeTypes',
  'documentSizesBytes',
  'totalDocumentSizeBytes',
];

//===============================================================

const PROFILE_FIELDS = ['name', 'phone', 'address'];
const PHOTO_FIELDS = ['profilePhotoChanged'];

//===============================================================

function snapshotFieldsWithin(
  row: 'primary' | 'secondary',
  allowed: string[] | { $cond: unknown[] }
) {
  return {
    $setIsSubset: [
      {
        $setUnion: [
          objectKeys(`$${row}.before`),
          objectKeys(`$${row}.after`),
          safeArray(`$${row}.changedFields`),
        ],
      },
      allowed,
    ],
  };
}

//===============================================================

type ConsolidationStage =
  | PipelineStage.Group
  | PipelineStage.Set
  | PipelineStage.Unwind
  | PipelineStage.ReplaceWith;

//===============================================================

function consolidateCandidates(): ConsolidationStage[] {
  return [
    {
      $group: {
        _id: {
          owner: '$scopeEntityId',
          actor: '$actorUserId',
          request: '$requestId',

          family: {
            $cond: [
              {
                $in: [
                  '$action',
                  [
                    PHARMACY_OWNER_ACCOUNT_CREATED,
                    PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
                  ],
                ],
              },
              'registration',
              'profile',
            ],
          },
        },
        rows: { $push: '$$ROOT' },
      },
    },
    {
      $set: {
        primary: {
          $first: {
            $filter: {
              input: '$rows',
              as: 'row',
              cond: { $in: ['$$row.action', PRIMARY_ACTIONS] },
            },
          },
        },

        secondary: {
          $first: {
            $filter: {
              input: '$rows',
              as: 'row',
              cond: { $not: [{ $in: ['$$row.action', PRIMARY_ACTIONS] }] },
            },
          },
        },
      },
    },
    {
      $set: {
        rows: {
          $cond: [
            {
              $and: [
                { $eq: [{ $size: '$rows' }, 2] },

                disjointObjects('before'),
                disjointObjects('after'),

                { $isArray: '$primary.changedFields' },
                { $isArray: '$secondary.changedFields' },

                snapshotFieldsWithin('primary', {
                  $cond: [
                    { $eq: ['$_id.family', 'registration'] },
                    REGISTRATION_ACCOUNT_FIELDS,
                    PROFILE_FIELDS,
                  ],
                }),

                snapshotFieldsWithin('secondary', {
                  $cond: [
                    { $eq: ['$_id.family', 'registration'] },
                    REGISTRATION_DOCUMENT_FIELDS,
                    PHOTO_FIELDS,
                  ],
                }),

                {
                  $cond: [
                    { $eq: ['$_id.family', 'registration'] },
                    {
                      $in: [
                        'registrationDocuments',
                        safeArray('$secondary.changedFields'),
                      ],
                    },
                    {
                      $and: [
                        {
                          $eq: ['$secondary.before.profilePhotoChanged', false],
                        },
                        { $eq: ['$secondary.after.profilePhotoChanged', true] },
                        {
                          $in: [
                            'profilePhotoChanged',
                            safeArray('$secondary.changedFields'),
                          ],
                        },
                      ],
                    },
                  ],
                },
                {
                  $eq: [
                    {
                      $size: {
                        $setIntersection: [
                          safeArray('$primary.changedFields'),
                          safeArray('$secondary.changedFields'),
                        ],
                      },
                    },
                    0,
                  ],
                },
                // The old companion writers never supplied a separate reason.
                // Preserve independently annotated records rather than discard it.
                { $eq: [{ $ifNull: ['$secondary.reason', null] }, null] },
              ],
            },
            [
              {
                $mergeObjects: [
                  '$primary',
                  {
                    before: {
                      $mergeObjects: ['$primary.before', '$secondary.before'],
                    },
                    after: {
                      $mergeObjects: ['$primary.after', '$secondary.after'],
                    },

                    changedFields: {
                      $sortArray: {
                        input: {
                          $setUnion: [
                            '$primary.changedFields',
                            '$secondary.changedFields',
                          ],
                        },
                        sortBy: 1,
                      },
                    },

                    createdAt: {
                      $min: ['$primary.createdAt', '$secondary.createdAt'],
                    },
                  },
                ],
              },
            ],
            '$rows',
          ],
        },
      },
    },
    { $unwind: '$rows' },
    { $replaceWith: '$rows' },
  ];
}

//===============================================================

export function canIncludeOwnerAuditPairs(
  section: string | undefined,
  exactOwnerScope: boolean | undefined,
  actions: readonly string[] | undefined,
  entityType: string | undefined,
  scopeEntityType: string | undefined
): boolean {
  return (
    exactOwnerScope !== false &&
    (!section || section === 'pharmacyOwners') &&
    (!entityType || entityType === 'pharmacyOwner') &&
    (!scopeEntityType || scopeEntityType === 'pharmacyOwner') &&
    (!actions || PAIRED_ACTIONS.some((action) => actions.includes(action)))
  );
}

//===============================================================

export async function listAdminAuditWithOwnerPairs(
  filter: Record<string, unknown>,
  skip: number,
  limit: number
): Promise<{ total: number; items: LeanAuditLog[] }> {
  // The two branches are disjoint. Keep unrelated records out of the
  // grouping stage. For candidates defer the date predicate to the merged
  // timestamp so a pair spanning midnight isn't partially counted.
  const { createdAt, ...pairFilter } = filter;

  // When the database has no legacy companion rows in this scope, keep
  // the original indexed count/page path (including all new registrations).
  const legacyCompanion = await AdminAuditLog.exists({
    $and: [
      pairFilter,
      candidateFilter,
      {
        action: {
          $in: [
            PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
            PHARMACY_OWNER_PHOTO_UPDATED,
          ],
        },
      },
    ],
  });

  if (!legacyCompanion) {
    const [total, items] = await Promise.all([
      AdminAuditLog.countDocuments(filter),
      AdminAuditLog.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean<LeanAuditLog[]>(),
    ]);

    return { total, items };
  }

  const otherFilter = { $and: [filter, { $nor: [candidateFilter] }] };

  const candidatePipeline: (PipelineStage.Match | ConsolidationStage)[] = [
    { $match: { $and: [pairFilter, candidateFilter] } },

    ...consolidateCandidates(),
    ...(createdAt ? [{ $match: { createdAt } }] : []),
  ];

  const pageSize = skip + limit;
  const [otherTotal, candidateTotals, items] = await Promise.all([
    AdminAuditLog.countDocuments(otherFilter),

    AdminAuditLog.aggregate<{ count: number }>([
      ...candidatePipeline,
      { $count: 'count' },
    ]).allowDiskUse(true),

    AdminAuditLog.aggregate<LeanAuditLog>([
      ...candidatePipeline,

      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: pageSize },
      {
        $unionWith: {
          coll: AdminAuditLog.collection.name,

          pipeline: [
            { $match: otherFilter },
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: pageSize },
          ],
        },
      },
      // The union's two bounded branches contain all rows that may enter
      // this page. Avoid a facet that packs full snapshots into one BSON doc.
      { $sort: { createdAt: -1, _id: -1 } },
      { $skip: skip },
      { $limit: limit },
    ]).allowDiskUse(true),
  ]);

  return { total: otherTotal + (candidateTotals[0]?.count ?? 0), items };
}

//===============================================================

export async function resolveAdminOwnerAuditDetails(
  log: LeanAuditLog,
  authorizationFilter: Record<string, unknown>
): Promise<LeanAuditLog> {
  if (
    log.section !== 'pharmacyOwners' ||
    log.entityType !== 'pharmacyOwner' ||
    log.scopeEntityType !== 'pharmacyOwner' ||
    log.scopeEntityId !== log.entityId ||
    !PAIRED_ACTIONS.some((action) => action === log.action) ||
    !log.requestId?.trim()
  )
    return log;

  const familyActions =
    log.action === PHARMACY_OWNER_ACCOUNT_CREATED ||
    log.action === PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED
      ? [
          PHARMACY_OWNER_ACCOUNT_CREATED,
          PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
        ]
      : [PHARMACY_OWNER_PROFILE_UPDATED, PHARMACY_OWNER_PHOTO_UPDATED];

  const rows = await AdminAuditLog.aggregate<LeanAuditLog>([
    {
      $match: {
        $and: [
          authorizationFilter,
          candidateFilter,

          {
            scopeEntityId: log.scopeEntityId,
            entityId: log.entityId,
            actorUserId: log.actorUserId,
            requestId: log.requestId,
            action: { $in: familyActions },
          },
        ],
      },
    },

    ...consolidateCandidates(),
    { $limit: 2 },
  ]);

  // Exactly one result is either the original row or a proven pair.
  // Retain the requested ID (including legacy secondary IDs) so scoped
  // API clients keep enforcing exact detail identity.
  const only = rows.length === 1 ? rows[0] : undefined;

  return only ? { ...only, _id: log._id } : log;
}
