import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';

import {
  adminClientListQuerySchema,
  adminProductClientsQuerySchema,
  adminClientOptionsQuerySchema,
  adminClientParamsSchema,
  adminClientStatusSchema,
  adminClientSalesQuerySchema,
  adminClientPharmaciesQuerySchema,
  adminClientProductsQuerySchema,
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

  assert.deepEqual(
    adminClientListQuerySchema.parse({ page: '1', perPage: '20' }),
    {
      page: 1,
      perPage: 20,
    }
  );

  assert.deepEqual(
    adminClientOptionsQuerySchema.parse({ page: '1', perPage: '20' }),
    {
      page: 1,
      perPage: 20,
    }
  );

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

// Stage 16.6 correction: only Other requires free text.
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

  for (const status of ['active', 'blocked'] as const) {
    const reasonCode =
      status === 'active' ? 'security_restored' : 'verification_required';

    assert.equal(
      adminClientStatusSchema.safeParse({
        ...payload,
        status,
        reasonCode,
        explanation: '',
      }).success,
      true
    );

    assert.equal(
      adminClientStatusSchema.safeParse({
        ...payload,
        status,
        reasonCode,
        explanation: undefined,
      }).success,
      true
    );

    assert.equal(
      adminClientStatusSchema.safeParse({
        ...payload,
        status,
        reasonCode: 'other',
        explanation: 'Custom reason',
      }).success,
      true
    );
  }

  for (const invalid of [
    { ...payload, reasonCode: undefined },
    { ...payload, reasonCode: 'other', explanation: ' ' },
    { ...payload, reasonCode: 'other', explanation: undefined },
    { ...payload, explanation: 'x'.repeat(501) },
    { ...payload, status: 'active' },
    { ...payload, expectedRevision: 'invalid' },
    { ...payload, status: 'new' },
    { ...payload, userId: 'a'.repeat(24) },
  ])
    assert.equal(adminClientStatusSchema.safeParse(invalid).success, false);
});

//===================================================================

test('Admin client sales require valid owner-first scope and ordered calendar dates', () => {
  const ownerId = 'a'.repeat(24);
  const pharmacyId = 'b'.repeat(24);

  const valid = {
    ownerId,
    pharmacyId,
    dateFrom: '2026-02-01',
    dateTo: '2026-02-28',
    groupBy: 'day',
  };

  assert.deepEqual(adminClientSalesQuerySchema.parse(valid), valid);
  assert.deepEqual(adminClientSalesQuerySchema.parse({}), { groupBy: 'month' });

  for (const invalid of [
    { pharmacyId },
    { ownerId: 'invalid' },
    { ...valid, dateTo: '2026-01-01' },
    { ...valid, dateTo: '2026-02-30' },
    { ...valid, groupBy: 'year' },
    { ...valid, productId: ownerId },
    { ...valid, scope: 'owner' },
  ])
    assert.equal(adminClientSalesQuerySchema.safeParse(invalid).success, false);
});

//===================================================================

test('Admin client pharmacies accept strict related-pharmacy filters and pagination', () => {
  const ownerId = 'a'.repeat(24);
  const pharmacyId = 'b'.repeat(24);

  const query = adminClientPharmaciesQuerySchema.parse({
    ownerId,
    pharmacyId,
    ownerSearch: 'Owner',
    pharmacySearch: 'Pharmacy',
    region: 'Odesa',
    settlement: 'Odesa',
    status: 'active',
    createdFrom: '2026-01-01',
    createdTo: '2026-12-31',
    page: '2',
    perPage: '50',
  });

  assert.equal(query.ownerId, ownerId);
  assert.equal(query.pharmacyId, pharmacyId);
  assert.equal(query.page, 2);
  assert.equal(query.perPage, 50);
  assert.equal(query.sort, 'created_desc');
  assert.equal(adminClientPharmaciesQuerySchema.parse({}).perPage, 20);

  for (const invalid of [
    { ownerId: 'bad' },
    { pharmacyId: 'bad' },
    { pharmacyId },
    { status: 'invalid' },
    { rating: '4-5' },
    { scope: 'owner' },
    { perPage: '25' },
    { page: '0' },
    { createdFrom: '2026-02-02', createdTo: '2026-02-01' },
    { createdTo: '2026-02-30' },
  ])
    assert.equal(
      adminClientPharmaciesQuerySchema.safeParse(invalid).success,
      false
    );
});

//===================================================================

test('Admin client products accept strict owner and grouped purchase filters', () => {
  const ownerId = 'a'.repeat(24);
  const productId = 'b'.repeat(24);

  const parsed = adminClientProductsQuerySchema.parse({
    ownerId,
    productId,
    keyword: 'Aspirin',
    category: 'medicine',
    status: 'blocked',
    dateFrom: '2026-01-01',
    dateTo: '2026-12-31',
    page: '2',
    perPage: '50',
  });

  assert.equal(parsed.ownerId, ownerId);
  assert.equal(parsed.productId, productId);
  assert.equal(parsed.page, 2);
  assert.equal(parsed.perPage, 50);
  assert.equal(adminClientProductsQuerySchema.parse({}).perPage, 20);

  for (const invalid of [
    { ownerId: 'invalid' },
    { productId: 'invalid' },
    { pharmacyId: productId },
    { scope: 'owner' },
    { status: 'new' },
    { perPage: '25' },
    { page: '0' },
    { dateFrom: '2026-02-02', dateTo: '2026-02-01' },
  ])
    assert.equal(
      adminClientProductsQuerySchema.safeParse(invalid).success,
      false
    );
});

//===============================================================

test('Admin Product Clients accepts first purchase dates but not registry or product identity overrides', () => {
  const ownerId = 'a'.repeat(24);
  const pharmacyId = 'b'.repeat(24);

  assert.deepEqual(
    adminProductClientsQuerySchema.parse({
      ownerId,
      pharmacyId,
      firstOrderFrom: '2026-01-01',
      perPage: '50',
    }),

    { ownerId, pharmacyId, firstOrderFrom: '2026-01-01', page: 1, perPage: 50 }
  );

  for (const query of [
    { pharmacyId },
    { productId: ownerId },
    { createdFrom: '2026-01-01' },
    { firstOrderFrom: '2026-02-30' },
    { firstOrderFrom: '2026-02-02', firstOrderTo: '2026-02-01' },
    { status: 'new' },
    { perPage: 30 },
    { page: 0 },
    { successfulOrders: 'other' },
  ])
    assert.equal(
      adminProductClientsQuerySchema.safeParse(query).success,
      false
    );

  assert.equal(
    adminClientOptionsQuerySchema.safeParse({ productId: ownerId }).success,
    false
  );
});
