'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  ClipboardCheck,
  ClipboardList,
  ChevronDown,
  FilePlus2,
  FileText,
  Files,
  History,
  MessageSquareText,
  Package,
  PackageSearch,
  StickyNote,
  CheckCircle,
  CircleX,
  Info,
} from 'lucide-react';

import { Button } from '@e-pharmacy/ui/primitives';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { Tabs, type TabItem } from '@e-pharmacy/ui/navigation';
import { useToast } from '@e-pharmacy/ui/feedback';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { localApiRequest } from '@e-pharmacy/next-api/browser';

import { buildAdminProductDetailPath } from '@/lib/products/admin-products-paths';
import { ADMIN_ROUTES } from '@/lib/routes';
import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';
import { getAdminProductRequestDetail } from '@/lib/api/browser/admin-product-requests.api';
import { productRequestCommentsApi } from '@/lib/api/browser/admin-product-request-resources.api';

import {
  REQUEST_TABS,
  REQUEST_TAB_LABELS,
  requestTabPath,
  getAdminRequestModerationAccess,
  type AdminRequestDetail,
  type RequestTab,
} from '@/lib/product-requests/admin-product-request-detail';

import { requestProductRequestNavigationRefresh } from '@/lib/product-requests/product-request-navigation-refresh';

import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';
import type { ActivityUrlState } from '@/lib/audit/admin-activity-url';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { ActivityHistory } from '@/components/activity/ActivityHistory';
import { PharmacyCommentsTab } from '@/components/pharmacies/PharmacyDetailsPageContent/PharmacyCommentsTab';

import { AdminProductRequestOverview } from './AdminProductRequestOverview';
import { AdminProductRequestPanels } from './AdminProductRequestPanels';
import menuCss from '../pharmacies/PharmacyDetailsPageContent/PharmacyModerationActions.module.css';

import {
  AdminProductRequestModerationModal,
  type ModerationAction,
} from './AdminProductRequestModerationModal';

import css from './AdminProductRequests.module.css';

//===================================================================

const icons = {
  details: PackageSearch,
  'product-data': Package,
  characteristics: ClipboardList,
  'about-product': FileText,
  'note-for-admin': StickyNote,
  documents: Files,
  comments: MessageSquareText,
  activity: History,
};

//===================================================================

const descriptions: Record<RequestTab, string> = {
  details: 'Review the saved product request and its moderation status.',
  'product-data':
    'Review the product name, image and catalog information submitted by the pharmacy owner.',

  characteristics:
    'Review the main product properties supplied for this request.',
  'about-product':
    'Review the product description submitted by the pharmacy owner.',
  'note-for-admin': 'Read the optional note submitted by the pharmacy owner.',

  documents: 'Review the supporting documents submitted with this request.',
  comments: 'Private working comments about this product request.',

  activity:
    'Review recorded changes, moderation decisions and private Admin comment events for this request.',
};

//===================================================================

const tabs: TabItem<RequestTab>[] = REQUEST_TABS.map((value) => {
  const Icon = icons[value];

  return { value, label: REQUEST_TAB_LABELS[value], icon: <Icon size={17} /> };
});

//===================================================================

const choices = [
  {
    action: 'approved',
    label: 'Approve request',
    Icon: CheckCircle,
    style: menuCss.approveAction,
    help: 'Open the product editor using the reviewed request.',
  },
  {
    action: 'changes_requested',
    label: 'Request corrections',
    Icon: ClipboardList,
    style: menuCss.correctionsAction,
    help: 'Return the request to the owner for corrections and resubmission.',
  },
  {
    action: 'rejected',
    label: 'Reject request',
    Icon: CircleX,
    style: menuCss.dangerAction,
    help: 'Reject the request with a reason visible to the owner.',
  },
] as const;

//===================================================================

