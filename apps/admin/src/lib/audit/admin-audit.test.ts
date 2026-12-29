import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';

import {
  parseAdminAuditActorsResponse,
  getAdminAuditActorTypeLabel,
  getAuditOrderRejectionSource,
  parseAdminAuditDetailsResponse,
  parseAdminAuditListResponse,
} from '@e-pharmacy/validation/audit';

import {
  getAdminAuditLogs,
  getAdminAuditActors,
  getAdminAuditLogDetails,
} from '@/lib/api/browser/admin-audit.api';

import {
  getAdminPharmacyOwnerActivity,
  getAdminPharmacyOwnerActivityActors,
  getAdminPharmacyOwnerActivityDetails,
} from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  getAdminAuditActionLabel,
  getAdminAuditDisplayType,
  getAdminAuditChangeTone,
  getAdminAuditStatusTransitionLabel,
} from './admin-audit-presentation';

//===================================================================

const item = {
  id: '507f1f77bcf86cd799439011',
  actorUserId: '507f1f77bcf86cd799439012',
  actorNameSnapshot: 'Natalia',
  action: 'pharmacy.status.changed',
  section: 'pharmacies',
  entityType: 'pharmacy',
  entityId: '507f1f77bcf86cd799439013',
  entityLabelSnapshot: 'Pharmacy ABC',
  changedFields: ['status'],
  requestId: 'req-1',
  createdAt: '2026-09-24T10:00:00.000Z',
};

//===================================================================

test('backfilled pharmacy-created audit entries remain parseable in all Activity history views', () => {
  const created = {
    ...item,
    action: 'pharmacy.created',
    section: 'pharmacies',
    entityType: 'pharmacy',
    changedFields: ['name', 'status'],
  };

  const parsed = parseAdminAuditListResponse({
    items: [created],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
    availableActions: ['pharmacy.created'],
    availableSections: ['pharmacies'],
  });

  assert.equal(parsed.items[0]?.action, 'pharmacy.created');
  assert.deepEqual(parsed.availableActions, ['pharmacy.created']);

  assert.equal(
    getAdminAuditActionLabel(parsed.items[0]!.action),
    'Pharmacy created'
  );

  assert.equal(getAdminAuditChangeTone(parsed.items[0]!), 'success');
});

//===================================================================

test('audit list parser accepts the canonical paginated contract', () => {
  assert.equal(
    parseAdminAuditListResponse({
      items: [item],
      page: 1,
      perPage: 20,
      total: 1,
      totalPages: 1,
      earliestCreatedAt: '2026-09-24',
    }).items[0]?.action,

    'pharmacy.status.changed'
  );
});

//===================================================================

test('audit list parser keeps status transition metadata and reason text', () => {
  const parsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        statusBefore: 'active',
        statusAfter: 'blocked',
        reason: 'Verification documents expired.',
      },
    ],

    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(parsed.items[0]?.statusBefore, 'active');
  assert.equal(parsed.items[0]?.statusAfter, 'blocked');
  assert.equal(parsed.items[0]?.reason, 'Verification documents expired.');
});

//===================================================================

test('audit list parser accepts canonical Stage 10 profile and document actions', () => {
  const parsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        action: 'adminEmployee.profile.updated',
        section: 'profile',
        entityType: 'adminEmployee',
      },
    ],

    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(parsed.earliestCreatedAt, '2026-09-24');
  assert.equal(parsed.items[0]?.action, 'adminEmployee.profile.updated');
  assert.equal(parsed.items[0]?.section, 'profile');
  assert.equal(parsed.items[0]?.entityType, 'adminEmployee');

  const documentParsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        action: 'adminEmployee.document.uploaded',
        section: 'profile',
        entityType: 'adminEmployeeDocument',
      },
    ],

    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(
    documentParsed.items[0]?.action,
    'adminEmployee.document.uploaded'
  );

  assert.equal(documentParsed.items[0]?.entityType, 'adminEmployeeDocument');
});

