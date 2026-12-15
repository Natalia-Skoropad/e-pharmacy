import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { ClientRegistryTable } from '@e-pharmacy/ui/cabinet';

import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';
import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';

import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';
import type { AdminClientRow } from '@e-pharmacy/types/admin';

//===================================================================

type AdminClientsTableProps = Readonly<{
  clients: readonly AdminClientRow[];
  emptyMessage: string;
  isLoading?: boolean;
}>;

//===================================================================

const getAddedDate = (client: AdminClientRow) => client.createdAt;

const getClientHref = (client: AdminClientRow) =>
  buildAdminClientDetailPath(client.id);

const getImageSrc = (client: AdminClientRow) =>
  getProductRequestImageSrc(client.photoUrl ?? undefined);

//===================================================================

export function AdminClientsTable(props: AdminClientsTableProps) {
  return (
    <ClientRegistryTable
      {...props}
      getAddedDate={getAddedDate}
      getClientHref={getClientHref}
      getImageSrc={getImageSrc}
      getClientDisplayName={getAdminClientDisplayName}
      statusPresentation={USER_STATUS_PRESENTATION}
    />
  );
}
