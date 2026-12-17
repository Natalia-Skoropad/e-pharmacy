import type { ApiPaginationResponse } from '../api';
import type { ClientAccountStatus } from '../auth';

//===================================================================

export type AdminClientOption = Readonly<{
  id: string;
  name: string;
  photoUrl: string | null;
  isDefault: boolean;
  pharmacyName: string | null;
}>;

//===================================================================

export type AdminClientRow = AdminClientOption &
  Readonly<{
    createdAt: string;
    firstOrderAt: string | null;
    email: string;
    phone: string;
    address: string;
    status: ClientAccountStatus;
    pharmacyId: string | null;
    successfulOrdersCount: number;
    successfulOrdersAmount: number;
  }>;

//===================================================================

export type AdminClientRegistryQuery = Readonly<{
  ownerId?: string;
  pharmacyId?: string;
  clientId?: string;
  search?: string;
  createdFrom?: string;
  createdTo?: string;
  status?: ClientAccountStatus;
  successfulOrders?: 'repeat' | 'successful' | 'other';
  page?: number;
  perPage?: 20 | 50 | 100;
}>;

//===================================================================

export type AdminClientOptionsQuery = Pick<
  AdminClientRegistryQuery,
  'ownerId' | 'pharmacyId' | 'clientId' | 'search' | 'page' | 'perPage'
>;

//===================================================================

export type AdminProductClientRow = AdminClientRow &
  Readonly<{
    productQuantity: number;
    lastOrderAt: string;
  }>;

//===================================================================

export type AdminProductClientsResponse = Omit<
  AdminClientRegistryResponse,
  'items' | 'earliestCreatedAt' | 'availableClientAddedDates'
> &
  ApiPaginationResponse<AdminProductClientRow> &
  Readonly<{
    earliestFirstOrderDate: string | null;
    availableFirstOrderDates: readonly string[];
  }>;

//===================================================================

export type AdminProductClientsQuery = Omit<
  AdminClientRegistryQuery,
  'createdFrom' | 'createdTo' | 'successfulOrders'
> &
  Readonly<{ firstOrderFrom?: string; firstOrderTo?: string }>;

//===================================================================

export type AdminClientRegistryResponse =
  ApiPaginationResponse<AdminClientRow> &
    Readonly<{
      statistics: Readonly<{ total: number; active: number; blocked: number }>;
      earliestCreatedAt: string | null;
      availableClientAddedDates: readonly string[];
    }>;

//===================================================================

export type AdminClientOptionsResponse =
  ApiPaginationResponse<AdminClientOption>;

//===================================================================

export type AdminClientDetailResponse = Readonly<{
  client: AdminClientRow &
    Readonly<{ revision: string; statusReason: string | null }>;

  access: Readonly<{
    canView: boolean;
    canEdit: boolean;
    canChangeStatus: boolean;
    canViewActivity: boolean;
    canViewOwners: boolean;
    canViewPharmacies: boolean;
    canViewProducts: boolean;
  }>;
}>;

//===================================================================

export type AdminClientComment = Readonly<{
  id: string;
  clientId: string;
  text: string;
  createdAt: string;

  author: Readonly<{
    userId: string;
    displayName: string;
    pictureUrl?: string;
  }>;
}>;
