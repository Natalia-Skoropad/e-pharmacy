import assert from 'node:assert/strict';
import test from 'node:test';

import { ADMIN_ROUTES } from '@/lib/routes';

import { getAdminBreadcrumbsByPathname } from './breadcrumbs';

//===================================================================

test('flat admin routes derive breadcrumbs from canonical pathname families', () => {
  assert.deepEqual(getAdminBreadcrumbsByPathname(ADMIN_ROUTES.DASHBOARD), [
    { label: 'Dashboard' },
  ]);

  assert.deepEqual(getAdminBreadcrumbsByPathname(ADMIN_ROUTES.ORDERS), [
    { label: 'Orders' },
  ]);

  assert.deepEqual(getAdminBreadcrumbsByPathname(ADMIN_ROUTES.PROFILE), [
    { label: 'Profile' },
  ]);
});

//===================================================================

test('nested admin routes expose their group and child labels', () => {
  assert.deepEqual(
    getAdminBreadcrumbsByPathname(ADMIN_ROUTES.REVIEWS_PRODUCTS),
    [{ label: 'Reviews' }, { label: 'Product reviews' }]
  );

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(
      `${ADMIN_ROUTES.SETTINGS_EMPLOYEES}/507f1f77bcf86cd799439011`
    ),
    [{ label: 'Settings' }, { label: 'Employees' }]
  );

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(ADMIN_ROUTES.SETTINGS_POSITIONS),
    [{ label: 'Settings' }, { label: 'Positions' }]
  );

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(ADMIN_ROUTES.SETTINGS_ACTIVITY),
    [{ label: 'Settings' }, { label: 'Activity history' }]
  );
});

//===================================================================

