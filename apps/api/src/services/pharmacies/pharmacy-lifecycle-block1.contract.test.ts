import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

// The API test runner uses apps/api as cwd. Root invocations are also supported.
// Avoid import.meta so the test still compiles under the API's Node16 tsconfig.
const repositoryRoot = existsSync(resolve(process.cwd(), 'apps/api/src'))
  ? process.cwd()
  : resolve(process.cwd(), '../..');

//===================================================================

const src = (path: string) =>
  readFileSync(resolve(repositoryRoot, path), 'utf8');

//===================================================================

const s = (name: string) => src(`apps/api/src/services/pharmacies/${name}`);

//===================================================================

const editor = src(
  'apps/pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyEditableTab.tsx'
);

const actions = src(
  'apps/pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyActions.tsx'
);

//===================================================================

test('active edits remain incremental; blocked/reactivation edits require verification completeness', () => {
  // Blocked and corrections-requested reactivation drafts use the complete
  // verification rules, unlike ordinary Active pharmacy draft edits.
  assert.match(editor, /pharmacy\.status === 'blocked'/);
  assert.match(editor, /pharmacy\.status === 'on_reactivation'/);
  assert.match(editor, /pharmacy\.reviewState === 'changes_requested'/);

  assert.match(
    editor,
    /const validationMode = isReactivationDraft \? 'verification' : 'draft'/
  );

  assert.match(
    editor,
    /validatePharmacyEditor\(\s*values,\s*documents\.length,\s*validationMode\s*\)/
  );

  assert.match(editor, /hasValidationErrors/);

  assert.match(
    editor,
    /disabled=\{!dirty \|\| busy !== null \|\| hasValidationErrors\}/
  );

  const saveService = s('pharmacy-owner-profile.service.ts');

  assert.match(saveService, /buildPendingModerationPayload/);

  // Full readiness is mandatory at submission. On blocked/reactivation edits,
  // the save service checks only the required fields actually edited so
  // incomplete legacy pharmacies can be completed one tab at a time.
  const reactivationSaveGuard =
    saveService
      .split('if (isReactivationDraft) {')[1]
      ?.split(
        '// Active and correction drafts may be saved incrementally'
      )[0] ?? '';

  assert.match(reactivationSaveGuard, /missingRequiredModerationFields\(/);

  assert.match(
    reactivationSaveGuard,
    /missing\.filter\(\(key\) => changed\.has\(key\)\)/
  );

  assert.match(reactivationSaveGuard, /if \(invalidEdited\.length\)/);

  assert.match(
    s('pharmacy-moderation.service.ts'),
    /missingRequiredModerationFields\(\s*pharmacy,\s*pendingBeforeSubmission\s*\)/
  );
});

//===================================================================

test('empty and unchanged pending proposals cannot be submitted', () => {
  assert.match(actions, /const hasChanges = moderationSummary\.length > 0/);

  assert.match(
    s('pharmacy-moderation.service.ts'),
    /hasEffectiveModerationChanges\(pharmacy, pendingBeforeSubmission\)/
  );
});

//===================================================================

test('payment identifiers are globally reserved for published and pending values', () => {
  const unique = s('pharmacy-payment-uniqueness.service.ts');

  assert.match(unique, /'taxId', 'iban', 'receiptEmail'/);
  assert.match(unique, /pendingModeration\.bankDetails/);
  assert.match(unique, /unique: true/);
  assert.doesNotMatch(unique, /name: 'payment_identifier_global_unique'/);
  assert.match(unique, /collection\.createIndex\(/);
  assert.match(unique, /syncPharmacyPaymentIdentifiers/);

  assert.match(
    s('pharmacy-owner-profile.service.ts'),
    /syncPharmacyPaymentIdentifiers/
  );

  assert.match(
    src('apps/api/src/services/admin/pharmacies/admin.service.ts'),
    /syncPharmacyPaymentIdentifiers/
  );
});

//===================================================================

test('new drafts can be physically deleted only after checking dependent resources', () => {
  const del = s('pharmacy-owner-delete-draft.service.ts');

  assert.match(del, /PHARMACY_STATUSES\.NEW/);
  assert.match(del, /Order\.exists/);
  assert.match(del, /ProductRequest\.exists/);

  assert.match(
    del,
    /ProductOffer\.exists\([\s\S]*?totalQuantity: \{ \$ne: 0 \}[\s\S]*?availableQuantity: \{ \$ne: 0 \}[\s\S]*?reservedQuantity: \{ \$ne: 0 \}/
  );

  assert.match(del, /Cart\.exists\([\s\S]*?'items.productOfferId'/);
  assert.match(del, /StockMovement\.exists/);

  assert.match(
    del,
    /ProductOffer\.deleteMany\([\s\S]*?pharmacyId: pharmacy\._id,[\s\S]*?totalQuantity: 0,[\s\S]*?availableQuantity: 0,[\s\S]*?reservedQuantity: 0/
  );

  assert.match(del, /deletedOffers\.deletedCount !== offerIds\.length/);
  assert.doesNotMatch(del, /OwnerProductSelection\.delete/);
  assert.match(del, /Pharmacy\.deleteOne/);
  assert.match(del, /PharmacyDocumentFile\.deleteMany/);
  assert.match(del, /appendAdminAuditLog/);
});

//===================================================================

test('reactivation remains blocked until the administrator approves', () => {
  const svc = s('pharmacy-owner-reactivation.service.ts');

  assert.match(svc, /PHARMACY_STATUSES\.BLOCKED/);
  assert.match(svc, /status: PHARMACY_STATUSES\.ON_REACTIVATION/);
  assert.match(svc, /reviewState: 'pending'/);
  assert.doesNotMatch(svc, /status: PHARMACY_STATUSES\.ACTIVE/);
  assert.match(actions, /Request reactivation/);
});
