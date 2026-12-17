import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

async function readClientFile(fileName: string): Promise<string> {
  return readFile(
    resolve(process.cwd(), 'src/services/clients', fileName),
    'utf8'
  );
}

//===================================================================

async function readOrderModel(): Promise<string> {
  return readFile(
    resolve(process.cwd(), 'src/models/orders/order.model.ts'),
    'utf8'
  );
}

//===================================================================

test('client list derives canonical metrics before applying first-order filters', async () => {
  const source = await readClientFile('client-registry-aggregation.ts');

  const rowsStart = source.indexOf(
    'async function getClientRowsForPharmacies('
  );

  const rowsEnd = source.indexOf(
    '//===============================================================',
    rowsStart + 10
  );

  const rowsSource = source.slice(rowsStart, rowsEnd);

  assert.match(
    await readClientFile('client-registry-filters.ts'),
    /match\.firstOrderAt\s*=\s*\{/
  );

  assert.doesNotMatch(rowsSource, /orderFilter\.createdAt/);
  assert.doesNotMatch(rowsSource, /Order\.find\(/);
  assert.match(rowsSource, /firstOrderAt:\s*\{ \$min: '\$createdAt' \}/);
  assert.match(rowsSource, /successfulOrdersCount:/);
  assert.match(rowsSource, /successfulOrdersAmount:/);
  assert.match(rowsSource, /\$facet:/);
});

//===================================================================

test('client list pagination and statistics stay inside one Mongo aggregation', async () => {
  const source = await readClientFile('client-registry-aggregation.ts');

  const rowsStart = source.indexOf(
    'async function getClientRowsForPharmacies('
  );

  const rowsEnd = source.indexOf(
    '//===============================================================',
    rowsStart + 10
  );

  const rowsSource = source.slice(rowsStart, rowsEnd);

  assert.match(
    rowsSource,
    /Order\.aggregate<ClientAggregationResult>\(pipeline\)/
  );

  assert.match(
    rowsSource,
    /const itemsFacet: PipelineStage\.FacetPipelineStage\[\] = \[/
  );

  assert.match(rowsSource, /\{ \$skip: skip \}/);
  assert.match(rowsSource, /\{ \$limit: query\.perPage \}/);

  assert.match(
    rowsSource,
    /const statisticsFacet: PipelineStage\.FacetPipelineStage\[\] = \[/
  );

  assert.match(rowsSource, /items:\s*itemsFacet/);
  assert.match(rowsSource, /total:\s*totalFacet/);
  assert.match(rowsSource, /statistics:\s*statisticsFacet/);
  assert.doesNotMatch(rowsSource, /\.slice\(skip/);
  assert.doesNotMatch(rowsSource, /\.lean<OrderDocument\[\]>/);
});

//===================================================================

test('purchased products stay historical and paginate inside Mongo aggregation', async () => {
  const purchasedProductsSource = await readClientFile(
    'client-purchases.service.ts'
  );

  const pipelineSource = await readClientFile(
    'client-purchases-aggregation.ts'
  );

  assert.match(
    purchasedProductsSource,
    /Order\.aggregate<ClientPurchasedProductsAggregationResult>/
  );

  assert.match(pipelineSource, /from: Product\.collection\.name/);

  assert.match(
    pipelineSource,
    /photoUrl:\s*\{[\s\S]*productSnapshot\.imageUrl/
  );

  assert.match(
    pipelineSource,
    /article:\s*\{ \$first: '\$items\.productSnapshot\.article' \}/
  );

  assert.match(
    pipelineSource,
    /name:\s*\{ \$first: '\$items\.productSnapshot\.name' \}/
  );

  assert.match(
    pipelineSource,
    /categoryId:\s*\{[\s\S]*productSnapshot\.categoryId[\s\S]*\$toString/
  );

  assert.match(pipelineSource, /categoryName:\s*\{[\s\S]*categoryNameSnapshot/);

  assert.match(pipelineSource, /categorySlug:\s*\{[\s\S]*categorySlugSnapshot/);

  assert.doesNotMatch(pipelineSource, /productSnapshot\.category(?![A-Z])/);
  assert.doesNotMatch(pipelineSource, /'other'/);

  assert.match(pipelineSource, /currentProductExists:/);
  assert.match(pipelineSource, /currentStatus:/);
  assert.match(pipelineSource, /_id: '\$items\.productId'/);
  assert.match(pipelineSource, /quantity: \{ \$sum: '\$items\.quantity' \}/);

  assert.match(
    pipelineSource,
    /totalAmount: \{ \$sum: '\$items\.totalPrice' \}/
  );

  assert.match(pipelineSource, /orderIds: \{ \$addToSet: '\$_id' \}/);
  assert.match(pipelineSource, /ordersCount: \{ \$size: '\$orderIds' \}/);
  assert.match(pipelineSource, /firstOrderDate: \{ \$min: '\$createdAt' \}/);

  assert.match(
    pipelineSource,
    /const itemsFacet: PipelineStage\.FacetPipelineStage\[\]/
  );

  assert.match(pipelineSource, /\{ \$skip: skip \}/);
  assert.match(pipelineSource, /\{ \$limit: query\.perPage \}/);
  assert.match(pipelineSource, /total: totalFacet/);
  assert.match(pipelineSource, /metadata: metadataFacet/);

  assert.doesNotMatch(purchasedProductsSource, /Order\.find\(/);
  assert.doesNotMatch(purchasedProductsSource, /Product\.find\(/);
  assert.doesNotMatch(purchasedProductsSource, /\.slice\(skip/);
  assert.doesNotMatch(pipelineSource, /currentProduct\?\.name/);
  assert.doesNotMatch(pipelineSource, /currentProduct\?\.article/);

  const adminProductsSource = await readFile(
    resolve(
      process.cwd(),
      'src/services/admin/clients/admin-client-products.service.ts'
    ),
    'utf8'
  );

  assert.match(pipelineSource, /timezone: 'Europe\/Kyiv'/);
  assert.match(pipelineSource, /_id: '\$items\.productId'/);

  assert.match(
    adminProductsSource,
    /earliestCreatedAt: availableFirstOrderDates\[0\] \?\? null/
  );

  assert.doesNotMatch(adminProductsSource, /earliestCreatedAt\?\.toISOString/);

  assert.match(
    adminProductsSource,
    /pharmacyIds: Types\.ObjectId\[\] \| null = null/
  );
});

//===============================================================

test('Walk-in identity uses explicit account markers, never the display name', async () => {
  const source = await readClientFile('client-registry-aggregation.ts');

  assert.match(
    source,
    /isDefault:\s*\{\s*\$or: \[\s*\{ \$eq: \['\$user\.isDefaultPharmacyClient', true\] \}/
  );

  assert.doesNotMatch(source, /name\.trim\(\)\.toLowerCase\(\)/);
  assert.doesNotMatch(source, /name\.toLowerCase\(\)/);
});

//===================================================================

test('client and purchased-product pagination clamp stale requested pages before returning data', async () => {
  const source = await readClientFile('client-registry.service.ts');

  const clientsStart = source.indexOf(
    'export async function getClientsService'
  );

  const clientByIdStart = source.indexOf(
    'export async function getClientByIdService',
    clientsStart
  );

  const clientsSource = source.slice(clientsStart, clientByIdStart);

  assert.match(
    clientsSource,
    /page = totalPages === 0 \? 1 : Math\.min\(query\.page, totalPages\)/
  );

  assert.match(
    clientsSource,
    /if \(result\.total > 0 && page !== query\.page\)/
  );

  assert.match(clientsSource, /loadRows\(\{ \.\.\.query, page \}\)/);

  const productsSource = await readClientFile('client-purchases.service.ts');

  assert.match(
    productsSource,
    /const page = totalPages === 0 \? 1 : Math\.min\(query\.page, totalPages\)/
  );

  assert.match(productsSource, /if \(total > 0 && page !== query\.page\)/);
  assert.match(productsSource, /\(page - 1\) \* query\.perPage/);

  assert.match(
    productsSource,
    /buildClientProductsAggregationPipeline\([\s\S]*?\(page - 1\) \* query\.perPage/
  );
});

//===================================================================

test('client purchase history has a compound order index for scoped pagination', async () => {
  const source = await readOrderModel();

  assert.match(
    source,
    /orderSchema\.index\(\{ pharmacyId: 1, userId: 1, status: 1, createdAt: -1 \}\)/
  );
});

//===================================================================

test('default client projection suppresses synthetic contact fields and stays active', async () => {
  const source = await readClientFile('client-registry-aggregation.ts');

  const rowsStart = source.indexOf(
    'async function getClientRowsForPharmacies('
  );

  const rowsEnd = source.indexOf(
    '//===============================================================',
    rowsStart + 10
  );

  const rowsSource = source.slice(rowsStart, rowsEnd);

  assert.match(
    rowsSource,
    /email: \{ \$cond: \['\$isDefault', '', '\$user\.email'\] \}/
  );

  assert.match(
    rowsSource,
    /phone: \{ \$cond: \['\$isDefault', '', '\$user\.phone'\] \}/
  );

  assert.match(
    rowsSource,
    /address:\s*\{[\s\S]*?\$cond:\s*\[\s*'\$isDefault',\s*'',/
  );

  assert.match(
    rowsSource,
    /status:\s*\{[\s\S]*?\$cond:\s*\[\s*'\$isDefault',\s*'active',/
  );
});

//===================================================================

test('client registry and direct purchase reads reject non-client account identities', async () => {
  const registry = await readClientFile('client-registry-aggregation.ts');
  const purchases = await readClientFile('client-purchases.service.ts');

  assert.match(
    registry,
    /\$unwind: '\$user' \},\s*\{\s*\$match: \{\s*'user.role': USER_ROLES\.CLIENT,/
  );

  assert.match(
    registry,
    /role: USER_ROLES\.CLIENT,\s*defaultClientPharmacyId: \{ \$in: pharmacyIds \}/
  );

  assert.match(
    purchases,
    /User\.exists\(\{\s*_id: clientObjectId,\s*role: USER_ROLES\.CLIENT,\s*\$or:/
  );
});

//===================================================================

test('direct client reads push the exact identity into both order and walk-in branches without narrowing list statistics', async () => {
  const source = await readClientFile('client-registry-aggregation.ts');
  const service = await readClientFile('client-registry.service.ts');

  assert.match(
    source,
    /pharmacyId: \{ \$in: pharmacyIds \},\s*\.\.\.\(exactClientId \? \{ userId: exactClientId \} : \{\}\)/
  );

  assert.match(
    source,
    /defaultClientPharmacyId: \{ \$in: pharmacyIds \},\s*\.\.\.\(exactClientId \? \{ _id: exactClientId \} : \{\}\)/
  );

  assert.match(
    service,
    /getClientRowsForPharmacies\(ownedIds, query, exactClientId\)/
  );

  assert.match(
    service,
    /getClientRowsForPharmacy\(pharmacyId!, query, exactClientId\)/
  );

  assert.match(service, /getClientRowsForPharmacy\(pharmacyId!, params\)/);
  assert.match(service, /canonicalClientId = exactClientId\.toHexString\(\)/);
});

//===================================================================

test('product-specific Pharmacy registry skips the zero-order walk-in union and duplicate grouping', async () => {
  const source = await readClientFile('client-registry-aggregation.ts');

  assert.match(
    source,
    /\.\.\.\(query\.productId\s*\? \[\]\s*: \([\s\S]*?\$unionWith:[\s\S]*?\$replaceRoot: \{ newRoot: '\$row' \}/
  );

  assert.match(
    source,
    /status: 'successful',\s*'items\.productId': new Types\.ObjectId\(query\.productId\)/
  );
});
