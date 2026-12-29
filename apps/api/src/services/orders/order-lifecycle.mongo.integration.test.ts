import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import {
  CHECKOUT_CART_CHANGED_ERROR_CODE,
  PAYMENT_METHOD_UNAVAILABLE_ERROR_CODE,
} from '../../constants/orders/order';

import { Cart } from '../../models/cart/cart.model';
import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { StockMovement } from '../../models/inventory/stockMovement.model';

import { ProductCategory } from '../../models/catalog/productCategory.model';
import { Product } from '../../models/catalog/product.model';

import {
  commitReservedStock,
  releaseOfferStock,
  reserveOfferStock,
} from '../inventory/stock.service';

import {
  getProductsService,
  getProductDetailsService,
  getProductFiltersService,
} from '../catalog/product-public.service';

import { getTestProductCategoryId } from '../catalog/__tests__/product-category-test.helper';

import {
  getPharmaciesService,
  getPharmacyCheckoutDetailsService,
} from '../pharmacies/pharmacy-public-catalog.service';

import { getAdminAuditLogService } from '../admin/audit/admin-audit-read.service';
import { getCartService, addCartItemService } from '../cart/cart.service';
import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

import {
  registerMongoFixtureCleanup,
  settleMongoFixtureWrites,
  type RegisterMongoFixtureCleanup,
} from '../__tests__/fixtures/mongo-fixture-cleanup.helper';

import { checkoutOrderService } from './order-checkout.service';
import { createManagerOrderService } from './order-manager-orders.service';
import { getOrderByIdService } from './order-query.service';
import { getOrderSalesStatisticsService } from './order-sales-statistics.service';

import {
  updateOrderDetailsService,
  updateOrderStatusService,
} from './order-mutations.service';

import { createCheckoutGroupFingerprint } from './checkout-group-fingerprint';

//===============================================================

const TEST_MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;
const shouldSkip = !TEST_MONGODB_URI;
const CHECKOUT_OFFER_PRICE = 100;

//===============================================================

function getPhoneSuffix(seed: string): string {
  return String(Number.parseInt(seed.slice(-6), 16) % 10_000_000).padStart(
    7,
    '0'
  );
}

//===============================================================

function getTestMongoUri(): string {
  if (!TEST_MONGODB_URI) {
    throw new Error(
      'E_PHARMACY_TEST_MONGODB_URI is required for Mongo integration tests.'
    );
  }

  return TEST_MONGODB_URI;
}

//===============================================================

const BANK_DETAILS_A = {
  recipientName: 'Health Pharmacy LLC',
  taxId: '12345678',
  iban: 'UA123456789012345678901234567',
  bankName: 'Example Bank',
  paymentPurpose: 'Payment for medicines',
  receiptEmail: 'billing-a@example.com',
} as const;

const BANK_DETAILS_B = {
  ...BANK_DETAILS_A,
  iban: 'UA223456789012345678901234567',
  receiptEmail: 'billing-b@example.com',
} as const;

//===============================================================

type CheckoutFixture = Readonly<{
  clientUserId: Types.ObjectId;
  pharmacyId: Types.ObjectId;
  pharmacyOwnerId: Types.ObjectId;
  productId: Types.ObjectId;
  categoryId: Types.ObjectId;
  offerId: Types.ObjectId;
  cartId: Types.ObjectId;
  cartItemId: Types.ObjectId;
  revision: number;
  groupFingerprint: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
}>;

//===============================================================

