import {
  buildActivityUrl,
  parseActivityUrl,
  DEFAULT_ACTIVITY_URL_STATE,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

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

  return {
    ...filters,

    ownerUserId: '',
    pharmacyId: '',

    actorType:
      filters.actorType === 'pharmacyOwner'
        ? 'pharmacyEmployee'
        : filters.actorType,
  };
}

//===================================================================

export function buildOwnerActivityUrl(state: OwnerActivityUrlState): string {
  return buildActivityUrl(
    { ...state, ownerUserId: '' },
    PHARMACY_ROUTES.SETTINGS_ACTIVITY,
    true,
    {
      cabinet: 'Pharmacy',
    }
  );
}

//===================================================================

export type ScopedActivitySection =
  | 'pharmacies'
  | 'productRequests'
  | 'orders'
  | 'clients'
  | 'ownProducts';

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
        : section === 'clients'
          ? 'client.comment.'
          : section === 'ownProducts'
            ? 'ownProduct.comment.'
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

    changeType:
      section === 'orders' || section === 'clients' || section === 'ownProducts'
        ? ''
        : state.changeType,

    actorType:
      section === 'clients' ||
      section === 'ownProducts' ||
      (section === 'orders' && state.actorType === 'employee') ||
      (section !== 'orders' && state.actorType === 'client')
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
      orderScoped: section === 'orders',

      commentScoped:
        section === 'clients' || section === 'ownProducts'
          ? section
          : undefined,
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
      orderScoped: section === 'orders',

      commentScoped:
        section === 'clients' || section === 'ownProducts'
          ? section
          : undefined,
    }
  );
}
