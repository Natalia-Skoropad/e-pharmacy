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
import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminProductListItem } from '@e-pharmacy/types/products';

import { getAdminProductThumbnail } from '@/lib/products/admin-product-image';
import { buildAdminProductDetailPath } from '@/lib/products/admin-products-paths';

import css from './AdminProductsList.module.css';

//===============================================================

export function AdminProductsTable({
  items,
  loading,
  emptyMessage,
}: Readonly<{
  items: readonly AdminProductListItem[];
  loading: boolean;
  emptyMessage: string;
}>) {
  const columns = useMemo<Array<DataTableColumn<AdminProductListItem>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        width: '8%',
        render: (row) => <TableDateTime value={row.createdAt} />,
      },
      {
        key: 'updatedAt',
        title: <TableHeaderTitle parts={['Last update', 'date']} />,
        width: '8%',
        render: (row) => <TableDateTime value={row.updatedAt} />,
      },
      {
        key: 'photo',
        title: <TableHeaderTitle parts={['Product', 'photo']} />,
        width: '6%',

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
        width: '11%',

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
        width: '8%',
        render: (row) => row.article || '—',
      },
      {
        key: 'name',
        title: <TableHeaderTitle parts={['Product', 'name']} />,
        width: '17%',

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
        width: '12%',

        render: (row) => (
          <ProductRequestCategoryLabel
            name={row.category?.name}
            icon={row.category?.icon}
          />
        ),
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Product', 'status']} />,
        width: '7%',

        render: (row) => (
          <StatusBadge {...PRODUCT_STATUS_PRESENTATION[row.status]} />
        ),
      },
      {
        key: 'ownersCount',
        title: <TableHeaderTitle parts={['Pharmacy owners', 'count']} />,
        width: '7%',
        render: (row) => row.ownersCount,
      },
      {
        key: 'pharmaciesCount',
        title: <TableHeaderTitle parts={['Pharmacies', 'count']} />,
        width: '6%',
        render: (row) => row.pharmaciesCount,
      },
      {
        key: 'requestsCount',
        title: <TableHeaderTitle parts={['Product requests', 'count']} />,
        width: '6%',
        render: (row) => row.requestsCount,
      },
      {
        key: 'rating',
        title: 'Rating',
        width: '6%',

        render: (row) => (
          <RatingSummary
            rating={row.rating}
            reviewsCount={row.reviewsCount}
            size="sm"
          />
        ),
      },
    ],
    []
  );

  return (
    <DataTable
      className={css.table}
      columns={columns}
      items={items}
      getItemKey={(row) => row.id}
      isLoading={loading}
      skeletonRows={5}
      minWidth={1400}
      ariaLabel="Products"
      labels={{ loading: 'Loading products...', empty: emptyMessage }}
    />
  );
}
