import assert from 'node:assert/strict';
import test from 'node:test';

import { readOwnerTestSource as read } from './read-owner-test-source';

//===================================================================

test('Owner detail connects documents, comments and shared activity history', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/OwnerDetailTabPanel.tsx'
  );

  assert.match(detail, /<OwnerDocumentsTab key=\{ownerId\}/);
  assert.match(detail, /<OwnerCommentsTab\s+key=\{ownerId\}/);

  assert.match(
    detail,
    /<OwnerActivityTab\s+key=\{ownerId\}\s+ownerId=\{ownerId\}\s+initialState=\{initialActivityState\}/
  );

  assert.match(detail, /canManage=\{canEditOwner\}/);
  assert.doesNotMatch(detail, /onCountChange/);
});

//===================================================================

test('owner documents are read-only in Admin and support download', () => {
  const source = read(
    './PharmacyOwnerDetailsPageContent/OwnerDocumentsTab.tsx'
  );

  assert.match(source, /getAdminPharmacyOwnerDocuments/);
  assert.doesNotMatch(source, /onCountChange/);
  assert.match(source, /downloadAdminPharmacyOwnerDocument/);
  assert.match(source, /editable=\{false\}/);
  assert.match(source, /readOnlyUploadView=\{effectiveStatus === 'success'\}/);
  assert.match(source, /onDownloadFile=\{handleDownload\}/);
  assert.doesNotMatch(source, /FileReader|readAsDataURL|blobToDataUrl/);

  assert.match(
    source,
    /downloadAdminPharmacyOwnerDocument\(\s*ownerId,\s*file.documentId,\s*\{ signal: controller.signal \}/
  );

  assert.match(source, /return controller.signal.aborted \? '' : blob/);
  assert.doesNotMatch(source, /onUploadFiles|onDeleteFile|canUpload|canDelete/);
});

//===================================================================

test('owner admin comments reload the list after mutations and restrict deletion', () => {
  const source = read('./PharmacyOwnerDetailsPageContent/OwnerCommentsTab.tsx');

  assert.equal(
    (source.match(/getAdminPharmacyOwnerComments\(/g) ?? []).length,
    1
  );

  assert.match(
    source,
    /readOwnerResource\(\s*request,\s*\(signal\) => getAdminPharmacyOwnerComments\(ownerId, \{ signal \}\)/
  );

  assert.match(source, /\(response\) => applyComments\(response.comments\)/);
  assert.doesNotMatch(source, /onCountChange/);
  assert.match(source, /createAdminPharmacyOwnerComment/);
  assert.match(source, /deleteAdminPharmacyOwnerComment/);
  assert.match(source, /<CommentsList/);
  assert.match(source, /items=\{comments\}/);

  assert.match(
    source,
    /onDelete=\{canManage \? setCommentToDelete : undefined\}/
  );

  const create = source.slice(
    source.indexOf('const handleCreate'),
    source.indexOf('const handleDelete')
  );

  const remove = source.slice(source.indexOf('const handleDelete'));

  // Mutation success must refresh the resource; do not pin a hidden count callback.
  for (const mutation of [create, remove]) {
    assert.match(mutation, /await settleOwnerMutation\(/);

    assert.match(
      mutation,
      /if \(!result.confirmed\)[\s\S]*?return;[\s\S]*?toast.success\([\s\S]*?requestOwnerResourceRefresh\(ownerId, 'comments'\)/
    );

    assert.doesNotMatch(mutation, /getAdminPharmacyOwnerComments\(/);
  }

  assert.match(create, /existing\?\.text === text[\s\S]*?\? existing/);

  assert.match(
    create,
    /if \(!result.confirmed\)[\s\S]*?return;[\s\S]*?createRequestRef.current = null;\s*setDraftState\(''\)/
  );

  assert.match(
    source,
    /subscribeToOwnerResourceRefresh\(ownerId,[\s\S]*?resource === 'comments'\) retryComments\(\)/
  );

  assert.match(source, /onRetry=\{retryComments\}/);
  assert.match(source, /reads.cancel\(\);[\s\S]*?setReloadVersion/);
});

//===================================================================

test('owner activity reuses global audit UI and fetches only the selected owner history', () => {
  const source = read('./PharmacyOwnerDetailsPageContent/OwnerActivityTab.tsx');
  const history = read('../activity/ActivityHistory.tsx');

  // A single presentation owns the columns, filters, links, and Details modal.
  assert.match(
    source,
    /<ActivityHistory scopeOwnerId=\{ownerId\} initialState=\{initialState\} \/>/
  );

  assert.doesNotMatch(
    source,
    /<DataTable|<AuditDetailsModal|<ActivityFiltersDrawer/
  );

  // Use owner-specific endpoints; global audit permission is not required.
  assert.match(
    history,
    /getAdminPharmacyOwnerActivity\(scopeOwnerId, listParams,/
  );

  assert.match(history, /getAdminPharmacyOwnerActivityActors\(scopeOwnerId,/);

  assert.match(
    history,
    /subscribeToOwnerResourceRefresh\(scopeOwnerId,[\s\S]*?listController.current\?\.abort\(\)[\s\S]*?actorsController.current\?\.abort\(\)[\s\S]*?setReloadVersion/
  );

  assert.match(
    history,
    /getAdminPharmacyOwnerActivityDetails\(\s*scopeOwnerId,\s*selectedAuditId,\s*\{\s*signal: controller\.signal/
  );

  assert.doesNotMatch(history, /scopeEntityId:\s*scopeOwnerId/);

  // Preserve the legacy global audit query contract for callers with audit.view.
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

  assert.match(history, /\b\w+\(listParams, \{\s*signal: controller\.signal/);
  assert.match(history, /<ActivityHistoryView/);
});

//===================================================================

test('owner detail adds Products and scoped Product requests directly after Pharmacies', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/OwnerDetailTabPanel.tsx'
  );

  const tabs = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs.tsx'
  );

  const registry = read('../product-requests/AdminProductRequestsList.tsx');

  assert.match(
    tabs,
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
    tabs,
    /value: 'clients',[\s\S]*?value: 'orders',[\s\S]*?value: 'product-requests',/
  );

  assert.match(
    detail,
    /case 'orders':[\s\S]*?permission=\{ADMIN_PERMISSIONS.orders.view\}[\s\S]*?<AdminOrdersPageContent key=\{ownerId\} scopeOwnerId=\{ownerId\}/
  );

  assert.match(
    route,
    /filters\[0\] === 'orders'[\s\S]*?resolveAdminOrdersPath\(filters.slice\(1\), \{[\s\S]*?scope: 'owner',[\s\S]*?scopeId: ownerId,[\s\S]*?return renderOwnerDetail\(ownerId, 'orders'\)/
  );

  const routeGate = route.slice(
    route.indexOf('function renderOwnerDetail'),
    route.indexOf('export default async function')
  );

  assert.match(
    routeGate,
    /const permission = getPharmacyOwnerTabPermission\(tab\)/
  );

  assert.match(
    routeGate,
    /<AdminPermissionGate permission=\{ADMIN_PERMISSIONS\.pharmacyOwners\.view\}>[\s\S]*?permission \? \([\s\S]*?<AdminPermissionGate permission=\{permission\}>/
  );

  assert.match(routeGate, /<PharmacyOwnerDetailsPageContent\s+key=\{ownerId\}/);
  assert.match(route, /const validOwnerId = isValidObjectId\(ownerId\)/);

  assert.match(
    route,
    /const base = `\$\{ADMIN_ROUTES\.PHARMACY_OWNERS\}\/\$\{ownerId\}`/
  );

  assert.doesNotMatch(route, /\^\[a-f0-9\]\{24\}\$/);
  assert.match(detail, /permission=\{ADMIN_PERMISSIONS.productRequests.view\}/);

  assert.match(
    route,
    /filters\[0\] === 'products'[\s\S]*?return renderOwnerDetail\(ownerId, 'products'\)/
  );

  assert.match(
    route,
    /filters\[0\] === 'product-requests'[\s\S]*?return renderOwnerDetail\(\s*ownerId,\s*'product-requests'/
  );

  assert.match(registry, /scopeOwnerId \? \{ ownerId: scopeOwnerId \}/);
  assert.match(registry, /hideOwner=\{Boolean\(scopeOwnerId\)\}/);
  assert.match(registry, /!scopeOwnerId\s*\?\s*\(?\s*<PharmacyOwnerSearch/);
  assert.doesNotMatch(registry, /Create request/);
});

//===================================================================

test('registry totals stay zero while loading and owner documents remain required', () => {
  const list = read(
    './PharmacyOwnersPageContent/PharmacyOwnersPageContent.tsx'
  );

  const linked = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesTab.tsx'
  );

  const docs = read('./PharmacyOwnerDetailsPageContent/OwnerDocumentsTab.tsx');

  for (const source of [list, linked]) {
    assert.match(
      source,
      /shown=\{isLoading \? 0 : \(data\?\.items\.length \?\? 0\)\}/
    );

    assert.match(source, /total=\{isLoading \? 0 : \(data\?\.total \?\? 0\)\}/);
  }

  assert.match(docs, /editable=\{false\}\s+required/);
});

//===================================================================

test('owner Clients uses the existing permission-gated registry with immutable owner scope', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/OwnerDetailTabPanel.tsx'
  );

  const registry = read('../clients/AdminClientsList/AdminClientsList.tsx');

  const route = read(
    '../../app/admin/pharmacy-owners/[ownerId]/[...filters]/page.tsx'
  );

  const page = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  assert.match(page, /<PharmacyOwnerDetailTabs\s+access=\{access\}/);

  const clientsPanel = detail.slice(
    detail.indexOf("case 'clients':"),
    detail.indexOf("case 'orders':")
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
    /case 'clients':[\s\S]*?permission=\{ADMIN_PERMISSIONS.clients.view\}[\s\S]*?detail && detail.id === ownerId.toLowerCase\(\) && !isLoading[\s\S]*?<AdminClientsList[\s\S]*?scopeOwnerId=\{ownerId\}/
  );

  assert.match(
    route,
    /filters\[0\] === 'clients'[\s\S]*?resolveAdminOwnerClientsPath\(ownerId, filters.slice\(1\)\)[\s\S]*?return renderOwnerDetail\(ownerId, 'clients'\)/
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
