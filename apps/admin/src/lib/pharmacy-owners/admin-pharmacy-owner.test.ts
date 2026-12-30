import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';
import { ADMIN_ACCOUNT_REACTIVATION_REASONS } from '@e-pharmacy/config/reasons';

import {
  getAdminPharmacyOwnerStatusMutationErrorMessage,
  isAdminPharmacyOwnerReactivationReasonCode,
} from './admin-pharmacy-owner-lifecycle';

import {
  assertAdminPharmacyOwnerEntityId,
  parseAdminPharmacyOwnerDetail,
  parseAdminPharmacyOwnerPharmaciesResponse,
  parseAdminPharmacyOwnerListResponse,
  parseAdminPharmacyOwnerStatusMutationResponse,
} from './admin-pharmacy-owner';

//===================================================================

const OWNER_ID = '64b64b64b64b64b64b64b64b';

//===================================================================

test('parses owner list/detail/status network contracts fail-closed', () => {
  const list = parseAdminPharmacyOwnerListResponse({
    items: [
      {
        id: OWNER_ID,
        name: 'Natalia Owner',
        email: 'owner@example.com',
        phone: '+380000000000',
        status: 'new',
        registeredAt: '2026-10-01T10:00:00.000Z',
        operatingPharmaciesCount: 1,
        nonWorkingPharmaciesCount: 2,
      },
    ],

    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
  });

  assert.equal(list.items[0]?.status, 'new');

  const detail = parseAdminPharmacyOwnerDetail({
    id: OWNER_ID,
    name: 'Natalia Owner',
    email: 'owner@example.com',
    phone: '+380000000000',
    status: 'active',

    statusActivity: {
      created: false,
      before: 'blocked',
      after: 'active',
      actorName: 'Recorded admin',
      reason: 'issue_resolved: Review completed.',
      createdAt: '2026-10-03T10:00:00.000Z',
    },

    registeredAt: '2026-10-01T10:00:00.000Z',
    lastPersonalDataUpdateAt: '2026-10-02T10:00:00.000Z',

    overviewStatistics: {
      pharmacies: 3,
      clients: 5,
      orders: { count: 4, amount: 123.45 },
      products: 7,
      productRequests: 6,
    },

    tabCounts: {
      pharmacies: 3,
      documents: 4,
      comments: 7,
    },
  });

  assert.deepEqual(detail.statusActivity, {
    created: false,
    before: 'blocked',
    after: 'active',
    actorName: 'Recorded admin',
    reason: 'issue_resolved: Review completed.',
    createdAt: '2026-10-03T10:00:00.000Z',
  });

  assert.equal(
    parseAdminPharmacyOwnerDetail({
      ...detail,
      status: 'new',
      statusActivity: null,
    }).statusActivity,
    null
  );

  const creationActivity = {
    created: true,
    before: null,
    after: 'new',
    actorName: 'Recorded owner',
    reason: null,
    createdAt: '2026-10-01T10:00:03.000Z',
  };

  assert.deepEqual(
    parseAdminPharmacyOwnerDetail({
      ...detail,
      status: 'new',
      statusActivity: creationActivity,
    }).statusActivity,

    creationActivity
  );

  for (const statusActivity of [
    { ...creationActivity, created: false },
    { ...creationActivity, before: 'blocked' },
    { ...creationActivity, after: 'active' },
  ]) {
    assert.throws(() =>
      parseAdminPharmacyOwnerDetail({
        ...detail,
        status: 'new',
        statusActivity,
      })
    );
  }

  assert.throws(() =>
    parseAdminPharmacyOwnerDetail({
      ...detail,
      statusActivity: creationActivity,
    })
  );

  const incomplete = parseAdminPharmacyOwnerDetail({
    ...detail,

    statusActivity: {
      ...detail.statusActivity,
      before: null,
      actorName: null,
      reason: null,
    },
  });

  assert.equal(incomplete.statusActivity?.before, null);
  assert.equal(incomplete.statusActivity?.actorName, null);
  assert.equal(incomplete.statusActivity?.reason, null);

  for (const statusActivity of [
    undefined,
    { ...detail.statusActivity, created: undefined },
    { ...detail.statusActivity, created: true },
    { ...detail.statusActivity, after: 'blocked' },
    { ...detail.statusActivity, before: 'active' },
    { ...detail.statusActivity, createdAt: 'not-a-date' },
    { ...detail.statusActivity, actorName: 123 },
    { ...detail.statusActivity, reason: {} },
  ]) {
    assert.throws(() =>
      parseAdminPharmacyOwnerDetail({ ...detail, statusActivity })
    );
  }

  assert.deepEqual(detail.overviewStatistics, {
    pharmacies: 3,
    clients: 5,
    orders: { count: 4, amount: 123.45 },
    products: 7,
    productRequests: 6,
  });

  const limited = parseAdminPharmacyOwnerDetail({
    ...detail,
    overviewStatistics: { products: 0 },
    tabCounts: { documents: 4, comments: 7 },
  });

  assert.deepEqual(limited.overviewStatistics, { products: 0 });
  assert.ok(!('pharmacies' in limited.tabCounts));

  assert.throws(() =>
    parseAdminPharmacyOwnerDetail({ ...detail, overviewStatistics: undefined })
  );

  assert.throws(() =>
    parseAdminPharmacyOwnerDetail({
      ...detail,

      overviewStatistics: {
        ...detail.overviewStatistics,
        orders: { count: 1, amount: -1 },
      },
    })
  );

  assert.throws(() =>
    parseAdminPharmacyOwnerDetail({
      ...detail,
      overviewStatistics: { ...detail.overviewStatistics, clients: null },
    })
  );

  assert.deepEqual(detail.tabCounts, {
    pharmacies: 3,
    documents: 4,
    comments: 7,
  });

  assert.throws(() =>
    parseAdminPharmacyOwnerDetail({
      id: OWNER_ID,
      name: 'Natalia Owner',
      email: 'owner@example.com',
      phone: '+380000000000',
      status: 'active',
      statusActivity: null,
      registeredAt: '2026-10-01T10:00:00.000Z',
      lastPersonalDataUpdateAt: '2026-10-02T10:00:00.000Z',
      overviewStatistics: { pharmacies: 3 },
      tabCounts: { pharmacies: 2, documents: 4, comments: 7 },
    })
  );

  const linked = {
    items: [],
    page: 1,
    perPage: 20,
    total: 0,
    totalPages: 0,

    statistics: {
      all: 3,
      new: 0,
      onVerification: 1,
      onModeration: 0,
      onReactivation: 0,
      active: 2,
      blocked: 0,
    },
  };

  assert.deepEqual(
    parseAdminPharmacyOwnerPharmaciesResponse(linked).statistics,
    linked.statistics
  );

  assert.throws(() =>
    parseAdminPharmacyOwnerPharmaciesResponse({
      ...linked,
      statistics: { ...linked.statistics, all: 2 },
    })
  );

  const mutation = parseAdminPharmacyOwnerStatusMutationResponse({
    owner: {
      ownerId: OWNER_ID,
      status: 'blocked',
      blockedPharmacies: 2,
    },
  });

  assert.equal(mutation.owner.blockedPharmacies, 2);

  assert.throws(() =>
    parseAdminPharmacyOwnerListResponse({
      items: [],
      page: 1,
      perPage: 20,
      total: 21,
      totalPages: 1,
    })
  );

  assert.throws(() =>
    parseAdminPharmacyOwnerStatusMutationResponse({
      owner: { ownerId: OWNER_ID, status: 'new', blockedPharmacies: 0 },
    })
  );
});

