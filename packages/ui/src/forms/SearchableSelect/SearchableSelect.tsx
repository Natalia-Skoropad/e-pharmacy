'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import clsx from 'clsx';

import {
  Check,
  ChevronDown,
  Info,
  LoaderCircle,
  RotateCcw,
  Search,
} from 'lucide-react';

import { useOutsidePointerDown } from '@e-pharmacy/hooks/dom';

import { useListboxNavigation } from '../../internal/listbox/useListboxNavigation';

import css from './SearchableSelect.module.css';

//===================================================================

export type SearchableSelectOption<TValue extends string = string> = Readonly<{
  value: TValue;
  label: string;
  leading?: ReactNode;
  searchText?: string;
  disabled?: boolean;
}>;

export type SearchableSelectProps<TValue extends string = string> = Readonly<{
  id?: string;
  label: string;
  labelAccessory?: ReactNode;
  value: TValue;
  options: readonly SearchableSelectOption<TValue>[];
  placeholder?: string;
  emptyMessage?: string;
  loadingMessage?: string;
  selectedFallbackLabel?: string;
  isActive?: boolean;
  isLoading?: boolean;
  isOptionsLoading?: boolean;
  filterOptions?: boolean;
  disabled?: boolean;
  error?: string;
  describedBy?: string;
  maxLength?: number;
  sanitizeQuery?: (value: string) => string;
  onQueryChange?: (value: string) => void;
  onOpenChange?: (isOpen: boolean) => void;
  hasMoreOptions?: boolean;
  isLoadingMore?: boolean;
  loadMoreError?: string;
  loadMoreErrorVariant?: 'default' | 'notice';
  onLoadMore?: () => void;
  onRetryOptions?: () => void;
  pageSize?: number;
  onChange: (value: TValue) => void;
}>;

//===================================================================

