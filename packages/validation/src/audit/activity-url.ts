import { isCalendarDateString } from '../dates';
import { isValidObjectId } from '../url';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ACTOR_TYPES,
  ADMIN_AUDIT_SECTIONS,
  getAdminPharmacyOwnerActivityAction,
  type AdminAuditAction,
  type AdminAuditActorType,
  type AdminAuditSection,
} from './admin-audit';

//===================================================================

export type ActivityUrlState = Readonly<{
  dateFrom: string;
  dateTo: string;
  action: '' | AdminAuditAction;
  changeType: '' | 'status' | 'data';
  actorType: '' | AdminAuditActorType;
  section: '' | AdminAuditSection;
  employeeUserId: string;
  ownerUserId: string;
  page: number;
  perPage: 20 | 50 | 100;
}>;

//===================================================================

export const DEFAULT_ACTIVITY_URL_STATE: ActivityUrlState = {
  dateFrom: '',
  dateTo: '',
  action: '',
  changeType: '',
  actorType: '',
  section: '',
  employeeUserId: '',
  ownerUserId: '',
  page: 1,
  perPage: 20,
};

//===================================================================

const actionSlug = (value: string) =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replaceAll('.', '-')
    .toLowerCase();

//===================================================================

const actionSlugs = new Map(
  ADMIN_AUDIT_ACTIONS.map((value) => [actionSlug(value), value])
);

//===================================================================

export type ActivityUrlContext = Readonly<{
  cabinet?: 'Admin' | 'Pharmacy';
  productRequestScoped?: boolean;
  productScoped?: boolean;
  clientScoped?: boolean;
  pharmacyScoped?: boolean;
  pharmacyOwnerScoped?: boolean;
  orderScoped?: boolean;
  commentScoped?: 'clients' | 'ownProducts';
}>;

//===================================================================

export const ADMIN_CLIENT_ACTIVITY_ACTIONS = [
  'client.account.created',
  'client.profile.updated',
  'client.status.changed',
  'client.adminComment.created',
  'client.adminComment.deleted',
] as const satisfies readonly AdminAuditAction[];

//===================================================================

// Product request filters use exact audit actions in every cabinet. Only the
// comment action differs by cabinet; the public URL is intentionally identical.
export function getProductRequestActivityActions({
  cabinet = 'Admin',
  productRequestScoped = false,
}: ActivityUrlContext = {}): readonly AdminAuditAction[] {
  return [
    'productRequest.status.changed',
    'productRequest.created',
    'productRequest.updated',

    ...(!productRequestScoped ? (['productRequest.deleted'] as const) : []),

    ...(cabinet === 'Admin'
      ? ([
          'productRequest.comment.created',
          'productRequest.comment.deleted',
        ] as const)
      : ([
          'productRequest.pharmacyComment.created',
          'productRequest.pharmacyComment.deleted',
        ] as const)),
  ];
}

//===================================================================

const requestActionSlugs: Partial<Record<AdminAuditAction, string>> = {
  'productRequest.status.changed': 'request-status-changed',
  'productRequest.created': 'request-created',
  'productRequest.updated': 'request-updated',
  'productRequest.deleted': 'request-deleted',
  'productRequest.comment.created': 'request-comment-created',
  'productRequest.comment.deleted': 'request-comment-deleted',
  'productRequest.pharmacyComment.created': 'request-comment-created',
  'productRequest.pharmacyComment.deleted': 'request-comment-deleted',
};

//===================================================================

// A small canonical catalog; the API expands status/data to the relevant
// lifecycle/document events without changing the stored audit records.
export function getPharmacyActivityActions({
  cabinet = 'Admin',
  pharmacyScoped = false,
}: ActivityUrlContext = {}): readonly AdminAuditAction[] {
  return [
    'pharmacy.created',

    ...(pharmacyScoped ? [] : (['pharmacy.deleted'] as const)),

    'pharmacy.profile.updated',
    'pharmacy.status.changed',

    ...(cabinet === 'Admin'
      ? (['pharmacy.comment.created', 'pharmacy.comment.deleted'] as const)
      : ([
          'pharmacy.pharmacyComment.created',
          'pharmacy.pharmacyComment.deleted',
        ] as const)),
  ];
}

//===================================================================

