import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

//===================================================================

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

//===================================================================

test('Stage 13.12 connects documents comments and shared activity history to owner detail', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  assert.match(detail, /<OwnerDocumentsTab/);
  assert.match(detail, /<OwnerCommentsTab/);
  assert.match(detail, /<OwnerActivityTab\s+ownerId=\{ownerId\}/);
  assert.match(detail, /initialState=\{initialActivityState\}/);
  assert.match(detail, /onCountChange=\{updateDocumentsCount\}/);
  assert.match(detail, /onCountChange=\{updateCommentsCount\}/);
  assert.match(detail, /canManage=\{canEditOwner\}/);
  assert.doesNotMatch(detail, /reserved in the owner detail layout/);
});

//===================================================================

test('owner documents are read-only in Admin and support download', () => {
  const source = read(
    './PharmacyOwnerDetailsPageContent/OwnerDocumentsTab.tsx'
  );

  assert.match(source, /getAdminPharmacyOwnerDocuments/);
  assert.match(source, /downloadAdminPharmacyOwnerDocument/);
  assert.match(source, /editable=\{false\}/);
  assert.match(source, /readOnlyUploadView=\{effectiveStatus === 'success'\}/);
  assert.match(source, /onDownloadFile=\{handleDownload\}/);
  assert.doesNotMatch(source, /onUploadFiles|onDeleteFile|canUpload|canDelete/);
});

//===================================================================

