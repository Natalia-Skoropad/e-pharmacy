import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getPharmacyIdFromDetailPath,
  isLegacyOperationalPharmacyPath,
  isOwnerClientsListPath,
  isOwnerOrdersListPath,
  isOwnerOrderDetailPath,
  isOwnerClientDetailPath,
  isOwnerProductDetailPath,
  isOperationalPharmacyPath,
  isOwnerSettingsPath,
  readExplicitPharmacySelection,
  setAuthorizedPharmacySelection,
  getAuthorizedPharmacySelection,
  withSelectedPharmacyQuery,
  resolveSelectedPharmacyId,
} from './selected-pharmacy-scope';

//===================================================================

const A = '507f1f77bcf86cd799439011';
const B = '507f191e810c19729de860ea';

//===================================================================

// An exact pharmacy ID in the detail URL is authoritative even when another
// pharmacy is selected in a stale legacy query string.
test('detail tabs use the exact pharmacy from their canonical URL', () => {
  const pathname = `/pharmacy/pharmacies/${B}/orders`;

  assert.equal(getPharmacyIdFromDetailPath(pathname), B);

  assert.deepEqual(readExplicitPharmacySelection(pathname, `pharmacyId=${A}`), {
    id: B,
    invalid: false,
  });

  for (const tab of ['orders', 'clients', 'products']) {
    assert.equal(
      isOperationalPharmacyPath(`/pharmacy/pharmacies/${B}/${tab}`),
      true
    );
  }

  assert.equal(
    isOperationalPharmacyPath(`/pharmacy/pharmacies/${B}/payment`),
    false
  );

  assert.equal(
    isOperationalPharmacyPath(`/pharmacy/pharmacies/${B}/product-requests`),
    false
  );
});

//===================================================================

test('legacy operational routes retain explicit pharmacy selection in the query', () => {
  for (const path of [
    '/pharmacy/dashboard',
    `/pharmacy/dashboard/pharmacy-id-${A}`,
    '/pharmacy/product-requests',
    '/pharmacy/settings/positions',
    `/pharmacy/settings/activity/pharmacy-id-${A}`,
  ]) {
    assert.equal(isLegacyOperationalPharmacyPath(path), false);
    assert.equal(isOperationalPharmacyPath(path), false);
  }

  assert.deepEqual(
    readExplicitPharmacySelection('/pharmacy/dashboard', `pharmacyId=${B}`),
    { id: null, invalid: false }
  );

  assert.deepEqual(
    readExplicitPharmacySelection(
      `/pharmacy/dashboard/pharmacy-id-${A}`,
      `pharmacyId=${B}`
    ),
    { id: null, invalid: false }
  );

  // All products is an owner-wide Admin catalog, not a selected-pharmacy view.
  assert.equal(
    isLegacyOperationalPharmacyPath('/pharmacy/all-products'),
    false
  );

  assert.equal(isOwnerOrdersListPath('/pharmacy/orders'), true);
  assert.equal(isLegacyOperationalPharmacyPath('/pharmacy/orders'), false);

  assert.equal(
    isOwnerOrdersListPath(
      `/pharmacy/orders/pharmacy-id-${A}/status-new/page-2`
    ),
    true
  );

  assert.equal(isLegacyOperationalPharmacyPath('/pharmacy/orders/new'), true);
  assert.equal(isLegacyOperationalPharmacyPath('/pharmacy/products'), false);

  assert.equal(
    isLegacyOperationalPharmacyPath('/pharmacy/products/per-page-50'),
    false
  );

  assert.equal(
    isLegacyOperationalPharmacyPath('/pharmacy/products/page-2'),
    false
  );

  assert.equal(isLegacyOperationalPharmacyPath('/pharmacy/profile'), false);
  assert.equal(isLegacyOperationalPharmacyPath('/pharmacy/pharmacies'), false);

  assert.equal(
    withSelectedPharmacyQuery('/pharmacy/orders', 'page=2&status=new', B),
    `/pharmacy/orders?page=2&status=new&pharmacyId=${B}`
  );
});

