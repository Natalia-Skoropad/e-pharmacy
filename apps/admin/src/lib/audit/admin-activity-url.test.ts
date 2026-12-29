import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildActivityUrl,
  getOrderActivityActions,
  parseActivityUrl,
  PRODUCT_ACTIVITY_ACTIONS,
} from '@e-pharmacy/validation/audit';

import {
  getPharmacyActivityActions,
  getProductRequestActivityActions,
} from '@e-pharmacy/validation/audit';

import {
  buildAdminActivityUrl,
  DEFAULT_ACTIVITY_URL_STATE,
  parseAdminActivityUrl,
  type ActivityUrlState,
} from './admin-activity-url';

//===================================================================

test('activity URL defaults to the clean canonical route', () => {
  assert.equal(
    buildAdminActivityUrl(DEFAULT_ACTIVITY_URL_STATE),
    '/admin/settings/activity'
  );

  assert.deepEqual(parseAdminActivityUrl(), DEFAULT_ACTIVITY_URL_STATE);
});

//===================================================================

test('all supported activity filters round-trip through readable segments', () => {
  const filters = {
    ...DEFAULT_ACTIVITY_URL_STATE,
    dateFrom: '2026-09-10',
    dateTo: '2026-10-09',
    action: 'pharmacyOwner.profile.updated' as const,
    actorType: 'employee' as const,
    section: 'pharmacyOwners' as const,
    employeeUserId: '507f191e810c19729de860ea',
    page: 3,
    perPage: 50 as const,
  };

  const url = buildAdminActivityUrl(filters);

  assert.equal(
    url,
    '/admin/settings/activity/date-from-2026-09-10/date-to-2026-10-09/section-pharmacy-owners/change-type-pharmacy-owner-data-changed/changed-by-admin-employee/actor-id-507f191e810c19729de860ea/page-3/per-page-50'
  );

  assert.deepEqual(parseAdminActivityUrl(url.split('/').slice(4)), filters);

  assert.deepEqual(
    parseAdminActivityUrl(
      url
        .replace('changed-by-admin-employee', 'changed-by-employee')
        .split('/')
        .slice(4)
    ),
    filters
  );

  for (const [slug, action] of [
    ['pharmacy-owner-photo-updated', 'pharmacyOwner.profile.updated'],
    ['pharmacy-owner-document-uploaded', 'pharmacyOwner.profile.updated'],
    ['pharmacy-owner-document-replaced', 'pharmacyOwner.profile.updated'],
    ['pharmacy-owner-document-deleted', 'pharmacyOwner.profile.updated'],
    [
      'pharmacy-owner-registration-documents-attached',
      'pharmacyOwner.account.created',
    ],
  ] as const) {
    for (const scoped of [false, true]) {
      const state = parseAdminActivityUrl(
        [`change-type-${slug}`],
        false,
        false,
        false,
        scoped
      );

      assert.equal(state.section, 'pharmacyOwners');
      assert.equal(state.action, action);

      assert.deepEqual(
        parseAdminActivityUrl(
          buildAdminActivityUrl(state, true, false, false, false, scoped)
            .split('/')
            .slice(4),
          false,
          false,
          false,
          scoped
        ),
        state
      );
    }
  }

  assert.equal(
    parseAdminActivityUrl(
      ['section-orders', 'change-type-order-created'],
      false,
      false,
      false,
      true
    ).action,
    ''
  );

  const unifiedUrl = buildAdminActivityUrl(filters, true);

  assert.ok(unifiedUrl.includes(`/actor-id-${filters.employeeUserId}`));

  assert.deepEqual(
    parseAdminActivityUrl(unifiedUrl.split('/').slice(4)),
    filters
  );
});

//===================================================================

test('legacy profile URL maps to Employees and invalid IDs are discarded', () => {
  const parsed = parseAdminActivityUrl([
    'section-profile',
    'owner-id-invalid',
    'page-0',
  ]);

  assert.equal(parsed.section, 'employees');
  assert.equal(parsed.ownerUserId, '');
  assert.equal(parsed.page, 1);

  assert.equal(
    buildAdminActivityUrl(parsed),
    '/admin/settings/activity/section-employees'
  );
});

//===================================================================

