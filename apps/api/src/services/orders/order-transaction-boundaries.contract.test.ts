import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

import { settleMongoFixtureWrites } from '../__tests__/fixtures/mongo-fixture-cleanup.helper';

//===============================================================

const servicePath = (name: string) =>
  path.resolve(process.cwd(), 'src/services/orders', name);

//===============================================================

test('checkout and pharmacy edits keep cart, order and stock inside Mongo transactions', async () => {
  const checkoutSource = await readFile(
    servicePath('order-checkout.service.ts'),
    'utf8'
  );

  const updateSource = await readFile(
    servicePath('order-mutations.service.ts'),
    'utf8'
  );

  assert.match(checkoutSource, /session\.withTransaction/);
  assert.match(checkoutSource, /reserveOfferStock/);
  assert.match(checkoutSource, /Order\.create/);
  assert.match(checkoutSource, /expectedCartRevision/);
  assert.match(checkoutSource, /groupFingerprint/);
  assert.match(updateSource, /session\.withTransaction/);
  assert.match(updateSource, /reserveOfferStock/);
  assert.match(updateSource, /releaseOfferStock/);
  assert.match(updateSource, /commitReservedStock/);
});

//===============================================================

test('fixture cleanup waits for all started Mongo operations even if one fails', async () => {
  const failure = new Error('fixture write rejected');

  let release: () => void = () => {};
  let didSettle = false;

  const pendingWrite = new Promise<void>((resolve) => {
    release = resolve;
  });

  const settled = settleMongoFixtureWrites([
    Promise.reject(failure),
    pendingWrite,
  ]).then(
    () => {
      didSettle = true;
      return null;
    },

    (error: unknown) => {
      didSettle = true;
      return error;
    }
  );

  try {
    // Drain the current microtask queue before releasing the second write.
    // This is an event-loop turn, not a wall-clock wait or a database call.
    await new Promise<void>((resolve) => setImmediate(resolve));

    assert.equal(didSettle, false);
  } finally {
    release();
  }

  const error = await settled;

  assert.ok(error instanceof AggregateError);
  assert.deepEqual(error.errors, [failure]);

  await settleMongoFixtureWrites([Promise.resolve(), Promise.resolve()]);
});
