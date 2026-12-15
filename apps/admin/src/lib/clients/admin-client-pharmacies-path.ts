import { isValidObjectId } from '@e-pharmacy/validation/url';

import {
  parseAdminPharmaciesListSegments,
  type AdminPharmacyListUrlState,
} from '../pharmacies/admin-pharmacy-url';

//===================================================================

export function parseAdminClientPharmaciesSegments(
  segments: readonly string[] = []
) {
  for (const segment of segments) {
    if (segment.startsWith('rating-'))
      throw new TypeError('Rating is not a client pharmacy filter.');

    for (const prefix of ['owner-id-', 'pharmacy-id-']) {
      if (
        segment.startsWith(prefix) &&
        !isValidObjectId(segment.slice(prefix.length))
      )
        throw new TypeError('Invalid pharmacy scope.');
    }
  }

  if (
    segments.some((segment) => segment.startsWith('pharmacy-id-')) &&
    !segments.some((segment) => segment.startsWith('owner-id-'))
  ) {
    throw new TypeError('Select an owner before filtering by pharmacy.');
  }

  return parseAdminPharmaciesListSegments(segments);
}

//===================================================================

export function buildAdminClientPharmaciesPath(
  clientId: string,
  state: AdminPharmacyListUrlState
) {
  if (!isValidObjectId(clientId)) throw new TypeError('Invalid client ID.');

  const segments = [
    state.ownerId && `owner-id-${state.ownerId}`,
    state.ownerId && state.pharmacyId && `pharmacy-id-${state.pharmacyId}`,
    state.region && `region-${encodeURIComponent(state.region.toLowerCase())}`,

    state.settlement &&
      `settlement-${encodeURIComponent(state.settlement.toLowerCase())}`,

    state.status !== 'all' && `status-${state.status.replaceAll('_', '-')}`,
    state.createdFrom && `created-from-${state.createdFrom}`,
    state.createdTo && `created-to-${state.createdTo}`,
    state.sort === 'created_asc' && 'sort-created-asc',
    state.perPage !== 20 && `per-page-${state.perPage}`,
    state.page !== 1 && `page-${state.page}`,
  ].filter(Boolean);

  return [
    `/admin/clients/${clientId.toLowerCase()}/pharmacies`,
    ...segments,
  ].join('/');
}