//===================================================================

test('audit parser accepts pharmacy owner lifecycle events', () => {
  const parsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        action: 'pharmacyOwner.status.changed',
        section: 'pharmacyOwners',
        entityType: 'pharmacyOwner',
        entityId: '507f1f77bcf86cd799439088',
        entityLabelSnapshot: 'Owner Example',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: '507f1f77bcf86cd799439088',
        statusBefore: 'new',
        statusAfter: 'active',
        changedFields: ['status'],
      },
    ],

    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(parsed.items[0]?.action, 'pharmacyOwner.status.changed');
  assert.equal(parsed.items[0]?.section, 'pharmacyOwners');
  assert.equal(parsed.items[0]?.entityType, 'pharmacyOwner');
  assert.equal(parsed.items[0]?.scopeEntityType, 'pharmacyOwner');
  assert.equal(parsed.items[0]?.scopeEntityId, '507f1f77bcf86cd799439088');

  assert.equal(
    getAdminAuditActionLabel(parsed.items[0]!.action),
    'Pharmacy owner status changed'
  );
});

//===================================================================

test('audit parser accepts owner account creation and registration document events', () => {
  const parsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        action: 'pharmacyOwner.account.created',
        section: 'pharmacyOwners',
        entityType: 'pharmacyOwner',
        entityId: '507f1f77bcf86cd799439088',
        entityLabelSnapshot: 'Owner Example',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: '507f1f77bcf86cd799439088',
        statusAfter: 'new',
        changedFields: ['email', 'name', 'phone', 'status'],
      },
      {
        ...item,

        id: '507f1f77bcf86cd799439089',
        action: 'pharmacy.registrationDocuments.attached',
        section: 'pharmacies',
        entityType: 'pharmacy',
        entityId: '507f1f77bcf86cd799439090',
        entityLabelSnapshot: 'owner@example.com',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: '507f1f77bcf86cd799439088',
        changedFields: ['documentCount', 'registrationDocuments'],
      },
    ],

    page: 1,
    perPage: 20,
    total: 2,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(parsed.items[0]?.action, 'pharmacyOwner.account.created');

  assert.equal(
    getAdminAuditActionLabel(parsed.items[0]!.action),
    'Pharmacy owner account created'
  );

  assert.equal(
    parsed.items[1]?.action,
    'pharmacy.registrationDocuments.attached'
  );

  assert.equal(
    getAdminAuditActionLabel(parsed.items[1]!.action),
    'Registration documents attached'
  );
});

//===================================================================

test('audit parser accepts reserved owner document and comment actions', () => {
  const parsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        action: 'pharmacyOwner.document.uploaded',
        section: 'pharmacyOwners',
        entityType: 'pharmacyOwnerDocument',
        entityId: '507f1f77bcf86cd799439081',
        entityLabelSnapshot: 'License.pdf',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: '507f1f77bcf86cd799439088',
        changedFields: ['name', 'size', 'type'],
      },
      {
        ...item,

        id: '507f1f77bcf86cd799439082',
        action: 'pharmacyOwner.comment.created',
        section: 'pharmacyOwners',
        entityType: 'pharmacyOwnerComment',
        entityId: '507f1f77bcf86cd799439083',
        entityLabelSnapshot: 'Admin comment',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: '507f1f77bcf86cd799439088',
        changedFields: ['text'],
      },
    ],

    page: 1,
    perPage: 20,
    total: 2,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(parsed.items[0]?.entityType, 'pharmacyOwnerDocument');
  assert.equal(parsed.items[1]?.entityType, 'pharmacyOwnerComment');

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.registrationDocuments.attached'),
    'Pharmacy owner account created'
  );

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.status.changed'),
    'Status changed'
  );

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.document.uploaded'),
    'Data changed'
  );

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.photo.updated'),
    'Data changed'
  );

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.comment.created'),
    'Comment created'
  );

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.comment.deleted'),
    'Comment deleted'
  );

  assert.equal(
    getAdminAuditDisplayType('pharmacyOwner.document.uploaded', 'Pharmacy'),
    getAdminAuditActionLabel('pharmacyOwner.document.uploaded')
  );

  assert.equal(
    getAdminAuditChangeTone({ action: 'pharmacyOwner.document.uploaded' }),
    getAdminAuditChangeTone({ action: 'pharmacyOwner.profile.updated' })
  );
});

