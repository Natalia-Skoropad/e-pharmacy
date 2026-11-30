import type { ReactNode } from 'react';
import clsx from 'clsx';

import css from './PageHeader.module.css';

//===================================================================

type PageHeaderProps = Readonly<{
  title: ReactNode;
  titleId?: string;
  titleDetails?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
  actionsLayout?: 'responsive';
}>;

//===================================================================

function PageHeader({
  title,
  titleId,
  titleDetails,
  icon,
  actions,
  className,
  actionsLayout,
}: PageHeaderProps) {
  const heading = (
    <div className={css.titleWrap}>
      {icon ? <span className={css.titleIconWrap}>{icon}</span> : null}

      <h1 className={css.title} id={titleId}>
        {title}
      </h1>
    </div>
  );

  return (
    <div
      className={clsx(
        css.header,
        actionsLayout === 'responsive' && css.responsiveActions,
        className
      )}
    >
      {titleDetails != null ? (
        <div className={css.titleStack}>
          {heading}
          {titleDetails}
        </div>
      ) : (
        heading
      )}

      {actions ? <div className={css.actions}>{actions}</div> : null}
    </div>
  );
}

export default PageHeader;
export { PageHeader };
export type { PageHeaderProps };
