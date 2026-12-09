import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { markdownToHtml } from '../../data-display/MarkdownContent/markdown-to-html';

import {
  readMarkdownTable,
  serializeMarkdownTable,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
} from '../../data-display/MarkdownContent/markdown-table';

//===================================================================

const editor = readFileSync(
  new URL('./MarkdownTextarea.tsx', import.meta.url),
  'utf8'
);

const converter = readFileSync(
  new URL(
    '../../data-display/MarkdownContent/markdown-to-html.ts',
    import.meta.url
  ),
  'utf8'
);

//===================================================================

test('intentional paragraph spacing survives editor serialization and rendering', () => {
  assert.ok(editor.includes("return '&nbsp;\\n\\n'"));
  assert.match(editor, /Add paragraph spacing/);
  assert.match(converter, /line\.trim\(\) === '&nbsp;'/);
  assert.match(converter, /blocks\.push\('<p><br><\/p>'\)/);
});

//===================================================================

test('pipe tables round-trip escaped separators, empty cells and inline formatting', () => {
  const rows = [
    ['Active ingredient', 'Amount per capsule'],
    ['**Vitamin C**', '80 mg'],
    ['*Vitamin D3*', ''],
    ['A | B', 'Path \\ Guide'],
    ['[Guide](https://example.com?a=1|2&b=3)', '***Note***'],
  ];

  const markdown = serializeMarkdownTable(rows);

  assert.deepEqual(readMarkdownTable(markdown.split('\n'), 0)?.rows, rows);

  const html = markdownToHtml(`## Composition\n\n${markdown}\n\nMore details`);

  assert.match(html, /<h2>Composition<\/h2>/);
  assert.match(html, /<thead><tr><th scope="col">Active ingredient<\/th>/);
  assert.match(html, /<td><strong>Vitamin C<\/strong><\/td>/);
  assert.match(html, /<td><em>Vitamin D3<\/em><\/td><td><br><\/td>/);
  assert.match(html, /A \| B/);
  assert.match(html, /href="https:\/\/example.com\?a=1\|2&amp;b=3"/);
  assert.match(html, /<strong><em>Note<\/em><\/strong>/);
  assert.match(html, /<\/table><\/div><p>More details<\/p>/);
});

//===================================================================

test('tables do not consume paragraphs or malformed rows and keep HTML escaped', () => {
  const markdown =
    '| H | Value |\n| --- | --- |\n| <img src=x onerror=alert(1)> | [bad](javascript:alert(1)) |\n| incomplete |\nPlain text';

  const html = markdownToHtml(markdown);

  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img|href="javascript:/);
  assert.match(html, /<\/table><\/div><p>\| incomplete \|<br>Plain text<\/p>/);
  assert.doesNotMatch(markdownToHtml('| H | Value |\n| -- | --- |'), /<table>/);
  assert.doesNotMatch(markdownToHtml('| H | Value |\n| --- |'), /<table>/);

  assert.match(
    markdownToHtml('Text\n| H |\n| --- |\n| Cell |'),
    /<p>Text<\/p><div/
  );

  assert.match(
    markdownToHtml('**[Guide](https://example.com/a**b**)**'),
    /<strong><a href="https:\/\/example.com\/a\*\*b\*\*">Guide<\/a><\/strong>/
  );
});

//===================================================================

test('table tools reuse the saved Markdown contract and respect disabled/length guards', () => {
  assert.match(editor, /aria-label="Table tools"/);
  assert.match(editor, /serializeEditorTable\(table, serializeInlineNode\)/);
  assert.match(editor, /insertEditorTable\(/);
  assert.match(editor, /editEditorTable\(/);
  assert.match(editor, /moveEditorTableFocus\(/);
  assert.match(editor, /nextValue.length > maxLength/);
  assert.match(editor, /!disabled && tablePanel/);
  assert.match(editor, /labelledBy=\{`\$\{id\}-table-title`\}/);
  assert.match(editor, /onClick=\{openTableModal\}/);
  assert.match(editor, /onClose=\{closeTableModal\}/);
  assert.match(editor, /window.requestAnimationFrame\(restoreSelection\)/);

  assert.match(
    editor,
    /Math\.min\(\s*TABLE_INSERT_MAX,\s*TABLE_MAX_COLUMNS\s*,?\s*\)/
  );

  assert.match(editor, /candidate.rows\[0\].length > TABLE_MAX_COLUMNS/);
  assert.match(editor, /tableSize.columns >= TABLE_MAX_COLUMNS/);
  assert.equal(TABLE_MAX_COLUMNS, 5);
  assert.equal(TABLE_MAX_ROWS, 20);

  const tableEditor = readFileSync(
    new URL('./editor-table.ts', import.meta.url),
    'utf8'
  );

  assert.match(tableEditor, /rows\[0\].length > TABLE_MAX_COLUMNS/);
  assert.match(tableEditor, /columns >= TABLE_MAX_COLUMNS/);
  assert.match(editor, /readMarkdownTable\(lines, 0\)/);

  const sharedCss = readFileSync(
    new URL(
      '../../data-display/MarkdownContent/MarkdownTable.module.css',
      import.meta.url
    ),
    'utf8'
  );

  const editorCss = readFileSync(
    new URL('./MarkdownTextarea.module.css', import.meta.url),
    'utf8'
  );

  assert.match(editor, /tablePanel === 'insert' && css.tableInsertModal/);
  assert.match(editor, /iconLeft=\{<Icon size=\{17\}/);

  assert.match(
    editorCss,
    /\.tableActionGroup \+ \.tableActionGroup\s*\{[^}]*border-top:/
  );

  assert.match(editorCss, /\.tableInsertModal\s*\{[^}]*width: min\(300px/);
  assert.match(sharedCss, /overflow-x: auto/);
  assert.match(converter, /scope="col"/);
});

//===================================================================

test('multiple tables remain independent and legacy wider tables retain their content', () => {
  const first = [
    ['First', 'Value'],
    ['Item', '1'],
  ];

  const wide = [Array.from({ length: 6 }, (_, index) => `Column ${index + 1}`)];
  const markdown = `${serializeMarkdownTable(first)}\n\nText between tables\n\n${serializeMarkdownTable(wide)}`;
  const html = markdownToHtml(markdown);

  assert.equal((html.match(/<table>/g) ?? []).length, 2);
  assert.match(html, /<p>Text between tables<\/p>/);
  assert.match(html, /<th scope="col">Column 6<\/th>/);

  assert.deepEqual(
    readMarkdownTable(serializeMarkdownTable(wide).split('\n'), 0)?.rows,
    wide
  );
});
