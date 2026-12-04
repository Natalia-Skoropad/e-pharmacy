import type { ReactNode } from 'react';

import css from './ProductEditorPanels.module.css';

//===================================================================

export function ProductEditorSection({
  titleId,
  children,
}: Readonly<{ titleId: string; children: ReactNode }>) {
  return (
    <section className={css.editorPanel} aria-labelledby={titleId}>
      {children}
    </section>
  );
}
