import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

const read = (relativePath: string) =>
  readFile(new URL(relativePath, import.meta.url), 'utf8');

//===================================================================

test('activity history employee search excludes private address data', async () => {
  const [source, employeeDetailsSource, serviceSource] = await Promise.all([
    Promise.all([
      read('./ActivityHistory.tsx'),

      read(
        '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
      ),
    ]).then((sources) => sources.join('\n')),

    read('./ActivityEmployeeDetails/ActivityEmployeeDetails.tsx'),

    read(
      '../../../../api/src/services/admin/audit/admin-audit-actors.service.ts'
    ),
  ]);

  assert.match(
    source,
    /searchText:[\s\S]*?actor\.id[\s\S]*?actor\.email[\s\S]*?actor\.phone/
  );

  assert.doesNotMatch(source, /actor\.address/);
  assert.doesNotMatch(source, /phone number, or address|phone, or address/);
  assert.doesNotMatch(employeeDetailsSource, /actor\.address/);
  assert.doesNotMatch(employeeDetailsSource, /label: 'Address'/);
  assert.match(source, /label="Changed by"/);
  assert.match(source, /title="Changed by search"/);
  assert.match(source, /getAdminAuditActorTypeLabel\(actor.actorType\)/);
  assert.doesNotMatch(source, /Search by employee|Search by pharmacy owner/);
  assert.match(source, /historicalActors/);
  assert.match(serviceSource, /AdminAuditLog\.aggregate/);
  assert.match(serviceSource, /\$group:\s*\{\s*_id:\s*'\$actorUserId'/);
  assert.doesNotMatch(serviceSource, /\.select\([^)]*address[^)]*\)/);

  assert.doesNotMatch(
    source,
    /Employee name search|Employee ID search|Employee contact search/
  );
});

//===================================================================

test('all Admin activity pages use the unified author search and current actor-type filter', async () => {
  const [historySource, drawerSource] = await Promise.all([
    Promise.all([
      read('./ActivityHistory.tsx'),

      read(
        '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
      ),
    ]).then((sources) => sources.join('\n')),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityFiltersDrawer.tsx'
    ),
  ]);

  assert.doesNotMatch(
    historySource,
    /Search by employee|Search by pharmacy owner/
  );

  assert.match(historySource, /label="Changed by"/);

  assert.match(
    historySource,
    /getAdminAuditActors\(\{\s*signal: controller.signal,\s*ownerUserId: filters.ownerUserId \|\| undefined,\s*orderId: scopeOrderId,?\s*\}\)/
  );

  assert.match(historySource, /isOptionsLoading=\{areActorsLoading\}/);
  assert.match(historySource, /loadMoreError=\{actorError \?\? undefined\}/);
  assert.match(historySource, /onRetryOptions=\{retryList\}/);
  assert.match(drawerSource, /label="Changed by"/);
  assert.match(drawerSource, /\['employee', 'pharmacyEmployee', 'client'\]/);
  assert.match(drawerSource, /getAdminAuditActorTypeLabel\(actorType\)/);

  assert.doesNotMatch(
    drawerSource,
    /pharmacyOwner: 'Pharmacy owner'|employee: 'Employee'/
  );

  assert.match(
    historySource,
    /title:\s*<TableHeaderTitle parts=\{\['Changed', 'by'\]\} \/>/
  );

  assert.match(
    historySource,
    /<ActivityActorIdentity[\s\S]*?actorNameSnapshot=\{item\.actorNameSnapshot\}[\s\S]*?currentPhotoUrl=\{historicalActorPhotos\?\.\[item\.actorUserId\]\}/
  );

  assert.doesNotMatch(historySource, /title: 'Employee'/);

  const employeeUpdater = historySource.match(
    /const updateEmployee = \(employeeUserId: string\) => \{[\s\S]*?\n  \};/
  )?.[0];

  assert.ok(employeeUpdater);
  assert.doesNotMatch(employeeUpdater, /actorType:\s*'employee'/);

  assert.match(
    historySource,
    /<PharmacyOwnerSearch[\s\S]*?value=\{filters.ownerUserId\}/
  );

  assert.match(
    historySource,
    /actorUserId: filters.employeeUserId \|\| undefined/
  );
});

//===================================================================

