import assert from 'node:assert/strict';
import test from 'node:test';

import { type AdminAuditListItem } from '@e-pharmacy/validation/audit';

import {
  buildOwnerActivityUrl,
  buildScopedActivityUrl,
  parseScopedActivityUrl,
  parseOwnerActivityUrl,
  DEFAULT_OWNER_ACTIVITY_URL_STATE,
} from '../activity/owner-activity-url';

import { ownerActivityNavigation } from '../activity/owner-activity-navigation';

import * as pharmacyRoutes from './pharmacy-routes';

//===================================================================

const {
  PHARMACY_ROUTES,
  getPharmacyAllProductPath,
  getPharmacyClientPath,
  getPharmacyOrderPath,
  getPharmacyNewOrderPath,
  getPharmacyProductPath,
  getPharmacyRequestPath,
  getOwnedPharmacyPath,
  matchPharmacyRoute,
} = pharmacyRoutes;

//===================================================================

const ENTITY_IDS = {
  order: '507f1f77bcf86cd799439011',
  client: '507f1f77bcf86cd799439012',
  product: '507f1f77bcf86cd799439013',
  allProduct: '507f1f77bcf86cd799439014',
  request: '507f1f77bcf86cd799439015',
} as const;

//===================================================================

test('exposes app-local pharmacy routes', () => {
  assert.deepEqual(PHARMACY_ROUTES, {
    ROOT: '/pharmacy',
    DASHBOARD: '/pharmacy/dashboard',
    ORDERS: '/pharmacy/orders',
    ORDER_NEW: '/pharmacy/orders/new',
    CLIENTS: '/pharmacy/clients',
    PRODUCTS: '/pharmacy/products',
    ALL_PRODUCTS: '/pharmacy/all-products',
    PRODUCT_REQUESTS: '/pharmacy/product-requests',
    PRODUCT_REQUEST_NEW: '/pharmacy/product-requests/new',
    PHARMACIES: '/pharmacy/pharmacies',
    PROFILE: '/pharmacy/profile',
    SETTINGS: '/pharmacy/settings',
    SETTINGS_EMPLOYEES: '/pharmacy/settings/employees',
    SETTINGS_POSITIONS: '/pharmacy/settings/positions',
    SETTINGS_ACTIVITY: '/pharmacy/settings/activity',
  });
});

//===================================================================

test('matches canonical route families without re-parsing section names in layout', () => {
  assert.deepEqual(matchPharmacyRoute('/pharmacy'), {
    family: 'dashboard',
    basePath: PHARMACY_ROUTES.DASHBOARD,
    segments: [],
  });

  assert.deepEqual(
    matchPharmacyRoute(`/pharmacy/dashboard/pharmacy-id-${ENTITY_IDS.order}`),
    {
      family: 'dashboard',
      basePath: PHARMACY_ROUTES.DASHBOARD,
      segments: [`pharmacy-id-${ENTITY_IDS.order}`],
    }
  );

  assert.equal(
    matchPharmacyRoute('/pharmacy/dashboard/pharmacy-id-invalid').family,
    'unknown'
  );

  assert.deepEqual(matchPharmacyRoute('/pharmacy/orders/status-new'), {
    family: 'orders',
    basePath: PHARMACY_ROUTES.ORDERS,
    segments: ['status-new'],
  });

  assert.deepEqual(
    matchPharmacyRoute(`/pharmacy/product-requests/${ENTITY_IDS.request}`),
    {
      family: 'product-requests',
      basePath: PHARMACY_ROUTES.PRODUCT_REQUESTS,
      segments: [ENTITY_IDS.request],
    }
  );

  for (const path of [
    '/pharmacy/settings',
    '/pharmacy/settings/positions/position-pharmacist/per-page-50',
    '/pharmacy/settings/activity/pharmacy-id-507f1f77bcf86cd799439011',
  ]) {
    assert.equal(matchPharmacyRoute(path).family, 'settings');
    assert.equal(matchPharmacyRoute(path).basePath, PHARMACY_ROUTES.SETTINGS);
  }

  assert.equal(
    matchPharmacyRoute('/pharmacy/settings-other').family,
    'unknown'
  );

  assert.deepEqual(matchPharmacyRoute('/pharmacy/unknown'), {
    family: 'unknown',
    basePath: null,
    segments: [],
  });
});

