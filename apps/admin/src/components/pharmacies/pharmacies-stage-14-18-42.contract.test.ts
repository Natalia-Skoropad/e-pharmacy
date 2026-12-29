import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

const read = (name: string) => readFile(new URL(name, import.meta.url), 'utf8');

//===================================================================

// Status names are UI copy, not new MongoDB/domain enum values.
test('pharmacy blocked state has one canonical visible label and unchanged domain key', async () => {
  const presentation = await read(
    '../../../../../packages/config/src/presentation/pharmacies.ts'
  );

  assert.match(
    presentation,
    /blocked:\s*\{ label: 'Blocked', tone: 'danger' \}/
  );

  assert.doesNotMatch(presentation, /label: 'Inactive'/);
});

//===================================================================

test('registry cards and help text use Blocked in both pharmacy cabinets', async () => {
  const admin = await read('./PharmaciesPageContent/PharmaciesPageContent.tsx');
  const cards = await read('./PharmacyStatusCards/PharmacyStatusCards.tsx');

  assert.match(admin, /<PharmacyStatusCards/);
  assert.match(admin, /title: 'Blocked'/);
  assert.match(cards, /key: 'blocked'/);
  assert.match(cards, /PHARMACY_STATUS_PRESENTATION\[card\.key\]\.label/);
  assert.doesNotMatch(admin + cards, /title: 'Inactive'|An inactive pharmacy/);

  const pharmacy = await read(
    '../../../../../apps/pharmacy/src/components/pharmacies/OwnedPharmaciesPageContent/OwnedPharmaciesPageContent.tsx'
  );

  assert.match(pharmacy, /key: 'blocked'/);
  assert.match(pharmacy, /title: 'Blocked'/);
  assert.doesNotMatch(pharmacy, /title: 'Inactive'|An inactive pharmacy/);
});

//===================================================================

test('reactivation cancellation names the canonical Blocked state', async () => {
  const actions = await read(
    '../../../../../apps/pharmacy/src/components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyActions.tsx'
  );

  assert.match(actions, /pharmacy will return to Blocked/);
});

//===================================================================

test('non-operating Owner count is not mislabeled as Blocked alone', async () => {
  const owners = await read(
    '../pharmacy-owners/PharmacyOwnersTable/PharmacyOwnersTable.tsx'
  );

  assert.match(owners, /parts=\{\['Not operating', 'pharms'\]\}/);

  assert.match(
    owners,
    /New, On verification, Reactivation requested, or Blocked status/
  );

  assert.doesNotMatch(owners, /parts=\{\['Inactive', 'pharms'\]\}/);
});
