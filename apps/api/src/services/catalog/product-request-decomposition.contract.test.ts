import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import test from 'node:test';

//===================================================================

// S10.5: enforce canonical Product Request ownership without compatibility proxies.
const catalog = resolve(process.cwd(), 'src/services/catalog');

//===================================================================

const read = (name: string): string =>
  readFileSync(resolve(catalog, name), 'utf8');

//===================================================================

const files = [
  'product-request-read.service.ts',
  'product-request-management.service.ts',
  'product-request-moderation.service.ts',
  'product-request-access.ts',
  'product-request-articles.ts',
  'product-request-projection.ts',
  'product-request-history-actor.ts',
] as const;

//===================================================================

test('S10.5 Product Request has no legacy proxy and controllers use direct domain services', () => {
  assert.equal(
    existsSync(resolve(catalog, 'product-request.service.ts')),
    false
  );

  for (const name of files) {
    const content = read(name);

    assert.ok(content.trim().length > 150, `${name} must own real code`);
    assert.doesNotMatch(content, /from ['"]\.\/product-request\.service['"]/);
  }

  const ownerController = readFileSync(
    resolve(
      process.cwd(),
      'src/controllers/catalog/product-request.controller.ts'
    ),
    'utf8'
  );

  const adminController = readFileSync(
    resolve(process.cwd(), 'src/controllers/admin/admin.controller.ts'),
    'utf8'
  );

  assert.match(ownerController, /product-request-read\.service/);
  assert.match(ownerController, /product-request-management\.service/);
  assert.match(adminController, /product-request-moderation\.service/);

  assert.doesNotMatch(
    ownerController + adminController,
    /['"](?:\.\.\/)*[^'"]*\/product-request\.service['"]/
  );
});

//===================================================================

test('S10.5 Product Request modules form an acyclic graph with resolved local imports', () => {
  const graph = new Map<string, string[]>();

  for (const file of files) {
    const dependencies: string[] = [];
    const source = read(file);

    for (const match of source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const absolute = resolve(catalog, match[1]);

      const target = [
        absolute + '.ts',
        absolute + '.tsx',
        absolute + '/index.ts',
      ].find(existsSync);

      assert.ok(target, `unresolved import in ${file}: ${match[1]}`);

      if (
        target &&
        dirname(target) === catalog &&
        target.includes('/product-request-')
      ) {
        dependencies.push(target.split('/').at(-1)!);
      }
    }

    graph.set(file, dependencies);
  }

  const completed = new Set<string>();
  const visiting = new Set<string>();

  const visit = (file: string) => {
    assert.ok(
      !visiting.has(file),
      `circular Product Request import at ${file}`
    );

    if (completed.has(file)) return;

    visiting.add(file);

    for (const dep of graph.get(file) ?? []) visit(dep);

    visiting.delete(file);

    completed.add(file);
  };

  for (const file of files) visit(file);
});

//===================================================================

test('product request owner scope preserves legacy access without a selected pharmacy', () => {
  const access = read('product-request-access.ts');
  const readers = read('product-request-read.service.ts');
  const writers = read('product-request-management.service.ts');
  const articles = read('product-request-articles.ts');

  assert.match(access, /requirePharmacyCapability\(userId, capability\)/);
  assert.match(access, /'read_product_requests'/);
  assert.match(access, /'manage_product_requests'/);

  assert.match(access, /getProductRequestOwnerScope/);
  assert.match(access, /Pharmacy\.find\(\{ ownerId \}\)/);
  assert.match(access, /ownerId: \{ \$exists: false \}/);
  assert.match(writers, /getProductRequestOwnerScope\(userId\)/);
  assert.match(writers, /ownerId: scope\.ownerId/);
  assert.match(readers, /getProductRequestOwnerScope\(userId\)/);
  assert.match(readers, /\$match: scope\.filter/);
  assert.doesNotMatch(readers, /getCurrentPharmacyId\(userId\)/);
  assert.match(articles, /Product\.exists/);
  assert.match(articles, /ProductRequest\.exists/);
  assert.match(writers, /isDuplicateProductRequestArticleError/);
});

//===================================================================

test('S10.5 deletes request and private notes transactionally and keeps inferred history explicit', () => {
  const writers = read('product-request-management.service.ts');
  const projection = read('product-request-projection.ts');

  const deleting = writers.slice(
    writers.indexOf('export async function deleteProductRequestService')
  );

  assert.match(deleting, /mongoose\.startSession\(\)/);
  assert.match(deleting, /session\.withTransaction/);

  assert.match(
    deleting,
    /ProductRequest\.deleteOne\([\s\S]*?\.session\(session\)/
  );

  assert.match(
    deleting,
    /PharmacyNote\.deleteMany\([\s\S]*?\.session\(session\)/
  );

  assert.match(deleting, /await session\.endSession\(\)/);
  assert.match(projection, /getFallbackHistory/);
  assert.match(projection, /isInferred: !hasPersistedHistory/);
});

//===================================================================

test('S10.5 moderation preserves transitions and atomic approved-product audit', () => {
  const moderation = read('product-request-moderation.service.ts');
  const source = read('../admin/catalog/admin-product-source.service.ts');
  const activation = read('../admin/catalog/admin-product-status.service.ts');

  assert.match(
    moderation,
    /currentStatus === 'on_moderation'[\s\S]*?!reviewState/
  );

  assert.match(moderation, /session\.withTransaction/);
  assert.match(moderation, /await assertNoSourceDraft/);

  assert.match(
    moderation,
    /if \(input\.status === 'approved'\)[\s\S]*?APPROVAL_PRODUCT_CONFLICT/
  );

  assert.doesNotMatch(moderation, /resolveApprovedProduct|Product\.create/);
  assert.match(moderation, /request\.save\(\{ session \}\)/);
  assert.match(moderation, /appendAdminAuditLog\([\s\S]*?session,/);

  assert.match(
    source,
    /ProductRequest\.updateOne[\s\S]*?productSourceRevision: 1[\s\S]*?timestamps: false/
  );

  assert.match(source, /request\.status = 'approved'/);
  assert.match(source, /request\.save\(\{ session \}\)/);
  assert.match(source, /appendAdminAuditLog[\s\S]*?session/);

  assert.match(
    activation,
    /session\.withTransaction[\s\S]*?approveProductSource[\s\S]*?auditProductMutation/
  );
});

//===================================================================

test('recorded status actors are captured on writes and exposed in authorized detail responses', () => {
  const historyActor = read('product-request-history-actor.ts');
  const management = read('product-request-management.service.ts');
  const moderation = read('product-request-moderation.service.ts');
  const readService = read('product-request-read.service.ts');
  const projection = read('product-request-projection.ts');

  assert.equal(
    [
      ...management.matchAll(
        /actorNameSnapshot: await getProductRequestHistoryActorName\(\s*userId,\s*session\s*\)/g
      ),
    ].length,
    3
  );

  assert.match(
    moderation,
    /actorNameSnapshot: await getProductRequestHistoryActorName\(\s*adminUserId,\s*session\s*\)/
  );

  assert.match(
    historyActor,
    /User\.findById\(userId\)[\s\S]*?\.session\(session\)/
  );

  assert.match(
    historyActor,
    /action: ADMIN_AUDIT_ACTIONS\.PRODUCT_REQUEST_CREATED/
  );

  assert.match(historyActor, /entityId: String\(request\._id\)/);
  assert.match(historyActor, /records\.length === 1/);
  assert.match(historyActor, /entry\.isInferred/);

  assert.match(
    readService,
    /export async function getAdminProductRequestByIdService[\s\S]*?await serializeProductRequestDetail/
  );

  assert.match(
    readService,
    /export async function getProductRequestByIdService[\s\S]*?await serializeProductRequestDetail/
  );

  assert.equal(
    [...management.matchAll(/request: await serializeProductRequestDetail/g)]
      .length,
    2
  );

  assert.match(moderation, /request: await serializeProductRequestDetail/);

  assert.equal(
    [
      ...management.matchAll(
        /return getProductRequestByIdService\(userId, String\(updatedId\)\)/g
      ),
    ].length,
    2
  );

  assert.match(
    historyActor,
    /serializeProductRequest\(request, commentsTotal, category\)/
  );

  assert.doesNotMatch(projection, /actorNameSnapshot|actorName:/);
});
