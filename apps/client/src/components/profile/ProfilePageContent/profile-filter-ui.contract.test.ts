import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  buildClientOrdersUrl,
  parseClientOrdersUrl,
  DEFAULT_CLIENT_ORDERS_URL_STATE,
} from '@/lib/profile/client-orders-url';

//===================================================================

const read = (relative: string) =>
  readFileSync(new URL(relative, import.meta.url), 'utf8');

const profile = read('./ProfilePageContent.tsx');

const profileState = read(
  '../../../../../../packages/ui/src/profile/ProfileResourceState.tsx'
);

const apiOrders = read(
  '../../../../../api/src/services/orders/order-query.service.ts'
);

const dto = read(
  '../../../../../../packages/api-client/src/response/shared-dto-parsers.ts'
);

//===================================================================

test('order number select loads choices across all client orders, not current page', () => {
  assert.match(
    profile,
    /<SearchableSelect\s+id="profile-orders-number-search"/
  );

  assert.match(profile, /orderNumberOptions\.map/);
  assert.match(profile, /<ClipboardList size=\{17\}/);
  assert.match(apiOrders, /Order\.distinct\('orderNumber',\s*\{\s*userId:/);
  assert.match(dto, /Array\.isArray\(record\.orderNumberOptions\)/);
});

//===================================================================

test('client order filters delegate icon and badge presentation to the same shared drawer as both cabinets', () => {
  const drawer = read(
    '../../../../../../packages/ui/src/overlays/OrderFiltersDrawer/OrderFiltersDrawer.tsx'
  );

  const css = read('./ProfilePageContent.module.css');

  assert.match(profile, /<OrderFiltersDrawer\s+idPrefix="profile-orders"/);
  assert.match(profile, /presentation=\{ORDER_DRAWER_PRESENTATION\}/);
  assert.match(profile, /statusPresentation: ORDER_STATUS_PRESENTATION/);

  assert.match(
    profile,
    /availableDates=\{currentOrdersCalendar\?\.dates \?\? \[\]\}/
  );

  assert.doesNotMatch(
    profile,
    /<FilterDrawer|<DateFilter|orderFilterOption|DELIVERY_METHOD_OPTIONS/
  );

  assert.doesNotMatch(css, /\.orderFilterOption|\.orderFilterIcon/);
  assert.match(css, /\.orderNumberIcon/);
  assert.match(drawer, /value === 'pickup'/);
  assert.match(drawer, /<Truck size=\{16\}/);
  assert.match(drawer, /value === 'cash'/);
  assert.match(drawer, /<Landmark size=\{16\}/);
  assert.match(drawer, /value === 'client'/);
  assert.match(drawer, /<UserCog size=\{16\}/);

  assert.match(
    drawer,
    /<StatusBadge \{\.\.\.presentation.statusPresentation\[value\]\} \/>/
  );
});

//===================================================================

test('shared drawer adapter preserves client search selections, canonical URL, pagination and Reset', () => {
  const selected = {
    ...DEFAULT_CLIENT_ORDERS_URL_STATE,
    pharmacy: '6ac75e170642845c5d27fd6c',
    orderNumber: 'EP-123',
    status: 'in_progress',
    deliveryMethod: 'pickup',
    date: { from: '2026-12-12', to: '2026-12-16' },
    page: 3,
    perPage: 50,
  } as const;

  const next = { ...selected, paymentMethod: 'cash' as const, page: 1 };
  const path = buildClientOrdersUrl(next);

  assert.equal(
    path,
    '/profile/orders/pharmacy-id-6ac75e170642845c5d27fd6c/order-number-EP-123/delivery-pickup/payment-cash/status-in-progress/date-from-2026-12-12/date-to-2026-12-16/per-page-50'
  );

  assert.deepEqual(
    parseClientOrdersUrl(path.slice('/profile/orders/'.length).split('/')),
    next
  );

  const reset = buildClientOrdersUrl({
    ...DEFAULT_CLIENT_ORDERS_URL_STATE,
    perPage: selected.perPage,
  });

  assert.equal(reset, '/profile/orders/per-page-50');

  assert.match(
    profile,
    /handleOrdersFiltersChange\(\s*\{\s*\.\.\.ordersFilters,\s*\.\.\.next,/
  );

  assert.match(profile, /onReset=\{resetOrdersFilters\}/);

  assert.match(
    profile,
    /const resetOrdersFilters = .*?=>[\s\S]*?buildClientOrdersUrl\(\{\s*\.\.\.DEFAULT_CLIENT_ORDERS_FILTERS,\s*page: 1,\s*perPage: ordersRowsPerPage/
  );

  assert.match(profile, /const ordersCurrentPage = ordersPathState\.page/);

  assert.match(
    profile,
    /const ordersFilters: ClientOrdersFilterState = ordersPathState/
  );

  assert.match(
    profile,
    /if\s*\(response\.perPage\s*!==\s*ordersRequest\.params\.perPage\)\s*\{\s*throw new Error/
  );

  assert.match(profile, /response\.page !== ordersRequest\.params\.page/);
  assert.match(profile, /page: response\.page/);
  assert.match(profile, /completedOrdersRequest !== ordersRequest/);
  assert.match(profile, /perPage: ordersRowsPerPage/);
  assert.match(profile, /dates: response.availableOrderDates/);
  assert.match(profile, /dateContextKey=\{ordersDateScope\}/);

  assert.match(
    profile,
    /useMemo\(\s*\(\)\s*=>\s*\(\{\s*scope:\s*ordersDateScope\s*,?\s*\}\)\s*,\s*\[\s*ordersDateScope\s*,?\s*\]\s*,?\s*\)/
  );

  assert.match(
    profile,
    /ordersCalendar\?\.generation\s*===\s*ordersDateGeneration/
  );

  assert.equal(
    (
      profile.match(
        /setOrdersCalendar\(\s*\{\s*generation:\s*ordersDateGeneration/g
      ) ?? []
    ).length,
    2
  );

  assert.match(profile, /title="Order dates could not be loaded"/);
  assert.match(profile, /title="Loading order dates"/);
  assert.doesNotMatch(profile, /ordersEarliestCreatedAt/);
});

//===================================================================

test('profile breadcrumbs follow tab and empty states use shared icon cards', () => {
  assert.match(profile, /<Breadcrumbs items=\{profileBreadcrumbs\}/);
  assert.match(profile, /icon=\{<Heart size=\{24\}/);
  assert.match(profile, /icon=\{<Building2 size=\{24\}/);
  assert.match(profileState, /iconLeft=\{<RotateCcw/);
});

//===================================================================

test('failed order requests show shared retry state rather than a successful empty table', () => {
  assert.match(profile, /setOrdersLoadError\(true\)/);
  assert.match(profile, /ordersLoadError && !isOrdersLoading/);
  assert.match(profile, /title="Orders could not be loaded"/);
  assert.match(profile, /setOrdersRetry\(\(value\) => value \+ 1\)/);
});
