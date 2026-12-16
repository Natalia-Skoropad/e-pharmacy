import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

//===============================================================

const read = (path: string) =>
  readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

//===============================================================

test('owner-wide client comments use the existing opt-in BFF route, not pharmacy comments', () => {
  const controller = read('controllers/pharmacies/pharmacy-note.controller.ts');
  const routes = read('routes/pharmacies/pharmacy-note.routes.ts');
  const schema = read('schemas/pharmacies/pharmacy-note.schema.ts');

  assert.match(
    schema,
    /scope: z\.enum\(\['client', 'product'\]\)\.optional\(\)/
  );

  assert.match(routes, /query: clientNoteScopeQuerySchema/);
  assert.match(controller, /query\.scope === 'client'/);
  assert.match(controller, /getClientCardNotesService/);
  assert.match(controller, /createClientCardNoteService/);
  assert.match(controller, /deleteClientCardNoteService/);
  assert.match(controller, /: await getPharmacyNotesService/);
  assert.match(controller, /: await createPharmacyNoteService/);
  assert.match(controller, /: await deletePharmacyNoteService/);
});

//===============================================================

test('comments use Clients access at the owner boundary, not selected or assigned pharmacy', () => {
  const service = read('services/clients/client-note.service.ts');

  assert.match(service, /listUserPharmacyMemberships\(actor\.id\)/);

  assert.match(
    service,
    /canPharmacyMembershipUseCapability\(\s*member\.membershipRole,\s*'read_clients'\s*\)/
  );

  assert.doesNotMatch(
    service,
    /'manage_internal_notes'|'read_internal_notes'|getSelectedPharmacyId/
  );

  assert.match(service, /grantedOwnerIds/);
  assert.match(service, /ownerId: \{ \$in: activeOwners\.map/);
  assert.match(service, /client\.isDefaultPharmacyClient/);
  assert.match(service, /defaultPharmacyId/);
  assert.match(service, /Order\.distinct\('pharmacyId'/);
  assert.match(service, /ownerIdsForClient/);
  assert.match(service, /ownerIdsForClient\.includes\(actor\.id\)/);
  assert.match(service, /owner context is ambiguous/);
  assert.match(service, /status: \{ \$ne: PHARMACY_STATUSES\.BLOCKED \}/);
  assert.match(service, /status: \{ \$ne: USER_STATUSES\.BLOCKED \}/);
});

//===============================================================

test('new client-card comments are owner-scoped; legacy pharmacy notes remain readable', () => {
  const service = read('services/clients/client-note.service.ts');
  const model = read('models/pharmacies/pharmacyNote.model.ts');

  // New notes are owner-scoped, while the read filter separately supports
  // legacy pharmacy-scoped entries for that same authorized owner.
  assert.match(service, /function noteFilter\(scope: ClientCardNoteScope\)/);
  assert.match(service, /entityType: 'client' as const/);
  assert.match(service, /entityId: scope\.clientObjectId/);
  assert.match(service, /\$or:\s*\[\s*\{ ownerId: scope\.ownerObjectId \}/);
  assert.match(service, /ownerId: scope\.ownerObjectId/);
  assert.match(service, /ownerId: \{ \$exists: false \}/);
  assert.match(service, /pharmacyId: \{ \$in: scope\.legacyPharmacyIds \}/);
  assert.match(service, /ownerNoteReplayFilter/);
  assert.match(service, /noteFilter\(scope\)/);
  assert.match(model, /ownerId\?: Schema\.Types\.ObjectId/);
  assert.match(model, /return !this\.ownerId/);
  assert.match(model, /owner_client_comment_idempotency/);

  assert.match(
    model,
    /\['client', 'product', 'product_request'\]\.includes\(\s*this\.entityType\s*\)\s*&&\s*!this\.pharmacyId/
  );
});

//===============================================================

test('create and delete are audited as owner activity with private comment snapshots and without pharmacy IDs', () => {
  const service = read('services/clients/client-note.service.ts');

  const activity = service.slice(
    service.indexOf('async function appendClientCommentActivity'),
    service.indexOf('/** Do not log the note text')
  );

  assert.match(activity, /appendAdminAuditLog\(/);
  assert.match(activity, /CLIENT_COMMENT_AUDIT_EVENTS\.CREATED/);
  assert.match(activity, /CLIENT_COMMENT_AUDIT_EVENTS\.DELETED/);
  assert.match(activity, /\.\.\.auditEvent/);

  assert.match(
    activity,
    /scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES\.PHARMACY_OWNER/
  );

  assert.match(activity, /scopeEntityId: input\.ownerId/);
  assert.match(activity, /text: input\.note\.text/);
  assert.match(activity, /snapshotAuditComment/);
  assert.doesNotMatch(activity, /pharmacyId: input\.pharmacyId/);
  assert.match(activity, /changedFields: Object\.keys\(snapshot\)/);
});

//===============================================================

test('replica sets can use transactions; standalone compensates unaudited writes', () => {
  const service = read('services/clients/client-note.service.ts');
  const mutation = read('services/admin/audit/comment-audit-mutation.ts');

  assert.match(mutation, /isUnsupportedMongoTransaction/);
  assert.match(mutation, /transaction numbers are only allowed/);
  assert.match(mutation, /code === 263/);

  assert.match(
    service,
    /runCommentAuditMutation\(async \(session, compensate\) =>/
  );

  assert.match(service, /if \(compensate\)[\s\S]*?PharmacyNote\.deleteOne/);

  assert.match(
    service,
    /if \(compensate\)[\s\S]*?PharmacyNote\.collection\.insertOne/
  );

  assert.match(mutation, /database\.admin\(\)\.command\(\{ hello: 1 \}\)/);
  assert.match(mutation, /if \(!\(await supportsCommentTransactions\(\)\)\)/);
  assert.match(mutation, /await mutation\(undefined, true\)/);
  assert.doesNotMatch(service, /fallbackSession/);

  const auditWriter = read('services/admin/audit/admin-audit-write.service.ts');

  assert.match(auditWriter, /session\?: ClientSession/);
  assert.match(auditWriter, /\.session\(session \?\? null\)/);
  assert.match(auditWriter, /session \? \{ session \} : \{\}/);
});

//===============================================================

test('Admin client comments have independent persistence, exact client scope and isolated audit actions', () => {
  const service = read(
    'services/admin/clients/client-admin-comment.service.ts'
  );

  const model = read('models/admin/comments/clientAdminComment.model.ts');
  const schema = read('schemas/clients/client-admin-comment.schema.ts');
  const filters = read('services/admin/audit/admin-audit-filters.ts');
  const ownerPolicy = read('services/owners/owner-audit-policy.ts');

  assert.match(model, /model<ClientAdminCommentEntity>/);

  assert.match(
    model,
    /\{ createdByAdminUserId: 1, clientRequestId: 1 \},\s*\{ unique: true \}/
  );

  assert.match(schema, /PRIVATE_COMMENT_MAX_LENGTH/);
  assert.match(schema, /clientRequestId: z\.string\(\)\.trim\(\)\.uuid\(\)/);
  assert.match(service, /role: USER_ROLES\.CLIENT/);
  assert.match(service, /ClientAdminComment\.find\(\{ clientId \}\)/);

  assert.match(
    service,
    /ClientAdminComment\.findOneAndDelete\(\s*\{\s*_id: commentId,\s*clientId,/
  );

  assert.match(service, /session\.withTransaction/);
  assert.match(service, /CLIENT_ADMIN_COMMENT_CREATED/);
  assert.match(service, /CLIENT_ADMIN_COMMENT_DELETED/);
  assert.match(service, /scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES\.CLIENT,/);
  assert.match(filters, /CLIENT_ADMIN_COMMENT/);
  assert.doesNotMatch(ownerPolicy, /client\.adminComment|clientAdminComment/);

  assert.doesNotMatch(
    read('services/clients/client-note.service.ts'),
    /ClientAdminComment/
  );

  assert.doesNotMatch(service, /PharmacyNote/);
});
