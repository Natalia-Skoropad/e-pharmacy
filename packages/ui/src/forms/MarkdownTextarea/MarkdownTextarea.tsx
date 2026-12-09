'use client';

import clsx from 'clsx';

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pilcrow,
  Table2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import Button from '../../primitives/Button/Button';
import { CloseIconButton } from '../../primitives/CloseIconButton/CloseIconButton';

import ModalBase from '../../overlays/ModalBase/ModalBase';
import ModalRoot from '../../overlays/ModalRoot/ModalRoot';

import { markdownToHtml } from '../../data-display/MarkdownContent/markdown-to-html';

import {
  readMarkdownTable,
  TABLE_INSERT_MAX,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
} from '../../data-display/MarkdownContent/markdown-table';

import FormFieldLayout from '../FormFieldLayout/FormFieldLayout';
import { SelectField } from '../SelectField/SelectField';

import {
  editEditorTable,
  focusTablePosition,
  getEditorTableCell,
  insertEditorTable,
  moveEditorTableFocus,
  rangeTouchesTable,
  serializeEditorTable,
  type TableAction,
} from './editor-table';

import tableCss from '../../data-display/MarkdownContent/MarkdownTable.module.css';
import css from './MarkdownTextarea.module.css';

//===================================================================

export type MarkdownTextareaProps = Readonly<{
  id: string;
  name: string;
  value: string;
  label?: string;
  placeholder?: string;
  error?: string;
  isTouched?: boolean;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  maxLength?: number;
  expanded?: boolean;
  hint?: string;
  onValueChange: (value: string) => void;
}>;

//===================================================================

type EditorBlockType = 'p' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

//===================================================================

const BLOCK_STYLE_OPTIONS = [
  { value: 'p', label: 'Text' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
  { value: 'h4', label: 'Heading 4' },
  { value: 'h5', label: 'Heading 5' },
  { value: 'h6', label: 'Heading 6' },
] as const;

//===================================================================

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'TABLE',
]);

//===================================================================

function serializeInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const element = node as HTMLElement;

  const children = Array.from(element.childNodes)
    .map(serializeInlineNode)
    .join('');

  switch (element.tagName) {
    case 'BR':
      return '\n';
    case 'STRONG':
    case 'B':
      return `**${children}**`;
    case 'EM':
    case 'I':
      return `*${children}*`;
    case 'A': {
      const href = element.getAttribute('href')?.trim();

      return href ? `[${children || href}](${href})` : children;
    }

    default:
      return children;
  }
}

//===================================================================

function serializeList(element: HTMLElement, ordered: boolean): string {
  return Array.from(element.children)
    .filter((child) => child.tagName === 'LI')

    .map((child, index) => {
      const content = Array.from(child.childNodes)
        .map(serializeInlineNode)
        .join('')
        .replace(/\s*\n\s*/g, ' ')
        .trim();

      return `${ordered ? `${index + 1}.` : '-'} ${content}`;
    })

    .join('\n');
}

//===================================================================

function serializeBlockNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const element = node as HTMLElement;

  if (
    element.tagName === 'TABLE' ||
    element.hasAttribute('data-markdown-table')
  ) {
    const table =
      element.tagName === 'TABLE'
        ? (element as HTMLTableElement)
        : element.querySelector('table');

    return table
      ? `\n\n${serializeEditorTable(table, serializeInlineNode)}\n\n`
      : '';
  }

  if (element.tagName === 'UL') return `${serializeList(element, false)}\n\n`;
  if (element.tagName === 'OL') return `${serializeList(element, true)}\n\n`;

  // An intentional empty paragraph must survive the round-trip.
  // Plain blank Markdown lines are paragraph separators, not extra spacing.
  if (
    (element.tagName === 'P' || element.tagName === 'DIV') &&
    !element.textContent?.trim() &&
    element.querySelector('br')
  ) {
    return '&nbsp;\n\n';
  }

  // Browsers may wrap execCommand lists and headings in DIV/P nodes.
  // Serializing their children as inline text loses the list markers on Save.
  if (element.tagName === 'DIV' || element.tagName === 'P') {
    const children = Array.from(element.childNodes);

    const hasNestedBlocks = children.some(
      (child) =>
        child.nodeType === Node.ELEMENT_NODE &&
        BLOCK_TAGS.has((child as Element).tagName) &&
        (child as Element).tagName !== 'BR'
    );

    if (hasNestedBlocks) {
      const blocks: string[] = [];

      let inline = '';

      const flush = () => {
        if (inline.trim()) blocks.push(inline.trim());

        inline = '';
      };

      for (const child of children) {
        if (
          child.nodeType === Node.ELEMENT_NODE &&
          BLOCK_TAGS.has((child as Element).tagName)
        ) {
          flush();

          const block = serializeBlockNode(child).trim();

          if (block) blocks.push(block);
        } else {
          inline += serializeInlineNode(child);
        }
      }

      flush();
      return blocks.length ? `${blocks.join('\n\n')}\n\n` : '';
    }
  }

  const content = Array.from(element.childNodes)
    .map(serializeInlineNode)
    .join('')
    .trim();

  if (element.tagName === 'H1') return `# ${content}\n\n`;
  if (element.tagName === 'H2') return `## ${content}\n\n`;
  if (element.tagName === 'H3') return `### ${content}\n\n`;
  if (element.tagName === 'H4') return `#### ${content}\n\n`;
  if (element.tagName === 'H5') return `##### ${content}\n\n`;
  if (element.tagName === 'H6') return `###### ${content}\n\n`;

  if (element.tagName === 'P' || element.tagName === 'DIV') {
    return `${content}\n\n`;
  }

  return BLOCK_TAGS.has(element.tagName) ? `${content}\n\n` : content;
}

