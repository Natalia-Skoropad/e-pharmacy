import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

//===================================================================

const componentPath = path.resolve(
  process.cwd(),
  'src/components/orders/OrdersPageContent/OrdersPageContent.tsx'
);

//===================================================================

test('Orders registry derives selected pharmacy, filters and pagination from route state', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /parseOrdersSegments\(\{ filters: segments \}\)/);

  assert.match(
    source,
    /parseOrdersPaginationSegments\(\{ filters: segments \}\)/
  );

  assert.match(source, /buildOrdersPath\(nextFilters/);

  assert.match(
    source,
    /buildEmbeddedOrdersPath\(embeddedPharmacyId, nextFilters, pagination\)/
  );

  assert.match(source, /pathname\.startsWith/);
  assert.match(source, /scope: embedded \? undefined : 'owner'/);
  assert.match(source, /embeddedReady/);
  assert.match(source, /embeddedPharmacyId/);
  assert.match(source, /pharmacyId: filters\.pharmacyId \|\| undefined/);

  assert.match(
    source,
    /clientId: embeddedClientId \|\| filters.clientId \|\| undefined/
  );

  assert.match(source, /orderId: filters.orderId \|\| undefined/);
  assert.doesNotMatch(source, /useDebouncedValue/);
});

//===================================================================

test('Orders page accepts the canonical backend page through a URL replacement', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(
    source,
    /if\s*\(result\.perPage\s*!==\s*params\.perPage\)\s*\{\s*throw new Error/
  );

  assert.match(source, /result\.page\s*!==\s*params\.page/);
  assert.match(source, /router\.replace\(canonical, \{ scroll: false \}\)/);

  assert.match(
    source,
    /buildEmbeddedOrdersPath\(embeddedPharmacyId, filters, \{\s*page: result.page,\s*perPage,\s*\}\)/
  );

  assert.doesNotMatch(source, /setCurrentPage\(response.page\)/);
});

//===================================================================

test('Orders page has independent scoped selectors, statistics and loading states', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /<OwnedPharmacySearch/);
  assert.match(source, /statisticsContext="orders"/);
  assert.match(source, /<OrderScopeSearch[\s\S]*?kind="client"/);
  assert.match(source, /<OrderScopeSearch[\s\S]*?kind="order"/);
  assert.match(source, /<StatsLoadingSkeleton/);
  assert.match(source, /<ProfileResourceState/);
  assert.match(source, /fullWidthOnMobile/);
});

//===================================================================

// Embedded Orders keeps its local URL and does not display a selection-level loader.
test('embedded Orders preserves the detail URL and uses only content loaders', async () => {
  const source = await readFile(componentPath, 'utf8');

  const detail = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
    ),
    'utf8'
  );

  assert.match(source, /buildEmbeddedOrdersPath\(embeddedPharmacyId, next/);
  assert.match(source, /buildEmbeddedOrdersPath\(embeddedPharmacyId, filters/);
  assert.match(source, /embedded && !embeddedReady/);
  assert.doesNotMatch(detail, /Selecting pharmacy/);
  assert.match(detail, /visibleTab !== 'comments' && visibleTab !== 'orders'/);
  assert.match(detail, /: visibleTab === 'orders' \? \(/);
  assert.doesNotMatch(detail, /pharmacy && visibleTab === 'orders'/);

  assert.match(
    detail,
    /embeddedReady=\{!selectionLoading && selectedId === pharmacyId\}/
  );
});

//===================================================================

// Shared Orders registry is also used on a specific product, without making
// filters global or changing the owner-scoped access boundary.
test('related product Orders scopes table, statistics and search options by product and keeps its route', async () => {
  const source = await readFile(componentPath, 'utf8');

  const table = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/orders/OrdersTable/OrdersTable.tsx'
    ),
    'utf8'
  );

  const search = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/orders/OrderScopeSearch/OrderScopeSearch.tsx'
    ),
    'utf8'
  );

  const detail = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/products/OwnProductDetailsPageContent/OwnProductDetailsPageContent.tsx'
    ),
    'utf8'
  );

  const client = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/clients/ClientDetailsPageContent/ClientDetailsPageContent.tsx'
    ),
    'utf8'
  );

  assert.match(source, /productId: relatedProductId \|\| undefined/);

  assert.match(
    source,
    /buildRelatedProductOrdersPath\(\s*relatedProductId,\s*nextFilters,\s*pagination\s*\)/
  );

  assert.match(source, /productId=\{relatedProductId\}/);

  const sharedTable = await readFile(
    path.resolve(
      process.cwd(),
      '../../packages/ui/src/cabinet/OrderRegistryTable/OrderRegistryTable.tsx'
    ),
    'utf8'
  );

  assert.match(sharedTable, /key: 'pharmacy'/);
  assert.match(table, /<OrderRegistryTable/);
  assert.match(table, /getOrderProductSelection\(order\.items, productId\)/);
  assert.match(search, /productId: productId \|\| undefined/);
  assert.match(detail, /activeTab === 'related-orders' && !error/);
  assert.match(client, /<OrdersPageContent embeddedClientId=\{clientId\}/);

  const adapter = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/orders/OrdersFiltersDrawer/OrdersFiltersDrawer.tsx'
    ),
    'utf8'
  );

  assert.match(adapter, /<OrderFiltersDrawer/);
  assert.match(adapter, /\{\.\.\.props\}/);
  assert.match(adapter, /onChange\(\{ \.\.\.filters, \.\.\.next \}\)/);

  const drawer = await readFile(
    path.resolve(
      process.cwd(),
      '../../packages/ui/src/overlays/OrderFiltersDrawer/OrderFiltersDrawer.tsx'
    ),
    'utf8'
  );

  assert.match(source, /id="related-orders-pharmacy-search"/);
  assert.match(source, /relatedProduct=\{Boolean\(relatedProductId\)\}/);

  assert.match(
    source,
    /\{\s*!embeddedClientId\s*&&\s*filters\.pharmacyId\s*\?\s*\(/
  );

  assert.match(sharedTable, /allColumns\.filter/);
  assert.match(drawer, /!relatedProduct/);
});

