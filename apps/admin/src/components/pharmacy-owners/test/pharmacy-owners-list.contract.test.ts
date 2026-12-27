import assert from 'node:assert/strict';
import test from 'node:test';

import { readOwnerTestSource as read } from './read-owner-test-source';

//===================================================================

test('pharmacy owners list page is permission-gated and URL-driven', () => {
  const page = read('../../app/admin/pharmacy-owners/page.tsx');

  const content = read(
    './PharmacyOwnersPageContent/PharmacyOwnersPageContent.tsx'
  );

  assert.match(page, /ADMIN_PERMISSIONS\.pharmacyOwners\.view/);
  assert.match(page, /parseAdminPharmacyOwnersListSearchParams/);
  assert.match(content, /buildAdminPharmacyOwnersListUrl/);
  assert.match(content, /buildAdminPharmacyOwnerListApiParams/);
  assert.match(content, /useOwnerRegistry\(\{/);
  assert.match(content, /scopeKey: 'pharmacy-owners'/);
  assert.match(content, /onRetry=\{retry\}/);
});

//===================================================================

test('pharmacy owners list covers analytics search filters pagination and distinct empty states', () => {
  const content = read(
    './PharmacyOwnersPageContent/PharmacyOwnersPageContent.tsx'
  );

  const search = read('./PharmacyOwnerSearch/PharmacyOwnerSearch.tsx');

  const filters = read(
    './PharmacyOwnersFiltersDrawer/PharmacyOwnersFiltersDrawer.tsx'
  );

  assert.match(content, /useAdminPharmacyOwnerNavigationBadge/);
  assert.doesNotMatch(content, /getAdminPharmacyOwnerSummary/);
  assert.match(content, /StatsCard/);
  assert.match(content, /status: 'new'/);
  assert.match(content, /status: 'active'/);
  assert.match(content, /status: 'blocked'/);
  assert.match(content, /RowsPerPageSelect/);
  assert.match(content, /CountLabel/);
  assert.match(content, /PaginationView/);
  assert.match(content, /page: 1/);
  assert.match(content, /<PharmacyOwnerSearch/);
  assert.match(content, /<PharmacyOwnersFiltersDrawer/);
  assert.match(content, /No pharmacy owners match the selected filters\./);
  assert.match(content, /No pharmacy owners have registered yet\./);
  assert.match(content, /Pharmacy owners could not be loaded/);
  assert.match(content, /StatsLoadingSkeleton/);
  assert.match(search, /getAdminPharmacyOwnerOptions/);

  assert.match(
    search,
    /\{ ownerId: id, limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE \}/
  );

  assert.match(search, /useAdminEntitySearch\(\{ source, value, disabled \}\)/);
  assert.match(search, /onRetryOptions=\{search.retry\}/);
  assert.match(search, /selectedFallbackLabel="Selected owner"/);
  assert.match(search, /Selected owner unavailable/);
  assert.match(search, /SearchableSelect/);
  assert.match(filters, /DateFilter/);
  assert.match(filters, /Registration date/);
  assert.match(filters, /Account status/);
  assert.match(filters, /onReset/);
});
