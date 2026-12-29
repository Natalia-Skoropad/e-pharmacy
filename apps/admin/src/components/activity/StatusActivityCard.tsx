import type { ReactNode } from 'react';

import css from './StatusActivityCard.module.css';

//===================================================================

type Props = Readonly<{
  heading: string;
  emptyMessage: string;

  entry: Readonly<{
    title: string;
    transition: ReactNode;
    meta: ReactNode;
    reason?: string | null;
  }> | null;
}>;

//===================================================================

export function StatusActivityCard({ heading, emptyMessage, entry }: Props) {
  return (
    <section className={css.activityCard} aria-label={heading}>
      <h3 className={css.activityHeading}>{heading}</h3>

      {entry ? (
        <ol className={css.activityList}>
          <li className={css.activityItem}>
            <div className={css.activityTitle}>{entry.title}</div>
            <div className={css.activityTransition}>{entry.transition}</div>
            <div className={css.activityMeta}>{entry.meta}</div>

            {entry.reason != null ? (
              <p className={css.activityReason}>{entry.reason}</p>
            ) : null}
          </li>
        </ol>
      ) : (
        <p className={css.activityEmpty}>{emptyMessage}</p>
      )}
    </section>
  );
}
