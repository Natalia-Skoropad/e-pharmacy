import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isOrderDeliveryFormValid,
  validateOrderDeliveryForm,
} from './order-validation';

import {
  validateOrderStatusChange,
  ORDER_REJECTION_REASON_MIN_LENGTH,
} from './order-status-validation';

import {
  parseAdminOrderListQuery,
  parseAdminOrderOptionsQuery,
  parseAdminOrderParams,
} from './index';

//===================================================================

const emptyDelivery = {
  recipientName: '',
  recipientPhone: '',
  deliveryAddress: '',
  comment: '',
};

const postalDelivery = {
  recipientName: 'Natalia',
  recipientPhone: '+380501234567',
  deliveryAddress: 'Kyiv, Main Street 10',
  comment: 'Call before delivery',
};

//===================================================================

test('pickup does not require postal details, while postal delivery does', () => {
  assert.equal(isOrderDeliveryFormValid(emptyDelivery, 'pickup'), true);
  assert.equal(
    isOrderDeliveryFormValid(emptyDelivery, 'postal_delivery'),
    false
  );

  assert.deepEqual(
    validateOrderDeliveryForm(postalDelivery, 'postal_delivery'),
    {}
  );
});

//===================================================================

test('rejected order status requires a bounded rejection reason', () => {
  assert.notEqual(
    validateOrderStatusChange({ status: 'rejected', rejectionReason: '' }),
    ''
  );

  assert.equal(
    validateOrderStatusChange({
      status: 'rejected',
      rejectionReason: 'A'.repeat(ORDER_REJECTION_REASON_MIN_LENGTH),
    }),
    ''
  );

  assert.equal(validateOrderStatusChange({ status: 'successful' }), '');
});

//===================================================================

test('Admin Orders URL query parsing preserves repeated parameters, rejects unknown keys, and normalizes valid input', () => {
  const id = '6A4E711A797BA960BD1F4535';

  assert.deepEqual(
    parseAdminOrderListQuery(
      new URLSearchParams({ scope: 'global', ownerId: id, perPage: '50' })
    ),
    {
      success: true,
      data: {
        scope: 'global',
        ownerId: id.toLowerCase(),
        page: 1,
        perPage: 50,
      },
    }
  );

  for (const query of [
    'scope=global&scope=owner',
    'scope=global&page=1&page=1',
    'scope=global&ownerId[]=bad',
    'scope=global&ownerId%5B%24ne%5D=x',
    'scope=global&__proto__=x',
    'scope=global&orderId=bad',
    'scope=global&ownerId=',
  ]) {
    assert.equal(
      parseAdminOrderListQuery(new URLSearchParams(query)).success,
      false,
      query
    );
  }

  assert.equal(
    parseAdminOrderOptionsQuery(
      new URLSearchParams({ scope: 'global', kind: 'order', search: '[.*]' })
    ).success,
    true
  );

  assert.equal(
    parseAdminOrderOptionsQuery(
      new URLSearchParams(
        'scope=global&kind=owner&selectedId=' + id + '&selectedId=' + id
      )
    ).success,
    false
  );

  assert.equal(
    parseAdminOrderParams(
      new URLSearchParams('orderId=' + id + '&orderId=' + id)
    ).success,
    false
  );
});

//===================================================================

test('Admin Orders query validation does not read inherited fields or getters and accepts null-prototype records', () => {
  const getterRecord = Object.defineProperty({ scope: 'global' }, 'ownerId', {
    enumerable: true,

    get() {
      assert.fail('The parser must not invoke a query getter.');
    },
  });

  assert.equal(parseAdminOrderListQuery(getterRecord).success, false);

  assert.equal(
    parseAdminOrderListQuery(Object.create({ scope: 'global' })).success,
    false
  );

  const query: Record<string, unknown> = Object.assign(Object.create(null), {
    scope: 'global',
  });

  assert.deepEqual(parseAdminOrderListQuery(query), {
    success: true,
    data: { scope: 'global', page: 1, perPage: 20 },
  });
});