export function AdminProductRequestDetails({
  requestId,
  activeTab = 'details',
  initialActivityState,
}: Readonly<{
  requestId: string;
  activeTab?: RequestTab;
  initialActivityState?: ActivityUrlState;
}>) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { access } = useAdminAuthorization();

  const canModerate = canAdmin(
    access,
    ADMIN_PERMISSIONS.productRequests.moderate
  );

  const canManageComments = canAdmin(
    access,
    ADMIN_PERMISSIONS.productRequests.edit
  );

  const canViewProducts = canAdmin(access, ADMIN_PERMISSIONS.products.view);

  const canCreateFromRequest =
    canViewProducts &&
    canAdmin(access, ADMIN_PERMISSIONS.products.create) &&
    canModerate &&
    canAdmin(access, ADMIN_PERMISSIONS.productRequests.view);

  const canViewOwner = canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view);
  const [reload, setReload] = useState(0);

  const [result, setResult] = useState<{
    id: string;
    version: number;
    request?: AdminRequestDetail;
    error?: string;
  } | null>(null);

  const current =
    result?.id === requestId && result.version === reload ? result : null;

  const request = current?.request;
  const [action, setAction] = useState<ModerationAction | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const { canDecide, canApprove } = getAdminRequestModerationAccess(request, {
    canModerate,
    canViewProducts,
    canCreateFromRequest,
  });

  useEffect(() => {
    const controller = new AbortController();

    void getAdminProductRequestDetail(requestId, {
      signal: controller.signal,
    })
      .then((request) => {
        if (!controller.signal.aborted)
          setResult({
            id: requestId,
            version: reload,
            request,
          });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({
            id: requestId,
            version: reload,
            error: 'Could not load this product request. Please try again.',
          });
      });

    return () => controller.abort();
  }, [requestId, reload, canViewProducts]);

  useEffect(() => {
    if (action || busy) return;

    const refresh = () => setReload((value) => value + 1);

    window.addEventListener('focus', refresh);

    return () => window.removeEventListener('focus', refresh);
  }, [action, busy]);

  useEffect(() => {
    dispatchAdminBreadcrumbLabel(request?.name ?? 'Product request');
  }, [pathname, request?.name]);

  useEffect(() => {
    if (!menuOpen) return;

    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest('[data-request-status-menu], [role="tooltip"]')
      )
        setMenuOpen(false);
    };

    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);

    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [menuOpen]);

  const decide = async () => {
    if (!action || busy || !canDecide || !request) return;

    if (!reason.trim()) {
      toast.error('A reason is required.');
      return;
    }

    setBusy(true);

    try {
      const body =
        action === 'changes_requested'
          ? {
              status: 'on_moderation',
              reviewState: 'changes_requested',
              reason: reason.trim(),
            }
          : { status: 'rejected', reason: reason.trim() };

      await localApiRequest(adminApiRoutes.productRequests.status(requestId), {
        method: 'PATCH',
        body,
      });

      requestProductRequestNavigationRefresh();
      toast.success('Request status updated.');
      setAction(null);
      setReason('');
      setReload((v) => v + 1);
      router.refresh();
    } catch {
      setAction(null);
      setReload((v) => v + 1);

      toast.error(
        'Could not update request status. Latest request data is being reloaded.'
      );
    } finally {
      setBusy(false);
    }
  };

  const Icon = icons[activeTab];

  const title =
    activeTab === 'details' ? 'Product details' : REQUEST_TAB_LABELS[activeTab];

  return (
    <main className={css.page} aria-labelledby="request-title">
      <section className={css.card}>
        <PageHeader
          actionsLayout="responsive"
          titleId="request-title"
          title={
            <span className={css.title}>
              {request?.name ?? 'Product request'}
            </span>
          }
          icon={<FilePlus2 size={23} />}
          actions={
            canModerate && request?.status === 'on_moderation' ? (
              <div className={css.headerActions}>
                <div
                  className={`${menuCss.menuWrapper} ${css.statusMenu}`}
                  data-request-status-menu
                >
                  <Button
                    type="button"
                    size="sm"
                    fullWidth
                    variant="secondary"
                    iconLeft={<ClipboardCheck size={17} />}
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((v) => !v)}
                  >
                    Manage request status{' '}
                    <ChevronDown size={16} aria-hidden="true" />
                  </Button>

                  {menuOpen ? (
                    <div className={`${menuCss.menu} ${css.statusMenuOptions}`}>
                      {choices.map(
                        ({
                          action: choice,
                          label,
                          Icon: ActionIcon,
                          style,
                          help,
                        }) => (
                          <div key={choice} className={menuCss.menuActionRow}>
                            <button
                              type="button"
                              className={style}
                              disabled={
                                busy ||
                                (choice === 'approved'
                                  ? !canApprove
                                  : !canDecide)
                              }
                              onClick={() => {
                                setMenuOpen(false);
                                setReason('');

                                if (choice === 'approved') {
                                  if (!canApprove) return;

                                  router.push(
                                    request.relatedDraftId && canViewProducts
                                      ? buildAdminProductDetailPath(
                                          request.relatedDraftId
                                        )
                                      : `${ADMIN_ROUTES.PRODUCTS}/new?source=${encodeURIComponent(requestId)}`
                                  );
                                } else if (canDecide) setAction(choice);
                              }}
                            >
                              <ActionIcon size={17} aria-hidden="true" />
                              {label}
                            </button>

                            {busy ||
                            (choice === 'approved'
                              ? !canApprove
                              : !canDecide) ? (
                              <InfoTooltip
                                label={`Why ${label} is unavailable`}
                                title={label}
                                icon={<Info size={17} aria-hidden="true" />}
                                escapeOverflow
                                preferTopLayer
                                items={[
                                  {
                                    title: 'Action unavailable',
                                    description:
                                      request.reviewState ===
                                      'changes_requested'
                                        ? 'Only the pharmacy owner can resubmit after corrections.'
                                        : busy
                                          ? 'A moderation decision is being saved.'
                                          : request.sourceDraftLocked ||
                                              request.relatedDraftId
                                            ? 'A related product draft exists. Delete that draft before changing this request.'
                                            : choice === 'approved' &&
                                                !canCreateFromRequest
                                              ? 'Products view and create permissions are required.'
                                              : help,
                                  },
                                ]}
                              />
                            ) : null}
                          </div>
                        )
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : undefined
          }
        />
      </section>

      <section className={css.card}>
        <Tabs
          items={tabs}
          activeValue={activeTab}
          ariaLabel="Product request tabs"
          mobileVisibleCount={1}
          tabletVisibleCount={4}
          onChange={(tab) => {
            if (tab !== activeTab)
              router.push(requestTabPath(requestId, tab), { scroll: false });
          }}
        />
        {activeTab === 'comments' ? (
          <PharmacyCommentsTab
            key={requestId}
            pharmacyId={requestId}
            canManage={canManageComments}
            resource="product request"
            api={productRequestCommentsApi}
          />
        ) : (
          <section
            className={css.tabContent}
            aria-labelledby="request-section-title"
          >
            <ProfileSectionHeader
              title={title}
              titleId="request-section-title"
              description={descriptions[activeTab]}
              icon={<Icon size={21} />}
            />
            {activeTab === 'activity' ? (
              <ActivityHistory
                key={requestId}
                scopeRequestId={requestId}
                initialState={initialActivityState}
              />
            ) : !current ? (
              <ProfileResourceState
                variant="loading"
                title={`Loading ${title.toLowerCase()}`}
                description="The saved product request information is being loaded."
              />
            ) : current.error ? (
              <ProfileResourceState
                variant="error"
                title="Product request could not be loaded"
                description={current.error}
                retryLabel="Try again"
                sideActionOnDesktop
                onRetry={() => setReload((v) => v + 1)}
              />
            ) : request ? (
              <>
                {activeTab === 'details' ? (
                  <AdminProductRequestOverview
                    request={request}
                    canViewOwner={canViewOwner}
                    canViewProducts={canViewProducts}
                  />
                ) : (
                  <AdminProductRequestPanels
                    request={request}
                    tab={activeTab}
                  />
                )}
              </>
            ) : null}
          </section>
        )}
      </section>
      {action && canDecide && request ? (
        <AdminProductRequestModerationModal
          action={action}
          reason={reason}
          busy={busy}
          onReasonChange={setReason}
          onConfirm={() => void decide()}
          onCancel={() => {
            if (!busy) {
              setAction(null);
              setReason('');
            }
          }}
        />
      ) : null}
    </main>
  );
}
