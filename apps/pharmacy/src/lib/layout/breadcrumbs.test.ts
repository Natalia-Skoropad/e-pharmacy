import assert from 'node:assert/strict';
import test from 'node:test';

import { getPharmacyBreadcrumbsByPathname } from './breadcrumbs';

//===================================================================

const ENTITY_ID = '507f1f77bcf86cd799439011';

//===================================================================

const FILTER_CASES = [
  ['/pharmacy/orders/created-by-manager', 'Orders'],
  ['/pharmacy/orders/status-in-progress', 'Orders'],
  ['/pharmacy/clients/successful-orders-repeat', 'Clients'],
  ['/pharmacy/clients/contact-private-value', 'Clients'],
  ['/pharmacy/products/stock-reserved', 'Own products'],
  ['/pharmacy/all-products/added-to-my-pharmacy-no', 'All products'],
  ['/pharmacy/product-requests/status-in-progress', 'Product requests'],
] as const;

//===================================================================

test('base and new routes derive breadcrumbs from canonical route families', () => {
  assert.deepEqual(getPharmacyBreadcrumbsByPathname('/pharmacy/dashboard'), [
    { label: 'Dashboard' },
  ]);

  for (const [segment, label] of [
    ['positions/position-pharmacist/per-page-50', 'Positions'],
    [`activity/pharmacy-id-${ENTITY_ID}`, 'Activity history'],
    ['employees', 'Employees'],
  ]) {
    assert.deepEqual(
      getPharmacyBreadcrumbsByPathname(`/pharmacy/settings/${segment}`),
      [{ label: 'Settings' }, { label }]
    );
  }

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname('/pharmacy/settings/unknown'),
    [{ label: 'Settings' }]
  );

  assert.deepEqual(getPharmacyBreadcrumbsByPathname('/pharmacy/profile'), [
    { label: 'Pharmacy profile' },
  ]);

  assert.deepEqual(getPharmacyBreadcrumbsByPathname('/pharmacy/orders/new'), [
    { label: 'Orders', href: '/pharmacy/orders' },
    { label: 'New order' },
  ]);

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(
      `/pharmacy/orders/new/pharmacy-id-${ENTITY_ID}`,
      'Care Pharmacy Lviv'
    ),
    [
      { label: 'Orders', href: '/pharmacy/orders' },
      {
        label: 'Care Pharmacy Lviv',
        href: `/pharmacy/pharmacies/${ENTITY_ID}`,
      },
      { label: 'Create order' },
    ]
  );

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname('/pharmacy/product-requests/new'),
    [
      { label: 'Product requests', href: '/pharmacy/product-requests' },
      { label: 'New product request' },
    ]
  );
});

//===================================================================

test('pharmacy profile tabs update the breadcrumb trail', () => {
  const tabs = {
    'pharmacy-data': 'Pharmacy data',
    about: 'About pharmacy',
    payment: 'Payment details',
    documents: 'Documents',
    reviews: 'Reviews',
    comments: 'Comments',
    sessions: 'Active sessions',
  } as const;

  for (const [segment, label] of Object.entries(tabs)) {
    assert.deepEqual(
      getPharmacyBreadcrumbsByPathname(`/pharmacy/profile/${segment}`),
      [{ label: 'Pharmacy profile', href: '/pharmacy/profile' }, { label }]
    );
  }

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname('/pharmacy/profile/unrecognized'),
    [{ label: 'Pharmacy profile' }]
  );
});

//===================================================================

test('canonical filter segments are never classified as entity detail ids', () => {
  for (const [pathname, expectedLabel] of FILTER_CASES) {
    assert.deepEqual(getPharmacyBreadcrumbsByPathname(pathname), [
      { label: expectedLabel },
    ]);
  }
});

//===================================================================

test('Pharmacy data has a third breadcrumb like other detail tabs', () => {
  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(
      `/pharmacy/pharmacies/${ENTITY_ID}/data`,
      'Care Pharmacy Lviv'
    ),
    [
      { label: 'Pharmacies', href: '/pharmacy/pharmacies' },
      {
        label: 'Care Pharmacy Lviv',
        href: `/pharmacy/pharmacies/${ENTITY_ID}`,
      },
      { label: 'Pharmacy data' },
    ]
  );
});

//===================================================================

test('canonical order details render the order breadcrumb without query parameters', () => {
  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(
      `/pharmacy/orders/details/order-id-${ENTITY_ID}`
    ),
    [
      { label: 'Orders', href: '/pharmacy/orders' },
      { label: `Order #${ENTITY_ID}` },
    ]
  );
});

//===================================================================

