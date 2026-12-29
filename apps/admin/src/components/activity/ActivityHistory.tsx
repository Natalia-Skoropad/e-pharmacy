'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { isApiError } from '@e-pharmacy/api-client/transport';

import { type RowsPerPageValue } from '@e-pharmacy/ui/forms';

import {
  ActivityHistoryView,
  DEFAULT_ACTIVITY_HISTORY_FILTERS,
  type ActivityHistoryFilters,
} from '@e-pharmacy/ui/cabinet';

import {
  type AuditNavigation,
  type AdminAuditActor,
  type AdminAuditActorsResponse,
  type AdminAuditDetails,
  type AdminAuditListResponse,
  type AdminAuditQueryParams,
} from '@e-pharmacy/validation/audit';

import { ADMIN_AUDIT_SECTIONS } from '@e-pharmacy/validation/audit';
import { buildActivityUrl } from '@e-pharmacy/validation/audit';

import {
  getAdminAuditActors,
  getAdminAuditOwnerOptions,
  getAdminAuditLogDetails,
  getAdminAuditLogs,
} from '@/lib/api/browser/admin-audit.api';

import {
  getRequestActivity,
  getRequestActivityActors,
  getRequestActivityDetails,
} from '@/lib/api/browser/admin-product-request-resources.api';

import {
  getProductActivity,
  getProductActivityActors,
  getProductActivityDetails,
} from '@/lib/api/browser/admin-product-resources.api';

import {
  getAdminClientActivity,
  getAdminClientActivityActors,
  getAdminClientActivityDetails,
  getAdminClientDetail,
} from '@/lib/api/browser/admin-clients.api';

import { getAdminProductDetail } from '@/lib/api/browser/admin-products.api';
import { getAdminProductRequestDetail } from '@/lib/api/browser/admin-product-requests.api';

import {
  getAdminPharmacyOwnerDetail,
  getAdminPharmacyOwnerActivity,
  getAdminPharmacyOwnerActivityActors,
  getAdminPharmacyOwnerActivityDetails,
} from '@/lib/api/browser/admin-pharmacy-owners.api';

import { getAdminPharmacyDetail } from '@/lib/api/browser/admin-pharmacy-detail.api';

import {
  getAdminPharmacyActivity,
  getAdminPharmacyActivityActors,
  getAdminPharmacyActivityDetail,
  getAdminPharmacyComments,
} from '@/lib/api/browser/admin-pharmacy-detail.api';

import { buildAdminClientActivityPath } from '@/lib/clients/admin-clients-paths';
import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';

import {
  getAdminAuditPageLocation,
  getAdminAuditLocation,
  getAdminAuditActorHref,
} from '@/lib/audit/admin-audit-presentation';

import {
  buildAdminActivityUrl,
  DEFAULT_ACTIVITY_URL_STATE,
  type ActivityUrlState,
} from '@/lib/audit/admin-activity-url';

import { buildAdminOrderHistoryPath } from '@/lib/orders/admin-orders-paths';
import { buildAdminPharmacyDetailUrl } from '@/lib/pharmacies/admin-pharmacy-url';
import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';
import { getAdminProductDisplayImage } from '@/lib/products/admin-product-image';
import { subscribeToOwnerResourceRefresh } from '@/lib/pharmacy-owners/owner-resource-refresh';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { ADMIN_ROUTES } from '@/lib/routes';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';

//===================================================================

const navigation: AuditNavigation = {
  actorHref: getAdminAuditActorHref,
  sectionLocation: getAdminAuditLocation,
  pageLocation: getAdminAuditPageLocation,
};

//===================================================================

// Only the authorized Admin adapter may fetch private legacy comments.
async function loadLegacyComment(
  pharmacyId: string,
  entityId: string,
  signal: AbortSignal
) {
  const { comments } = await getAdminPharmacyComments(pharmacyId, { signal });

  return comments.find((item) => item.id === entityId)?.text;
}

//===================================================================

