# @e-pharmacy/ui

Shared React 19 and Next.js 16 UI system for the client, pharmacy cabinet, and future admin application.

## Responsibility

The package contains stable design-system primitives, reusable form and data-display composites, accessible overlay foundations, shared layouts, media presentation, and cabinet shell components.

It does not contain API calls, data fetching, domain validation rules, order workflows, pharmacy-note controllers, domain statistics, sales features, or backend code.

## Physical structure

Public folders contain the real component implementations, not forwarding barrels to legacy locations:

- `src/primitives` — framework-neutral buttons, shared `IconButton`, spinner, and SVG primitives;
- `src/forms` — form fields, selects, date filter, uploads, and `MarkdownTextarea`;
- `src/data-display` — tables, counts, reviews, user badges;
- `src/navigation` — Next.js `LinkButton`, breadcrumbs, tabs, controlled pagination, and link pagination;
- `src/overlays` — modal, drawer, tooltip, confirmation dialog;
- `src/media` — logo, image previews, shimmer and file-reading helpers;
- `src/layout` — `Container` and `PageHeader`;
- `src/cabinet` — cabinet sidebar, top bar, side menu and burger control;
- `src/feedback` — comments presentation and toast system;
- `src/statistics` — generic `StatsCard`, `StatsGrid`, status primitives;
- `src/status-pages` — error, not-found and loading presentation.

## Public entrypoints

- `@e-pharmacy/ui/primitives`
- `@e-pharmacy/ui/forms`
- `@e-pharmacy/ui/data-display`
- `@e-pharmacy/ui/navigation`
- `@e-pharmacy/ui/overlays`
- `@e-pharmacy/ui/media`
- `@e-pharmacy/ui/layout`
- `@e-pharmacy/ui/cabinet`
- `@e-pharmacy/ui/feedback`
- `@e-pharmacy/ui/status-pages`
- `@e-pharmacy/ui/statistics`

The root entrypoint intentionally exports only stable primitives. Do not use deep imports from `@e-pharmacy/ui/src/**`.

## Entity table cells

Use `EntityTableCell` from `@e-pharmacy/ui/data-display` for entity names in
tables. Provide the display name, the optional authorized `href`, and (when a
photo belongs in the cell) a `photo` object with the resolved source, optional
fallback and rendered size. Without an authorized destination the name stays
plain text. Without a source the photo uses the supplied fallback or initials.
The underlying `TableImagePreview` retains the shared table photo preset,
source normalization and image loading behavior.

An optional `status` slot supports stacked or inline placement. The component
does not resolve entity identities, permissions, routes or image URLs.

For tables that enable `DataTable.skeletonRows`, set the matching column's
`skeleton` to `<EntityTableCellSkeleton photoSize={size} />` (omit
`photoSize` for a name-only cell). Use the actual preview size, including
42px when using the default `TableImagePreview` size. The skeleton shares
the table's loading styles and reduced-motion behavior. Tables that do not
enable skeleton rows keep their existing loading state.

## Framework position

The package is intentionally Next.js-specific. `LinkButton` in the navigation entrypoint is the explicit Next.js link adapter; button-like links are not exposed through a misleading `ButtonLink` alias. `next`, `react`, and `react-dom` are peer dependencies. Next-specific navigation and image components are exposed through explicit public entrypoints instead of hidden adapters.

## Responsive policy

All component styles are mobile-first:

1. base/mobile styles;
2. `@media only screen and (min-width: 768px)`;
3. `@media only screen and (min-width: 1440px)`.

Do not add `767px`, `767.98px`, `1439px`, `1439.98px`, or max-width breakpoint variants.

The canonical page container is:

- mobile: max `375px`, inline padding `20px`;
- tablet: max `768px`, inline padding `32px`;
- desktop: max `1440px`, inline padding `64px`.

## Dependency direction

`types/config -> utils/validation/hooks -> ui -> apps`

Data and API layers must never import UI types. Pharmacy-only composites, such as `WorkingHoursInput`, stay in the pharmacy application until a second real consumer justifies a dedicated shared domain entrypoint.

## Photo rendering standard (Stage 14.18.163)

**Required for new photo views** in client, pharmacy and admin apps: use
`ResponsivePhoto` from `@e-pharmacy/ui/media` instead of raw `next/image`,
`<img>` or repeating `mediaSize` and `sizes` per page. Set the semantic
`preset` according to the actual *display location*: `table`, `search`,
`compact`, `panel`, `card`, `offer`, `detail`, `hero`. The shared `PHOTO_PRESETS`
configuration defines GridFS/seed derivatives **thumb / medium / large**
and DPR-aware Next.js `sizes` using the established mobile/tablet/desktop
breakpoints. ResponsivePhoto uses existing ShimmerImage URL normalization,
seed WebP fallback, legacy Data URL handling and shimmer logic.

```tsx
import { ResponsivePhoto, TableImagePreview } from '@e-pharmacy/ui/media';

// In an image container with position: relative and a defined height/ratio:
<ResponsivePhoto preset="card" src={product.imageUrl} alt={product.name} />
<ResponsivePhoto preset="hero" src={product.imageUrl} alt={product.name} priority />
// Tables and search selects: use the shared preview with a bounded width:
<TableImagePreview src={product.imageUrl} alt={product.name} size={42} />
```

`priority` is **only** for the actual above-the-fold LCP image, not every
card; all other images remain lazy. Set custom `sizes` **only** for a measured
nonstandard slot (e.g. a fixed-width side panel); prefer adding a shared
preset if more than one screen needs it. Never rewrite a stored URL to a
particular variant in a page: the shared component selects the right version.
Do not force `unoptimized` unless deliberately bypassing a failing optimizer
or displaying a known legacy image; it disables Next.js srcset optimization.

`ImagePreview` is retained for user avatars, document previews, and existing
non-catalog images; its plain `<img>` is not a substitute for responsive
product/pharmacy catalog photos. Source bytes are still created by the
Stage 14.18.159 upload pipeline and Stage 14.18.162 seed derivatives.


## Markdown tables

`MarkdownTextarea` and `MarkdownContent` share the same restricted Markdown table format and scoped responsive table styles. Use Table tools outside a table to open the shared formatting modal and insert a 1–6 row, 1–5 column grid (first row is a header); inside a cell, the same button opens an Edit table modal. Choose an action to apply it and return to the selected cell, or cancel without changing the text. Tables can grow up to 20 rows and 5 columns; oversized pasted tables are rejected. Previously saved wider tables are preserved and can be reduced without truncating their contents. A standalone copied pipe table can also be pasted into the editor. The existing description length limit includes the Markdown syntax.

The table is inserted after the selected text block without deleting that block. Cells are single-line, with existing inline bold, italic and safe links. Tab and Shift+Tab navigate between cells and out of the table. Wide tables scroll inside their own region. Pipe/backslash escapes preserve literal cell text. Raw HTML remains escaped; no HTML clipboard import, merged cells, manually resized columns or alignment controls are introduced. Structural DOM actions do not implement custom undo/redo; use the explicit row/column tools. No storage format, API route or dependency changes.