test('order tabs have an addressable route and third breadcrumb', () => {
  for (const [segment, label] of [
    ['delivery-method', 'Delivery method'],
    ['payment-method', 'Payment method'],
    ['comments', 'Order comments'],
    ['history', 'Order history'],
  ] as const) {
    assert.deepEqual(
      getPharmacyBreadcrumbsByPathname(
        `/pharmacy/orders/details/order-id-${ENTITY_ID}/${segment}`,
        'Order EP-20261116-123456-ABCDEF'
      ),
      [
        { label: 'Orders', href: '/pharmacy/orders' },
        {
          label: 'Order EP-20261116-123456-ABCDEF',
          href: `/pharmacy/orders/details/order-id-${ENTITY_ID}`,
        },
        { label },
      ]
    );
  }
});

//===================================================================

test('real entity ids still produce detail breadcrumbs for each domain', () => {
  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`/pharmacy/orders/${ENTITY_ID}`),
    [
      { label: 'Orders', href: '/pharmacy/orders' },
      { label: `Order #${ENTITY_ID}` },
    ]
  );

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`/pharmacy/clients/${ENTITY_ID}`),
    [
      { label: 'Clients', href: '/pharmacy/clients' },
      { label: `Client #${ENTITY_ID}` },
    ]
  );

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`/pharmacy/products/${ENTITY_ID}`),
    [
      { label: 'Own products', href: '/pharmacy/products' },
      {
        label: `Product ${ENTITY_ID}`,
        href: `/pharmacy/products/${ENTITY_ID}`,
      },
    ]
  );

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`/pharmacy/all-products/${ENTITY_ID}`),
    [
      { label: 'All products', href: '/pharmacy/all-products' },
      {
        label: `Global product ${ENTITY_ID}`,
        href: `/pharmacy/all-products/${ENTITY_ID}`,
      },
    ]
  );

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`/pharmacy/product-requests/${ENTITY_ID}`),
    [
      { label: 'Product requests', href: '/pharmacy/product-requests' },
      {
        label: `Product request ${ENTITY_ID}`,
        href: `/pharmacy/product-requests/${ENTITY_ID}`,
      },
    ]
  );
});

//===================================================================

test('request overview and Product data have distinct breadcrumbs', () => {
  const root = `/pharmacy/product-requests/${ENTITY_ID}`;
  const name = 'Long product name';
  const overview = getPharmacyBreadcrumbsByPathname(root, name);

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`${root}/details`, name),
    overview
  );

  assert.deepEqual(
    getPharmacyBreadcrumbsByPathname(`${root}/product-data`, name),
    [...overview, { label: 'Product data' }]
  );
});

//===================================================================

test('unknown routes and unsupported request edit paths never invent detail breadcrumbs', () => {
  const cases = [
    ['/pharmacy/orders/not-an-id', 'Orders'],
    ['/pharmacy/clients/not-an-id', 'Clients'],
    ['/pharmacy/products/not-an-id', 'Own products'],
    ['/pharmacy/all-products/not-an-id', 'All products'],
    ['/pharmacy/product-requests/not-an-id', 'Product requests'],
    [`/pharmacy/product-requests/${ENTITY_ID}/edit`, 'Product requests'],
  ] as const;

  for (const [pathname, expectedLabel] of cases) {
    assert.deepEqual(getPharmacyBreadcrumbsByPathname(pathname), [
      { label: expectedLabel },
    ]);
  }

  assert.deepEqual(getPharmacyBreadcrumbsByPathname('/pharmacy/not-real'), [
    { label: 'Dashboard' },
  ]);
});

//===================================================================

test('client detail sub-tabs use the owner client as a clickable parent', () => {
  for (const [tab, title] of [
    ['orders', 'Orders'],
    ['pharmacies', 'Pharmacies'],
    ['products', 'Purchased products'],
    ['comments', 'Comments'],
  ]) {
    assert.deepEqual(
      getPharmacyBreadcrumbsByPathname(
        `/pharmacy/clients/${ENTITY_ID}/${tab}`,
        'Walk-in client (Care Pharmacy)'
      ),
      [
        { label: 'Clients', href: '/pharmacy/clients' },
        {
          label: 'Walk-in client (Care Pharmacy)',
          href: `/pharmacy/clients/${ENTITY_ID}`,
        },
        { label: title },
      ]
    );
  }
});

//===================================================================

test('pharmacy statistics breadcrumbs exclude period filter segments', () => {
  const base = `/pharmacy/pharmacies/${ENTITY_ID}`;

  for (const suffix of [
    'statistics',
    'statistics/year-2025/month-01',
    'year-2025/month-01',
  ]) {
    assert.deepEqual(
      getPharmacyBreadcrumbsByPathname(
        `${base}/${suffix}`,
        'Care Pharmacy Lviv'
      ),
      [
        { label: 'Pharmacies', href: '/pharmacy/pharmacies' },
        { label: 'Care Pharmacy Lviv', href: base },
        { label: 'Statistics' },
      ]
    );
  }
});
