import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import test from 'node:test';

//===============================================================

const SRC = resolve(process.cwd(), 'src');
const AUDIT_DIR = resolve(SRC, 'services/admin/audit');

//===================================================================

const CANONICAL = [
  'admin-audit-normalization.ts',
  'admin-audit-write.service.ts',
  'admin-audit-projection.ts',
  'admin-audit-filters.ts',
  'admin-audit-actors.service.ts',
  'admin-audit-read.service.ts',
  'admin-owner-audit-read-model.ts',
  'admin-audit-product-request-category.ts',
] as const;

//===================================================================

const read = (file: string) => readFileSync(resolve(AUDIT_DIR, file), 'utf8');

//===============================================================

test('S10.9 removes Admin Audit monolith and binds callers directly to canonical modules', () => {
  assert.equal(existsSync(resolve(AUDIT_DIR, 'admin-audit.service.ts')), false);

  for (const file of CANONICAL) {
    const source = read(file);

    assert.ok(source.trim().length > 100, `${file} must own behavior`);
    assert.doesNotMatch(source, /^export\s+\*\s+from\s+/m);
    assert.doesNotMatch(source, /^export\s+\{[^}]+\}\s+from\s+/m);
  }

  const controller = readFileSync(
    resolve(SRC, 'controllers/admin/admin-audit.controller.ts'),
    'utf8'
  );

  assert.match(controller, /audit\/admin-audit-read\.service/);
  assert.match(controller, /audit\/admin-audit-actors\.service/);

  const pharmacyActivity = read('admin-pharmacy-activity.service.ts');

  assert.match(pharmacyActivity, /\.\/admin-audit-read\.service/);
  assert.match(pharmacyActivity, /\.\/admin-audit-actors\.service/);

  const writer = [
    'admin-settings-category-mutation.service.ts',
    'admin-settings-position-mutation.service.ts',
  ]
    .map((name) =>
      readFileSync(resolve(SRC, 'services/admin/settings', name), 'utf8')
    )
    .join('\n');

  assert.match(writer, /audit\/admin-audit-write\.service/);

  const detail = readFileSync(
    resolve(
      SRC,
      'services/admin/pharmacies/admin-pharmacy-detail-read.service.ts'
    ),
    'utf8'
  );

  assert.match(detail, /audit\/admin-audit-filters/);

  for (const file of [controller, pharmacyActivity, writer, detail]) {
    assert.doesNotMatch(file, /admin-audit\.service/);
  }
});

//===============================================================

test('S10.9 audit modules have resolved local imports and no circular dependencies', () => {
  const canonical = new Set<string>(CANONICAL);
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const walk = (file: string): void => {
    assert.ok(!visiting.has(file), `Audit dependency cycle: ${file}`);

    if (visited.has(file)) return;

    visiting.add(file);

    for (const match of read(file).matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const target = resolve(dirname(resolve(AUDIT_DIR, file)), match[1]);

      const resolved = [target + '.ts', resolve(target, 'index.ts')].find(
        existsSync
      );

      assert.ok(resolved, `Unresolved import ${match[1]} in ${file}`);

      if (
        dirname(resolved) === AUDIT_DIR &&
        canonical.has(basename(resolved))
      ) {
        walk(basename(resolved));
      }
    }

    visiting.delete(file);
    visited.add(file);
  };

  CANONICAL.forEach(walk);
  assert.equal(visited.size, CANONICAL.length);
});

//===============================================================

