import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  buildSettingsDictionaryUrl,
  parseSettingsDictionarySegments,
  slugForDictionaryItem,
} from '../SettingsDictionary/settings-dictionary-url';

//===================================================================

test('cabinet sidebar supports accessible nested groups in expanded and collapsed modes', async () => {
  const source = await readFile(
    new URL('./CabinetSidebar.tsx', import.meta.url),
    'utf8'
  );

  assert.match(source, /isNavigationGroup\(item\)/);
  assert.match(source, /isNavigationItemActive\(item, activePath\)/);

  assert.match(
    source,
    /aria-expanded=\{isCollapsed \? collapsedOpen : expanded\}/
  );

  assert.match(source, /aria-controls=/);
  assert.match(source, /collapsedSubmenu/);
  assert.match(source, /useOutsidePointerDown/);
  assert.match(source, /event\.key !== 'Escape'/);
  assert.match(source, /groupButtonRefs\.current\.get\(index\)\?\.focus\(\)/);

  const mobileSource = await readFile(
    new URL('../SideMenu/SideMenu.tsx', import.meta.url),
    'utf8'
  );

  const mobileStyles = await readFile(
    new URL('../SideMenu/SideMenu.module.css', import.meta.url),
    'utf8'
  );

  assert.match(mobileSource, /variant === 'inverse' && css\.inverse/);
  assert.match(mobileSource, /aria-expanded=\{expanded\}/);
  assert.match(mobileSource, /aria-disabled="true"/);
  assert.match(mobileSource, /hidden=\{!expanded\}/);

  assert.match(
    mobileStyles,
    /\.inverse :is\(a, button, span\[aria-disabled='true'\]\)/
  );

  assert.match(mobileStyles, /\.inverse :is\(a, button\):focus-visible/);
});

//===================================================================

test('shared dictionary URL preserves selection, date filters and pagination in both cabinets', () => {
  const segments = [
    'position-senior-pharmacist',
    'created-from-2026-11-01',
    'created-to-2026-11-28',
    'page-2',
    'per-page-50',
  ];

  const state = parseSettingsDictionarySegments(segments, 'position');

  assert.equal(state.selectedSlug, 'senior-pharmacist');

  assert.deepEqual(state.filters, {
    createdFrom: '2026-11-01',
    createdTo: '2026-11-28',
  });

  assert.equal(state.page, 2);
  assert.equal(state.perPage, 50);
  for (const base of [
    '/admin/settings/positions',
    '/pharmacy/settings/positions',
  ]) {
    assert.equal(
      buildSettingsDictionaryUrl(base, state),
      `${base}/${segments.join('/')}`
    );

    assert.equal(
      buildSettingsDictionaryUrl(
        base,
        parseSettingsDictionarySegments([], 'position')
      ),
      base
    );
  }

  assert.equal(
    slugForDictionaryItem({ name: 'Senior Pharmacist' }, false),
    'senior-pharmacist'
  );

  const category = parseSettingsDictionarySegments(
    ['category-medical-devices'],
    'category'
  );

  assert.equal(
    buildSettingsDictionaryUrl('/admin/settings/categories', category),
    '/admin/settings/categories/category-medical-devices'
  );
});

//===================================================================

test('shared dictionary URL rejects malformed selection and reversed date ranges', () => {
  const state = parseSettingsDictionarySegments(
    [
      'position-invalid!',
      'created-from-2026-11-28',
      'created-to-2026-11-01',
      'page-0',
      'per-page-999',
    ],
    'position'
  );

  assert.deepEqual(state, {
    selectedSlug: '',
    page: 1,
    perPage: 20,
    filters: { createdFrom: '', createdTo: '' },
  });
});