test('activity actor identity links employees and pharmacy owners to their canonical detail routes', async () => {
  const [
    identitySource,
    presentationSource,
    actorDetailsSource,
    ownerPageSource,
  ] = await Promise.all([
    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityActorIdentity.tsx'
    ),

    read('../../lib/audit/admin-audit-presentation.ts'),
    read('./ActivityEmployeeDetails/ActivityEmployeeDetails.tsx'),
    read('../../app/admin/pharmacy-owners/[ownerId]/page.tsx'),
  ]);

  assert.match(identitySource, /navigation\.actorHref\(actor\)/);

  assert.match(
    identitySource,
    /<EntityTableCell\s+name=\{actorLabel\}\s+href=\{href\}/
  );

  assert.match(
    presentationSource,
    /actor\.actorType === 'employee'[\s\S]*?SETTINGS_EMPLOYEES/
  );

  assert.match(
    presentationSource,
    /actor\.actorType === 'pharmacyOwner'[\s\S]*?PHARMACY_OWNERS/
  );

  assert.match(actorDetailsSource, /function ActivityActorDetails/);
  assert.match(actorDetailsSource, /export function ActivityEmployeeDetails/);
  assert.match(ownerPageSource, /ADMIN_PERMISSIONS\.pharmacyOwners\.view/);
  assert.match(ownerPageSource, /PharmacyOwnerDetailsPageContent/);
  assert.doesNotMatch(ownerPageSource, /ActivityPharmacyOwnerDetails/);
});

//===================================================================

test('activity table keeps reasons out of rows while details modal preserves them', async () => {
  const [historySource, modalSource] = await Promise.all([
    Promise.all([
      read('./ActivityHistory.tsx'),

      read(
        '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
      ),
    ]).then((sources) => sources.join('\n')),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
    ),
  ]);

  assert.doesNotMatch(historySource, /Reason:\s*\{item\.reason\}/);
  assert.doesNotMatch(historySource, /changeReason/);
  assert.match(modalSource, /details\.reason/);
  assert.match(modalSource, /Reason/);
});

//===================================================================

test('audit details reuse actor identity with photo and profile link', async () => {
  const [modalSource, identitySource, styles] = await Promise.all([
    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
    ),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityActorIdentity.tsx'
    ),

    read(
      '../../../../../packages/ui/src/data-display/EntityTableCell/EntityTableCell.module.css'
    ),
  ]);

  assert.match(
    modalSource,
    /<ActivityActorIdentity[\s\S]*?actor=\{actor\}[\s\S]*?showPhoto/
  );

  assert.match(identitySource, /<EntityTableCell/);
  assert.match(identitySource, /src: actor\?\.pictureUrl \?\? currentPhotoUrl/);

  assert.match(
    identitySource,
    /<EntityTableCell\s+name=\{actorLabel\}\s+href=\{href\}/
  );

  assert.match(modalSource, /statusPlacement="inline"/);
  assert.match(identitySource, /statusPlacement=\{statusPlacement\}/);
  assert.match(identitySource, /showStatus && actor/);

  assert.match(
    styles,
    /\.nameRowInline \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) auto;/
  );
});

//===================================================================

test('activity date filter is bounded by the first audit log and the shared calendar handles today as the upper bound', async () => {
  const [historySource, drawerSource, serviceSource] = await Promise.all([
    Promise.all([
      read('./ActivityHistory.tsx'),

      read(
        '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
      ),
    ]).then((sources) => sources.join('\n')),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityFiltersDrawer.tsx'
    ),

    read(
      '../../../../api/src/services/admin/audit/admin-audit-read.service.ts'
    ),
  ]);

  assert.match(
    historySource,
    /minDate=\{data\?\.earliestCreatedAt \?\? undefined\}/
  );

  assert.match(drawerSource, /minDate=\{minDate\}/);
  assert.match(drawerSource, /disabled=\{!minDate\}/);

  assert.match(
    serviceSource,
    /AdminAuditLog\.findOne\(scopeFilter\)[\s\S]*?sort\(\{ createdAt: 1, _id: 1 \}\)[\s\S]*?earliestCreatedAt/
  );
});

//===================================================================

test('shared activity presentation delegates navigation and legacy private reads to the cabinet adapter', async () => {
  const [controller, view, modal, navigation] = await Promise.all([
    read('./ActivityHistory.tsx'),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
    ),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
    ),

    read('../../../../../packages/validation/src/audit/activity-navigation.ts'),
  ]);

  assert.match(controller, /<ActivityHistoryView/);
  assert.match(controller, /loadLegacyComment=\{loadLegacyComment\}/);
  assert.match(controller, /actorHref: getAdminAuditActorHref/);
  assert.match(view, /label="Changed by"/);
  assert.match(view, /extraSearch/);
  assert.match(modal, /!loadLegacyComment/);
  assert.match(navigation, /pageLocation:/);

  assert.doesNotMatch(
    view + modal + navigation,
    /@\/lib\/|\/admin\/|getAdminPharmacyComments|fetch\(/
  );
});

//===================================================================

