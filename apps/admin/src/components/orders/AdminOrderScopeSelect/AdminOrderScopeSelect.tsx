'use client';

import { useEffect, useState } from 'react';
import { ShoppingBag } from 'lucide-react';

import { useDebouncedValue } from '@e-pharmacy/hooks/timing';
import type { AdminOrderOption } from '@e-pharmacy/types/admin';

import { formatInitials } from '@e-pharmacy/ui/data-display';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';

import { getAdminOrderOptions } from '@/lib/api/browser/admin-orders.api';

import {
  loadAdminOrderScopeOptionPage,
  mergeAdminOrderOptionPage,
  sanitizeAdminOrderOptionSearch,
  type AdminOrderScopeOptionContext,
  type AdminOrderScopeSelectorKind,
} from '@/lib/orders/admin-order-scope-options';

import { getAdminOrderScopePresentation } from './admin-order-scope-presentation';

import css from './AdminOrderScopeSelect.module.css';

//===================================================================

type Props = Readonly<{
  kind: AdminOrderScopeSelectorKind;
  productScoped?: boolean;
  clientScoped?: boolean;
  context: AdminOrderScopeOptionContext | null;
  value: string;
  legacyOrderNumber?: string;
  maySearchProfile: boolean;
  isNavigating?: boolean;
  onChange: (value: string) => void;
}>;

//===================================================================

type PageRequest = Readonly<{ search: string; page: number; revision: number }>;

//===================================================================

type Snapshot = Readonly<{
  request: PageRequest;
  items: readonly AdminOrderOption[];
  selected: AdminOrderOption | null;
  hasMore: boolean;
  error: boolean;
}>;

//===================================================================

function toOption(
  item: AdminOrderOption,
  kind: AdminOrderScopeSelectorKind,
  fallback: string
): SearchableSelectOption {
  return {
    value: item.id,
    label: item.label,

    leading:
      kind === 'order' ? (
        <span className={css.orderSearchIcon} aria-hidden="true">
          <ShoppingBag size={16} />
        </span>
      ) : (
        <TableImagePreview
          src={item.photoUrl}
          alt={`${item.label} photo`}
          fallback={formatInitials(item.label, fallback)}
          size={30}
        />
      ),
  };
}

//===================================================================

/** All four controls use the same order-scoped, exact-restore resource.
 * Callers key this component by actor, fixed/upstream scope and selected ID. */