async function createCheckoutFixture(
  registerCleanup: RegisterMongoFixtureCleanup,
  options?: {
    stock?: number;
    bankDetails?: typeof BANK_DETAILS_A;
  }
): Promise<CheckoutFixture> {
  const suffix = new Types.ObjectId().toHexString().slice(-10).toUpperCase();
  const clientUserId = new Types.ObjectId();
  const pharmacyOwnerId = new Types.ObjectId();
  const pharmacyId = new Types.ObjectId();
  const productId = new Types.ObjectId();
  const offerId = new Types.ObjectId();

  registerCleanup(() =>
    removeFixture({
      clientUserId,
      pharmacyOwnerId,
      pharmacyId,
      productId,
      offerId,
    })
  );

  const categoryId = await getTestProductCategoryId();
  const clientName = 'Checkout Test Client';
  const clientPhone = `+38050${getPhoneSuffix(suffix)}`;
  const clientAddress = 'Kyiv, Client Street 15';

  await seedIntegrationPharmacyActors([pharmacyOwnerId]);

  await settleMongoFixtureWrites([
    Pharmacy.create({
      _id: pharmacyId,
      ownerId: pharmacyOwnerId,
      managerUserIds: [],
      documents: [],
      name: `Checkout Test Pharmacy ${suffix}`,

      location: {
        address: 'Main Street 10',
        settlement: 'Kyiv',
        region: 'Kyiv region',
        countryCode: 'UA',
      },

      phone: '+380501234567',
      email: `checkout-${suffix.toLowerCase()}@example.com`,
      status: 'active',

      ...(options?.bankDetails ? { bankDetails: options.bankDetails } : {}),
    }),

    Product.create({
      _id: productId,
      name: `Checkout Test Product ${suffix}`,
      article: `CT-${suffix}`,
      status: 'active',
      categoryId,
      inStock: true,
    }),

    User.create({
      _id: clientUserId,
      name: clientName,
      email: `checkout-client-${suffix.toLowerCase()}@example.com`,
      password: 'test-password-hash',
      role: 'client',
      status: 'active',
      phone: clientPhone,
      address: clientAddress,
    }),
  ]);

  const stock = options?.stock ?? 5;

  await ProductOffer.create({
    _id: offerId,
    productId,
    pharmacyId,
    price: CHECKOUT_OFFER_PRICE,
    totalQuantity: stock,
    availableQuantity: stock,
    reservedQuantity: 0,
  });

  const createdCart = await Cart.create({
    clientUserId,
    revision: 0,

    items: [
      {
        productOfferId: offerId,
        quantity: 1,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ],
  });

  const cart = await Cart.findById(createdCart._id).lean<{
    _id: Types.ObjectId;
    revision: number;

    items: Array<{
      _id: Types.ObjectId;
      productOfferId: Types.ObjectId;
      quantity: number;
    }>;
  } | null>();

  assert.ok(cart);
  assert.equal(cart.items.length, 1);

  const cartItem = cart.items[0];

  const groupFingerprint = createCheckoutGroupFingerprint({
    pharmacyId: pharmacyId.toString(),

    items: [
      {
        id: cartItem._id,
        productOfferId: cartItem.productOfferId,
        quantity: cartItem.quantity,
        unitPrice: CHECKOUT_OFFER_PRICE,
      },
    ],
  });

  return {
    clientUserId,
    pharmacyId,
    pharmacyOwnerId,
    productId,
    categoryId,
    offerId,
    cartId: cart._id,
    cartItemId: cartItem._id,
    revision: cart.revision,
    groupFingerprint,
    clientName,
    clientPhone,
    clientAddress,
  };
}

//===============================================================

async function removeFixture(
  fixture: Pick<
    CheckoutFixture,
    'clientUserId' | 'pharmacyOwnerId' | 'pharmacyId' | 'productId' | 'offerId'
  >
): Promise<void> {
  await settleMongoFixtureWrites([
    AdminAuditLog.deleteMany({
      entityType: 'order',
      pharmacyId: String(fixture.pharmacyId),
    }),

    Order.deleteMany({ userId: fixture.clientUserId }),
    Cart.deleteOne({ clientUserId: fixture.clientUserId }),
    StockMovement.deleteMany({ productOfferId: fixture.offerId }),
    ProductOffer.deleteOne({ _id: fixture.offerId }),
    Product.deleteOne({ _id: fixture.productId }),
    Pharmacy.deleteOne({ _id: fixture.pharmacyId }),

    User.deleteMany({
      _id: { $in: [fixture.clientUserId, fixture.pharmacyOwnerId] },
    }),
  ]);
}

//===============================================================

async function checkoutFixture(fixture: CheckoutFixture) {
  return checkoutOrderService(
    { id: fixture.clientUserId.toString(), role: 'client' },
    {
      pharmacyId: fixture.pharmacyId.toString(),
      expectedCartRevision: fixture.revision,
      groupFingerprint: fixture.groupFingerprint,
      paymentMethod: 'cash',
      deliveryMethod: 'pickup',
    }
  );
}

//===============================================================

test(
  'Mongo lifecycle keeps checkout snapshot immutable and stock reservation transactional',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);
    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, {
      bankDetails: BANK_DETAILS_A,
    });

    const response = await checkoutFixture(fixture);

    assert.equal(response.cart.items.length, 0);
    assert.equal(response.order.bankDetails?.iban, BANK_DETAILS_A.iban);

    const reservedOffer = await ProductOffer.findById(fixture.offerId).lean<{
      totalQuantity: number;
      availableQuantity: number;
      reservedQuantity: number;
    } | null>();

    assert.ok(reservedOffer);
    assert.equal(reservedOffer.totalQuantity, 5);
    assert.equal(reservedOffer.availableQuantity, 4);
    assert.equal(reservedOffer.reservedQuantity, 1);

    await Pharmacy.updateOne(
      { _id: fixture.pharmacyId },
      {
        $set: {
          location: {
            address: 'Changed Street 99',
            settlement: 'Lviv',
            region: 'Lviv region',
            countryCode: 'UA',
          },

          bankDetails: BANK_DETAILS_B,
        },
      }
    );

    const historical = await getOrderByIdService(
      fixture.clientUserId.toString(),
      response.order.id,
      'client'
    );

    assert.deepEqual(historical.order.pharmacyLocation, {
      address: 'Main Street 10',
      settlement: 'Kyiv',
      region: 'Kyiv region',
      countryCode: 'UA',
    });

    assert.equal(historical.order.bankDetails?.iban, BANK_DETAILS_A.iban);

    assert.equal(
      historical.order.bankDetails?.receiptEmail,
      BANK_DETAILS_A.receiptEmail
    );
  }
);

