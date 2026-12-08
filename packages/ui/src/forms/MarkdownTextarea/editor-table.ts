import { renderMarkdownTable } from '../../data-display/MarkdownContent/markdown-to-html';

import {
  serializeMarkdownTable,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
} from '../../data-display/MarkdownContent/markdown-table';

//===================================================================

export type TableAction =
  | 'row-above'
  | 'row-below'
  | 'column-left'
  | 'column-right'
  | 'delete-row'
  | 'delete-column'
  | 'delete-table';

//===================================================================

export function serializeEditorTable(
  table: HTMLTableElement,
  serializeInline: (node: Node) => string
): string {
  return serializeMarkdownTable(
    Array.from(table.rows, (row) =>
      Array.from(row.cells, (cell) =>
        Array.from(cell.childNodes, serializeInline).join('')
      )
    )
  );
}

//===================================================================

function closestCell(node: Node | null): HTMLTableCellElement | null {
  const element =
    node?.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node?.parentElement;

  return element?.closest<HTMLTableCellElement>('th, td') ?? null;
}

//===================================================================

export function getEditorTableCell(
  editor: HTMLElement,
  range: Range | null
): HTMLTableCellElement | null {
  if (!range || !editor.contains(range.commonAncestorContainer)) return null;

  const start = closestCell(range.startContainer);

  return start && start === closestCell(range.endContainer) ? start : null;
}

//===================================================================

export function rangeTouchesTable(
  editor: HTMLElement,
  range: Range | null
): boolean {
  return Boolean(
    range &&
    editor.contains(range.commonAncestorContainer) &&
    Array.from(editor.querySelectorAll('table')).some((table) =>
      range.intersectsNode(table)
    )
  );
}

//===================================================================

export function focusTablePosition(
  editor: HTMLElement,
  element: HTMLElement
): void {
  editor.focus();

  const range = document.createRange();

  range.selectNodeContents(element);
  range.collapse(true);

  const selection = window.getSelection();

  selection?.removeAllRanges();
  selection?.addRange(range);
}

//===================================================================

function emptyParagraph(): HTMLParagraphElement {
  const paragraph = document.createElement('p');

  paragraph.append(document.createElement('br'));

  return paragraph;
}

//===================================================================

function topLevelBlock(editor: HTMLElement, node: Node): Node | null {
  if (!editor.contains(node) || node === editor) return null;

  let block = node;

  while (block.parentNode && block.parentNode !== editor)
    block = block.parentNode;

  return block;
}

//===================================================================

/** Insert after the selected block without discarding its text or nesting tables. */
export function insertEditorTable(
  editor: HTMLElement,
  range: Range | null,
  rows: readonly (readonly string[])[]
): HTMLTableCellElement | null {
  if (
    !rows.length ||
    rows.length > TABLE_MAX_ROWS ||
    !rows[0]?.length ||
    rows[0].length > TABLE_MAX_COLUMNS ||
    rows.some((row) => row.length !== rows[0].length) ||
    rangeTouchesTable(editor, range)
  )
    return null;

  const template = document.createElement('template');

  template.innerHTML = renderMarkdownTable(rows);

  const wrapper = template.content.firstElementChild as HTMLElement | null;

  if (!wrapper) return null;

  // The scroll region is keyboard-focusable in read-only content, not inside the editor.
  wrapper.removeAttribute('tabindex');

  const block = range ? topLevelBlock(editor, range.endContainer) : null;

  const after =
    block?.nextSibling ??
    (range?.endContainer === editor
      ? (editor.childNodes[range.endOffset] ?? null)
      : null);

  editor.insertBefore(wrapper, after);

  if (!wrapper.previousSibling) editor.insertBefore(emptyParagraph(), wrapper);
  if (!wrapper.nextSibling) editor.append(emptyParagraph());

  return wrapper.querySelector('th');
}

//===================================================================

function tableWrapper(table: HTMLTableElement): HTMLElement {
  return table.parentElement?.hasAttribute('data-markdown-table')
    ? table.parentElement
    : table;
}

//===================================================================

