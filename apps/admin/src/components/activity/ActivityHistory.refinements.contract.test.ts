import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

const source = (filename: string) =>
  readFile(new URL(filename, import.meta.url), 'utf8');

//===================================================================

test('activity list and filters use the same section and change names', async () => {
  const [history, filters] = await Promise.all([
    Promise.all([
      source('./ActivityHistory.tsx'),

      source(
        '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
      ),
    ]).then((sources) => sources.join('\n')),

    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityFiltersDrawer.tsx'
    ),
  ]);

  assert.match(history, /parts=\{\['Changed', 'type'\]\}/);
  assert.match(history, /parts=\{\['Section', 'name'\]\}/);
  assert.match(history, /parts=\{\['Changed', 'fields'\]\}/);
  assert.match(filters, /label="Section name"/);
  assert.match(filters, /section !== 'profile'/);
  assert.match(history, /\.map\(getAdminAuditFieldLabel\)/);
  assert.match(history, /getProductRequestAuditFieldLabels\(item\)/);
  assert.match(history, /\.slice\(0, 3\)\s*\.join/);
  assert.match(history, /changedFields\.length > 3/);
  assert.match(history, /\+\{changedFields\.length - 3\} more changes/);

  assert.match(
    history,
    /className=\{css\.breakableEntity\}>\s*\{item\.entityLabelSnapshot\}\s*<\/span>/
  );

  assert.match(history, /buildAdminActivityUrl/);
  assert.match(history, /field !== 'revision'/);
  assert.match(history, /field !== 'editedSections'/);
});

//===================================================================

test('audit modal separates section and page and has accessible change values', async () => {
  const [modal, presentation, styles] = await Promise.all([
    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
    ),

    source('../../lib/audit/admin-audit-presentation.ts'),

    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistory.module.css'
    ),
  ]);

  assert.match(modal, /Link to section/);
  assert.match(modal, /Link to page/);

  assert.match(
    modal,
    /<ActivitySectionLink item=\{details\} navigation=\{navigation\} \/>/
  );

  assert.match(modal, /<ActivityPageLink/);
  assert.match(modal, /getAdminAuditChangedFieldLabel/);

  assert.match(
    await source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditChangeValue.tsx'
    ),
    /getAuditColorSwatch/
  );

  assert.match(modal, /<StatusBadge/);
  assert.match(modal, /Reason \/ description/);
  assert.match(presentation, /getAdminAuditPageLocation/);

  const sectionLink = await source(
    '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivitySectionLink.tsx'
  );

  assert.match(sectionLink, /className=\{css\.actorIdentityNameLink\}/);

  assert.match(
    sectionLink,
    /<span className=\{css\.sectionIcon\} aria-hidden="true">/
  );

  assert.match(sectionLink, /<TextActionButton/);
  assert.match(styles, /\.actorIdentityNameLink \{/);
  assert.doesNotMatch(styles, /\.sectionLink:hover \.sectionLinkLabel/);

  const [value, longText] = await Promise.all([
    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditChangeValue.tsx'
    ),

    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditLongText.tsx'
    ),
  ]);

  assert.match(
    value,
    /'description',\s*'shortDescription',\s*'text',[\s\S]*?\]\.includes\(field\)/
  );

  assert.match(value, /<AuditLongText key=\{value\} value=\{value\} \/>/);
  assert.match(modal, /<AuditLongText value=\{reason\} \/>/);
  assert.match(longText, /<MarkdownContent value=\{content\} \/>/);
  assert.match(longText, /className=\{css\.auditExpandButton\}/);
  assert.match(longText, /iconLeft=\{\s*expanded \? <ChevronUp/);
  assert.match(longText, /fullWidth/);

  assert.match(
    styles,
    /\.auditLongText \.auditTextContent :is\(h1, h2, h3, h4, h5, h6\)/
  );

  assert.match(
    styles,
    /\.auditLongText > \.auditExpandButton\s*\{[^}]*width:\s*100%/
  );
});

//===================================================================

