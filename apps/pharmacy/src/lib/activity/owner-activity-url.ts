import {
  buildActivityUrl,
  parseActivityUrl,
  DEFAULT_ACTIVITY_URL_STATE,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import { PHARMACY_ROUTES } from '@/lib/routes';

//===================================================================

export type OwnerActivityUrlState = ActivityUrlState &
  Readonly<{ pharmacyId: string }>;

//===================================================================

export const DEFAULT_OWNER_ACTIVITY_URL_STATE: OwnerActivityUrlState = {
  ...DEFAULT_ACTIVITY_URL_STATE,
  pharmacyId: '',
};

//===================================================================

export function parseOwnerActivityUrl(
  segments: readonly string[] = []
): OwnerActivityUrlState {
  const filters = parseActivityUrl(segments, { cabinet: 'Pharmacy' });

  let pharmacyId = '';

  for (const segment of segments) {
    if (segment.startsWith('pharmacy-id-')) {
      const id = segment.slice('pharmacy-id-'.length);

      if (isValidObjectId(id)) pharmacyId = id.toLowerCase();
    }
  }

  return {
    ...filters,

    ownerUserId: '',
    pharmacyId,

    actorType:
      filters.actorType === 'pharmacyOwner'
        ? 'pharmacyEmployee'
        : filters.actorType,
  };
}

//===================================================================

export function buildOwnerActivityUrl(state: OwnerActivityUrlState): string {
  const basePath = isValidObjectId(state.pharmacyId)
    ? `${PHARMACY_ROUTES.SETTINGS_ACTIVITY}/pharmacy-id-${state.pharmacyId.toLowerCase()}`
    : PHARMACY_ROUTES.SETTINGS_ACTIVITY;

  return buildActivityUrl({ ...state, ownerUserId: '' }, basePath, true, {
    cabinet: 'Pharmacy',
  });
}

//===================================================================

export type ScopedActivitySection = 'pharmacies' | 'productRequests' | 'orders';

//===================================================================

function normalizeScopedActivityState(
  state: ActivityUrlState,
  section: ScopedActivitySection
): OwnerActivityUrlState {
  const prefix =
    section === 'pharmacies'
      ? 'pharmacy.'
      : section === 'productRequests'
        ? 'productRequest.'
        : 'order.';

  return {
    ...state,
    pharmacyId: '',
    ownerUserId: '',
    section: state.section === section ? section : '',

    action:
      state.action.startsWith(prefix) &&
      !state.action.startsWith('productRequest.comment.')
        ? state.action
        : '',

    changeType: section === 'orders' ? '' : state.changeType,

    actorType:
      section === 'orders' || state.actorType === 'client'
        ? ''
        : state.actorType === 'pharmacyOwner'
          ? 'pharmacyEmployee'
          : state.actorType,
  };
}

//===================================================================

export function parseScopedActivityUrl(
  segments: readonly string[],
  section: ScopedActivitySection
): OwnerActivityUrlState {
  return normalizeScopedActivityState(
    parseActivityUrl(segments, {
      cabinet: 'Pharmacy',
      productRequestScoped: section === 'productRequests',
      pharmacyScoped: section === 'pharmacies',
    }),

    section
  );
}

//===================================================================

export function buildScopedActivityUrl(
  state: ActivityUrlState,
  basePath: string,
  section: ScopedActivitySection
): string {
  return buildActivityUrl(
    normalizeScopedActivityState(state, section),
    basePath,
    true,

    {
      cabinet: 'Pharmacy',
      productRequestScoped: section === 'productRequests',
      pharmacyScoped: section === 'pharmacies',
    }
  );
}