function makeCell(
  row: HTMLTableRowElement,
  index: number
): HTMLTableCellElement {
  const cell = document.createElement(
    row.parentElement?.tagName === 'THEAD' ? 'th' : 'td'
  );

  if (cell.tagName === 'TH') cell.setAttribute('scope', 'col');

  cell.append(document.createElement('br'));
  row.insertBefore(cell, row.cells[index] ?? null);

  return cell;
}

//===================================================================

function promoteHeader(table: HTMLTableElement): void {
  if (table.tHead?.rows.length || !table.rows.length) return;

  const row = table.rows[0];

  (table.tHead ?? table.createTHead()).append(row);

  for (const cell of Array.from(row.cells)) {
    const header = document.createElement('th');

    header.setAttribute('scope', 'col');
    header.append(...Array.from(cell.childNodes));
    cell.replaceWith(header);
  }
}

//===================================================================

export function editEditorTable(
  editor: HTMLElement,
  cell: HTMLTableCellElement,
  action: TableAction
): HTMLElement | null {
  if (!editor.contains(cell)) return null;

  const table = cell.closest('table');
  const row = cell.parentElement as HTMLTableRowElement;

  if (!table) return null;

  const rowIndex = row.rowIndex;
  const columnIndex = cell.cellIndex;
  const columns = table.rows[0].cells.length;
  const rows = table.rows.length;

  if (action === 'delete-table') {
    const paragraph = emptyParagraph();

    tableWrapper(table).replaceWith(paragraph);

    return paragraph;
  }

  if (action === 'row-above' || action === 'row-below') {
    if (rows >= TABLE_MAX_ROWS) return null;

    // Markdown requires a header. Insert above the header by promoting the new row.
    if (rowIndex === 0 && action === 'row-above') {
      const headerRow = table.tHead?.insertRow(0);

      if (!headerRow) return null;

      for (let i = 0; i < columns; i += 1) makeCell(headerRow, i);

      const body = table.tBodies[0] ?? table.createTBody();

      body.insertBefore(row, body.firstChild);

      for (const old of Array.from(row.cells)) {
        const td = document.createElement('td');

        td.append(...Array.from(old.childNodes));
        old.replaceWith(td);
      }

      return headerRow.cells[columnIndex];
    }

    const body = table.tBodies[0] ?? table.createTBody();

    const index =
      rowIndex === 0
        ? 0
        : row.sectionRowIndex + (action === 'row-below' ? 1 : 0);

    const next = body.insertRow(index);

    for (let i = 0; i < columns; i += 1) makeCell(next, i);

    return next.cells[columnIndex];
  }

  if (action === 'column-left' || action === 'column-right') {
    if (columns >= TABLE_MAX_COLUMNS) return null;

    const index = columnIndex + (action === 'column-right' ? 1 : 0);

    for (const current of Array.from(table.rows)) makeCell(current, index);

    return row.cells[index];
  }

  if (action === 'delete-row') {
    if (rows <= 1) return null;

    row.remove();
    promoteHeader(table);

    return table.rows[Math.min(rowIndex, rows - 2)].cells[columnIndex];
  }

  if (action === 'delete-column') {
    if (columns <= 1) return null;

    for (const current of Array.from(table.rows))
      current.deleteCell(columnIndex);

    return row.cells[Math.min(columnIndex, columns - 2)];
  }

  return null;
}

//===================================================================

/** Tab navigates cells; at either edge leave the table, never trap focus. */
export function moveEditorTableFocus(
  editor: HTMLElement,
  cell: HTMLTableCellElement,
  backwards: boolean
): boolean {
  const table = cell.closest('table');

  if (!table) return false;

  const cells = Array.from(table.rows).flatMap((row) => Array.from(row.cells));
  const next = cells[cells.indexOf(cell) + (backwards ? -1 : 1)];

  if (next) {
    focusTablePosition(editor, next);
    return true;
  }

  const wrapper = tableWrapper(table);

  const sibling = backwards
    ? wrapper.previousElementSibling
    : wrapper.nextElementSibling;

  if (
    sibling instanceof HTMLElement &&
    !sibling.hasAttribute('data-markdown-table')
  ) {
    focusTablePosition(editor, sibling);
    return true;
  }

  const paragraph = emptyParagraph();

  if (backwards) wrapper.before(paragraph);
  else wrapper.after(paragraph);

  focusTablePosition(editor, paragraph);

  return true;
}
