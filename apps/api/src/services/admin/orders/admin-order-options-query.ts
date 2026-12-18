import { Types, type PipelineStage } from 'mongoose';

import { USER_ROLES } from '../../../constants/auth/auth';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type { AdminOrderOptionsQuery } from '../../../schemas/admin/orders/admin-order-read.schema';
import type { AdminOrderOption } from '../../../types/admin/orders/admin-order-read';
import { createSafeRegExp } from '../../../utils/validation/regexp';

//===============================================================

export type AdminOrderOptionKind = AdminOrderOptionsQuery['kind'];

//===============================================================

type OrderMatch = Record<string, unknown>;

//===============================================================

const MAX_OPTION_PHOTO_LENGTH = 4096;

//===============================================================

export type AdminOrderOptionAggregate = Omit<AdminOrderOption, 'photoUrl'> & {
  photoUrl?: string | null;
};

//===============================================================

export function serializeAdminOrderOption(
  row: AdminOrderOptionAggregate
): AdminOrderOption {
  return {
    id: row.id,
    label: row.label,

    ...(row.photoUrl && row.photoUrl.length <= MAX_OPTION_PHOTO_LENGTH
      ? { photoUrl: row.photoUrl }
      : {}),
  };
}

//===============================================================

function textOrEmpty(value: string) {
  return { $convert: { input: value, to: 'string', onError: '', onNull: '' } };
}

//===============================================================

function preferredText(values: string[], fallback: string | null) {
  return values.reduceRight<unknown>(
    (otherwise, value) => ({
      $cond: [{ $ne: [textOrEmpty(value), ''] }, value, otherwise],
    }),
    fallback
  );
}

//===============================================================

function smallPhoto(value: string) {
  return {
    $cond: [
      {
        $lte: [{ $strLenCP: textOrEmpty(value) }, MAX_OPTION_PHOTO_LENGTH],
      },
      value,
      null,
    ],
  };
}

//===============================================================

function profileMatch(search: RegExp | undefined, fields: string[]) {
  // Only compute a boolean inside the scoped lookup, never return private
  // profile fields. With no corresponding view permission the fields do not
  // occur in the pipeline at all.
  return search
    ? {
        matchesProfile: {
          $or: fields.map((field) => ({
            $regexMatch: { input: textOrEmpty(field), regex: search },
          })),
        },
      }
    : {};
}

//===============================================================

// Match any scoped historical snapshot while keeping just the latest snapshot
// for display. A single boolean per group avoids gathering every name/contact.
function historyMatch(search: RegExp | undefined, fields: string[]) {
  return search
    ? {
        matchesHistory: {
          $max: {
            $cond: [
              {
                $or: fields.map((field) => ({
                  $regexMatch: { input: textOrEmpty(field), regex: search },
                })),
              },
              1,
              0,
            ],
          },
        },
      }
    : {};
}

//===============================================================

function lookupUser(
  role: string,
  localField: string,
  profileSearch?: RegExp
): PipelineStage[] {
  return [
    {
      $lookup: {
        from: User.collection.name,
        localField,
        foreignField: '_id',

        pipeline: [
          { $match: { role } },
          {
            $project: {
              _id: 1,
              name: 1,
              photo: smallPhoto('$pictureUrl'),

              ...(role === USER_ROLES.CLIENT
                ? { isDefaultPharmacyClient: 1 }
                : {}),

              ...profileMatch(profileSearch, ['$email', '$phone', '$address']),
            },
          },
        ],
        as: 'current',
      },
    },
    { $set: { current: { $arrayElemAt: ['$current', 0] } } },
  ];
}

//===============================================================

function lookupPharmacy(
  localField: string,
  as: string,
  ownerId?: string,
  profileSearch?: RegExp
): PipelineStage[] {
  return [
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField,
        foreignField: '_id',

        pipeline: [
          ...(ownerId
            ? [{ $match: { ownerId: new Types.ObjectId(ownerId) } }]
            : []),

          {
            $project: {
              _id: 1,
              ownerId: 1,
              name: 1,
              photo: smallPhoto('$imageUrl'),

              ...profileMatch(profileSearch, [
                '$email',
                '$phone',
                '$location.address',
                '$location.settlement',
                '$location.region',
              ]),
            },
          },
        ],
        as,
      },
    },
    { $set: { [as]: { $arrayElemAt: [`$${as}`, 0] } } },
  ];
}

