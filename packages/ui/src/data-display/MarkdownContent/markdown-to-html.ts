import { readMarkdownTable } from './markdown-table';

//===================================================================

/** Same escaped, restricted Markdown subset as the pharmacy profile editor. */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

//===================================================================

function renderEmphasis(escaped: string): string {
  return escaped
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
}

//===================================================================

function renderInlineMarkdown(value: string): string {
  // Keep link attributes out of the emphasis parser, including when a link
  // itself is bold or italic. Raw ampersands are escaped before adding tokens.
  const links = /\[([^\]]+)]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/gi;
  const anchors: string[] = [];

  let escaped = '';
  let offset = 0;

  for (const match of value.matchAll(links)) {
    escaped += escapeHtml(value.slice(offset, match.index));

    const anchor = `<a href="${escapeHtml(match[2])}">${renderEmphasis(escapeHtml(match[1]))}</a>`;

    escaped += `&#0;${anchors.length}&#0;`;
    anchors.push(anchor);
    offset = match.index + match[0].length;
  }

  return renderEmphasis(escaped + escapeHtml(value.slice(offset))).replace(
    /&#0;(\d+)&#0;/g,
    (_, index: string) => anchors[Number(index)] ?? ''
  );
}

//===================================================================

export function renderMarkdownTable(
  rows: readonly (readonly string[])[]
): string {
  if (!rows.length || !rows[0].length) return '';

  const cell = (value: string) => renderInlineMarkdown(value) || '<br>';

  const header = rows[0]
    .map((value) => `<th scope="col">${cell(value)}</th>`)
    .join('');

  const body = rows
    .slice(1)
    .map(
      (row) =>
        `<tr>${row.map((value) => `<td>${cell(value)}</td>`).join('')}</tr>`
    )
    .join('');

  return `<div data-markdown-table="true" role="region" aria-label="Table" tabindex="0"><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>`;
}

//===================================================================

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replaceAll('\r\n', '\n').split('\n');
  const blocks: string[] = [];

  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';

    if (line.trim() === '&nbsp;') {
      blocks.push('<p><br></p>');
      index += 1;
      continue;
    }

    if (!line.trim()) {
      index += 1;
      continue;
    }

    const table = readMarkdownTable(lines, index);

    if (table) {
      blocks.push(renderMarkdownTable(table.rows));
      index = table.nextIndex;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);

    if (heading) {
      const level = heading[1]?.length ?? 1;

      blocks.push(
        `<h${level}>${renderInlineMarkdown(heading[2] ?? '')}</h${level}>`
      );

      index += 1;

      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];

      while (index < lines.length && /^[-*]\s+/.test(lines[index] ?? '')) {
        items.push(
          `<li>${renderInlineMarkdown((lines[index] ?? '').replace(/^[-*]\s+/, ''))}</li>`
        );

        index += 1;
      }

      blocks.push(`<ul>${items.join('')}</ul>`);

      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];

      while (index < lines.length && /^\d+\.\s+/.test(lines[index] ?? '')) {
        items.push(
          `<li>${renderInlineMarkdown((lines[index] ?? '').replace(/^\d+\.\s+/, ''))}</li>`
        );

        index += 1;
      }

      blocks.push(`<ol>${items.join('')}</ol>`);

      continue;
    }

    const paragraphLines: string[] = [line];

    index += 1;

    while (index < lines.length) {
      const nextLine = lines[index] ?? '';

      if (
        !nextLine.trim() ||
        readMarkdownTable(lines, index) !== null ||
        /^(#{1,6})\s+/.test(nextLine) ||
        /^[-*]\s+/.test(nextLine) ||
        /^\d+\.\s+/.test(nextLine)
      ) {
        break;
      }

      paragraphLines.push(nextLine);
      index += 1;
    }

    blocks.push(
      `<p>${paragraphLines.map(renderInlineMarkdown).join('<br>')}</p>`
    );
  }

  return blocks.join('');
}
