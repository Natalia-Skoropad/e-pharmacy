/** Restricted Markdown pipe tables. The first row is always a header. */
export type MarkdownTable = Readonly<{
  rows: string[][];
  nextIndex: number;
}>;

//===================================================================

export const TABLE_INSERT_MAX = 6;
export const TABLE_MAX_ROWS = 20;
export const TABLE_MAX_COLUMNS = 10;

//===================================================================

/** Backslashes and literal pipes must survive a save/reload round trip. */
function splitRow(line: string): string[] | null {
  const text = line.trim();

  if (!text.startsWith('|') || !text.endsWith('|')) return null;

  const cells: string[] = [];

  let cell = '';

  for (let i = 1; i < text.length; i += 1) {
    const character = text[i];
    const next = text[i + 1];

    if (character === '\\' && (next === '\\' || next === '|')) {
      cell += next;
      i += 1;
    } else if (character === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += character;
    }
  }

  return cell || !cells.length ? null : cells;
}

//===================================================================

export function readMarkdownTable(
  lines: readonly string[],
  start: number
): MarkdownTable | null {
  const header = splitRow(lines[start] ?? '');
  const separator = splitRow(lines[start + 1] ?? '');

  if (
    !header ||
    !separator ||
    header.length !== separator.length ||
    !separator.every((cell) => /^:?-{3,}:?$/.test(cell))
  ) {
    return null;
  }

  const rows = [header];

  let nextIndex = start + 2;

  while (nextIndex < lines.length) {
    const row = splitRow(lines[nextIndex] ?? '');

    if (!row || row.length !== header.length) break;

    rows.push(row);
    nextIndex += 1;
  }

  return { rows, nextIndex };
}

//===================================================================

export function serializeMarkdownTable(
  rows: readonly (readonly string[])[]
): string {
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);

  if (!columns) return '';

  const serializeRow = (row: readonly string[]) =>
    `| ${Array.from({ length: columns }, (_, index) =>
      (row[index] ?? '')
        .replace(/\s*[\r\n]+\s*/g, ' ')
        .trim()
        .replaceAll('\\', '\\\\')
        .replaceAll('|', '\\|')
    ).join(' | ')} |`;

  return [
    serializeRow(rows[0]),
    serializeRow(Array.from({ length: columns }, () => '---')),
    ...rows.slice(1).map(serializeRow),
  ].join('\n');
}
