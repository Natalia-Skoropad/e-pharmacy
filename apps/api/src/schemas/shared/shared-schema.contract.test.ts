import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';

import {
  adminClientListQuerySchema,
  adminClientOptionsQuerySchema,
  adminClientParamsSchema,
  adminClientStatusSchema,
} from '../clients/admin-client-read.schema';

import { sharedTextEditorSchema } from './shared-validation.schema';

import {
  booleanQuerySchema,
  createPerPageSchema,
  mongoIdSchema,
  normalizePaginationQuery,
  optionalTrimmedTextSchema,
  positivePageSchema,
} from './index';

//===============================================================

test('shared ObjectId schema accepts only 24 hexadecimal characters', () => {
  assert.equal(
    mongoIdSchema.safeParse('507f1f77bcf86cd799439011').success,
    true
  );

  assert.equal(mongoIdSchema.safeParse('not-an-object-id').success, false);
});

//===============================================================

test('shared pagination schemas normalize aliases and preserve endpoint limits', () => {
  const schema = z.preprocess(
    normalizePaginationQuery,

    z.object({
      page: positivePageSchema,
      perPage: createPerPageSchema({ defaultValue: 20, max: 50 }),
    })
  );

  assert.deepEqual(schema.parse({ limit: '25', page: '2' }), {
    page: 2,
    perPage: 25,
  });

  assert.equal(schema.safeParse({ perPage: 51 }).success, false);
});

//===============================================================

test('shared boolean and optional text helpers normalize query values', () => {
  assert.equal(booleanQuerySchema.parse('true'), true);
  assert.equal(booleanQuerySchema.parse('false'), false);
  assert.equal(booleanQuerySchema.safeParse('yes').success, false);

  const optionalText = optionalTrimmedTextSchema({
    maxLength: 10,
    maxMessage: 'Too long',
  });

  assert.equal(optionalText.parse('   '), undefined);
  assert.equal(optionalText.parse('  value  '), 'value');
});

//===============================================================

test('shared pharmacy text editor schema accepts Markdown tables and escaped separators', () => {
  const description = '| Service | Hours |\n| --- | --- |\n| A \\| B | 9 AM |';

  assert.equal(sharedTextEditorSchema.parse(description), description);

  assert.equal(
    sharedTextEditorSchema.safeParse('| Service | Київ |').success,
    false
  );
});

//===============================================================

test('Admin client list accepts exact scoped filters, rejects malformed or unsupported queries', () => {
  const id = 'a'.repeat(24);

  assert.deepEqual(adminClientListQuerySchema.parse({}), {
    page: 1,
    perPage: 20,
  });

  const input = {
    ownerId: id,
    pharmacyId: 'b'.repeat(24),
    clientId: 'c'.repeat(24),
    page: '2',
    perPage: '50',
    createdFrom: '2026-02-01',
    createdTo: '2026-02-28',
    status: 'blocked',
    successfulOrders: 'other',
    search: 'hello+@',
  };

  assert.deepEqual(adminClientListQuerySchema.parse(input), {
    ...input,
    page: 2,
    perPage: 50,
  });

  for (const invalid of [
    { pharmacyId: id },
    { ownerId: 'invalid' },
    { clientId: 'invalid' },
    { status: 'new' },
    { successfulOrders: 'invalid' },
    { perPage: 30 },
    { page: 0 },
    { page: 1000001 },
    { page: ['1'] },
    { perPage: ['20'] },
    { createdFrom: '2026-02-30' },
    { createdFrom: '2026-02-02', createdTo: '2026-02-01' },
    { scope: 'owner' },
    { search: 'x'.repeat(81) },
    { firstOrderFrom: '2026-01-01' },
  ])
    assert.equal(
      adminClientListQuerySchema.safeParse(invalid).success,
      false,
      JSON.stringify(invalid)
    );

  assert.equal(
    adminClientOptionsQuerySchema.safeParse({
      ownerId: id,
      search: 'walk-in',
      perPage: '50',
    }).success,
    true
  );

  assert.equal(
    adminClientOptionsQuerySchema.safeParse({ status: 'active' }).success,
    false
  );

  assert.equal(
    adminClientParamsSchema.safeParse({ clientId: id }).success,
    true
  );

  assert.equal(
    adminClientParamsSchema.safeParse({ clientId: 'bad' }).success,
    false
  );
});

//===============================================================

// Stage 16.6: the preset never replaces the required explanation.
test('client status mutation requires matching reason, revision and trimmed explanation', () => {
  const payload = {
    status: 'blocked',
    expectedRevision: '2026-12-15T09:00:00.000Z',
    reasonCode: 'policy_violation',
    explanation: '  Account review  ',
  };

  assert.equal(
    adminClientStatusSchema.parse(payload).explanation,
    'Account review'
  );

  assert.equal(
    adminClientStatusSchema.safeParse({
      ...payload,
      status: 'active',
      reasonCode: 'issue_resolved',
    }).success,
    true
  );

  for (const invalid of [
    { ...payload, reasonCode: undefined },
    { ...payload, explanation: ' ' },
    { ...payload, explanation: 'x'.repeat(501) },
    { ...payload, status: 'active' },
    { ...payload, expectedRevision: 'invalid' },
    { ...payload, status: 'new' },
    { ...payload, userId: 'a'.repeat(24) },
  ])
    assert.equal(adminClientStatusSchema.safeParse(invalid).success, false);
});
