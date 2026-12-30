import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { ToastProvider } from '@e-pharmacy/ui/feedback';

import {
  ActivityHistoryView,
  DEFAULT_ACTIVITY_HISTORY_FILTERS,
} from '@e-pharmacy/ui/cabinet';

import { parseAdminAuditListResponse } from '@e-pharmacy/validation/audit';
import { isISODateTimeString } from '@e-pharmacy/validation/dates';

import {
  ADMIN_PERMISSIONS,
  type AdminPermission,
} from '@/lib/permissions/admin-permissions';

import {
  getAdminAuditActorHref,
  getAdminAuditLocation,
  getAdminAuditPageLocation,
} from '@/lib/audit/admin-audit-presentation';

import {
  parseAdminPharmacyOwnerListResponse,
  parseAdminPharmacyOwnerPharmaciesResponse,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner';

import {
  canManagePharmacyOwnerStatus,
  canViewPharmacyOwnerTab,
  getPharmacyOwnerTabPermission,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-permissions';

import { AdminStatusActionMenu } from '../../profile/AdminStatusActionMenu/AdminStatusActionMenu';

import { PharmacyOwnersTable } from '../PharmacyOwnersTable/PharmacyOwnersTable';
import { LinkedPharmaciesTable } from '../PharmacyOwnerDetailsPageContent/LinkedPharmaciesTable';
import { PharmacyOwnerDetailTabs } from '../PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs';
import { OwnerStatusActions } from '../PharmacyOwnerDetailsPageContent/OwnerStatusActions';
import { OwnerStatusActivity } from '../PharmacyOwnerDetailsPageContent/OwnerStatusActivity';
import { OwnerOverviewStatistics } from '../PharmacyOwnerDetailsPageContent/OwnerOverviewStatistics';
import { OwnerCommentsTab } from '../PharmacyOwnerDetailsPageContent/OwnerCommentsTab';
import { OwnerDocumentsTab } from '../PharmacyOwnerDetailsPageContent/OwnerDocumentsTab';

//===================================================================

const ownerId = 'a'.repeat(24);
const pharmacyId = 'b'.repeat(24);
const date = '2026-12-15T10:00:00.000Z';

//===================================================================

const pagination = { page: 1, perPage: 20, totalPages: 1 };

//===================================================================

// Fixtures pass through the same response parsers used by the browser API.
const { items: owners } = parseAdminPharmacyOwnerListResponse({
  ...pagination,

  total: 1,

  items: [
    {
      id: ownerId,
      name: 'Example owner',
      email: 'owner@example.com',
      phone: '+380000000000',
      status: 'active',
      registeredAt: date,
      operatingPharmaciesCount: 7,
      nonWorkingPharmaciesCount: 3,
    },
  ],
});

//===================================================================

const pharmacy = {
  id: pharmacyId,
  name: 'Example pharmacy',
  createdAt: date,
  status: 'blocked',
  blockSource: 'owner_deactivated',
  activeClientsCount: 17,
  addedProductsCount: 23,
  successfulOrdersCount: 42,
  successfulRevenue: 125.5,
  rating: 4.5,
  reviewsCount: 8,
};

//===================================================================

const { items: pharmacies } = parseAdminPharmacyOwnerPharmaciesResponse({
  ...pagination,

  total: 3,

  statistics: {
    all: 3, new: 0, onVerification: 1, onModeration: 0,
    onReactivation: 0, active: 0, blocked: 2,
  },

  items: [
    pharmacy,
    {
      ...pharmacy,

      id: 'c'.repeat(24),
      name: 'Needs review pharmacy',
      status: 'on_verification',
      blockSource: undefined,
      reviewState: 'changes_requested',
      rating: 0,
      reviewsCount: 0,
    },
    {
      ...pharmacy,

      id: 'd'.repeat(24),
      name: 'Admin blocked pharmacy',
      blockSource: 'admin_blocked',
    },
  ],
});

//===================================================================

test('owner registry renders identity, links, account status and both pharmacy counts', () => {
  const html = renderToStaticMarkup(
    <PharmacyOwnersTable owners={owners} emptyMessage="No owners" />
  );

  assert.match(html, /aria-label="Pharmacy owners"/);
  assert.match(html, /What do operating and not operating pharmacies mean\?/);

  const row = html.split('<tbody')[1] ?? '';

  assert.equal(
    row.split(`href="/admin/pharmacy-owners/${ownerId}"`).length - 1,
    2
  );

  for (const text of ['Example owner', 'owner@example.com', '+380000000000']) {
    assert.ok(row.includes(text), text);
  }

  assert.ok(row.toLowerCase().includes(`datetime="${date.toLowerCase()}"`));
  assert.match(row, />EO</);
  assert.match(row, />7<\/td>/);
  assert.match(row, />3<\/td>/);
  assert.match(row, />Active</);

  assert.doesNotMatch(
    html,
    /Create owner|Add owner|No owners|Loading pharmacy owners/
  );
});

//===================================================================

test('owner tables distinguish loading, empty and populated results without displaying stale rows', () => {
  const ownerLoading = renderToStaticMarkup(
    <PharmacyOwnersTable owners={owners} emptyMessage="No owners" isLoading />
  );

  const ownerEmpty = renderToStaticMarkup(
    <PharmacyOwnersTable owners={[]} emptyMessage="No owners" />
  );

  const pharmacyLoading = renderToStaticMarkup(
    <LinkedPharmaciesTable
      canViewPharmacies
      pharmacies={pharmacies}
      emptyMessage="No linked pharmacies"
      isLoading
    />
  );

  const pharmacyEmpty = renderToStaticMarkup(
    <LinkedPharmaciesTable
      canViewPharmacies
      pharmacies={[]}
      emptyMessage="No linked pharmacies"
    />
  );

  assert.match(ownerLoading, /aria-busy="true"/);
  assert.match(ownerLoading, /Loading pharmacy owners/);
  assert.doesNotMatch(ownerLoading, /Example owner|No owners/);
  assert.match(ownerEmpty, /No owners/);
  assert.doesNotMatch(ownerEmpty, /Loading pharmacy owners/);
  assert.match(pharmacyLoading, /aria-busy="true"/);
  assert.match(pharmacyLoading, /Loading linked pharmacies/);
  assert.doesNotMatch(pharmacyLoading, /Example pharmacy|No linked pharmacies/);
  assert.match(pharmacyEmpty, /No linked pharmacies/);
  assert.doesNotMatch(pharmacyEmpty, /Loading linked pharmacies/);
});

//===================================================================

test('linked pharmacies render read-only metrics, ratings, status provenance and detail links', () => {
  const html = renderToStaticMarkup(
    <LinkedPharmaciesTable
      canViewPharmacies
      pharmacies={pharmacies}
      emptyMessage="No pharmacies"
    />
  );

  const rows = html.split('<tbody')[1] ?? '';

  assert.match(html, /How are order totals calculated\?/);

  assert.equal(
    rows.split(`href="/admin/pharmacies/${pharmacyId}"`).length - 1,
    2
  );

  for (const value of ['17', '23', '42', '125.50']) {
    assert.ok(rows.includes(`>${value}</td>`), value);
  }

  for (const value of [
    'Example pharmacy',
    'Blocked by owner',
    'Blocked by admin',
    'On verification',
    'Needs changes',
    '8 reviews',
    '0 reviews',
  ]) {
    assert.ok(rows.includes(value), value);
  }

  assert.ok(rows.toLowerCase().includes(`datetime="${date.toLowerCase()}"`));
  assert.match(rows, />EP</);
  assert.match(rows, /aria-label="Rating 4\.5"/);
  assert.doesNotMatch(rows, /Rating 0\.0|<button|Manage .*status/);
});

//===================================================================

test('owner status action renders disabled until permitted and starts with its menu closed', () => {
  const disabled = renderToStaticMarkup(
    <OwnerStatusActions
      isDeactivateAction
      disabled
      onAction={() => undefined}
    />
  );

  const enabled = renderToStaticMarkup(
    <OwnerStatusActions
      isDeactivateAction={false}
      disabled={false}
      onAction={() => undefined}
    />
  );

  const client = renderToStaticMarkup(
    <AdminStatusActionMenu
      menuLabel="Manage client status"
      actionLabel="Block client"
      isDeactivateAction
      disabled={false}
      onAction={() => undefined}
    />
  );

  assert.match(client, /Manage client status/);
  assert.match(client, /aria-expanded="false"/);
  assert.doesNotMatch(client, /Block client|Manage owner status/);
  assert.match(disabled, /<button\b[^>]*\bdisabled/);
  assert.match(enabled, /Manage owner status/);
  assert.doesNotMatch(enabled, /<button\b[^>]*\bdisabled/);

  for (const html of [disabled, enabled]) {
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /Activate owner|Deactivate owner/);
  }
});

//===================================================================

test('owner documents and internal comments render loading and respect read-only access', () => {
  const documents = renderToStaticMarkup(
    <ToastProvider>
      <OwnerDocumentsTab ownerId={ownerId} />
    </ToastProvider>
  );

  const readOnly = renderToStaticMarkup(
    <ToastProvider>
      <OwnerCommentsTab ownerId={ownerId} canManage={false} />
    </ToastProvider>
  );

  const editable = renderToStaticMarkup(
    <ToastProvider>
      <OwnerCommentsTab ownerId={ownerId} canManage />
    </ToastProvider>
  );

  assert.match(documents, /Loading owner documents/);
  assert.match(documents, /Admin access is read-only/);
  assert.doesNotMatch(documents, /type="file"|Save documents/);

  for (const html of [readOnly, editable]) {
    assert.match(html, /The owner cannot see these notes/);
    assert.match(html, /Loading comments/);
    assert.match(html, /Showing 0 of 0 comments/);
    assert.doesNotMatch(html, /No manager comments yet/);
  }

  assert.match(readOnly, /permissions do not allow/);
  assert.doesNotMatch(readOnly, /Add comment|<textarea/);
  assert.match(editable, /New comment/);
  assert.match(editable, /<textarea\b[^>]*\bdisabled/);
  assert.match(editable, /<button\b[^>]*\bdisabled/);
});

//===================================================================

test('owner status activity displays recorded creation and transitions without inventing missing history', () => {
  assert.ok(isISODateTimeString(date));

  const html = renderToStaticMarkup(
    <OwnerStatusActivity
      detail={{
        status: 'blocked',
        statusActivity: {
          created: false,
          before: 'active',
          after: 'blocked',
          actorName: 'Historical administrator',
          reason: 'Compliance review.',
          createdAt: date,
        },
      }}
    />
  );
  assert.match(html, /Pharmacy owner status activity/);
  assert.match(html, />Active<[\s\S]*>Blocked</);
  assert.match(html, /Historical administrator/);
  assert.match(html, /Compliance review\./);
  assert.ok(html.toLowerCase().includes(`datetime="${date.toLowerCase()}"`));

  const registered = renderToStaticMarkup(
    <OwnerStatusActivity
      detail={{
        status: 'new',
        statusActivity: {
          created: true,
          before: null,
          after: 'new',
          actorName: 'Recorded registering owner',
          reason: null,
          createdAt: date,
        },
      }}
    />
  );
  assert.match(registered, /Pharmacy owner account created/);
  assert.match(registered, />Created<[\s\S]*>New</);
  assert.match(registered, /Recorded registering owner/);
  assert.ok(
    registered.toLowerCase().includes(`datetime="${date.toLowerCase()}"`)
  );
  assert.doesNotMatch(registered, /Pharmacy owner status changed|Compliance review/);

  const fresh = renderToStaticMarkup(
    <OwnerStatusActivity detail={{ status: 'new', statusActivity: null }} />
  );
  assert.match(fresh, /No pharmacy owner status changes to display yet/);
  assert.doesNotMatch(fresh, /<time|Historical administrator/);

  const legacy = renderToStaticMarkup(
    <OwnerStatusActivity detail={{ status: 'active', statusActivity: null }} />
  );
  assert.match(legacy, /No recorded pharmacy owner status change is available/);
  assert.doesNotMatch(legacy, /<time|Historical administrator/);

  const partial = renderToStaticMarkup(
    <OwnerStatusActivity
      detail={{
        status: 'blocked',
        statusActivity: {
          created: false,
          before: null,
          after: 'blocked',
          actorName: null,
          reason: null,
          createdAt: date,
        },
      }}
    />
  );
  assert.match(partial, /Actor not recorded/);
  assert.match(partial, />Blocked</);
  assert.doesNotMatch(partial, />Active<|Historical administrator|Compliance review/);
});

//===================================================================

test('shared owner activity view displays the recorded author, entity, section, changed fields and Details action', () => {
  const data = parseAdminAuditListResponse({
    ...pagination,

    total: 1,
    earliestCreatedAt: '2026-12-15',

    items: [
      {
        id: 'e'.repeat(24),
        actorUserId: 'f'.repeat(24),
        actorNameSnapshot: 'Historical administrator',
        action: 'pharmacyOwner.status.changed',
        section: 'pharmacyOwners',
        entityType: 'pharmacyOwner',
        entityId: ownerId,
        entityLabelSnapshot: 'Example owner',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: ownerId,
        statusBefore: 'new',
        statusAfter: 'active',
        changedFields: ['status'],
        requestId: 'owner-status-request',
        createdAt: date,
      },
    ],
  });

  const noop = () => undefined;

  const html = renderToStaticMarkup(
    <ActivityHistoryView
      cabinetLabel="Admin"
      navigation={{
        actorHref: getAdminAuditActorHref,
        sectionLocation: getAdminAuditLocation,
        pageLocation: getAdminAuditPageLocation,
      }}
      isScoped
      filters={DEFAULT_ACTIVITY_HISTORY_FILTERS}
      perPage={20}
      data={data}
      isLoading={false}
      listError={null}
      actors={[]}
      areActorsLoading={false}
      activeFiltersCount={0}
      availableSections={['pharmacyOwners']}
      selectedAuditId={null}
      details={null}
      detailsReloadVersion={0}
      isDetailsLoading={false}
      detailsError={null}
      openDetails={noop}
      closeDetails={noop}
      retryDetails={noop}
      retryList={noop}
      updateFilters={noop}
      updateEmployee={noop}
      updatePerPage={noop}
      updatePage={noop}
      resetFilters={noop}
    />
  );

  assert.match(html, /Showing 1 of 1 records/);
  assert.match(html, /Changed by/);
  assert.match(html, /Filters/);

  const row = html.split('<tbody')[1] ?? '';

  for (const value of [
    'Historical administrator',
    'Example owner',
    'Status changed',
    'Details',
  ]) {
    assert.ok(row.includes(value), value);
  }

  assert.match(row, /href="\/admin\/pharmacy-owners"/);
});

//===================================================================

test('owner tabs and pharmacy links respect permission combinations, including changed access', () => {
  const access = (...permissions: AdminPermission[]) => ({
    status: 'active' as const,
    isPlatformOwner: false,
    permissions,
  });

  const ownerView = ADMIN_PERMISSIONS.pharmacyOwners.view;
  const readOnly = access(ownerView);

  const extraTabs = [
    ['products', 'Products', ADMIN_PERMISSIONS.products.view],
    ['clients', 'Clients', ADMIN_PERMISSIONS.clients.view],
    ['orders', 'Orders', ADMIN_PERMISSIONS.orders.view],
    [
      'product-requests',
      'Product requests',
      ADMIN_PERMISSIONS.productRequests.view,
    ],
  ] as const;

  const renderTabs = (current: ReturnType<typeof access>) =>
    renderToStaticMarkup(
      <PharmacyOwnerDetailTabs
        access={current}
        activeTab="personal"
        onChange={() => undefined}
      />
    );

  const readOnlyTabs = renderTabs(readOnly);

  assert.equal(getPharmacyOwnerTabPermission('personal'), undefined);
  assert.equal(getPharmacyOwnerTabPermission('pharmacies'), undefined);
  assert.equal(getPharmacyOwnerTabPermission('activity'), undefined);

  for (const label of [
    'Personal info',
    'Statistics',
    'Pharmacies',
    'Documents',
    'Comments',
    'Activity history',
    'Active sessions',
  ]) {
    assert.ok(readOnlyTabs.includes(`>${label}<`), label);
  }

  for (const [tab, label, permission] of extraTabs) {
    assert.equal(getPharmacyOwnerTabPermission(tab), permission);
    assert.equal(canViewPharmacyOwnerTab(readOnly, tab), false);
    assert.ok(!readOnlyTabs.includes(`>${label}<`), label);

    const granted = access(ownerView, permission);

    assert.equal(canViewPharmacyOwnerTab(granted, tab), true);
    assert.ok(renderTabs(granted).includes(`>${label}<`), label);
    assert.equal(canViewPharmacyOwnerTab(access(permission), tab), false);
  }

  // A previously loaded metric must disappear when the matching permission
  // is lost, and a missing server field must never be displayed as zero.
  const overviewStatistics = {
    pharmacies: 3,
    clients: 5,
    orders: { count: 4, amount: 123.45 },
    products: 0,
    productRequests: 6,
  };

  const renderOverview = (current: ReturnType<typeof access>) =>
    renderToStaticMarkup(
      <OwnerOverviewStatistics access={current} statistics={overviewStatistics} />
    );

  const allOverview = renderOverview(
    access(
      ownerView,
      ADMIN_PERMISSIONS.pharmacies.view,
      ...extraTabs.map(([, , permission]) => permission)
    )
  );
  for (const title of [
    'Pharmacies',
    'Clients',
    'Successful orders',
    'Products',
    'Product requests',
  ]) {
    assert.ok(allOverview.includes(`>${title}<`), title);
  }
  assert.match(allOverview, />123\.45 ₴</);
  assert.match(allOverview, />0<\/p>/);
  assert.equal(renderOverview(readOnly), '');

  const ordersOnly = renderOverview(
    access(ownerView, ADMIN_PERMISSIONS.orders.view)
  );
  assert.match(ordersOnly, />Successful orders</);
  assert.doesNotMatch(
    ordersOnly,
    />Pharmacies<|>Clients<|>Products<|>Product requests</
  );

  const missing = renderToStaticMarkup(
    <OwnerOverviewStatistics
      access={access(ownerView, ADMIN_PERMISSIONS.orders.view)}
      statistics={{}}
    />
  );
  assert.equal(missing, '');

  const withoutPharmacyLinks = renderToStaticMarkup(
    <LinkedPharmaciesTable
      canViewPharmacies={false}
      pharmacies={pharmacies}
      emptyMessage="No pharmacies"
    />
  );

  assert.ok(withoutPharmacyLinks.includes(pharmacyId));
  assert.ok(withoutPharmacyLinks.includes('Example pharmacy'));
  assert.doesNotMatch(withoutPharmacyLinks, /href="\/admin\/pharmacies\//);

  assert.equal(
    canManagePharmacyOwnerStatus(
      access(ownerView, ADMIN_PERMISSIONS.pharmacyOwners.edit)
    ),
    true
  );

  assert.equal(canManagePharmacyOwnerStatus(readOnly), false);
  assert.equal(canManagePharmacyOwnerStatus(null), false);
});

//===================================================================

test('owner resource requests discard late results, including A → B → A and closing a tab', async () => {
  const { createOwnerRequestSlot, readOwnerResource } =
    await import('@/lib/pharmacy-owners/owner-async-operation');

  const a = createOwnerRequestSlot();
  const initial = a.start();

  let release!: (value: string) => void;

  const lateResponse = new Promise<string>((resolve) => {
    release = resolve;
  });

  const visible: string[] = [];

  const applyLate = readOwnerResource(
    initial,
    () => lateResponse,
    (value) => visible.push(value),
    () => assert.fail('obsolete read cannot show an error')
  );

  // Owner A unmounts; B and the next A have their own lifetimes.
  a.cancel();

  const b = createOwnerRequestSlot();
  const bRead = b.start();

  b.cancel();

  const reopened = createOwnerRequestSlot();
  const current = reopened.start();

  release('old A');

  await applyLate;

  assert.equal(visible.length, 0);
  assert.equal(initial.signal.aborted, true);
  assert.equal(bRead.isCurrent(), false);
  assert.equal(current.isCurrent(), true);

  // Retrying a failed location read or refreshing a session/detail read
  // supersedes even a transport that resolves after abort.
  const failedLocations = reopened.start();

  assert.equal(current.signal.aborted, true);
  assert.equal(current.isCurrent(), false);
  current.finish();

  const errors: string[] = [];

  await readOwnerResource(
    failedLocations,

    async () => {
      throw new Error('locations unavailable');
    },

    () => assert.fail('failed locations cannot show successful data'),
    (error) => errors.push(String(error))
  );

  assert.deepEqual(errors, ['Error: locations unavailable']);

  const retry = reopened.start();

  await readOwnerResource(
    retry,

    async () => ['Kyiv'],
    (rows) => visible.push(...rows),
    () => assert.fail('retry should succeed')
  );

  assert.deepEqual(visible, ['Kyiv']);

  const obsolete = reopened.start();

  reopened.cancel();

  await readOwnerResource(
    obsolete,

    async () => {
      throw new Error('stale failure');
    },

    () => assert.fail('obsolete success'),
    () => assert.fail('obsolete error')
  );
});

//===================================================================

test('confirmed owner writes are independent of a failed reload and invalidation targets only mounted owner resources', async () => {
  const { settleOwnerMutation, createOwnerRequestSlot, readOwnerResource } =
    await import('@/lib/pharmacy-owners/owner-async-operation');

  const { requestOwnerResourceRefresh, subscribeToOwnerResourceRefresh } =
    await import('@/lib/pharmacy-owners/owner-resource-refresh');

  const target = new EventTarget();
  const events: string[] = [];

  const stopA = subscribeToOwnerResourceRefresh(
    ownerId,

    (resource) => {
      events.push(`A:${resource}`);
    },

    target
  );

  const stopB = subscribeToOwnerResourceRefresh(
    pharmacyId,

    (resource) => {
      events.push(`B:${resource}`);
    },

    target
  );

  for (const resource of ['status', 'comments', 'comments'] as const) {
    let writes = 0;
    let reads = 0;

    const mutation = await settleOwnerMutation(async () => {
      writes++;
      return 'committed';
    });

    assert.equal(mutation.confirmed, true);
    requestOwnerResourceRefresh(ownerId, resource, target);

    const readSlot = createOwnerRequestSlot();
    const failedRead = readSlot.start();

    let loadError = '';

    await readOwnerResource(
      failedRead,

      async () => {
        reads++;
        throw new Error('GET failed after commit');
      },

      () => assert.fail('GET should fail'),

      (error) => {
        loadError = String(error);
      }
    );

    assert.match(loadError, /GET failed after commit/);

    const retryRead = readSlot.start();

    let data = 0;

    await readOwnerResource(
      retryRead,

      async () => ++reads,
      (value) => {
        data = value;
        loadError = '';
      },

      () => assert.fail('GET retry should succeed')
    );

    assert.equal(data, 2);
    assert.equal(loadError, '');
    assert.equal(writes, 1, 'GET retry must never repeat the committed write');
  }

  assert.deepEqual(events, ['A:status', 'A:comments', 'A:comments']);

  const writeError = new Error('PATCH rejected');

  const failed = await settleOwnerMutation(async () => {
    throw writeError;
  });

  assert.equal(failed.confirmed, false);

  if (!failed.confirmed) assert.equal(failed.error, writeError);

  assert.equal(events.length, 3);
  stopA();
  requestOwnerResourceRefresh(ownerId, 'status', target);
  assert.equal(events.length, 3, 'closed tabs must not trigger refresh');

  const stopReopened = subscribeToOwnerResourceRefresh(
    ownerId,

    (resource) => {
      events.push(`reopened:${resource}`);
    },

    target
  );

  requestOwnerResourceRefresh(ownerId, 'status', target);

  assert.deepEqual(events, [
    'A:status',
    'A:comments',
    'A:comments',
    'reopened:status',
  ]);

  stopReopened();
  stopB();
});
