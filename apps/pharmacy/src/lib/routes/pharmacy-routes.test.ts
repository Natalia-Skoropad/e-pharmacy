import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getPharmacyActivityActions,
  getOwnerActivityActions,
  getProductRequestActivityActions,
  type AdminAuditListItem,
} from '@e-pharmacy/validation/audit';

import {
  buildOwnerActivityUrl,
  buildScopedActivityUrl,
  parseScopedActivityUrl,
  parseOwnerActivityUrl,
  DEFAULT_OWNER_ACTIVITY_URL_STATE,
  type OwnerActivityUrlState,
} from '../activity/owner-activity-url';

import { ownerActivityNavigation } from '../activity/owner-activity-navigation';

import * as pharmacyRoutes from './pharmacy-routes';

//===================================================================

const {
  PHARMACY_ROUTES,
  getPharmacyAllProductPath,
  getPharmacyClientPath,
  getPharmacyOrderPath,
  getPharmacyNewOrderPath,
  getPharmacyProductPath,
  getPharmacyRequestPath,
  getOwnedPharmacyPath,
  matchPharmacyRoute,
} = pharmacyRoutes;

//===================================================================

const ENTITY_IDS = {
  order: '507f1f77bcf86cd799439011',
  client: '507f1f77bcf86cd799439012',
  product: '507f1f77bcf86cd799439013',
  allProduct: '507f1f77bcf86cd799439014',
  request: '507f1f77bcf86cd799439015',
} as const;

//===================================================================

test('exposes app-local pharmacy routes', () => {
  assert.deepEqual(PHARMACY_ROUTES, {
    ROOT: '/pharmacy',
    DASHBOARD: '/pharmacy/dashboard',
    ORDERS: '/pharmacy/orders',
    ORDER_NEW: '/pharmacy/orders/new',
    CLIENTS: '/pharmacy/clients',
    PRODUCTS: '/pharmacy/products',
    ALL_PRODUCTS: '/pharmacy/all-products',
    PRODUCT_REQUESTS: '/pharmacy/product-requests',
    PRODUCT_REQUEST_NEW: '/pharmacy/product-requests/new',
    PHARMACIES: '/pharmacy/pharmacies',
    PROFILE: '/pharmacy/profile',
    SETTINGS: '/pharmacy/settings',
    SETTINGS_EMPLOYEES: '/pharmacy/settings/employees',
    SETTINGS_POSITIONS: '/pharmacy/settings/positions',
    SETTINGS_ACTIVITY: '/pharmacy/settings/activity',
  });
});

//===================================================================

test('matches canonical route families without re-parsing section names in layout', () => {
  assert.deepEqual(matchPharmacyRoute('/pharmacy'), {
    family: 'dashboard',
    basePath: PHARMACY_ROUTES.DASHBOARD,
    segments: [],
  });

  assert.deepEqual(
    matchPharmacyRoute(`/pharmacy/dashboard/pharmacy-id-${ENTITY_IDS.order}`),
    {
      family: 'dashboard',
      basePath: PHARMACY_ROUTES.DASHBOARD,
      segments: [`pharmacy-id-${ENTITY_IDS.order}`],
    }
  );

  assert.equal(
    matchPharmacyRoute('/pharmacy/dashboard/pharmacy-id-invalid').family,
    'unknown'
  );

  assert.deepEqual(matchPharmacyRoute('/pharmacy/orders/status-new'), {
    family: 'orders',
    basePath: PHARMACY_ROUTES.ORDERS,
    segments: ['status-new'],
  });

  assert.deepEqual(
    matchPharmacyRoute(`/pharmacy/product-requests/${ENTITY_IDS.request}`),
    {
      family: 'product-requests',
      basePath: PHARMACY_ROUTES.PRODUCT_REQUESTS,
      segments: [ENTITY_IDS.request],
    }
  );

  for (const path of [
    '/pharmacy/settings',
    '/pharmacy/settings/positions/position-pharmacist/per-page-50',
    '/pharmacy/settings/activity/pharmacy-id-507f1f77bcf86cd799439011',
  ]) {
    assert.equal(matchPharmacyRoute(path).family, 'settings');
    assert.equal(matchPharmacyRoute(path).basePath, PHARMACY_ROUTES.SETTINGS);
  }

  assert.equal(
    matchPharmacyRoute('/pharmacy/settings-other').family,
    'unknown'
  );

  assert.deepEqual(matchPharmacyRoute('/pharmacy/unknown'), {
    family: 'unknown',
    basePath: null,
    segments: [],
  });
});