test('owner scope and change author are independent canonical filters', () => {
  const state = {
    ...DEFAULT_ACTIVITY_URL_STATE,
    ownerUserId: '507f1f77bcf86cd799439011',
  };

  assert.equal(
    buildAdminActivityUrl(state),
    '/admin/settings/activity/owner-id-507f1f77bcf86cd799439011'
  );

  assert.deepEqual(
    parseAdminActivityUrl(['owner-id-507f1f77bcf86cd799439011']),
    state
  );

  assert.equal(
    parseAdminActivityUrl(['changed-by-pharmacy-owner']).actorType,
    'pharmacyEmployee'
  );

  for (const [role, slug] of [
    ['employee', 'admin-employee'],
    ['pharmacyEmployee', 'pharmacy-employee'],
    ['client', 'client'],
  ] as const) {
    const state = { ...DEFAULT_ACTIVITY_URL_STATE, actorType: role };
    const url = buildAdminActivityUrl(state);

    assert.equal(url, `/admin/settings/activity/changed-by-${slug}`);
    assert.deepEqual(parseAdminActivityUrl(url.split('/').slice(4)), state);
  }
});

//===================================================================

test('pharmacy audit uses exact actions, short URLs and identical scoped filters', () => {
  const actions = [
    ['pharmacy.status.changed', 'pharmacy-status-changed'],
    ['pharmacy.created', 'pharmacy-created'],
    ['pharmacy.profile.updated', 'pharmacy-updated'],
    ['pharmacy.comment.created', 'pharmacy-comment-created'],
    ['pharmacy.comment.deleted', 'pharmacy-comment-deleted'],
  ] as const;

  for (const scoped of [false, true]) {
    const options = getPharmacyActivityActions({
      cabinet: 'Admin',
      pharmacyScoped: scoped,
    });

    assert.deepEqual(options, [
      'pharmacy.created',
      ...(!scoped ? ['pharmacy.deleted'] : []),
      'pharmacy.profile.updated',
      'pharmacy.status.changed',
      'pharmacy.comment.created',
      'pharmacy.comment.deleted',
    ]);

    assert.ok(!options.includes('pharmacy.pharmacyComment.created'));

    for (const [action, slug] of actions) {
      assert.ok(options.includes(action));

      const state: ActivityUrlState = {
        ...DEFAULT_ACTIVITY_URL_STATE,
        section: 'pharmacies',
        action,
        page: 2,
        actorType: 'pharmacyEmployee',
      };

      const url = buildAdminActivityUrl(state, scoped, false, scoped);

      assert.equal(
        url,
        `/admin/settings/activity/section-pharmacies/change-type-${slug}/changed-by-pharmacy-employee/page-2`
      );

      assert.deepEqual(
        parseAdminActivityUrl(url.split('/').slice(4), false, scoped),
        state
      );
    }

    assert.equal(
      parseAdminActivityUrl(
        ['section-pharmacies', 'change-group-status'],
        false,
        scoped
      ).action,
      'pharmacy.status.changed'
    );

    assert.equal(
      parseAdminActivityUrl(
        ['section-pharmacies', 'change-type-pharmacy-reactivation-requested'],
        false,
        scoped
      ).action,
      'pharmacy.status.changed'
    );

    assert.equal(
      parseAdminActivityUrl(
        [
          'section-pharmacies',
          'change-type-pharmacy-registration-documents-attached',
        ],
        false,
        scoped
      ).action,
      'pharmacy.profile.updated'
    );

    assert.equal(
      parseAdminActivityUrl(
        ['section-pharmacies', 'change-group-data'],
        false,
        scoped
      ).action,
      'pharmacy.profile.updated'
    );

    assert.equal(
      parseAdminActivityUrl(['change-type-pharmacy-created'], false, scoped)
        .action,
      ''
    );

    assert.equal(
      parseAdminActivityUrl(
        ['section-pharmacies', 'change-type-pharmacy-pharmacy-comment-created'],
        false,
        scoped
      ).action,
      ''
    );
  }

  assert.equal(
    parseAdminActivityUrl(['changed-by-client'], false, true).actorType,
    ''
  );

  assert.equal(
    parseAdminActivityUrl(['changed-by-pharmacy-owner'], false, true).actorType,
    'pharmacyEmployee'
  );

  assert.equal(
    parseAdminActivityUrl(['owner-id-507f1f77bcf86cd799439011'], false, true)
      .employeeUserId,
    ''
  );

  assert.equal(
    buildAdminActivityUrl({
      ...DEFAULT_ACTIVITY_URL_STATE,
      section: 'pharmacies',
      action: 'pharmacy.deleted',
    }),
    '/admin/settings/activity/section-pharmacies/change-type-pharmacy-deleted'
  );
});

