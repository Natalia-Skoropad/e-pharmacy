'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

import { MarkdownContent } from '../../data-display';
import { Button } from '../../primitives';

import css from './ActivityHistory.module.css';

//===================================================================

// Shared by all audit comparison tables.
export function AuditLongText({ value }: Readonly<{ value: string }>) {
  const [expanded, setExpanded] = useState(false);
  const truncation = /… \[truncated; SHA-256 ([a-f0-9]{16})\]$/.exec(value);

  const prefix = truncation ? value.slice(0, truncation.index) : value;

  // The last partial Markdown row is not a complete table row. Keep it out
  // of the rendered table and retain the truncation indicator separately.
  const lastLineStart = prefix.lastIndexOf('\n') + 1;
  const lastLine = prefix.slice(lastLineStart).trim();

  const content =
    truncation && lastLine.startsWith('|') && !lastLine.endsWith('|')
      ? prefix.slice(0, lastLineStart).trimEnd()
      : prefix;

  const canExpand = value.length > 180 || value.split('\n').length > 5;

  return (
    <div className={css.auditLongText}>
      <div
        className={[
          css.auditTextContent,
          !expanded && canExpand ? css.auditTextCollapsed : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <MarkdownContent value={content} />
      </div>

      {truncation ? (
        <p className={css.auditTruncation} title={`SHA-256: ${truncation[1]}`}>
          Preview truncated. The full historical value was not stored.
        </p>
      ) : null}

      {canExpand ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          fullWidth
          className={css.auditExpandButton}
          iconLeft={
            expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />
          }
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </Button>
      ) : null}
    </div>
  );
}