//===================================================================

test('builds dynamic routes only from validated entity IDs', () => {
  assert.equal(
    getPharmacyOrderPath(ENTITY_IDS.order),
    `/pharmacy/orders/details/order-id-${ENTITY_IDS.order}`
  );

  assert.equal(
    getPharmacyClientPath(` ${ENTITY_IDS.client} `),
    `/pharmacy/clients/${ENTITY_IDS.client}`
  );

  assert.equal(
    getPharmacyProductPath(ENTITY_IDS.product),
    `/pharmacy/products/${ENTITY_IDS.product}`
  );

  assert.equal(
    getPharmacyAllProductPath(ENTITY_IDS.allProduct),
    `/pharmacy/all-products/${ENTITY_IDS.allProduct}`
  );

  assert.equal(
    getOwnedPharmacyPath(ENTITY_IDS.request),
    `/pharmacy/pharmacies/${ENTITY_IDS.request}`
  );

  assert.equal(
    getPharmacyRequestPath(ENTITY_IDS.request),
    `/pharmacy/product-requests/${ENTITY_IDS.request}`
  );
});

//===================================================================

test('rejects empty and malformed dynamic route IDs', () => {
  for (const builder of [
    getPharmacyOrderPath,
    getPharmacyNewOrderPath,
    getPharmacyClientPath,
    getPharmacyProductPath,
    getPharmacyAllProductPath,
    getPharmacyRequestPath,
    getOwnedPharmacyPath,
  ]) {
    for (const invalidId of [
      '',
      '   ',
      'client-1',
      'product/1',
      '507f1f77bcf86cd79943901',
      '507f1f77bcf86cd79943901z',
    ]) {
      assert.throws(() => builder(invalidId), TypeError);
    }
  }
});

//===================================================================

test('does not expose a route builder for a missing request edit page', () => {
  assert.equal('getPharmacyRequestEditPath' in pharmacyRoutes, false);
});

//===================================================================

test('new order URL is explicitly bound to the chosen pharmacy', () => {
  assert.equal(
    getPharmacyNewOrderPath(ENTITY_IDS.request),
    `/pharmacy/orders/new/pharmacy-id-${ENTITY_IDS.request}`
  );
});

//===================================================================