//===============================================================

test(
  'public stock, checkout and new reservations exclude non-operational owners, pharmacies and prices',
  { skip: shouldSkip },
  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 5 });
    const productId = String(fixture.productId);
    const pharmacyId = String(fixture.pharmacyId);
    const clientId = String(fixture.clientUserId);
    const query = { page: 1, perPage: 20, productId };

    const addItem = () =>
      addCartItemService(clientId, { productId, pharmacyId, quantity: 1 });

    const available = await getProductsService({ ...query, inStock: true });

    assert.equal(available.total, 1);
    assert.equal(available.items[0]?.inStock, true);

    // An operational pharmacy must never bypass a non-active owner.
    await User.updateOne(
      { _id: fixture.pharmacyOwnerId },
      { $set: { status: 'blocked' } }
    );

    assert.equal(
      (await getProductsService({ ...query, inStock: true })).total,
      0
    );

    assert.equal(
      (await getProductsService({ ...query, inStock: false })).total,
      1
    );

    assert.equal((await getProductsService({ ...query, pharmacyId })).total, 0);

    assert.equal(
      (await getProductDetailsService(productId)).product.offers.length,
      0
    );

    assert.equal(
      (await getProductFiltersService({ productId, pharmacyId })).categories
        .length,
      1
    );

    assert.equal(
      (await getPharmaciesService({ page: 1, perPage: 24, pharmacyId })).total,
      0
    );

    await assert.rejects(getPharmacyCheckoutDetailsService(pharmacyId));
    await assert.rejects(addItem());
    await assert.rejects(checkoutFixture(fixture));
    await assert.rejects(reserveOfferStock(fixture.offerId, 1));

    const staleCart = await getCartService(clientId);

    assert.equal(staleCart.cart.items.length, 0);
    assert.equal(staleCart.cart.issues[0]?.reason, 'pharmacy_unavailable');

    await User.updateOne(
      { _id: fixture.pharmacyOwnerId },
      { $set: { status: 'active' } }
    );

    for (const status of [
      'new',
      'on_verification',
      'blocked',
      'on_reactivation',
    ] as const) {
      await Pharmacy.updateOne(
        { _id: fixture.pharmacyId },
        { $set: { status } }
      );

      assert.equal(
        (await getProductsService({ ...query, inStock: true })).total,
        0
      );

      await assert.rejects(addItem());
      await assert.rejects(reserveOfferStock(fixture.offerId, 1));
    }

    await Pharmacy.updateOne(
      { _id: fixture.pharmacyId },
      { $set: { status: 'on_moderation' } }
    );

    assert.equal(
      (await getProductsService({ ...query, inStock: true })).total,
      1
    );

    await ProductOffer.updateOne(
      { _id: fixture.offerId },
      { $set: { price: 0 } }
    );

    assert.equal(
      (await getProductsService({ ...query, inStock: true })).total,
      0
    );

    assert.equal(
      (await getProductDetailsService(productId)).product.offers.length,
      0
    );

    await assert.rejects(addItem());
    await assert.rejects(reserveOfferStock(fixture.offerId, 1));

    const unchanged = await ProductOffer.findById(fixture.offerId).lean();

    assert.equal(unchanged?.availableQuantity, 5);
    assert.equal(unchanged?.reservedQuantity, 0);

    assert.equal(
      await Order.countDocuments({ userId: fixture.clientUserId }),
      0
    );

    // An operational pharmacy with a valid price can still reserve stock.
    await ProductOffer.updateOne(
      { _id: fixture.offerId },
      { $set: { price: CHECKOUT_OFFER_PRICE } }
    );

    await reserveOfferStock(fixture.offerId, 1);

    await Pharmacy.updateOne(
      { _id: fixture.pharmacyId },
      { $set: { status: 'blocked' } }
    );

    await releaseOfferStock(fixture.offerId, 1);

    const released = await ProductOffer.findById(fixture.offerId).lean();

    assert.equal(released?.availableQuantity, 5);
    assert.equal(released?.reservedQuantity, 0);
  }
);

//===============================================================

