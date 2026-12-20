import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

async function readComponent(relativePath: string): Promise<string> {
  return readFile(new URL(relativePath, import.meta.url), 'utf8');
}

//===================================================================

test('keeps pharmacy status badges on typed domain maps', async () => {
  const [orders, clients, products, requests, requestBadges, profile] =
    await Promise.all([
      readComponent('./orders/OrdersTable/OrdersTable.tsx'),
      readComponent('./clients/ClientsTable/ClientsTable.tsx'),
      readComponent('./products/OwnProductsTable/OwnProductsTable.tsx'),

      readComponent(
        './product-requests/ProductRequestsTable/ProductRequestsTable.tsx'
      ),

      readComponent('./product-requests/ProductRequestStatusBadges.tsx'),

      readComponent(
        './profile/PharmacyProfilePageContent/PharmacyProfilePageContent.tsx'
      ),
    ]);

  assert.match(orders, /statusPresentation: ORDER_STATUS_PRESENTATION/);
  assert.match(orders, /deliveryLabels: DELIVERY_METHOD_LABELS/);
  assert.match(orders, /paymentLabels: PAYMENT_METHOD_LABELS/);
  assert.match(orders, /createdByLabels: ORDER_CREATED_BY_LABELS/);

  const sharedOrders = await readComponent(
    '../../../../packages/ui/src/cabinet/OrderRegistryTable/OrderRegistryTable.tsx'
  );

  assert.match(
    sharedOrders,
    /presentation.statusPresentation\[order\.status\]/
  );

  assert.match(
    sharedOrders,
    /presentation.deliveryLabels\[order\.deliveryMethod\]/
  );

  assert.match(
    sharedOrders,
    /presentation.paymentLabels\[order\.paymentMethod\]/
  );

  assert.match(clients, /statusPresentation=\{USER_STATUS_PRESENTATION\}/);

  const sharedClients = await readComponent(
    '../../../../packages/ui/src/cabinet/ClientRegistryTable/ClientRegistryTable.tsx'
  );

  assert.match(sharedClients, /statusPresentation\[client\.status\]/);
  assert.match(products, /PRODUCT_STATUS_PRESENTATION\[product\.status\]/);
  assert.match(requests, /<ProductRequestStatusBadges request=\{request\} \/>/);

  assert.match(
    requestBadges,
    /PRODUCT_REQUEST_STATUS_PRESENTATION\[request\.status\]/
  );

  assert.match(profile, /USER_STATUS_PRESENTATION\[user\.status\]/);
  assert.doesNotMatch(profile, /PHARMACY_STATUS_PRESENTATION/);

  assert.doesNotMatch(
    [orders, clients, products, requests, requestBadges, profile].join('\n'),
    /getStatusPresentation/
  );
});

//===================================================================

test('keeps pharmacy app-level status pages visually aligned with client status design', async () => {
  const [errorPage, notFoundPage] = await Promise.all([
    readComponent('../app/error.tsx'),
    readComponent('../app/not-found.tsx'),
  ]);

  for (const source of [errorPage, notFoundPage]) {
    assert.match(source, /variant="brand"/);
    assert.match(source, /landmark="main"/);
    assert.match(source, /image=\{STATUS_PAGE_IMAGE\}/);
    assert.match(source, /\/images\/status\/status-pills\.png/);
    assert.match(source, /width: 749/);
    assert.match(source, /height: 508/);
  }

  assert.match(notFoundPage, /secondaryAction=\{\{/);
  assert.match(notFoundPage, /PHARMACY_ROUTES\.PRODUCTS/);
  assert.doesNotMatch([errorPage, notFoundPage].join('\n'), /\.module\.css/);
});

//===================================================================

test('pharmacy product tables and detail cards share the unpublished changes badge', async () => {
  const sources = await Promise.all(
    [
      './products/OwnProductsTable/OwnProductsTable.tsx',
      './products/OwnProductDetailsPageContent/OwnProductDetailsTab.tsx',
      './all-products/AllProductsTable/AllProductsTable.tsx',
      './all-products/AllProductDetailsPageContent/AllProductDetailsPageContent.tsx',
      './clients/ClientDetailsPageContent/ClientDetailTableColumns.tsx',
    ].map(readComponent)
  );

  for (const source of sources) {
    assert.match(
      source,
      /<ProductStatusBadges[\s\S]*?hasUnpublishedChanges=\{/
    );
  }
});