//===================================================================

test('Admin product request filters use the same exact actions and short URLs in both views', () => {
  const actions = [
    ['productRequest.status.changed', 'request-status-changed'],
    ['productRequest.created', 'request-created'],
    ['productRequest.updated', 'request-updated'],
    ['productRequest.comment.created', 'request-comment-created'],
    ['productRequest.comment.deleted', 'request-comment-deleted'],
  ] as const;

  for (const scoped of [false, true]) {
    const available = getProductRequestActivityActions({
      cabinet: 'Admin',
      productRequestScoped: scoped,
    });

    assert.deepEqual(
      new Set(available),

      new Set([
        ...actions.map(([action]) => action),
        ...(!scoped ? ['productRequest.deleted'] : []),
      ])
    );

    for (const [action, slug] of actions) {
      const state: ActivityUrlState = {
        ...DEFAULT_ACTIVITY_URL_STATE,
        section: 'productRequests',
        action,
        page: 2,
        perPage: 50,
      };

      const path = buildAdminActivityUrl(state, scoped, scoped);

      assert.equal(
        path,
        `/admin/settings/activity/section-product-requests/change-type-${slug}/page-2/per-page-50`
      );

      assert.deepEqual(
        parseAdminActivityUrl(path.split('/').slice(4), scoped),
        state
      );
    }

    for (const [group, action] of [
      ['status', 'productRequest.status.changed'],
      ['data', 'productRequest.updated'],
    ] as const) {
      const state = parseAdminActivityUrl(
        [`change-group-${group}`, 'section-product-requests'],
        scoped
      );

      assert.equal(state.action, action);
      assert.equal(state.changeType, '');
    }

    assert.equal(
      parseAdminActivityUrl(['change-type-request-created'], scoped).action,
      ''
    );

    assert.equal(
      parseAdminActivityUrl(
        [
          'section-product-requests',
          'change-type-product-request-pharmacy-comment-created',
        ],
        scoped
      ).action,
      ''
    );

    assert.equal(
      parseAdminActivityUrl(
        ['section-product-requests', 'change-type-request-deleted'],
        scoped
      ).action,
      scoped ? '' : 'productRequest.deleted'
    );
  }

  assert.equal(
    buildAdminActivityUrl({
      ...DEFAULT_ACTIVITY_URL_STATE,
      section: 'productRequests',
      action: 'productRequest.deleted',
    }),
    '/admin/settings/activity/section-product-requests/change-type-request-deleted'
  );
});

//===================================================================

test('order actions round-trip with the same canonical URLs and independent owner scope', () => {
  for (const [action, slug] of [
    ['order.created', 'created'],
    ['order.updated', 'updated'],
    ['order.status.changed', 'status-changed'],
  ] as const) {
    for (const scoped of [false, true]) {
      const state: ActivityUrlState = {
        ...DEFAULT_ACTIVITY_URL_STATE,
        section: 'orders',
        action,
        actorType: 'client',
        employeeUserId: '507f191e810c19729de860ea',
        ownerUserId: scoped ? '' : '507f1f77bcf86cd799439011',
      };

      const url: string = buildAdminActivityUrl(
        state,
        true,
        false,
        false,
        scoped
      );

      assert.ok(url.includes(`/section-orders/change-type-order-${slug}`));

      assert.deepEqual(
        parseAdminActivityUrl(url.split('/').slice(4), false, false, scoped),
        state
      );
    }
  }

  assert.deepEqual(getOrderActivityActions({ cabinet: 'Admin' }), [
    'order.created',
    'order.updated',
    'order.status.changed',
  ]);

  for (const [action, slug] of [
    ['order.comment.created', 'comment-created'],
    ['order.comment.deleted', 'comment-deleted'],
  ] as const) {
    const segments = ['section-orders', `change-type-order-${slug}`];

    for (const scoped of [false, true]) {
      assert.equal(
        parseAdminActivityUrl(segments, false, false, scoped).action,
        ''
      );

      const state: ActivityUrlState = {
        ...DEFAULT_ACTIVITY_URL_STATE,
        section: 'orders',
        action,
      };

      assert.ok(
        !buildAdminActivityUrl(state, true, false, false, scoped).includes(
          'change-type-'
        )
      );

      const pharmacyContext = {
        cabinet: 'Pharmacy',
        orderScoped: scoped,
      } as const;

      assert.equal(parseActivityUrl(segments, pharmacyContext).action, action);
      assert.ok(getOrderActivityActions(pharmacyContext).includes(action));
    }
  }

  assert.equal(
    parseAdminActivityUrl(['changed-by-admin-employee'], false, false, true)
      .actorType,
    ''
  );
});