//===================================================================

test('builds dynamic routes only from validated entity IDs', () => {
  assert.equal(
    getPharmacyOrderPath(ENTITY_IDS.order),
    `/pharmacy/orders/details/order-id-${ENTITY_IDS.order}`
  );

  assert.equal(
    getPharmacyClientPath(` ${ENTITY_IDS.client} `),
    `/pharmacy/clients/${ENTITY_IDS.client}`
  );

  assert.equal(
    getPharmacyProductPath(ENTITY_IDS.product),
    `/pharmacy/products/${ENTITY_IDS.product}`
  );

  assert.equal(
    getPharmacyAllProductPath(ENTITY_IDS.allProduct),
    `/pharmacy/all-products/${ENTITY_IDS.allProduct}`
  );

  assert.equal(
    getOwnedPharmacyPath(ENTITY_IDS.request),
    `/pharmacy/pharmacies/${ENTITY_IDS.request}`
  );

  assert.equal(
    getPharmacyRequestPath(ENTITY_IDS.request),
    `/pharmacy/product-requests/${ENTITY_IDS.request}`
  );
});

//===================================================================

test('rejects empty and malformed dynamic route IDs', () => {
  for (const builder of [
    getPharmacyOrderPath,
    getPharmacyNewOrderPath,
    getPharmacyClientPath,
    getPharmacyProductPath,
    getPharmacyAllProductPath,
    getPharmacyRequestPath,
    getOwnedPharmacyPath,
  ]) {
    for (const invalidId of [
      '',
      '   ',
      'client-1',
      'product/1',
      '507f1f77bcf86cd79943901',
      '507f1f77bcf86cd79943901z',
    ]) {
      assert.throws(() => builder(invalidId), TypeError);
    }
  }
});

//===================================================================

test('does not expose a route builder for a missing request edit page', () => {
  assert.equal('getPharmacyRequestEditPath' in pharmacyRoutes, false);
});

//===================================================================

test('new order URL is explicitly bound to the chosen pharmacy', () => {
  assert.equal(
    getPharmacyNewOrderPath(ENTITY_IDS.request),
    `/pharmacy/orders/new/pharmacy-id-${ENTITY_IDS.request}`
  );
});

//===================================================================

// Owner activity retains only supported URL filters and never accepts an owner ID.
test('owner activity filters round-trip without exposing an owner selector', () => {
  const state = {
    ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
    pharmacyId: ENTITY_IDS.request,
    section: 'pharmacies' as const,
    changeType: 'status' as const,
    dateFrom: '2026-11-01',
    dateTo: '2026-11-28',
    actorType: 'employee' as const,
    page: 2,
    perPage: 50 as const,
  };

  const path = buildOwnerActivityUrl(state);

  assert.equal(
    path,
    `/pharmacy/settings/activity/pharmacy-id-${ENTITY_IDS.request}/date-from-2026-11-01/date-to-2026-11-28/change-group-status/changed-by-admin-employee/section-pharmacies/page-2/per-page-50`
  );

  assert.deepEqual(parseOwnerActivityUrl(path.split('/').slice(4)), state);

  assert.deepEqual(
    parseOwnerActivityUrl(
      path
        .replace('changed-by-admin-employee', 'changed-by-employee')
        .split('/')
        .slice(4)
    ),
    state
  );

  const actorState = {
    ...state,
    actorType: 'client' as const,
    employeeUserId: ENTITY_IDS.client,
  };

  const actorPath = buildOwnerActivityUrl(actorState);

  assert.ok(actorPath.includes(`/actor-id-${ENTITY_IDS.client}`));

  assert.deepEqual(
    parseOwnerActivityUrl(actorPath.split('/').slice(4)),
    actorState
  );

  assert.equal(
    parseOwnerActivityUrl(['changed-by-pharmacy-owner']).actorType,
    'pharmacyEmployee'
  );

  const requestBase = `/pharmacy/product-requests/${ENTITY_IDS.request}/activity`;

  for (const action of [
    'productRequest.pharmacyComment.created',
    'productRequest.pharmacyComment.deleted',
  ] as const) {
    const scoped = {
      ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
      actorType: 'employee' as const,
      action,
    };

    const url = buildScopedActivityUrl(scoped, requestBase, 'productRequests');

    assert.ok(url.includes('/changed-by-admin-employee'));

    assert.deepEqual(
      parseScopedActivityUrl(
        url.slice(requestBase.length + 1).split('/'),
        'productRequests'
      ),
      scoped
    );
  }

  assert.equal(
    parseScopedActivityUrl(
      ['change-type-product-request-comment-created'],
      'productRequests'
    ).action,
    ''
  );

  assert.equal(
    buildOwnerActivityUrl(DEFAULT_OWNER_ACTIVITY_URL_STATE),
    PHARMACY_ROUTES.SETTINGS_ACTIVITY
  );

  assert.deepEqual(
    parseOwnerActivityUrl([
      'pharmacy-id-invalid',
      `owner-id-${ENTITY_IDS.client}`,
      'page-0',
    ]),

    DEFAULT_OWNER_ACTIVITY_URL_STATE
  );

  assert.equal(
    buildOwnerActivityUrl({
      ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
      ownerUserId: ENTITY_IDS.client,
    }),

    PHARMACY_ROUTES.SETTINGS_ACTIVITY
  );
});