// Owner activity retains only supported URL filters and never accepts an owner ID.
test('owner activity filters round-trip without an owner or pharmacy selector', () => {
  const state = {
    ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
    pharmacyId: '',
    section: 'pharmacies' as const,
    action: 'pharmacy.status.changed' as const,
    dateFrom: '2026-11-01',
    dateTo: '2026-11-28',
    actorType: 'employee' as const,
    page: 2,
    perPage: 50 as const,
  };

  const path = buildOwnerActivityUrl(state);

  assert.equal(
    path,
    `/pharmacy/settings/activity/date-from-2026-11-01/date-to-2026-11-28/section-pharmacies/change-type-pharmacy-status-changed/changed-by-admin-employee/page-2/per-page-50`
  );

  assert.deepEqual(parseOwnerActivityUrl(path.split('/').slice(4)), state);

  assert.deepEqual(
    parseOwnerActivityUrl(
      path
        .replace('changed-by-admin-employee', 'changed-by-employee')
        .split('/')
        .slice(4)
    ),
    state
  );

  const actorState = {
    ...state,
    actorType: 'client' as const,
    employeeUserId: ENTITY_IDS.client,
  };

  const actorPath = buildOwnerActivityUrl(actorState);

  assert.ok(actorPath.includes(`/actor-id-${ENTITY_IDS.client}`));

  assert.deepEqual(
    parseOwnerActivityUrl(actorPath.split('/').slice(4)),
    actorState
  );

  assert.equal(
    parseOwnerActivityUrl(['changed-by-pharmacy-owner']).actorType,
    'pharmacyEmployee'
  );

  const requestBase = `/pharmacy/product-requests/${ENTITY_IDS.request}/activity`;

  for (const action of [
    'productRequest.pharmacyComment.created',
    'productRequest.pharmacyComment.deleted',
  ] as const) {
    const scoped = {
      ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
      actorType: 'employee' as const,
      section: 'productRequests' as const,
      action,
    };

    const url = buildScopedActivityUrl(scoped, requestBase, 'productRequests');

    assert.ok(url.includes('/changed-by-admin-employee'));

    assert.deepEqual(
      parseScopedActivityUrl(
        url.slice(requestBase.length + 1).split('/'),
        'productRequests'
      ),
      scoped
    );
  }

  assert.equal(
    parseScopedActivityUrl(
      [
        'section-product-requests',
        'change-type-product-request-comment-created',
      ],
      'productRequests'
    ).action,
    ''
  );

  assert.equal(
    buildOwnerActivityUrl(DEFAULT_OWNER_ACTIVITY_URL_STATE),
    PHARMACY_ROUTES.SETTINGS_ACTIVITY
  );

  assert.deepEqual(
    parseOwnerActivityUrl([
      'pharmacy-id-invalid',
      `owner-id-${ENTITY_IDS.client}`,
      'page-0',
    ]),

    DEFAULT_OWNER_ACTIVITY_URL_STATE
  );

  assert.equal(
    buildOwnerActivityUrl({
      ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
      ownerUserId: ENTITY_IDS.client,
    }),

    PHARMACY_ROUTES.SETTINGS_ACTIVITY
  );
});

//===================================================================

test('owner activity links stay within the Pharmacy cabinet and preserve deleted snapshots', () => {
  const item: AdminAuditListItem = {
    id: ENTITY_IDS.order,
    actorUserId: ENTITY_IDS.client,
    actorNameSnapshot: 'Owner',
    action: 'pharmacy.created',
    section: 'pharmacies',
    entityType: 'pharmacy',
    entityId: ENTITY_IDS.request,
    entityLabelSnapshot: 'Example pharmacy',
    changedFields: [],
    requestId: 'request',
    createdAt: '2026-11-28T12:00:00Z',
  };

  assert.equal(
    ownerActivityNavigation.pageLocation(item)?.href,
    getOwnedPharmacyPath(ENTITY_IDS.request)
  );

  assert.equal(
    ownerActivityNavigation.pageLocation({
      ...item,
      action: 'pharmacy.deleted',
    })?.href,
    undefined
  );

  assert.equal(
    ownerActivityNavigation.pageLocation({
      ...item,
      entityType: 'position',
      section: 'positions',
    })?.href,

    PHARMACY_ROUTES.SETTINGS_POSITIONS
  );

  assert.equal(
    ownerActivityNavigation.sectionLocation({
      ...item,
      section: 'pharmacyOwners',
    }).label,
    'Employees'
  );

  assert.equal(
    ownerActivityNavigation.sectionLocation({
      ...item,
      section: 'pharmacyOwners',
    }).href,

    undefined
  );
});

//===================================================================