//===================================================================

test('audit parser rejects a partial owner scope', () => {
  assert.throws(
    () =>
      parseAdminAuditListResponse({
        items: [
          {
            ...item,
            scopeEntityType: 'pharmacyOwner',
          },
        ],

        page: 1,
        perPage: 20,
        total: 1,
        totalPages: 1,
        earliestCreatedAt: '2026-09-24',
      }),
    /invalid audit item/i
  );
});

//===================================================================

test('audit parsers fail closed for unknown actions and unsafe snapshot values', () => {
  assert.throws(
    () =>
      parseAdminAuditListResponse({
        items: [{ ...item, action: 'everything.destroyed' }],
        page: 1,
        perPage: 20,
        total: 1,
        totalPages: 1,
        earliestCreatedAt: '2026-09-24',
      }),
    /invalid audit item/i
  );

  assert.throws(
    () =>
      parseAdminAuditListResponse({
        items: [{ ...item, section: 'somewhere' }],
        page: 1,
        perPage: 20,
        total: 1,
        totalPages: 1,
        earliestCreatedAt: '2026-09-24',
      }),
    /invalid audit item/i
  );

  assert.throws(
    () =>
      parseAdminAuditDetailsResponse({
        auditLog: {
          ...item,
          before: { status: { nested: true } },
          after: { status: 'active' },
        },
      }),
    /invalid audit snapshot value/i
  );
});

//===================================================================

test('audit list parser validates earliest audit date metadata', () => {
  assert.throws(
    () =>
      parseAdminAuditListResponse({
        items: [item],
        page: 1,
        perPage: 20,
        total: 1,
        totalPages: 1,
        earliestCreatedAt: '2026-99-99',
      }),
    /invalid audit pagination response/i
  );

  assert.equal(
    parseAdminAuditListResponse({
      items: [],
      page: 1,
      perPage: 20,
      total: 0,
      totalPages: 0,
      earliestCreatedAt: null,
    }).earliestCreatedAt,
    null
  );
});

//===================================================================