//===================================================================

test('product related orders renders a scoped selector, trimmed filters, columns and creation control', async () => {
  const source = await readFile(componentPath, 'utf8');

  const drawer = await readFile(
    path.resolve(
      process.cwd(),
      '../../packages/ui/src/overlays/OrderFiltersDrawer/OrderFiltersDrawer.tsx'
    ),
    'utf8'
  );

  const sharedTable = await readFile(
    path.resolve(
      process.cwd(),
      '../../packages/ui/src/cabinet/OrderRegistryTable/OrderRegistryTable.tsx'
    ),
    'utf8'
  );

  const priceChangeModal = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/orders/OrderDetailsPageContent/OrderPriceChangeModal.tsx'
    ),
    'utf8'
  );

  assert.match(source, /id="related-orders-pharmacy-search"/);
  assert.match(source, /relatedProduct=\{Boolean\(relatedProductId\)\}/);

  assert.match(
    source,
    /\{\s*!embeddedClientId\s*&&\s*filters\.pharmacyId\s*\?\s*\(\s*<Button\b/
  );

  assert.match(drawer, /!relatedProduct/);
  assert.match(sharedTable, /allColumns\.filter/);
  assert.match(sharedTable, /'clientComment'/);

  assert.match(
    priceChangeModal,
    /If you add it again, the updated price will apply/
  );
});

//===================================================================

test('client Orders and new-order navigation stay explicitly scoped without a global pharmacy query', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(
    source,
    /buildClientOrdersPath\(embeddedClientId, nextFilters, pagination\)/
  );

  assert.match(
    source,
    /<OwnedPharmacySearch\s+id="client-orders-pharmacy-search"\s+label="Pharmacy search"\s+ownerOnly[\s\S]*?<OrderScopeSearch[\s\S]*?kind="order"/
  );

  assert.match(source, /hideClient=\{Boolean\(embeddedClientId\)\}/);
  assert.match(source, /getPharmacyNewOrderPath\(filters\.pharmacyId\)/);
  assert.doesNotMatch(source, /orders\/new\?pharmacyId/);
});

//===================================================================