test('scoped history URL keeps fixed entity, excludes owner/pharmacy selectors, and round-trips filters', () => {
  const orderBase = `${getPharmacyOrderPath(ENTITY_IDS.order)}/history`;

  const state = parseScopedActivityUrl(
    [
      `owner-id-${ENTITY_IDS.client}`,
      `pharmacy-id-${ENTITY_IDS.request}`,
      `employee-id-${ENTITY_IDS.client}`,
      'change-type-order-updated',
      'section-orders',
      'date-from-2026-11-01',
      'page-2',
      'per-page-50',
    ],
    'orders'
  );

  assert.equal(state.pharmacyId, '');
  assert.equal(state.ownerUserId, '');
  assert.equal(state.action, 'order.updated');

  const canonical = buildScopedActivityUrl(state, orderBase, 'orders');

  assert.ok(canonical.includes(`/actor-id-${ENTITY_IDS.client}`));
  assert.doesNotMatch(canonical, /employee-id-/);

  assert.equal(
    pharmacyRoutes.getPharmacyOrderTabFromPath(canonical),
    'history'
  );

  assert.deepEqual(
    parseScopedActivityUrl(
      canonical.slice(orderBase.length + 1).split('/'),
      'orders'
    ),
    state
  );

  assert.equal(
    parseScopedActivityUrl(
      ['section-orders', 'change-type-order-status-changed'],
      'pharmacies'
    ).action,
    ''
  );

  assert.equal(
    parseScopedActivityUrl(
      ['section-pharmacies', 'change-group-data'],
      'productRequests'
    ).section,
    ''
  );
});

//===================================================================

test('Pharmacy request action filters share exact actions and canonical URLs across Settings and request details', () => {
  const requestBase = `/pharmacy/product-requests/${ENTITY_IDS.request}/activity`;

  const actions = [
    ['productRequest.status.changed', 'request-status-changed'],
    ['productRequest.created', 'request-created'],
    ['productRequest.updated', 'request-updated'],
    ['productRequest.pharmacyComment.created', 'request-comment-created'],
    ['productRequest.pharmacyComment.deleted', 'request-comment-deleted'],
  ] as const;

  for (const scoped of [false, true]) {
    assert.deepEqual(
      getProductRequestActivityActions({
        cabinet: 'Pharmacy',
        productRequestScoped: scoped,
      }),

      [
        ...actions.map(([action]) => action).slice(0, 3),
        ...(!scoped ? ['productRequest.deleted'] : []),
        ...actions.map(([action]) => action).slice(3),
      ]
    );

    const base = scoped ? requestBase : PHARMACY_ROUTES.SETTINGS_ACTIVITY;

    const parse = (segments: string[]) =>
      scoped
        ? parseScopedActivityUrl(segments, 'productRequests')
        : parseOwnerActivityUrl(segments);

    for (const [action, slug] of actions) {
      const state: OwnerActivityUrlState = {
        ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
        section: 'productRequests',
        action,
        actorType: 'employee',
        page: 2,
        perPage: 50,
      };

      const url = scoped
        ? buildScopedActivityUrl(state, base, 'productRequests')
        : buildOwnerActivityUrl(state);

      assert.equal(
        url,
        `${base}/section-product-requests/change-type-${slug}/changed-by-admin-employee/page-2/per-page-50`
      );

      assert.deepEqual(parse(url.slice(base.length + 1).split('/')), state);
    }

    assert.equal(parse(['change-type-request-created']).action, '');

    assert.equal(
      parse(['section-product-requests', 'change-type-request-deleted']).action,
      scoped ? '' : 'productRequest.deleted'
    );

    assert.equal(
      parse([
        'section-product-requests',
        'change-type-product-request-comment-created',
      ]).action,
      ''
    );

    assert.equal(
      parse(['change-group-status', 'section-product-requests']).action,
      'productRequest.status.changed'
    );

    assert.equal(
      parse(['change-group-data', 'section-product-requests']).action,
      'productRequest.updated'
    );

    assert.equal(
      parse(['change-type-product-request-updated', 'section-product-requests'])
        .action,
      'productRequest.updated'
    );
  }
});