//===============================================================

function ownerStages(profileSearch: RegExp | undefined): PipelineStage[] {
  return [
    { $group: { _id: '$pharmacyId' } },

    ...lookupPharmacy('_id', 'pharmacy'),

    // The Order has no owner snapshot. A deleted pharmacy or a missing owner
    // must not generate a fictional/directory option.
    { $match: { 'pharmacy.ownerId': { $type: 'objectId' } } },
    { $group: { _id: '$pharmacy.ownerId' } },

    ...lookupUser(USER_ROLES.PHARMACY, '_id', profileSearch),

    { $match: { 'current._id': { $exists: true } } },
    {
      $set: {
        label: preferredText(['$current.name'], 'Pharmacy owner'),
        photoUrl: '$current.photo',
      },
    },
  ];
}

//===============================================================

function pharmacyStages(
  ownerId: string,
  search: RegExp | undefined,
  profileSearch: RegExp | undefined
): PipelineStage[] {
  return [
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: '$pharmacyId',
        snapshotName: { $first: '$pharmacySnapshot.name' },
        snapshotPhoto: { $first: smallPhoto('$pharmacySnapshot.imageUrl') },

        ...historyMatch(search, [
          '$pharmacySnapshot.name',

          ...(profileSearch
            ? [
                '$pharmacySnapshot.email',
                '$pharmacySnapshot.phone',
                '$pharmacySnapshot.location.address',
                '$pharmacySnapshot.location.settlement',
                '$pharmacySnapshot.location.region',
                '$pharmacySnapshot.address',
                '$pharmacySnapshot.city',
              ]
            : []),
        ]),
      },
    },

    ...lookupPharmacy('_id', 'current', ownerId, profileSearch),

    // A pharmacy selector always depends on a real owner. Deleted pharmacies
    // have no provable current ownership; their Orders remain in global history.
    { $match: { 'current._id': { $exists: true } } },
    {
      $set: {
        label: preferredText(['$snapshotName', '$current.name'], 'Pharmacy'),
        photoUrl: preferredText(['$snapshotPhoto', '$current.photo'], null),
      },
    },
  ];
}

//===============================================================

function clientStages(
  search: RegExp | undefined,
  profileSearch: RegExp | undefined
): PipelineStage[] {
  return [
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: '$userId',
        snapshotName: { $first: '$clientSnapshot.name' },
        snapshotPhoto: { $first: smallPhoto('$clientSnapshot.pictureUrl') },
        snapshotWalkIn: { $first: '$clientSnapshot.isDefaultPharmacyClient' },
        snapshotPharmacyName: { $first: '$pharmacySnapshot.name' },

        snapshotPharmacyPhoto: {
          $first: smallPhoto('$pharmacySnapshot.imageUrl'),
        },

        orderPharmacyId: { $first: '$pharmacyId' },

        ...historyMatch(search, [
          '$clientSnapshot.name',

          ...(profileSearch
            ? [
                '$clientSnapshot.email',
                '$clientSnapshot.phone',
                '$clientSnapshot.address',
                '$delivery.details.recipientName',
                '$delivery.details.recipientPhone',
                '$delivery.details.address',
              ]
            : []),
        ]),
      },
    },

    ...lookupUser(USER_ROLES.CLIENT, '_id', profileSearch),

    {
      $set: {
        walkIn: {
          $ifNull: [
            '$snapshotWalkIn',
            { $ifNull: ['$current.isDefaultPharmacyClient', false] },
          ],
        },
      },
    },
    // Only look up the actual latest scoped Order pharmacy and only for
    // Walk-in labels/photos; never an unrelated current client pharmacy.
    {
      $set: {
        walkInPharmacyId: { $cond: ['$walkIn', '$orderPharmacyId', null] },
      },
    },

    ...lookupPharmacy('walkInPharmacyId', 'walkInPharmacy'),

    {
      $set: {
        walkInPharmacyName: preferredText(
          ['$snapshotPharmacyName', '$walkInPharmacy.name'],
          ''
        ),
      },
    },
    {
      $set: {
        label: {
          $cond: [
            '$walkIn',
            {
              $cond: [
                { $ne: ['$walkInPharmacyName', ''] },
                { $concat: ['Walk-in client (', '$walkInPharmacyName', ')'] },
                'Walk-in client',
              ],
            },

            preferredText(['$snapshotName', '$current.name'], 'Client'),
          ],
        },

        photoUrl: {
          $cond: [
            '$walkIn',

            preferredText(
              ['$snapshotPharmacyPhoto', '$walkInPharmacy.photo'],
              null
            ),

            preferredText(['$snapshotPhoto', '$current.photo'], null),
          ],
        },
      },
    },
  ];
}