test('pharmacy owner detail breadcrumbs link back to the list and accept the loaded owner name', () => {
  const ownerId = '507f1f77bcf86cd799439011';
  const pathname = `${ADMIN_ROUTES.PHARMACY_OWNERS}/${ownerId}`;

  assert.deepEqual(getAdminBreadcrumbsByPathname(pathname), [
    { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
    { label: `Owner #${ownerId}` },
  ]);

  assert.deepEqual(getAdminBreadcrumbsByPathname(pathname, 'Nata Six'), [
    { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
    { label: 'Nata Six' },
  ]);
});

//===================================================================

test('pharmacy owner filter routes keep the list breadcrumb only', () => {
  assert.deepEqual(
    getAdminBreadcrumbsByPathname(
      `${ADMIN_ROUTES.PHARMACY_OWNERS}/status-active`
    ),
    [{ label: 'Pharmacy Owners' }]
  );
});

//===================================================================

test('unknown admin routes do not invent breadcrumb labels', () => {
  assert.deepEqual(getAdminBreadcrumbsByPathname('/admin/unknown'), []);
});

//===================================================================

test('pharmacy detail breadcrumbs link to the registry and use the loaded pharmacy name', () => {
  const pharmacyId = '507f1f77bcf86cd799439011';

  for (const [suffix, tabLabel] of [
    ['', null],
    ['/documents', 'Documents'],
    ['/activity', 'Activity history'],
    ['/payment', 'Payment details'],
    ['/clients', 'Clients'],
    ['/clients/status-active/per-page-50/page-2', 'Clients'],
    ['/orders', 'Orders'],
    ['/orders/delivery-pickup/per-page-50/page-2', 'Orders'],
  ] as const) {
    const detailPath = `${ADMIN_ROUTES.PHARMACIES}/${pharmacyId}`;
    const path = `${detailPath}${suffix}`;
    const tab = tabLabel ? [{ label: tabLabel }] : [];
    const href = tabLabel ? { href: detailPath } : {};

    assert.deepEqual(getAdminBreadcrumbsByPathname(path), [
      { label: 'Pharmacies', href: ADMIN_ROUTES.PHARMACIES },
      { label: `Pharmacy #${pharmacyId}`, ...href },
      ...tab,
    ]);

    assert.deepEqual(getAdminBreadcrumbsByPathname(path, 'Health Point'), [
      { label: 'Pharmacies', href: ADMIN_ROUTES.PHARMACIES },
      { label: 'Health Point', ...href },
      ...tab,
    ]);
  }
});

//===================================================================

test('pharmacy filtered registry routes do not get detail breadcrumbs', () => {
  for (const path of [
    ADMIN_ROUTES.PHARMACIES,
    `${ADMIN_ROUTES.PHARMACIES}/status-active`,
    `${ADMIN_ROUTES.PHARMACIES}/rating-4-5/page-2`,
  ]) {
    assert.deepEqual(getAdminBreadcrumbsByPathname(path), [
      { label: 'Pharmacies' },
    ]);
  }
});

//===================================================================

test('admin profile tabs include their active section in breadcrumbs', () => {
  for (const [tab, label] of [
    ['documents', 'Documents'],
    ['comments', 'Comments'],
    ['sessions', 'Active sessions'],
  ]) {
    assert.deepEqual(
      getAdminBreadcrumbsByPathname(`${ADMIN_ROUTES.PROFILE}/${tab}`),
      [{ label: 'Profile', href: ADMIN_ROUTES.PROFILE }, { label }]
    );
  }
});

//===================================================================

test('owner subpages show selected tab with owner name and link to personal details', () => {
  const id = '507f1f77bcf86cd799439011';

  for (const [tab, label] of [
    ['pharmacies', 'Linked pharmacies'],
    ['orders', 'Orders'],
    ['orders/status-in-progress/page-2', 'Orders'],
    ['comments', 'Comments'],
    ['documents', 'Documents'],
    ['activity', 'Activity history'],
  ]) {
    assert.deepEqual(
      getAdminBreadcrumbsByPathname(
        `${ADMIN_ROUTES.PHARMACY_OWNERS}/${id}/${tab}`,
        'Test Owner'
      ),
      [
        { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
        { label: 'Test Owner', href: `${ADMIN_ROUTES.PHARMACY_OWNERS}/${id}` },
        { label },
      ]
    );
  }
});

//===================================================================

test('owner product tabs and sales filters retain canonical breadcrumbs', () => {
  const base = `${ADMIN_ROUTES.PHARMACY_OWNERS}/507f1f77bcf86cd799439011`;

  for (const [suffix, label] of [
    ['products', 'Products'],
    ['clients/status-active/page-2', 'Clients'],
    ['product-requests/status-new/per-page-50', 'Product requests'],
  ]) {
    assert.deepEqual(
      getAdminBreadcrumbsByPathname(`${base}/${suffix}`, 'Owner'),
      [
        { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
        { label: 'Owner', href: base },
        { label },
      ]
    );
  }

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(`${base}/year-2025/month-02`, 'Owner'),
    [
      { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
      { label: 'Owner', href: base },
      { label: 'Statistics' },
    ]
  );

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(
      `${base}/statistics/year-2025/month-02`,
      'Owner'
    ),
    [
      { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
      { label: 'Owner', href: base },
      { label: 'Statistics' },
    ]
  );
});

//===================================================================

test('Product create breadcrumbs link to the registry without a detail ID', () => {
  assert.deepEqual(
    getAdminBreadcrumbsByPathname(`${ADMIN_ROUTES.PRODUCTS}/new`),
    [
      { label: 'Products', href: ADMIN_ROUTES.PRODUCTS },
      { label: 'Create product' },
    ]
  );
});

//===================================================================

test('Product details and editor tabs use the loaded name and canonical parent link', () => {
  const base = `${ADMIN_ROUTES.PRODUCTS}/507f1f77bcf86cd799439011`;

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(
      `${base}/related-orders/owner-id-507f1f77bcf86cd799439012/page-2`,
      'Product A'
    ),
    [
      { label: 'Products', href: ADMIN_ROUTES.PRODUCTS },
      { label: 'Product A', href: base },
      { label: 'Related orders' },
    ]
  );

  assert.deepEqual(getAdminBreadcrumbsByPathname(base, 'Product A'), [
    { label: 'Products', href: ADMIN_ROUTES.PRODUCTS },
    { label: 'Product A' },
  ]);

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(`${base}/documents`, 'Product A'),
    [
      { label: 'Products', href: ADMIN_ROUTES.PRODUCTS },
      { label: 'Product A', href: base },
      { label: 'Documents' },
    ]
  );
});

//===================================================================

test('Clients and all related registries retain canonical detail parent links on filtered routes', () => {
  const id = '507f1f77bcf86cd79943901a';

  const cases = [
    [
      ADMIN_ROUTES.CLIENTS,
      'Clients',
      'products/status-active/page-2',
      'Products',
    ],
    [
      ADMIN_ROUTES.CLIENTS,
      'Clients',
      'pharmacies/status-active/page-2',
      'Pharmacies',
    ],
    [
      ADMIN_ROUTES.CLIENTS,
      'Clients',
      'activity/section-clients/change-type-client-profile-updated',
      'Activity history',
    ],
    [
      ADMIN_ROUTES.PHARMACY_OWNERS,
      'Pharmacy Owners',
      'clients/status-active/per-page-50/page-2',
      'Clients',
    ],
    [
      ADMIN_ROUTES.PHARMACIES,
      'Pharmacies',
      'clients/status-active/page-2',
      'Clients',
    ],
    [
      ADMIN_ROUTES.PRODUCTS,
      'Products',
      'clients/status-active/page-2',
      'Clients',
    ],
  ] as const;

  for (const [root, label, suffix, tab] of cases) {
    assert.deepEqual(
      getAdminBreadcrumbsByPathname(
        `${root}/${id.toUpperCase()}/${suffix}`,
        'Loaded name'
      ),
      [
        { label, href: root },
        { label: 'Loaded name', href: `${root}/${id}` },
        { label: tab },
      ]
    );
  }
});

//===================================================================

test('invalid Owner Clients scopes never produce a loaded detail breadcrumb', () => {
  const root = ADMIN_ROUTES.PHARMACY_OWNERS;
  const id = '507f1f77bcf86cd79943901a';

  for (const suffix of [
    'owner-id-507f1f77bcf86cd79943901b',
    'status-active/status-blocked',
    'unknown-filter',
  ]) {
    assert.deepEqual(
      getAdminBreadcrumbsByPathname(
        `${root}/${id}/clients/${suffix}`,
        'Loaded name'
      ),
      [{ label: 'Pharmacy Owners' }]
    );
  }
});

//===================================================================

test('order filter paths preserve the Orders registry breadcrumb and legacy history', () => {
  for (const path of [
    ADMIN_ROUTES.ORDERS,
    `${ADMIN_ROUTES.ORDERS}/owner-id-6a4e711a797ba960bd1f4535/pharmacy-id-6ac75e170642845c5d27fd6c`,
    `${ADMIN_ROUTES.ORDERS}/client-id-6b212c670b3e85206bfd380c/order-id-6b229c9571cccf0100f912f2`,
    `${ADMIN_ROUTES.ORDERS}/status-in-progress/per-page-50/page-2`,
    `${ADMIN_ROUTES.ORDERS}/6b229c9571cccf0100f912f2/history`,
  ]) {
    assert.deepEqual(getAdminBreadcrumbsByPathname(path), [
      { label: 'Orders' },
    ]);
  }
});

//===================================================================

test('Admin order detail breadcrumbs show the loaded order number and canonical tab', () => {
  const id = '6b229c9571cccf0100f912f2';
  const root = ADMIN_ROUTES.ORDERS;
  const base = `${root}/details/order-id-${id}`;

  assert.deepEqual(getAdminBreadcrumbsByPathname(base), [
    { label: 'Orders', href: root },
    { label: `Order #${id}` },
  ]);

  for (const [tab, label] of [
    ['delivery-method', 'Delivery method'],
    ['payment-method', 'Payment method'],
    ['history', 'Order history'],
  ]) {
    assert.deepEqual(
      getAdminBreadcrumbsByPathname(`${base}/${tab}`, 'Order EP-123'),
      [
        { label: 'Orders', href: root },
        { label: 'Order EP-123', href: base },
        { label },
      ]
    );
  }

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(`${base}/comments`, 'Wrong order'),
    [{ label: 'Orders' }]
  );
});

//===================================================================

test('filtered history keeps the canonical detail breadcrumb', () => {
  const id = '6b229c9571cccf0100f912f2';
  const root = ADMIN_ROUTES.ORDERS;
  const base = `${root}/details/order-id-${id}`;

  assert.deepEqual(
    getAdminBreadcrumbsByPathname(
      base +
        '/history/section-orders/change-type-order-updated/page-2/per-page-50',
      'Order EP-123'
    ),
    [
      { label: 'Orders', href: root },
      { label: 'Order EP-123', href: base },
      { label: 'Order history' },
    ]
  );
});
