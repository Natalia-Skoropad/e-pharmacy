import assert from 'node:assert/strict';
import test from 'node:test';

import { ADMIN_PHARMACY_RATINGS } from '../../../lib/pharmacies/admin-pharmacy';

import { readOwnerTestSource as read } from './read-owner-test-source';

//===================================================================

test('owner detail route restores linked-pharmacy URL state and renders the pharmacies tab only when selected', () => {
  const page = read('../../app/admin/pharmacy-owners/[ownerId]/page.tsx');

  const detail = read(
    './PharmacyOwnerDetailsPageContent/OwnerDetailTabPanel.tsx'
  );

  assert.match(page, /parseAdminPharmacyOwnerPharmaciesSearchParams/);
  assert.match(page, /initialPharmaciesState/);
  assert.match(detail, /case ['"]pharmacies['"]:/);

  assert.match(
    detail,
    /<LinkedPharmaciesTab\s+key=\{ownerId\}\s+ownerId=\{ownerId\}/
  );

  assert.match(detail, /initialState=\{initialPharmaciesState\}/);

  const filtered = read(
    '../../app/admin/pharmacy-owners/[ownerId]/[...filters]/page.tsx'
  );

  assert.match(
    filtered,
    /parseAdminPharmacyOwnerPharmaciesSegments\(segments, query\)/
  );

  assert.match(
    filtered,
    /canonical !== encodedIncoming \|\| Object\.keys\(query\)\.length\)\s*redirect\(canonical\)/
  );

  assert.match(page, /redirect\(\s*buildAdminPharmacyOwnerPharmaciesUrl/);

  assert.match(
    read('./PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs.tsx'),
    /value: 'pharmacies',[\s\S]*?label: 'Pharmacies'/
  );
});

//===================================================================

test('linked pharmacies tab is URL-driven and includes search, modal filters, rows count and pagination', () => {
  const tab = read('./PharmacyOwnerDetailsPageContent/LinkedPharmaciesTab.tsx');

  assert.match(tab, /getAdminPharmacyOwnerPharmacies/);
  assert.match(tab, /buildAdminPharmacyOwnerPharmaciesApiParams/);
  assert.match(tab, /buildAdminPharmacyOwnerPharmaciesUrl/);
  assert.match(tab, /useOwnerRegistry\(\{\s*scopeKey: ownerId,/);
  assert.match(tab, /onRetry=\{retry\}/);
  assert.match(tab, /PharmacySearch/);
  assert.match(tab, /Linked pharmacies/);
  assert.match(tab, /ProfileResourceState/);
  assert.match(tab, /LinkedPharmaciesFiltersDrawer/);
  assert.match(tab, /RowsPerPageSelect/);
  assert.match(tab, /CountLabel/);
  assert.match(tab, /PaginationView/);
  assert.match(tab, /page: 1/);
  // Statistics belong to the same list resource. The selected pharmacy
  // scopes them independently of the status, page and other row filters.
  assert.match(
    tab,
    /dataState\?\.search\s*===\s*state\.search\s*\?\s*\(\s*data\?\.statistics\s*\?\?\s*null\s*\)\s*:\s*null/
  );
  assert.match(
    tab,
    /<PharmacyStatusCards[\s\S]*?status=\{state\.status\}[\s\S]*?navigate\(\{ \.\.\.state, status, page: 1 \}\)/
  );
  assert.match(tab, /<StatsLoadingSkeleton/);

  const registry = read('../../lib/pharmacy-owners/use-owner-registry.ts');
  assert.match(registry, /result\.requestKey\.reloadVersion === reloadVersion/);
  assert.match(registry, /setResult\(\{ requestKey: key, state, data: response, error \}\)/);

});

//===================================================================

test('linked pharmacy filter drawer exposes created date, all canonical statuses and exact rating bands', () => {
  const drawer = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesFiltersDrawer.tsx'
  );

  assert.match(drawer, /DateFilter/);
  assert.match(drawer, /Created date/);
  assert.match(drawer, /PHARMACY_STATUSES/);
  assert.match(drawer, /PHARMACY_STATUS_PRESENTATION\[status\]\.label/);
  assert.match(drawer, /ADMIN_PHARMACY_RATINGS\.map/);

  assert.deepEqual(ADMIN_PHARMACY_RATINGS, [
    '0-0.9',
    '1-1.9',
    '2-2.9',
    '3-3.9',
    '4-5',
  ]);
});

//===================================================================

test('linked pharmacy search reuses the registry SearchableSelect and limits suggestions to the owner', () => {
  const search = read('../pharmacies/PharmacySearch/PharmacySearch.tsx');

  const linked = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesTab.tsx'
  );

  const hook = read('../../lib/search/use-admin-entity-search.ts');

  assert.match(search, /SearchableSelect/);

  assert.match(
    linked,
    /<PharmacySearch[\s\S]*?ownerId=\{ownerId\}[\s\S]*?ownerScoped/
  );

  assert.match(
    search,
    /getAdminPharmacyOwnerLinkedPharmacyOptions\(\s*ownerId,\s*params,\s*\{\s*signal\s*\}\s*\)/
  );

  assert.match(
    search,
    /const params = \{ pharmacyId: id, limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE \}/
  );

  assert.match(search, /onRetryOptions=\{search.retry\}/);

  assert.match(
    hook,
    /source\s*\.loadSelected\(\s*value,\s*controller\.signal\s*\)/
  );

  assert.match(hook, /if \(selectionFailed\) setSelection\(null\)/);

  assert.match(
    hook,
    /selectionMissing\s*=\s*Boolean\(\s*selected\s*&&\s*!selected\.failed\s*&&\s*!selected\.item\s*\)/
  );

  assert.match(linked, /if \(!isFiltersOpen \|\| locations\) return/);
  assert.match(linked, /getAdminPharmacyOwnerLinkedPharmacyLocations/);

  assert.match(
    linked,
    /rows: null,\s*error: 'Pharmacy locations could not be loaded.'/
  );

  assert.match(linked, /locations\?\.rows \?\? \[\]/);
  assert.match(linked, /onRetryLocations=\{retryLocations\}/);
  assert.match(linked, /locationRequests.cancel\(\);\s*setLocationsVersion/);

  assert.match(
    linked,
    /readOwnerResource\(\s*request,\s*\(signal\)\s*=>\s*getAdminPharmacyOwnerLinkedPharmacyLocations\(ownerId, \{ signal \}\)/
  );

  assert.match(
    linked,
    /\(rows\) => setLocationsSnapshot\(\{ key: locationsKey, rows, error: null \}\)/
  );

  assert.match(
    linked,
    /subscribeToOwnerResourceRefresh\(ownerId,[\s\S]*?resource === 'status'\) retry\(\)/
  );

  assert.doesNotMatch(linked, /loadCompletePharmacyLocations/);
});

//===================================================================

test('linked pharmacy order metrics use the pharmacy-scoped help contract', () => {
  const table = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesTable.tsx'
  );

  assert.match(table, /<OrderMetricsTooltip\b[^>]*scope="pharmacy"/);
});