//===================================================================

function editorToMarkdown(editor: HTMLElement): string {
  return Array.from(editor.childNodes)
    .map(serializeBlockNode)
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

//===================================================================

function normalizeLinkUrl(value: string): string | null {
  const rawValue = value.trim();

  if (!rawValue) return null;

  const candidate = /^(?:https?:\/\/|mailto:)/i.test(rawValue)
    ? rawValue
    : `https://${rawValue}`;

  try {
    const url = new URL(candidate);

    return ['http:', 'https:', 'mailto:'].includes(url.protocol)
      ? candidate
      : null;
  } catch {
    return null;
  }
}

//===================================================================

function MarkdownTextarea({
  id,
  name,
  value,
  label = 'Text',
  placeholder = 'Enter text',
  error,
  isTouched,
  required = true,
  disabled = false,
  className,
  maxLength,
  expanded = false,
  hint,
  onValueChange,
}: MarkdownTextareaProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedValueRef = useRef<string | null>(null);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [blockType, setBlockType] = useState<EditorBlockType>('p');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [insideTable, setInsideTable] = useState(false);
  const [tablePanel, setTablePanel] = useState<'insert' | 'edit' | null>(null);
  const [tableSize, setTableSize] = useState({ rows: 2, columns: 2 });
  const [tableError, setTableError] = useState('');
  const hasError = Boolean(isTouched && error);

  const describedBy =
    [hint ? `${id}-hint` : null, hasError ? `${id}-error` : null]
      .filter(Boolean)
      .join(' ') || undefined;

  useEffect(() => {
    const editor = editorRef.current;

    if (!editor || value === lastEmittedValueRef.current) return;

    editor.innerHTML = markdownToHtml(value);

    editor.querySelectorAll('[data-markdown-table]').forEach((region) => {
      region.removeAttribute('tabindex');
    });

    savedRangeRef.current = null;
    lastEmittedValueRef.current = value;
  }, [value]);

  useEffect(() => {
    if (!isLinkModalOpen) return;

    const frameId = window.requestAnimationFrame(() => {
      linkInputRef.current?.focus();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [isLinkModalOpen]);

  const saveSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);

    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
      setInsideTable(Boolean(getEditorTableCell(editor, range)));
    }
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    const range = savedRangeRef.current;

    if (!editor) return;

    editor.focus();

    if (!range || !editor.contains(range.commonAncestorContainer)) return;

    const selection = window.getSelection();

    if (!selection) return;

    selection.removeAllRanges();
    selection.addRange(range);
  };

  const emitValue = () => {
    const editor = editorRef.current;

    if (!editor) return false;

    const nextValue = editorToMarkdown(editor);

    if (typeof maxLength === 'number' && nextValue.length > maxLength) {
      const previous = lastEmittedValueRef.current ?? value;

      editor.innerHTML = markdownToHtml(previous);

      editor.querySelectorAll('[data-markdown-table]').forEach((region) => {
        region.removeAttribute('tabindex');
      });

      savedRangeRef.current = null;
      setInsideTable(false);
      setTablePanel(null);
      setTableError(`The text must be at most ${maxLength} characters.`);

      return false;
    }

    setTableError('');
    lastEmittedValueRef.current = nextValue;
    onValueChange(nextValue);

    return true;
  };

  const openTableModal = () => {
    const editor = editorRef.current;

    if (disabled || !editor) return;

    saveSelection();
    setTableError('');

    const range = savedRangeRef.current;
    const cell = getEditorTableCell(editor, range);

    if (cell) {
      const table = cell.closest('table');

      if (!table) return;

      setTableSize({
        rows: table.rows.length,
        columns: table.rows[0].cells.length,
      });

      setTablePanel('edit');
    } else if (!rangeTouchesTable(editor, range)) {
      setTableSize({ rows: 2, columns: 2 });
      setTablePanel('insert');
    } else {
      setTableError('Select a single table cell or a paragraph first.');
    }
  };

  // ModalBase isolates background content until its portal is removed. Restore
  // the saved caret after closing rather than focusing an inert editor.
  const closeTableModal = () => {
    setTablePanel(null);
    window.requestAnimationFrame(restoreSelection);
  };

  const finishTableChange = (editor: HTMLElement, target: HTMLElement) => {
    if (emitValue()) {
      const range = document.createRange();

      range.selectNodeContents(target);
      range.collapse(true);
      savedRangeRef.current = range;
      setInsideTable(Boolean(getEditorTableCell(editor, range)));
    }

    closeTableModal();
  };

  const insertTable = (rows: number, columns: number) => {
    const editor = editorRef.current;

    if (
      disabled ||
      !editor ||
      rows < 1 ||
      rows > TABLE_MAX_ROWS ||
      columns < 1 ||
      columns > TABLE_MAX_COLUMNS
    )
      return;

    const cell = insertEditorTable(
      editor,
      savedRangeRef.current,

      Array.from({ length: rows }, () =>
        Array.from({ length: columns }, () => '')
      )
    );

    if (!cell) {
      setTableError('Select a paragraph before inserting a table.');
      closeTableModal();
      return;
    }

    finishTableChange(editor, cell);
  };

  const changeTable = (action: TableAction) => {
    const editor = editorRef.current;

    if (disabled || !editor) return;

    const cell = getEditorTableCell(editor, savedRangeRef.current);

    if (!cell) {
      setTableError('Select a table cell again before editing.');
      closeTableModal();
      return;
    }

    const target = editEditorTable(editor, cell, action);

    if (!target) return;

    finishTableChange(editor, target);
  };

  const handleEditorKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (tablePanel) setTablePanel(null);
    if (disabled || (event.key !== 'Tab' && event.key !== 'Enter')) return;

    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !selection?.rangeCount) return;

    const cell = getEditorTableCell(editor, selection.getRangeAt(0));

    if (!cell) return;

    // Cells are single-line Markdown fields. Tab/Shift+Tab moves through them.
    event.preventDefault();

    if (event.key === 'Tab') {
      moveEditorTableFocus(editor, cell, event.shiftKey);
      saveSelection();
      emitValue();
    }
  };

  const runCommand = (command: string, commandValue?: string) => {
    if (disabled) return;

    const editor = editorRef.current;

    if (!editor) return;

    if (
      rangeTouchesTable(editor, savedRangeRef.current) &&
      (!getEditorTableCell(editor, savedRangeRef.current) ||
        (command !== 'bold' && command !== 'italic'))
    )
      return;

    restoreSelection();
    document.execCommand(command, false, commandValue);
    saveSelection();
    emitValue();
  };

  const addParagraphSpacing = () => {
    const editor = editorRef.current;

    if (disabled || !editor || rangeTouchesTable(editor, savedRangeRef.current))
      return;

    restoreSelection();
    document.execCommand('insertHTML', false, '<p><br></p>');
    saveSelection();
    emitValue();
  };

  const openLinkModal = () => {
    if (disabled) return;

    saveSelection();
    setLinkUrl('');
    setLinkError('');
    setIsLinkModalOpen(true);
  };

  const closeLinkModal = () => {
    setIsLinkModalOpen(false);
    setLinkUrl('');
    setLinkError('');
  };

  const applyLink = () => {
    if (disabled) return;

    const url = normalizeLinkUrl(linkUrl);

    if (!url) {
      setLinkError('Enter a valid web or email link.');
      return;
    }

    // Modals live in a portal; restoring a stale selection after focusing its
    // input is unreliable. Insert an explicit anchor at the saved editor range.
    const editor = editorRef.current;
    const range = savedRangeRef.current;

    if (!editor) return;

    if (
      rangeTouchesTable(editor, range) &&
      !getEditorTableCell(editor, range)
    ) {
      setLinkError('Select text within a single table cell.');
      return;
    }

    const selection = window.getSelection();

    const safeRange =
      range && editor.contains(range.commonAncestorContainer)
        ? range.cloneRange()
        : null;

    const link = document.createElement('a');

    link.href = url;
    link.textContent = safeRange?.toString().trim() || url;

    if (safeRange) {
      safeRange.deleteContents();
      safeRange.insertNode(link);
    } else {
      editor.appendChild(link);
    }

    const end = document.createRange();

    end.setStartAfter(link);
    end.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(end);
    editor.focus();
    savedRangeRef.current = end.cloneRange();

    setIsLinkModalOpen(false);
    setLinkUrl('');
    setLinkError('');
    saveSelection();
    emitValue();
  };

  const handlePaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (disabled) return;

    const plainText = event.clipboardData.getData('text/plain');
    const editor = editorRef.current;
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;

    if (!editor) return;

    const cell = getEditorTableCell(editor, range);
    const lines = plainText.trim().replaceAll('\r\n', '\n').split('\n');
    const table = readMarkdownTable(lines, 0);

    if (rangeTouchesTable(editor, range) && !cell) {
      setTableError('Select a single cell or a paragraph before pasting.');
      return;
    }

    if (!cell) {
      for (let index = 0; index < lines.length; index += 1) {
        const candidate = readMarkdownTable(lines, index);

        if (!candidate) continue;

        if (
          candidate.rows.length > TABLE_MAX_ROWS ||
          candidate.rows[0].length > TABLE_MAX_COLUMNS
        ) {
          setTableError(
            `Tables can contain at most ${TABLE_MAX_ROWS} rows and ${TABLE_MAX_COLUMNS} columns.`
          );

          return;
        }

        index = candidate.nextIndex - 1;
      }
    }

    if (!cell && table && table.nextIndex === lines.length) {
      const target = insertEditorTable(editor, range, table.rows);

      if (target && emitValue()) {
        focusTablePosition(editor, target);
        saveSelection();
      }

      return;
    }

    document.execCommand(
      'insertText',
      false,
      cell ? plainText.replace(/\s*[\r\n]+\s*/g, ' ') : plainText
    );

    window.requestAnimationFrame(() => {
      saveSelection();
      emitValue();
    });
  };

  return (
    <FormFieldLayout
      id={id}
      label={label}
      required={required}
      className={clsx(css.field, className)}
      error={error}
      isTouched={isTouched}
      hint={hint}
    >
      <div className={clsx(css.editor, hasError && css.editorInvalid)}>
        <div
          className={css.toolbar}
          aria-label={`${label} formatting tools`}
          onMouseDown={saveSelection}
        >
          <SelectField
            id={`${id}-block-style`}
            className={css.blockSelect}
            label="Text style"
            labelVisibility="visually-hidden"
            compact
            value={blockType}
            options={BLOCK_STYLE_OPTIONS}
            disabled={disabled || insideTable}
            onChange={(nextBlockType) => {
              setBlockType(nextBlockType);
              runCommand('formatBlock', nextBlockType);
            }}
          />

          <span className={css.toolbarDivider} aria-hidden="true" />

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled}
            aria-label="Bold"
            title="Bold"
            onMouseDown={saveSelection}
            onClick={() => runCommand('bold')}
          >
            <Bold size={17} aria-hidden="true" />
          </button>

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled}
            aria-label="Italic"
            title="Italic"
            onMouseDown={saveSelection}
            onClick={() => runCommand('italic')}
          >
            <Italic size={17} aria-hidden="true" />
          </button>

          <span className={css.toolbarDivider} aria-hidden="true" />

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled || insideTable}
            aria-label="Bulleted list"
            title="Bulleted list"
            onMouseDown={saveSelection}
            onClick={() => runCommand('insertUnorderedList')}
          >
            <List size={18} aria-hidden="true" />
          </button>

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled || insideTable}
            aria-label="Numbered list"
            title="Numbered list"
            onMouseDown={saveSelection}
            onClick={() => runCommand('insertOrderedList')}
          >
            <ListOrdered size={18} aria-hidden="true" />
          </button>

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled || insideTable}
            aria-label="Add paragraph spacing"
            title="Insert space between paragraphs"
            onMouseDown={saveSelection}
            onClick={addParagraphSpacing}
          >
            <Pilcrow size={17} aria-hidden="true" />
          </button>

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled}
            aria-label="Add link"
            title="Add link"
            aria-haspopup="dialog"
            onMouseDown={saveSelection}
            onClick={openLinkModal}
          >
            <Link2 size={17} aria-hidden="true" />
          </button>

          <button
            className={css.toolButton}
            type="button"
            disabled={disabled}
            aria-label="Table tools"
            title="Insert or edit table"
            aria-haspopup="dialog"
            onMouseDown={saveSelection}
            onClick={openTableModal}
          >
            <Table2 size={18} aria-hidden="true" />
          </button>
        </div>

        {tableError && !disabled ? (
          <p className={css.tableError} role="status">
            {tableError}
          </p>
        ) : null}

        <div className={css.inputWrap}>
          <div
            ref={editorRef}
            className={clsx(
              css.editable,
              tableCss.tables,
              expanded && css.editableExpanded
            )}
            id={id}
            role="textbox"
            aria-label={label}
            aria-multiline="true"
            aria-required={required}
            aria-invalid={hasError}
            aria-describedby={describedBy}
            data-placeholder={placeholder}
            contentEditable={!disabled}
            suppressContentEditableWarning
            spellCheck
            onInput={emitValue}
            onKeyDown={handleEditorKeyDown}
            onKeyUp={saveSelection}
            onMouseUp={() => {
              setTablePanel(null);
              saveSelection();
            }}
            onBlur={saveSelection}
            onPaste={handlePaste}
          />

          <input type="hidden" name={name} value={value} />

          {typeof maxLength === 'number' ? (
            <span className={css.counter} aria-hidden="true">
              {value.length}/{maxLength}
            </span>
          ) : null}
        </div>
      </div>

      {!disabled && tablePanel ? (
        <ModalRoot>
          <ModalBase
            isOpen
            labelledBy={`${id}-table-title`}
            dialogClassName={clsx(
              css.linkModal,
              css.tableModal,
              tablePanel === 'insert' && css.tableInsertModal
            )}
            restoreFocus={false}
            onClose={closeTableModal}
          >
            <div className={clsx(css.linkModalContent, css.tableModalContent)}>
              <div className={css.linkModalHeader}>
                <div className={css.linkModalHeaderCopy}>
                  <p className={css.linkModalKicker}>TEXT FORMATTING</p>
                  <h3 className={css.linkModalTitle} id={`${id}-table-title`}>
                    {tablePanel === 'insert' ? 'Insert table' : 'Edit table'}
                  </h3>
                </div>

                <CloseIconButton
                  label="Close table tools"
                  onClick={closeTableModal}
                />
              </div>
              {tablePanel === 'insert' ? (
                <>
                  <p className={css.linkModalHint}>
                    Choose rows and columns. The first row is the header. You
                    can use up to 5 columns.
                  </p>
                  <div
                    className={css.tablePicker}
                    role="group"
                    aria-label="Table size"
                  >
                    {Array.from({ length: TABLE_INSERT_MAX }, (_, row) => (
                      <div className={css.tablePickerRow} key={row}>
                        {Array.from(
                          {
                            length: Math.min(
                              TABLE_INSERT_MAX,
                              TABLE_MAX_COLUMNS
                            ),
                          },
                          (_, column) => (
                            <button
                              key={column}
                              type="button"
                              className={clsx(
                                css.tablePickerCell,
                                row < tableSize.rows &&
                                  column < tableSize.columns &&
                                  css.tablePickerSelected
                              )}
                              aria-label={`Insert ${row + 1} rows and ${column + 1} columns`}
                              title={`${row + 1} × ${column + 1}`}
                              onMouseEnter={() =>
                                setTableSize({
                                  rows: row + 1,
                                  columns: column + 1,
                                })
                              }
                              onFocus={() =>
                                setTableSize({
                                  rows: row + 1,
                                  columns: column + 1,
                                })
                              }
                              onClick={() => insertTable(row + 1, column + 1)}
                            />
                          )
                        )}
                      </div>
                    ))}
                  </div>
                  <p className={css.linkModalHint} aria-live="polite">
                    {tableSize.rows} × {tableSize.columns}
                  </p>
                </>
              ) : (
                <>
                  <p className={css.linkModalHint}>
                    Choose an action for the selected row or column. Use Tab /
                    Shift+Tab in the editor to move between cells.
                  </p>
                  <div className={css.tableActions}>
                    {(
                      [
                        [
                          [
                            'row-above',
                            'Add row above',
                            tableSize.rows >= TABLE_MAX_ROWS,
                            ArrowUp,
                          ],
                          [
                            'row-below',
                            'Add row below',
                            tableSize.rows >= TABLE_MAX_ROWS,
                            ArrowDown,
                          ],
                          [
                            'column-left',
                            'Add column left',
                            tableSize.columns >= TABLE_MAX_COLUMNS,
                            ArrowLeft,
                          ],
                          [
                            'column-right',
                            'Add column right',
                            tableSize.columns >= TABLE_MAX_COLUMNS,
                            ArrowRight,
                          ],
                        ],
                        [
                          [
                            'delete-row',
                            'Delete row',
                            tableSize.rows <= 1,
                            Trash2,
                          ],
                          [
                            'delete-column',
                            'Delete column',
                            tableSize.columns <= 1,
                            Trash2,
                          ],
                          ['delete-table', 'Delete table', false, Trash2],
                        ],
                      ] as const
                    ).map((group, index) => (
                      <div
                        key={index === 0 ? 'add' : 'delete'}
                        className={css.tableActionGroup}
                        role="group"
                        aria-label={
                          index === 0
                            ? 'Add rows and columns'
                            : 'Delete rows, columns or table'
                        }
                      >
                        {group.map(([action, text, unavailable, Icon]) => (
                          <Button
                            key={action}
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={unavailable}
                            iconLeft={<Icon size={17} aria-hidden="true" />}
                            className={clsx(
                              css.tableAction,
                              action.startsWith('delete') &&
                                css.tableDeleteAction
                            )}
                            onClick={() => changeTable(action)}
                          >
                            {text}
                          </Button>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
              <div className={css.linkModalActions}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={css.linkCancelButton}
                  iconLeft={<X size={17} aria-hidden="true" />}
                  onClick={closeTableModal}
                >
                  Cancel
                </Button>
              </div>
            </div>
          </ModalBase>
        </ModalRoot>
      ) : null}

      {isLinkModalOpen ? (
        <ModalRoot>
          <ModalBase
            isOpen
            labelledBy={`${id}-link-title`}
            dialogClassName={css.linkModal}
            initialFocusRef={linkInputRef}
            fallbackFocusRef={editorRef}
            onClose={closeLinkModal}
          >
            <div className={css.linkModalContent}>
              <div className={css.linkModalHeader}>
                <div className={css.linkModalHeaderCopy}>
                  <p className={css.linkModalKicker}>TEXT FORMATTING</p>
                  <h3 className={css.linkModalTitle} id={`${id}-link-title`}>
                    Add link
                  </h3>
                </div>

                <CloseIconButton
                  label="Close add link"
                  onClick={closeLinkModal}
                />
              </div>
              <p className={css.linkModalHint}>
                Enter a web or email address for the selected text.
              </p>

              <FormFieldLayout
                id={`${id}-link-url`}
                label="Link URL"
                required={false}
                error={linkError}
                isTouched={Boolean(linkError)}
              >
                <input
                  ref={linkInputRef}
                  className={css.linkInput}
                  id={`${id}-link-url`}
                  type="url"
                  inputMode="url"
                  value={linkUrl}
                  placeholder="https://example.com"
                  aria-invalid={Boolean(linkError) || undefined}
                  aria-describedby={
                    linkError ? `${id}-link-url-error` : undefined
                  }
                  onChange={(event) => {
                    setLinkUrl(event.target.value);

                    if (linkError) setLinkError('');
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      applyLink();
                    }
                  }}
                />
              </FormFieldLayout>

              <div className={css.linkModalActions}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={css.linkCancelButton}
                  iconLeft={<X size={17} aria-hidden="true" />}
                  onClick={closeLinkModal}
                >
                  Cancel
                </Button>

                <Button
                  type="button"
                  size="sm"
                  iconLeft={<Plus size={17} aria-hidden="true" />}
                  onClick={applyLink}
                >
                  Add link
                </Button>
              </div>
            </div>
          </ModalBase>
        </ModalRoot>
      ) : null}
    </FormFieldLayout>
  );
}

export default MarkdownTextarea;
export { MarkdownTextarea };