//===================================================================

test('Products exposes all six exact activity actions in global and scoped URLs', () => {
  const root = '/admin/products/507f191e810c19729de860e1/activity';
  const context = { cabinet: 'Admin', productScoped: true } as const;

  assert.equal(PRODUCT_ACTIVITY_ACTIONS.length, 7);

  for (const action of PRODUCT_ACTIVITY_ACTIONS) {
    const state: ActivityUrlState = {
      ...DEFAULT_ACTIVITY_URL_STATE,
      section: 'products',
      action,
    };

    assert.deepEqual(
      parseAdminActivityUrl(buildAdminActivityUrl(state).split('/').slice(4)),
      state
    );

    const path = buildActivityUrl(state, root, true, context);

    assert.ok(path.startsWith(`${root}/section-products/change-type-product-`));

    assert.deepEqual(
      parseActivityUrl(path.split('/').slice(5), context),
      state
    );
  }
});

//===================================================================

test('product activity starts without a section and requires it before filtering actions', () => {
  const root = '/admin/products/507f191e810c19729de860e1/activity';
  const context = { cabinet: 'Admin', productScoped: true } as const;

  assert.deepEqual(parseActivityUrl([], context), DEFAULT_ACTIVITY_URL_STATE);

  assert.equal(
    buildActivityUrl(
      { ...DEFAULT_ACTIVITY_URL_STATE, action: 'product.created' },
      root,
      true,
      context
    ),
    root
  );

  assert.equal(
    buildActivityUrl(
      { ...DEFAULT_ACTIVITY_URL_STATE, section: 'products' },
      root,
      true,
      context
    ),
    `${root}/section-products`
  );

  assert.equal(
    parseActivityUrl(
      ['section-pharmacies', 'change-type-product-created'],
      context
    ).action,
    ''
  );

  const legacy = parseActivityUrl(['change-type-product-created'], context);

  assert.equal(legacy.section, 'products');
  assert.equal(legacy.action, 'product.created');

  assert.equal(
    buildActivityUrl(legacy, root, true, context),
    `${root}/section-products/change-type-product-created`
  );
});

//===================================================================

test('Global Admin Clients activity filters exclude private Pharmacy comments', () => {
  const allowed = parseAdminActivityUrl([
    'section-clients',
    'change-type-client-admin-comment-created',
  ]);

  assert.equal(allowed.action, 'client.adminComment.created');

  assert.equal(
    parseAdminActivityUrl([
      'section-clients',
      'change-type-client-comment-created',
    ]).action,
    ''
  );

  assert.equal(
    parseAdminActivityUrl(['section-clients', 'changed-by-client']).actorType,
    'client'
  );
});

//===================================================================

test('Settings Clients audit supports exactly the five Admin event filters', () => {
  for (const [slug, action] of [
    ['client-account-created', 'client.account.created'],
    ['client-profile-updated', 'client.profile.updated'],
    ['client-status-changed', 'client.status.changed'],
    ['client-admin-comment-created', 'client.adminComment.created'],
    ['client-admin-comment-deleted', 'client.adminComment.deleted'],
  ] as const) {
    const state = parseAdminActivityUrl([
      'section-clients',
      `change-type-${slug}`,
    ]);

    assert.equal(state.section, 'clients');
    assert.equal(state.action, action);

    const url = buildAdminActivityUrl(state);

    assert.deepEqual(parseAdminActivityUrl(url.split('/').slice(4)), state);
  }

  for (const slug of [
    'client-comment-created',
    'client-comment-deleted',
    'product-created',
  ]) {
    assert.equal(
      parseAdminActivityUrl(['section-clients', `change-type-${slug}`]).action,
      ''
    );
  }
});