test('audit photo previews use an explicit historical before URL and shimmer while loading', async () => {
  const modal = await source(
    '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
  );

  const value = await source(
    '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditChangeValue.tsx'
  );

  assert.match(value, /field === 'photoFingerprint' \? \(\s*photoUrl \?/);
  assert.match(value, /<ResponsivePhoto/);
  assert.match(value, /preset="table"/);
  assert.match(modal, /photoUrl=\{item\.beforePhotoUrl\}/);
  assert.match(modal, /photoUrl=\{item\.afterPhotoUrl\}/);
  assert.match(value, /Historical photo preview unavailable/);
  assert.doesNotMatch(modal, /photoDigest\?\.url === pagePhotoUrl/);
  assert.doesNotMatch(modal, /item\.photoUrl/);
  assert.match(modal, /beforePhotoUrl/);
});

//===================================================================

test('product request audit uses one four-column table with the pharmacy layout without changing other entities', async () => {
  const [modal, grouped] = await Promise.all([
    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/AuditDetailsModal.tsx'
    ),

    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ProductRequestAuditChanges.tsx'
    ),
  ]);

  assert.match(
    modal,
    /details\.entityType === 'productRequest'\s*\|\|\s*details\.entityType === 'product'\s*\?\s*\(\s*<ProductRequestAuditChanges/
  );

  assert.match(modal, /columns=\{CHANGE_COLUMNS\}/);
  assert.match(grouped, /getProductRequestAuditRows\(details\)/);
  assert.equal([...grouped.matchAll(/<DataTable\b/g)].length, 1);

  assert.deepEqual(
    [...grouped.matchAll(/title: '([^']+)'/g)].map((match) => match[1]),
    ['Changed field', 'Field', 'Before', 'After']
  );

  assert.deepEqual(
    [...grouped.matchAll(/width: '([^']+)'/g)].map((match) => match[1]),
    ['27%', '23%', '25%', '25%']
  );

  assert.match(grouped, /css\.changeDeveloperField\}>\{row\.developerField\}/);
  assert.match(grouped, /items=\{rows\}/);
  assert.match(grouped, /minWidth=\{650\}/);
  assert.doesNotMatch(grouped, /<h4>|groups\.map|<section/);
});

//===================================================================

test('change color help escapes the table and scrolls; request page link uses the parent preview', async () => {
  const [history, link, api] = await Promise.all([
    Promise.all([
      source('./ActivityHistory.tsx'),

      source(
        '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
      ),
    ]).then((sources) => sources.join('\n')),

    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivitySectionLink.tsx'
    ),

    source('../../lib/api/browser/admin-product-requests.api.ts'),
  ]);

  assert.match(
    history,
    /label="Change color help"[\s\S]*?escapeOverflow\s+preferTopLayer\s+scrollable/
  );

  assert.match(history, /getAdminProductRequestDetail\(page\.entityId,/);
  assert.match(history, /request\.id === page\.entityId/);

  assert.match(
    history,
    /request\.image\?\.dataUrl \?\? request\.productImageUrl/
  );

  assert.match(history, /requestPagePreview\?\.id === pageLocation\.entityId/);

  assert.match(
    history,
    /location\.section === 'pharmacyOwners' &&\s*ownerPagePreview\?\.id !== location\.entityId[\s\S]*?href: undefined/
  );

  assert.match(
    link,
    /location\.section === 'clients' \|\|\s*location\.section === 'ownProducts'[\s\S]*?<TableImagePreview\s+src=\{photoUrl\}/
  );

  assert.match(
    history,
    /pagePhotoUrl=\{[\s\S]*?matchingRequestPreview\?\.pictureUrl/
  );

  assert.match(history, /pageName=\{\s*matchingRequestPreview\?\.name/);

  assert.match(
    link,
    /location\.section === 'productRequests' \? \(\s*<TableImagePreview/
  );

  assert.match(api, /adminApiRoutes\.productRequests\.details\(id\)/);

  const tooltip = await source(
    '../../../../../packages/ui/src/overlays/InfoTooltip/InfoTooltip.tsx'
  );

  assert.match(
    tooltip,
    /availableAbove > availableBelow && \(scrollable \|\| availableBelow < 230\)/
  );
});

//===================================================================

test('product activity uses the section-first filter and protected product page preview', async () => {
  const [drawer, activity, pageLink] = await Promise.all([
    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivityFiltersDrawer.tsx'
    ),

    source('./ActivityHistory.tsx'),

    source(
      '../../../../../packages/ui/src/cabinet/ActivityHistory/ActivitySectionLink.tsx'
    ),
  ]);

  assert.doesNotMatch(drawer, /disabled=\{productScoped\}/);

  assert.match(
    drawer,
    /id="admin-audit-action-filter"[\s\S]*?disabled=\{!clientScoped && !filters\.section\}/
  );

  assert.doesNotMatch(activity, /section:\s*'products' as const/);
  assert.match(activity, /getAdminProductDisplayImage\(product\)/);

  assert.match(
    pageLink,
    /location\.section === 'products'\s*\|\|[\s\S]*?<TableImagePreview\s+src=\{photoUrl\}/
  );
});