test(
  'client can cancel only their own New order and release stock exactly once',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 1 });
    const checkout = await checkoutFixture(fixture);

    const anotherClient = {
      id: new Types.ObjectId().toString(),
      role: 'client' as const,
    };

    const actor = {
      id: fixture.clientUserId.toString(),
      role: 'client' as const,
    };

    await assert.rejects(
      updateOrderStatusService(anotherClient, checkout.order.id, {
        status: 'rejected',
        rejectionReason: 'Ordered from another pharmacy',
      }),

      (error: unknown) =>
        error instanceof Error && 'status' in error && error.status === 404
    );

    await assert.rejects(
      updateOrderStatusService(actor, checkout.order.id, {
        status: 'in_progress',
      }),

      (error: unknown) =>
        error instanceof Error && 'status' in error && error.status === 409
    );

    // Neither the legacy field nor the current private comment array may
    // leak text, author metadata or counts in a cancellation response.
    const privateComment = {
      _id: new Types.ObjectId(),
      text: 'Private current note',
      createdAt: new Date('2026-01-01T12:00:00.000Z'),
      createdBy: fixture.pharmacyOwnerId,
      authorDisplayName: 'Private comment author',
    };

    await Order.updateOne(
      { _id: checkout.order.id },
      {
        $set: {
          managerComment: 'Private historical note',
          managerComments: [privateComment],
        },
      }
    );

    const result = await updateOrderStatusService(actor, checkout.order.id, {
      status: 'rejected',
      rejectionReason: 'Ordered from another pharmacy',
      rejectionReasonCode: 'ordered_elsewhere',
    });

    assert.equal('managerComment' in result.order, false);
    assert.equal('managerComments' in result.order, false);
    assert.equal(result.order.managerCommentsCount, 0);

    const clientResponse = JSON.stringify(result);

    for (const privateValue of [
      'Private historical note',
      privateComment.text,
      privateComment.authorDisplayName,
      String(privateComment._id),
    ]) {
      assert.ok(!clientResponse.includes(privateValue));
    }

    const persisted = await Order.findById(checkout.order.id).lean();

    assert.equal(persisted?.managerComment, 'Private historical note');
    assert.equal(persisted?.managerComments?.length, 1);

    const savedComment = persisted?.managerComments?.[0];

    assert.equal(String(savedComment?._id), String(privateComment._id));
    assert.equal(savedComment?.text, privateComment.text);

    assert.equal(
      savedComment?.createdAt.toISOString(),
      privateComment.createdAt.toISOString()
    );

    assert.equal(
      String(savedComment?.createdBy),
      String(privateComment.createdBy)
    );

    assert.equal(
      savedComment?.authorDisplayName,
      privateComment.authorDisplayName
    );

    const ownerDetail = await getOrderByIdService(
      String(fixture.pharmacyOwnerId),
      checkout.order.id,
      'pharmacy'
    );

    assert.equal(ownerDetail.order.managerCommentsCount, 2);
    assert.equal(ownerDetail.order.managerComment, 'Private historical note');

    const visibleComment = ownerDetail.order.managerComments?.find(
      (comment) => comment.id === String(privateComment._id)
    );

    assert.equal(visibleComment?.text, privateComment.text);

    assert.deepEqual(visibleComment?.author, {
      userId: String(privateComment.createdBy),
      displayName: privateComment.authorDisplayName,
    });

    assert.equal(
      visibleComment?.createdAt,
      privateComment.createdAt.toISOString()
    );

    assert.equal(result.order.status, 'rejected');
    assert.equal(result.order.rejectedByType, 'client');
    assert.equal(result.order.rejectionReasonCode, 'ordered_elsewhere');

    assert.equal(
      result.order.statusHistory.at(-1)?.comment,
      'Ordered from another pharmacy'
    );

    const rejectionAudit = await AdminAuditLog.findOne({
      entityId: checkout.order.id,
      action: 'order.status.changed',
    }).lean();

    assert.ok(rejectionAudit);

    const rejectionDetails = await getAdminAuditLogService(
      String(rejectionAudit._id)
    );

    assert.equal(rejectionDetails.reason, 'Ordered from another pharmacy');
    assert.equal(rejectionDetails.after.rejectedByType, 'client');
    assert.deepEqual(rejectionDetails.changedFields, ['orderStatus']);

    await assert.rejects(
      updateOrderStatusService(actor, checkout.order.id, {
        status: 'rejected',
        rejectionReason: 'Ordered from another pharmacy',
      }),

      (error: unknown) =>
        error instanceof Error && 'status' in error && error.status === 409
    );

    const offer = await ProductOffer.findById(fixture.offerId).lean<{
      availableQuantity: number;
      reservedQuantity: number;
    } | null>();

    assert.equal(offer?.availableQuantity, 1);
    assert.equal(offer?.reservedQuantity, 0);
  }
);

//===============================================================