function SearchableSelect<TValue extends string = string>({
  id,
  label,
  labelAccessory,
  value,
  options,
  placeholder = 'Search option',
  emptyMessage = 'No options found',
  loadingMessage = 'Loading options...',
  selectedFallbackLabel,
  isActive = false,
  isLoading = false,
  isOptionsLoading = false,
  filterOptions = true,
  disabled = false,
  error,
  describedBy,
  maxLength = 80,
  sanitizeQuery,
  onQueryChange,
  onOpenChange,
  hasMoreOptions = false,
  isLoadingMore = false,
  loadMoreError,
  loadMoreErrorVariant = 'notice',
  onLoadMore,
  onRetryOptions,
  pageSize = 50,
  onChange,
}: SearchableSelectProps<TValue>) {
  const generatedId = useId();
  const inputId = id ?? `searchable-select-${generatedId}`;
  const listboxId = `${inputId}-listbox`;
  const errorId = error ? `${inputId}-error` : undefined;

  const ariaDescribedBy =
    [describedBy, errorId].filter(Boolean).join(' ') || undefined;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');

  const localPageSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.min(50, Math.floor(pageSize)))
    : 50;

  const [visibleLimit, setVisibleLimit] = useState(localPageSize);

  useEffect(() => {
    setVisibleLimit(localPageSize);
  }, [localPageSize]);

  const selectedOption = options.find((option) => option.value === value);
  const isSelectionLoading = !isOpen && (isLoading || isOptionsLoading);

  const inputValue = isSelectionLoading
    ? ''
    : isOpen
      ? query
      : (selectedOption?.label ?? (value ? (selectedFallbackLabel ?? '') : ''));

  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();

    if (!normalizedQuery || !filterOptions) return options;

    return options.filter((option) =>
      `${option.label} ${option.searchText ?? ''}`
        .toLocaleLowerCase()
        .includes(normalizedQuery)
    );
  }, [filterOptions, options, query]);

  // Local lists render progressively (50 DOM options by default).
  // Remote lists delegate pagination to the caller so no fetched page is hidden.
  const isLocalPaging = !onLoadMore;

  const visibleOptions = isLocalPaging
    ? filteredOptions.slice(0, visibleLimit)
    : filteredOptions;

  const hasMoreLocal = isLocalPaging && visibleLimit < filteredOptions.length;
  const canLoadMore = hasMoreOptions || hasMoreLocal;

  const loadNextPage = () => {
    if (hasMoreLocal) setVisibleLimit((current) => current + localPageSize);
    else if (hasMoreOptions) onLoadMore?.();
  };

  const isOptionDisabled = useCallback(
    (index: number) => Boolean(visibleOptions[index]?.disabled),
    [visibleOptions]
  );

  const {
    activeIndex,
    moveActiveIndex,
    moveToStart,
    moveToEnd,
    resetActiveIndex,
    setActiveIndex,
  } = useListboxNavigation(visibleOptions.length, 0, isOptionDisabled);

  const activeOption =
    activeIndex >= 0 ? visibleOptions[activeIndex] : undefined;

  const activeOptionId =
    isOpen && activeIndex >= 0
      ? `${listboxId}-option-${activeIndex}`
      : undefined;

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;

    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  useOutsidePointerDown({
    refs: [rootRef],
    enabled: isOpen,

    onOutside: () => {
      setIsOpen(false);
      onOpenChange?.(false);
      setQuery('');
      onQueryChange?.('');
    },
  });

  const closeSelect = () => {
    setIsOpen(false);
    onOpenChange?.(false);
    setQuery('');
    onQueryChange?.('');
  };

  const openSelect = () => {
    if (disabled || isLoading) return;

    setIsOpen(true);
    onOpenChange?.(true);
    setQuery('');
    onQueryChange?.('');
    resetActiveIndex(0);
  };

  const handleSelect = (option: SearchableSelectOption<TValue> | undefined) => {
    if (!option || option.disabled || disabled || isLoading || isOptionsLoading)
      return;

    onChange(option.value);
    closeSelect();
    inputRef.current?.focus();
  };

  const handleInputChange = (nextQuery: string) => {
    if (disabled || isLoading) return;

    const sanitizedQuery = sanitizeQuery ? sanitizeQuery(nextQuery) : nextQuery;
    const normalizedQuery = sanitizedQuery.slice(0, maxLength);

    setQuery(normalizedQuery);
    setVisibleLimit(localPageSize);
    onQueryChange?.(normalizedQuery);
    resetActiveIndex(0);
    setIsOpen(true);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled || isLoading) return;

    if (
      event.key === 'ArrowDown' &&
      isOpen &&
      activeIndex >= visibleOptions.length - 2 &&
      canLoadMore &&
      !isLoadingMore &&
      !isOptionsLoading
    ) {
      loadNextPage();
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) openSelect();
      else moveActiveIndex(event.key === 'ArrowDown' ? 1 : -1);

      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      if (!isOpen) return;

      event.preventDefault();

      if (event.key === 'Home') moveToStart();
      else moveToEnd();

      return;
    }

    if (event.key === 'Enter' && isOpen) {
      event.preventDefault();
      handleSelect(activeOption);
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closeSelect();
    }
  };

  return (
    <div className={css.field} ref={rootRef}>
      <span className={css.labelRow}>
        <label className={css.label} htmlFor={inputId}>
          {label}
        </label>
        {labelAccessory}
      </span>

      <div className={css.selectRoot}>
        <div
          className={clsx(
            css.combobox,
            isOpen && css.comboboxOpen,
            isActive && css.comboboxActive,
            error && css.comboboxError,
            (disabled || isLoading) && css.comboboxDisabled
          )}
        >
          {isLoading || isOptionsLoading ? (
            <span
              className={css.loadingIndicator}
              role="status"
              aria-label={loadingMessage}
            >
              <LoaderCircle
                className={css.spinner}
                size={18}
                aria-hidden="true"
              />
            </span>
          ) : !isOpen && selectedOption?.leading ? (
            <span className={css.selectedLeading}>
              {selectedOption.leading}
            </span>
          ) : (
            <Search className={css.searchIcon} size={18} aria-hidden="true" />
          )}

          <input
            id={inputId}
            ref={inputRef}
            className={css.input}
            type="text"
            role="combobox"
            value={inputValue}
            placeholder={isSelectionLoading ? '' : placeholder}
            autoComplete="off"
            maxLength={maxLength}
            disabled={disabled || isLoading}
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={isOpen ? listboxId : undefined}
            aria-haspopup="listbox"
            aria-activedescendant={activeOptionId}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={ariaDescribedBy}
            onFocus={openSelect}
            onChange={(event) => handleInputChange(event.target.value)}
            onKeyDown={handleKeyDown}
          />

          <button
            className={css.toggleButton}
            type="button"
            disabled={disabled || isLoading}
            aria-label={isOpen ? 'Close options' : 'Open options'}
            aria-expanded={isOpen}
            aria-controls={isOpen ? listboxId : undefined}
            onClick={() => {
              if (isOpen) closeSelect();
              else openSelect();

              inputRef.current?.focus();
            }}
          >
            <ChevronDown
              className={clsx(css.chevron, isOpen && css.chevronOpen)}
              size={18}
              aria-hidden="true"
            />
          </button>
        </div>

        {error ? (
          <p className={css.error} id={errorId}>
            {error}
          </p>
        ) : null}

        {isOpen ? (
          <ul
            onScroll={(event) => {
              const element = event.currentTarget;
              if (
                canLoadMore &&
                !loadMoreError &&
                !isLoadingMore &&
                !isOptionsLoading &&
                element.scrollTop + element.clientHeight >=
                  element.scrollHeight - 60
              ) {
                loadNextPage();
              }
            }}
            className={css.options}
            id={listboxId}
            role="listbox"
            aria-label={label}
          >
            {isOptionsLoading ? (
              <li className={css.empty} role="status">
                {loadingMessage}
              </li>
            ) : visibleOptions.length ? (
              visibleOptions.map((option, index) => {
                const isSelected = option.value === value;
                const isOptionActive = index === activeIndex;

                return (
                  <li
                    ref={(element) => {
                      optionRefs.current[index] = element;
                    }}
                    className={clsx(
                      css.option,
                      option.leading && css.optionWithLeading,
                      isOptionActive && css.optionActive,
                      isSelected && css.optionSelected,
                      option.disabled && css.optionDisabled
                    )}
                    id={`${listboxId}-option-${index}`}
                    key={`${option.value}-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    onMouseEnter={() => {
                      if (!option.disabled) setActiveIndex(index);
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleSelect(option)}
                  >
                    {option.leading ? (
                      <span className={css.optionLeading}>
                        {option.leading}
                      </span>
                    ) : null}
                    <span className={css.optionLabel}>{option.label}</span>
                    {isSelected ? (
                      <Check
                        className={css.checkIcon}
                        size={16}
                        aria-hidden="true"
                      />
                    ) : null}
                  </li>
                );
              })
            ) : loadMoreError ? null : (
              <li className={css.empty} role="status">
                {emptyMessage}
              </li>
            )}
            {isLoadingMore ? (
              <li className={css.loadMore} role="status" aria-live="polite">
                <LoaderCircle
                  className={css.spinner}
                  size={16}
                  aria-hidden="true"
                />
                Loading more…
              </li>
            ) : loadMoreError ? (
              <li
                className={clsx(
                  css.loadMore,
                  loadMoreErrorVariant === 'notice' && css.loadMoreErrorNotice
                )}
                role="presentation"
              >
                {loadMoreErrorVariant === 'notice' ? (
                  <Info
                    size={17}
                    className={css.loadMoreErrorIcon}
                    aria-hidden="true"
                  />
                ) : null}
                <span className={css.loadMoreErrorText} role="alert">
                  {loadMoreError}
                </span>
                <button
                  type="button"
                  className={css.retryButton}
                  onClick={onRetryOptions ?? onLoadMore}
                >
                  <RotateCcw size={16} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export default SearchableSelect;
export { SearchableSelect };
