import type { AdminClientOption } from '@e-pharmacy/types/admin';

//===================================================================

type ClientLike = Pick<
  AdminClientOption,
  'name' | 'isDefault' | 'pharmacyName'
>;

//===================================================================

export function getAdminClientDisplayName(client: ClientLike): string {
  return client.isDefault && client.pharmacyName
    ? `${client.name} (${client.pharmacyName})`
    : client.name;
}
