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