//===================================================================

test('invalid, duplicate and missing URL selections are distinct', () => {
  assert.deepEqual(readExplicitPharmacySelection('/pharmacy/orders', ''), {
    id: null,
    invalid: false,
  });

  assert.deepEqual(
    readExplicitPharmacySelection('/pharmacy/orders', `pharmacyId=${A}`),
    {
      id: A,
      invalid: false,
    }
  );

  assert.deepEqual(
    readExplicitPharmacySelection('/pharmacy/orders', 'pharmacyId=bad'),
    {
      id: null,
      invalid: true,
    }
  );

  assert.deepEqual(
    readExplicitPharmacySelection(
      '/pharmacy/orders',
      `pharmacyId=${A}&pharmacyId=${B}`
    ),
    {
      id: null,
      invalid: true,
    }
  );

  assert.throws(() => withSelectedPharmacyQuery('/pharmacy/orders', '', 'bad'));
});

//===================================================================

test('operational header selection is normalized and cannot retain an invalid ID', () => {
  setAuthorizedPharmacySelection(A.toUpperCase());
  assert.equal(getAuthorizedPharmacySelection(), A);
  setAuthorizedPharmacySelection('not-an-object-id');
  assert.equal(getAuthorizedPharmacySelection(), null);
  setAuthorizedPharmacySelection(B);
  assert.equal(getAuthorizedPharmacySelection(), B);
  setAuthorizedPharmacySelection(null);
  assert.equal(getAuthorizedPharmacySelection(), null);
});

//===================================================================

test('one membership defaults safely, two require a choice, and an explicit denial cannot fall back', () => {
  const members = [{ id: A }, { id: B }];
  const absent = { id: null, invalid: false };

  assert.equal(
    resolveSelectedPharmacyId({
      explicit: absent,
      preferredId: null,
      memberships: [members[0]!],
    }),
    A
  );

  assert.equal(
    resolveSelectedPharmacyId({
      explicit: absent,
      preferredId: null,
      memberships: members,
    }),
    null
  );

  assert.equal(
    resolveSelectedPharmacyId({
      explicit: absent,
      preferredId: B,
      memberships: members,
    }),
    B
  );

  assert.equal(
    resolveSelectedPharmacyId({
      explicit: { id: A, invalid: false },
      preferredId: B,
      memberships: members,
    }),
    A
  );

  assert.equal(
    resolveSelectedPharmacyId({
      explicit: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', invalid: false },
      preferredId: B,
      memberships: members,
    }),
    null
  );

  assert.equal(
    resolveSelectedPharmacyId({
      explicit: { id: null, invalid: true },
      preferredId: B,
      memberships: members,
    }),
    null
  );
});

//===================================================================

// Owner registry URLs do not carry the selected pharmacy; detail URLs do.
test('owner Clients list is not a selected-pharmacy operational route', () => {
  assert.equal(isOwnerClientsListPath('/pharmacy/clients'), true);
  assert.equal(isOwnerClientsListPath(`/pharmacy/clients/pharmacy-${A}`), true);
  assert.equal(isLegacyOperationalPharmacyPath('/pharmacy/clients'), false);

  assert.equal(
    isOperationalPharmacyPath(`/pharmacy/clients/pharmacy-${A}`),
    false
  );

  assert.equal(isOwnerClientsListPath(`/pharmacy/clients/${A}`), false);

  // A client card is owner-wide and must not inherit current-pharmacy selection.
  assert.equal(isOwnerClientDetailPath(`/pharmacy/clients/${A}`), true);

  assert.equal(
    isLegacyOperationalPharmacyPath(`/pharmacy/clients/${A}`),
    false
  );
});

//===================================================================