test(
  'a blocked ordinary client cannot receive a new manager order but an existing order can still be completed',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 2 });
    const checkout = await checkoutFixture(fixture);

    const owner = {
      id: String(fixture.pharmacyOwnerId),
      role: 'pharmacy' as const,
    };

    await User.updateOne(
      { _id: fixture.clientUserId },
      { $set: { status: 'blocked' } }
    );

    await assert.rejects(
      () =>
        createManagerOrderService(owner, {
          clientRequestId: '9eebf003-ba53-4b29-98fe-2de2da3f0484',
          clientId: String(fixture.clientUserId),
          items: [{ productOfferId: String(fixture.offerId), quantity: 1 }],
          paymentMethod: 'cash',
          deliveryMethod: 'pickup',
          comment: '',
        }),

      { status: 400, code: 'ORDER_CLIENT_UNAVAILABLE' }
    );

    const reserved = await ProductOffer.findById(fixture.offerId).lean();

    assert.equal(reserved?.totalQuantity, 2);
    assert.equal(reserved?.availableQuantity, 1);
    assert.equal(reserved?.reservedQuantity, 1);

    const existing = await Order.find({ userId: fixture.clientUserId })
      .select('_id status')
      .lean();

    assert.deepEqual(
      existing.map((order) => ({
        id: String(order._id),
        status: order.status,
      })),
      [{ id: checkout.order.id, status: 'new' }]
    );

    await updateOrderStatusService(owner, checkout.order.id, {
      status: 'in_progress',
    });

    const completed = await updateOrderStatusService(owner, checkout.order.id, {
      status: 'successful',
    });

    assert.equal(completed.order.id, checkout.order.id);
    assert.equal(completed.order.status, 'successful');
    assert.equal(completed.order.totalItems, checkout.order.totalItems);
    assert.equal(completed.order.totalPrice, checkout.order.totalPrice);

    const stock = await ProductOffer.findById(fixture.offerId).lean();

    assert.equal(stock?.totalQuantity, 1);
    assert.equal(stock?.availableQuantity, 1);
    assert.equal(stock?.reservedQuantity, 0);

    assert.equal(
      await Order.countDocuments({ userId: fixture.clientUserId }),
      1
    );
  }
);

//===============================================================

test(
  'Mongo transaction rolls back a reservation when later work fails',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 3 });
    const session = await mongoose.startSession();

    try {
      await assert.rejects(
        session.withTransaction(async () => {
          await reserveOfferStock(fixture.offerId, 2, session);

          throw new Error('force rollback');
        }),
        /force rollback/
      );

      const afterRollback = await ProductOffer.findById(fixture.offerId).lean<{
        totalQuantity: number;
        availableQuantity: number;
        reservedQuantity: number;
      } | null>();

      assert.ok(afterRollback);
      assert.equal(afterRollback.totalQuantity, 3);
      assert.equal(afterRollback.availableQuantity, 3);
      assert.equal(afterRollback.reservedQuantity, 0);

      await session.withTransaction(async () => {
        await reserveOfferStock(fixture.offerId, 2, session);
      });

      await session.withTransaction(async () => {
        await releaseOfferStock(fixture.offerId, 1, session);
      });

      await session.withTransaction(async () => {
        await commitReservedStock(fixture.offerId, 1, session);
      });

      const afterLifecycle = await ProductOffer.findById(fixture.offerId).lean<{
        totalQuantity: number;
        availableQuantity: number;
        reservedQuantity: number;
      } | null>();

      assert.ok(afterLifecycle);
      assert.equal(afterLifecycle.totalQuantity, 2);
      assert.equal(afterLifecycle.availableQuantity, 2);
      assert.equal(afterLifecycle.reservedQuantity, 0);
    } finally {
      await session.endSession();
    }
  }
);

//===============================================================

test(
  'backend rejects bank transfer edits when the confirmed order snapshot has no bank details',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup);
    const response = await checkoutFixture(fixture);

    await Order.updateOne(
      { _id: response.order.id },
      { $set: { status: 'in_progress' } }
    );

    await assert.rejects(
      updateOrderDetailsService(
        { id: fixture.pharmacyOwnerId.toString(), role: 'pharmacy' },
        response.order.id,
        { paymentMethod: 'bank_transfer' }
      ),

      (error: unknown) =>
        error instanceof Error &&
        'code' in error &&
        error.code === PAYMENT_METHOD_UNAVAILABLE_ERROR_CODE
    );
  }
);

//===============================================================

test(
  'retrying the same checkout after a committed response is lost cannot create a duplicate order',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 2 });

    // The first checkout represents a server-side commit whose HTTP response
    // is lost before the browser can observe it.
    await checkoutFixture(fixture);

    // The committed checkout advanced the cart revision, so the stale
    // retry must be rejected without creating another order.
    await assert.rejects(
      checkoutFixture(fixture),

      (error: unknown) =>
        error instanceof Error &&
        'code' in error &&
        error.code === CHECKOUT_CART_CHANGED_ERROR_CODE
    );

    assert.equal(
      await Order.countDocuments({ userId: fixture.clientUserId }),
      1
    );

    const cart = await Cart.findById(fixture.cartId).lean<{
      revision: number;
      items: unknown[];
    } | null>();

    assert.ok(cart);
    assert.equal(cart.revision, fixture.revision + 1);
    assert.equal(cart.items.length, 0);

    const offer = await ProductOffer.findById(fixture.offerId).lean<{
      totalQuantity: number;
      availableQuantity: number;
      reservedQuantity: number;
    } | null>();

    assert.ok(offer);
    assert.equal(offer.totalQuantity, 2);
    assert.equal(offer.availableQuantity, 1);
    assert.equal(offer.reservedQuantity, 1);
  }
);

//===============================================================

