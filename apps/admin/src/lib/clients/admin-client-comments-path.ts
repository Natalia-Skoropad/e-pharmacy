import { isValidObjectId } from '@e-pharmacy/validation/url';

//===================================================================

export type AdminClientCommentsState = Readonly<{
  page: number;
  perPage: 20 | 50 | 100;
}>;

//===================================================================

export function parseAdminClientCommentsSegments(
  segments: readonly string[] = []
): AdminClientCommentsState {
  let page = 1;
  let perPage: AdminClientCommentsState['perPage'] = 20;

  const seen = new Set<string>();

  for (const segment of segments) {
    const prefix = ['per-page-', 'page-'].find((item) =>
      segment.startsWith(item)
    );

    if (!prefix || seen.has(prefix))
      throw new TypeError('Invalid comment pagination.');

    seen.add(prefix);

    const value = segment.slice(prefix.length);

    if (prefix === 'per-page-') {
      if (value !== '20' && value !== '50' && value !== '100')
        throw new TypeError('Invalid page size.');

      perPage = value === '50' ? 50 : value === '100' ? 100 : 20;
    } else {
      if (!/^[1-9]\d*$/.test(value) || Number(value) > 1000000)
        throw new TypeError('Invalid page.');

      page = Number(value);
    }
  }

  return { page, perPage };
}

//===================================================================

export function buildAdminClientCommentsPath(
  clientId: string,
  state: AdminClientCommentsState
): string {
  if (!isValidObjectId(clientId)) throw new TypeError('Invalid client ID.');

  const segments = [
    ...(state.perPage === 20 ? [] : [`per-page-${state.perPage}`]),
    ...(state.page === 1 ? [] : [`page-${state.page}`]),
  ];

  parseAdminClientCommentsSegments(segments);

  return [
    `/admin/clients/${clientId.toLowerCase()}/comments`,
    ...segments,
  ].join('/');
}
