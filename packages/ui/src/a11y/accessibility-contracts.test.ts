import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

//===================================================================

async function readSource(path: string) {
  return readFile(new URL(path, import.meta.url), 'utf8');
}

//===================================================================

test('modal foundation requires a real accessible name', async () => {
  const source = await readSource('../overlays/ModalBase/ModalBase.tsx');

  assert.match(source, /labelledBy: string/);
  assert.match(source, /ariaLabel: string/);
  assert.doesNotMatch(source, /fallbackTitleId/);
});

//===================================================================

test('working hours are exposed as a labelled field group', async () => {
  const source = await readSource(
    '../profile/WorkingHoursInput/WorkingHoursInput.tsx'
  );

  assert.match(source, /<fieldset/);
  assert.match(source, /<legend/);
  assert.match(source, /opening time/);
  assert.match(source, /closing time/);
});

//===================================================================

test('data table preserves consumer order and alignment classes are truthful', async () => {
  const component = await readSource('../data-display/DataTable/DataTable.tsx');

  const styles = await readSource(
    '../data-display/DataTable/DataTable.module.css'
  );

  assert.doesNotMatch(component, /newestFirst|getSortDateValue/);
  assert.match(component, /skeletonRows\s*=\s*0/);
  assert.match(component, /isLoading\s*&&\s*skeletonRows\s*>\s*0/);
  assert.match(component, /aria-hidden="true"/);
  assert.match(component, /role="status"/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(styles, /\.alignRight\s*\{[\s\S]*?text-align:\s*right/);
  assert.match(styles, /\.alignCenter\s*\{[\s\S]*?text-align:\s*center/);
});

//===================================================================

test('overlay foundation coordinates stacked dialogs through one UI-owned manager', async () => {
  const manager = await readSource('../internal/overlay/overlay-manager.ts');
  const modal = await readSource('../overlays/ModalBase/ModalBase.tsx');

  assert.match(manager, /const overlayStack: OverlayEntry\[\]/);
  assert.match(manager, /getTopOverlay/);
  assert.match(manager, /event\.defaultPrevented/);

  assert.match(
    manager,
    /document\.addEventListener\('keydown', handleDocumentKeyDown\)/
  );

  assert.doesNotMatch(manager, /handleDocumentKeyDown, true/);
  assert.match(manager, /window\.cancelAnimationFrame/);
  assert.match(modal, /useOverlayLayer/);
  assert.match(modal, /useBackdropPointer/);
});

//===================================================================

test('date filter uses business calendar dates and synchronizes draft state', async () => {
  const source = await readSource('../forms/DateFilter/DateFilter.tsx');

  assert.match(source, /getBusinessCalendarDate/);
  assert.match(source, /const valueFrom = value\.from/);
  assert.match(source, /const valueTo = value\.to/);
  assert.match(source, /setDraftValue\(\{ from: valueFrom, to: valueTo \}\)/);
  assert.match(source, /\[valueFrom, valueTo\]/);
  assert.doesNotMatch(source, /type=\"date\"/);
  assert.match(source, /role=\"dialog\"/);
  assert.match(source, /role=\"grid\"/);
  assert.doesNotMatch(source, /toISOString\(\)\.slice\(0, 10\)/);
  assert.doesNotMatch(source, /aria-describedby=\{applyButtonId\}/);
});

//===================================================================

test('select foundations expose safe option ids and complete navigation keys', async () => {
  const select = await readSource('../forms/SelectField/SelectField.tsx');

  const searchable = await readSource(
    '../forms/SearchableSelect/SearchableSelect.tsx'
  );

  assert.match(searchable, /loadMoreErrorVariant = 'notice'/);
  assert.match(searchable, /loadMoreErrorText\} role="alert"/);
  assert.match(searchable, /onClick=\{onRetryOptions \?\? onLoadMore\}/);
  assert.match(searchable, /const isLocalPaging = !onLoadMore/);
  assert.match(searchable, /pageSize = 50/);

  for (const source of [select, searchable]) {
    assert.match(source, /option-\$\{index\}/);
    assert.match(source, /ArrowDown/);
    assert.match(source, /ArrowUp/);
    assert.match(source, /Home/);
    assert.match(source, /End/);
    assert.match(source, /scrollIntoView/);
    assert.match(source, /aria-activedescendant/);
  }
});

//===================================================================

test('document upload delegates file rules to validation and exposes a labelled input', async () => {
  const source = await readSource('../forms/DocumentUpload/DocumentUpload.tsx');

  assert.match(source, /validateSelection/);
  assert.match(source, /<label className=\{css\.label\} htmlFor=\{id\}>/);
  assert.match(source, /required=\{required\}/);
  assert.match(source, /aria-errormessage/);
  assert.match(source, /file\.file \|\| onDownloadFile/);
  assert.match(source, /file\.dataUrl \|\| file\.file/);
  assert.match(source, /downloadDocumentSource\(source, file.name\)/);
  assert.doesNotMatch(source, /type DocumentUploadFile/);
});

//===================================================================

test('status pages have one image API and truthful image semantics', async () => {
  const layout = await readSource(
    '../status-pages/StatusPageLayout/StatusPageLayout.tsx'
  );

  const errorPage = await readSource('../status-pages/ErrorPage/ErrorPage.tsx');

  const notFoundPage = await readSource(
    '../status-pages/NotFoundPage/NotFoundPage.tsx'
  );

  for (const source of [layout, errorPage, notFoundPage]) {
    assert.doesNotMatch(source, /imageSrc/);
    assert.doesNotMatch(source, /(error|not-found|status-page)-title/);
  }

  assert.match(layout, /imageIsDecorative/);
  assert.match(layout, /aria-hidden=\{imageIsDecorative \|\| undefined\}/);
  assert.match(layout, /alt=\{image\.alt \?\? ''\}/);
  assert.match(layout, /StatusPageLayoutLandmark = 'none' \| 'main'/);
  assert.match(layout, /landmark = 'none'/);
  assert.match(layout, /const Root = landmark === 'main' \? 'main' : 'div'/);
  assert.match(errorPage, /landmark\?: StatusPageLayoutLandmark/);
  assert.match(notFoundPage, /landmark\?: StatusPageLayoutLandmark/);
});

//===================================================================

test('sales chart provides keyboard navigation, values, summary, and a data table', async () => {
  const source = await readSource(
    '../charts/SalesValueChart/SalesValueChart.tsx'
  );

  assert.doesNotMatch(source, /role="img"/);
  assert.match(source, /role="group"/);
  assert.match(source, /ArrowLeft/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /getPointAriaLabel/);
  assert.match(source, /<table/);
  assert.match(source, /<caption\b[^>]*>\{title\}<\/caption>/);
  assert.match(source, /View sales data table/);
});

//===================================================================

test('public UI folders contain implementations rather than legacy forwarding barrels', async () => {
  const entrypoints = await Promise.all([
    readSource('../cabinet/index.ts'),
    readSource('../data-display/index.ts'),
    readSource('../forms/index.ts'),
    readSource('../media/index.ts'),
    readSource('../navigation/index.ts'),
    readSource('../overlays/index.ts'),
    readSource('../primitives/index.ts'),
  ]);

  for (const source of entrypoints) {
    assert.doesNotMatch(source, /export \* from '\.\.\//);
  }
});

//===================================================================

test('icon controls share one accessible IconButton primitive', async () => {
  const iconButton = await readSource(
    '../primitives/IconButton/IconButton.tsx'
  );

  const closeButton = await readSource(
    '../primitives/CloseIconButton/CloseIconButton.tsx'
  );

  const burgerButton = await readSource(
    '../cabinet/BurgerButton/BurgerButton.tsx'
  );

  assert.match(iconButton, /label: string/);
  assert.match(iconButton, /aria-label=\{label\}/);
  assert.match(closeButton, /<IconButton/);
  assert.match(burgerButton, /<IconButton/);

  const copyButton = await readSource(
    '../primitives/CopyButton/CopyButton.tsx'
  );

  const copyEntry = await readSource('../primitives/CopyButton/index.ts');

  assert.match(copyButton, /<IconButton/);
  assert.match(copyButton, /label=\{label\}/);
  assert.match(copyEntry, /from '\.\/CopyButton'/);
});

//===================================================================

test('component names and physical placement describe their actual responsibility', async () => {
  const primitives = await readSource('../primitives/index.ts');
  const navigation = await readSource('../navigation/index.ts');
  const forms = await readSource('../forms/index.ts');

  const pharmacyWorkingHours = await readSource(
    '../profile/WorkingHoursInput/WorkingHoursInput.tsx'
  );

  assert.doesNotMatch(primitives, /LinkButton|ButtonLink/);
  assert.match(navigation, /LinkButton/);
  assert.match(forms, /MarkdownTextarea/);
  assert.doesNotMatch(forms, /TextEditor|WorkingHoursInput/);
  assert.match(pharmacyWorkingHours, /parseWorkingHoursValue/);
});

//===================================================================

test('shared confirmation modal wraps long names without truncating the accessible title', async () => {
  const source = await readSource(
    '../overlays/ConfirmationModal/ConfirmationModal.tsx'
  );

  const styles = await readSource(
    '../overlays/ConfirmationModal/ConfirmationModal.module.css'
  );

  const dictionary = await readSource(
    '../cabinet/SettingsDictionary/SettingsDictionaryPage.tsx'
  );

  assert.match(styles, /\.title\s*\{[^}]*overflow-wrap:\s*anywhere/);

  assert.match(
    source,
    /dialogClassName=\{clsx\(css\.confirmationDialog, dialogClassName\)\}/
  );

  assert.match(styles, /--modal-max-height:\s*calc\(100dvh - 40px\)/);
  assert.match(styles, /--modal-overflow:\s*auto/);

  assert.match(
    source,
    /<h2 className=\{css.title\} id=\{titleId\}>[\s\S]*?\{title\}/
  );

  assert.match(dictionary, /title=\{`Delete “\$\{deleteItem.name\}”\?`\}/);
});

//===================================================================

test('shared dictionary distinguishes failed searches from empty results and loading from stale rows', async () => {
  const source = await readSource(
    '../cabinet/SettingsDictionary/SettingsDictionaryPage.tsx'
  );

  assert.match(source, /settledListKey !== listRequestKey/);
  assert.match(source, /setSettledListKey\(listRequestKey\)/);
  assert.match(source, /visibleListError = isLoading \? null : listError/);
  assert.match(source, /isLoading=\{isLoading\}/);

  assert.match(
    source,
    /shown=\{isLoading \|\| visibleListError \? 0 : items\.length\}/
  );

  assert.match(source, /loadMoreError=\{currentSuggestionResult\?\.error\}/);
  assert.match(source, /onRetryOptions=\{\(\) =>\s*setSuggestionRetryVersion/);

  assert.match(
    source,
    /suggestionResult\.retryVersion === suggestionRetryVersion/
  );

  assert.match(source, /controller\.abort\(\)/);
});

//===================================================================

test('public website link shares the supported info button variant and styles', async () => {
  const button = await readSource('../primitives/Button/Button.tsx');
  const styles = await readSource('../primitives/Button/Button.module.css');
  const link = await readSource('../navigation/LinkButton/LinkButton.tsx');
  const websiteLink = await readSource('../profile/ProductWebsiteLink.tsx');

  assert.match(button, /export type ButtonVariant =[^;]*'info'/);
  assert.match(styles, /\.info\s*\{/);
  assert.match(link, /variant\?: ButtonVariant/);
  assert.match(link, /css\[variant\]/);
  assert.match(websiteLink, /variant="info"/);
});

//===================================================================

test('product publication badge is neutral, active-only and supports stacked and inline layouts', async () => {
  const [component, styles] = await Promise.all([
    readSource('../statistics/ProductStatusBadges/ProductStatusBadges.tsx'),

    readSource(
      '../statistics/ProductStatusBadges/ProductStatusBadges.module.css'
    ),
  ]);

  assert.match(
    component,
    /status === 'active' && hasUnpublishedChanges === true/
  );

  assert.match(
    component,
    /<StatusBadge label="Unpublished changes" tone="neutral"/
  );

  assert.match(component, /layout\?: 'stacked' \| 'inline'/);
  assert.match(component, /layout === 'inline' \? css\.inline : css\.stacked/);
  assert.match(styles, /\.stacked\s*\{[\s\S]*flex-direction: column/);
  assert.match(styles, /\.inline\s*\{[\s\S]*flex-wrap: wrap/);
  assert.match(styles, /white-space: normal/);
});

//===================================================================

test('phone inputs normalize the complete value before length validation', async () => {
  const phone = await readSource('../forms/PhoneInput/PhoneInput.tsx');

  const control = await readSource(
    '../forms/FormFieldLayout/FieldControls.tsx'
  );

  assert.match(phone, /normalizeValue=\{normalizePhoneInput\}/);

  assert.match(
    control,
    /maxLength=\{normalizeValue \? undefined : maxLength\}/
  );

  assert.match(
    control,
    /normalizeValue\(event.currentTarget.value\)[\s\S]*onChange\(event\)/
  );
});

//===================================================================

test('shared client registry truncates only display addresses after 50 characters', async () => {
  const table = await readSource(
    '../cabinet/ClientRegistryTable/ClientRegistryTable.tsx'
  );

  assert.match(table, /characters.length > 50/);
  assert.match(table, /title=\{client.address\}/);
  assert.match(table, /characters.slice\(0, 50\).join\(''\)/);
});

//===================================================================

test('order drawer shares labelled controls, real panel ID and clearing applied dates', async () => {
  const modal = await readSource('../overlays/ModalBase/ModalBase.tsx');
  const drawer = await readSource('../overlays/FilterDrawer/FilterDrawer.tsx');

  const order = await readSource(
    '../overlays/OrderFiltersDrawer/OrderFiltersDrawer.tsx'
  );

  const date = await readSource('../forms/DateFilter/DateFilter.tsx');

  assert.match(modal, /id=\{id\}[\s\S]*role="dialog"/);
  assert.match(drawer, /<ModalBase\s+id=\{id\}/);
  assert.match(drawer, /disabled=\{resetDisabled\}/);

  assert.match(
    order,
    /label="Order date"[\s\S]*label="Delivery method"[\s\S]*label="Payment method"[\s\S]*label="Order status"[\s\S]*label="Created by"/
  );

  assert.match(order, /availableDates=\{availableDates\}/);
  assert.match(order, /key=\{dateContextKey\}/);
  assert.match(order, /minDate=\{availableDates\[0\]\}/);
  assert.match(order, /maxDate=\{availableDates.at\(-1\)\}/);
  assert.match(order, /\ballowEmptyApply\b/);
  assert.match(order, /disabled=\{isNavigating\}/);
  assert.match(date, /allowEmptyApply = false/);
  assert.match(date, /allowEmptyApply && !hasAnyDate/);
  assert.match(date, /areDatesEqual\(currentValue, value\)/);
});

//===================================================================

test('floating help keeps hover and keyboard access and escapes clipped containers', async () => {
  const tooltip = await readSource('../overlays/InfoTooltip/InfoTooltip.tsx');

  const styles = await readSource(
    '../overlays/InfoTooltip/InfoTooltip.module.css'
  );

  const metrics = await readSource(
    '../overlays/OrderMetricsTooltip/OrderMetricsTooltip.tsx'
  );

  assert.match(metrics, /escapeOverflow/);
  assert.match(metrics, /preferTopLayer=\{preferTopLayer\}/);
  assert.match(tooltip, /onPointerEnter=\{showFloatingTooltip\}/);
  assert.match(tooltip, /onMouseEnter=\{showFloatingTooltip\}/);
  assert.match(tooltip, /onMouseLeave=\{hideFloatingTooltip\}/);

  // Ordinary tooltips open on focus; scrollable help can be pinned by clicking
  // its native button (including keyboard activation).
  assert.match(
    tooltip,
    /onFocus=\{scrollable \? undefined : showFloatingTooltip\}/
  );

  assert.match(
    tooltip,
    /onFocusCapture=\{scrollable \? undefined : showFloatingTooltip\}/
  );

  assert.match(tooltip, /aria-label=\{label\}/);

  assert.match(
    tooltip,
    /onClick=\{\(\) => \{[\s\S]*?showFloatingTooltip\(\);\s*setIsPinned\(true\)/
  );

  assert.match(tooltip, /createPortal\(tooltipContent, document\.body\)/);

  // Native top-layer popovers are opt-in; unsupported browsers retain the
  // portal because showPopover is feature-detected.
  assert.match(
    tooltip,
    /popover=\{escapeOverflow && preferTopLayer \? 'manual' : undefined\}/
  );

  assert.match(tooltip, /typeof tooltip\.showPopover !== 'function'/);
  assert.match(tooltip, /tooltip\.showPopover\(\)/);

  assert.match(
    styles,
    /\.floatingTooltipTopLayer\[popover\]:not\(:popover-open\)\s*\{[^}]*display: none;/
  );
});

//===================================================================

test('reason modal provides required input, request error feedback and guarded confirmation', async () => {
  const source = await readSource('../overlays/ReasonModal/ReasonModal.tsx');

  assert.match(
    source,
    /<CommentInput[\s\S]*?\brequired\b[\s\S]*?value=\{value\}/
  );

  assert.match(
    source,
    /requestError \? \([\s\S]*?role="alert"[\s\S]*?\{requestError\}/
  );

  assert.match(
    source,
    /disabled=\{confirmDisabled \|\| Boolean\(error\) \|\| isLoading\}/
  );

  assert.match(source, /onClick=\{onConfirm\}/);
  assert.match(source, /onClick=\{handleCancel\}/);
});