test('client pharmacy path filters remain account-wide and do not trigger pharmacy selection', () => {
  const base = `/pharmacy/clients/${A}/pharmacies`;

  for (const path of [
    base,
    `${base}/pharmacy-id-${B}`,
    `${base}/status-new`,
    `${base}/per-page-50`,
    `${base}/page-2`,
    `${base}/date-from-2026-11-03/date-to-2026-11-06`,
    `${base}/region-odesa/status-active/per-page-50`,
  ]) {
    assert.equal(isOwnerClientDetailPath(path), true, path);
    assert.equal(isLegacyOperationalPharmacyPath(path), false, path);
    assert.equal(isOperationalPharmacyPath(path), false, path);
  }

  for (const path of [
    `${base}/unknown-path`,
    `${base}/status-new/status-active`,
    `${base}/pharmacy-id-not-an-id`,
    `/pharmacy/clients/not-a-client/pharmacies/status-new`,
  ]) {
    assert.equal(isOwnerClientDetailPath(path), false, path);
    assert.equal(isLegacyOperationalPharmacyPath(path), true, path);
  }
});

//===================================================================

test('sales chart filters remain owner-scoped without selected pharmacy', () => {
  const client =
    '/pharmacy/clients/6a311d5386d9f5e0be7d19ba/details/year-2026/month-06';

  const product =
    '/pharmacy/products/6ac75e1417684f6f914a4d59/statistics/pharmacy-id-6ac75e170642845c5d27fd6c/year-2026/month-06';

  assert.equal(isOwnerClientDetailPath(client), true);
  assert.equal(isLegacyOperationalPharmacyPath(client), false);
  assert.equal(isOwnerProductDetailPath(product), true);
  assert.equal(isLegacyOperationalPharmacyPath(product), false);

  assert.equal(
    isOwnerClientDetailPath(client.replace('month-06', 'month-99')),
    false
  );

  assert.equal(isOwnerProductDetailPath(`${product}/unknown-filter`), false);
});

//===================================================================

test('canonical stock-movement URL filters remain owner-scoped without global pharmacy selection', () => {
  const product = '6ac75e1417684f6f914a4d59';
  const pharmacy = '6ac75e170642845c5d27fd6c';
  const base = `/pharmacy/products/${product}/stock-movement`;

  for (const path of [
    base,
    `${base}/pharmacy-id-${pharmacy}`,
    `${base}/pharmacy-id-${pharmacy}/order-id-${A}`,
    `${base}/pharmacy-id-${pharmacy}/event-reserve/status-successful/per-page-50/page-2`,
    `${base}/pharmacy-id-${pharmacy}/date-from-2026-11-01/date-to-2026-11-09`,
  ]) {
    assert.equal(isOwnerProductDetailPath(path), true, path);
    assert.equal(isLegacyOperationalPharmacyPath(path), false, path);
    assert.equal(isOperationalPharmacyPath(path), false, path);
  }

  for (const path of [
    `${base}/event-reserve`, // Filters require the pharmacy segment.
    `${base}/pharmacy-id-${pharmacy}/event-invalid`,
    `${base}/pharmacy-id-${pharmacy}/event-reserve/event-release`,
    `${base}/pharmacy-id-${pharmacy}/page-0`,
    `${base}/pharmacy-id-${pharmacy}/unknown-filter`,
    `${base}/per-page-50/pharmacy-id-${pharmacy}`, // Wrong canonical order.
  ]) {
    assert.equal(isOwnerProductDetailPath(path), false, path);
    assert.equal(isLegacyOperationalPharmacyPath(path), true, path);
  }
});

//===================================================================

test('related product orders remain owner-scoped with canonical nested filters', () => {
  for (const segments of [
    'status-new',
    `client-id-${B}`,
    `order-id-${B}`,
    'date-from-2026-07-13/date-to-2026-07-16',
    'per-page-50',
    'page-2',
    `pharmacy-id-${B}/status-in-progress`,
  ]) {
    const pathname = `/pharmacy/products/${A}/related-orders/${segments}`;

    assert.equal(isOwnerProductDetailPath(pathname), true, pathname);
    assert.equal(isOperationalPharmacyPath(pathname), false, pathname);
  }

  assert.equal(
    isOwnerProductDetailPath(
      `/pharmacy/products/${A}/related-orders/not-a-filter`
    ),
    false
  );
});

//===================================================================