//===================================================================

test('rejects malformed entity ids before browser requests are built', () => {
  assert.equal(assertAdminPharmacyOwnerEntityId(OWNER_ID), OWNER_ID);
  assert.throws(() => assertAdminPharmacyOwnerEntityId('not-an-id'));
});

//===================================================================

test('owner lifecycle reason options and server error feedback are specific to the operation', () => {
  const expectedCodes = [
    'issue_resolved',
    'verification_completed',
    'restriction_reviewed',
    'other',
  ];

  assert.deepEqual(
    ADMIN_ACCOUNT_REACTIVATION_REASONS.map((option) => option.code),
    expectedCodes
  );

  assert.ok(expectedCodes.every(isAdminPharmacyOwnerReactivationReasonCode));
  assert.equal(isAdminPharmacyOwnerReactivationReasonCode('unknown'), false);

  const message = getAdminPharmacyOwnerStatusMutationErrorMessage;

  const activeOrders = message(
    new ApiError('Conflict', {
      httpStatus: 409,
      backendCode: 'OWNER_HAS_ACTIVE_ORDERS',
    })
  );

  const invalidTransition = message(
    new ApiError('Invalid transition', {
      httpStatus: 400,
      backendCode: 'PHARMACY_OWNER_STATUS_TRANSITION_INVALID',
    })
  );

  const staleConflict = message(new ApiError('Conflict', { httpStatus: 409 }));

  assert.match(activeOrders, /active order/);
  assert.match(invalidTransition, /status has changed/);
  assert.match(staleConflict, /linked resource has changed/);
  assert.doesNotMatch(invalidTransition, /active order/);
  assert.doesNotMatch(staleConflict, /active order/);

  assert.match(
    message(new ApiError('Forbidden', { httpStatus: 403 })),
    /permission/
  );

  assert.match(
    message(new ApiError('Not found', { httpStatus: 404 })),
    /no longer exists/
  );
});
