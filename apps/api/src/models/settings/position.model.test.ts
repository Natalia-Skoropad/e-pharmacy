import assert from 'node:assert/strict';
import test from 'node:test';
import { Types } from 'mongoose';

import { Position } from './position.model';
import { PharmacyPosition } from './pharmacy-position.model';

//===============================================================

test('Position normalizes name and case-insensitive uniqueness key', async () => {
  const actorId = new Types.ObjectId();

  const position = new Position({
    name: '  Content  manager  ',
    normalizedName: 'ignored input',
    createdBy: actorId,
    updatedBy: actorId,
  });

  await position.validate();

  assert.equal(position.name, 'Content  manager');
  assert.equal(position.normalizedName, 'content manager');
});

//===============================================================

test('Position rejects invalid names and has unique normalizedName index', async () => {
  const actorId = new Types.ObjectId();

  const invalid = new Position({
    name: 'content manager',
    createdBy: actorId,
    updatedBy: actorId,
  });

  await assert.rejects(invalid.validate(), /uppercase letter/i);

  type SchemaIndex = readonly [
    Record<string, number | string>,
    Readonly<{ unique?: boolean }>,
  ];

  const index = (Position.schema.indexes() as SchemaIndex[]).find(
    ([keys]) => keys.normalizedName === 1 && Object.keys(keys).length === 1
  );

  assert.ok(index);
  assert.equal(index[1].unique, true);
});

//===============================================================

// Stage 14.18.285: same name rules, independent owner-scoped dictionary.
test('PharmacyPosition requires an owner and has only owner-scoped uniqueness', async () => {
  const ownerUserId = new Types.ObjectId();

  const input = {
    name: '  Pharmacy  manager  ',
    createdBy: ownerUserId,
    updatedBy: ownerUserId,
  };

  const position = new PharmacyPosition({ ...input, ownerUserId });

  await position.validate();

  assert.equal(position.name, 'Pharmacy  manager');
  assert.equal(position.normalizedName, 'pharmacy manager');

  await assert.rejects(new PharmacyPosition(input).validate(), /ownerUserId/i);

  await assert.rejects(
    new PharmacyPosition({ ...input, ownerUserId, name: 'manager' }).validate(),
    /uppercase letter/i
  );

  type SchemaIndex = readonly [
    Record<string, number | string>,
    Readonly<{ unique?: boolean }>,
  ];

  const indexes = PharmacyPosition.schema.indexes() as SchemaIndex[];

  assert.equal(indexes.filter(([, options]) => options.unique).length, 1);

  assert.ok(
    indexes.some(
      ([keys, options]) =>
        keys.ownerUserId === 1 &&
        keys.normalizedName === 1 &&
        options.unique === true &&
        Object.keys(keys).length === 2
    )
  );

  assert.notEqual(PharmacyPosition.collection.name, Position.collection.name);
});
