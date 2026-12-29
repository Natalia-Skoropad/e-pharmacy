import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===============================================================

const read = (path: string) =>
  readFile(resolve(process.cwd(), 'src', path), 'utf8');

//===============================================================

test('Stage 14.7 dedicated pharmacy activity uses permission, params and shared Audit, not browser filtering', async () => {
  const [routes, controller, service] = await Promise.all([
    read('routes/admin/admin.routes.ts'),
    read('controllers/admin/admin-activity.controller.ts'),
    read('services/admin/audit/admin-pharmacy-activity.service.ts'),
  ]);

  assert.match(
    routes,
    /'\/pharmacies\/:pharmacyId\/activity',[\s\S]*?ADMIN_PERMISSIONS\.pharmacies\.view[\s\S]*?adminAuditListQuerySchema[\s\S]*?listPharmacyActivityByAdmin/
  );

  assert.match(
    routes,
    /'\/pharmacies\/:pharmacyId\/activity\/:auditLogId',[\s\S]*?ADMIN_PERMISSIONS\.pharmacies\.view[\s\S]*?adminPharmacyAuditLogParamsSchema/
  );

  assert.match(controller, /listAdminPharmacyActivityService\(/);
  assert.match(service, /Pharmacy\.exists/);
  assert.match(service, /listAdminAuditLogsService\(query, \{ pharmacyId \}\)/);
  assert.match(service, /listAdminAuditActorsService\(\{ pharmacyId \}\)/);

  assert.match(
    routes,
    /'\/pharmacies\/:pharmacyId\/activity\/actors',[\s\S]*?ADMIN_PERMISSIONS\.pharmacies\.view/
  );

  assert.match(
    service,
    /getAdminAuditLogService\(auditLogId, \{ pharmacyId \}\)/
  );
});

//===============================================================

test('Stage 14.7 exact scope covers legacy owner-scoped moderation and pharmacy-scoped comments without weakening Owner Activity', async () => {
  const [auditScope, auditRead, auditActors, model, owner] = await Promise.all([
    read('services/admin/audit/admin-audit-filters.ts'),
    read('services/admin/audit/admin-audit-read.service.ts'),
    read('services/admin/audit/admin-audit-actors.service.ts'),
    read('models/audit/adminAuditLog.model.ts'),
    read('services/admin/owners/admin-pharmacy-owner-activity.service.ts'),
  ]);

  assert.match(auditScope, /function buildPharmacyAuditScopeFilter/);
  assert.match(auditScope, /PHARMACY_PRIVATE_COMMENT/);

  const detail = await read(
    'services/admin/pharmacies/admin-pharmacy-detail-read.service.ts'
  );

  assert.match(
    detail,
    /AdminAuditLog\.countDocuments\(\{\s*\.\.\.buildAdminAuditVisibilityFilter\(\),\s*\.\.\.buildPharmacyAuditScopeFilter/
  );

  assert.match(auditScope, /\{ pharmacyId: id \}/);

  assert.match(
    auditScope,
    /entityType: ADMIN_AUDIT_ENTITY_TYPES\.PHARMACY, entityId: id/
  );

  assert.match(
    auditScope,
    /scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES\.PHARMACY,[\s\S]*?scopeEntityId: id/
  );

  assert.match(
    auditRead,
    /const exactPharmacyFilter = exactScope\s*\? buildExactAuditScopeFilter\(exactScope\)\s*: null;/
  );

  assert.match(
    auditRead,
    /const constraints = \[\s*exactPharmacyFilter,\s*ownerFilter,?\s*\]\.filter\(Boolean\);\s*if \(constraints\.length\) filter\.\$and = constraints/
  );

  assert.match(
    auditRead,
    /scopeFilter: Record<string, unknown> = \{\s*\.\.\.buildAdminAuditVisibilityFilter\(clientVisibility, includeOrders\),\s*\.\.\.\(constraints.length/
  );

  assert.match(
    auditRead,
    /const authorizationFilter\s*=\s*\{\s*\.\.\.buildAdminAuditVisibilityFilter\(\s*exactScope\s*\?\s*'clientId' in exactScope\s*:\s*includeClients,\s*includeOrders\s*,?\s*\),\s*\.\.\.\(exactScope\s*\?\s*\{\s*\$and:\s*\[buildExactAuditScopeFilter\(exactScope\)\]\s*\}\s*:\s*\{\s*\}\s*\),?\s*\};\s*let auditLog\s*=\s*await AdminAuditLog\.findOne\(\{\s*_id:\s*new Types\.ObjectId\(auditLogId\),\s*\.\.\.authorizationFilter,?\s*\}\)/
  );

  assert.match(
    auditScope,
    /return 'pharmacyId' in scope\s*\? buildPharmacyAuditScopeFilter\(scope\.pharmacyId\)/
  );

  assert.match(model, /pharmacyId:[\s\S]*?type: String/);
  assert.match(model, /index\(\s*\{ pharmacyId: 1, createdAt: -1/);

  // All dedicated owner activity reads must pass the same exact owner scope,
  // without enabling client/order visibility or using the broader owner filter.
  assert.match(
    owner,
    /return listAdminAuditLogsService\(\s*\{[^}]*\},\s*\{ ownerId \},\s*false,\s*false\s*\)/
  );

  assert.match(
    owner,
    /return listAdminAuditActorsService\(\{ ownerId \}, false, false\)/
  );

  assert.match(
    owner,
    /return getAdminAuditLogService\(auditLogId, \{ ownerId \}, false, false\)/
  );

  assert.match(
    auditActors,
    /Object\.assign\(scopeFilter, buildExactAuditScopeFilter\(exactScope\)\)/
  );

  // The shared exact-scope builder now owns the strict owner constraints.
  assert.match(
    auditScope,
    /if \('ownerId' in scope\) \{\s*if \(!Types\.ObjectId\.isValid\(scope\.ownerId\)\)\s*throw new TypeError\([^)]*\);\s*const id = scope\.ownerId\.toLowerCase\(\);\s*return \{\s*section: ADMIN_AUDIT_SECTIONS\.PHARMACY_OWNERS,\s*scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES\.PHARMACY_OWNER,\s*scopeEntityId: id,/
  );
});