test(
  'only one checkout can reserve the last available unit',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const first = await createCheckoutFixture(registerCleanup, { stock: 1 });
    const secondClientUserId = new Types.ObjectId();

    registerCleanup(() =>
      settleMongoFixtureWrites([
        Order.deleteMany({ userId: secondClientUserId }),
        Cart.deleteOne({ clientUserId: secondClientUserId }),
      ])
    );

    const secondCart = await Cart.create({
      clientUserId: secondClientUserId,
      revision: 0,

      items: [
        {
          productOfferId: first.offerId,
          quantity: 1,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ],
    });

    const secondCartSnapshot = await Cart.findById(secondCart._id).lean<{
      revision: number;

      items: Array<{
        _id: Types.ObjectId;
        productOfferId: Types.ObjectId;
        quantity: number;
      }>;
    } | null>();

    assert.ok(secondCartSnapshot);

    const secondFingerprint = createCheckoutGroupFingerprint({
      pharmacyId: first.pharmacyId.toString(),

      items: secondCartSnapshot.items.map((item) => ({
        id: item._id,
        productOfferId: item.productOfferId,
        quantity: item.quantity,
        unitPrice: CHECKOUT_OFFER_PRICE,
      })),
    });

    const results = await Promise.allSettled([
      checkoutFixture(first),

      checkoutOrderService(
        { id: secondClientUserId.toString(), role: 'client' },
        {
          pharmacyId: first.pharmacyId.toString(),
          expectedCartRevision: secondCartSnapshot.revision,
          groupFingerprint: secondFingerprint,
          paymentMethod: 'cash',
          deliveryMethod: 'pickup',
        }
      ),
    ]);

    assert.equal(
      results.filter((result) => result.status === 'fulfilled').length,
      1
    );

    assert.equal(
      results.filter((result) => result.status === 'rejected').length,
      1
    );

    const offer = await ProductOffer.findById(first.offerId).lean<{
      totalQuantity: number;
      availableQuantity: number;
      reservedQuantity: number;
    } | null>();

    assert.ok(offer);
    assert.equal(offer.totalQuantity, 1);
    assert.equal(offer.availableQuantity, 0);
    assert.equal(offer.reservedQuantity, 1);

    assert.equal(
      await Order.countDocuments({
        userId: { $in: [first.clientUserId, secondClientUserId] },
      }),
      1
    );
  }
);

//===============================================================

test(
  'order details keep the historical client snapshot after the client profile changes',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup);
    const checkout = await checkoutFixture(fixture);

    await User.updateOne(
      { _id: fixture.clientUserId },
      {
        $set: {
          name: 'Updated Client Profile',
          phone: `+38067${getPhoneSuffix(new Types.ObjectId().toHexString())}`,
          address: 'Odesa, Updated Street 25',
        },
      }
    );

    const reloaded = await getOrderByIdService(
      fixture.clientUserId.toString(),
      checkout.order.id,
      'client'
    );

    assert.deepEqual(reloaded.order.client, {
      id: fixture.clientUserId.toString(),
      name: fixture.clientName,
    });

    assert.equal(reloaded.order.clientName, fixture.clientName);
    assert.equal(reloaded.order.clientPhone, fixture.clientPhone);
    assert.equal(reloaded.order.clientAddress, fixture.clientAddress);
  }
);

//===============================================================