//===============================================================

function entitySearch(
  pattern: RegExp,
  search: string,
  maySearchCurrentProfile: boolean
): PipelineStage.Match {
  return {
    $match: {
      $or: [
        { label: pattern },
        { 'current.name': pattern },
        { snapshotName: pattern },
        { matchesHistory: 1 },

        ...(/^[0-9a-f]+$/i.test(search)
          ? [
              {
                $expr: {
                  $regexMatch: { input: { $toString: '$_id' }, regex: pattern },
                },
              },
            ]
          : []),

        ...(maySearchCurrentProfile
          ? [{ 'current.matchesProfile': true }]
          : []),
      ],
    },
  };
}

//===============================================================

export function buildAdminOrderOptionCandidates(
  kind: AdminOrderOptionKind,
  match: OrderMatch,
  ownerId: string | undefined,
  search: string | undefined,
  maySearchCurrentProfile: boolean,
  selectedId?: string
): PipelineStage[] {
  // selectedId narrows the SAME dependency scope; it is not an access grant.
  // Early candidate restriction for direct Order/user/pharmacy IDs; owner
  // identity can only be matched after the actual pharmacy -> owner relation.
  const selectedKey =
    kind === 'order'
      ? '_id'
      : kind === 'client'
        ? 'userId'
        : kind === 'pharmacy'
          ? 'pharmacyId'
          : undefined;

  const scopedMatch =
    selectedId && selectedKey
      ? { $and: [match, { [selectedKey]: new Types.ObjectId(selectedId) }] }
      : match;

  const stages: PipelineStage[] = [{ $match: scopedMatch }];
  const pattern = search ? createSafeRegExp(search) : undefined;
  const profileSearch = maySearchCurrentProfile ? pattern : undefined;

  switch (kind) {
    case 'order':
      if (pattern)
        stages.push({
          $match: { $or: [{ orderNumber: pattern }, { comment: pattern }] },
        });

      stages.push({
        $project: { _id: 1, label: '$orderNumber', createdAt: 1 },
      });

      return stages;
    case 'owner':
      stages.push(...ownerStages(profileSearch));

      if (selectedId)
        stages.push({ $match: { _id: new Types.ObjectId(selectedId) } });
      break;
    case 'pharmacy':
      // The strict scope resolver requires a selected/fixed owner.
      // A missing owner is never an unfiltered pharmacy query.
      if (!ownerId)
        throw new Error('Missing owner for Admin Order pharmacy options.');

      stages.push(...pharmacyStages(ownerId, pattern, profileSearch));
      break;
    case 'client':
      stages.push(...clientStages(pattern, profileSearch));
      break;
  }

  if (pattern && search)
    stages.push(entitySearch(pattern, search, maySearchCurrentProfile));

  return stages;
}

//===============================================================

export const adminOrderOptionProjection: PipelineStage.Project = {
  $project: {
    _id: 0,
    id: { $toString: '$_id' },
    label: 1,
    photoUrl: 1,
  },
};

//===============================================================

export function buildAdminOrderOptionPage(
  candidates: PipelineStage[],
  kind: AdminOrderOptionKind,
  page: number,
  perPage: number
): PipelineStage[] {
  return [
    ...candidates,

    {
      $facet: {
        items: [
          {
            $sort:
              kind === 'order'
                ? { createdAt: -1, _id: -1 }
                : { label: 1, _id: 1 },
          },

          { $skip: (page - 1) * perPage },
          { $limit: perPage },
          adminOrderOptionProjection,
        ],

        total: [{ $count: 'count' }],
      },
    },
  ];
}