const pharmacyActionSlugs: Partial<Record<AdminAuditAction, string>> = {
  'pharmacy.status.changed': 'pharmacy-status-changed',
  'pharmacy.created': 'pharmacy-created',
  'pharmacy.profile.updated': 'pharmacy-updated',
  'pharmacy.deleted': 'pharmacy-deleted',
  'pharmacy.comment.created': 'pharmacy-comment-created',
  'pharmacy.comment.deleted': 'pharmacy-comment-deleted',
  'pharmacy.pharmacyComment.created': 'pharmacy-comment-created',
  'pharmacy.pharmacyComment.deleted': 'pharmacy-comment-deleted',
};

//===================================================================

const pharmacyOwnerActionSlugs: Partial<Record<AdminAuditAction, string>> = {
  'pharmacyOwner.account.created': 'pharmacy-owner-account-created',
  'pharmacyOwner.status.changed': 'pharmacy-owner-status-changed',
  'pharmacyOwner.profile.updated': 'pharmacy-owner-data-changed',
  'pharmacyOwner.comment.created': 'pharmacy-owner-comment-created',
  'pharmacyOwner.comment.deleted': 'pharmacy-owner-comment-deleted',
};

//===================================================================

export const PRODUCT_ACTIVITY_ACTIONS = [
  'product.created',
  'product.updated',
  'product.published',
  'product.deleted',
  'product.status.changed',
  'product.comment.created',
  'product.comment.deleted',
] as const satisfies readonly AdminAuditAction[];

//===================================================================

const PRIVATE_ORDER_ACTIVITY_ACTIONS = [
  'order.comment.created',
  'order.comment.deleted',
] as const satisfies readonly AdminAuditAction[];

//===================================================================

export function isPrivateOrderAuditAction(action: AdminAuditAction): boolean {
  return PRIVATE_ORDER_ACTIVITY_ACTIONS.some(
    (privateAction) => privateAction === action
  );
}

//===================================================================

export function getOrderActivityActions(
  context: ActivityUrlContext = {}
): readonly AdminAuditAction[] {
  return [
    'order.created',
    'order.updated',
    'order.status.changed',

    ...(context.cabinet === 'Pharmacy' ? PRIVATE_ORDER_ACTIVITY_ACTIONS : []),
  ];
}

//===================================================================

export const OWNER_ACTIVITY_ACTIONS = {
  positions: ['position.created', 'position.deleted', 'position.updated'],
  clients: ['client.comment.created', 'client.comment.deleted'],
  ownProducts: ['ownProduct.comment.created', 'ownProduct.comment.deleted'],

  employees: [
    'pharmacyEmployee.created',
    'pharmacyEmployee.updated',
    'pharmacyEmployee.deleted',
    'pharmacyEmployee.status.changed',
    'pharmacyEmployee.comment.created',
    'pharmacyEmployee.comment.deleted',
  ],
} as const satisfies Partial<
  Record<AdminAuditSection, readonly AdminAuditAction[]>
>;

//===================================================================

export function getOwnerActivityActions(
  section: string
): readonly AdminAuditAction[] | undefined {
  return Object.hasOwn(OWNER_ACTIVITY_ACTIONS, section)
    ? OWNER_ACTIVITY_ACTIONS[section as keyof typeof OWNER_ACTIVITY_ACTIONS]
    : undefined;
}

//===================================================================

