import { useMemo } from 'react';

import { TextActionButton } from '@e-pharmacy/ui/primitives';

import {
  DataTable,
  RatingSummary,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { ProductStatusBadges } from '@e-pharmacy/ui/statistics';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminProductListItem } from '@e-pharmacy/types/products';
import { formatAmount } from '@e-pharmacy/utils/money';

import { getAdminProductThumbnail } from '@/lib/products/admin-product-image';
import { buildAdminProductDetailPath } from '@/lib/products/admin-products-paths';

import css from './AdminProductsList.module.css';

//===============================================================

export function AdminProductsTable({
  items,
  loading,
  emptyMessage,
  singlePharmacy,
}: Readonly<{
  items: readonly AdminProductListItem[];
  loading: boolean;
  emptyMessage: string;
  singlePharmacy: boolean;
}>) {
  const columns = useMemo<Array<DataTableColumn<AdminProductListItem>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        width: '50px',
        render: (row) => <TableDateTime value={row.createdAt} />,
      },
      {
        key: 'photo',
        title: <TableHeaderTitle parts={['Product', 'photo']} />,
        width: '50px',

        render: (row) => (
          <TableImagePreview
            src={getAdminProductThumbnail(row)}
            alt={`${row.name} photo`}
            fallback={row.name.charAt(0)}
          />
        ),
      },
      {
        key: 'id',
        title: <TableHeaderTitle parts={['Product', 'ID']} />,
        width: '80px',

        render: (row) => (
          <TextActionButton
            className={css.breakableLink}
            href={buildAdminProductDetailPath(row.id)}
          >
            {row.id}
          </TextActionButton>
        ),
      },
      {
        key: 'article',
        title: <TableHeaderTitle parts={['Product', 'article']} />,
        width: '80px',

        render: (row) =>
          row.article ? (
            <TextActionButton
              className={css.breakableLink}
              href={buildAdminProductDetailPath(row.id)}
            >
              {row.article}
            </TextActionButton>
          ) : (
            '—'
          ),
      },
      {
        key: 'name',
        title: <TableHeaderTitle parts={['Product', 'name']} />,
        width: '130px',

        render: (row) => (
          <TextActionButton
            className={css.breakableLink}
            href={buildAdminProductDetailPath(row.id)}
          >
            {row.name}
          </TextActionButton>
        ),
      },
      {
        key: 'category',
        title: <TableHeaderTitle parts={['Product', 'category']} />,
        width: '130px',

        render: (row) => (
          <ProductRequestCategoryLabel
            name={row.category?.name}
            icon={row.category?.icon}
          />
        ),
      },
      {
        key: 'pharmaciesCount',
        title: <TableHeaderTitle parts={['Pharms', 'count']} />,
        width: '50px',
        render: (row) => row.scopeInventory.pharmaciesCount,
      },
      {
        key: 'stockQuantity',
        width: '40px',
        title: <TableHeaderTitle parts={['Stock', 'quantity']} />,

        render: (row) =>
          singlePharmacy && !row.scopeInventory.pharmaciesCount
            ? '—'
            : row.scopeInventory.stockQuantity,
      },
      {
        key: 'reservedQuantity',
        width: '50px',
        title: <TableHeaderTitle parts={['Reserved', 'quantity']} />,

        render: (row) =>
          singlePharmacy && !row.scopeInventory.pharmaciesCount
            ? '—'
            : row.scopeInventory.reservedQuantity,
      },
      {
        key: 'availableQuantity',
        width: '50px',
        title: <TableHeaderTitle parts={['Available', 'quantity']} />,

        render: (row) =>
          singlePharmacy && !row.scopeInventory.pharmaciesCount
            ? '—'
            : row.scopeInventory.availableQuantity,
      },
      {
        key: 'price',
        width: singlePharmacy ? '50px' : '50px',

        title: (
          <TableHeaderTitle
            parts={[singlePharmacy ? 'Current' : 'Average', 'price, ₴']}
          />
        ),

        render: (row) =>
          row.scopeInventory.price === null
            ? '—'
            : (formatAmount(row.scopeInventory.price) ?? '—'),
      },
      {
        key: 'rating',
        title: 'Rating',
        width: '100px',

        render: (row) => (
          <RatingSummary
            rating={row.rating}
            reviewsCount={row.reviewsCount}
            size="sm"
          />
        ),
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Product', 'status']} />,
        width: '140px',

        render: (row) => (
          <ProductStatusBadges
            status={row.status}
            presentation={PRODUCT_STATUS_PRESENTATION[row.status]}
            hasUnpublishedChanges={row.hasUnpublishedChanges}
          />
        ),
      },
    ],
    [singlePharmacy]
  );

  return (
    <DataTable
      className={css.table}
      columns={columns}
      items={items}
      getItemKey={(row) => row.id}
      isLoading={loading}
      minWidth={1100}
      ariaLabel="Products"
      labels={{ loading: 'Loading products...', empty: emptyMessage }}
    />
  );
}