test('owner admin comments show author data and update tab count after create and delete', () => {
  const source = read('./PharmacyOwnerDetailsPageContent/OwnerCommentsTab.tsx');

  assert.match(source, /getAdminPharmacyOwnerComments/);
  assert.match(source, /createAdminPharmacyOwnerComment/);
  assert.match(source, /deleteAdminPharmacyOwnerComment/);
  assert.match(source, /onCountChange\?\.\(nextComments\.length\)/);
  assert.match(source, /<CommentsList/);
  assert.match(source, /items=\{comments\}/);

  assert.match(
    source,
    /onDelete=\{canManage \? setCommentToDelete : undefined\}/
  );

  assert.match(source, /The owner cannot see these notes/);
  assert.match(source, /confirmIconLeft=\{<Trash2/);
  assert.match(source, /cancelIconLeft=\{<X/);
});

//===================================================================

test('owner activity reuses global audit UI and fetches only the selected owner history', () => {
  const source = read('./PharmacyOwnerDetailsPageContent/OwnerActivityTab.tsx');
  const history = read('../activity/ActivityHistory.tsx');

  // A single presentation owns the columns, filters, links, and Details modal.
  assert.match(source, /<ProfileSectionHeader/);

  assert.match(
    source,
    /<ActivityHistory scopeOwnerId=\{ownerId\} initialState=\{initialState\} \/>/
  );

  assert.doesNotMatch(
    source,
    /<DataTable|<AuditDetailsModal|<ActivityFiltersDrawer/
  );

  // The same API query is scoped to the owner *entity*, not merely to its actor.
  assert.match(history, /getAdminAuditLogs\(/);

  assert.match(
    history,
    /getAdminAuditLogDetails\(selectedAuditId, \{[^}]*scopeOwnerId,/
  );

  const api = read('../../lib/api/browser/admin-audit.api.ts');

  const actorsQuery = api.match(
    /appendQueryParams\(ADMIN_API_ROUTES\.audit\.actors, \{([^}]*)\}\)/
  )?.[1];

  const detailsQuery = api.match(
    /appendQueryParams\(ADMIN_API_ROUTES\.audit\.details\(auditLogId\), \{([^}]*)\}\)/
  )?.[1];

  assert.ok(actorsQuery);
  assert.ok(detailsQuery);

  for (const query of [actorsQuery, detailsQuery]) {
    assert.equal(
      [...query.matchAll(/\bscopeOwnerId\s*:/g)].length,
      1,
      'Forward the owner scope exactly once in each request'
    );

    assert.match(query, /scopeOwnerId:\s*options\?\.scopeOwnerId/);
    assert.match(query, /orderId:\s*options\?\.orderId/);
  }

  assert.match(actorsQuery, /ownerUserId:\s*options\?\.ownerUserId/);
  assert.doesNotMatch(detailsQuery, /ownerUserId\s*:/);

  assert.match(
    history,
    /scopeOwnerId\s*\?\s*\{ scopeEntityType: 'pharmacyOwner', scopeEntityId: scopeOwnerId \}/
  );

  // The unified author search and the global owner filter are independent.
  // A scoped owner page must never inherit an unrelated global owner selection.
  assert.match(
    history,
    /ownerUserId: isScoped \? '' : initialState\.ownerUserId/
  );

  assert.match(
    history,
    /\.\.\.\(filters\.employeeUserId\s*\?\s*\{ actorUserId: filters\.employeeUserId \}\s*:\s*\{\}\)/
  );

  assert.match(
    history,
    /\.\.\.\(filters\.ownerUserId && !isScoped\s*\?\s*\{ ownerUserId: filters\.ownerUserId \}\s*:\s*\{\}\)/
  );

  assert.doesNotMatch(
    history,
    /actorUserId: filters\.employeeUserId \|\| filters\.ownerUserId/
  );

  assert.doesNotMatch(
    history,
    /scopeEntityId:\s*scopeOwnerId\s*\|\|\s*filters\.ownerUserId/
  );

  assert.doesNotMatch(source, /getAdminPharmacyOwnerActivity/);
  assert.match(history, /<ActivityHistoryView/);

  const view = read(
    '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
  );

  assert.match(view, /<ActivityFiltersDrawer/);
  assert.match(view, /<AuditDetailsModal/);
  assert.match(view, /<ActivityActorIdentity/);

  assert.match(
    view,
    /<ActivitySectionLink item=\{item\} navigation=\{navigation\} \/>/
  );

  assert.match(view, /key: 'entity'/);
  assert.match(view, /key: 'fields'/);
  assert.match(view, /key: 'details'/);
  assert.match(view, /key: 'location'/);
});

//===================================================================

test('owner detail adds Products and scoped Product requests directly after Pharmacies', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  const registry = read('../product-requests/AdminProductRequestsList.tsx');

  assert.match(
    detail,
    /value: 'pharmacies',[\s\S]*?value: 'products',[\s\S]*?value: 'product-requests',[\s\S]*?value: 'documents',/
  );

  assert.match(
    detail,
    /<AdminProductRequestsList key=\{ownerId\} scopeOwnerId=\{ownerId\}/
  );

  const route = read(
    '../../app/admin/pharmacy-owners/[ownerId]/[...filters]/page.tsx'
  );

  assert.match(
    detail,
    /value: 'clients' as const,[\s\S]*?value: 'orders' as const,[\s\S]*?value: 'product-requests',/
  );

  assert.match(
    detail,
    /activeTab === 'orders'[\s\S]*?permission=\{ADMIN_PERMISSIONS.orders.view\}[\s\S]*?<AdminOrdersPageContent key=\{ownerId\} scopeOwnerId=\{ownerId\}/
  );

  assert.match(
    route,
    /filters\[0\] === 'orders'[\s\S]*?resolveAdminOrdersPath\(filters.slice\(1\), \{[\s\S]*?scope: 'owner',[\s\S]*?scopeId: ownerId,[\s\S]*?ADMIN_PERMISSIONS.pharmacyOwners.view[\s\S]*?ADMIN_PERMISSIONS.orders.view/
  );

  assert.match(detail, /permission=\{ADMIN_PERMISSIONS.productRequests.view\}/);
  assert.match(registry, /scopeOwnerId \? \{ ownerId: scopeOwnerId \}/);
  assert.match(registry, /hideOwner=\{Boolean\(scopeOwnerId\)\}/);
  assert.match(registry, /!scopeOwnerId\s*\?\s*\(?\s*<PharmacyOwnerSearch/);
  assert.doesNotMatch(registry, /Create request/);
});

//===================================================================

test('owner resource counts are zero while loading and documents are marked required', () => {
  const list = read(
    './PharmacyOwnersPageContent/PharmacyOwnersPageContent.tsx'
  );

  const linked = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesTab.tsx'
  );

  const comments = read(
    './PharmacyOwnerDetailsPageContent/OwnerCommentsTab.tsx'
  );

  const docs = read('./PharmacyOwnerDetailsPageContent/OwnerDocumentsTab.tsx');
  const table = read('./PharmacyOwnersTable/PharmacyOwnersTable.tsx');

  for (const source of [list, linked]) {
    assert.match(
      source,
      /shown=\{isLoading \? 0 : \(data\?\.items\.length \?\? 0\)\}/
    );
    assert.match(source, /total=\{isLoading \? 0 : \(data\?\.total \?\? 0\)\}/);
  }

  assert.match(
    comments,
    /shown=\{effectiveStatus === 'loading' \? 0 : comments.length\}/
  );

  assert.match(docs, /editable=\{false\}\s+required/);
  assert.match(table, /escapeOverflow\s+preferTopLayer\s+scrollable/);
});

//===================================================================

test('owner status menu uses responsive header and existing moderation menu styles', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  const menu = read('./PharmacyOwnerDetailsPageContent/OwnerStatusActions.tsx');

  const css = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.module.css'
  );

  assert.match(detail, /actionsLayout="responsive"/);

  assert.match(
    detail,
    /<OwnerStatusActions[\s\S]*?onAction=\{openStatusAction\}/
  );

  assert.match(menu, /PharmacyModerationActions\.module\.css/);
  assert.match(menu, /Manage owner status/);
  assert.match(menu, /Deactivate owner[\s\S]*?Activate owner/);
  assert.match(css, /\.titleWithHelp\s*\{[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.card\.headerCard\s*\{[^}]*overflow: visible/);
});

//===================================================================

test('owner request table reserves width for status badges instead of the request ID', () => {
  const css = read('../product-requests/AdminProductRequestsList.module.css');

  const widths = [
    ...css.matchAll(/\.ownerTable th:nth-child\((\d)\)\s*\{\s*width: (\d+)%/g),
  ].map((match) => Number(match[2]));

  assert.equal(widths.length, 7);

  assert.equal(
    widths.reduce((sum, width) => sum + width, 0),
    100
  );

  assert.ok(widths[1] < widths[6]);
  assert.ok(widths[1] <= 15);
});

//===================================================================

test('owner Clients uses the existing permission-gated registry with immutable owner scope', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  const registry = read('../clients/AdminClientsList/AdminClientsList.tsx');

  const route = read(
    '../../app/admin/pharmacy-owners/[ownerId]/[...filters]/page.tsx'
  );

  assert.match(detail, /canViewClients[\s\S]*?value: 'clients'/);

  const clientsPanel = detail.slice(
    detail.indexOf("activeTab === 'clients' ? ("),
    detail.indexOf("activeTab === 'orders' ? (")
  );

  assert.match(
    clientsPanel,
    /: isLoading \? \(\s*<AdminScopedClientsLoading ownerId=\{ownerId\} \/>/
  );

  assert.doesNotMatch(clientsPanel, /variant="loading"|Loading owner details/);

  const loading = registry.slice(
    registry.indexOf('export function AdminScopedClientsLoading'),
    registry.indexOf('export function AdminClientsList(')
  );

  assert.match(loading, /<StatsLoadingSkeleton/);
  assert.match(loading, /<SearchableSelect[\s\S]*?isLoading[\s\S]*?disabled/);
  assert.match(loading, /<CountLabel[\s\S]*?shown=\{0\}[\s\S]*?total=\{0\}/);
  assert.match(loading, /<AdminClientsTable\s+clients=\{\[\]\}\s+isLoading/);

  assert.doesNotMatch(
    loading,
    /getAdminClients\(|getAdminClientOptions\(|<AdminClientSearch|<PharmacySearch|<ProfileResourceState/
  );

  assert.match(
    detail,
    /activeTab === 'clients'[\s\S]*?permission=\{ADMIN_PERMISSIONS.clients.view\}[\s\S]*?detail && detail.id === ownerId.toLowerCase\(\) && !isLoading[\s\S]*?<AdminClientsList[\s\S]*?scopeOwnerId=\{ownerId\}/
  );

  assert.match(
    route,
    /filters\[0\] === 'clients'[\s\S]*?resolveAdminOwnerClientsPath[\s\S]*?ADMIN_PERMISSIONS.pharmacyOwners.view[\s\S]*?ADMIN_PERMISSIONS.clients.view/
  );

  assert.match(
    registry,
    /scopeOwnerId[\s\S]*?buildAdminOwnerClientsPath\(scopeOwnerId, filters\)/
  );

  assert.match(
    registry,
    /resolveAdminOwnerClientsPath\(scopeOwnerId, segments\)/
  );

  assert.match(registry, /!scopeOwnerId \? \([\s\S]*?<PharmacyOwnerSearch/);
  assert.match(registry, /getAdminClients\(query,/);
  assert.match(registry, /getAdminClients\(scopeQuery,/);

  assert.match(
    registry,
    /navigate\(\{\s*ownerId: scopeOwnerId,\s*pharmacyId: scopePharmacyId,\s*perPage:/
  );
});