function normalizeActivityFilters(
  state: ActivityUrlState,
  context: ActivityUrlContext
): ActivityUrlState {
  const ownerAction = getAdminPharmacyOwnerActivityAction(state.action);

  if (
    context.cabinet === 'Admin' &&
    !context.clientScoped &&
    !context.productScoped &&
    !context.pharmacyScoped &&
    !context.productRequestScoped &&
    !context.orderScoped &&
    (context.pharmacyOwnerScoped ||
      state.section === 'pharmacyOwners' ||
      (!state.section && ownerAction))
  ) {
    const section =
      state.section === 'pharmacyOwners' ||
      (!state.section &&
        (ownerAction || (context.pharmacyOwnerScoped && state.changeType)))
        ? 'pharmacyOwners'
        : '';

    const action = section
      ? ownerAction ||
        (state.changeType === 'status'
          ? 'pharmacyOwner.status.changed'
          : state.changeType === 'data'
            ? 'pharmacyOwner.profile.updated'
            : '')
      : '';

    return {
      ...state,

      section,
      action,
      changeType: '',

      actorType:
        state.actorType === 'pharmacyOwner'
          ? 'pharmacyEmployee'
          : context.pharmacyOwnerScoped && state.actorType === 'client'
            ? ''
            : state.actorType,

      ownerUserId: context.pharmacyOwnerScoped ? '' : state.ownerUserId,

      page:
        context.pharmacyOwnerScoped &&
        (!Number.isSafeInteger(state.page) ||
          state.page < 1 ||
          state.page > 10000)
          ? 1
          : state.page,
    };
  }

  if (context.clientScoped) {
    return {
      ...state,

      section: state.section === 'clients' ? 'clients' : '',

      action:
        state.section === 'clients'
          ? (ADMIN_CLIENT_ACTIVITY_ACTIONS.find(
              (action) => action === state.action
            ) ?? '')
          : '',

      changeType: '',

      actorType:
        state.actorType === 'employee' || state.actorType === 'client'
          ? state.actorType
          : '',

      ownerUserId: '',

      page:
        Number.isSafeInteger(state.page) &&
        state.page >= 1 &&
        state.page <= 10000
          ? state.page
          : 1,
    };
  }

  const scopedSection = context.productScoped
    ? 'products'
    : context.productRequestScoped
      ? 'productRequests'
      : context.pharmacyScoped
        ? 'pharmacies'
        : context.orderScoped
          ? 'orders'
          : context.commentScoped;

  const section =
    scopedSection && state.section !== scopedSection
      ? ''
      : context.cabinet === 'Pharmacy' &&
          (state.section === 'pharmacyOwners' || state.section === 'profile')
        ? 'employees'
        : state.section;

  const normalized =
    context.cabinet === 'Admin' || scopedSection
      ? {
          ...state,

          actorType:
            (context.orderScoped && state.actorType === 'employee') ||
            (scopedSection &&
              !context.orderScoped &&
              state.actorType === 'client')
              ? ('' as const)
              : state.actorType === 'pharmacyOwner'
                ? ('pharmacyEmployee' as const)
                : state.actorType,

          employeeUserId: state.employeeUserId,
          ownerUserId: scopedSection ? '' : state.ownerUserId,
        }
      : state;

  if (context.cabinet === 'Pharmacy') {
    const actions = getOwnerActivityActions(section);

    if (actions || context.commentScoped) {
      const legacyEmployeeAction =
        section === 'employees'
          ? state.action === 'pharmacyOwner.account.created'
            ? 'pharmacyEmployee.created'
            : state.action === 'pharmacyOwner.status.changed'
              ? 'pharmacyEmployee.status.changed'
              : state.action.startsWith('pharmacyOwner.') &&
                  !state.action.startsWith('pharmacyOwner.comment.')
                ? 'pharmacyEmployee.updated'
                : state.action
          : state.action;

      return {
        ...normalized,
        section,

        action:
          legacyEmployeeAction && actions?.includes(legacyEmployeeAction)
            ? legacyEmployeeAction
            : '',

        changeType: '',
        ...(context.commentScoped ? { actorType: '' } : {}),
      };
    }
  }

  if (context.cabinet === 'Admin' && section === 'clients') {
    return {
      ...normalized,
      section,

      action:
        ADMIN_CLIENT_ACTIVITY_ACTIONS.find(
          (action) => action === state.action
        ) ?? '',

      changeType: '',
    };
  }

  if (context.orderScoped || section === 'orders') {
    const action =
      context.orderScoped && state.section && state.section !== 'orders'
        ? ''
        : (getOrderActivityActions(context).find(
            (action) => action === state.action
          ) ?? '');

    return {
      ...normalized,
      section: context.orderScoped && action ? 'orders' : section,
      changeType: '',
      action,

      ...(context.orderScoped
        ? {
            actorType:
              normalized.actorType === 'pharmacyEmployee' ||
              normalized.actorType === 'client'
                ? normalized.actorType
                : '',

            employeeUserId: normalized.employeeUserId.toLowerCase(),

            page:
              Number.isSafeInteger(state.page) &&
              state.page >= 1 &&
              state.page <= 10000
                ? state.page
                : 1,
          }
        : {}),
    };
  }

  if (section === 'products') {
    return {
      ...normalized,
      section: 'products',
      changeType: '',

      action:
        PRODUCT_ACTIVITY_ACTIONS.find((action) => action === state.action) ??
        '',
    };
  }

  if (section !== 'productRequests' && section !== 'pharmacies') {
    if (
      scopedSection ||
      state.action.startsWith('product.') ||
      state.action.startsWith('productRequest.') ||
      state.action.startsWith('pharmacy.') ||
      state.action.startsWith('order.') ||
      (context.cabinet === 'Admin' &&
        state.action.startsWith('pharmacyOwner.')) ||
      (context.cabinet === 'Pharmacy' &&
        (state.action.startsWith('ownProduct.') ||
          state.action.startsWith('client.comment.') ||
          state.action.startsWith('pharmacyEmployee.') ||
          state.action.startsWith('position.'))) ||
      state.changeType
    )
      return { ...normalized, section, action: '', changeType: '' };

    return normalized;
  }

  const request = section === 'productRequests';

  const selectedAction =
    state.action ||
    (state.changeType === 'status'
      ? request
        ? 'productRequest.status.changed'
        : 'pharmacy.status.changed'
      : state.changeType === 'data'
        ? request
          ? 'productRequest.updated'
          : 'pharmacy.profile.updated'
        : '');

  const action =
    !request &&
    (selectedAction.startsWith('pharmacy.reactivation.') ||
      selectedAction === 'pharmacy.moderation.submitted' ||
      selectedAction === 'pharmacy.corrections.requested' ||
      selectedAction === 'pharmacy.verification.withdrawn' ||
      selectedAction === 'pharmacy.moderation.withdrawn')
      ? 'pharmacy.status.changed'
      : !request && selectedAction === 'pharmacy.registrationDocuments.attached'
        ? 'pharmacy.profile.updated'
        : selectedAction;

  const actions = request
    ? getProductRequestActivityActions(context)
    : getPharmacyActivityActions(context);

  return {
    ...normalized,
    section,
    action: action && actions.includes(action) ? action : '',
    changeType: '',
  };
}