test('new-order route binds the explicit pharmacy instead of the saved current selection', () => {
  const path = `/pharmacy/orders/new/pharmacy-id-${B}`;

  assert.equal(getPharmacyIdFromDetailPath(path), B);

  assert.deepEqual(readExplicitPharmacySelection(path, `pharmacyId=${A}`), {
    id: B,
    invalid: false,
  });

  assert.equal(isOperationalPharmacyPath(path), true);
  assert.equal(isOwnerOrdersListPath(path), false);
});

//===================================================================

test('client Orders filters remain inside the client card and reject foreign client overrides', () => {
  const base = `/pharmacy/clients/${A}/orders`;

  for (const path of [
    `${base}/status-new`,
    `${base}/order-id-${B}`,
    `${base}/delivery-pickup`,
    `${base}/payment-bank-transfer`,
    `${base}/created-by-client`,
    `${base}/date-from-2026-07-01/date-to-2026-07-16`,
    `${base}/per-page-50/page-2`,
  ]) {
    assert.equal(isOwnerClientDetailPath(path), true, path);
    assert.equal(isOperationalPharmacyPath(path), false, path);
  }

  assert.equal(isOwnerClientDetailPath(`${base}/client-id-${B}`), false);
});

//===================================================================

test('canonical owner order tabs never require pharmacy selection', () => {
  const base = `/pharmacy/orders/details/order-id-${A}`;

  for (const path of [
    base,
    `${base}/delivery-method`,
    `${base}/payment-method`,
    `${base}/comments`,
    `${base}/history`,
    `${base}/history/section-orders/page-2/per-page-50`,
  ]) {
    assert.equal(isOwnerOrderDetailPath(path), true, path);
    assert.equal(isLegacyOperationalPharmacyPath(path), false, path);
    assert.equal(isOperationalPharmacyPath(path), false, path);

    assert.deepEqual(
      readExplicitPharmacySelection(path, `pharmacyId=${B}`),
      { id: null, invalid: false },
      path
    );
  }

  for (const path of [
    `${base}/unexpected`,
    `${base}/comments/extra`,
    `${base}/history/pharmacy-id-${B}`,
    `${base}/history/invalid`,
    `/pharmacy/orders/details/order-id-not-valid/comments`,
  ]) {
    assert.equal(isOwnerOrderDetailPath(path), false, path);
  }
});

//===================================================================

test('client Statistics pharmacy and period filters are independent of current pharmacy selection', () => {
  const path =
    '/pharmacy/clients/6a311d5386d9f5e0be7d19ba/statistics/pharmacy-id-6ac75e170642845c5d27fd6c/year-2025/month-01';

  assert.equal(isOwnerClientDetailPath(path), true);
  assert.equal(isLegacyOperationalPharmacyPath(path), false);

  assert.equal(
    isOwnerClientDetailPath(path.replace('month-01', 'month-99')),
    false
  );

  assert.equal(
    isOwnerClientDetailPath(path.replace('/statistics/', '/details/')),
    false
  );
});

//===================================================================

test('owner settings ignore stale pharmacy selection queries without changing operational routes', () => {
  for (const path of [
    '/pharmacy/settings',
    '/pharmacy/settings/positions',
    '/pharmacy/settings/positions/position-pharmacist/per-page-50',
    `/pharmacy/settings/activity/pharmacy-id-${A}`,
  ]) {
    assert.equal(isOwnerSettingsPath(path), true);
    assert.equal(isOperationalPharmacyPath(path), false);

    for (const query of [
      `pharmacyId=${B}`,
      'pharmacyId=invalid',
      `pharmacyId=${A}&pharmacyId=${B}`,
    ]) {
      assert.deepEqual(readExplicitPharmacySelection(path, query), {
        id: null,
        invalid: false,
      });
    }
  }

  assert.equal(isOwnerSettingsPath('/pharmacy/settings-other'), false);

  assert.deepEqual(
    readExplicitPharmacySelection('/pharmacy/orders/new', 'pharmacyId=invalid'),
    { id: null, invalid: true }
  );
});
