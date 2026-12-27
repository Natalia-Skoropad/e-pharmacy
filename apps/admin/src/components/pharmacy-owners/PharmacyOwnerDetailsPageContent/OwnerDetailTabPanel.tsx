import { Boxes, ChartNoAxesCombined } from 'lucide-react';

import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import type { ActivityUrlState } from '@/lib/audit/admin-activity-url';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import type {
  AdminPharmacyOwnerDetailTab,
  AdminPharmacyOwnerPharmaciesUrlState,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';

import {
  AdminClientsList,
  AdminScopedClientsLoading,
} from '@/components/clients/AdminClientsList/AdminClientsList';

import { AdminOrdersPageContent } from '@/components/orders/AdminOrdersPageContent/AdminOrdersPageContent';
import { PharmacySalesChart } from '@/components/pharmacies/PharmacyDetailsPageContent/PharmacySalesChart';
import { AdminScopedProductsTable } from '@/components/products/AdminScopedProductsTable';
import { AdminProductRequestsList } from '@/components/product-requests/AdminProductRequestsList';

import { LinkedPharmaciesTab } from './LinkedPharmaciesTab';
import { OwnerActivityTab } from './OwnerActivityTab';
import { OwnerActiveSessionsTab } from './OwnerActiveSessionsTab';
import { OwnerCommentsTab } from './OwnerCommentsTab';
import { OwnerDocumentsTab } from './OwnerDocumentsTab';
import { OwnerPersonalInformationTab } from './OwnerPersonalInformationTab';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type Props = Readonly<{
  activeTab: AdminPharmacyOwnerDetailTab;
  ownerId: string;
  detail: AdminPharmacyOwnerDetail | null;
  isLoading: boolean;
  canEditOwner: boolean;
  canViewPharmacies: boolean;
  initialPharmaciesState: AdminPharmacyOwnerPharmaciesUrlState;
  initialActivityState?: ActivityUrlState;
}>;

//===================================================================

function unsupportedTab(tab: never): never {
  throw new Error(`Unsupported owner detail tab: ${tab}`);
}

//===================================================================

export function OwnerDetailTabPanel({
  activeTab,
  ownerId,
  detail,
  isLoading,
  canEditOwner,
  canViewPharmacies,
  initialPharmaciesState,
  initialActivityState,
}: Props) {
  switch (activeTab) {
    case 'personal':
      return (
        <OwnerPersonalInformationTab detail={detail} isLoading={isLoading} />
      );

    case 'statistics':
      return (
        <section className={css.personalTabStack}>
          <ProfileSectionHeader
            title="Statistics"
            icon={<ChartNoAxesCombined size={23} />}
            description="Review successful sales for all pharmacies of this owner or one selected pharmacy."
          />

          {detail && !isLoading ? (
            <PharmacySalesChart ownerId={ownerId} />
          ) : (
            <ProfileResourceState
              variant="loading"
              title="Loading owner details"
              description="The pharmacy owner overview is being loaded."
            />
          )}
        </section>
      );

    case 'pharmacies':
      return (
        <LinkedPharmaciesTab
          key={ownerId}
          ownerId={ownerId}
          canViewPharmacies={canViewPharmacies}
          initialState={initialPharmaciesState}
        />
      );

    case 'products':
      return (
        <section className={css.personalTabStack}>
          <ProfileSectionHeader
            title="Products"
            icon={<Boxes size={22} />}
            description="Products linked to this pharmacy owner."
          />
          <AdminScopedProductsTable key={ownerId} ownerId={ownerId} />
        </section>
      );

    case 'clients':
      return (
        <AdminPermissionGate
          permission={ADMIN_PERMISSIONS.clients.view}
          fallback={
            <ProfileResourceState
              variant="error"
              title="Clients are unavailable"
              description="You do not have permission to view clients."
            />
          }
        >
          {detail && detail.id === ownerId.toLowerCase() && !isLoading ? (
            <AdminClientsList
              key={ownerId}
              scopeOwnerId={ownerId}
              allowPharmacySearch={canViewPharmacies}
            />
          ) : isLoading ? (
            <AdminScopedClientsLoading ownerId={ownerId} />
          ) : (
            <ProfileResourceState
              variant="error"
              title="Clients are unavailable"
              description="The pharmacy owner details could not be confirmed."
            />
          )}
        </AdminPermissionGate>
      );

    case 'orders':
      return (
        <AdminPermissionGate
          permission={ADMIN_PERMISSIONS.orders.view}
          fallback={
            <ProfileResourceState
              variant="error"
              title="Orders are unavailable"
              description="You do not have permission to view orders."
            />
          }
        >
          <AdminOrdersPageContent key={ownerId} scopeOwnerId={ownerId} />
        </AdminPermissionGate>
      );

    case 'product-requests':
      return (
        <AdminPermissionGate
          permission={ADMIN_PERMISSIONS.productRequests.view}
          fallback={
            <ProfileResourceState
              variant="error"
              title="Product requests are unavailable"
              description="You do not have permission to view product requests."
            />
          }
        >
          <AdminProductRequestsList key={ownerId} scopeOwnerId={ownerId} />
        </AdminPermissionGate>
      );

    case 'documents':
      return <OwnerDocumentsTab key={ownerId} ownerId={ownerId} />;

    case 'comments':
      return (
        <OwnerCommentsTab
          key={ownerId}
          ownerId={ownerId}
          canManage={canEditOwner}
        />
      );

    case 'sessions':
      return <OwnerActiveSessionsTab key={ownerId} ownerId={ownerId} />;

    case 'activity':
      return (
        <OwnerActivityTab
          key={ownerId}
          ownerId={ownerId}
          initialState={initialActivityState}
        />
      );

    default:
      return unsupportedTab(activeTab);
  }
}
