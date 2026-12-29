'use client';

import { useRouter } from 'next/navigation';

import { LinkButton } from '@e-pharmacy/ui/navigation';
import { NotFoundPage, StatusPageLayout } from '@e-pharmacy/ui/status-pages';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import type { ActivityUrlState } from '@/lib/audit/admin-activity-url';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import {
  buildAdminPharmacyOwnerDetailUrl,
  type AdminPharmacyOwnerDetailTab,
  type AdminPharmacyOwnerDetailUrlState,
  type AdminPharmacyOwnerPharmaciesUrlState,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import {
  canManagePharmacyOwnerStatus,
  canViewPharmacyOwnerTab,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';
import { ADMIN_ROUTES } from '@/lib/routes';
import { STATUS_PAGE_IMAGE } from '@/lib/status-pages/status-page-image';

import { PharmacyOwnerDetailTabs } from './PharmacyOwnerDetailTabs';
import { OwnerDetailsHeader } from './OwnerDetailsHeader';
import { OwnerDetailTabPanel } from './OwnerDetailTabPanel';
import { OwnerStatusDialog } from './OwnerStatusDialog';
import { useOwnerDetail } from './useOwnerDetail';
import { useOwnerStatusAction } from './useOwnerStatusAction';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type PharmacyOwnerDetailsPageContentProps = Readonly<{
  ownerId: string;
  initialState: AdminPharmacyOwnerDetailUrlState;
  initialPharmaciesState: AdminPharmacyOwnerPharmaciesUrlState;
  initialActivityState?: ActivityUrlState;
}>;

//===================================================================

function PharmacyOwnerDetailsPageContent(
  props: PharmacyOwnerDetailsPageContentProps
) {
  // The owner is the lifetime boundary of every tab, draft, dialog and request.
  return <OwnerDetailsScope key={props.ownerId.toLowerCase()} {...props} />;
}

//===================================================================

function OwnerDetailsScope({
  ownerId,
  initialState,
  initialPharmaciesState,
  initialActivityState,
}: PharmacyOwnerDetailsPageContentProps) {
  const router = useRouter();
  const { access, retry: refreshAccess } = useAdminAuthorization();
  const canEditOwner = canManagePharmacyOwnerStatus(access);
  const canViewPharmacies = canAdmin(access, ADMIN_PERMISSIONS.pharmacies.view);
  const activeTab = initialState.tab;
  const { detail, isLoading, loadError, retry } = useOwnerDetail(ownerId);

  const action = useOwnerStatusAction({
    ownerId,
    detail,
    canEditOwner,
    refreshAccess,
  });

  const handleTabChange = (nextTab: AdminPharmacyOwnerDetailTab) => {
    if (!canViewPharmacyOwnerTab(access, nextTab)) return;

    // Mount the next panel only after its route commits. Scoped registries
    // must never initialize from a previous tab's pathname.
    router.replace(
      buildAdminPharmacyOwnerDetailUrl(ownerId, { tab: nextTab }),
      {
        scroll: false,
      }
    );
  };

  if (!isLoading && loadError === 'not-found') {
    return (
      <NotFoundPage
        title="Pharmacy owner not found"
        description="This owner does not exist, was removed, or the link is invalid."
        homeHref={ADMIN_ROUTES.PHARMACY_OWNERS}
        homeLabel="Back to pharmacy owners"
        variant="brand"
        landmark="main"
        image={STATUS_PAGE_IMAGE}
      />
    );
  }

  if (!isLoading && loadError === 'forbidden') {
    return (
      <StatusPageLayout
        eyebrow="Permission required"
        title="You do not have access to this pharmacy owner"
        description="Your current admin permissions do not allow this owner record to be viewed."
        variant="brand"
        landmark="main"
        image={STATUS_PAGE_IMAGE}
        actions={
          <LinkButton href={ADMIN_ROUTES.PHARMACY_OWNERS} size="lg">
            Back to pharmacy owners
          </LinkButton>
        }
      />
    );
  }

  if (!isLoading && loadError === 'error') {
    return (
      <main className={css.page} aria-label="Pharmacy owner details error">
        <section className={css.card}>
          <ProfileResourceState
            variant="error"
            title="Pharmacy owner details could not be loaded"
            description="The pharmacy owner may no longer be available, or the profile could not be loaded right now."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={retry}
          />
        </section>
      </main>
    );
  }

  return (
    <main className={css.page} aria-labelledby="pharmacy-owner-details-title">
      <OwnerDetailsHeader
        detail={detail}
        access={access}
        canEditOwner={canEditOwner}
        isMutating={action.isMutating || isLoading}
        openStatusAction={action.openStatusAction}
      />

      <section className={css.card}>
        <div className={css.tabsSection}>
          <PharmacyOwnerDetailTabs
            access={access}
            activeTab={activeTab}
            onChange={handleTabChange}
          />

          <OwnerDetailTabPanel
            activeTab={activeTab}
            ownerId={ownerId}
            detail={detail}
            isLoading={isLoading}
            canEditOwner={canEditOwner}
            canViewPharmacies={canViewPharmacies}
            initialPharmaciesState={initialPharmaciesState}
            initialActivityState={initialActivityState}
          />
        </div>
      </section>

      {canEditOwner && action.actionState && detail ? (
        <OwnerStatusDialog action={action} />
      ) : null}
    </main>
  );
}

export default PharmacyOwnerDetailsPageContent;
export { PharmacyOwnerDetailsPageContent };