test('S10.9 normalization rejects sensitive values and preserves the caller session when supplied', () => {
  const normalization = read('admin-audit-normalization.ts');
  const write = read('admin-audit-write.service.ts');

  assert.match(normalization, /SENSITIVE_AUDIT_KEY_PATTERN/);
  assert.match(normalization, /passwordhash\|token\|accesstoken/);
  assert.match(normalization, /bankdetails\|iban\|taxid/);
  assert.match(normalization, /picture\|pictureurl\|photo\|photourl/);
  assert.match(normalization, /Array\.isArray\(value\)/);
  assert.match(normalization, /normalized\.length === 0/);
  assert.match(normalization, /\!\(field in before\) && \!\(field in after\)/);
  assert.match(write, /session\?: ClientSession/);

  assert.match(
    write,
    /User\.findById\(actorUserId\)[\s\S]*?\.session\(session \?\? null\)/
  );

  assert.match(write, /AdminAuditLog\.create\([\s\S]*?\{ session \}/);
  assert.match(write, /mutationKey: normalizeAuditString/);
  assert.match(write, /scopeEntityType && scopeEntityId/);

  assert.match(
    write,
    /explicitPharmacyId\.toLowerCase\(\) !== derivedPharmacyId\.toLowerCase\(\)/
  );
});

//===============================================================

test('S10.9 exact pharmacy audit scope cannot match another pharmacy or an owner ID', () => {
  const filters = read('admin-audit-filters.ts');
  const actors = read('admin-audit-actors.service.ts');
  const history = read('admin-audit-read.service.ts');

  const scope =
    filters
      .split('export function buildPharmacyAuditScopeFilter(')[1]
      ?.split(
        '//==============================================================='
      )[0] ?? '';

  assert.match(scope, /pharmacyId: id/);

  assert.match(
    scope,
    /entityType: ADMIN_AUDIT_ENTITY_TYPES\.PHARMACY, entityId: id/
  );

  assert.match(
    scope,
    /scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES\.PHARMACY,[\s\S]*?scopeEntityId: id/
  );

  assert.doesNotMatch(scope, /PHARMACY_OWNER/);

  assert.match(
    history,
    /const constraints = \[\s*exactPharmacyFilter,\s*ownerFilter,?\s*\]\.filter\(Boolean\);[\s\S]*?filter\.\$and = constraints/
  );

  assert.match(
    history,
    /scopeFilter: Record<string, unknown> = \{\s*\.\.\.buildAdminAuditVisibilityFilter\(\s*clientVisibility,\s*includeOrders\s*\),/
  );

  assert.match(history, /buildExactAuditScopeFilter\(exactScope\)/);

  assert.match(
    filters,
    /buildAdminAuditVisibilityFilter[\s\S]*?\$nor:[\s\S]*?PRODUCT_REQUEST_PHARMACY_COMMENT/
  );

  assert.match(
    history,
    /const filter: Record<string, unknown> =\s*buildAdminAuditVisibilityFilter\(\s*clientVisibility,\s*includeOrders\s*\)/
  );

  assert.match(
    history,
    /const authorizationFilter = \{\s*\.\.\.buildAdminAuditVisibilityFilter\(\s*exactScope \? 'clientId' in exactScope : includeClients,\s*includeOrders\s*\)[\s\S]*?\$and: \[buildExactAuditScopeFilter\(exactScope\)\][\s\S]*?_id: new Types.ObjectId\(auditLogId\),\s*\.\.\.authorizationFilter/
  );

  const ownerRead = read('admin-owner-audit-read-model.ts');

  assert.match(
    history,
    /resolveAdminOwnerAuditDetails\(auditLog, authorizationFilter\)/
  );

  assert.match(
    ownerRead,
    /\$match: \{\s*\$and: \[\s*authorizationFilter,\s*candidateFilter,/
  );

  assert.match(actors, /\$match: \{\s*\.\.\.visibility/);

  assert.match(
    filters,
    /return 'pharmacyId' in scope\s*\? buildPharmacyAuditScopeFilter\(scope\.pharmacyId\)/
  );

  assert.match(history, /getAuditActorIdsByType\(\s*query\.actorType,\s*true/);

  assert.match(
    actors,
    /groupPharmacyActors\s*&&\s*actorType === ADMIN_AUDIT_ACTOR_TYPES\.PHARMACY_EMPLOYEE/
  );

  assert.match(actors, /role: USER_ROLES\.CLIENT/);
  assert.match(actors, /ADMIN_AUDIT_ACTOR_TYPES\.CLIENT/);

  assert.match(
    actors,
    /Object\.assign\(scopeFilter, buildExactAuditScopeFilter\(exactScope\)\)/
  );

  assert.match(actors, /user\.role === USER_ROLES\.CLIENT \? '' : user\.email/);
  assert.match(actors, /Pharmacy\.distinct\('ownerId'\)/);
  assert.match(actors, /AdminAuditLog\.distinct\('actorUserId'/);
  assert.match(actors, /Do not hide this actor from history/);
});

//===============================================================

test('S10.9 preserves legacy audit projection, filtering and paging metadata', () => {
  const projection = read('admin-audit-projection.ts');
  const filters = read('admin-audit-filters.ts');
  const history = read('admin-audit-read.service.ts');

  assert.match(projection, /normalizeStoredAdminAuditAction\(log\.action\)/);
  assert.match(projection, /getLegacyAuditSection\(log\.entityType\)/);
  assert.match(projection, /hasStatusChange/);

  // Historical Mixed snapshots may contain nested metadata or dates. Keep the
  // audit record immutable and expose only sanitized, parseable read DTOs.
  assert.match(
    projection,
    /before: serializeAuditSnapshot\(comment\?\.before \?\? log\.before\)/
  );

  assert.match(
    projection,
    /after: serializeAuditSnapshot\(comment\?\.after \?\? log\.after\)/
  );

  assert.match(projection, /projectCommentAudit\(log, audience\)/);
  assert.match(projection, /Object\.entries\(snapshot\)\.map/);
  assert.match(projection, /Number\.isFinite\(value\)/);

  assert.match(
    projection,
    /value\.every\(\(item\) => typeof item === 'string'\)/
  );

  assert.doesNotMatch(projection, /before: \{ \.\.\.log\.before \}/);
  assert.doesNotMatch(projection, /after: \{ \.\.\.log\.after \}/);

  const ownerHistory = readFileSync(
    resolve(SRC, 'services/owners/owner-audit-read.service.ts'),
    'utf8'
  );

  for (const reader of [history, ownerHistory]) {
    assert.match(reader, /\$gte: getStartOfBusinessDay\(query.dateFrom\)/);
    assert.match(reader, /\$lte: getEndOfBusinessDay\(query.dateTo\)/);

    assert.match(
      reader,
      /earliestCreatedAt:[\s\S]*?getBusinessCalendarDate\(earliest(?:Log)?\.createdAt\)/
    );

    assert.doesNotMatch(reader, /startOfUtcDay|endOfUtcDay/);
  }

  assert.match(filters, /section: \{ \$exists: false \}/);
  assert.match(history, /AdminAuditLog\.countDocuments\(filter\)/);
  assert.match(history, /\.sort\(\{ createdAt: -1, _id: -1 \}\)/);

  assert.match(
    history,
    /AdminAuditLog\.findOne\(scopeFilter\)[\s\S]*?\.sort\(\{ createdAt: 1, _id: 1 \}\)/
  );

  assert.match(history, /AdminAuditLog\.distinct\('action', scopeFilter\)/);
  assert.match(history, /AdminAuditLog\.distinct\('section', scopeFilter\)/);
});

//===============================================================

test('S14.18.94 audit writer handles legacy actors without name, without trusting request data', () => {
  const write = read('admin-audit-write.service.ts');

  assert.match(write, /\.select\('_id name email'\)/);

  assert.match(
    write,
    /typeof actor\.name === 'string' \? actor\.name\.trim\(\) : ''/
  );

  assert.match(
    write,
    /typeof actor\.email === 'string' \? actor\.email\.trim\(\) : ''/
  );

  assert.match(write, /actorEmail\.length <= ADMIN_AUDIT_LIMITS\.actorName/);
  assert.match(write, /`Account \$\{String\(actor\._id\)\.slice\(-8\)\}`/);

  assert.match(
    write,
    /actorNameSnapshot: normalizeAuditString\(\s*auditActorName,/
  );

  assert.doesNotMatch(write, /normalizeAuditString\(\s*actor\.name,/);
});

//===============================================================

test('product and request category audit captures names in the transaction and marks legacy lookup', () => {
  const write = read('admin-audit-write.service.ts');
  const history = read('admin-audit-read.service.ts');
  const category = read('admin-audit-product-request-category.ts');

  assert.match(
    write,
    /entityType === ADMIN_AUDIT_ENTITY_TYPES\.PRODUCT_REQUEST\s*\|\|\s*entityType === ADMIN_AUDIT_ENTITY_TYPES\.PRODUCT\)/
  );

  assert.match(
    history,
    /details\.entityType === 'productRequest'\s*\|\|\s*details\.entityType === 'product'\)/
  );

  assert.match(
    write,
    /resolveProductRequestAuditCategoryNames\(before, after, \{ session \}\)/
  );

  assert.match(
    history,
    /resolveProductRequestAuditCategoryNames\(\s*details\.before,\s*details\.after,\s*\{ legacyRead: true \}\s*\)/
  );

  assert.match(category, /hasOwnProperty.call\(snapshot, 'categoryName'\)/);
  assert.match(category, /current catalog name/);
  assert.match(category, /\.select\('_id name slug icon'\)/);
  assert.match(category, /!hasCategoryIcon\(snapshot\)/);
  assert.match(category, /typeof snapshot.categoryIcon === 'string'/);
  assert.match(category, /snapshot.categoryIcon.trim\(\)/);
  assert.match(category, /resolveProductCategoryIcon\(category\)/);
  assert.match(category, /snapshot.categoryIconSource = 'current_catalog'/);
  assert.match(category, /\.session\(options.session \?\? null\)/);
});

//===============================================================

test('global Admin audit gates all client markers before list, facets, actors and details', () => {
  const filters = read('admin-audit-filters.ts');

  const visibility =
    filters
      .split('export function buildAdminAuditVisibilityFilter(')[1]
      ?.split('const LEGACY_AUDIT_SECTION_ENTITY_TYPES')[0] ?? '';

  assert.match(visibility, /\{ section: ADMIN_AUDIT_SECTIONS\.CLIENTS \}/);

  assert.match(
    visibility,
    /\{ scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES\.CLIENT \}/
  );

  assert.match(
    visibility,
    /includeClients\s*\? \[\{ \$nor: \[buildAdminClientAuditScopeFilter\(\)\] \}\]/
  );

  assert.match(
    visibility,
    /entityType: ADMIN_AUDIT_ENTITY_TYPES\.CLIENT_COMMENT/
  );

  assert.match(
    read('admin-audit-actors.service.ts'),
    /buildAdminAuditVisibilityFilter\(\s*exactScope \? clientScope : includeClients,\s*includeOrders\s*\)/
  );
});