test('audit actor parser accepts admin, pharmacy-owner, and pharmacy-employee actors without private address data', () => {
  const parsed = parseAdminAuditActorsResponse({
    items: [
      {
        id: '507f1f77bcf86cd799439012',
        name: 'Natalia',
        email: 'natalia@example.com',
        phone: '+380501112233',
        pictureUrl: 'https://example.com/photo.jpg',
        role: 'admin',
        actorType: 'employee',
        status: 'active',
      },
      {
        id: '507f1f77bcf86cd799439088',
        name: 'Owner Example',
        email: 'owner@example.com',
        phone: '+380501112244',
        role: 'pharmacy',
        actorType: 'pharmacyOwner',
        status: 'new',
      },
      {
        id: '507f1f77bcf86cd799439089',
        name: 'Pharmacy Employee',
        email: 'pharmacy.employee@example.com',
        phone: '+380501112255',
        role: 'pharmacy',
        actorType: 'pharmacyEmployee',
        status: 'active',
      },
    ],
  });

  assert.equal(parsed.items[0]?.name, 'Natalia');
  assert.equal(parsed.items[0]?.status, 'active');
  assert.equal(parsed.items[0]?.actorType, 'employee');
  assert.equal(parsed.items[1]?.actorType, 'pharmacyOwner');
  assert.equal(parsed.items[1]?.status, 'new');
  assert.equal(parsed.items[2]?.actorType, 'pharmacyEmployee');
  assert.equal(parsed.items[2]?.status, 'active');

  const clientActor = parseAdminAuditActorsResponse({
    items: [
      {
        id: '507f1f77bcf86cd799439090',
        name: 'Client Example',
        role: 'client',
        actorType: 'client',
        status: 'active',
        pictureUrl: '/api/media/507f1f77bcf86cd799439090/large',
      },
    ],

    historicalActors: [
      { id: '507f1f77bcf86cd799439091', name: 'Former account' },
    ],
  });

  assert.equal(clientActor.items[0]?.actorType, 'client');

  assert.equal(
    clientActor.items[0]?.pictureUrl,
    '/api/media/507f1f77bcf86cd799439090/large'
  );

  assert.equal(clientActor.historicalActors?.[0]?.name, 'Former account');
  assert.equal(getAdminAuditActorTypeLabel('employee'), 'Admin employee');

  assert.equal(
    getAdminAuditActorTypeLabel('pharmacyOwner'),
    'Pharmacy employee'
  );

  assert.equal(
    getAdminAuditActorTypeLabel('pharmacyEmployee'),
    'Pharmacy employee'
  );

  assert.equal(getAdminAuditActorTypeLabel('client'), 'Client');

  assert.throws(
    () =>
      parseAdminAuditActorsResponse({
        items: [
          {
            id: '507f1f77bcf86cd799439012',
            name: 'Natalia',
            email: 'natalia@example.com',
            phone: '+380501112233',
            address: 'Private address',
            role: 'admin',
            actorType: 'employee',
            status: 'active',
          },
        ],
      }),
    /invalid audit actor/i
  );

  assert.throws(
    () =>
      parseAdminAuditActorsResponse({
        items: [
          {
            id: '507f1f77bcf86cd799439012',
            name: 'Natalia',
            email: 'natalia@example.com',
            phone: '+380501112233',
            role: 'admin',
            actorType: 'employee',
            status: 'deleted',
          },
        ],
      }),
    /invalid audit actor/i
  );

  assert.throws(
    () =>
      parseAdminAuditActorsResponse({
        items: [
          {
            id: '507f1f77bcf86cd799439012',
            name: 'Natalia',
            email: 'natalia@example.com',
            phone: '+380501112233',
            role: 'admin',
            actorType: 'pharmacyOwner',
            status: 'active',
          },
        ],
      }),
    /invalid audit actor/i
  );
});

//===================================================================

test('audit list parser renders product-category and position dictionary events', () => {
  const parsed = parseAdminAuditListResponse({
    items: [
      {
        ...item,

        action: 'productCategory.updated',
        section: 'categories',
        entityType: 'productCategory',
        entityLabelSnapshot: 'Baby care',
        changedFields: ['name', 'slug', 'color'],
      },
      {
        ...item,

        id: '507f1f77bcf86cd799439099',
        action: 'position.deleted',
        section: 'positions',
        entityType: 'position',
        entityLabelSnapshot: 'Manager',
        changedFields: ['exists', 'name'],
      },
    ],

    page: 1,
    perPage: 20,
    total: 2,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  });

  assert.equal(parsed.items[0]?.action, 'productCategory.updated');
  assert.equal(parsed.items[0]?.section, 'categories');
  assert.equal(parsed.items[0]?.entityType, 'productCategory');
  assert.equal(parsed.items[1]?.action, 'position.deleted');
  assert.equal(parsed.items[1]?.section, 'positions');
  assert.equal(parsed.items[1]?.entityType, 'position');
});

//===================================================================

