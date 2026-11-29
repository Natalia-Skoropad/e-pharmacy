import { Settings } from 'lucide-react';

import { CategoryIcon } from '../../forms';

import css from './ProductRequestCategoryLabel.module.css';

//===================================================================

// Reuse the exact chip in audit cells without inventing a catalog reference.
export function ProductRequestCategoryLabel({
  name,
  icon,
  custom = false,
  currentCatalogIcon = false,
}: Readonly<{
  name?: string;
  icon?: string;
  custom?: boolean;
  currentCatalogIcon?: boolean;
}>) {
  if (!name) return <span>—</span>;

  return (
    <span className={css.categoryCell}>
      {custom || icon ? (
        <span
          className={css.categoryIconWrap}
          title={currentCatalogIcon ? 'Icon from current catalog' : undefined}
        >
          {custom ? (
            <Settings size={16} aria-hidden="true" />
          ) : (
            <CategoryIcon name={icon} size={16} />
          )}
        </span>
      ) : null}
      <span className={css.categoryText}>{name}</span>
    </span>
  );
}
