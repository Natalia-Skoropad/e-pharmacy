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
