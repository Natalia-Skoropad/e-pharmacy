import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

//===================================================================

const read = (name: string) =>
  readFileSync(join(process.cwd(), 'src', name), 'utf8');

//===================================================================

test('pharmacy detail does not show global selection and Clients has its own section header', () => {
  const detail = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
  );

  const selector = read(
    'components/layout/PharmacyShell/PharmacySelectionControls.tsx'
  );

  const clients = read(
    'components/clients/ClientsPageContent/ClientsPageContent.tsx'
  );

  assert.match(selector, /getPharmacyIdFromDetailPath\(pathname\)/);
  assert.match(detail, /<ProfileSectionHeader/);
  assert.match(detail, /visibleTab === 'clients'/);
  assert.match(clients, /!embedded \? \(\s*<PageHeader/);
  assert.match(clients, /<StatsLoadingSkeleton/);

  assert.match(
    clients,
    /isLoading=\{clientsStatus === 'idle' \|\| clientsStatus === 'loading'\}/
  );
});

//===================================================================

test('nested Clients route keeps filters, search and paging within the selected pharmacy', () => {
  const page = read(
    'components/clients/ClientsPageContent/ClientsPageContent.tsx'
  );

  const search = read(
    'components/clients/OwnerClientSearch/OwnerClientSearch.tsx'
  );

  const route = read('app/pharmacy/pharmacies/[...filters]/page.tsx');

  assert.match(route, /parseClientsSegments/);
  assert.match(route, /parseClientsPaginationSegments/);
  assert.match(route, /initialClientFilters=\{clientFilters\}/);

  assert.match(
    page,
    /router\.replace\(\s*buildClientsPath\(routeFilters, basePath/
  );

  assert.match(
    page,
    /resetHref=\{buildClientsPath\(\s*\{ \.\.\.DEFAULT_CLIENTS_FILTERS, pharmacyId: filters\.pharmacyId \},\s*basePath/
  );

  assert.match(page, /embedded=\{embedded\}/);

  assert.match(
    search,
    /scope: productId \|\| !embedded \? 'owner' : undefined/
  );

  assert.match(page, /fullWidthOnMobile/);
});

//===================================================================

test('pharmacy-specific product requests route and tab are removed, without changing owner requests', () => {
  const url = read('lib/pharmacies/owned-pharmacy-url.ts');

  const detail = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
  );

  assert.doesNotMatch(url, /'product-requests'/);

  assert.doesNotMatch(
    detail,
    /<ProductRequestsPageContent|value: 'product-requests'/
  );

  assert.match(read('lib/routes/pharmacy-routes.ts'), /PRODUCT_REQUESTS:/);
});

//===================================================================

test('sales chart error uses shared resource state with retry', () => {
  const chart = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacySalesChart.tsx'
  );

  assert.match(chart, /variant="error"/);
  assert.match(chart, /sideActionOnDesktop/);
  assert.match(chart, /onRetry=\{\(\) => setRetry/);
});

//===================================================================

test('pharmacy sales chart belongs only to Statistics, before Orders', () => {
  const page = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
  );

  const info = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyInformationTab.tsx'
  );

  const chart = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacySalesChart.tsx'
  );

  assert.ok(
    page.indexOf("value: 'statistics'") < page.indexOf("value: 'orders'")
  );

  assert.match(
    page,
    /visibleTab === 'statistics'[\s\S]*?<OwnedPharmacySalesChart/
  );

  assert.doesNotMatch(info, /<OwnedPharmacySalesChart/);

  assert.match(
    chart,
    /buildOwnedPharmacyDetailUrl\(pharmacyId, 'statistics'\)/
  );
});

//===================================================================

test('pharmacy title uses shared rating and independent Statistics and Activity loading states', () => {
  const detail = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
  );

  const chart = read(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacySalesChart.tsx'
  );

  assert.match(
    detail,
    /<RatingSummary\s+className=\{css\.titleRating\}\s+isLoading=\{loading\}\s+rating=\{detail\?\.metrics\?\.rating\}\s+reviewsCount=\{detail\?\.metrics\?\.reviewsCount \?\? 0\}/
  );

  assert.match(
    detail,
    /titleDetails=\{\s*<RatingSummary[\s\S]*?\/>\s*\}\s*actions=\{/
  );

  assert.ok(detail.indexOf('<RatingSummary') < detail.indexOf('<StatsGrid'));

  const loadingGuard = detail.match(
    /\{loading &&\s*!\[([\s\S]*?)\]\.includes\(visibleTab\)/
  )?.[1];

  assert.ok(loadingGuard);

  for (const tab of [
    'comments',
    'clients',
    'products',
    'orders',
    'statistics',
    'activity',
  ]) {
    assert.ok(
      loadingGuard.includes(`'${tab}'`),
      `${tab} owns its loading state`
    );
  }

  assert.match(
    detail,
    /: visibleTab === 'statistics' \? \(\s*<OwnedPharmacySalesChart[\s\S]*?pharmacyStatus=\{pharmacy\?\.status\}/
  );

  assert.match(
    detail,
    /: visibleTab === 'activity' \? \(\s*<OwnedPharmacyActivityTab/
  );

  assert.match(chart, /pharmacyStatus\?: PharmacyStatus/);
  assert.match(chart, /if \(!pharmacyStatus \|\| hasNeverBeenActive\) return;/);

  assert.match(
    chart,
    /pharmacyStatus === 'new' \|\| pharmacyStatus === 'on_verification'/
  );

  assert.match(chart, /contentState=\{contentState\}/);
  assert.match(chart, /<SalesPeriodFilters/);
});