//===================================================================

test('owner activity links stay within the Pharmacy cabinet and preserve deleted snapshots', () => {
  const item: AdminAuditListItem = {
    id: ENTITY_IDS.order,
    actorUserId: ENTITY_IDS.client,
    actorNameSnapshot: 'Owner',
    action: 'pharmacy.created',
    section: 'pharmacies',
    entityType: 'pharmacy',
    entityId: ENTITY_IDS.request,
    entityLabelSnapshot: 'Example pharmacy',
    changedFields: [],
    requestId: 'request',
    createdAt: '2026-11-28T12:00:00Z',
  };

  assert.equal(
    ownerActivityNavigation.pageLocation(item)?.href,
    getOwnedPharmacyPath(ENTITY_IDS.request)
  );

  assert.equal(
    ownerActivityNavigation.pageLocation({
      ...item,
      action: 'pharmacy.deleted',
    })?.href,
    undefined
  );

  assert.equal(
    ownerActivityNavigation.pageLocation({
      ...item,
      entityType: 'position',
      section: 'positions',
    })?.href,

    PHARMACY_ROUTES.SETTINGS_POSITIONS
  );

  assert.equal(
    ownerActivityNavigation.sectionLocation({
      ...item,
      section: 'pharmacyOwners',
    }).label,
    'Profile'
  );

  assert.equal(
    ownerActivityNavigation.sectionLocation({
      ...item,
      section: 'pharmacyOwners',
    }).href,

    PHARMACY_ROUTES.PROFILE
  );
});

//===================================================================

test('scoped history URL keeps fixed entity, excludes owner/pharmacy selectors, and round-trips filters', () => {
  const orderBase = `${getPharmacyOrderPath(ENTITY_IDS.order)}/history`;

  const state = parseScopedActivityUrl(
    [
      `owner-id-${ENTITY_IDS.client}`,
      `pharmacy-id-${ENTITY_IDS.request}`,
      `employee-id-${ENTITY_IDS.client}`,
      'change-type-order-product-removed',
      'section-orders',
      'date-from-2026-11-01',
      'page-2',
      'per-page-50',
    ],
    'orders'
  );

  assert.equal(state.pharmacyId, '');
  assert.equal(state.ownerUserId, '');
  assert.equal(state.action, 'order.product.removed');

  const canonical = buildScopedActivityUrl(state, orderBase, 'orders');

  assert.equal(
    pharmacyRoutes.getPharmacyOrderTabFromPath(canonical),
    'history'
  );

  assert.deepEqual(
    parseScopedActivityUrl(
      canonical.slice(orderBase.length + 1).split('/'),
      'orders'
    ),
    state
  );

  assert.equal(
    parseScopedActivityUrl(
      ['section-orders', 'change-type-order-status-changed'],
      'pharmacies'
    ).action,
    ''
  );

  assert.equal(
    parseScopedActivityUrl(
      ['section-pharmacies', 'change-group-data'],
      'productRequests'
    ).section,
    ''
  );
});
