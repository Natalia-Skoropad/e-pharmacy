import { useMemo } from 'react';
import { Plus } from 'lucide-react';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import type { EntityId } from '@e-pharmacy/types/primitives';
import type { ProductDetails } from '@e-pharmacy/types/products';
import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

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

import { getProductImageSrc } from '@/lib/products/product-images';
import { resolveOwnerCatalogCategory } from '@/lib/products/owner-catalog-category';
import { getPharmacyAllProductPath } from '@/lib/routes';

import css from './AllProductsTable.module.css';

//===================================================================

type AllProductsTableProps = Readonly<{
  products: ProductDetails[];
  categoryDirectory: readonly ProductCategoryReference[];
  emptyMessage: string;
  isLoading?: boolean;
  isAddActionDisabled?: boolean;
  addingProductId?: EntityId | null;
  onAddProduct?: (product: ProductDetails) => void;
}>;

//===================================================================

function getActionLabel(product: ProductDetails, isAddedToOwner: boolean) {
  if (isAddedToOwner) return 'Already added';

  if (product.status !== 'active' || product.isAddedToOwner !== false)
    return 'Unavailable';

  return 'Add to own prods.';
}

//===================================================================

function renderCategory(
  product: ProductDetails,
  categoryDirectory: readonly ProductCategoryReference[]
) {
  const category = resolveOwnerCatalogCategory(
    product.category,
    categoryDirectory
  );

  return (
    <span className={css.categoryCell}>
      <span className={css.categoryIconWrap}>
        <CategoryIcon name={category.icon} size={16} />
      </span>
      <span className={css.categoryText}>{category.name}</span>
    </span>
  );
}

//===================================================================

function AllProductsTable({
  products,
  categoryDirectory,
  emptyMessage,
  isLoading = false,
  isAddActionDisabled = false,
  addingProductId = null,
  onAddProduct,
}: AllProductsTableProps) {
  const columns = useMemo<Array<DataTableColumn<ProductDetails>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        width: '60px',

        render: (product) =>
          product.createdAt ? <TableDateTime value={product.createdAt} /> : '—',
      },
      {
        key: 'productPhoto',
        title: <TableHeaderTitle parts={['Product', 'photo']} />,
        width: '60px',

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
        title: <TableHeaderTitle parts={['Product', 'ID']} />,
        width: '80px',

        render: (product) => (
          <TextActionButton
            className={css.breakableLink}
            href={getPharmacyAllProductPath(product.id)}
          >
            {product.id}
          </TextActionButton>
        ),
      },
      {
        key: 'article',
        title: <TableHeaderTitle parts={['Product', 'article']} />,
        width: '80px',

        render: (product) => (
          <TextActionButton href={getPharmacyAllProductPath(product.id)}>
            {product.article}
          </TextActionButton>
        ),
      },
      {
        key: 'name',
        title: <TableHeaderTitle parts={['Product', 'name']} />,
        width: '180px',

        render: (product) => (
          <TextActionButton
            className={css.breakableLink}
            href={getPharmacyAllProductPath(product.id)}
          >
            {product.name}
          </TextActionButton>
        ),
      },
      {
        key: 'category',
        title: <TableHeaderTitle parts={['Product', 'category']} />,
        width: '130px',
        render: (product) => renderCategory(product, categoryDirectory),
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Product', 'status']} />,
        width: '115px',

        render: (product) => (
          <ProductStatusBadges
            status={product.status}
            presentation={PRODUCT_STATUS_PRESENTATION[product.status]}
            hasUnpublishedChanges={product.hasUnpublishedChanges}
          />
        ),
      },
      {
        key: 'addedToMyPharmacy',
        title: <TableHeaderTitle parts={['Added to', 'own prods.']} />,
        width: '70px',

        render: (product) =>
          product.isAddedToOwner === true
            ? 'Yes'
            : product.isAddedToOwner === false
              ? 'No'
              : '—',
      },
      {
        key: 'action',
        title: 'Action',
        width: '180px',

        render: (product) => {
          const isAddedToOwner = product.isAddedToOwner === true;

          const canAddProduct =
            product.status === 'active' &&
            product.isAddedToOwner === false &&
            !isAddActionDisabled &&
            Boolean(onAddProduct);

          return (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className={css.addButton}
              disabled={!canAddProduct}
              isLoading={addingProductId === product.id}
              loadingLabel="Adding..."
              iconLeft={
                canAddProduct ? (
                  <Plus size={15} aria-hidden="true" />
                ) : undefined
              }
              onClick={() => onAddProduct?.(product)}
            >
              {getActionLabel(product, isAddedToOwner)}
            </Button>
          );
        },
      },
    ],
    [addingProductId, categoryDirectory, isAddActionDisabled, onAddProduct]
  );

  return (
    <DataTable
      columns={columns}
      items={products}
      getItemKey={(product) => String(product.id)}
      isLoading={isLoading}
      minWidth={1000}
      labels={{
        loading: 'Loading products...',
        empty: emptyMessage,
      }}
    />
  );
}

export default AllProductsTable;
export { AllProductsTable };
export type { AllProductsTableProps };