test(
  'successful sales use successfulAt instead of order creation time',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup);

    const actor = {
      id: fixture.pharmacyOwnerId.toString(),
      role: 'pharmacy' as const,
    };

    const checkout = await checkoutFixture(fixture);

    await updateOrderStatusService(actor, checkout.order.id, {
      status: 'in_progress',
    });

    await updateOrderStatusService(actor, checkout.order.id, {
      status: 'successful',
    });

    const completedOrder = await Order.findById(checkout.order.id).lean<{
      successfulAt?: Date;
      statusHistory: Array<{ status: string; changedAt: Date }>;
    } | null>();

    assert.ok(completedOrder);

    const successfulAt = completedOrder.successfulAt;

    assert.ok(successfulAt);

    const successfulHistoryEntries = completedOrder.statusHistory.filter(
      (entry) => entry.status === 'successful'
    );

    assert.equal(successfulHistoryEntries.length, 1);

    const successfulHistoryEntry = successfulHistoryEntries[0];

    assert.ok(successfulHistoryEntry);

    assert.equal(
      successfulAt.getTime(),
      successfulHistoryEntry.changedAt.getTime()
    );

    const previousMonth = new Date(
      Date.UTC(
        successfulAt.getUTCFullYear(),
        successfulAt.getUTCMonth() - 1,
        15
      )
    );

    await Order.collection.updateOne(
      { _id: new Types.ObjectId(checkout.order.id) },
      { $set: { createdAt: previousMonth } }
    );

    const beautyCategoryId = await getTestProductCategoryId('beauty');

    await Promise.all([
      Product.updateOne(
        { _id: fixture.productId },
        {
          $set: {
            name: 'Renamed after successful order',
            categoryId: beautyCategoryId,
          },
        }
      ),

      ProductOffer.updateOne(
        { _id: fixture.offerId },
        { $set: { price: CHECKOUT_OFFER_PRICE * 9 } }
      ),
    ]);

    const previousYear = previousMonth.getUTCFullYear();
    const previousMonthIndex = previousMonth.getUTCMonth();

    const previousMonthFrom = `${previousYear}-${String(
      previousMonthIndex + 1
    ).padStart(2, '0')}-01`;

    const previousMonthLastDay = new Date(
      Date.UTC(previousYear, previousMonthIndex + 1, 0)
    ).getUTCDate();

    const previousMonthTo = `${previousYear}-${String(
      previousMonthIndex + 1
    ).padStart(2, '0')}-${String(previousMonthLastDay).padStart(2, '0')}`;

    const previousPeriodStatistics = await getOrderSalesStatisticsService(
      fixture.pharmacyOwnerId.toString(),
      {
        dateFrom: previousMonthFrom,
        dateTo: previousMonthTo,
        groupBy: 'month',
      },
      'pharmacy'
    );

    assert.deepEqual(previousPeriodStatistics.categories, []);

    const year = successfulAt.getUTCFullYear();
    const month = successfulAt.getUTCMonth();
    const currentMonthFrom = `${year}-${String(month + 1).padStart(2, '0')}-01`;

    const currentMonthLastDay = new Date(
      Date.UTC(year, month + 1, 0)
    ).getUTCDate();

    const currentMonthTo = `${year}-${String(month + 1).padStart(2, '0')}-${String(currentMonthLastDay).padStart(2, '0')}`;

    const statistics = await getOrderSalesStatisticsService(
      fixture.pharmacyOwnerId.toString(),
      {
        dateFrom: currentMonthFrom,
        dateTo: currentMonthTo,
        groupBy: 'month',
      },
      'pharmacy'
    );

    assert.equal(statistics.points.length, 1);

    const currentCategory = await ProductCategory.findById(fixture.categoryId)
      .select('color icon')
      .lean<{ color: string; icon?: string } | null>();

    assert.ok(currentCategory);

    const expectedCategory = {
      id: fixture.categoryId.toString(),
      name: 'Medicine',
      slug: 'medicine',
      color: currentCategory.color,
      icon: currentCategory.icon?.trim() || 'pill',
    };

    assert.deepEqual(statistics.categories, [expectedCategory]);
    assert.equal(statistics.points[0]?.values.medicine?.quantity, 1);

    assert.equal(
      statistics.points[0]?.values.medicine?.amount,
      CHECKOUT_OFFER_PRICE
    );

    const successfulDay = successfulAt.toISOString().slice(0, 10);

    const dailyStatistics = await getOrderSalesStatisticsService(
      fixture.pharmacyOwnerId.toString(),
      {
        dateFrom: successfulDay,
        dateTo: successfulDay,
        groupBy: 'day',
      },
      'pharmacy'
    );

    assert.equal(dailyStatistics.points.length, 1);
    assert.deepEqual(dailyStatistics.categories, [expectedCategory]);

    assert.equal(
      dailyStatistics.points[0]?.values.medicine?.amount,
      CHECKOUT_OFFER_PRICE
    );
  }
);

//===============================================================

test(
  'rejected orders never contribute to sales statistics',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup);

    const actor = {
      id: fixture.pharmacyOwnerId.toString(),
      role: 'pharmacy' as const,
    };

    const checkout = await checkoutFixture(fixture);

    await updateOrderStatusService(actor, checkout.order.id, {
      status: 'in_progress',
    });

    await updateOrderStatusService(actor, checkout.order.id, {
      status: 'rejected',
      rejectionReason: 'Rejected analytics regression test',
    });

    const rejectedOrder = await Order.findById(checkout.order.id)
      .select('successfulAt status')
      .lean<{ status: string; successfulAt?: Date } | null>();

    assert.ok(rejectedOrder);
    assert.equal(rejectedOrder.status, 'rejected');
    assert.equal(rejectedOrder.successfulAt, undefined);

    const year = new Date().getUTCFullYear();

    const statistics = await getOrderSalesStatisticsService(
      fixture.pharmacyOwnerId.toString(),
      {
        dateFrom: `${year}-01-01`,
        dateTo: `${year}-12-31`,
        groupBy: 'month',
      },
      'pharmacy'
    );

    assert.deepEqual(statistics.categories, []);

    assert.ok(
      statistics.points.every((point) => Object.keys(point.values).length === 0)
    );
  }
);

//===============================================================

