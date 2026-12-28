import { useMemo } from 'react';

import {
  DataTable,
  EntityTableCell,
  EntityTableCellSkeleton,
  formatInitials,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { TextActionButton } from '@e-pharmacy/ui/primitives';
import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

import type { ProductRequestRowViewModel } from '@/lib/product-requests/product-requests';
import { getProductImageSrc } from '@/lib/products/product-images';

import {
  getPharmacyAllProductPath,
  getPharmacyRequestPath,
} from '@/lib/routes';

import { ProductRequestCategory } from '../ProductRequestCategory';
import { ProductRequestStatusBadges } from '../ProductRequestStatusBadges';

import css from './ProductRequestsTable.module.css';

//===================================================================

type ProductRequestsTableProps = Readonly<{
  requests: ProductRequestRowViewModel[];
  categoryDirectory: readonly ProductCategoryReference[];
  emptyMessage: string;
  isLoading?: boolean;
}>;

//===================================================================

function getProductHref(request: ProductRequestRowViewModel) {
  return request.productId
    ? getPharmacyAllProductPath(request.productId)
    : null;
}

//===================================================================

function ProductRequestsTable({
  requests,
  categoryDirectory,
  emptyMessage,
  isLoading = false,
}: ProductRequestsTableProps) {
  const columns = useMemo<Array<DataTableColumn<ProductRequestRowViewModel>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        render: (request) => <TableDateTime value={request.createdAt} />,
        width: '60px',
      },
      {
        key: 'requestNumber',
        title: <TableHeaderTitle parts={['Request', 'number']} />,
        width: '80px',

        render: (request) => (
          <TextActionButton href={getPharmacyRequestPath(request.id)}>
            {request.requestNumber}
          </TextActionButton>
        ),
      },
      {
        key: 'productArticle',
        title: <TableHeaderTitle parts={['Product', 'article']} />,

        render: (request) => {
          const href = getProductHref(request);

          return href ? (
            <TextActionButton href={href}>
              {request.productArticle || '—'}
            </TextActionButton>
          ) : (
            <TextActionButton className={css.disabledAction} disabled>
              {request.productArticle || '—'}
            </TextActionButton>
          );
        },
      },
      {
        key: 'productName',
        width: '30%',
        title: <TableHeaderTitle parts={['Product', 'name']} />,
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (request) => {
          const href = getProductHref(request);

          return (
            <EntityTableCell
              name={request.productName}
              href={href}
              disabled={!href}
              photo={{
                src: getProductImageSrc(request.productImageUrl),
                alt: `${request.productName} photo`,
                fallback: formatInitials(request.productName, 'P'),
                size: 30,
              }}
            />
          );
        },
      },
      {
        key: 'category',
        title: <TableHeaderTitle parts={['Product', 'category']} />,

        render: (request) => (
          <ProductRequestCategory
            request={request}
            categoryDirectory={categoryDirectory}
          />
        ),
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Request', 'status']} />,
        width: '100px',

        render: (request) => (
          <span className={css.statusCell}>
            <ProductRequestStatusBadges request={request} />
          </span>
        ),
      },
    ],
    [categoryDirectory]
  );

  return (
    <DataTable
      className={css.requestTable}
      columns={columns}
      items={requests}
      getItemKey={(request) => String(request.id)}
      isLoading={isLoading}
      minWidth={960}
      labels={{
        loading: 'Loading requests...',
        empty: emptyMessage,
      }}
    />
  );
}

export default ProductRequestsTable;
export { ProductRequestsTable };
