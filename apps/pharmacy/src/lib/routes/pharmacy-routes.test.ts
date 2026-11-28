import assert from 'node:assert/strict';
import test from 'node:test';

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
