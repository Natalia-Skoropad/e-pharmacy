'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { useAuth } from '@e-pharmacy/auth/react';
import { isApiError } from '@e-pharmacy/api-client/transport';

import {
  ActivityHistoryView,
  DEFAULT_ACTIVITY_HISTORY_FILTERS,
  type ActivityHistoryFilters,
} from '@e-pharmacy/ui/cabinet';

import type { RowsPerPageValue } from '@e-pharmacy/ui/forms';

import {
  getOwnerAuditActors,
  getOwnerAuditDetails,
  getOwnerAuditLogs,
  type OwnerActivityQuery,
  type OwnerActivityScope,
} from '@/lib/api/browser/owner-audit.api';

import {
  buildOwnerActivityUrl,
  parseOwnerActivityUrl,
  type OwnerActivityUrlState,
} from '@/lib/activity/owner-activity-url';

import {
  ownerActivityNavigation,
  ownerActivitySectionLabel,
} from '@/lib/activity/owner-activity-navigation';

import {
  PHARMACY_ROUTES,
  getOwnedPharmacyPath,
  getPharmacyRequestPath,
} from '@/lib/routes';

import { getOwnedPharmacyDetail } from '@/lib/api/browser/owned-pharmacy-registry.api';
import { getPharmacyProductRequest } from '@/lib/api/browser/product-requests.api';
import { getProductImageSrc } from '@/lib/products/product-images';

import { useScopedActivityUrl } from '@/hooks/useScopedActivityUrl';

import { OwnedPharmacySearch } from '@/components/pharmacies/OwnedPharmacySearch/OwnedPharmacySearch';

//===================================================================

// Each response is tied to the complete request identity. A late response from
// a previous pharmacy/filter/account can never populate the current view.
type Result<T> = { key: string; data: T | null; error: string | null };

//===================================================================

function getErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.httpStatus === 403)
      return 'You do not have permission to view Activity history.';

    if (error.httpStatus === 404)
      return 'The selected pharmacy or audit record is no longer available.';

    if (error.transportCode === 'TIMEOUT')
      return 'The request took too long. Please try again.';

    if (error.transportCode === 'NETWORK_ERROR')
      return 'Could not reach the server. Check your connection and try again.';

    if (error.transportCode === 'INVALID_RESPONSE')
      return 'Activity history received an unexpected server response.';
  }

  return 'Activity history could not be loaded. Please try again.';
}

//===================================================================

function useActivityResource<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>
) {
  const [result, setResult] = useState<Result<T> | null>(null);

  useEffect(() => {
    if (key === null) return;

    const controller = new AbortController();

    void load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ key, data: null, error: getErrorMessage(error) });
      });

    return () => controller.abort();
  }, [key, load]);

  const current = key !== null && result?.key === key ? result : null;

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: key !== null && !current,
  };
}

//===================================================================

export function ActivitySettings() {
  const pathname = usePathname();
  const router = useRouter();

  const state = useMemo(
    () =>
      parseOwnerActivityUrl(
        pathname
          .slice(PHARMACY_ROUTES.SETTINGS_ACTIVITY.length)
          .split('/')
          .filter(Boolean)
      ),
    [pathname]
  );

  return (
    <OwnerActivityHistory
      state={state}
      onNavigate={(next) =>
        router.replace(buildOwnerActivityUrl(next), { scroll: false })
      }
    />
  );
}

//===================================================================

// Scoped filters use the same canonical URL format as Settings. The entity is fixed by the parent tab.
export function ScopedOwnerActivity({
  pharmacyId,
  productRequestId,
}: Readonly<
  | { pharmacyId: string; productRequestId?: never }
  | { pharmacyId?: never; productRequestId: string }
>) {
  const basePath = pharmacyId
    ? `${getOwnedPharmacyPath(pharmacyId)}/activity`
    : `${getPharmacyRequestPath(productRequestId!)}/activity`;

  const { state, navigate } = useScopedActivityUrl(
    basePath,
    pharmacyId ? 'pharmacies' : 'productRequests'
  );

  return (
    <OwnerActivityHistory
      key={pharmacyId ?? productRequestId}
      state={state}
      onNavigate={navigate}
      pharmacyId={pharmacyId}
      productRequestId={productRequestId}
    />
  );
}

