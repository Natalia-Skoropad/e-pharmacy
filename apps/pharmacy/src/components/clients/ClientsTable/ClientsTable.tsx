import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { ClientRegistryTable } from '@e-pharmacy/ui/cabinet';

import { getPharmacyClientPath } from '@/lib/routes';

import type { PharmacyClientRow } from '@/lib/clients/clients';
import { getClientDisplayName } from '@/lib/clients/client-display-name';

import { getProductImageSrc } from '@/lib/products/product-images';

//===================================================================

// The Pharmacy adapter deliberately retains its existing association date,
// owner-scoped DTO, image resolver and canonical detail links.
type ClientsTableProps = Readonly<{
  clients: PharmacyClientRow[];
  emptyMessage: string;
  isLoading?: boolean;
  showProductQuantity?: boolean;
}>;

//===================================================================

const getAddedDate = (client: PharmacyClientRow) => client.firstOrderAt;

const getClientHref = (client: PharmacyClientRow) =>
  getPharmacyClientPath(client.id);

const getImageSrc = (client: PharmacyClientRow) =>
  getProductImageSrc(client.photoUrl ?? undefined);

//===================================================================

function ClientsTable(props: ClientsTableProps) {
  return (
    <ClientRegistryTable
      {...props}
      getAddedDate={getAddedDate}
      getClientHref={getClientHref}
      getImageSrc={getImageSrc}
      getClientDisplayName={getClientDisplayName}
      statusPresentation={USER_STATUS_PRESENTATION}
    />
  );
}

export default ClientsTable;
export { ClientsTable };
