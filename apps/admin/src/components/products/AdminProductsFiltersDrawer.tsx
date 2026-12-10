'use client';

import { Star } from 'lucide-react';

import { Button } from '@e-pharmacy/ui/primitives';
import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { DateFilter, SelectField } from '@e-pharmacy/ui/forms';
import { FilterDrawer } from '@e-pharmacy/ui/overlays';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

import { ADMIN_PHARMACY_RATINGS } from '@/lib/pharmacies/admin-pharmacy';

import {
  countProductFilters,
  DEFAULT_PRODUCT_FILTERS,
  type ProductFilters,
} from '@/lib/products/admin-products-paths';

import ratingStyles from '../pharmacies/PharmaciesFiltersDrawer/PharmaciesFiltersDrawer.module.css';

//===============================================================

export function AdminProductsFiltersDrawer({
  filters,
  directory,
  categoryError,
  onCategoryRetry,
  changeFilters,
  onClose,
  scoped = false,
}: Readonly<{
  filters: ProductFilters;
  directory: readonly ProductCategoryReference[] | null;
  categoryError: boolean;
  onCategoryRetry: () => void;
  changeFilters: (filters: ProductFilters) => void;
  onClose: () => void;
  scoped?: boolean;
}>) {
  const statuses = scoped
    ? (['active', 'blocked'] as const)
    : (['new', 'active', 'blocked'] as const);

  const categoryOptions = [
    { value: '', label: 'All categories' },

    ...(directory ?? []).map((item) => ({
      value: item.slug,
      label: item.name,

      content: (
        <ProductRequestCategoryLabel name={item.name} icon={item.icon} />
      ),
    })),

    ...(filters.category &&
    !directory?.some((item) => item.slug === filters.category)
      ? [
          {
            value: filters.category,
            label: `Selected category (${filters.category})`,
          },
        ]
      : []),
  ];

  return (
    <FilterDrawer
      id="admin-products-filters"
      eyebrow="Products"
      hasActiveFilters={countProductFilters(filters) > 0}
      onClose={onClose}
      onReset={() => {
        changeFilters(DEFAULT_PRODUCT_FILTERS);
        onClose();
      }}
    >
      <DateFilter
        id="products-created-date"
        label="Created date"
        value={filters.created}
        isActive={Boolean(filters.created.from || filters.created.to)}
        applyOnSubmit
        applyLabel="Apply"
        onChange={(created) => changeFilters({ ...filters, created })}
      />

      <SelectField
        id="products-category"
        label="Product category"
        value={filters.category}
        options={categoryOptions}
        disabled={!directory}
        isActive={Boolean(filters.category)}
        onChange={(category) => changeFilters({ ...filters, category })}
      />

      {categoryError ? (
        <div role="alert">
          <p>Product categories could not be loaded.</p>
          <Button variant="secondary" size="sm" onClick={onCategoryRetry}>
            Try again
          </Button>
        </div>
      ) : null}

      <SelectField<ProductFilters['status']>
        id="products-status"
        label="Product status"
        value={filters.status}
        options={[
          { value: 'all', label: 'All statuses' },

          ...statuses.map((status) => ({
            value: status,
            label: PRODUCT_STATUS_PRESENTATION[status].label,

            content: <StatusBadge {...PRODUCT_STATUS_PRESENTATION[status]} />,
          })),
        ]}
        isActive={filters.status !== 'all'}
        onChange={(status) => changeFilters({ ...filters, status })}
      />

      <SelectField<ProductFilters['rating']>
        id="products-rating"
        label="Rating"
        value={filters.rating}
        options={[
          { value: 'all', label: 'All ratings' },
          ...ADMIN_PHARMACY_RATINGS.map((rating) => ({
            value: rating,
            label: rating,

            content: (
              <span className={ratingStyles.ratingOption}>
                <span className={ratingStyles.ratingIcon} aria-hidden="true">
                  <Star size={15} fill="currentColor" />
                </span>
                <span>{rating}</span>
              </span>
            ),
          })),
        ]}
        isActive={filters.rating !== 'all'}
        onChange={(rating) => changeFilters({ ...filters, rating })}
      />
    </FilterDrawer>
  );
}
