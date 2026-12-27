import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

//===================================================================

const read = (relative: string) =>
  readFileSync(new URL(relative, import.meta.url), 'utf8');

//===================================================================

test('14.17.4: pharmacy overview preserves four metrics and uses the shared title rating', () => {
  const page = read(
    './PharmacyDetailsPageContent/PharmacyDetailsPageContent.tsx'
  );

  assert.deepEqual(
    [...page.matchAll(/<StatsCard\s+title="([^"]+)"/g)].map(
      (match) => match[1]
    ),

    [
      'Active clients',
      'Successful orders',
      'Added products',
      'Rating / reviews',
    ]
  );

  assert.match(page, /meta=\{formatMoney\(metrics\.successfulRevenue\)/);
  assert.match(page, /value=\{metrics\.addedProductsCount\}/);

  assert.match(
    page,
    /metrics\.reviewsCount \? metrics\.rating\.toFixed\(1\) : 0/
  );

  assert.doesNotMatch(page, /className=\{css\.detailMeta\}/);
  assert.doesNotMatch(page, /Loading pharmacy status and owner/);
  assert.match(page, /<StatsLoadingSkeleton/);

  assert.match(
    page,
    /<RatingSummary\s+className=\{css\.titleRating\}\s+isLoading=\{isLoading\}\s+rating=\{metrics\?\.rating\}\s+reviewsCount=\{metrics\?\.reviewsCount \?\? 0\}/
  );

  assert.match(
    page,
    /titleDetails=\{\s*<RatingSummary[\s\S]*?\/>\s*\}\s*actions=\{/
  );

  assert.ok(page.indexOf('<RatingSummary') < page.indexOf('<StatsGrid'));

  const header = read(
    '../../../../../packages/ui/src/layout/PageHeader/PageHeader.tsx'
  );

  const headerStyles = read(
    '../../../../../packages/ui/src/layout/PageHeader/PageHeader.module.css'
  );

  // The title and rating occupy one grid item before the action wrapper at every width.
  assert.match(
    header,
    /<div className=\{css\.titleStack\}>\s*\{heading\}\s*\{titleDetails\}\s*<\/div>/
  );

  assert.ok(header.indexOf('{titleDetails}') < header.indexOf('{actions ?'));

  assert.match(
    headerStyles,
    /\.titleStack\s*\{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\);[^}]*min-width: 0;/
  );
});

//===================================================================

test('14.17.4: moderation dropdown is color-coded and transitions display canonical badges', () => {
  const actions = read(
    './PharmacyDetailsPageContent/PharmacyModerationActions.tsx'
  );

  const styles = read(
    '../profile/AdminStatusActionMenu/AdminStatusActionMenu.module.css'
  );

  assert.match(actions, /menuCss\.approveAction/);
  assert.match(actions, /menuCss\.correctionsAction/);
  assert.match(actions, /menuCss\.dangerAction/);

  // The extra badge shows Needs changes on the previous side of a returned
  // request; it must not be dropped when a new decision is being reviewed.
  assert.equal((actions.match(/<StatusBadge/g) ?? []).length, 4);
  assert.match(actions, /headerDetails=\{/);
  assert.match(actions, /label="Needs changes" tone="neutral"/);

  assert.match(
    actions,
    /PHARMACY_STATUS_PRESENTATION\[action\.option\.targetStatus\]/
  );

  assert.match(styles, /\.statusTransition/);
  assert.match(styles, /\.approveAction\s*\{/);
  assert.match(styles, /\.correctionsAction\s*\{/);
});

//===================================================================

test('14.17.4: published identity, copy controls, owner link, dates and chart are arranged without duplicates', () => {
  const info = read('./PharmacyDetailsPageContent/PharmacyInformationTab.tsx');

  const styles = read(
    './PharmacyDetailsPageContent/PharmacyInformationTab.module.css'
  );

  assert.doesNotMatch(info, /Published pharmacy identity|Published location/);
  assert.doesNotMatch(info, /label="Name"|View owner|Current status/);

  assert.match(
    styles,
    /\.detailsTable\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2/
  );

  assert.match(info, /<CopyButton/);
  assert.match(info, /navigator\.clipboard\.writeText/);

  assert.match(
    info,
    /<TextActionButton\s+href=\{buildAdminPharmacyOwnerDetailUrl\(owner\.id\)\}/
  );

  assert.match(info, /className=\{css\.ownerIdRow\}/);
  assert.doesNotMatch(info, /<PharmacySalesChart/);
  assert.doesNotMatch(info, /Published data \/ Submitted changes/);

  const page = read(
    './PharmacyDetailsPageContent/PharmacyDetailsPageContent.tsx'
  );

  assert.match(page, /activeTab === 'statistics' \? \(/);

  assert.match(
    page,
    /<PharmacySalesChart key=\{pharmacyId\} pharmacyId=\{pharmacyId\}/
  );

  assert.ok(
    page.indexOf("value: 'statistics'") < page.indexOf("value: 'orders'")
  );
});

//===================================================================

test('14.17.4: chart is pharmacy-scoped, permission-checked, lazy, cancellable and reuses canonical sales chart', () => {
  const routes = read('../../../../api/src/routes/admin/admin.routes.ts');

  const detailService = read(
    '../../../../api/src/services/admin/pharmacies/admin-pharmacy-detail-read.service.ts'
  );

  const salesStatisticsService = read(
    '../../../../api/src/services/orders/order-sales-statistics.service.ts'
  );

  const graph = read('./PharmacyDetailsPageContent/PharmacySalesChart.tsx');

  const bff = read(
    '../../app/api/admin/pharmacies/[pharmacyId]/sales-statistics/route.ts'
  );

  assert.match(
    routes,
    /'\/pharmacies\/:pharmacyId\/sales-statistics',[\s\S]*?ADMIN_PERMISSIONS\.pharmacies\.view/
  );

  assert.match(routes, /query: orderSalesStatisticsQuerySchema/);

  assert.match(
    detailService,
    /Pharmacy\.exists\(\{ _id: new Types\.ObjectId\(pharmacyId\) \}\)/
  );

  assert.match(
    detailService,
    /getOrderSalesStatisticsForPharmacyService\(pharmacyId, query\)/
  );

  assert.match(salesStatisticsService, /pharmacyId: \{ \$in: pharmacyIds\.map/);
  assert.match(salesStatisticsService, /status: 'successful'/);

  assert.match(
    salesStatisticsService,
    /Order\.aggregate<OrderSalesAggregationRow>/
  );

  assert.match(graph, /getAdminPharmacySalesStatistics\(/);
  assert.match(graph, /controller\.abort\(\)/);
  assert.match(graph, /<SalesValueChart/);

  assert.match(
    bff,
    /API_ROUTES\.admin\.pharmacyDetail\.salesStatistics\(pharmacyId\)/
  );
});
