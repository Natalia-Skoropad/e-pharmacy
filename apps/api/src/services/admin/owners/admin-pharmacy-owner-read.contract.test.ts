import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { Types } from 'mongoose';

import { PHARMACY_STATUSES } from '../../../constants/auth/auth';

import {
  adminPharmacyOwnerActivityQuerySchema,
  adminPharmacyOwnerLinkedPharmacyLocationsQuerySchema,
  adminPharmacyOwnerLinkedPharmacyOptionsQuerySchema,
  adminPharmacyOwnerListQuerySchema,
  adminPharmacyOwnerOptionsQuerySchema,
  adminPharmacyOwnerParamsSchema,
  adminPharmacyOwnerPharmaciesQuerySchema,
} from '../../../schemas/admin/owners/admin-pharmacy-owner.schema';

import {
  buildOwnerMatch,
  buildPharmacyMatch,
  OPERATING_PHARMACY_STATUSES,
  NON_WORKING_PHARMACY_STATUSES,
} from './admin-pharmacy-owner-filters';

//===================================================================

function read(relativePath: string): string {
  return readFileSync(resolve(__dirname, relativePath), 'utf8');
}

//===================================================================

test('pharmacy-owner read routes are view-permission protected and expose the owner read endpoints', () => {
  const routes = read('../../../routes/admin/admin.routes.ts');

  for (const route of [
    '/pharmacy-owners',
    '/pharmacy-owners/summary',
    '/pharmacy-owners/options',
    '/pharmacy-owners/:ownerId',
    '/pharmacy-owners/:ownerId/pharmacies',
    '/pharmacy-owners/:ownerId/pharmacies/options',
    '/pharmacy-owners/:ownerId/pharmacies/locations',
    '/pharmacy-owners/:ownerId/activity',
    '/pharmacy-owners/:ownerId/activity/actors',
    '/pharmacy-owners/:ownerId/activity/:auditLogId',
    '/pharmacy-owners/:ownerId/sessions',
    '/pharmacy-owners/:ownerId/sales-statistics',
  ]) {
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    assert.match(
      routes,
      new RegExp(
        `adminRoutes\\.get\\(\\s*['"]${escaped}['"]\\s*,\\s*requireAdminPermission\\(ADMIN_PERMISSIONS\\.pharmacyOwners\\.view\\)`
      )
    );
  }

  assert.doesNotMatch(
    routes,
    /adminRoutes\.post\(\s*['"]\/pharmacy-owners['"]/
  );
});

//===================================================================

test('shared Pharmacy Owners read contracts are exported from the admin types entrypoint', () => {
  const contracts = read(
    '../../../../../../packages/types/src/admin/pharmacy-owner.ts'
  );

  const index = read('../../../../../../packages/types/src/admin/index.ts');

  for (const typeName of [
    'AdminPharmacyOwnerListItem',
    'AdminPharmacyOwnerListResponse',
    'AdminPharmacyOwnerStatistics',
    'AdminPharmacyOwnerOption',
    'AdminPharmacyOwnerDetail',
    'AdminPharmacyOwnerOverviewStatistics',
    'AdminPharmacyOwnerPharmacySummary',
    'AdminPharmacyOwnerPharmaciesResponse',
  ]) {
    assert.match(contracts, new RegExp(`export type ${typeName}\\b`));
  }

  assert.match(index, /export type \* from ['"]\.\/pharmacy-owner['"]/);
});

//===================================================================

test('owner and pharmacy list queries accept supported filters and reject invalid pagination or scope', () => {
  const ownerId = new Types.ObjectId();

  const ownerQuery = adminPharmacyOwnerListQuerySchema.parse({
    search: 'Example owner',
    status: 'active',
    registeredFrom: '2026-12-01',
    registeredTo: '2026-12-15',
    page: '2',
    perPage: '50',
  });

  assert.equal(ownerQuery.search, 'Example owner');
  assert.equal(ownerQuery.status, 'active');
  assert.equal(ownerQuery.registeredFrom, '2026-12-01');
  assert.equal(ownerQuery.registeredTo, '2026-12-15');
  assert.equal(ownerQuery.page, 2);
  assert.equal(ownerQuery.perPage, 50);
  assert.equal(buildOwnerMatch(ownerQuery).role, 'pharmacy');

  const pharmacyQuery = adminPharmacyOwnerPharmaciesQuerySchema.parse({
    search: 'Example pharmacy',
    createdFrom: '2026-12-01',
    createdTo: '2026-12-15',
    status: 'on_reactivation',
    rating: '4-5',
    page: '2',
    perPage: '100',
  });

  assert.equal(pharmacyQuery.search, 'Example pharmacy');
  assert.equal(pharmacyQuery.status, 'on_reactivation');
  assert.equal(pharmacyQuery.createdFrom, '2026-12-01');
  assert.equal(pharmacyQuery.createdTo, '2026-12-15');
  assert.equal(pharmacyQuery.rating, '4-5');
  assert.equal(pharmacyQuery.page, 2);
  assert.equal(pharmacyQuery.perPage, 100);
  assert.deepEqual(buildPharmacyMatch(ownerId, pharmacyQuery).ownerId, ownerId);

  for (const schema of [
    adminPharmacyOwnerListQuerySchema,
    adminPharmacyOwnerPharmaciesQuerySchema,
  ]) {
    assert.equal(schema.safeParse({ page: 0 }).success, false);
    assert.equal(schema.safeParse({ perPage: 25 }).success, false);
    assert.equal(schema.safeParse({ status: 'invalid' }).success, false);
  }

  // The global registry/option endpoints accept an exact owner selection,
  // but an owner-scoped endpoint never accepts a query override of ownerId.
  const pharmacyId = new Types.ObjectId();

  assert.equal(
    adminPharmacyOwnerLinkedPharmacyOptionsQuerySchema.safeParse({
      pharmacyId: String(pharmacyId),
      page: '2',
      limit: '20',
    }).success,
    true
  );

  for (const query of [
    { ownerId: String(ownerId) },
    { pharmacyId: 'invalid' },
    { page: 0 },
  ]) {
    assert.equal(
      adminPharmacyOwnerLinkedPharmacyOptionsQuerySchema.safeParse(query)
        .success,
      false
    );

    assert.equal(
      adminPharmacyOwnerLinkedPharmacyLocationsQuerySchema.safeParse(query)
        .success,
      false
    );
  }

  assert.equal(
    adminPharmacyOwnerLinkedPharmacyLocationsQuerySchema.safeParse({}).success,
    true
  );

  for (const schema of [
    adminPharmacyOwnerListQuerySchema,
    adminPharmacyOwnerOptionsQuerySchema,
  ]) {
    assert.equal(schema.safeParse({ ownerId: 'invalid' }).success, false);

    assert.equal(
      schema.safeParse({ pharmacyId: String(pharmacyId) }).success,
      false
    );

    assert.equal(schema.safeParse({ ownerId: String(ownerId) }).success, true);
  }

  assert.equal(
    adminPharmacyOwnerPharmaciesQuerySchema.safeParse({
      ownerId: String(ownerId),
    }).success,
    false
  );

  assert.equal(
    adminPharmacyOwnerPharmaciesQuerySchema.safeParse({ pharmacyId: 'invalid' })
      .success,
    false
  );

  assert.deepEqual(
    buildOwnerMatch(
      adminPharmacyOwnerListQuerySchema.parse({ ownerId: String(ownerId) })
    ),

    { role: 'pharmacy', _id: ownerId }
  );

  assert.deepEqual(
    buildPharmacyMatch(
      ownerId,

      adminPharmacyOwnerPharmaciesQuerySchema.parse({
        pharmacyId: String(pharmacyId),
      })
    ),

    { ownerId, _id: pharmacyId }
  );

  assert.deepEqual(
    buildPharmacyMatch(
      ownerId,

      adminPharmacyOwnerPharmaciesQuerySchema.parse({
        settlement: 'Nova Odesa',
      })
    ),

    { ownerId }
  );

  const regionSearch = buildPharmacyMatch(
    ownerId,

    adminPharmacyOwnerPharmaciesQuerySchema.parse({
      search: 'Odesa',
      region: 'Odesa Region',
      settlement: 'Nova Odesa',
    })
  );

  assert.ok(Array.isArray(regionSearch.$or));

  assert.ok(
    regionSearch.$or.some(
      (condition) => condition['location.region'] instanceof RegExp
    )
  );

  assert.match('Odesa Region', regionSearch['location.region'] as RegExp);
  assert.match('Nova Odesa', regionSearch['location.settlement'] as RegExp);

  assert.equal(
    adminPharmacyOwnerParamsSchema.safeParse({ ownerId: 'invalid' }).success,
    false
  );

  assert.equal(
    adminPharmacyOwnerParamsSchema.safeParse({ ownerId: ownerId.toHexString() })
      .success,
    true
  );

  const activityQuery = adminPharmacyOwnerActivityQuerySchema.parse({
    page: '2',
    perPage: '50',
    section: 'pharmacyOwners',
    actorUserId: ownerId.toHexString(),
    action: 'pharmacyOwner.profile.updated',
  });

  assert.equal(activityQuery.page, 2);
  assert.equal(activityQuery.perPage, 50);
  assert.equal(activityQuery.actorUserId, ownerId.toHexString());

  for (const query of [
    { scopeEntityId: ownerId.toHexString() },
    { scopeEntityType: 'pharmacyOwner' },
    { ownerUserId: ownerId.toHexString() },
    { orderId: ownerId.toHexString() },
    { section: 'orders' },
    { dateFrom: '2026-12-26', dateTo: '2026-12-25' },
  ])
    assert.equal(
      adminPharmacyOwnerActivityQuerySchema.safeParse(query).success,
      false
    );
});

//===================================================================

test('owner and linked pharmacy lists aggregate scoped metrics without per-item database reads', () => {
  const registry = read('./admin-pharmacy-owner-registry.service.ts');
  const linked = read('./admin-pharmacy-owner-pharmacies.service.ts');

  assert.match(registry, /User\.aggregate<OwnerListAggregateResult>/);
  assert.match(registry, /\$lookup:[\s\S]*?Pharmacy\.collection\.name/);
  assert.match(registry, /\$facet:[\s\S]*?items: itemPipeline/);
  assert.match(linked, /Pharmacy\.aggregate<OwnerPharmaciesAggregateResult>/);
  assert.match(linked, /buildPharmacyMatch\(ownerObjectId, query\)/);
  assert.match(registry, /getBusinessCalendarDate\(earliestOwner\.createdAt\)/);
  assert.doesNotMatch(linked, /User\.findOne\(/);
  assert.doesNotMatch(linked, /earliestCreatedAt/);

  assert.match(
    linked,
    /listAdminPharmacyOptionsService\(\{\s*\.\.\.query,\s*ownerId: ownerObjectId.toHexString\(\)/
  );

  assert.match(
    linked,
    /listAdminPharmacyLocationsService\(ownerObjectId.toHexString\(\)\)/
  );

  assert.match(
    linked,
    /buildPagedPharmacyItemsPipeline\(skip, query\.perPage\)/
  );

  for (const source of [registry, linked]) {
    assert.doesNotMatch(
      source,
      /(?:Pharmacy|User)\.findOne\(\{[\s\S]{0,160}?ownerId/
    );

    assert.doesNotMatch(
      source,
      /(?:for\s*\([^)]*owner|owners\.map\(|\.map\([^)]*=>)[\s\S]{0,350}?(?:Pharmacy|Order|Client)\.(?:find|findOne|count)/
    );
  }
});

//===================================================================

test('owner registration and linked pharmacy dates use Kyiv calendar boundaries', () => {
  const ownerId = new Types.ObjectId();

  for (const [day, start, end] of [
    ['2026-01-12', '2026-01-11T22:00:00.000Z', '2026-01-12T21:59:59.999Z'],
    ['2026-07-12', '2026-07-11T21:00:00.000Z', '2026-07-12T20:59:59.999Z'],
    ['2026-03-29', '2026-03-28T22:00:00.000Z', '2026-03-29T20:59:59.999Z'],
    ['2026-10-25', '2026-10-24T21:00:00.000Z', '2026-10-25T21:59:59.999Z'],
  ]) {
    const owner = buildOwnerMatch(
      adminPharmacyOwnerListQuerySchema.parse({
        registeredFrom: day,
        registeredTo: day,
      })
    );

    const pharmacy = buildPharmacyMatch(
      ownerId,

      adminPharmacyOwnerPharmaciesQuerySchema.parse({
        createdFrom: day,
        createdTo: day,
      })
    );

    const range = { $gte: new Date(start), $lte: new Date(end) };

    assert.deepEqual(owner.createdAt, range);
    assert.equal(owner.role, 'pharmacy');
    assert.deepEqual(pharmacy.createdAt, range);
    assert.deepEqual(pharmacy.ownerId, ownerId);
  }

  const fromOnly = buildOwnerMatch(
    adminPharmacyOwnerListQuerySchema.parse({ registeredFrom: '2026-07-12' })
  );

  assert.deepEqual(fromOnly.createdAt, {
    $gte: new Date('2026-07-11T21:00:00.000Z'),
  });

  const toOnly = buildPharmacyMatch(
    ownerId,
    adminPharmacyOwnerPharmaciesQuerySchema.parse({ createdTo: '2026-07-12' })
  );

  assert.deepEqual(toOnly.createdAt, {
    $lte: new Date('2026-07-12T20:59:59.999Z'),
  });
});

//===================================================================

test('operating and non-working pharmacy definitions match the registry status contract', () => {
  assert.deepEqual(OPERATING_PHARMACY_STATUSES, ['active', 'on_moderation']);

  assert.deepEqual(NON_WORKING_PHARMACY_STATUSES, [
    'new',
    'on_verification',
    'on_reactivation',
    'blocked',
  ]);

  // Every canonical status belongs to exactly one of the two columns.
  const classified = [
    ...OPERATING_PHARMACY_STATUSES,
    ...NON_WORKING_PHARMACY_STATUSES,
  ];

  assert.deepEqual(
    [...classified].sort(),
    Object.values(PHARMACY_STATUSES).sort()
  );
});

//===================================================================

test('linked pharmacy metrics use a single group and count only successful orders', () => {
  const service = read('../../pharmacies/registry/pharmacy-registry-query.ts');

  assert.match(
    service,
    /successfulOrdersCount:\s*\{\s*\$sum:\s*\{\s*\$cond:\s*\[\{ \$eq: \[['"]\$status['"], ['"]successful['"]\] \}, 1, 0\]/
  );

  assert.match(
    service,
    /successfulRevenue:\s*\{\s*\$sum:\s*\{\s*\$cond:\s*\[\{ \$eq: \[['"]\$status['"], ['"]successful['"]\] \}, ['"]\$totalPrice['"], 0\]/
  );

  assert.doesNotMatch(
    service,
    /revenue:\s*\{ \$sum: ['"]\$items\.totalPrice['"] \}/
  );
});

//===================================================================

test('pharmacy list aggregation does not nest $facet inside the pagination $facet', () => {
  const service = read('../../pharmacies/registry/pharmacy-registry-query.ts');

  const sharedPagePipeline = service.slice(
    service.indexOf('export function buildPagedPharmacyItemsPipeline')
  );

  // Both the global registry and owner-linked list call this shared pipeline
  // from within their pagination $facet. MongoDB rejects a nested $facet even
  // when it is hidden inside an order $lookup pipeline.
  assert.doesNotMatch(sharedPagePipeline, /^\s*\$facet\s*:/m);

  assert.match(
    sharedPagePipeline,
    /orderClientIds: \{ \$addToSet: ['"]\$userId['"] \}/
  );

  assert.match(sharedPagePipeline, /localField: ['"]orderClientIds['"]/);
  assert.match(sharedPagePipeline, /foreignField: ['"]_id['"]/);
  assert.match(sharedPagePipeline, /isDefaultPharmacyClient: true/);
  assert.match(sharedPagePipeline, /\$ne: USER_STATUSES\.BLOCKED/);
  assert.match(sharedPagePipeline, /defaultClientPharmacyId/);

  assert.match(
    sharedPagePipeline,
    /\$ifNull: \[['"]\$orderStatistics\.activeOrderClientsCount['"], 0\]/
  );
});

//===================================================================

test('owner linked-pharmacy rating filters have gapless numeric bounds and preserve owner scope', () => {
  const ownerId = new Types.ObjectId();

  for (const [rating, min, max, inclusive] of [
    ['0-0.9', 0, 1, false],
    ['1-1.9', 1, 2, false],
    ['2-2.9', 2, 3, false],
    ['3-3.9', 3, 4, false],
    ['4-5', 4, 5, true],
  ] as const) {
    const query = adminPharmacyOwnerPharmaciesQuerySchema.parse({ rating });
    const match = buildPharmacyMatch(ownerId, query);

    assert.deepEqual(match.ownerId, ownerId);

    assert.deepEqual(match.$expr, {
      $and: [
        { $gte: [{ $ifNull: ['$rating', 0] }, min] },
        { [inclusive ? '$lte' : '$lt']: [{ $ifNull: ['$rating', 0] }, max] },
      ],
    });
  }

  assert.equal(
    adminPharmacyOwnerPharmaciesQuerySchema.safeParse({ rating: '5-6' })
      .success,
    false
  );
});

//===================================================================

test('owner overview uses scoped permission-gated counts and linked pharmacy statistics', () => {
  const service = read('./admin-pharmacy-owner-detail.service.ts');
  const linked = read('./admin-pharmacy-owner-pharmacies.service.ts');

  const controller = read(
    '../../../controllers/admin/admin-owner-read.controller.ts'
  );

  for (const module of [
    'pharmacies',
    'clients',
    'orders',
    'products',
    'productRequests',
  ]) {
    assert.ok(
      service.includes(
        `hasAdminPermission(authorization, ADMIN_PERMISSIONS.${module}.view)`
      )
    );
  }

  assert.match(service, /Pharmacy\.countDocuments\(\{ ownerId:/);
  assert.match(service, /countAdminOwnerClientsService\(ownerId\)/);

  assert.match(
    service,
    /buildAdminOrderStatisticsPipeline\(\{ \.\.\.datesMatch, status: 'successful' \}\)/
  );

  assert.match(service, /getAdminProductStatisticsService\(\{ ownerId \}\)/);
  assert.match(service, /getAdminProductRequestStatisticsService\(ownerId\)/);
  assert.doesNotMatch(service, /pharmacyStatistics/);

  assert.match(
    controller,
    /getAdminPharmacyOwnerDetailService\([\s\S]*?req\.adminAuthorization/
  );

  assert.match(linked, /\$match: scope/);
  assert.match(linked, /statistics: buildAdminPharmacyStatisticsStages\(\)/);
  assert.match(linked, /items: \[\s*\{ \$match: match \}/);
});

//===================================================================

test('linked pharmacy admin read model exposes canonical location instead of address/city aliases', () => {
  const service = read('./admin-pharmacy-owner-pharmacies.service.ts');
  const pipeline = read('../../pharmacies/registry/pharmacy-registry-query.ts');

  const contracts = read(
    '../../../../../../packages/types/src/admin/pharmacy-owner.ts'
  );

  assert.match(contracts, /location\?: PharmacyLocationDraft/);
  assert.doesNotMatch(contracts, /\bcity\?: string/);

  assert.match(
    pipeline,
    /location: \{ \$ifNull: \[['"]\$location['"], null\] \}/
  );

  assert.match(
    service,
    /pharmacy\.location \? \{ location: pharmacy\.location \} : \{\}/
  );

  assert.doesNotMatch(
    service,
    /city: \{ \$ifNull: \[['"]\$location\.settlement/
  );
});

//===================================================================

test('owner activity reuses canonical audit logs with the selected owner entity scope', () => {
  const service = read('./admin-pharmacy-owner-activity.service.ts');

  assert.match(
    service,
    /listAdminAuditLogsService\(\s*\{ page, perPage, dateFrom, dateTo, action, actorUserId, actorType \},\s*\{ ownerId \},\s*false,\s*false\s*\)/
  );
});

//===================================================================

test('owner detail bootstrap returns tab counts without loading tab lists', () => {
  const service = read('./admin-pharmacy-owner-detail.service.ts');

  const contracts = read(
    '../../../../../../packages/types/src/admin/pharmacy-owner.ts'
  );

  assert.match(
    contracts,
    /tabCounts:\s*Readonly<\{[\s\S]*?pharmacies\?: number;[\s\S]*?documents: number;[\s\S]*?comments: number;/
  );

  assert.match(
    service,
    /getAdminPharmacyOwnerDetailService[\s\S]*?PharmacyOwnerDocument\.collection\.name[\s\S]*?PharmacyOwnerAdminComment\.collection\.name[\s\S]*?tabCounts/
  );

  assert.match(service, /pharmacies: overviewStatistics\.pharmacies/);

  assert.match(
    service,
    /documents:[\s\S]*?\$arrayElemAt: \[['"]\$documentCount\.count['"], 0\]/
  );

  assert.match(
    service,
    /comments:[\s\S]*?\$arrayElemAt: \[['"]\$commentCount\.count['"], 0\]/
  );
});

//===================================================================

test('owner detail derives the last personal-data change from owner profile/photo audit rather than account status updates', () => {
  const service = read('./admin-pharmacy-owner-detail.service.ts');

  assert.match(
    service,
    /getAdminPharmacyOwnerDetailService[\s\S]*?AdminAuditLog\.collection\.name[\s\S]*?PHARMACY_OWNER_ACCOUNT_CREATED[\s\S]*?PHARMACY_OWNER_PROFILE_UPDATED[\s\S]*?PHARMACY_OWNER_PHOTO_UPDATED/
  );

  const detailSection = service.slice(
    service.indexOf('export async function getAdminPharmacyOwnerDetailService'),
    service.length
  );

  assert.doesNotMatch(
    detailSection,
    /lastPersonalDataUpdateAt:\s*['"]\$updatedAt['"]/
  );
});

//===================================================================

test('owner sales and sessions preserve access and privacy', () => {
  const sales = read('admin-pharmacy-owner-sales.service.ts');
  const sessions = read('admin-pharmacy-owner-sessions.service.ts');

  assert.match(sales, /Pharmacy\.find\(\{ ownerId: ownerObjectId \}\)/);
  assert.match(sales, /getOrderSalesStatisticsForPharmaciesService/);

  assert.match(
    sales,
    /query\.pharmacyId && !pharmacyIds\.includes\(query\.pharmacyId\)/
  );

  assert.match(
    sales,
    /query\.pharmacyId \? \[query\.pharmacyId\] : pharmacyIds/
  );

  assert.match(sessions, /roleAtLogin: USER_ROLES\.PHARMACY/);
  assert.match(sessions, /\.limit\(200\)/);

  assert.doesNotMatch(
    sessions,
    /(?:refreshTokenHash|accessTokenHash|passwordHash)/
  );
});