export function AdminOrderScopeSelect({
  kind,
  productScoped = false,
  clientScoped = false,
  context,
  value,
  legacyOrderNumber,
  maySearchProfile,
  isNavigating = false,
  onChange,
}: Props) {
  const {
    label,
    allLabel,
    plural,
    unavailableLabel,
    placeholder,
    initials,
    Icon,
    help,
  } = getAdminOrderScopePresentation(
    kind,
    maySearchProfile,
    context?.scope === 'owner',
    productScoped,
    clientScoped
  );

  // Legacy exact-number URLs are filters, not restored entity identities.
  // Never pass the number (or a synthetic UI token) as selectedId.
  const legacyLabel =
    kind === 'order' && !value && legacyOrderNumber
      ? `Order number: ${legacyOrderNumber}`
      : undefined;

  const selectValue = legacyLabel ? '__legacy_order_number__' : value;
  const disabled = context === null;

  const [request, setRequest] = useState<PageRequest>({
    search: '',
    page: 1,
    revision: 0,
  });

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const debouncedSearch = useDebouncedValue(request.search, 250);
  const ready = request.search === debouncedSearch;
  const pending = snapshot?.request !== request;

  const currentItems =
    ready && snapshot?.request.search === request.search ? snapshot.items : [];

  const isFirstLoading = !ready || (request.page === 1 && pending);
  const loadingMore = ready && request.page > 1 && pending;
  const currentError = !pending && Boolean(snapshot?.error);

  useEffect(() => {
    if (!context || !ready) return;

    const controller = new AbortController();

    void loadAdminOrderScopeOptionPage(
      context,
      value,
      request.search,
      request.page,
      controller.signal,
      getAdminOrderOptions
    ).then((result) => {
      if (controller.signal.aborted || result.kind === 'aborted') return;

      // A concurrent shrink of the list must not leave an invalid page
      // or duplicate a prior page. Start a fresh first page instead.
      if (result.kind === 'restart') {
        setRequest((current) =>
          current === request
            ? {
                search: request.search,
                page: 1,
                revision: request.revision + 1,
              }
            : current
        );

        return;
      }

      if (result.kind === 'success') {
        setSnapshot((previous) => ({
          request,

          items: mergeAdminOrderOptionPage(
            previous?.request.search === request.search ? previous.items : [],
            result.data,
            value
          ),

          selected: result.data.selected,
          hasMore: result.data.page < result.data.totalPages,
          error: false,
        }));

        return;
      }

      setSnapshot((previous) => ({
        request,

        items:
          request.page > 1 && previous?.request.search === request.search
            ? previous.items
            : [],

        // A failed request does not establish that a restored identity
        // has disappeared. Keep the last successful exact selection.
        selected: previous?.selected ?? null,
        hasMore: false,
        error: true,
      }));
    });

    return () => controller.abort();
  }, [context, ready, request, value]);

  const options: SearchableSelectOption[] = currentItems.map((item) =>
    toOption(item, kind, initials)
  );

  if (!request.search) {
    if (value && !options.some((option) => option.value === value)) {
      options.unshift(
        snapshot?.selected
          ? toOption(snapshot.selected, kind, initials)
          : { value, label: unavailableLabel, disabled: true }
      );
    }

    if (legacyLabel)
      options.unshift({
        value: selectValue,
        label: legacyLabel,
        disabled: true,
      });

    options.unshift({ value: '', label: allLabel });

    if (!disabled && !isFirstLoading && !currentError && !currentItems.length)
      options.push({
        value: '__empty__',
        label: `No ${plural} found`,
        disabled: true,
      });
  }

  const retry = () =>
    setRequest((previous) =>
      previous === request
        ? { ...request, revision: request.revision + 1 }
        : previous
    );

  return (
    <SearchableSelect
      id={`admin-orders-${kind}-search`}
      label={label}
      labelAccessory={
        <InfoTooltip
          label={`${label} help`}
          title={label}
          icon={<Icon size={20} aria-hidden="true" />}
          escapeOverflow
          preferTopLayer
          scrollable
          items={help.map(({ Icon: HelpIcon, ...item }) => ({
            ...item,
            icon: <HelpIcon size={17} aria-hidden="true" />,
          }))}
        />
      }
      value={selectValue}
      options={options}
      placeholder={disabled ? allLabel : placeholder}
      selectedFallbackLabel={
        legacyLabel ?? (value ? unavailableLabel : undefined)
      }
      emptyMessage={`No ${plural} found`}
      loadingMessage={`Loading ${plural}...`}
      isActive={Boolean(selectValue)}
      disabled={disabled || isNavigating}
      isOptionsLoading={!disabled && (isOpen ? isFirstLoading : !snapshot)}
      filterOptions={false}
      maxLength={80}
      sanitizeQuery={sanitizeAdminOrderOptionSearch}
      hasMoreOptions={
        !disabled &&
        !isNavigating &&
        ready &&
        !pending &&
        Boolean(snapshot?.hasMore)
      }
      isLoadingMore={!disabled && loadingMore}
      loadMoreError={
        currentError
          ? request.page > 1
            ? `Could not load more ${plural}.`
            : 'Suggestions are temporarily unavailable.'
          : undefined
      }
      onRetryOptions={retry}
      onLoadMore={() => {
        if (isNavigating || pending || !snapshot?.hasMore) return;

        setRequest((previous) =>
          previous === request
            ? { ...request, page: request.page + 1 }
            : previous
        );
      }}
      onOpenChange={setIsOpen}
      onQueryChange={(next) => {
        const search = next.trim();

        setRequest((previous) =>
          previous.search === search
            ? previous
            : { search, page: 1, revision: previous.revision + 1 }
        );
      }}
      onChange={(next) => {
        if (
          !isNavigating &&
          next !== '__legacy_order_number__' &&
          next !== '__empty__'
        )
          onChange(next);
      }}
    />
  );
}