//===================================================================

test('Pharmacy activity uses identical exact action URLs in Settings and pharmacy details', () => {
  const pharmacyBase = `/pharmacy/pharmacies/${ENTITY_IDS.request}/activity`;

  const actions = [
    ['pharmacy.status.changed', 'pharmacy-status-changed'],
    ['pharmacy.created', 'pharmacy-created'],
    ['pharmacy.profile.updated', 'pharmacy-updated'],
    ['pharmacy.pharmacyComment.created', 'pharmacy-comment-created'],
    ['pharmacy.pharmacyComment.deleted', 'pharmacy-comment-deleted'],
  ] as const;

  for (const scoped of [false, true]) {
    const options = getPharmacyActivityActions({
      cabinet: 'Pharmacy',
      pharmacyScoped: scoped,
    });

    assert.deepEqual(options, [
      'pharmacy.created',
      ...(!scoped ? ['pharmacy.deleted'] : []),
      'pharmacy.profile.updated',
      'pharmacy.status.changed',
      'pharmacy.pharmacyComment.created',
      'pharmacy.pharmacyComment.deleted',
    ]);

    assert.ok(!options.includes('pharmacy.comment.created'));

    const base = scoped ? pharmacyBase : PHARMACY_ROUTES.SETTINGS_ACTIVITY;

    const parse = (segments: string[]) =>
      scoped
        ? parseScopedActivityUrl(segments, 'pharmacies')
        : parseOwnerActivityUrl(segments);

    for (const [action, slug] of actions) {
      assert.ok(options.includes(action));

      const state: OwnerActivityUrlState = {
        ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
        section: 'pharmacies',
        action,
        actorType: 'employee',
        page: 2,
      };

      const path: string = scoped
        ? buildScopedActivityUrl(state, base, 'pharmacies')
        : buildOwnerActivityUrl(state);

      assert.equal(
        path,
        `${base}/section-pharmacies/change-type-${slug}/changed-by-admin-employee/page-2`
      );

      assert.deepEqual(parse(path.slice(base.length + 1).split('/')), state);
    }

    assert.equal(parse(['change-type-pharmacy-created']).action, '');

    assert.equal(
      parse(['section-pharmacies', 'change-group-status']).action,
      'pharmacy.status.changed'
    );

    assert.equal(
      parse([
        'section-pharmacies',
        'change-type-pharmacy-reactivation-requested',
      ]).action,
      'pharmacy.status.changed'
    );

    assert.equal(
      parse([
        'section-pharmacies',
        'change-type-pharmacy-registration-documents-attached',
      ]).action,
      'pharmacy.profile.updated'
    );

    assert.equal(
      parse(['section-pharmacies', 'change-group-data']).action,
      'pharmacy.profile.updated'
    );

    assert.equal(
      parse(['section-pharmacies', 'change-type-pharmacy-comment-deleted'])
        .action,
      'pharmacy.pharmacyComment.deleted'
    );
  }

  assert.equal(
    parseScopedActivityUrl(['changed-by-client'], 'pharmacies').actorType,
    ''
  );

  assert.equal(
    parseScopedActivityUrl(['changed-by-pharmacy-owner'], 'pharmacies')
      .actorType,
    'pharmacyEmployee'
  );

  assert.equal(
    buildOwnerActivityUrl({
      ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
      section: 'productRequests',
      action: 'productRequest.deleted',
    }),
    '/pharmacy/settings/activity/section-product-requests/change-type-request-deleted'
  );
});

//===================================================================

