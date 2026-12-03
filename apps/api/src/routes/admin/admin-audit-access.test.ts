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

//=================================================================================

test('Admin Products read endpoints are permissioned and validate inputs before dispatch', async () => {
  const source = await readFile(
    path.join(ROOT_DIR, 'routes', 'admin/admin.routes.ts'),
    'utf8'
  );

  for (const [route, schema] of [
    ['/products', 'adminProductListQuerySchema'],
    ['/products/options', 'adminProductOptionsQuerySchema'],
    ['/products/statistics', 'emptyQuerySchema'],
    ['/products/:productId', 'adminProductParamsSchema'],
  ]) {
    const index = source.indexOf(`'${route}'`);

    assert.ok(index > source.indexOf('adminRoutes.use('));

    const definition = source.slice(index, source.indexOf(');', index));

    assert.match(definition, /requireAdminProductOperation\('canView'\)/);
    assert.ok(definition.includes(schema));
  }

  assert.ok(
    source.indexOf("'/products/statistics'") <
      source.indexOf("'/products/:productId'")
  );

  assert.doesNotMatch(
    source,
    /\.(?:post|patch|put|delete)\(\s*['"]\/products(?:\/|['"])/
  );
});

//=================================================================================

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
    /if \(query\.pharmacyId\) assertAdminProductOperation\(req\.adminAuthorization, 'canViewPharmacies'\)/
  );

  assert.match(
    service,
    /sourceRequestId: canViewRequests && row\.sourceRequestId/
  );

  assert.match(service, /imageUrl: row\.status === 'new' \? null/);
  assert.match(pipeline, /foreignField: 'items\.productId'/);
  assert.match(pipeline, /\$eq: \['\$invalidBalances', 0\]/);
  assert.match(pipeline, /\$eq: \['\$newOrders', 0\]/);
  assert.match(pipeline, /\$eq: \['\$inProgressOrders', 0\]/);
  assert.match(pipeline, /\$eq: \['\$stockQuantity', 0\]/);
  assert.match(pipeline, /\$eq: \['\$reservedQuantity', 0\]/);

  assert.match(
    service,
    /\$facet: \{ items, total: \[\{ \$count: 'count' \}\] \}/
  );
});
