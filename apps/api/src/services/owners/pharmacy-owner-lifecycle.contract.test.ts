import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { updateAdminPharmacyOwnerStatusSchema } from '../../schemas/admin/owners/admin-pharmacy-owner.schema';

//===================================================================

function read(relativePath: string): string {
  return readFileSync(resolve(__dirname, relativePath), 'utf8');
}

//===================================================================

test('owner lifecycle route is permission-protected and manual activation cannot target new', () => {
  const routes = read('../../routes/admin/admin.routes.ts');

  assert.match(
    routes,
    /patch\(\s*['"]\/pharmacy-owners\/:ownerId\/status['"][\s\S]*?ADMIN_PERMISSIONS\.pharmacyOwners\.edit[\s\S]*?updateAdminPharmacyOwnerStatusSchema[\s\S]*?updatePharmacyOwnerStatusByAdmin/
  );

  const schema = updateAdminPharmacyOwnerStatusSchema;
  const reason = '  Compliance review  ';

  assert.deepEqual(schema.parse({ status: 'blocked', reason }), {
    status: 'blocked',
    reason: 'Compliance review',
  });

  for (const reasonCode of [
    'issue_resolved',
    'verification_completed',
    'restriction_reviewed',
    'other',
  ]) {
    assert.deepEqual(schema.parse({ status: 'active', reason, reasonCode }), {
      status: 'active',
      reason: 'Compliance review',
      reasonCode,
    });

    assert.equal(
      schema.safeParse({ status: 'blocked', reason, reasonCode }).success,
      false
    );
  }

  assert.equal(schema.safeParse({ status: 'active', reason }).success, false);
  assert.equal(schema.safeParse({ status: 'new', reason }).success, false);

  for (const status of ['active', 'blocked']) {
    const reasonCode = status === 'active' ? 'other' : undefined;

    for (const invalidReason of ['', '  ', 'x'.repeat(501)]) {
      assert.equal(
        schema.safeParse({ status, reason: invalidReason, reasonCode }).success,
        false
      );
    }

    assert.equal(
      schema.safeParse({ status, reason, reasonCode: 'unknown' }).success,
      false
    );
  }
});

//===================================================================

test('first pharmacy activation runs owner auto-activation in the same transaction', () => {
  const adminService = read('../admin/pharmacies/admin.service.ts');
  const lifecycle = read('./pharmacy-owner-lifecycle.service.ts');

  // Initial activation is still performed by Admin's approve decision.
  assert.match(
    adminService,
    /session\.withTransaction[\s\S]*?case 'approve': \{[\s\S]*?nextStatus = PHARMACY_STATUSES\.ACTIVE/
  );

  // The shared post-review path now also handles reactivation, but it must
  // activate a new Owner only for the pharmacy's *first* Active transition.
  const activationGuard =
    'if (!pharmacy.activatedAt && nextStatus === PHARMACY_STATUSES.ACTIVE)';

  const guardIndex = adminService.indexOf(activationGuard);

  assert.ok(guardIndex > adminService.indexOf('session.withTransaction('));

  assert.ok(
    guardIndex >
      adminService.indexOf('const saved = await Pharmacy.findOneAndUpdate(')
  );

  const firstActivation = adminService.slice(guardIndex);

  assert.match(
    firstActivation,
    /await ensureDefaultPharmacyClient\([\s\S]*?session\s*\)[\s\S]*?await activateNewPharmacyOwnerForPharmacy\([\s\S]*?session\s*\)/
  );

  assert.match(
    lifecycle,
    /owner\.status !== USER_STATUSES\.NEW\) return false;[\s\S]*?owner\.status = USER_STATUSES\.ACTIVE/
  );

  assert.match(
    lifecycle,
    /PHARMACY_OWNER_AUTO_ACTIVATION_REASON[\s\S]*?appendOwnerStatusAudit/
  );
});

//===================================================================

test('blocked owner cannot have a linked pharmacy activated and orphan owner references fail closed', () => {
  const lifecycle = read('./pharmacy-owner-lifecycle.service.ts');

  assert.match(
    lifecycle,
    /PHARMACY_OWNER_LIFECYCLE_ERROR_CODES\.OWNER_REFERENCE_INVALID/
  );

  assert.match(
    lifecycle,
    /owner\.status === USER_STATUSES\.BLOCKED[\s\S]*?PHARMACY_OWNER_LIFECYCLE_ERROR_CODES\.OWNER_BLOCKED/
  );
});

//===================================================================

test('owner deactivation guards all linked pharmacies active orders and revokes sessions transactionally', () => {
  const lifecycle = read('./pharmacy-owner-lifecycle.service.ts');

  assert.match(
    lifecycle,
    /Pharmacy\.find\(\{ ownerId: owner\._id \}\)[\s\S]*?session\(session\)/
  );

  assert.match(
    lifecycle,
    /Order\.countDocuments\([\s\S]*?pharmacyId:\s*\{ \$in:[\s\S]*?status:\s*\{ \$in: PHARMACY_OWNER_ACTIVE_ORDER_STATUSES \}/
  );

  assert.match(
    lifecycle,
    /HAS_ACTIVE_ORDERS[\s\S]*?revokeAllUserSessionsService\([\s\S]*?'user_blocked',[\s\S]*?session/
  );
});

//===================================================================

test('owner block cascades to every non-blocked pharmacy while reactivation leaves pharmacy status untouched', () => {
  const lifecycle = read('./pharmacy-owner-lifecycle.service.ts');

  assert.match(
    lifecycle,
    /pharmaciesToBlock = pharmacies\.filter[\s\S]*?Pharmacy\.updateMany\([\s\S]*?PHARMACY_STATUSES\.BLOCKED/
  );

  const reactivationBranch = lifecycle.match(
    /\} else \{[\s\S]*?Reactivat[\s\S]*?owner\.status = USER_STATUSES\.ACTIVE;[\s\S]*?owner\.save\(\{ session \}\);\n\s*\}/
  )?.[0];

  assert.ok(reactivationBranch);

  assert.doesNotMatch(
    reactivationBranch,
    /Pharmacy\.(?:update|updateMany|findByIdAndUpdate)/
  );
});

//===================================================================

test('auth permits new owners but still blocks blocked accounts on login and refresh', () => {
  const login = read('../auth/auth-login.service.ts');
  const sessions = read('../auth/auth-sessions.service.ts');

  assert.match(
    login,
    /export async function loginUserService[\s\S]*?user\.status === USER_STATUSES\.BLOCKED[\s\S]*?return buildAuthSessionResult/
  );

  assert.doesNotMatch(
    login,
    /export async function loginUserService[\s\S]{0,1800}?user\.status === USER_STATUSES\.NEW[\s\S]{0,500}?throw httpError/
  );

  assert.match(
    sessions,
    /export async function refreshAuthSessionService[\s\S]*?user\.status === USER_STATUSES\.BLOCKED[\s\S]*?revokedReason: 'user_blocked'/
  );
});

//===================================================================

test('demo pharmacy seed creates real owner users and reuses their ids for pharmacy ownerId', () => {
  const seed = read('../../scripts/seeds/seed.ts');

  const migration = read(
    '../migrations/pharmacy-owner-foundation-migration.service.ts'
  );

  assert.match(seed, /seedDemoPharmacyOwners\(pharmacySeeds\)/);
  assert.match(seed, /seed\.ownerId = owner\._id/);

  assert.match(
    seed,
    /email:\s*`pharmacy\.\$\{pharmacyNumber\}@e-pharmacy\.example\.com`/
  );

  assert.match(
    migration,
    /LEGACY_DEMO_PHARMACY_EMAIL_PATTERN[\s\S]*?users\.insertMany\(candidates/
  );

  assert.doesNotMatch(
    migration,
    /pharmacies\.(?:updateOne|updateMany|findOneAndUpdate|bulkWrite)\(/
  );
});