//===================================================================

const sectionSlugs = new Map(
  ADMIN_AUDIT_SECTIONS.map((value) => [
    value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
    value,
  ])
);

//===================================================================

const actorSlugs = new Map(
  ADMIN_AUDIT_ACTOR_TYPES.map((value) => [
    value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
    value,
  ])
);

//===================================================================

// Accept the old URL without changing the internal API actor enum.
actorSlugs.set('admin-employee', 'employee');

//===================================================================

export function parseActivityUrl(
  segments: readonly string[] = [],
  context: ActivityUrlContext = {}
): ActivityUrlState {
  const next: {
    -readonly [K in keyof ActivityUrlState]: ActivityUrlState[K];
  } = { ...DEFAULT_ACTIVITY_URL_STATE };

  let selectedActionSlug: string | undefined;

  for (const segment of segments) {
    if (segment.startsWith('date-from-')) {
      const date = segment.slice('date-from-'.length);

      if (isCalendarDateString(date)) next.dateFrom = date;
    } else if (segment.startsWith('date-to-')) {
      const date = segment.slice('date-to-'.length);

      if (isCalendarDateString(date)) next.dateTo = date;
    } else if (segment.startsWith('change-type-')) {
      selectedActionSlug = segment.slice('change-type-'.length);
    } else if (segment === 'change-group-status') {
      next.changeType = 'status';
    } else if (segment === 'change-group-data') {
      next.changeType = 'data';
    } else if (segment.startsWith('changed-by-')) {
      next.actorType =
        actorSlugs.get(segment.slice('changed-by-'.length)) ?? '';
    } else if (segment.startsWith('section-')) {
      const section = sectionSlugs.get(segment.slice('section-'.length));

      next.section = section === 'profile' ? 'employees' : (section ?? '');
    } else if (
      segment.startsWith('employee-id-') ||
      segment.startsWith('actor-id-')
    ) {
      const id = segment.startsWith('actor-id-')
        ? segment.slice('actor-id-'.length)
        : segment.slice('employee-id-'.length);

      if (isValidObjectId(id)) next.employeeUserId = id;
    } else if (segment.startsWith('owner-id-')) {
      const id = segment.slice('owner-id-'.length);

      if (isValidObjectId(id)) next.ownerUserId = id;
    } else if (/^page-[1-9]\d*$/.test(segment)) {
      const page = Number(segment.slice(5));

      if (Number.isSafeInteger(page)) next.page = page;
    } else if (segment === 'per-page-50') next.perPage = 50;
    else if (segment === 'per-page-100') next.perPage = 100;
  }

  if (next.dateFrom && next.dateTo && next.dateFrom > next.dateTo) {
    next.dateFrom = '';
    next.dateTo = '';
  }

  if (selectedActionSlug !== undefined) {
    const requestAction =
      next.section === 'productRequests'
        ? getProductRequestActivityActions(context).find(
            (action) => requestActionSlugs[action] === selectedActionSlug
          )
        : undefined;

    const pharmacyAction =
      next.section === 'pharmacies'
        ? getPharmacyActivityActions(context).find(
            (action) => pharmacyActionSlugs[action] === selectedActionSlug
          )
        : undefined;
    const pharmacyOwnerAction =
      context.cabinet === 'Admin'
        ? (Object.keys(pharmacyOwnerActionSlugs) as AdminAuditAction[]).find(
            (action) => pharmacyOwnerActionSlugs[action] === selectedActionSlug
          )
        : undefined;

    next.action =
      requestAction ??
      pharmacyAction ??
      pharmacyOwnerAction ??
      actionSlugs.get(selectedActionSlug) ??
      '';

    next.changeType = '';

    // Older scoped Products links omitted the section segment. Preserve
    // their selected action, but leave a fresh activity page unfiltered.
    if (
      context.productScoped &&
      !segments.some((segment) => segment.startsWith('section-')) &&
      PRODUCT_ACTIVITY_ACTIONS.some((action) => action === next.action)
    ) {
      next.section = 'products';
    }

    // Older client-scoped URLs omitted their section. Keep them readable.
    if (
      context.clientScoped &&
      !segments.some((segment) => segment.startsWith('section-')) &&
      ADMIN_CLIENT_ACTIVITY_ACTIONS.some((action) => action === next.action)
    ) {
      next.section = 'clients';
    }
  }

  return normalizeActivityFilters(next, context);
}