//===================================================================

function OwnerActivityHistory({
  state,
  onNavigate,
  pharmacyId,
  productRequestId,
}: Readonly<{
  state: OwnerActivityUrlState;
  onNavigate: (state: OwnerActivityUrlState) => void;
}> &
  OwnerActivityScope) {
  const { user } = useAuth();
  const isScoped = Boolean(pharmacyId || productRequestId);
  const accountId = user?.id;

  const scope = useMemo<OwnerActivityScope>(
    () =>
      productRequestId
        ? { productRequestId }
        : pharmacyId || state.pharmacyId
          ? { pharmacyId: pharmacyId || state.pharmacyId }
          : {},
    [pharmacyId, productRequestId, state.pharmacyId]
  );

  const [reload, setReload] = useState(0);
  const [detailsReload, setDetailsReload] = useState(0);

  const [selection, setSelection] = useState<{
    id: string;
    key: string;
  } | null>(null);

  const scopeKey = JSON.stringify([accountId, scope]);
  const selectedAuditId = selection?.key === scopeKey ? selection.id : null;

  const query = useMemo<OwnerActivityQuery>(
    () => ({
      ...scope,

      page: state.page,
      perPage: state.perPage,

      ...(state.dateFrom ? { dateFrom: state.dateFrom } : {}),
      ...(state.dateTo ? { dateTo: state.dateTo } : {}),
      ...(state.section ? { section: state.section } : {}),
      ...(state.action ? { action: state.action } : {}),
      ...(state.changeType ? { changeType: state.changeType } : {}),
      ...(state.actorType ? { actorType: state.actorType } : {}),
      ...(state.employeeUserId ? { actorUserId: state.employeeUserId } : {}),
    }),
    [scope, state]
  );

  const loadList = useCallback(
    (signal: AbortSignal) => getOwnerAuditLogs(query, { signal }),
    [query]
  );

  const loadActors = useCallback(
    (signal: AbortSignal) => getOwnerAuditActors(scope, { signal }),
    [scope]
  );

  const loadDetails = useCallback(
    async (signal: AbortSignal) => {
      if (!selectedAuditId) throw new Error('No audit record selected.');

      return (await getOwnerAuditDetails(selectedAuditId, scope, { signal }))
        .auditLog;
    },
    [scope, selectedAuditId]
  );

  const list = useActivityResource(
    accountId ? JSON.stringify([scopeKey, query, reload]) : null,
    loadList
  );

  const actorResult = useActivityResource(
    accountId ? JSON.stringify([scopeKey, reload]) : null,
    loadActors
  );

  const details = useActivityResource(
    accountId && selectedAuditId
      ? JSON.stringify([scopeKey, selectedAuditId, detailsReload])
      : null,
    loadDetails
  );

  // The scoped API supplies only actor identity and current avatar, never private contacts.
  const actors = useMemo(
    () =>
      (actorResult.data?.items ?? []).map((actor) =>
        user && actor.id === user.id && user.pictureUrl
          ? { ...actor, pictureUrl: user.pictureUrl }
          : actor
      ),
    [actorResult.data, user]
  );

  const pageLocation = details.data
    ? ownerActivityNavigation.pageLocation(details.data)
    : null;

  const pageEntityId = pageLocation?.href ? pageLocation.entityId : undefined;
  const pageSection = pageLocation?.section;

  const loadPagePreview = useCallback(
    async (signal: AbortSignal) => {
      if (!pageEntityId) return null;

      if (pageSection === 'pharmacies') {
        const { pharmacy } = await getOwnedPharmacyDetail(pageEntityId, {
          signal,
        });

        return { name: pharmacy.name, pictureUrl: pharmacy.imageUrl };
      }

      if (pageSection === 'productRequests') {
        const request = await getPharmacyProductRequest(pageEntityId, {
          signal,
        });

        return {
          name: request.name,
          pictureUrl: getProductImageSrc(
            request.productImage?.dataUrl ?? request.productImageUrl
          ),
        };
      }

      return null;
    },
    [pageEntityId, pageSection]
  );

  const preview = useActivityResource(
    accountId &&
      pageEntityId &&
      (pageSection === 'pharmacies' || pageSection === 'productRequests')
      ? JSON.stringify([
          scopeKey,
          selectedAuditId,
          detailsReload,
          pageEntityId,
          pageSection,
        ])
      : null,
    loadPagePreview
  );

  const navigate = (next: OwnerActivityUrlState) => {
    setSelection(null);
    onNavigate(next);
  };

  const updateFilters = (filters: ActivityHistoryFilters) =>
    navigate({ ...state, ...filters, ownerUserId: '', page: 1 });

  const resetFilters = () =>
    navigate({
      ...state,
      ...DEFAULT_ACTIVITY_HISTORY_FILTERS,
      pharmacyId: '',
      page: 1,
    });

  const updateEmployee = (employeeUserId: string) =>
    updateFilters({
      ...state,
      employeeUserId,
      actorType: employeeUserId ? '' : state.actorType,
    });

  const updatePharmacy = (pharmacyId: string) =>
    navigate({
      ...state,
      pharmacyId,
      section: '',
      action: '',
      changeType: '',
      employeeUserId: '',
      page: 1,
    });

  const retryList = () => setReload((value) => value + 1);

  const openDetails = useCallback(
    (id: string) => {
      setSelection({ id, key: scopeKey });
      setDetailsReload((value) => value + 1);
    },
    [scopeKey]
  );

  const activeFiltersCount = [
    state.pharmacyId,
    state.dateFrom || state.dateTo,
    state.action,
    state.changeType,
    state.section,
    state.actorType,
    state.employeeUserId,
  ].filter(Boolean).length;

  return (
    <ActivityHistoryView
      navigation={ownerActivityNavigation}
      cabinetLabel="Pharmacy"
      isScoped={isScoped}
      pharmacyScoped={Boolean(pharmacyId)}
      productRequestScoped={Boolean(productRequestId)}
      showOwnerSearch={false}
      unifiedActorSearch
      employeeActorType="pharmacyEmployee"
      extraSearch={
        isScoped ? undefined : (
          <OwnedPharmacySearch
            id="activity-pharmacy-search"
            label="Select pharmacy"
            value={state.pharmacyId}
            onChange={updatePharmacy}
            explainStatistics
            statisticsContext="activity"
          />
        )
      }
      filters={state}
      perPage={state.perPage}
      data={list.data}
      isLoading={!accountId || list.loading}
      listError={list.error}
      actors={actors}
      unavailableActors={actorResult.data?.historicalActors}
      areActorsLoading={!accountId || actorResult.loading}
      actorError={actorResult.error}
      activeFiltersCount={activeFiltersCount}
      availableActions={list.data?.availableActions ?? []}
      availableSections={list.data?.availableSections ?? []}
      availableActorTypes={
        productRequestId
          ? ['pharmacyEmployee', 'employee']
          : ['pharmacyEmployee', 'employee', 'client']
      }
      sectionLabel={ownerActivitySectionLabel}
      selectedAuditId={selectedAuditId}
      details={details.data}
      detailsReloadVersion={detailsReload}
      isDetailsLoading={details.loading}
      detailsError={details.error}
      pagePhotoUrl={
        pageSection === 'pharmacyOwners' &&
        details.data?.entityType === 'pharmacyOwner'
          ? user?.pictureUrl
          : preview.data?.pictureUrl
      }
      pageName={
        pageSection === 'pharmacyOwners' &&
        details.data?.entityType === 'pharmacyOwner'
          ? user?.name
          : preview.data?.name
      }
      openDetails={openDetails}
      closeDetails={() => setSelection(null)}
      retryDetails={() => setDetailsReload((value) => value + 1)}
      retryList={retryList}
      updateFilters={updateFilters}
      updateEmployee={updateEmployee}
      updateOwner={() => undefined}
      updatePerPage={(perPage: RowsPerPageValue) =>
        navigate({ ...state, perPage, page: 1 })
      }
      updatePage={(page) => navigate({ ...state, page })}
      resetFilters={resetFilters}
    />
  );
}
