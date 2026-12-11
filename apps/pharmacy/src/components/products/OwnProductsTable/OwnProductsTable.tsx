import { useMemo } from 'react';
import { Trash2 } from 'lucide-react';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { formatAmount } from '@e-pharmacy/utils/money';

import {
  DataTable,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { Button, TextActionButton } from '@e-pharmacy/ui/primitives';
import { ProductStatusBadges } from '@e-pharmacy/ui/statistics';
import { CategoryIcon } from '@e-pharmacy/ui/forms';

import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';
import type { EntityId } from '@e-pharmacy/types/primitives';

import { type PharmacyProductRow } from '@/lib/products/products';
import { getProductImageSrc } from '@/lib/products/product-images';

import { getPharmacyProductPath } from '@/lib/routes';

import css from './OwnProductsTable.module.css';

//===================================================================

type OwnProductsTableProps = Readonly<{
  products: PharmacyProductRow[];
  emptyMessage: string;
  isLoading?: boolean;
  removingProductId?: EntityId | null;
  onRemoveProduct?: (product: PharmacyProductRow) => void;
  isAllPharmacies?: boolean;
  minWidth?: number;
  categoryReference?: ReadonlyMap<string, ProductCategoryReference>;
}>;

//===================================================================

function OwnProductsTable({
  products,
  emptyMessage,
  isLoading = false,
  removingProductId = null,
  onRemoveProduct,
  isAllPharmacies = false,
  minWidth = 1100,
  categoryReference,
}: OwnProductsTableProps) {
  const columns = useMemo<Array<DataTableColumn<PharmacyProductRow>>>(
    () => [
      {
        key: 'addedAt',
        width: '60px',
        title: <TableHeaderTitle parts={['Added', 'date']} />,

        render: (product) =>
          product.addedAt ? <TableDateTime value={product.addedAt} /> : '—',
      },
      {
        key: 'productPhoto',
        width: '80px',
        title: <TableHeaderTitle parts={['Product', 'photo']} />,

        render: (product) => (
          <TableImagePreview
            src={getProductImageSrc(product.imageUrl)}
            alt={`${product.name} photo`}
            fallback={product.name.charAt(0)}
          />
        ),
      },
      {
        key: 'productId',
        width: '100px',
        title: <TableHeaderTitle parts={['Product', 'ID']} />,

        render: (product) => (
          <TextActionButton
            className={css.breakableLink}
            href={getPharmacyProductPath(product.id)}
          >
            {product.id}
          </TextActionButton>
        ),
      },
      {
        key: 'article',
        width: '120px',
        title: <TableHeaderTitle parts={['Product', 'article']} />,

        render: (product) => (
          <TextActionButton href={getPharmacyProductPath(product.id)}>
            {product.article}
          </TextActionButton>
        ),
      },
      {
        key: 'name',
        width: '140px',
        title: <TableHeaderTitle parts={['Product', 'name']} />,

        render: (product) => (
          <TextActionButton
            className={css.breakableLink}
            href={getPharmacyProductPath(product.id)}
          >
            {product.name}
          </TextActionButton>
        ),
      },
      {
        key: 'category',
        width: '110px',
        title: <TableHeaderTitle parts={['Product', 'category']} />,

        render: (product) => {
          const category =
            categoryReference?.get(product.category.id) ??
            categoryReference?.get(product.category.slug) ??
            product.category;

          return (
            <span className={css.categoryCell}>
              <span className={css.categoryIconWrap}>
                <CategoryIcon name={category.icon} size={16} />
              </span>
              <span>{category.name}</span>
            </span>
          );
        },
      },
      {
        key: 'stockQuantity',
        width: '40px',
        title: <TableHeaderTitle parts={['Stock', 'quantity']} />,
        render: (product) => product.stockQuantity,
      },
      {
        key: 'reservedQuantity',
        width: '50px',
        title: <TableHeaderTitle parts={['Reserved', 'quantity']} />,
        render: (product) => product.reservedQuantity,
      },
      {
        key: 'availableQuantity',
        width: '50px',
        title: <TableHeaderTitle parts={['Available', 'quantity']} />,
        render: (product) => product.availableQuantity,
      },
      {
        key: 'currentPrice',
        width: isAllPharmacies ? '100px' : '50px',

        title: isAllPharmacies ? (
          <TableHeaderTitle parts={['Average', 'price, ₴']} />
        ) : (
          <TableHeaderTitle parts={['Current', 'price, ₴']} />
        ),

        render: (product) =>
          product.currentPrice > 0
            ? (formatAmount(product.currentPrice) ?? '—')
            : '—',
      },
      {
        key: 'status',
        width: '100px',
        title: <TableHeaderTitle parts={['Product', 'status']} />,

        render: (product) => (
          <ProductStatusBadges
            status={product.status}
            presentation={PRODUCT_STATUS_PRESENTATION[product.status]}
            hasUnpublishedChanges={product.hasUnpublishedChanges}
          />
        ),
      },

      ...(onRemoveProduct
        ? [
            {
              key: 'action',
              width: '110px',
              title: 'Action',

              render: (product) => (
                <Button
                  className={css.removeButton}
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={
                    product.stockQuantity !== 0 ||
                    product.reservedQuantity !== 0 ||
                    product.availableQuantity !== 0 ||
                    product.hasRelatedOrders ||
                    product.hasOperationalHistory ||
                    removingProductId === product.id
                  }
                  isLoading={removingProductId === product.id}
                  loadingLabel="Removing..."
                  iconLeft={<Trash2 size={16} aria-hidden="true" />}
                  onClick={() => onRemoveProduct?.(product)}
                >
                  Remove
                </Button>
              ),
            } satisfies DataTableColumn<PharmacyProductRow>,
          ]
        : []),
    ],
    [onRemoveProduct, removingProductId, isAllPharmacies, categoryReference]
  );

  return (
    <DataTable
      columns={columns}
      items={products}
      getItemKey={(product) => String(product.id)}
      isLoading={isLoading}
      minWidth={minWidth}
      labels={{
        loading: 'Loading products...',
        empty: emptyMessage,
      }}
    />
  );
}

export default OwnProductsTable;
export { OwnProductsTable };
