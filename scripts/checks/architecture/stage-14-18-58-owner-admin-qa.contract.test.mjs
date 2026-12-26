import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

//===================================================================

const root = process.cwd();
const source = (name) => readFileSync(path.join(root, name), 'utf8');

//===================================================================

test('Saved owner identifiers show persistent warnings without blocking an unchanged save', () => {
  const sourceCode = source(
    'apps/pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyEditableTab.tsx'
  );

  const checks = source(
    'apps/pharmacy/src/components/pharmacies/OwnedPharmacyEditor/usePaymentAvailability.ts'
  );

  assert.match(sourceCode, /tab === 'data' \|\| tab === 'payment'/);
  assert.match(checks, /checkedFields\.length > 0/);
  assert.match(checks, /matches\[field\]\?\.length/);
});

//===================================================================

test('Read-only Admin shared details include typed and parsed matches', () => {
  assert.match(
    source('packages/types/src/admin/pharmacy-detail.ts'),
    /sharedIdentifiers/
  );

  assert.match(
    source('packages/api-client/src/response/admin-pharmacy-detail-parsers.ts'),
    /sharedIdentifiers/
  );

  const api = source(
    'apps/api/src/services/admin/pharmacies/admin-pharmacy-detail-read.service.ts'
  );

  assert.match(api, /ownerId: pharmacy\.ownerId/);

  assert.match(
    api,
    /\$match: \{ ownerId: pharmacy\.ownerId, _id: \{ \$ne: _id \} \}/
  );

  const projection = api.match(
    /\$project: \{\s*_id: 1,[\s\S]*?imageUrl: \{/
  )?.[0];

  assert.ok(
    projection,
    'Shared pharmacy identifiers must use a bounded projection'
  );

  for (const field of [
    'name',
    'phone',
    'email',
    "'bankDetails.taxId'",
    "'bankDetails.iban'",
    "'bankDetails.receiptEmail'",
  ]) {
    assert.ok(
      projection.includes(`${field}: 1`),
      `Missing ${field} in shared-details projection`
    );
  }

  const component = source(
    'apps/admin/src/components/pharmacies/PharmacyDetailsPageContent/SharedPharmacyIdentifiersNotice.tsx'
  );

  assert.match(component, /The owner uses these published values/);
});

//===================================================================

test('Unsaved changes dialog intercepts both anchor navigation and button tabs', () => {
  const hook = source(
    'apps/pharmacy/src/components/pharmacies/OwnedPharmacyEditor/useUnsavedPharmacyNavigation.ts'
  );

  const owner = source(
    'apps/pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
  );

  const tab = source(
    'apps/pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyEditableTab.tsx'
  );

  assert.match(hook, /onBeforeUnload/);
  assert.match(hook, /e-pharmacy:owned-pharmacy-tab-navigation/);
  assert.match(owner, /cancelable:\s*true/);
  assert.match(tab, /Leave pharmacy editor\?/);
});

//===================================================================

test('Admin search APIs and UI use page-based lazy loading', () => {
  for (const file of [
    'apps/admin/src/components/pharmacies/PharmacySearch/PharmacySearch.tsx',
    'apps/admin/src/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch.tsx',
  ]) {
    const code = source(file);
    assert.match(code, /hasMoreOptions=/);
    assert.match(code, /onLoadMore=/);
    assert.match(code, /isLoadingMore=/);
    assert.match(code, /onLoadMore=\{search.loadMore\}/);
  }

  assert.match(
    source('apps/admin/src/lib/search/use-admin-entity-search.ts'),
    /setRequested\(\{ key, page: page \+ 1, attempt: 0 \}\)/
  );

  for (const file of [
    'apps/api/src/services/admin/pharmacies/admin-pharmacy-registry-read.service.ts',
    'apps/api/src/services/admin/owners/admin-pharmacy-owner-registry.service.ts',
  ])
    assert.match(source(file), /\$skip: \(query\.page - 1\) \* query\.limit/);
});

//===================================================================

test('Audit timeline exposes creation separately, hides technical exists and uses matching change-type icons', () => {
  const drawer = source(
    'packages/ui/src/cabinet/ActivityHistory/ActivityFiltersDrawer.tsx'
  );

  assert.match(
    drawer,
    /withIcon\(\s*'pharmacies',\s*getAdminAuditActionLabel\(action\)\s*\)/
  );

  assert.match(drawer, /getPharmacyActivityActions/);

  const details = source(
    'packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
  );

  assert.match(details, /field === 'exists'/);
  assert.match(details, /after: 'new'/);

  assert.match(
    source('apps/api/src/services/admin/audit/admin-audit-read.service.ts'),
    /action === 'pharmacy.created'/
  );
});
