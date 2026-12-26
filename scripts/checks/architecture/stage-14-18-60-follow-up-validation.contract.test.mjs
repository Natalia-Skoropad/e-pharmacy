import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

//===================================================================

const read = (path) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

//===================================================================

const selectors = [
  'apps/admin/src/components/pharmacies/PharmacySearch/PharmacySearch.tsx',
  'apps/admin/src/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch.tsx',
];

//===================================================================

for (const path of selectors) {
  test(`${path}: pagination state changes belong to user callbacks, not effect setup`, () => {
    const source = read(path);
    const hook = read('apps/admin/src/lib/search/use-admin-entity-search.ts');

    const effect = hook.slice(
      hook.indexOf('  useEffect(() => {'),
      hook.indexOf('  const items = disabled')
    );

    assert.doesNotMatch(effect, /\bsetRequested\(/);
    assert.match(source, /onLoadMore=\{search.loadMore\}/);
    assert.match(source, /onQueryChange=\{search.updateQuery\}/);

    assert.match(
      hook,
      /if \(disabled \|\| pending \|\| suggestionsFailed \|\| !current\?\.hasMore\) return/
    );

    assert.match(
      hook,
      /setRequested\(\{ key, page: page \+ 1, attempt: 0 \}\)/
    );

    assert.match(
      hook,
      /setRequested\(\{ key, page, attempt: attempt \+ 1 \}\)/
    );

    assert.match(
      hook,
      /if \(next.trim\(\) !== query.trim\(\)\) setRequested\(null\)/
    );

    assert.match(hook, /previous\?\.key === key/);

    assert.match(
      hook,
      /selection\?\.source === source && selection.value === value/
    );

    assert.match(hook, /if \(disabled \|\| !queryReady\) return/);
    assert.match(hook, /if \(disabled \|\| !value \|\| selected\) return/);
  });
}

//===================================================================

test('shared identifier helper supports old three-argument callers and four-argument tab filters', () => {
  const source = read(
    'apps/pharmacy/src/components/pharmacies/OwnedPharmacyEditor/DuplicateIdentifierSaveModal.tsx'
  );

  assert.match(
    source,
    /fields: readonly ReusedField\[\] = DEFAULT_REUSED_FIELDS/
  );

  assert.match(
    source,
    /value !== savedValue && normalizeMatches\(matches, field\)\.length > 0/
  );

  assert.match(
    source,
    /'phone',[\s\S]*?'email',[\s\S]*?'taxId',[\s\S]*?'iban',[\s\S]*?'receiptEmail'/
  );
});