test('Client activity uses only client-scoped reads and mounts behind both permissions', async () => {
  const [adapter, client, drawer] = await Promise.all([
    read('./ActivityHistory.tsx'),

    read(
      '../clients/AdminClientDetailsPlaceholder/AdminClientDetailsPlaceholder.tsx'
    ),

    read(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityFiltersDrawer.tsx'
    ),
  ]);

  assert.match(
    adapter,
    /scopeClientId\s*\? getAdminClientActivity\(\s*scopeClientId,/
  );

  assert.match(
    adapter,
    /scopeClientId\s*\? getAdminClientActivityActors\(scopeClientId,/
  );

  assert.match(
    adapter,
    /scopeClientId\s*\? getAdminClientActivityDetails\(scopeClientId, selectedAuditId,/
  );

  assert.match(adapter, /buildAdminClientActivityPath\(/);

  assert.match(
    client,
    /canAdmin\(adminAccess, ADMIN_PERMISSIONS.clients.view\)/
  );

  assert.match(client, /canAdmin\(adminAccess, ADMIN_PERMISSIONS.audit.view\)/);
  assert.match(client, /activeTab === 'activity' && canViewActivity/);
  assert.match(client, /scopeClientId=\{clientId\}/);
  assert.match(drawer, /ADMIN_CLIENT_ACTIVITY_ACTIONS.some/);
  assert.match(drawer, /clientScoped\s*\? 'clients'/);
  assert.doesNotMatch(drawer, /!clientScoped && \(/);
  assert.match(drawer, /id="admin-audit-section-filter"/);
  assert.match(drawer, /disabled=\{!filters\.section\}/);
});

//===================================================================

test('Client cross-module links require current cabinet permissions as well as detail capabilities', async () => {
  const [detail, pharmacies, products, registry] = await Promise.all([
    read(
      '../clients/AdminClientDetailsPlaceholder/AdminClientDetailsPlaceholder.tsx'
    ),

    read('../clients/AdminClientPharmaciesTab/AdminClientPharmaciesTab.tsx'),
    read('../clients/AdminClientProductsTab/AdminClientProductsTab.tsx'),
    read('../clients/AdminClientsTable/AdminClientsTable.tsx'),
  ]);

  for (const [capability, permission] of [
    ['canViewOwners', 'pharmacyOwners'],
    ['canViewPharmacies', 'pharmacies'],
    ['canViewProducts', 'products'],
  ]) {
    assert.match(
      detail,
      new RegExp(
        `const ${capability} =\\s*Boolean\\(access\\?\\.${capability}\\) &&\\s*canAdmin\\(adminAccess, ADMIN_PERMISSIONS\\.${permission}\\.view\\)`
      )
    );

    assert.ok(detail.includes(`${capability}={${capability}}`));
  }

  assert.match(
    pharmacies,
    /canViewPharmacies \? \([\s\S]*?href=\{buildAdminPharmacyDetailUrl\(item.id\)\}/
  );

  assert.match(
    pharmacies,
    /href=\{\s*canViewPharmacies\s*\? buildAdminPharmacyDetailUrl\(item\.id\)\s*:\s*undefined\s*\}/
  );

  assert.match(
    pharmacies,
    /href=\{\s*canViewOwners\s*\? buildAdminPharmacyOwnerDetailUrl\(item\.owner\.id\)\s*:\s*undefined\s*\}/
  );

  assert.match(
    pharmacies,
    /photo=\{\s*canViewOwners\s*\? \{\s*src: item\.owner\.pictureUrl,[\s\S]*?\}\s*:\s*undefined\s*\}/
  );

  assert.match(
    products,
    /canViewProducts && item.currentProductExists \? \([\s\S]*?href=\{buildAdminProductDetailPath\(item.productId\)\}/
  );

  assert.match(
    products,
    /<EntityTableCell\s+name=\{item\.name\}\s+href=\{\s*canViewProducts && item\.currentProductExists\s*\? buildAdminProductDetailPath\(item\.productId\)\s*:\s*undefined\s*\}/
  );

  assert.match(registry, /buildAdminClientDetailPath\(client.id\)/);
});

//===================================================================

test('order history uses the same shared activity UI, exact scope for list/actors/details and canonical URL navigation', async () => {
  const source = await read('./ActivityHistory.tsx');

  assert.match(
    source,
    /if \(scopeOrderId\) \{[\s\S]*?window\.history\.replaceState[\s\S]*?buildAdminOrderHistoryPath\(scopeOrderId/
  );

  assert.match(source, /scopeOrderId \? \{ orderId: scopeOrderId \}/);

  assert.match(
    source,
    /getAdminAuditLogDetails\(selectedAuditId, \{\s*orderId: scopeOrderId/
  );

  assert.match(source, /<ActivityHistoryView/);

  assert.doesNotMatch(
    source,
    /\x60\/admin\/orders\/\$\{scopeOrderId\}\/history/
  );
});
