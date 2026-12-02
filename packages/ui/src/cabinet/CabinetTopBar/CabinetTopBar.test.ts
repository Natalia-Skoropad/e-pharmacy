import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

test('tablet and desktop top bar keep the current breadcrumb rendered', async () => {
  const css = await readFile(
    new URL('./CabinetTopBar.module.css', import.meta.url),
    'utf8'
  );

  const breadcrumbTrail = await readFile(
    new URL('../../navigation/internal/BreadcrumbTrail.tsx', import.meta.url),
    'utf8'
  );

  // Long names are constrained on tablet/desktop, not hidden. The former
  // blanket selector ban mistook max-width for a visibility regression.
  const tablet = css.slice(
    css.indexOf('@media only screen and (min-width: 768px)')
  );

  assert.match(tablet, /\.pathItem:not\(:first-child\)\s*\{[^}]*max-width:/);

  assert.match(
    tablet,
    /\.compactOnMobile \.pathItem:not\(:first-child\)\s*\{[^}]*display:\s*inline-flex/
  );

  assert.doesNotMatch(
    tablet,
    /\.pathItem:not\(:first-child\)\s*\{[^}]*(?:display:\s*none|visibility:\s*hidden|opacity:\s*0(?:;|\s))/
  );

  assert.match(css, /\.pathItem:last-child\s*\{\s*flex:\s*0\s+1\s+auto/);
  assert.match(css, /text-overflow:\s*ellipsis/);
  assert.match(breadcrumbTrail, /aria-current="page"/);
});

//===================================================================

test('compact mobile breadcrumbs keep only the first section and preserve desktop layout', async () => {
  const source = await readFile(
    new URL('./CabinetTopBar.tsx', import.meta.url),
    'utf8'
  );

  const styles = await readFile(
    new URL('./CabinetTopBar.module.css', import.meta.url),
    'utf8'
  );

  assert.match(source, /compactOnMobile = false/);

  const mobile = styles.split('@media only screen and (min-width: 768px)')[0];

  assert.match(
    mobile,
    /\.compactOnMobile \.pathItem:not\(:first-child\)[^{]*\{[^}]*display:\s*none/
  );

  assert.doesNotMatch(styles, /@media[^{}]*max-width/);

  assert.match(
    styles,
    /\.compactOnMobile \.leadingIcon\s*\{\s*flex-shrink:\s*0;\s*\}/
  );
});
