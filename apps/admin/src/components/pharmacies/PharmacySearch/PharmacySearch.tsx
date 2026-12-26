'use client';

import { useMemo } from 'react';
import { Building2, Search } from 'lucide-react';

import { formatPharmacyLocation } from '@e-pharmacy/utils';
import type { AdminPharmacyOption } from '@e-pharmacy/types/admin';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { formatInitials } from '@e-pharmacy/ui/data-display';

import { getAdminPharmacyOptions } from '@/lib/api/browser/admin-pharmacy-registry.api';
import { getAdminPharmacyOwnerLinkedPharmacyOptions } from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  ADMIN_ENTITY_SEARCH_PAGE_SIZE,
  useAdminEntitySearch,
  type AdminEntitySearchSource,
} from '@/lib/search/use-admin-entity-search';

//===================================================================

type PharmacySearchProps = Readonly<{
  value: string;
  ownerId?: string;
  ownerScoped?: boolean;
  label?: string;
  statisticsScope?: boolean;
  disabled?: boolean;
  onChange: (pharmacyId: string) => void;

  loadOptions?: (
    query: string,
    signal: AbortSignal,
    page?: number
  ) => Promise<readonly AdminPharmacyOption[]>;

  loadSelectedOption?: (
    pharmacyId: string,
    signal: AbortSignal
  ) => Promise<readonly AdminPharmacyOption[]>;

  id?: string;
}>;

//===================================================================

function sanitizeSearch(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
}

//===================================================================

function toOption(
  pharmacy: AdminPharmacyOption
): SearchableSelectOption<string> {
  const name = pharmacy.name?.trim() || `Pharmacy #${pharmacy.id}`;

  return {
    value: pharmacy.id,
    label: name,

    leading: (
      <TableImagePreview
        src={pharmacy.imageUrl}
        alt={`${name} photo`}
        fallback={formatInitials(name, 'P')}
        size={30}
      />
    ),

    searchText: [
      pharmacy.id,
      pharmacy.email,
      pharmacy.phone,
      formatPharmacyLocation(pharmacy.location),
    ]
      .filter(Boolean)
      .join(' '),
  };
}

//===================================================================

export function PharmacySearch({
  value,
  ownerId,
  ownerScoped = false,
  label = 'Pharmacy search',
  statisticsScope = false,
  disabled = false,
  onChange,
  loadOptions,
  loadSelectedOption,
  id = 'pharmacy-registry-search',
}: PharmacySearchProps) {
  const isDisabled = disabled || (ownerScoped && !ownerId);

  const source = useMemo<AdminEntitySearchSource<AdminPharmacyOption>>(
    () => ({
      loadPage: async (query, signal, page) => {
        const params = {
          ...(query ? { search: query } : {}),
          page,
          limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE,
        };

        if (ownerScoped)
          return ownerId
            ? (
                await getAdminPharmacyOwnerLinkedPharmacyOptions(
                  ownerId,
                  params,
                  { signal }
                )
              ).items
            : [];

        if (loadOptions) return loadOptions(query, signal, page);

        return (
          await getAdminPharmacyOptions({ ...params, ownerId }, { signal })
        ).items;
      },

      loadSelected: async (id, signal) => {
        const params = { pharmacyId: id, limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE };

        if (ownerScoped)
          return ownerId
            ? (
                await getAdminPharmacyOwnerLinkedPharmacyOptions(
                  ownerId,
                  params,
                  { signal }
                )
              ).items
            : [];

        if (loadSelectedOption) return loadSelectedOption(id, signal);
        if (loadOptions) return loadOptions(id, signal);

        return (
          await getAdminPharmacyOptions({ ...params, ownerId }, { signal })
        ).items;
      },
    }),
    [loadOptions, loadSelectedOption, ownerId, ownerScoped]
  );

  const search = useAdminEntitySearch({
    source,
    value,
    disabled: isDisabled,
  });

  const options = search.items.map(toOption);

  if (!search.query.trim()) {
    if (value && !options.some((option) => option.value === value)) {
      if (search.selectedItem) options.unshift(toOption(search.selectedItem));
      else if (search.selectionFailed || search.selectionMissing)
        options.unshift({
          value,
          label: 'Selected pharmacy unavailable',
          disabled: true,
        });
    }

    options.unshift({ value: '', label: 'All pharmacies' });
  }

  return (
    <SearchableSelect
      id={id}
      label={label}
      labelAccessory={
        <InfoTooltip
          label={`${label} help`}
          title={label}
          icon={<Building2 size={20} aria-hidden="true" />}
          escapeOverflow
          preferTopLayer
          scrollable
          items={[
            {
              title: 'Search fields',
              description:
                'Find a pharmacy by ID, name, email, phone, street address, settlement, or region.',
              icon: <Search size={17} aria-hidden="true" />,
            },

            ...(statisticsScope
              ? [
                  {
                    title: 'Statistics scope',
                    description:
                      'All pharmacies combines successful sales across this owner’s pharmacies. Select one pharmacy to review its sales only.',
                    icon: <Building2 size={17} aria-hidden="true" />,
                  },
                ]
              : []),
          ]}
        />
      }
      value={value}
      options={options}
      placeholder="Name, ID, email, phone, or address"
      emptyMessage="No pharmacies found"
      loadingMessage="Loading pharmacies..."
      selectedFallbackLabel="Selected pharmacy"
      isActive={Boolean(value)}
      isOptionsLoading={search.isOptionsLoading}
      filterOptions={false}
      disabled={isDisabled}
      maxLength={120}
      sanitizeQuery={sanitizeSearch}
      hasMoreOptions={search.hasMoreOptions}
      isLoadingMore={search.isLoadingMore}
      loadMoreError={
        search.failedFirstPage
          ? 'Suggestions are temporarily unavailable.'
          : search.suggestionsFailed
            ? 'Could not load more pharmacies.'
            : search.selectionFailed
              ? 'Could not load the selected pharmacy.'
              : undefined
      }
      loadMoreErrorVariant="notice"
      onRetryOptions={search.retry}
      onLoadMore={search.loadMore}
      onQueryChange={search.updateQuery}
      onChange={(nextValue) => {
        if (search.choose(nextValue)) onChange(nextValue);
      }}
    />
  );
}

export default PharmacySearch;
