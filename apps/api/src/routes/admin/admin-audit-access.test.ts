import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

//===============================================================

const ROOT_DIR = path.resolve(process.cwd(), 'src');

//===============================================================

test('admin audit read routes require audit.view and expose no mutation route', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes', 'admin/admin.routes.ts'),
    'utf8'
  );

  assert.match(
    source,
    /get\(\s*['"]\/audit['"][\s\S]*?requireAdminPermission\(ADMIN_PERMISSIONS\.audit\.view\)/
  );

  assert.match(
    source,
    /get\(\s*['"]\/audit\/:auditLogId['"][\s\S]*?requireAdminPermission\(ADMIN_PERMISSIONS\.audit\.view\)/
  );

  assert.doesNotMatch(source, /\.(?:post|patch|put|delete)\(\s*['"]\/audit/);
  assert.doesNotMatch(source, /post\(\s*['"]\/pharmacies['"]/);
});

//===============================================================

test('Admin Products foundation read routes require active Admin access and Products view', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes', 'admin/admin.routes.ts'),
    'utf8'
  );

  const auth = source.indexOf('adminRoutes.use(');

  assert.ok(auth >= 0);

  assert.match(
    source.slice(auth),
    /adminRoutes\.use\(\s*authenticate,\s*authorizeRoles\(USER_ROLES\.ADMIN\),\s*resolveAdminAuthorization\s*\)/
  );

  for (const route of ['access', 'categories']) {
    const index = source.indexOf(`'/products/${route}'`);

    assert.ok(index > auth);

    const routeDefinition = source.slice(index, source.indexOf(');', index));

    assert.match(routeDefinition, /requireAdminProductOperation\('canView'\)/);
    assert.match(routeDefinition, /validate\(\{ query: emptyQuerySchema \}\)/);
  }

  assert.doesNotMatch(
    source,
    /\.(?:post|patch|put|delete)\(\s*['"]\/products\/(?:access|categories)['"]/
  );
});

//===============================================================

test('Admin Products read endpoints are permissioned and validate inputs before dispatch', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes', 'admin/admin.routes.ts'),
    'utf8'
  );

  for (const [route, schema] of [
    ['/products', 'adminProductListQuerySchema'],
    ['/products/options', 'adminProductOptionsQuerySchema'],
    ['/products/category-options', 'adminProductOptionsQuerySchema'],
    ['/products/statistics', 'adminProductStatisticsQuerySchema'],
    ['/products/:productId', 'adminProductParamsSchema'],
  ]) {
    const index = source.indexOf(`'${route}'`);

    assert.ok(index > source.indexOf('adminRoutes.use('));

    const definition = source.slice(index, source.indexOf(');', index));

    assert.match(definition, /requireAdminProductOperation\('canView'\)/);
    assert.ok(definition.includes(schema));
  }

  const salesIndex = source.indexOf("'/products/:productId/sales-statistics'");

  assert.ok(salesIndex > source.indexOf('adminRoutes.use('));

  const sales = source.slice(salesIndex, source.indexOf(');', salesIndex));

  for (const operation of [
    'canViewOrders',
    'canViewClients',
    'canViewOwners',
    'canViewPharmacies',
  ])
    assert.ok(sales.includes(`requireAdminProductOperation('${operation}')`));

  assert.match(sales, /params:\s*adminProductParamsSchema/);
  assert.match(sales, /query:\s*adminProductSalesQuerySchema/);

  const pharmacyFacet = source.indexOf("'/products/pharmacy-options'");

  assert.ok(pharmacyFacet > source.indexOf('adminRoutes.use('));
  assert.ok(pharmacyFacet < source.indexOf("'/products/:productId'"));

  const pharmacyDefinition = source.slice(
    pharmacyFacet,
    source.indexOf(');', pharmacyFacet)
  );

  assert.match(
    pharmacyDefinition,
    /requireAdminProductOperation\('canViewPharmacies'\)/
  );

  assert.ok(pharmacyDefinition.includes('adminProductOptionsQuerySchema'));

  assert.ok(
    source.indexOf("'/products/statistics'") <
      source.indexOf("'/products/:productId'")
  );

  assert.doesNotMatch(
    source,
    /\.(?:post|put|delete)\(\s*['"]\/products\/:productId\/status['"]/
  );
});

//===============================================================

test('Admin Products detail and filters keep protected relation identities and global eligibility metrics', async () => {
  const controller = await readFile(
    path.join(ROOT_DIR, 'controllers/admin/admin-product-read.controller.ts'),
    'utf8'
  );

  const service = await readFile(
    path.join(ROOT_DIR, 'services/admin/catalog/admin-product-read.service.ts'),
    'utf8'
  );

  const pipeline = await readFile(
    path.join(
      ROOT_DIR,
      'services/admin/catalog/admin-product-read-pipeline.ts'
    ),
    'utf8'
  );

  assert.match(
    controller,
    /if\s*\(\s*query\.pharmacyId\s*\)\s*(?:\{\s*)?assertAdminProductOperation\(\s*req\.adminAuthorization\s*,\s*'canViewPharmacies'\s*,?\s*\)/
  );

  assert.match(
    controller,
    /if\s*\(\s*query\.ownerId\s*\)\s*assertAdminProductOperation\(\s*req\.adminAuthorization\s*,\s*'canViewOwners'\s*,?\s*\)/
  );

  assert.match(pipeline, /adminProductOfferScope\(scope\)/); // inventory only

  assert.match(
    pipeline,
    /\$in:\s*query\.ownerId \|\| query\.pharmacyId\s*\? \['active', 'blocked'\]\s*: \['new', 'active', 'blocked'\]/
  );

  const membership = pipeline.slice(
    pipeline.indexOf('export function adminProductScopeStages'),
    pipeline.indexOf('export function adminProductScopeInventoryStages')
  );

  assert.match(membership, /from: OwnerProductSelection.collection.name/);
  assert.match(membership, /as: 'selectedOwnerProduct'/);
  assert.match(membership, /'selectedOwnerProduct\.0': \{ \$exists: true \}/);
  assert.match(membership, /status: \{ \$in: \['active', 'blocked'\] \}/);

  assert.match(
    membership,
    /if \(scope\.pharmacyId\)[\s\S]*?from: Pharmacy.collection.name[\s\S]*?localField: 'ownerId'[\s\S]*?foreignField: 'ownerId'[\s\S]*?'selectedPharmacy\.0'/
  );

  assert.doesNotMatch(membership, /ProductOffer|adminProductOfferScope/);

  const options = service.slice(
    service.indexOf('export async function listAdminProductPharmacyOptions')
  );

  assert.match(
    options,
    /from: OwnerProductSelection.collection.name[\s\S]*?foreignField: 'ownerId'/
  );

  assert.doesNotMatch(options, /ProductOffer.collection.name/);
  assert.match(pipeline, /\$avg:/);
  assert.match(service, /adminProductScopeInventoryStages\(query\)/);

  assert.match(
    service,
    /sourceRequestId:\s*canViewRequests\s*&&\s*row\.sourceRequestId/
  );

  assert.match(
    service,
    /canEdit:\s*canEdit\s*&&[\s\S]*?row\.status !== 'new'[\s\S]*?!row\.sourceRequestId[\s\S]*?canManageSource/
  );

  assert.match(
    controller,
    /access\.canViewRequests,\s*access\.canEdit,\s*access\.canActivateFromRequest,\s*access\.canDelete,\s*access\.canDeleteFromRequest,\s*access\.canViewActivity/
  );

  assert.match(
    service,
    /canDelete\s*&&\s*row\.status\s*===\s*'new'\s*&&\s*\(!row\.sourceRequestId\s*\|\|\s*canDeleteFromRequest\)/
  );

  assert.match(
    service,
    /mayDelete\s*\?\s*hasAdminProductDeleteDependencies\(productId\)/
  );

  assert.match(service, /canViewActivity\s*\?\s*AdminAuditLog\.findOne/);

  assert.match(
    service,
    /PRODUCT_CREATED,\s*ADMIN_AUDIT_ACTIONS\.PRODUCT_STATUS_CHANGED/
  );

  assert.match(
    service,
    /select\(\s*'action before\.status after\.status actorNameSnapshot reason createdAt'\s*,?\s*\)/
  );

  assert.match(
    service,
    /ProductCategory\.exists\(\{\s*_id:\s*row.categoryId,\s*status:\s*'active'\s*\}\)/
  );

  assert.match(
    service,
    /imageUrl:\s*row\.status\s*===\s*'new'\s*\|\|\s*row\.privatePhotoAvailable\s*\?\s*null/
  );

  assert.match(pipeline, /foreignField:\s*'items\.productId'/);
  assert.match(pipeline, /\$eq:\s*\[\s*'\$invalidBalances'\s*,\s*0\s*,?\s*\]/);
  assert.match(pipeline, /\$eq:\s*\[\s*'\$newOrders'\s*,\s*0\s*,?\s*\]/);
  assert.match(pipeline, /\$eq:\s*\[\s*'\$inProgressOrders'\s*,\s*0\s*,?\s*\]/);
  assert.match(pipeline, /\$eq:\s*\[\s*'\$stockQuantity'\s*,\s*0\s*,?\s*\]/);
  assert.match(pipeline, /\$eq:\s*\[\s*'\$reservedQuantity'\s*,\s*0\s*,?\s*\]/);

  assert.match(
    service,
    /\$facet:\s*\{\s*items\s*,\s*total:\s*\[\s*\{\s*\$count:\s*'count'\s*,?\s*\}\s*,?\s*\]\s*,?\s*\}/
  );
});

//===============================================================

test('Admin Products standalone mutations require exact operation rights and private file reads', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes/admin/admin.routes.ts'),
    'utf8'
  );

  assert.match(
    source,
    /adminRoutes\.patch\(\s*['"]\/products\/:productId\/status['"][\s\S]*?body:\s*adminProductStatusSchema[\s\S]*?ctrlWrapper\(changeProductStatus\)/
  );

  for (const [method, route, operation] of [
    ['get', '/products/source/:requestId', 'canCreateFromRequest'],
    ['post', '/products', 'canCreate'],
    ['patch', '/products/:productId', 'canEdit'],
    ['patch', '/products/:productId/status', 'canEdit'],
    ['delete', '/products/:productId', 'canDelete'],
    ['get', '/products/:productId/documents/:documentId', 'canView'],
    ['get', '/products/:productId/photo/:size', 'canView'],
    ['get', '/products/:productId/comments', 'canView'],
    ['post', '/products/:productId/comments', 'canEdit'],
    ['delete', '/products/:productId/comments/:commentId', 'canEdit'],
    ['get', '/products/:productId/activity', 'canViewActivity'],
    ['get', '/products/:productId/activity/actors', 'canViewActivity'],
    ['get', '/products/:productId/activity/:auditLogId', 'canViewActivity'],
  ]) {
    const start = source.indexOf(`adminRoutes.${method}(\n  '${route}',`);

    assert.ok(start > 0);

    assert.ok(
      source
        .slice(start, source.indexOf(');', start))
        .includes(`requireAdminProductOperation('${operation}')`)
    );
  }
});

//=================================================================================

test('Product Pharmacies uses the exact related-resource permissions and read-only facet', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes/admin/admin.routes.ts'),
    'utf8'
  );

  const index = source.indexOf("'/products/:productId/pharmacies'");

  assert.ok(index > source.indexOf('adminRoutes.use('));

  const definition = source.slice(index, source.indexOf(');', index));

  for (const operation of ['canViewOwners', 'canViewPharmacies'])
    assert.ok(
      definition.includes(`requireAdminProductOperation('${operation}')`)
    );

  assert.match(definition, /adminProductPharmaciesQuerySchema/);
  assert.doesNotMatch(definition, /canViewOrders/);

  const service = await readFile(
    path.join(
      ROOT_DIR,
      'services/admin/catalog/admin-product-pharmacies.service.ts'
    ),
    'utf8'
  );

  assert.match(service, /\$facet:/);
  assert.match(service, /OwnerProductSelection\.aggregate/);
  assert.match(service, /localField: 'ownerId',\s*foreignField: 'ownerId'/);
  assert.match(service, /integrity: \[[\s\S]*?offerCount: \{ \$ne: 1 \}/);
  assert.match(service, /HTTP_STATUS.CONFLICT/);
  assert.match(service, /\$eq: \['\$owner.status', USER_STATUSES.ACTIVE\]/);
  assert.match(service, /\$eq: \['\$owner.role', USER_ROLES.PHARMACY\]/);
  assert.match(service, /adminProductValidBalance/);
  assert.match(service, /\$isNumber: '\$price'/);
  assert.match(service, /totals:\s*\[/);
  assert.match(service, /'pharmacy.ownerId'/);
  assert.doesNotMatch(service, /Order\.collection|statistics:/);
  assert.match(service, /availability: query.stock/);

  assert.match(
    service,
    /region: createCanonicalLocationRegExp\(query.region\)/
  );

  assert.match(
    service,
    /settlement: createCanonicalLocationRegExp\(query.settlement\)/
  );

  const priceHistory = await readFile(
    path.join(ROOT_DIR, 'services/inventory/offer-price-history.ts'),
    'utf8'
  );

  assert.match(
    service,
    /import \{ lastPriceUpdateStages \} from '\.\.\/\.\.\/inventory\/offer-price-history'/
  );

  assert.match(
    service,
    /\$limit: query\.perPage \},\s*\.\.\.lastPriceUpdateStages\(StockMovement\.collection\.name, 'offerId'\)/
  );

  assert.match(
    priceHistory,
    /from: collection,\s*localField,\s*foreignField: 'productOfferId'/
  );

  assert.match(
    priceHistory,
    /eventType: 'arrival',\s*source: 'pharmacy_stock',\s*stockDelta: \{ \$gt: 0 \}/
  );

  assert.match(priceHistory, /\$sort: \{ occurredAt: -1, _id: -1 \}/);
  assert.match(priceHistory, /\$limit: 1/);
  assert.doesNotMatch(service, /offer\.updatedAt/);
  assert.doesNotMatch(priceHistory.replace(/^\s*\*.*$/gm, ''), /updatedAt/);
});

//===============================================================

test('Admin Clients reads and restricted mutations are private, permissioned and strictly validated', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes', 'admin/admin.routes.ts'),
    'utf8'
  );

  for (const [route, schema] of [
    ['/clients', 'adminClientListQuerySchema'],
    ['/clients/options', 'adminClientOptionsQuerySchema'],
    ['/clients/:clientId', 'adminClientParamsSchema'],
    ['/clients/:clientId/order-statistics', 'adminClientParamsSchema'],
    ['/clients/:clientId/sales-statistics', 'adminClientParamsSchema'],
    ['/clients/:clientId/pharmacies', 'adminClientParamsSchema'],
    ['/clients/:clientId/products', 'adminClientParamsSchema'],
    ['/clients/:clientId/comments', 'adminClientParamsSchema'],
  ]) {
    const index = source.indexOf(`'${route}'`);

    assert.ok(index > source.indexOf('adminRoutes.use('));

    const definition = source.slice(index, source.indexOf(');', index));

    assert.match(
      definition,
      /requireAdminPermission\(ADMIN_PERMISSIONS\.clients\.view\)/
    );

    assert.ok(definition.includes(schema));

    if (route.endsWith('/sales-statistics'))
      assert.match(definition, /query: adminClientSalesQuerySchema/);
    else if (route.endsWith('/pharmacies'))
      assert.match(definition, /query: adminClientPharmaciesQuerySchema/);
    else if (route.endsWith('/products'))
      assert.match(definition, /query: adminClientProductsQuerySchema/);
    else if (route.includes(':clientId'))
      assert.match(definition, /query: emptyQuerySchema/);
  }

  const mutations = [
    ...source.matchAll(
      /\.(post|patch|put|delete)\(\s*['"](\/clients(?:\/[^'"]*)?)['"]/g
    ),
  ];

  assert.deepEqual(
    mutations.map((match) => [match[1], match[2]]),
    [
      ['post', '/clients/:clientId/comments'],
      ['delete', '/clients/:clientId/comments/:commentId'],
      ['patch', '/clients/:clientId/status'],
    ]
  );

  const index = source.indexOf("'/clients/:clientId/status'");
  const definition = source.slice(index, source.indexOf(');', index));

  assert.match(
    definition,
    /requireAdminPermission\(ADMIN_PERMISSIONS\.clients\.view\)/
  );

  assert.match(
    definition,
    /requireAdminPermission\(ADMIN_PERMISSIONS\.clients\.edit\)/
  );

  assert.match(definition, /body: adminClientStatusSchema/);
});

//===============================================================

test('Admin client comment mutations require both client permissions', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes', 'admin/admin.routes.ts'),
    'utf8'
  );

  for (const [method, route] of [
    ['post', '/clients/:clientId/comments'],
    ['delete', '/clients/:clientId/comments/:commentId'],
  ]) {
    const start = source.indexOf(`adminRoutes.${method}(\n  '${route}'`);

    assert.ok(start >= 0);

    const definition = source.slice(start, source.indexOf(');', start));

    assert.match(definition, /ADMIN_PERMISSIONS\.clients\.view/);
    assert.match(definition, /ADMIN_PERMISSIONS\.clients\.edit/);
    assert.match(definition, /query: emptyQuerySchema/);
  }
});

//===============================================================

test('Client activity routes require both Clients and Audit view permissions', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes/admin/admin.routes.ts'),
    'utf8'
  );

  for (const route of [
    '/clients/:clientId/activity',
    '/clients/:clientId/activity/actors',
    '/clients/:clientId/activity/:auditLogId',
  ]) {
    const start = source.indexOf(`adminRoutes.get(\n  '${route}',`);

    assert.ok(start > source.indexOf('adminRoutes.use('));

    const definition = source.slice(start, source.indexOf(');', start));

    assert.match(
      definition,
      /requireAdminPermission\(ADMIN_PERMISSIONS\.clients\.view\)/
    );

    assert.match(
      definition,
      /requireAdminPermission\(ADMIN_PERMISSIONS\.audit\.view\)/
    );

    assert.match(definition, /validate\(/);
  }

  assert.doesNotMatch(
    source,
    /\.(?:post|patch|put|delete)\(\s*['"]\/clients\/:clientId\/activity/
  );

  const controller = await readFile(
    path.join(ROOT_DIR, 'controllers/admin/admin-audit.controller.ts'),
    'utf8'
  );

  assert.equal(
    [
      ...controller.matchAll(
        /hasAdminPermission\(\s*_req\.adminAuthorization,\s*ADMIN_PERMISSIONS\.clients\.view\s*\)/g
      ),
    ].length,
    3
  );
});

//===============================================================

test('Client activity writers derive scope from persisted client identity', async () => {
  const status = await readFile(
    path.join(
      ROOT_DIR,
      'services/admin/clients/admin-client-status.service.ts'
    ),
    'utf8'
  );

  const comments = await readFile(
    path.join(
      ROOT_DIR,
      'services/admin/clients/client-admin-comment.service.ts'
    ),
    'utf8'
  );

  assert.match(status, /entityId: String\(client\._id\)/);
  assert.match(status, /scopeEntityId: String\(client\._id\)/);
  assert.match(comments, /scopeEntityId: String\(createdComment\.clientId\)/);
  assert.match(comments, /scopeEntityId: String\(comment\.clientId\)/);
  assert.doesNotMatch(status + comments, /scopeEntityId: clientId[,\n]/);
});

//=================================================================================

test('Product Clients and buyer options are read-only and require all related view permissions', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes/admin/admin.routes.ts'),
    'utf8'
  );

  for (const [suffix, schema] of [
    ['clients', 'adminProductClientsQuerySchema'],
    ['client-options', 'adminClientOptionsQuerySchema'],
  ]) {
    const index = source.indexOf(`'/products/:productId/${suffix}'`);

    assert.ok(index > source.indexOf('adminRoutes.use('));

    const definition = source.slice(index, source.indexOf(');', index));

    for (const operation of [
      'canViewClients',
      'canViewOwners',
      'canViewPharmacies',
    ])
      assert.ok(
        definition.includes(`requireAdminProductOperation('${operation}')`)
      );

    assert.ok(definition.includes(schema));
    assert.match(definition, /params: adminProductParamsSchema/);
  }

  assert.doesNotMatch(
    source,
    /\.(?:post|patch|put|delete)\(\s*['"]\/products\/:productId\/(?:clients|client-options)['"]/
  );
});
