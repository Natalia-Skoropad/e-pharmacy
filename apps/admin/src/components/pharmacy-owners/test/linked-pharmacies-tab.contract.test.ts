import assert from 'node:assert/strict';
import test from 'node:test';

import { readOwnerTestSource as read } from './read-owner-test-source';

//===================================================================

test('owner detail route restores linked-pharmacy URL state and renders the pharmacies tab only when selected', () => {
  const page = read('../../app/admin/pharmacy-owners/[ownerId]/page.tsx');

  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  assert.match(page, /parseAdminPharmacyOwnerPharmaciesSearchParams/);
  assert.match(page, /initialPharmaciesState/);
  assert.match(detail, /activeTab === ['"]pharmacies['"]/);
  assert.match(detail, /<LinkedPharmaciesTab/);
  assert.match(detail, /initialState=\{initialPharmaciesState\}/);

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
  assert.match(tab, /PharmacySearch/);
  assert.match(tab, /Linked pharmacies/);
  assert.match(tab, /ProfileResourceState/);
  assert.match(tab, /LinkedPharmaciesFiltersDrawer/);
  assert.match(tab, /RowsPerPageSelect/);
  assert.match(tab, /CountLabel/);
  assert.match(tab, /PaginationView/);
  assert.match(tab, /page: 1/);
});

//===================================================================

test('linked pharmacy filter drawer exposes created date, all canonical statuses and exact rating bands', () => {
  const drawer = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesFiltersDrawer.tsx'
  );

  assert.match(drawer, /DateFilter/);
  assert.match(drawer, /Created date/);
  assert.match(drawer, /ADMIN_OWNER_PHARMACY_STATUSES/);
  assert.match(drawer, /PHARMACY_STATUS_PRESENTATION\[status\]\.label/);

  for (const rating of ['0-0.9', '1-1.9', '2-2.9', '3-3.9', '4-5']) {
    assert.match(
      drawer,
      new RegExp(`value: ['"]${rating.replace('.', '\\.')}['"]`)
    );
  }
});

//===================================================================

test('linked pharmacy search reuses the registry SearchableSelect and limits suggestions to the owner', () => {
  const search = read('../pharmacies/PharmacySearch/PharmacySearch.tsx');

  const linked = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesTab.tsx'
  );

  assert.match(search, /SearchableSelect/);
  assert.match(linked, /loadOptions=\{loadOwnerPharmacyOptions\}/);
  assert.match(linked, /getAdminPharmacyOwnerPharmacies\(\s*ownerId,/);
});

//===================================================================

test('linked pharmacy order metrics use the pharmacy-scoped help contract', () => {
  const table = read(
    './PharmacyOwnerDetailsPageContent/LinkedPharmaciesTable.tsx'
  );

  assert.match(table, /<OrderMetricsTooltip\b[^>]*scope="pharmacy"/);
});