test('order registry navigates directly and keeps counts zero until the current response', async () => {
  const source = await readFile(componentPath, 'utf8');

  const table = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/orders/OrdersTable/OrdersTable.tsx'
    ),
    'utf8'
  );

  assert.doesNotMatch(source, /selectCurrentPharmacy|onOpenOrder=/);

  assert.match(
    source,
    /segments !== null &&\s*\(embeddedClientId\s*\? isClientOrdersFilterRoute\(segments\)\s*: isOrdersFilterRoute\(segments\)\)/
  );

  assert.match(
    source,
    /if \(!isRegistryPath \|\| \(embedded && !embeddedReady\)\)/
  );

  assert.match(
    source,
    /if \(!isRegistryPath && !isEmbeddedRegistry\) return null/
  );

  assert.match(
    source,
    /router\.push\(getPharmacyNewOrderPath\(filters\.pharmacyId\)\)/
  );

  assert.match(table, /orderHref: getPharmacyOrderPath\(order\.id\)/);
  assert.doesNotMatch(table, /event\.preventDefault|onOpenOrder/);

  assert.match(
    source,
    /shown=\{!isLoading && !isError \? resource\.orders\.length : 0\}/
  );

  assert.match(
    source,
    /total=\{!isLoading && !isError \? resource\.totalOrders : 0\}/
  );

  const sharedTable = await readFile(
    path.resolve(
      process.cwd(),
      '../../packages/ui/src/cabinet/OrderRegistryTable/OrderRegistryTable.tsx'
    ),
    'utf8'
  );

  assert.match(sharedTable, /minWidth=\{960\}/);
  assert.doesNotMatch(table, /showOwner/);
});

//===================================================================

test('embedded order tabs retain the loading table during pathname transitions', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(
    source,
    /Boolean\(\s*embedded \|\| embeddedClientId \|\| relatedProductId\s*\)/
  );

  assert.match(source, /const isLoading =\s*!isRegistryPath \|\|/);

  assert.match(
    source,
    /if \(!isRegistryPath && !isEmbeddedRegistry\) return null/
  );

  assert.match(
    source,
    /if \(!isRegistryPath \|\| \(embedded && !embeddedReady\)\)/
  );
});

//===================================================================

test('select pharmacy counts as an optional order filter and Reset retains only fixed pharmacy scope', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(
    source,
    /activeFiltersCount = countTrueConditions\(\s*!embedded && Boolean\(filters.pharmacyId\)/
  );

  assert.match(source, /activeCount=\{activeFiltersCount\}/);
  assert.match(source, /hasActiveFilters=\{hasActiveFilters\}/);

  assert.match(
    source,
    /onReset=\{\(\) =>[\s\S]*?\.\.\.DEFAULT_ORDERS_FILTERS,[\s\S]*?embedded[\s\S]*?embeddedPharmacyId/
  );

  const table = await readFile(
    path.resolve(
      process.cwd(),
      '../../packages/ui/src/cabinet/OrderRegistryTable/OrderRegistryTable.tsx'
    ),
    'utf8'
  );

  assert.match(
    table,
    /key: 'orderNumber'[\s\S]*?width: '120px'[\s\S]*?style=\{\{ \.\.\.breakableNameStyle, maxWidth: '110px' \}\}/
  );

  assert.match(table, /overflowWrap: 'anywhere'/);
});

//===================================================================

test('order search and registry discard superseded request generations and scope dates', async () => {
  const source = await readFile(componentPath, 'utf8');

  const search = await readFile(
    path.resolve(
      process.cwd(),
      'src/components/orders/OrderScopeSearch/OrderScopeSearch.tsx'
    ),
    'utf8'
  );

  assert.match(source, /completedParams !== params/);

  // A→B→A requires a new generation even when the scope string repeats.
  assert.match(
    source,
    /const dateContextKey\s*=\s*JSON\.stringify\(\s*\[\s*params\.scope,\s*params\.pharmacyId,\s*params\.productId,\s*params\.clientId,?\s*\]\s*\)/
  );

  assert.match(
    source,
    /useMemo\(\s*\(\)\s*=>\s*\(\{\s*key:\s*dateContextKey\s*,?\s*\}\)\s*,\s*\[\s*dateContextKey\s*,?\s*\]\s*,?\s*\)/
  );

  assert.match(source, /completedDateGeneration\s*===\s*dateGeneration/);

  assert.equal(
    (source.match(/setCompletedDateGeneration\(\s*dateGeneration\s*\)/g) ?? [])
      .length,
    2
  );

  assert.match(source, /resource\.status === 'success'/);

  assert.match(
    search,
    /request\.search\s*===\s*debouncedSearch\s*&&\s*suggestions\?\.query\s*===\s*request/
  );

  assert.match(search, /requestController\.current/);

  assert.match(
    search,
    /current\?\.query\s*===\s*request\s*&&\s*current\.page\s*===\s*page\s*-\s*1/
  );

  const loadMore = search
    .split('const loadMore = () =>')[1]!
    .split('const isClient')[0]!;

  assert.match(loadMore, /\{ signal: controller\.signal \}/);
  assert.match(loadMore, /if \(controller\.signal\.aborted\) return/);
  assert.match(loadMore, /if \(!controller\.signal\.aborted\)/);
});