test('audit change presentation uses CRUD colors and target status colors', () => {
  assert.equal(
    getAdminAuditChangeTone({ action: 'position.created' }),
    'success'
  );

  assert.equal(
    getAdminAuditChangeTone({ action: 'position.updated' }),
    'pending'
  );

  assert.equal(
    getAdminAuditChangeTone({ action: 'position.deleted' }),
    'danger'
  );

  assert.equal(
    getAdminAuditChangeTone({
      action: 'pharmacy.status.changed',
      statusAfter: 'blocked',
    }),
    'danger'
  );

  assert.equal(
    getAdminAuditChangeTone({
      action: 'pharmacy.status.changed',
      statusAfter: 'active',
    }),
    'success'
  );

  assert.equal(
    getAdminAuditStatusTransitionLabel({
      statusBefore: 'active',
      statusAfter: 'blocked',
    }),
    'Active → Blocked'
  );
});

//===================================================================

test('approved pharmacy lifecycle audit actions remain visible to Admin after review withdrawal or reactivation', () => {
  const events = [
    ['pharmacy.verification.withdrawn', 'Pharmacy verification cancelled'],
    ['pharmacy.moderation.withdrawn', 'Pharmacy moderation cancelled'],
    ['pharmacy.reactivation.withdrawn', 'Pharmacy reactivation cancelled'],
    ['pharmacy.reactivation.requested', 'Pharmacy reactivation requested'],
    ['pharmacy.reactivation.rejected', 'Pharmacy reactivation rejected'],
  ] as const;

  for (const [action, tone] of [
    ['productRequest.pharmacyComment.created', 'success'],
    ['productRequest.pharmacyComment.deleted', 'danger'],
    ['productRequest.comment.created', 'success'],
    ['productRequest.comment.deleted', 'danger'],
  ] as const) {
    assert.equal(getAdminAuditChangeTone({ action }), tone);

    assert.match(
      getAdminAuditActionLabel(action),
      /comment (created|deleted)$/
    );

    const parsed = parseAdminAuditListResponse({
      items: [
        {
          ...item,

          action,
          section: 'productRequests',

          entityType: action.includes('pharmacyComment')
            ? 'productRequestPharmacyComment'
            : 'productRequestAdminComment',
        },
      ],

      page: 1,
      perPage: 20,
      total: 1,
      totalPages: 1,
      earliestCreatedAt: '2026-09-24',
      availableActions: [action],
    });

    assert.equal(parsed.items[0]?.action, action);
    assert.deepEqual(parsed.availableActions, [action]);
  }

  for (const [action, label] of events) {
    const parsed = parseAdminAuditListResponse({
      items: [
        {
          ...item,

          action,
          statusBefore: 'blocked',
          statusAfter: 'on_reactivation',
        },
      ],

      page: 1,
      perPage: 20,
      total: 1,
      totalPages: 1,
      earliestCreatedAt: '2026-09-24',
    });

    assert.equal(parsed.items[0]?.action, action);
    assert.equal(getAdminAuditActionLabel(action), label);

    assert.equal(
      getAdminAuditChangeTone({ action }),
      action.startsWith('pharmacy.reactivation.') ? 'mustard' : 'pending'
    );
  }

  assert.equal(
    getAdminAuditStatusTransitionLabel({
      statusBefore: 'blocked',
      statusAfter: 'on_reactivation',
    }),
    'Blocked → Reactivation requested'
  );
});

//===================================================================

test('historic nested pharmacy details display safely without breaking Audit details', () => {
  const result = parseAdminAuditDetailsResponse({
    auditLog: {
      ...item,

      changedFields: ['bankDetails'],
      before: { bankDetails: { recipientName: 'Pharmacy Artsyz' } },
      after: { bankDetails: { recipientName: 'Pharmacy Artsyz Soborna' } },
    },
  });

  assert.match(String(result.auditLog.before.bankDetails), /Pharmacy Artsyz/);

  assert.match(
    String(result.auditLog.after.bankDetails),
    /Pharmacy Artsyz Soborna/
  );
});

//===================================================================