test(
  'sales statistics remain isolated to the authenticated pharmacy',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixtureA = await createCheckoutFixture(registerCleanup);
    const fixtureB = await createCheckoutFixture(registerCleanup);

    const actorA = {
      id: fixtureA.pharmacyOwnerId.toString(),
      role: 'pharmacy' as const,
    };

    const actorB = {
      id: fixtureB.pharmacyOwnerId.toString(),
      role: 'pharmacy' as const,
    };

    const [checkoutA, checkoutB] = await Promise.all([
      checkoutFixture(fixtureA),
      checkoutFixture(fixtureB),
    ]);

    await Promise.all([
      updateOrderStatusService(actorA, checkoutA.order.id, {
        status: 'in_progress',
      }),

      updateOrderStatusService(actorB, checkoutB.order.id, {
        status: 'in_progress',
      }),
    ]);

    await Promise.all([
      updateOrderStatusService(actorA, checkoutA.order.id, {
        status: 'successful',
      }),

      updateOrderStatusService(actorB, checkoutB.order.id, {
        status: 'successful',
      }),
    ]);

    const year = new Date().getUTCFullYear();

    const statistics = await getOrderSalesStatisticsService(
      fixtureA.pharmacyOwnerId.toString(),
      {
        dateFrom: `${year}-01-01`,
        dateTo: `${year}-12-31`,
        groupBy: 'month',
      },
      'pharmacy'
    );

    const totalAmount = statistics.points.reduce(
      (pointsTotal, point) =>
        pointsTotal +
        Object.values(point.values).reduce(
          (pointTotal, value) => pointTotal + (value?.amount ?? 0),
          0
        ),
      0
    );

    assert.equal(totalAmount, CHECKOUT_OFFER_PRICE);
  }
);

//===============================================================

test(
  'manager and client competing for the last unit cannot reserve it twice',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 1 });

    // The manager acts on an eligible pharmacy client while the same user
    // attempts checkout in another browser session. Both paths use the same
    // physical ProductOffer and must respect its one remaining unit.
    await User.updateOne(
      { _id: fixture.clientUserId },
      {
        $set: {
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: fixture.pharmacyId,
        },
      }
    );

    const results = await Promise.allSettled([
      checkoutFixture(fixture),

      createManagerOrderService(
        { id: fixture.pharmacyOwnerId.toString(), role: 'pharmacy' },
        {
          clientRequestId: 'e7e4ff55-6892-4ecb-bc1c-4a59c802d11b',
          clientId: fixture.clientUserId.toString(),
          items: [{ productOfferId: fixture.offerId.toString(), quantity: 1 }],
          paymentMethod: 'cash',
          deliveryMethod: 'pickup',
          comment: '',
        }
      ),
    ]);

    assert.equal(
      results.filter((item) => item.status === 'fulfilled').length,
      1
    );

    assert.equal(
      results.filter((item) => item.status === 'rejected').length,
      1
    );

    const offer = await ProductOffer.findById(fixture.offerId).lean<{
      totalQuantity: number;
      availableQuantity: number;
      reservedQuantity: number;
    } | null>();

    assert.ok(offer);
    assert.equal(offer.totalQuantity, 1);
    assert.equal(offer.availableQuantity, 0);
    assert.equal(offer.reservedQuantity, 1);

    assert.equal(
      await Order.countDocuments({ pharmacyId: fixture.pharmacyId }),
      1
    );
  }
);

//===============================================================

test(
  'concurrent terminal status changes commit exactly one stock outcome',
  { skip: shouldSkip },

  async (t) => {
    const registerCleanup = registerMongoFixtureCleanup(t);

    await mongoose.connect(getTestMongoUri());

    const fixture = await createCheckoutFixture(registerCleanup, { stock: 5 });

    const actor = {
      id: fixture.pharmacyOwnerId.toString(),
      role: 'pharmacy' as const,
    };

    const checkout = await checkoutFixture(fixture);

    await updateOrderStatusService(actor, checkout.order.id, {
      status: 'in_progress',
    });

    const results = await Promise.allSettled([
      updateOrderStatusService(actor, checkout.order.id, {
        status: 'successful',
      }),

      updateOrderStatusService(actor, checkout.order.id, {
        status: 'rejected',
        rejectionReason: 'Concurrent rejection test',
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    const rejectedError = rejected[0]?.reason as { status?: number };

    assert.equal(rejectedError.status, 409);

    const [order, offer] = await Promise.all([
      Order.findById(checkout.order.id).lean<{
        status: 'successful' | 'rejected';
        statusHistory: Array<{ status: string }>;
      } | null>(),

      ProductOffer.findById(fixture.offerId).lean<{
        totalQuantity: number;
        availableQuantity: number;
        reservedQuantity: number;
      } | null>(),
    ]);

    assert.ok(order);
    assert.ok(offer);
    assert.ok(order.status === 'successful' || order.status === 'rejected');

    assert.equal(
      order.statusHistory.filter(
        (entry) => entry.status === 'successful' || entry.status === 'rejected'
      ).length,
      1
    );

    assert.equal(offer.reservedQuantity, 0);

    if (order.status === 'successful') {
      assert.equal(offer.totalQuantity, 4);
      assert.equal(offer.availableQuantity, 4);
    } else {
      assert.equal(offer.totalQuantity, 5);
      assert.equal(offer.availableQuantity, 5);
    }
  }
);