test('all five order actions share the same scoped and global URL contract', () => {
  const orderBase = `${getPharmacyOrderPath(ENTITY_IDS.order)}/history`;

  for (const action of [
    'order.created',
    'order.updated',
    'order.status.changed',
    'order.comment.created',
    'order.comment.deleted',
  ] as const) {
    for (const scoped of [false, true]) {
      const state: OwnerActivityUrlState = {
        ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
        section: 'orders',
        action,
        actorType: 'client',
      };

      const base = scoped ? orderBase : PHARMACY_ROUTES.SETTINGS_ACTIVITY;

      const url: string = scoped
        ? buildScopedActivityUrl(state, base, 'orders')
        : buildOwnerActivityUrl(state);

      assert.ok(
        url.includes(
          `/section-orders/change-type-${action.replaceAll('.', '-')}`
        )
      );

      const segments = url.slice(base.length + 1).split('/');

      assert.deepEqual(
        scoped
          ? parseScopedActivityUrl(segments, 'orders')
          : parseOwnerActivityUrl(segments),
        state
      );
    }
  }

  assert.equal(
    parseScopedActivityUrl(['changed-by-admin-employee'], 'orders').actorType,
    ''
  );

  assert.equal(
    parseOwnerActivityUrl([`pharmacy-id-${ENTITY_IDS.request}`]).pharmacyId,
    ''
  );
});

//===================================================================

test('owner audit catalogs are stable even without recorded events', () => {
  assert.deepEqual(getOwnerActivityActions('positions'), [
    'position.created',
    'position.deleted',
    'position.updated',
  ]);

  assert.deepEqual(getOwnerActivityActions('employees'), [
    'pharmacyEmployee.created',
    'pharmacyEmployee.updated',
    'pharmacyEmployee.deleted',
    'pharmacyEmployee.status.changed',
    'pharmacyEmployee.comment.created',
    'pharmacyEmployee.comment.deleted',
  ]);

  for (const [section, prefix, base] of [
    [
      'clients',
      'client.comment',
      `${getPharmacyClientPath(ENTITY_IDS.client)}/activity`,
    ],
    [
      'ownProducts',
      'ownProduct.comment',
      `${getPharmacyProductPath(ENTITY_IDS.product)}/activity`,
    ],
  ] as const) {
    const actions = getOwnerActivityActions(section);

    assert.deepEqual(actions, [`${prefix}.created`, `${prefix}.deleted`]);

    for (const action of actions ?? []) {
      const state: OwnerActivityUrlState = {
        ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
        section,
        action,
      };

      const path: string = buildScopedActivityUrl(state, base, section);

      assert.deepEqual(
        parseScopedActivityUrl(path.slice(base.length + 1).split('/'), section),
        state
      );

      const globalPath: string = buildOwnerActivityUrl(state);

      assert.deepEqual(
        parseOwnerActivityUrl(
          globalPath
            .slice(PHARMACY_ROUTES.SETTINGS_ACTIVITY.length + 1)
            .split('/')
        ),
        state
      );

      const withActor = parseScopedActivityUrl(
        [
          ...path.slice(base.length + 1).split('/'),
          `actor-id-${ENTITY_IDS.client}`,
          'changed-by-client',
        ],
        section
      );

      assert.equal(withActor.employeeUserId, ENTITY_IDS.client);
      assert.equal(withActor.actorType, '');

      const authorPath: string = buildScopedActivityUrl(
        withActor,
        base,
        section
      );

      assert.ok(authorPath.includes(`/actor-id-${ENTITY_IDS.client}`));

      assert.deepEqual(
        parseScopedActivityUrl(
          authorPath.slice(base.length + 1).split('/'),
          section
        ),
        withActor
      );

      const authorOnly = parseScopedActivityUrl(
        [`actor-id-${ENTITY_IDS.client}`],
        section
      );

      assert.equal(authorOnly.employeeUserId, ENTITY_IDS.client);
    }

    assert.equal(
      parseScopedActivityUrl(
        ['section-orders', 'change-type-order-created'],
        section
      ).action,
      ''
    );
  }

  assert.equal(parseOwnerActivityUrl(['section-profile']).section, 'employees');

  assert.equal(
    parseOwnerActivityUrl(['section-pharmacy-owners']).section,
    'employees'
  );
});