function getErrorMessage(error: unknown): string {
  if (!isApiError(error)) {
    return 'Activity history could not be loaded. Please try again.';
  }

  if (error.transportCode === 'NETWORK_ERROR') {
    return 'Could not reach the server. Check your connection and try again.';
  }

  if (error.transportCode === 'TIMEOUT') {
    return 'The request took too long. Please try again.';
  }

  if (error.transportCode === 'INVALID_RESPONSE') {
    return 'Activity history received an unexpected server response. Please retry after refreshing the data.';
  }

  if (error.httpStatus === 403) {
    return 'You do not have permission to view Activity history.';
  }

  if (error.httpStatus && error.httpStatus >= 500) {
    return 'Activity history is temporarily unavailable. Please try again later.';
  }

  return 'Activity history could not be loaded. Please try again.';
}

//===================================================================

export function ActivityHistory({
  initialState = DEFAULT_ACTIVITY_URL_STATE,
  scopeOwnerId,
  scopePharmacyId,
  scopeRequestId,
  scopeProductId,
  scopeOrderId,
  scopeClientId,
}: Readonly<{
  initialState?: ActivityUrlState;
  scopeOwnerId?: string;
  scopePharmacyId?: string;
  scopeRequestId?: string;
  scopeProductId?: string;
  scopeOrderId?: string;
  scopeClientId?: string;
}>) {
  const router = useRouter();
  const { access } = useAdminAuthorization();
  const canViewOrders = canAdmin(access, ADMIN_PERMISSIONS.orders.view);
  const canViewClients = canAdmin(access, ADMIN_PERMISSIONS.clients.view);

  const isScoped = Boolean(
    scopeClientId ||
    scopeOwnerId ||
    scopePharmacyId ||
    scopeRequestId ||
    scopeProductId ||
    scopeOrderId
  );

  const initialStateKey = JSON.stringify({
    initialState,
    scopeOwnerId,
    scopePharmacyId,
    scopeRequestId,
    scopeProductId,
    scopeOrderId,
    scopeClientId,
  });

  const [syncedInitialStateKey, setSyncedInitialStateKey] =
    useState(initialStateKey);

  const {
    page: initialPage,
    perPage: initialPerPage,

    ...initialFilters
  } = initialState;

  const scopedInitialFilters: ActivityHistoryFilters = {
    ...initialFilters,

    actorType:
      initialState.actorType === 'pharmacyOwner'
        ? 'pharmacyEmployee'
        : (scopeRequestId || scopePharmacyId || scopeOwnerId) &&
            initialState.actorType === 'client'
          ? ''
          : initialState.actorType,

    employeeUserId: initialState.employeeUserId,
    ownerUserId: isScoped ? '' : initialState.ownerUserId,
  };

  const [filters, setFilters] =
    useState<ActivityHistoryFilters>(scopedInitialFilters);

  const [page, setPage] = useState(initialPage);
  const [perPage, setPerPage] = useState<RowsPerPageValue>(initialPerPage);
  const [data, setData] = useState<AdminAuditListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const listController = useRef<AbortController | null>(null);
  const actorsController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!scopeOwnerId) return;

    return subscribeToOwnerResourceRefresh(scopeOwnerId, () => {
      listController.current?.abort();
      actorsController.current?.abort();
      setData(null);
      setIsLoading(true);
      setListError(null);
      setReloadVersion((value) => value + 1);
    });
  }, [scopeOwnerId]);

  const actorScopeKey = JSON.stringify([
    scopeOwnerId,
    scopePharmacyId,
    scopeRequestId,
    scopeProductId,
    scopeOrderId,
    scopeClientId,
    filters.ownerUserId,
    reloadVersion,
  ]);

  const [actorResult, setActorResult] = useState<{
    key: string;
    data: AdminAuditActorsResponse | null;
    error: string | null;
  } | null>(null);

  const scopedActorResult =
    actorResult?.key === actorScopeKey ? actorResult : null;

  const actors: readonly AdminAuditActor[] = useMemo(
    () => scopedActorResult?.data?.items ?? [],
    [scopedActorResult]
  );

  const areActorsLoading = !scopedActorResult;
  const [selectedAuditId, setSelectedAuditId] = useState<string | null>(null);
  const [details, setDetails] = useState<AdminAuditDetails | null>(null);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsReloadVersion, setDetailsReloadVersion] = useState(0);

  const [ownerPagePreview, setOwnerPagePreview] = useState<{
    id: string;
    name: string;
    pictureUrl?: string;
  } | null>(null);

  const [pharmacyPagePreview, setPharmacyPagePreview] = useState<{
    id: string;
    name: string;
    pictureUrl?: string;
  } | null>(null);

  const [requestPagePreview, setRequestPagePreview] = useState<{
    id: string;
    name: string;
    pictureUrl?: string;
  } | null>(null);

  const [productPagePreview, setProductPagePreview] = useState<{
    id: string;
    name: string;
    pictureUrl?: string;
  } | null>(null);

  const [clientPagePreview, setClientPagePreview] = useState<{
    id: string;
    name: string;
    pictureUrl?: string;
  } | null>(null);

  useEffect(() => {
    const page = details ? getAdminAuditPageLocation(details) : null;

    if (!canViewClients || !page?.href || page.section !== 'clients') return;

    const controller = new AbortController();

    void getAdminClientDetail(page.entityId, { signal: controller.signal })
      .then(({ client }) => {
        if (!controller.signal.aborted && client.id === page.entityId)
          setClientPagePreview({
            id: client.id,
            name: getAdminClientDisplayName(client),
            pictureUrl: client.photoUrl ?? undefined,
          });
      })
      .catch(() => {
        /* Keep the immutable snapshot if unavailable. */
      });
    return () => controller.abort();
  }, [details, canViewClients]);

  useEffect(() => {
    const page = details ? getAdminAuditPageLocation(details) : null;

    if (!page?.href || page.section !== 'products') return;

    const controller = new AbortController();

    void getAdminProductDetail(page.entityId, { signal: controller.signal })
      .then((product) => {
        if (!controller.signal.aborted)
          setProductPagePreview({
            id: product.id,
            name: product.publishedValues?.name ?? product.name,
            pictureUrl: getAdminProductDisplayImage(product) ?? undefined,
          });
      })
      .catch(() => {
        /* deleted or inaccessible products keep the audit snapshot */
      });

    return () => controller.abort();
  }, [details]);

  // Update URL-derived state during render when browser navigation changes it.
  // This preserves the open filters drawer without a cascading effect update.
  if (syncedInitialStateKey !== initialStateKey) {
    setSyncedInitialStateKey(initialStateKey);

    const filtersChanged = (
      Object.keys(scopedInitialFilters) as (keyof ActivityHistoryFilters)[]
    ).some((key) => filters[key] !== scopedInitialFilters[key]);

    const pageChanged = page !== initialPage || perPage !== initialPerPage;

    if (filtersChanged) setFilters(scopedInitialFilters);

    setPage(initialPage);
    setPerPage(initialPerPage);

    if (
      (scopeRequestId ||
        scopeProductId ||
        scopeClientId ||
        scopeOrderId ||
        scopeOwnerId) &&
      (filtersChanged || pageChanged)
    ) {
      setIsLoading(true);
      setListError(null);
    }
  }

  const navigateToState = (
    nextFilters: ActivityHistoryFilters,
    nextPage: number,
    nextPerPage: RowsPerPageValue
  ) => {
    if (scopeOrderId) {
      window.history.replaceState(
        null,
        '',

        buildAdminOrderHistoryPath(scopeOrderId, {
          ...nextFilters,
          page: nextPage,
          perPage: nextPerPage,
        })
      );

      return;
    }

    if (scopeClientId) {
      window.history.replaceState(
        null,
        '',

        buildAdminClientActivityPath(scopeClientId, {
          ...nextFilters,
          page: nextPage,
          perPage: nextPerPage,
        })
      );

      return;
    }

    if (scopeProductId) {
      const url = buildActivityUrl(
        { ...nextFilters, page: nextPage, perPage: nextPerPage },
        `/admin/products/${scopeProductId}/activity`,
        true,
        { cabinet: 'Admin', productScoped: true }
      );

      window.history.replaceState(null, '', url);

      return;
    }

    const globalUrl = buildAdminActivityUrl(
      {
        ...nextFilters,
        ownerUserId: nextFilters.ownerUserId,
        page: nextPage,
        perPage: nextPerPage,
      },

      true,

      Boolean(scopeRequestId),
      Boolean(scopePharmacyId),
      Boolean(scopeOrderId),
      Boolean(scopeOwnerId)
    );

    const filterSuffix = globalUrl.slice(ADMIN_ROUTES.SETTINGS_ACTIVITY.length);

    router.replace(
      scopeRequestId
        ? `/admin/product-requests/${scopeRequestId}/activity${filterSuffix}`
        : scopePharmacyId
          ? `${buildAdminPharmacyDetailUrl(scopePharmacyId, 'activity')}${filterSuffix}`
          : scopeOwnerId
            ? `/admin/pharmacy-owners/${scopeOwnerId}/activity${filterSuffix}`
            : globalUrl,

      { scroll: false }
    );
  };

  useEffect(() => {
    const controller = new AbortController();

    actorsController.current = controller;

    void (
      scopeClientId
        ? getAdminClientActivityActors(scopeClientId, {
            signal: controller.signal,
          })
        : scopeProductId
          ? getProductActivityActors(scopeProductId, {
              signal: controller.signal,
            })
          : scopeRequestId
            ? getRequestActivityActors(scopeRequestId, {
                signal: controller.signal,
              })
            : scopePharmacyId
              ? getAdminPharmacyActivityActors(scopePharmacyId, {
                  signal: controller.signal,
                })
              : scopeOwnerId
                ? getAdminPharmacyOwnerActivityActors(scopeOwnerId, {
                    signal: controller.signal,
                  })
                : getAdminAuditActors({
                    signal: controller.signal,
                    ownerUserId: filters.ownerUserId || undefined,
                    orderId: scopeOrderId,
                  })
    )
      .then((response) => {
        if (!controller.signal.aborted)
          setActorResult({ key: actorScopeKey, data: response, error: null });
      })

      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        if (process.env.NODE_ENV !== 'production') {
          console.warn('Could not load activity actor profiles', {
            scopePharmacyId,
            transportCode: isApiError(error) ? error.transportCode : undefined,
            httpStatus: isApiError(error) ? error.httpStatus : undefined,
          });
        }

        setActorResult({
          key: actorScopeKey,
          data: null,
          error: getErrorMessage(error),
        });
      });

    return () => controller.abort();
  }, [
    scopeOwnerId,
    scopePharmacyId,
    scopeRequestId,
    scopeProductId,
    scopeOrderId,
    scopeClientId,
    filters.ownerUserId,
    actorScopeKey,
  ]);

  useEffect(() => {
    const controller = new AbortController();

    listController.current = controller;

    const listParams: AdminAuditQueryParams = {
      page,
      perPage,

      ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
      ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
      ...(filters.action ? { action: filters.action } : {}),

      ...((scopePharmacyId ||
        scopeRequestId ||
        filters.section === 'pharmacies') &&
      filters.changeType
        ? { changeType: filters.changeType }
        : {}),

      ...(scopeOwnerId
        ? { section: 'pharmacyOwners' as const }
        : filters.section
          ? { section: filters.section }
          : {}),

      ...(filters.actorType ? { actorType: filters.actorType } : {}),

      ...(filters.employeeUserId
        ? { actorUserId: filters.employeeUserId }
        : {}),

      ...(filters.ownerUserId && !isScoped
        ? { ownerUserId: filters.ownerUserId }
        : {}),

      ...(scopeOrderId ? { orderId: scopeOrderId } : {}),
    };

    void (
      scopeClientId
        ? getAdminClientActivity(
            scopeClientId,
            {
              page,
              perPage,
              dateFrom: filters.dateFrom || undefined,
              dateTo: filters.dateTo || undefined,
              action: filters.action || undefined,
              actorUserId: filters.employeeUserId || undefined,

              actorType:
                filters.actorType === 'client' ||
                filters.actorType === 'employee'
                  ? filters.actorType
                  : undefined,
            },

            { signal: controller.signal }
          )
        : scopeProductId
          ? getProductActivity(scopeProductId, listParams, {
              signal: controller.signal,
            })
          : scopeRequestId
            ? getRequestActivity(scopeRequestId, listParams, {
                signal: controller.signal,
              })
            : scopePharmacyId
              ? getAdminPharmacyActivity(scopePharmacyId, listParams, {
                  signal: controller.signal,
                })
              : scopeOwnerId
                ? getAdminPharmacyOwnerActivity(scopeOwnerId, listParams, {
                    signal: controller.signal,
                  })
                : getAdminAuditLogs(listParams, { signal: controller.signal })
    )
      .then((response) => {
        if (controller.signal.aborted) return;

        setData(response);
        setListError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (scopeOrderId || scopeOwnerId) setData(null);

        setListError(getErrorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [
    filters,
    page,
    perPage,
    reloadVersion,
    scopeOwnerId,
    scopePharmacyId,
    scopeRequestId,
    scopeProductId,
    scopeOrderId,
    scopeClientId,
    isScoped,
  ]);

  useEffect(() => {
    if (!selectedAuditId) return;

    const controller = new AbortController();

    void (
      scopeClientId
        ? getAdminClientActivityDetails(scopeClientId, selectedAuditId, {
            signal: controller.signal,
          })
        : scopeProductId
          ? getProductActivityDetails(scopeProductId, selectedAuditId, {
              signal: controller.signal,
            })
          : scopeRequestId
            ? getRequestActivityDetails(scopeRequestId, selectedAuditId, {
                signal: controller.signal,
              })
            : scopePharmacyId
              ? getAdminPharmacyActivityDetail(
                  scopePharmacyId,
                  selectedAuditId,
                  {
                    signal: controller.signal,
                  }
                )
              : scopeOwnerId
                ? getAdminPharmacyOwnerActivityDetails(
                    scopeOwnerId,
                    selectedAuditId,
                    {
                      signal: controller.signal,
                    }
                  )
                : getAdminAuditLogDetails(selectedAuditId, {
                    orderId: scopeOrderId,
                    signal: controller.signal,
                  })
    )
      .then((response) => {
        if (!controller.signal.aborted) setDetails(response.auditLog);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        if (process.env.NODE_ENV !== 'production') {
          console.warn('Could not load activity audit details', {
            scopePharmacyId,
            auditLogId: selectedAuditId,
            transportCode: isApiError(error) ? error.transportCode : undefined,
            httpStatus: isApiError(error) ? error.httpStatus : undefined,

            validationError:
              isApiError(error) && error.cause instanceof Error
                ? error.cause.message
                : undefined,
          });
        }

        setDetailsError(getErrorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsDetailsLoading(false);
      });

    return () => controller.abort();
  }, [
    detailsReloadVersion,
    selectedAuditId,
    scopePharmacyId,
    scopeRequestId,
    scopeProductId,
    scopeOrderId,
    scopeClientId,
    scopeOwnerId,
  ]);

  useEffect(() => {
    const page = details ? getAdminAuditPageLocation(details) : null;

    // Pharmacy activity reads only its scoped audit endpoints, never owner profile.
    if (
      scopePharmacyId ||
      scopeRequestId ||
      scopeProductId ||
      !page?.href ||
      page.section !== 'pharmacyOwners'
    )
      return;

    const controller = new AbortController();

    void getAdminPharmacyOwnerDetail(page.entityId, {
      signal: controller.signal,
    })
      .then((owner) => {
        if (!controller.signal.aborted) {
          setOwnerPagePreview({
            id: owner.id,
            name: owner.name,
            pictureUrl: owner.pictureUrl,
          });
        }
      })
      .catch(() => {
        // Old owners still have immutable audit snapshots.
      });

    return () => controller.abort();
  }, [details, scopePharmacyId, scopeRequestId, scopeProductId]);

  useEffect(() => {
    const page = details ? getAdminAuditPageLocation(details) : null;

    if (!page?.href || page.section !== 'pharmacies') return;

    const controller = new AbortController();

    void getAdminPharmacyDetail(page.entityId, { signal: controller.signal })
      .then((pharmacy) => {
        if (!controller.signal.aborted) {
          setPharmacyPagePreview({
            id: pharmacy.id,
            name: pharmacy.current.name,
            pictureUrl: pharmacy.current.imageUrl,
          });
        }
      })

      .catch(() => {
        // Removed pharmacies still keep their immutable audit trail.
      });
    return () => controller.abort();
  }, [details]);

  useEffect(() => {
    const page = details ? getAdminAuditPageLocation(details) : null;

    if (!page?.href || page.section !== 'productRequests') return;

    const controller = new AbortController();

    void getAdminProductRequestDetail(page.entityId, {
      signal: controller.signal,
    })
      .then((request) => {
        if (!controller.signal.aborted && request.id === page.entityId) {
          setRequestPagePreview({
            id: request.id,
            name: request.name,

            pictureUrl: getProductRequestImageSrc(
              request.image?.dataUrl ?? request.productImageUrl
            ),
          });
        }
      })
      .catch(() => {
        // Removed or inaccessible requests retain their audit snapshot.
      });

    return () => controller.abort();
  }, [details]);

  const actorById = useMemo(
    () => new Map(actors.map((actor) => [actor.id, actor] as const)),
    [actors]
  );

  const pageLocation = details ? getAdminAuditPageLocation(details) : null;

  const matchingClientPreview =
    canViewClients &&
    pageLocation?.section === 'clients' &&
    clientPagePreview?.id === pageLocation.entityId
      ? clientPagePreview
      : null;

  const matchingOwnerPreview =
    pageLocation?.section === 'pharmacyOwners' &&
    ownerPagePreview?.id === pageLocation.entityId
      ? ownerPagePreview
      : null;

  const matchingPharmacyPreview =
    pageLocation?.section === 'pharmacies' &&
    pharmacyPagePreview?.id === pageLocation.entityId
      ? pharmacyPagePreview
      : null;

  const matchingRequestPreview =
    pageLocation?.section === 'productRequests' &&
    requestPagePreview?.id === pageLocation.entityId
      ? requestPagePreview
      : null;

  const auditNavigation = useMemo<AuditNavigation>(
    () => ({
      ...navigation,

      pageLocation: (item) => {
        const location = navigation.pageLocation(item);

        if (!location?.href) return location;

        if (
          (location.section === 'orders' && !canViewOrders) ||
          (location.section === 'clients' &&
            (!canViewClients || clientPagePreview?.id !== location.entityId)) ||
          (location.section === 'products' &&
            productPagePreview?.id !== location.entityId) ||
          (location.section === 'productRequests' &&
            requestPagePreview?.id !== location.entityId) ||
          (location.section === 'pharmacies' &&
            pharmacyPagePreview?.id !== location.entityId) ||
          (location.section === 'pharmacyOwners' &&
            ownerPagePreview?.id !== location.entityId)
        ) {
          return { ...location, href: undefined };
        }

        return location;
      },
    }),
    [
      requestPagePreview?.id,
      pharmacyPagePreview?.id,
      ownerPagePreview?.id,
      productPagePreview?.id,
      clientPagePreview?.id,
      canViewClients,
      canViewOrders,
    ]
  );

  const activeFiltersCount = [
    filters.dateFrom || filters.dateTo,
    filters.action,
    filters.changeType,
    filters.section,
    filters.actorType,
    filters.employeeUserId,
    filters.ownerUserId,
  ].filter(Boolean).length;

  const openDetails = useCallback((auditLogId: string) => {
    setDetails(null);
    setOwnerPagePreview(null);
    setPharmacyPagePreview(null);
    setRequestPagePreview(null);
    setProductPagePreview(null);
    setClientPagePreview(null);
    setDetailsError(null);
    setIsDetailsLoading(true);
    setSelectedAuditId(auditLogId);
  }, []);

  const closeDetails = () => {
    setSelectedAuditId(null);
    setDetails(null);
    setDetailsError(null);
    setIsDetailsLoading(false);
  };

  const retryDetails = () => {
    if (!selectedAuditId) return;

    setDetails(null);
    setOwnerPagePreview(null);
    setPharmacyPagePreview(null);
    setRequestPagePreview(null);
    setProductPagePreview(null);
    setClientPagePreview(null);
    setDetailsError(null);
    setIsDetailsLoading(true);
    setDetailsReloadVersion((value) => value + 1);
  };

  const beginListRefresh = () => {
    setIsLoading(true);
    setListError(null);
  };

  const updateFilters = (nextFilters: ActivityHistoryFilters) => {
    beginListRefresh();
    setFilters(nextFilters);
    setPage(1);
    navigateToState(nextFilters, 1, perPage);
  };

  const updateEmployee = (employeeUserId: string) => {
    updateFilters({
      ...filters,
      employeeUserId,
      actorType: employeeUserId ? '' : filters.actorType,
    });
  };

  const loadOwnerOptions = useCallback(
    (
      params: Readonly<{ search?: string; limit?: number; page?: number }>,
      options?: Readonly<{ signal?: AbortSignal }>
    ) =>
      getAdminAuditOwnerOptions(
        { ...params, actorUserId: filters.employeeUserId || undefined },
        options
      ),
    [filters.employeeUserId]
  );

  const updatePerPage = (value: RowsPerPageValue) => {
    beginListRefresh();
    setPerPage(value);
    setPage(1);
    navigateToState(filters, 1, value);
  };

  const updatePage = (nextPage: number) => {
    beginListRefresh();
    setPage(nextPage);
    navigateToState(filters, nextPage, perPage);
  };

  const retryList = () => {
    beginListRefresh();
    setReloadVersion((value) => value + 1);
  };

  const resetFilters = () => updateFilters(DEFAULT_ACTIVITY_HISTORY_FILTERS);

  return (
    <ActivityHistoryView
      navigation={auditNavigation}
      cabinetLabel="Admin"
      isScoped={isScoped}
      extraSearch={
        !isScoped ? (
          <PharmacyOwnerSearch
            key={filters.employeeUserId}
            value={filters.ownerUserId}
            onChange={(ownerUserId) =>
              updateFilters({ ...filters, ownerUserId })
            }
            loadOptions={loadOwnerOptions}
          />
        ) : undefined
      }
      pharmacyScoped={Boolean(scopePharmacyId)}
      productRequestScoped={Boolean(scopeRequestId)}
      productScoped={Boolean(scopeProductId)}
      clientScoped={Boolean(scopeClientId)}
      availableActorTypes={
        scopeClientId
          ? ['employee', 'client']
          : scopeOrderId
            ? ['pharmacyEmployee', 'client']
            : scopeProductId
              ? ['employee']
              : scopeRequestId || scopePharmacyId || scopeOwnerId
                ? ['pharmacyEmployee', 'employee']
                : ['pharmacyEmployee', 'employee', 'client']
      }
      filters={filters}
      perPage={perPage}
      data={data}
      isLoading={isLoading}
      listError={listError}
      actors={actors}
      unavailableActors={scopedActorResult?.data?.historicalActors}
      areActorsLoading={areActorsLoading}
      actorError={scopedActorResult?.error}
      activeFiltersCount={activeFiltersCount}
      availableActions={
        scopeOwnerId ||
        scopePharmacyId ||
        scopeRequestId ||
        scopeProductId ||
        filters.ownerUserId
          ? data?.availableActions
          : undefined
      }
      availableSections={
        scopeClientId
          ? ['clients']
          : scopeProductId
            ? ['products']
            : scopeOrderId
              ? ['orders']
              : scopeOwnerId
                ? ['pharmacyOwners']
                : isScoped
                  ? data?.availableSections
                  : ADMIN_AUDIT_SECTIONS.filter(
                      (section) =>
                        section !== 'profile' &&
                        section !== 'ownProducts' &&
                        (canViewOrders || section !== 'orders') &&
                        (canViewClients || section !== 'clients')
                    )
      }
      selectedAuditId={selectedAuditId}
      details={details}
      detailsReloadVersion={detailsReloadVersion}
      isDetailsLoading={isDetailsLoading}
      detailsError={detailsError}
      pagePhotoUrl={
        pageLocation
          ? ((pageLocation.section === 'products' &&
            productPagePreview?.id === pageLocation.entityId
              ? productPagePreview.pictureUrl
              : undefined) ??
            matchingClientPreview?.pictureUrl ??
            matchingRequestPreview?.pictureUrl ??
            matchingPharmacyPreview?.pictureUrl ??
            matchingOwnerPreview?.pictureUrl ??
            (pageLocation.section === 'employees'
              ? actorById.get(pageLocation.entityId)?.pictureUrl
              : undefined))
          : undefined
      }
      pageName={
        matchingRequestPreview?.name ??
        matchingClientPreview?.name ??
        (pageLocation?.section === 'products' &&
        productPagePreview?.id === pageLocation.entityId
          ? productPagePreview.name
          : undefined) ??
        matchingPharmacyPreview?.name ??
        matchingOwnerPreview?.name ??
        (pageLocation?.section === 'employees'
          ? actorById.get(pageLocation.entityId)?.name
          : undefined)
      }
      loadLegacyComment={loadLegacyComment}
      openDetails={openDetails}
      closeDetails={closeDetails}
      retryDetails={retryDetails}
      retryList={retryList}
      updateFilters={updateFilters}
      updateEmployee={updateEmployee}
      updatePerPage={updatePerPage}
      updatePage={updatePage}
      resetFilters={resetFilters}
    />
  );
}
