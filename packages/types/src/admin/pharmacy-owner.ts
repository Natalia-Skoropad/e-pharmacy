import type { ApiPaginationResponse } from '../api';
import type { PharmacyOwnerAccountStatus } from '../auth';
import type { PharmacyLocationDraft, PharmacyStatus } from '../pharmacies';
import type { EntityId, ISODateTimeString } from '../primitives';

import type { AdminPharmacyStatistics } from './pharmacy-registry';

//===================================================================

export type AdminPharmacyOwnerStatistics = Readonly<{
  all: number;
  new: number;
  active: number;
  blocked: number;
}>;

//===================================================================

export type AdminPharmacyOwnerListItem = Readonly<{
  id: EntityId;
  name: string;
  email: string;
  phone: string;
  pictureUrl?: string;
  status: PharmacyOwnerAccountStatus;
  registeredAt: ISODateTimeString;
  operatingPharmaciesCount: number;
  nonWorkingPharmaciesCount: number;
}>;

//===================================================================

export type AdminPharmacyOwnerListResponse = Readonly<
  ApiPaginationResponse<AdminPharmacyOwnerListItem> & {
    earliestCreatedAt: string | null;
  }
>;

//===================================================================

export type AdminPharmacyOwnerOption = Readonly<{
  id: EntityId;
  name: string;
  email: string;
  phone: string;
  pictureUrl?: string;
}>;

//===================================================================

export type AdminPharmacyOwnerOptionsResponse = Readonly<{
  items: readonly AdminPharmacyOwnerOption[];
}>;

//===================================================================

// A missing metric means the administrator is not permitted to read it.
export type AdminPharmacyOwnerOverviewStatistics = Readonly<{
  pharmacies?: number;
  clients?: number;
  orders?: Readonly<{ count: number; amount: number }>;
  products?: number;
  productRequests?: number;
}>;

//===================================================================

export type AdminPharmacyOwnerDetail = Readonly<{
  id: EntityId;
  name: string;
  email: string;
  phone: string;
  address?: string;
  pictureUrl?: string;
  status: PharmacyOwnerAccountStatus;
  statusReason?: string;

  statusActivity: Readonly<
    {
      actorName: string | null;
      reason: string | null;
      createdAt: ISODateTimeString;
    } & (
      | { created: true; before: null; after: 'new' }
      | {
          created: false;
          before: PharmacyOwnerAccountStatus | null;
          after: Exclude<PharmacyOwnerAccountStatus, 'new'>;
        }
    )
  > | null;

  registeredAt: ISODateTimeString;
  lastPersonalDataUpdateAt: ISODateTimeString;
  overviewStatistics: AdminPharmacyOwnerOverviewStatistics;

  tabCounts: Readonly<{
    pharmacies?: number;
    documents: number;
    comments: number;
  }>;
}>;

//===================================================================

export type AdminPharmacyOwnerPharmacySummary = Readonly<{
  id: EntityId;
  name: string;
  email?: string;
  phone?: string;
  location?: PharmacyLocationDraft;
  imageUrl?: string;
  createdAt: ISODateTimeString;
  status: PharmacyStatus;
  reviewState?: 'pending' | 'changes_requested';
  blockSource?: 'owner_deactivated' | 'admin_blocked';
  activeClientsCount: number;
  addedProductsCount: number;
  successfulOrdersCount: number;
  successfulRevenue: number;
  rating: number;
  reviewsCount: number;
}>;

//===================================================================

export type AdminPharmacyOwnerPharmaciesResponse = Readonly<
  ApiPaginationResponse<AdminPharmacyOwnerPharmacySummary> & {
    statistics: AdminPharmacyStatistics;
  }
>;

//===================================================================

export type AdminPharmacyOwnerReactivationReasonCode =
  | 'issue_resolved'
  | 'verification_completed'
  | 'restriction_reviewed'
  | 'other';

//===================================================================

export type UpdateAdminPharmacyOwnerStatusPayload =
  | Readonly<{
      status: 'blocked';
      reason: string;
      reasonCode?: never;
    }>
  | Readonly<{
      status: 'active';
      reason: string;
      reasonCode: AdminPharmacyOwnerReactivationReasonCode;
    }>;

//===================================================================

type AdminPharmacyOwnerStatusMutation = Readonly<{
  ownerId: EntityId;
  status: Extract<PharmacyOwnerAccountStatus, 'active' | 'blocked'>;
  blockedPharmacies: number;
}>;

//===================================================================

export type AdminPharmacyOwnerStatusMutationResponse = Readonly<{
  owner: AdminPharmacyOwnerStatusMutation;
}>;
