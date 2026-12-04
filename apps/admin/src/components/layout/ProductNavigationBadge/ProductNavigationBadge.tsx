import css from '../PharmacyNavigationBadges/PharmacyNavigationBadges.module.css';

//===============================================================

export function ProductNavigationBadge({
  count,
  collapsed = false,
}: Readonly<{ count: number | null; collapsed?: boolean }>) {
  if (count === null || count <= 0) return null;

  const label = `${count} new products`;

  if (collapsed) {
    return (
      <span className={css.collapsedBadges} aria-label={label} title={label}>
        <span className={`${css.dot} ${css.new}`} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className={`${css.badges} ${css.productRequestBadges}`}>
      <span
        className={`${css.badge} ${css.productRequestBadge} ${css.new}`}
        aria-label={label}
        title={label}
      >
        {count > 99 ? '99+' : count}
      </span>
    </span>
  );
}
