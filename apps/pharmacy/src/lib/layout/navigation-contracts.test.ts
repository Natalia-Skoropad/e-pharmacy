import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { PHARMACY_ROUTES } from '@/lib/routes';

import {
  PHARMACY_NAVIGATION,
  getPharmacyNavigationItemByPathname,
} from './navigation';

//===================================================================

test('keeps pharmacy navigation unique and tied to existing route constants', () => {
  const labels = PHARMACY_NAVIGATION.map((item) => item.label);

  const links = PHARMACY_NAVIGATION.flatMap((item) =>
    item.type === 'group' ? [...item.children] : [item]
  );

  const hrefs = links.map((item) => item.href);

  assert.equal(labels.length > 0, true);
  assert.equal(new Set(labels).size, labels.length);
  assert.equal(new Set(hrefs).size, hrefs.length);

  assert.deepEqual(hrefs, [
    PHARMACY_ROUTES.DASHBOARD,
    PHARMACY_ROUTES.ORDERS,
    PHARMACY_ROUTES.CLIENTS,
    PHARMACY_ROUTES.PRODUCTS,
    PHARMACY_ROUTES.ALL_PRODUCTS,
    PHARMACY_ROUTES.PRODUCT_REQUESTS,
    PHARMACY_ROUTES.PHARMACIES,
    PHARMACY_ROUTES.SETTINGS_EMPLOYEES,
    PHARMACY_ROUTES.SETTINGS_POSITIONS,
    PHARMACY_ROUTES.SETTINGS_ACTIVITY,
  ]);

  const settings = PHARMACY_NAVIGATION.at(-1);

  assert.equal(settings?.type, 'group');
  assert.equal(settings?.label, 'Settings');

  if (settings?.type !== 'group') throw new Error('Missing Settings group');

  assert.deepEqual(
    settings.children.map(({ label }) => label),
    ['Employees', 'Positions', 'Activity history']
  );

  assert.deepEqual(
    settings.children.map((item) => Boolean(item.disabled)),
    [true, false, false]
  );

  assert.equal(
    links.some((item) => item.href === PHARMACY_ROUTES.PROFILE),
    false
  );
});

//===================================================================

test('top bar presentation derives section identity from pathname instead of display labels', () => {
  const entityId = '507f1f77bcf86cd799439011';

  const orders = getPharmacyNavigationItemByPathname(
    `/pharmacy/orders/${entityId}`
  );

  assert.equal(
    orders?.type === 'group' ? null : orders?.href,
    PHARMACY_ROUTES.ORDERS
  );

  const products = getPharmacyNavigationItemByPathname(
    '/pharmacy/products/status-active'
  );

  assert.equal(
    products?.type === 'group' ? null : products?.href,
    PHARMACY_ROUTES.PRODUCTS
  );

  const profile = getPharmacyNavigationItemByPathname(PHARMACY_ROUTES.PROFILE);

  assert.equal(
    profile?.type === 'group' ? null : profile?.href,
    PHARMACY_ROUTES.PROFILE
  );

  for (const path of [
    PHARMACY_ROUTES.SETTINGS_POSITIONS,
    `${PHARMACY_ROUTES.SETTINGS_POSITIONS}/per-page-50`,
    `${PHARMACY_ROUTES.SETTINGS_ACTIVITY}/pharmacy-id-${entityId}`,
  ]) {
    const group = getPharmacyNavigationItemByPathname(path);

    assert.equal(group?.type, 'group');
    assert.equal(group?.label, 'Settings');
  }

  assert.equal(
    getPharmacyNavigationItemByPathname('/pharmacy/settings/positions-other'),
    null
  );
});

//===================================================================

test('PharmacyHeader does not use breadcrumb labels as route identity', async () => {
  const source = await readFile(
    new URL(
      '../../components/layout/PharmacyHeader/PharmacyHeader.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.equal(source.includes('getTopBarIcon'), false);
  assert.equal(source.includes("label === 'Orders'"), false);
  assert.equal(source.includes('breadcrumbs[0]?.label'), false);
  assert.match(source, /getPharmacyNavigationItemByPathname\(pathname\)/);
});