//===================================================================

export function buildActivityUrl(
  input: ActivityUrlState,
  basePath: string,
  unifiedActorSearch = true,
  context: ActivityUrlContext = {}
): string {
  const state = normalizeActivityFilters(input, context);
  const segments: string[] = [];

  if (isCalendarDateString(state.dateFrom))
    segments.push(`date-from-${state.dateFrom}`);

  if (isCalendarDateString(state.dateTo))
    segments.push(`date-to-${state.dateTo}`);

  // Both entity sections precede their exact action.
  if (
    (context.clientScoped && state.section === 'clients') ||
    (context.productScoped && state.section === 'products') ||
    state.section === 'productRequests' ||
    state.section === 'pharmacies' ||
    (context.cabinet === 'Admin' && state.section === 'pharmacyOwners') ||
    state.section === 'orders' ||
    state.section === 'ownProducts' ||
    (context.cabinet === 'Pharmacy' &&
      Boolean(getOwnerActivityActions(state.section)))
  )
    segments.push(
      `section-${state.section.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
    );

  if (state.action && ADMIN_AUDIT_ACTIONS.includes(state.action))
    segments.push(
      `change-type-${requestActionSlugs[state.action] ?? pharmacyActionSlugs[state.action] ?? (context.cabinet === 'Admin' ? pharmacyOwnerActionSlugs[state.action] : undefined) ?? actionSlug(state.action)}`
    );

  if (state.changeType) segments.push(`change-group-${state.changeType}`);

  if (state.actorType && ADMIN_AUDIT_ACTOR_TYPES.includes(state.actorType))
    segments.push(
      `changed-by-${state.actorType === 'employee' ? 'admin-employee' : state.actorType.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
    );

  if (
    state.section &&
    !(context.clientScoped && state.section === 'clients') &&
    !(context.productScoped && state.section === 'products') &&
    state.section !== 'productRequests' &&
    state.section !== 'pharmacies' &&
    !(context.cabinet === 'Admin' && state.section === 'pharmacyOwners') &&
    state.section !== 'orders' &&
    state.section !== 'ownProducts' &&
    !(
      context.cabinet === 'Pharmacy' && getOwnerActivityActions(state.section)
    ) &&
    ADMIN_AUDIT_SECTIONS.includes(state.section)
  )
    segments.push(
      `section-${(state.section === 'profile' ? 'employees' : state.section).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
    );

  if (isValidObjectId(state.employeeUserId))
    segments.push(
      `${unifiedActorSearch ? 'actor' : 'employee'}-id-${state.employeeUserId}`
    );

  if (isValidObjectId(state.ownerUserId))
    segments.push(`owner-id-${state.ownerUserId}`);

  if (Number.isSafeInteger(state.page) && state.page > 1)
    segments.push(`page-${state.page}`);

  if (state.perPage === 50 || state.perPage === 100)
    segments.push(`per-page-${state.perPage}`);

  return segments.length ? `${basePath}/${segments.join('/')}` : basePath;
}
