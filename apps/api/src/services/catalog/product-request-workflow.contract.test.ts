import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

import type { ProductEntity } from '../../types/catalog/product';

import {
  inspectProductDraftIndexes,
  productDraftIndexSpecs,
} from '../../utils/catalog/product-draft-indexes';

import {
  activeProductHasUnpublishedChanges,
  publicationDraft,
  samePublication,
  workingProduct,
} from './product-publication';

//===================================================================

test('active product request articles have a storage-level uniqueness backstop', async () => {
  const [model, service, repair] = await Promise.all([
    readFile(
      resolve(process.cwd(), 'src/models/catalog/productRequest.model.ts'),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/catalog/product-request-management.service.ts'
      ),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/scripts/migrations/catalog/ensure-product-request-draft-index.ts'
      ),
      'utf8'
    ),
  ]);

  assert.match(
    model,
    /index\([\s\S]*?\{ article: 1 \}[\s\S]*?unique: true[\s\S]*?partialFilterExpression[\s\S]*?'new'[\s\S]*?'on_moderation'[\s\S]*?'approved'/
  );

  assert.match(
    repair,
    /ACTIVE_STATUSES = \['new', 'on_moderation', 'approved'\]/
  );

  assert.match(repair, /article: \{ \$gt: '' \}/);
  assert.match(repair, /E_PHARMACY_TEST_MONGODB_URI/);
  assert.match(repair, /if \(legacyCount \|\| duplicates\)/);
  assert.match(repair, /if \(!apply \|\| ready\) return;/);
  assert.doesNotMatch(repair, /\.(?:updateMany|deleteMany|syncIndexes)\(/);
  assert.match(service, /isDuplicateProductRequestArticleError/);
  assert.match(service, /PRODUCT_REQUEST_ERROR_CODES\.ARTICLE_CONFLICT/);
});

//===================================================================

test('admin moderation rejects direct approval; Product activation owns the approved relation', async () => {
  const [routes, service, source, status] = await Promise.all([
    readFile(
      resolve(process.cwd(), 'src/routes/admin/admin.routes.ts'),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/catalog/product-request-moderation.service.ts'
      ),
      'utf8'
    ),
    readFile(
      resolve(
        process.cwd(),
        'src/services/admin/catalog/admin-product-source.service.ts'
      ),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/admin/catalog/admin-product-status.service.ts'
      ),
      'utf8'
    ),
  ]);

  assert.match(
    routes,
    /adminRoutes\.use\([\s\S]*?authenticate,[\s\S]*?authorizeRoles\(USER_ROLES\.ADMIN\),[\s\S]*?resolveAdminAuthorization[\s\S]*?\);/
  );

  assert.match(
    routes,
    /'\/product-requests\/:requestId\/status'[\s\S]*?requireAdminPermission\(ADMIN_PERMISSIONS\.productRequests\.moderate\)[\s\S]*?productRequestModerationSchema/
  );

  assert.match(
    service,
    /currentStatus === 'on_moderation'[\s\S]*?!reviewState/
  );

  assert.match(
    service,
    /nextStatus === 'approved'[\s\S]*?nextStatus === 'rejected'/
  );

  assert.match(service, /mongoose\.startSession\(\)/);
  assert.match(service, /session\.withTransaction/);

  assert.match(
    service,
    /await assertNoSourceDraft\(productRequestId, session\)/
  );

  assert.match(
    service,
    /if \(input\.status === 'approved'\)[\s\S]*?throw httpError/
  );

  assert.doesNotMatch(service, /Product\.create|resolveApprovedProduct/);
  assert.match(source, /request\.productId = new Types\.ObjectId\(id\)/);

  assert.match(
    source,
    /request\.categoryMode === 'custom'[\s\S]*?request\.categoryId = product\.categoryId/
  );

  assert.match(source, /await request\.save\(\{ session \}\)/);

  assert.match(
    status,
    /session\.withTransaction[\s\S]*?approveProductSource\(\s*source,\s*product,\s*id,\s*actor,\s*session,\s*auditRequestId\s*,?\s*\)/
  );

  assert.match(service, /request\.history = \[/);
});

//===================================================================