test('comment labels match across cabinets without merging event identities', () => {
  assert.equal(
    getAdminAuditActionLabel('productRequest.comment.created'),
    'Product request comment created'
  );

  assert.equal(
    getAdminAuditActionLabel('productRequest.pharmacyComment.created'),
    'Product request comment created'
  );

  assert.equal(
    getAdminAuditActionLabel('productRequest.comment.deleted'),
    'Product request comment deleted'
  );

  assert.equal(
    getAdminAuditActionLabel('productRequest.pharmacyComment.deleted'),
    'Product request comment deleted'
  );

  assert.equal(
    getAdminAuditActionLabel('pharmacy.comment.created'),
    'Pharmacy comment created'
  );

  assert.equal(
    getAdminAuditActionLabel('pharmacy.comment.deleted'),
    'Pharmacy comment deleted'
  );

  assert.equal(
    getAdminAuditActionLabel('pharmacy.pharmacyComment.created'),
    'Pharmacy comment created'
  );

  assert.equal(
    getAdminAuditActionLabel('pharmacy.pharmacyComment.deleted'),
    'Pharmacy comment deleted'
  );
});

//===================================================================

// Rejection provenance is historical metadata, not a new status.
test('order rejection source prefers the snapshot and only known legacy actor roles', () => {
  assert.equal(
    getAuditOrderRejectionSource('client', 'pharmacyOwner'),
    'client'
  );

  assert.equal(getAuditOrderRejectionSource('manager', 'client'), 'manager');
  assert.equal(getAuditOrderRejectionSource(undefined, 'client'), 'client');

  assert.equal(
    getAuditOrderRejectionSource(undefined, 'pharmacyOwner'),
    'manager'
  );

  assert.equal(
    getAuditOrderRejectionSource(undefined, 'pharmacyEmployee'),
    'manager'
  );

  assert.equal(getAuditOrderRejectionSource(undefined, 'employee'), undefined);
  assert.equal(getAuditOrderRejectionSource(undefined), undefined);
  assert.equal(getAuditOrderRejectionSource('unknown', 'client'), undefined);
});

//===================================================================

test('Client registration and profile edit use the approved audit colors', () => {
  assert.equal(
    getAdminAuditChangeTone({ action: 'client.account.created' }),
    'success'
  );

  assert.equal(
    getAdminAuditChangeTone({ action: 'client.profile.updated' }),
    'pending'
  );
});

//===================================================================

test('order audit browser reads stay private, scoped and fail closed on mismatched response identity', async (t) => {
  const orderId = 'a'.repeat(24);

  const orderEvent = {
    ...item,

    section: 'orders',
    entityType: 'order',
    entityId: orderId,
    action: 'order.updated',
    changedFields: ['paymentMethod'],
  };

  let payload: unknown = {
    items: [orderEvent],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  };

  const paths: string[] = [];

  t.mock.method(
    globalThis,
    'fetch',

    async (input: string, init: RequestInit) => {
      paths.push(String(input));
      assert.equal(init?.method, 'GET');
      assert.equal(init?.cache, 'no-store');

      return Response.json({ status: 'success', data: payload });
    }
  );

  assert.equal(
    (await getAdminAuditLogs({ orderId })).items[0]?.entityId,
    orderId
  );

  payload = {
    ...(payload as object),
    items: [{ ...orderEvent, entityId: 'b'.repeat(24) }],
  };

  await assert.rejects(
    getAdminAuditLogs({ orderId }),

    (error) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );

  payload = { items: [] };
  assert.deepEqual((await getAdminAuditActors({ orderId })).items, []);

  payload = {
    auditLog: {
      ...orderEvent,
      before: { paymentMethod: 'Cash' },
      after: { paymentMethod: 'Bank transfer' },
    },
  };

  assert.equal(
    (await getAdminAuditLogDetails(item.id, { orderId })).auditLog.id,
    item.id
  );

  payload = {
    auditLog: { ...orderEvent, id: 'c'.repeat(24), before: {}, after: {} },
  };

  await assert.rejects(
    getAdminAuditLogDetails(item.id, { orderId }),

    (error) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );

  assert.deepEqual(paths, [
    `/api/admin/audit?orderId=${orderId}`,
    `/api/admin/audit?orderId=${orderId}`,
    `/api/admin/audit/actors?orderId=${orderId}`,
    `/api/admin/audit/${item.id}?orderId=${orderId}`,
    `/api/admin/audit/${item.id}?orderId=${orderId}`,
  ]);

  for (const action of ['order.comment.created', 'order.comment.deleted']) {
    const privateEvent = { ...orderEvent, action };

    for (const scope of [{}, { orderId }]) {
      payload = {
        items: [privateEvent],
        page: 1,
        perPage: 20,
        total: 1,
        totalPages: 1,
        earliestCreatedAt: '2026-09-24',
      };

      await assert.rejects(getAdminAuditLogs(scope), {
        transportCode: 'INVALID_RESPONSE',
      });

      payload = {
        ...(payload as object),
        items: [orderEvent],
        availableActions: [action],
      };

      await assert.rejects(getAdminAuditLogs(scope), {
        transportCode: 'INVALID_RESPONSE',
      });

      payload = { auditLog: { ...privateEvent, before: {}, after: {} } };

      await assert.rejects(getAdminAuditLogDetails(item.id, scope), {
        transportCode: 'INVALID_RESPONSE',
      });
    }
  }
});

