import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { ClientRegistryTable } from '@e-pharmacy/ui/cabinet';

import type {
  AdminClientRow,
  AdminProductClientRow,
} from '@e-pharmacy/types/admin';

import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';
import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';

import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';

//===================================================================

type AdminClientsTableRow = AdminClientRow &
  Partial<Pick<AdminProductClientRow, 'productQuantity' | 'lastOrderAt'>>;

//===================================================================

type AdminClientsTableProps = Readonly<{
  clients: readonly AdminClientsTableRow[];
  productScoped?: boolean;
  emptyMessage: string;
  isLoading?: boolean;
}>;

//===================================================================

const getAddedDate = (client: AdminClientRow) => client.createdAt;
const getFirstOrderDate = (client: AdminClientRow) => client.firstOrderAt;

const getLastOrderDate = (client: AdminClientsTableRow) =>
  client.lastOrderAt ?? null;

//===================================================================

const firstOrderLabel = ['First order', 'date'] as const;

//===================================================================

const getClientHref = (client: AdminClientRow) =>
  buildAdminClientDetailPath(client.id);

const getImageSrc = (client: AdminClientRow) =>
  getProductRequestImageSrc(client.photoUrl ?? undefined);

//===================================================================

export function AdminClientsTable({
  productScoped = false,
  ...props
}: AdminClientsTableProps) {
  return (
    <ClientRegistryTable
      {...props}
      getAddedDate={productScoped ? getFirstOrderDate : getAddedDate}
      addedDateLabel={productScoped ? firstOrderLabel : undefined}
      showProductQuantity={productScoped}
      getLastOrderDate={productScoped ? getLastOrderDate : undefined}
      getClientHref={getClientHref}
      getImageSrc={getImageSrc}
      getClientDisplayName={getAdminClientDisplayName}
      statusPresentation={USER_STATUS_PRESENTATION}
    />
  );
}
