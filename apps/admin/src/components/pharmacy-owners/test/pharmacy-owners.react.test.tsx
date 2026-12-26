import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { ToastProvider } from '@e-pharmacy/ui/feedback';

import {
  ActivityHistoryView,
  DEFAULT_ACTIVITY_HISTORY_FILTERS,
} from '@e-pharmacy/ui/cabinet';

import { parseAdminAuditListResponse } from '@e-pharmacy/validation/audit';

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
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-permissions';

import { PharmacyOwnersTable } from '../PharmacyOwnersTable/PharmacyOwnersTable';
import { LinkedPharmaciesTable } from '../PharmacyOwnerDetailsPageContent/LinkedPharmaciesTable';
import { PharmacyOwnerDetailTabs } from '../PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs';
import { OwnerStatusActions } from '../PharmacyOwnerDetailsPageContent/OwnerStatusActions';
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
    'Status',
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
    assert.equal(canViewPharmacyOwnerTab(readOnly, tab), false);
    assert.ok(!readOnlyTabs.includes(`>${label}<`), label);

    const granted = access(ownerView, permission);

    assert.equal(canViewPharmacyOwnerTab(granted, tab), true);
    assert.ok(renderTabs(granted).includes(`>${label}<`), label);
    assert.equal(canViewPharmacyOwnerTab(access(permission), tab), false);
  }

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
