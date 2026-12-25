import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { clientOrderStatisticsQuerySchema } from '../../schemas/clients/client.schema';

//===============================================================

const read = (path: string) =>
  readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

//===============================================================

test('client analytics are owner-authorized and never derived from header selection', () => {
  const source = read('services/clients/client-analytics.service.ts');

  assert.match(source, /getClientByIdService\(userId, clientId, true\)/);
  assert.match(source, /getOwnedClientPharmacyIds\(userId\)/);
  assert.match(source, /client\.isDefault\s*\? ownedIds\.filter/);
  assert.match(source, /String\(id\) === client\.pharmacyId/);
  assert.match(source, /: ownedIds/);

  assert.match(
    source,
    /loadClientOrderStatistics\(clientObjectId, \{\s*kind: 'pharmacies',\s*pharmacyIds,/
  );

  const shared = read('services/clients/client-order-statistics.ts');

  assert.match(shared, /userId: clientObjectId/);
  assert.match(shared, /pharmacyId: \{ \$in: scope\.pharmacyIds \}/);

  assert.match(
    shared,
    /scope\.kind === 'pharmacies' && !scope\.pharmacyIds\.length/
  );

  assert.doesNotMatch(source, /getCurrentPharmacyId/);
});

//===============================================================

test('client order statistics initialize four statuses to zero and chart filters orders by client', () => {
  const source = read('services/clients/client-analytics.service.ts');
  const sales = read('services/orders/order-sales-statistics.service.ts');
  const shared = read('services/clients/client-order-statistics.ts');

  for (const status of ['new', 'in_progress', 'successful', 'rejected']) {
    assert.match(shared, new RegExp(`${status}: \\{ count: 0, amount: 0 \\}`));
  }

  assert.match(
    source,
    /getOrderSalesStatisticsForPharmaciesService\(\s*pharmacyIds\.map\(String\),\s*query,\s*clientId/
  );

  assert.match(
    sales,
    /clientId \? \{ userId: new Types\.ObjectId\(clientId\) \}/
  );
});

//===============================================================

test('client analytics routes validate IDs and the sales period, using authenticated BFF', () => {
  const routes = read('routes/clients/client.routes.ts');
  const controllers = read('controllers/clients/client.controller.ts');

  assert.match(routes, /'\/:clientId\/order-statistics'/);
  assert.match(routes, /'\/:clientId\/sales-statistics'/);
  assert.match(routes, /query: orderSalesStatisticsQuerySchema/);
  assert.match(routes, /query: clientOrderStatisticsQuerySchema/);

  const pharmacyId = 'a'.repeat(24);

  assert.deepEqual(clientOrderStatisticsQuerySchema.parse({}), {});

  assert.deepEqual(clientOrderStatisticsQuerySchema.parse({ pharmacyId }), {
    pharmacyId,
  });

  for (const input of [
    { pharmacyId: 'bad' },
    { pharmacyId: [pharmacyId, pharmacyId] },
    { clientId: pharmacyId },
  ])
    assert.equal(
      clientOrderStatisticsQuerySchema.safeParse(input).success,
      false
    );

  assert.match(routes, /params: clientParamsSchema/);
  assert.match(controllers, /getClientOrderStatisticsService\(/);
  assert.match(controllers, /getClientSalesStatisticsService\(/);
});

//===================================================================

test('client sales enforces selected pharmacy ownership and default-client scope', () => {
  const source = read('services/clients/client-analytics.service.ts');

  assert.match(source, /selectedPharmacyId\s*&&\s*!ownedIds\.some/);
  assert.match(source, /HTTP_STATUS\.FORBIDDEN/);
  assert.match(source, /pharmacyIds: pharmacyIds\.filter/);

  assert.match(
    source,
    /getClientAnalyticsScope\(\s*userId,\s*clientId,\s*query\.pharmacyId\s*\)/
  );
});

//===================================================================

test('global Clients use User-root reads, profile address only and retain global historical order totals', () => {
  const source = read('services/admin/clients/admin-client-read.service.ts');

  assert.match(source, /User\.aggregate<RegistryFacet>/);
  assert.match(source, /role: USER_ROLES\.CLIENT/);
  assert.match(source, /localField = '_id'/);
  assert.match(source, /localField,\s*foreignField: 'userId'/);
  assert.match(source, /scope\.kind === 'pharmacies'/);

  assert.match(
    source,
    /defaultClientPharmacyId: \{ \$in: scope\.pharmacyIds \}/
  );

  assert.match(
    source,
    /address: \{ \$cond: \['\$isDefault', '', \{ \$ifNull: \['\$address', ''\] \}\] \}/
  );

  assert.doesNotMatch(
    source,
    /delivery\.details|getCurrentPharmacyId|\$unionWith/
  );

  assert.match(
    source,
    /loadClientOrderStatistics\(clientObjectId, \{ kind: 'global' \}\)/
  );

  assert.match(source, /canChangeStatus: access\.canEdit && !row\.isDefault/);
});

//===================================================================

test('Admin client sales reuse historical aggregation without widening empty owner scopes', () => {
  const source = read('services/admin/clients/admin-client-read.service.ts');
  const sales = read('services/orders/order-sales-statistics.service.ts');

  assert.match(
    source,
    /scope.kind === 'global' \? null : scope.pharmacyIds.map\(String\)/
  );

  assert.match(sales, /if \(pharmacyIds !== null && !pharmacyIds.length\)/);
  assert.match(sales, /if \(pharmacyIds === null && !clientId\)/);
  assert.match(sales, /status: 'successful'/);
  assert.match(sales, /amount: \{ \$sum: '\$items.totalPrice' \}/);
});

//===================================================================

test('Admin Product Clients restrict matching orders before grouping and keep global registry unchanged', () => {
  const source = read('services/admin/clients/admin-client-read.service.ts');

  assert.match(source, /status: 'successful', 'items.productId': productId/);
  assert.match(source, /cond: \{ \$eq: \['\$\$item.productId', productId\] \}/);

  assert.match(
    source,
    /productOrderAmount: \{ \$sum: '\$matchingProductItems.totalPrice' \}/
  );

  assert.match(
    source,
    /productOrderQuantity: \{ \$sum: '\$matchingProductItems.quantity' \}/
  );

  assert.match(source, /lastOrderAt: \{ \$max: '\$createdAt' \}/);

  assert.match(
    source,
    /if \(productId\) \{[\s\S]*?stages.push\(\{ \$match: \{ 'orderMetrics.0': \{ \$exists: true \} \} \}\)/
  );

  assert.match(
    source,
    /const dateField = productId \? 'firstOrderAt' : 'createdAt'/
  );

  assert.match(source, /Product.exists\(\{ _id: id \}\)/);

  assert.match(
    source,
    /if\s*\(\s*scope\.kind === 'pharmacies'\s*&&\s*scope\.pharmacyIds\.length === 0\s*\)\s*\{\s*return \[\{ \$match: \{ _id: \{ \$in: \[\] \} \} \}\]/
  );
});

//===================================================================

test('global registry hydrates orders after pagination only when membership and filters are order-independent', () => {
  const source = read('services/admin/clients/admin-client-read.service.ts');

  assert.match(
    source,
    /const deferOrderMetrics =\s*scope\.kind === 'global' && !productId && !query\.successfulOrders/
  );

  assert.match(source, /deferOrderMetrics \? 'options' : 'metrics'/);
  assert.match(source, /\{ \$limit: query\.perPage \},\s*\.\.\.pageMetrics/);

  assert.match(
    source,
    /buildOrderMetricsLookup\(scope, 'metrics', undefined, 'metricClientId'\)/
  );

  assert.match(source, /\{ \$set: orderMetricFields \}/);
  assert.match(source, /\{ \$unset: \['metricClientId', 'orderMetrics'\] \}/);

  assert.equal(
    source.match(/if \(total > 0 && pagination\.page !== query\.page\)/g)
      ?.length,
    2
  );
});