test('demo characteristics backfill applies only missing fields to both collections', async () => {
  const source = await readFile(
    resolve(
      process.cwd(),
      'src/scripts/migrations/catalog/backfill-demo-product-characteristics.ts'
    ),
    'utf8'
  );

  // Both collections must pass through the field projection. Sending the
  // whole fixture includes an existing manufacturer and makes the atomic
  // optimistic filter match zero documents even when attributes are missing.
  assert.equal(
    (source.match(/missingAttributes\(doc, fixture\)/g) ?? []).length,
    2
  );

  assert.match(
    source,
    /updateIfMissing\([\s\S]*?Product\.collection,[\s\S]*?doc,[\s\S]*?missingAttributes\(doc, fixture\),[\s\S]*?products[\s\S]*?\)/
  );

  assert.match(
    source,
    /updateIfMissing\([\s\S]*?ProductRequest\.collection[\s\S]*?missingAttributes\(doc, fixture\),[\s\S]*?requests[\s\S]*?\)/
  );

  assert.match(source, /\{ _id: entry\._id, \$and: conditions \}/);
  assert.match(source, /\{ \$set: fields \}/);
  assert.doesNotMatch(source, /deleteMany|dropCollection|replaceOne/);
});

//===================================================================

test('supporting documents use owner-scoped binary storage and transactional attachment references', async () => {
  const read = async (relative: string) =>
    readFile(resolve(process.cwd(), relative), 'utf8');

  const [fileModel, fileService, writer, migration, routes, schema] =
    await Promise.all([
      read('src/models/catalog/productRequestDocumentFile.model.ts'),
      read('src/services/catalog/product-request-document.service.ts'),
      read('src/services/catalog/product-request-management.service.ts'),

      read(
        'src/scripts/migrations/catalog/migrate-product-request-documents.ts'
      ),

      read('src/routes/catalog/product-request.routes.ts'),
      read('src/schemas/catalog/product-request.schema.ts'),
    ]);

  assert.match(
    fileModel,
    /content:\s*\{[\s\S]*?type: Buffer[\s\S]*?select: false/
  );

  assert.match(
    fileModel,
    /index\(\s*\{ expiresAt: 1 \},\s*\{ expireAfterSeconds: 0 \}\s*\)/
  );

  assert.match(fileService, /decodeAndVerifyDocumentUpload/);
  assert.match(fileService, /ownerId,[\s\S]*?requestId/);
  assert.match(fileService, /requestId: \{ \$exists: false \}/);
  assert.match(fileService, /select\('\+content'\)/);
  assert.match(writer, /session\.withTransaction/);
  assert.match(writer, /resolveProductRequestDocuments/);
  assert.match(writer, /reconcileProductRequestDocuments/);
  assert.match(writer, /ProductRequestDocumentFile\.deleteMany/);

  assert.match(
    routes,
    /'\/documents'[\s\S]*?authorizeRoles\(USER_ROLES\.PHARMACY\)/
  );

  assert.match(schema, /documentId: mongoIdSchema\.optional\(\)/);
  assert.match(migration, /process\.argv\.includes\('--apply'\)/);
  assert.match(migration, /session\.withTransaction/);
});

//===================================================================

test('owner cancellation validates and records the selected reason in the request, history and audit', async () => {
  const read = (relative: string) =>
    readFile(resolve(process.cwd(), relative), 'utf8');

  const [route, controller, service] = await Promise.all([
    read('src/routes/catalog/product-request.routes.ts'),
    read('src/controllers/catalog/product-request.controller.ts'),
    read('src/services/catalog/product-request-management.service.ts'),
  ]);

  assert.match(
    route,
    /'\/:requestId\/cancel'[\s\S]*?authorizeRoles\(USER_ROLES\.PHARMACY\)[\s\S]*?body: productRequestCancellationSchema/
  );

  assert.match(
    controller,
    /cancelProductRequestService\([\s\S]*?res\.locals\.validated\.body\.reason/
  );

  const cancel = service.slice(
    service.indexOf('export async function cancelProductRequestService')
  );

  assert.match(cancel, /request\.reviewState !== 'changes_requested'/);
  assert.match(cancel, /request\.rejectionReason = cancellationReason/);
  assert.match(cancel, /description: cancellationReason/);

  assert.match(
    cancel,
    /auditProductRequestMutation\([\s\S]*?reason: cancellationReason/
  );
});

//===================================================================

test('Product draft index migration verifies replacements before dropping the legacy index and never rewrites business data', async () => {
  const repair = await readFile(
    resolve(
      process.cwd(),
      'src/scripts/migrations/catalog/ensure-product-draft-index.ts'
    ),
    'utf8'
  );

  assert.match(repair, /E_PHARMACY_TEST_MONGODB_URI/);
  assert.match(repair, /inspectProductDraftIndexes\(indexes\)/);
  assert.match(repair, /inspectProductDraftIndexes\(built\)/);
  assert.match(repair, /inspectProductDraftIndexes\(finalIndexes\)/);
  assert.match(repair, /--maintenance-approved/);
  assert.match(repair, /--production-approved/);
  assert.match(repair, /if \(!apply \|\| ready\) return;/);

  assert.match(
    repair,
    /createIndex\([\s\S]*?const built = await products\.indexes\(\);[\s\S]*?dropIndex\(PRODUCT_LEGACY_ARTICLE_INDEX_NAME\)/
  );

  assert.doesNotMatch(
    repair,
    /\.(?:updateOne|updateMany|deleteOne|deleteMany|syncIndexes|dropIndexes)\(/
  );
});

//===================================================================

test('draft index readiness detects a recreated legacy index and never accepts an unexpected full unique article index', async () => {
  const replacements = productDraftIndexSpecs.map((spec) => ({
    name: spec.name,
    key: spec.key,
    unique: true,
    partialFilterExpression: spec.filter,
  }));

  const legacy = { name: 'article_1', key: { article: 1 }, unique: true };
  const ready = inspectProductDraftIndexes(replacements);

  assert.equal(ready.ready, true);
  assert.equal(ready.legacyArticleIndexPresent, false);
  assert.equal(ready.expectedLegacy, true);
  assert.deepEqual(ready.missingIndexes, []);
  assert.deepEqual(ready.mismatchedIndexes, []);

  // Model startup in another deployment can reintroduce this index even
  // after a successful maintenance migration. Recheck live metadata.
  const recreated = inspectProductDraftIndexes([...replacements, legacy]);

  assert.equal(recreated.ready, false);
  assert.equal(recreated.legacyArticleIndexPresent, true);
  assert.equal(recreated.expectedLegacy, true);
  assert.equal(inspectProductDraftIndexes(replacements).ready, true);
  assert.equal(inspectProductDraftIndexes([]).ready, false);

  assert.deepEqual(
    inspectProductDraftIndexes(replacements.slice(0, 1)).missingIndexes,
    ['product_source_request_unique']
  );

  const mismatched = inspectProductDraftIndexes([
    { ...replacements[0], partialFilterExpression: undefined },
    replacements[1],
  ]);

  assert.equal(mismatched.ready, false);
  assert.deepEqual(mismatched.mismatchedIndexes, [replacements[0].name]);

  for (const direction of [1, -1]) {
    const unexpected = inspectProductDraftIndexes([
      ...replacements,
      {
        name: 'old_article_unique',
        key: { article: direction },
        unique: true,
      },
    ]);

    assert.equal(unexpected.ready, false);
    assert.deepEqual(unexpected.unexpectedArticleIndexes, [
      'old_article_unique',
    ]);
  }

  assert.equal(
    inspectProductDraftIndexes([...replacements, { ...legacy, sparse: true }])
      .expectedLegacy,
    false
  );

  const [server, diagnostics, mutation] = await Promise.all([
    readFile(resolve(process.cwd(), 'src/server.ts'), 'utf8'),

    readFile(
      resolve(
        process.cwd(),
        'src/services/catalog/product-draft-index-diagnostics.ts'
      ),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/admin/catalog/admin-product-mutation.service.ts'
      ),
      'utf8'
    ),
  ]);

  assert.match(
    server,
    /await Product\.init\(\)[\s\S]*?reportProductDraftIndexState\(\s*'startup'\s*\)/
  );

  assert.match(
    diagnostics,
    /inspectProductDraftIndexes\(\s*await Product\.collection\.indexes\(\)\s*\)/
  );

  assert.doesNotMatch(
    diagnostics,
    /\.(?:dropIndex|dropIndexes|syncIndexes|createIndex|createIndexes|updateMany|deleteMany)\(/
  );

  assert.match(
    mutation,
    /await reportProductDraftIndexState\(\s*'draft-conflict',\s*requestId\s*\)/
  );
});

//===================================================================

test('standalone Product mutations preserve transactions, private media and article locks', async () => {
  const read = (relative: string) =>
    readFile(resolve(process.cwd(), relative), 'utf8');

  const [
    mutation,
    documents,
    media,
    requests,
    approval,
    lifecycle,
    maintenance,
    deleteEligibility,
  ] = await Promise.all([
    read('src/services/admin/catalog/admin-product-mutation.service.ts'),
    read('src/services/admin/catalog/admin-product-documents.ts'),
    read('src/services/media/managed-photo.service.ts'),
    read('src/services/catalog/product-request-management.service.ts'),
    read('src/services/catalog/product-request-moderation.service.ts'),
    read('src/services/media/product-photo-lifecycle.ts'),
    read('src/scripts/maintenance/reconcile-product-photos.ts'),
    read('src/services/admin/catalog/admin-product-delete-eligibility.ts'),
  ]);

  assert.match(mutation, /session\.withTransaction/);

  assert.match(
    mutation,
    /Product\.create\([\s\S]*?\.catch\(\(error: unknown\)\s*=>/
  );

  assert.match(
    mutation,
    /!form\.article\s*&&\s*isMissingProductArticleDuplicateKeyError\(error\)/
  );

  assert.match(mutation, /PRODUCT_DRAFT_INDEX_MIGRATION_REQUIRED/);
  assert.match(mutation, /draftOnly\s*&&\s*product\.status\s*!==\s*'new'/);

  const deleteDraft = mutation.slice(
    mutation.indexOf('export async function deleteAdminProduct('),
    mutation.indexOf('export async function downloadAdminProductPhoto(')
  );

  assert.doesNotMatch(deleteEligibility, /ProductAdminComment/);

  for (const model of [
    'ProductOffer',
    'StockMovement',
    'OwnerProductSelection',
    'ProductRequest',
    'Order',
    'ProductReview',
    'Client',
    'PharmacyNote',
  ]) {
    assert.match(deleteEligibility, new RegExp(`${model}\\.exists\\(`));
  }

  assert.match(
    deleteDraft,
    /await transaction\(async \(session\) => \{[\s\S]*?hasAdminProductDeleteDependencies\(id, session\)[\s\S]*?PRODUCT_DELETED[\s\S]*?await ProductAdminComment\.deleteMany\(\{\s*productId:\s*id\s*,?\s*\}\)\.session\(\s*session\s*,?\s*\)[\s\S]*?await Product\.deleteOne\(\{\s*_id:\s*id,\s*status:\s*'new'\s*,?\s*\}\)\.session\(\s*session\s*,?\s*\)/
  );

  assert.doesNotMatch(deleteDraft, /AdminAuditLog\.(?:deleteOne|deleteMany)/);
  assert.match(mutation, /product\.updatedAt\.toISOString\(\) !== revision/);
  assert.match(mutation, /storeManagedPhoto\(image\.dataUrl, true\)/);

  assert.match(
    media,
    /'metadata\.privateProductPhoto': privatePhoto \? true : \{ \$ne: true \}/
  );

  assert.match(
    documents,
    /uploadedByUserId:\s*actor,\s*productId:\s*\{\s*\$exists:\s*false\s*\}/
  );

  assert.match(
    mutation,
    /pendingPublication:\s*samePublication\(draft, original\)/
  );

  assert.doesNotMatch(mutation, /await publishProductPhoto\(/);
  assert.match(mutation, /await product\.save\(\{[^}]*session/);
  assert.match(mutation, /validateModifiedOnly:\s*published/);
  assert.match(media, /await reserveProductPhoto\(id,\s*reservedIds\)/);
  assert.match(media, /openUploadStreamWithId/);
  assert.match(media, /await isPublishedProductPhoto\(id\)/);
  assert.match(lifecycle, /publishedAt:\s*new Date\(\)/);

  const photoGuard =
    /if\s*\(\s*\(?\s*await\s+isPublishedProductPhoto\(\s*id\s*\)\s*\)?\s*\|\|\s*\(?\s*await\s+hasProductReference\(\s*id\s*\)\s*\)?\s*\)\s*\{?\s*/;

  const remove = lifecycle.slice(
    lifecycle.indexOf('export async function removeUnreferencedProductPhoto'),
    lifecycle.indexOf('export async function reconcilePrivateProductPhotos')
  );

  const reconcile = lifecycle.slice(
    lifecycle.indexOf('export async function reconcilePrivateProductPhotos')
  );

  assert.match(remove, new RegExp(`${photoGuard.source}return\\s+false\\s*;`));
  assert.match(reconcile, new RegExp(`${photoGuard.source}continue\\s*;`));
  assert.match(lifecycle, /mediaPhotos\.chunks/);
  assert.match(maintenance, /--maintenance-approved/);
  assert.match(maintenance, /--production-approved/);
  assert.match(documents, /decodeAndVerifyDocumentUpload/);
  assert.match(requests, /lockProductArticles\(session, \[input\.article\]\)/);

  assert.match(
    approval,
    /if \(input\.status === 'approved'\)[\s\S]*?throw httpError/
  );

  assert.match(mutation, /lockProductSource[\s\S]*?await assertNoSourceDraft/);
  assert.match(mutation, /await copySourceDocuments/);
  assert.match(mutation, /copyPublicRequestPhoto/);

  // The saved request can describe the large WebP derivative, not its original.
  // A copied Product must retain actual master metadata for strict activation.
  assert.match(
    media,
    /const matchesMaster =\s*masterType === mimeType && master\.length === expectedSize/
  );

  assert.match(
    media,
    /!privateSource && mimeType === 'image\/webp'[\s\S]*?filename: mediaName\(id, 'large'\)[\s\S]*?'metadata\.photoId': id[\s\S]*?'metadata\.privateProductPhoto': \{ \$ne: true \}[\s\S]*?length: expectedSize/
  );

  assert.match(media, /data:\$\{masterType\};base64/);
  assert.match(media, /type: masterType,\s*size: bytes\.length/);

  assert.match(
    mutation,
    /const copied = await copyPublicRequestPhoto[\s\S]*?photo = \{[\s\S]*?\.\.\.copied/
  );
});

//===================================================================

test('Product lifecycle shares a transaction write lock with every stock-increasing production path', async () => {
  const read = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');

  const [status, lock, stock, owner, management, history, approval] =
    await Promise.all([
      read('src/services/admin/catalog/admin-product-status.service.ts'),
      read('src/services/catalog/product-inventory-lock.ts'),
      read('src/services/inventory/stock.service.ts'),
      read('src/services/catalog/owner-product-catalog.service.ts'),
      read('src/services/catalog/product-management.service.ts'),
      read('src/services/inventory/stock-movement-read.service.ts'),
      read('src/services/catalog/product-request-moderation.service.ts'),
    ]);

  assert.match(
    status,
    /session\.withTransaction[\s\S]*?Product\.updateOne[\s\S]*?inventoryRevision:\s*1[\s\S]*?await assertNoStockOrOpenOrders/
  );

  assert.match(
    status,
    /'totalQuantity', 'reservedQuantity', 'availableQuantity'/
  );

  assert.match(status, /status:\s*\{\s*\$in:\s*\['new', 'in_progress'\]\s*\}/);
  assert.match(status, /publishProductPhoto\(newMediaId, id, session\)/);

  assert.match(
    status,
    /await publishProductPhoto\(photo\.mediaId, id, session\)/
  );

  assert.match(status, /product\.set\('pendingPublication', undefined\)/);
  assert.match(status, /PRODUCT_PUBLISHED/);
  assert.match(status, /PRODUCT_STATUS_CHANGED/);

  assert.match(
    status,
    /product\.sourceRequestId\s*&&\s*!canActivateFromRequest/
  );

  assert.match(status, /await lockProductSource/);
  assert.match(status, /await approveProductSource/);

  // Status transitions must never create offers after the owner catalog cutover.
  assert.doesNotMatch(status, /ensureCatalogProductOffer|restoreMissingOffers/);

  assert.match(lock, /session\.inTransaction\(\)/);
  assert.match(lock, /inventoryRevision:\s*1/);

  assert.match(
    stock,
    /reserveOfferStock[\s\S]*?await lockActiveProduct\(target\.productId, session\)[\s\S]*?ProductOffer\.findOneAndUpdate/
  );

  assert.match(stock, /restoreCommittedStock[\s\S]*?await lockActiveProduct/);
  assert.match(stock, /if \(stockDelta > 0\) await lockActiveProduct/);

  const inherit = owner
    .split('export async function inheritOwnerCatalogForNewPharmacy')[1]!
    .split('export async function addOwnerCatalogProduct')[0]!;

  const add = owner.split('export async function addOwnerCatalogProduct')[1]!;

  assert.match(
    inherit,
    /await lockPublishedProduct\(product\._id, session, product\.status\)[\s\S]*?await ensureCatalogProductOffer\(\s*\{[^}]*quantity:\s*0,[^}]*\},\s*session\s*\)/
  );

  assert.match(
    add,
    /await withProductInventoryTransaction\(undefined, async \(session\) => \{[\s\S]*?await lockActiveProduct\(product\._id, session\)[\s\S]*?OwnerProductSelection\.updateOne[\s\S]*?await ensureCatalogProductOffer\(\s*\{[^}]*quantity,[^}]*\},\s*session\s*\)/
  );

  assert.match(
    management,
    /await addOwnerCatalogProduct\(productId, ownerId\)/
  );

  assert.doesNotMatch(
    management,
    /ensureCatalogProductOffer|recordInitialStockArrival/
  );

  assert.match(
    history,
    /await lockActiveProduct[\s\S]*?await backfillLegacyStockHistory/
  );

  assert.doesNotMatch(approval, /Product\.create|resolveApprovedProduct/);
});

//===================================================================

test('working publication snapshots preserve public data and exclude private documents', () => {
  const published = {
    name: 'Published name',
    article: 'PUBLIC-123',
    categoryId: 'a'.repeat(24),
    brand: 'Original',
    description: 'Published description',
    status: 'active',
  } as unknown as ProductEntity;

  const original = publicationDraft(published);

  assert.ok(
    samePublication(
      original,
      publicationDraft({ ...published, additionalFiles: [] })
    )
  );

  const draft = publicationDraft({
    ...published,
    name: 'Working name',
    brand: undefined,
  });

  assert.equal(samePublication(original, draft), false);
  assert.equal(draft.brand, null);

  const combined = { ...published, pendingPublication: draft };

  assert.equal(workingProduct(combined).name, 'Working name');
  assert.equal(workingProduct(combined).brand, undefined);
  assert.equal(combined.name, 'Published name');
  assert.equal(combined.brand, 'Original');

  assert.ok(
    samePublication(
      original,

      publicationDraft({
        ...workingProduct(combined),
        name: published.name,
        brand: published.brand,
      })
    )
  );
});

//===================================================================

// The editor may overlay the working snapshot; the catalogs must not.
test('ordinary Admin and Pharmacy catalog reads never overlay unpublished fields or serve pending photos', async () => {
  const [adminRead, managementRead, catalogRead] = await Promise.all([
    readFile(
      resolve(
        process.cwd(),
        'src/services/admin/catalog/admin-product-read.service.ts'
      ),
      'utf8'
    ),

    readFile(
      resolve(
        process.cwd(),
        'src/services/catalog/product-management.service.ts'
      ),
      'utf8'
    ),

    readFile(
      resolve(process.cwd(), 'src/services/catalog/product-shared.ts'),
      'utf8'
    ),
  ]);

  assert.equal(adminRead.match(/\.\.\.workingProductStages\(\)/g)?.length, 1);

  assert.match(
    adminRead,
    /export async function getAdminProductDetailService[\s\S]*?publishedValues:[\s\S]*?\.\.\.workingProductStages\(\)/
  );

  assert.doesNotMatch(
    managementRead,
    /workingProductStages|pendingPublication\.productImage/
  );

  assert.doesNotMatch(
    catalogRead,
    /workingProductStages|workingPhotoPrivate|\$pendingPublication\./
  );

  assert.match(managementRead, /'productImage\.mediaId': mediaId/);
  assert.match(managementRead, /readManagedPhoto\(mediaId, size\)/);
});

//===================================================================

test('catalog publication state is projected as a cabinet-only boolean without draft data', async () => {
  assert.deepEqual(activeProductHasUnpublishedChanges, {
    $and: [
      { $eq: ['$status', 'active'] },
      { $eq: [{ $type: '$pendingPublication' }, 'object'] },
    ],
  });

  const [admin, catalog, serializers, purchases] = await Promise.all(
    [
      'src/services/admin/catalog/admin-product-read-pipeline.ts',
      'src/services/catalog/product-shared.ts',
      'src/services/catalog/product-projections.ts',
      'src/services/clients/client-purchases-aggregation.ts',
    ].map((path) => readFile(resolve(process.cwd(), path), 'utf8'))
  );

  assert.match(
    admin,
    /hasUnpublishedChanges: activeProductHasUnpublishedChanges/
  );

  assert.match(
    catalog,
    /hasUnpublishedChanges: activeProductHasUnpublishedChanges[\s\S]*?pendingPublication: 0/
  );

  assert.equal(
    (serializers.match(/includePublicationState = false/g) ?? []).length,
    2
  );

  assert.equal(
    (serializers.match(/\.\.\.\(includePublicationState/g) ?? []).length,
    2
  );

  assert.match(
    purchases,
    /hasUnpublishedChanges: activeProductHasUnpublishedChanges/
  );

  assert.doesNotMatch(serializers, /pendingPublication/);
});