//===================================================================

test('owner activity browser requests use the owner path exclusively and reject mismatched identities', async (t) => {
  const ownerId = 'a'.repeat(24);
  const foreignId = 'b'.repeat(24);

  const event = {
    ...item,

    section: 'pharmacyOwners',
    entityType: 'pharmacyOwner',
    entityId: ownerId,
    scopeEntityType: 'pharmacyOwner',
    scopeEntityId: ownerId,
    action: 'pharmacyOwner.profile.updated',
  };

  const list = {
    items: [event],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-09-24',
  };

  let payload: unknown = list;

  const paths: string[] = [];

  t.mock.method(
    globalThis,
    'fetch',

    async (input: string, init: RequestInit) => {
      paths.push(String(input));
      assert.equal(init?.method, 'GET');
      assert.equal(init?.cache, 'no-store');

      return Response.json({ status: 'success', data: payload });
    }
  );

  // Structural extras from the shared ActivityHistory query must not be forwarded.
  const params = { page: 1, scopeEntityId: foreignId, ownerUserId: foreignId };

  assert.equal(
    (await getAdminPharmacyOwnerActivity(ownerId, params)).items[0]?.id,
    item.id
  );

  payload = { ...list, items: [{ ...event, scopeEntityId: foreignId }] };

  await assert.rejects(getAdminPharmacyOwnerActivity(ownerId), {
    transportCode: 'INVALID_RESPONSE',
  });

  payload = { ...list, availableActions: ['order.comment.created'] };

  await assert.rejects(getAdminPharmacyOwnerActivity(ownerId), {
    transportCode: 'INVALID_RESPONSE',
  });

  payload = { items: [] };

  assert.deepEqual(
    (await getAdminPharmacyOwnerActivityActors(ownerId)).items,
    []
  );

  payload = { auditLog: { ...event, before: {}, after: {} } };

  assert.equal(
    (await getAdminPharmacyOwnerActivityDetails(ownerId, item.id)).auditLog.id,
    item.id
  );

  payload = {
    auditLog: { ...event, scopeEntityId: foreignId, before: {}, after: {} },
  };

  await assert.rejects(getAdminPharmacyOwnerActivityDetails(ownerId, item.id), {
    transportCode: 'INVALID_RESPONSE',
  });

  const path = `/api/admin/pharmacy-owners/${ownerId}/activity`;

  assert.deepEqual(paths, [
    `${path}?page=1`,
    path,
    path,
    `${path}/actors`,
    `${path}/${item.id}`,
    `${path}/${item.id}`,
  ]);
});
