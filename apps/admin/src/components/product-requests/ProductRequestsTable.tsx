import { useMemo } from 'react';

import { PRODUCT_REQUEST_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { isValidObjectId } from '@e-pharmacy/validation/url';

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
import { StatusBadge } from '@e-pharmacy/ui/statistics';

import { buildAdminProductDetailPath } from '@/lib/products/admin-products-paths';
import { buildAdminPharmacyOwnerDetailUrl } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import type { ProductRequestRowViewModel } from '@/lib/product-requests/admin-product-requests';
import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';
import { ADMIN_ROUTES } from '@/lib/routes';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { AdminProductRequestCategory } from './AdminProductRequestCategory';

import css from './AdminProductRequestsList.module.css';

//===================================================================

type ProductRequestsTableProps = Readonly<{
  requests: ProductRequestRowViewModel[];
  emptyMessage: string;
  isLoading?: boolean;
  hideOwner?: boolean;
}>;

//===================================================================

function ProductRequestsTable({
  requests,
  emptyMessage,
  isLoading = false,
  hideOwner = false,
}: ProductRequestsTableProps) {
  const { access } = useAdminAuthorization();
  const mayViewOwner = canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view);
  const mayViewProduct = canAdmin(access, ADMIN_PERMISSIONS.products.view);

  const columns = useMemo<Array<DataTableColumn<ProductRequestRowViewModel>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        render: (request) => <TableDateTime value={request.createdAt} />,
      },
      {
        key: 'requestNumber',
        title: <TableHeaderTitle parts={['Request', 'number']} />,

        render: (request) => (
          <TextActionButton
            className={css.breakableLink}
            href={`${ADMIN_ROUTES.PRODUCT_REQUESTS}/${request.id}`}
          >
            {request.requestNumber}
          </TextActionButton>
        ),
      },
      {
        key: 'productArticle',
        title: <TableHeaderTitle parts={['Product', 'article']} />,

        render: (request) =>
          mayViewProduct &&
          request.status === 'approved' &&
          isValidObjectId(request.productId) &&
          request.productArticle ? (
            <TextActionButton
              className={css.breakableLink}
              href={buildAdminProductDetailPath(request.productId)}
            >
              {request.productArticle}
            </TextActionButton>
          ) : (
            <span className={css.breakableLink}>
              {request.productArticle || '—'}
            </span>
          ),
      },
      {
        key: 'productName',
        title: <TableHeaderTitle parts={['Product', 'name']} />,
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (request) => (
          <EntityTableCell
            name={request.productName}
            href={
              mayViewProduct &&
              request.status === 'approved' &&
              isValidObjectId(request.productId)
                ? buildAdminProductDetailPath(request.productId)
                : undefined
            }
            photo={{
              src: getProductRequestImageSrc(request.productImageUrl),
              alt: `${request.productName} photo`,
              fallback: formatInitials(request.productName, 'P'),
              size: 30,
            }}
          />
        ),
      },
      {
        key: 'owner',
        title: <TableHeaderTitle parts={['Pharmacy', 'owner']} />,
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (request) =>
          request.owner ? (
            <EntityTableCell
              name={request.owner.name}
              href={
                mayViewOwner
                  ? buildAdminPharmacyOwnerDetailUrl(request.owner.id)
                  : undefined
              }
              photo={{
                src: request.owner.pictureUrl,
                alt: `${request.owner.name} photo`,
                fallback: formatInitials(request.owner.name, 'O'),
                size: 30,
              }}
            />
          ) : (
            '—'
          ),
      },
      {
        key: 'category',
        title: <TableHeaderTitle parts={['Product', 'category']} />,
        render: (request) => <AdminProductRequestCategory request={request} />,
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Request', 'status']} />,

        render: (request) => (
          <span className={css.statusCell}>
            <StatusBadge
              {...PRODUCT_REQUEST_STATUS_PRESENTATION[request.status]}
            />

            {request.status === 'on_moderation' &&
            request.reviewState === 'changes_requested' ? (
              <StatusBadge label="Needs changes" tone="neutral" />
            ) : null}

            {request.status === 'rejected' && request.cancelledBy ? (
              <StatusBadge
                label={
                  request.cancelledBy === 'owner'
                    ? 'Cancelled by owner'
                    : 'Cancelled by Admin'
                }
                tone="neutral"
              />
            ) : null}
          </span>
        ),
      },
    ],
    [mayViewOwner, mayViewProduct]
  );

  return (
    <DataTable
      className={`${css.requestTable} ${hideOwner ? css.ownerTable : ''}`}
      columns={
        hideOwner ? columns.filter((column) => column.key !== 'owner') : columns
      }
      items={requests}
      getItemKey={(request) => String(request.id)}
      isLoading={isLoading}
      minWidth={960}
      ariaLabel="Product requests"
      labels={{
        loading: 'Loading requests...',
        empty: emptyMessage,
      }}
    />
  );
}

export default ProductRequestsTable;
export { ProductRequestsTable };
