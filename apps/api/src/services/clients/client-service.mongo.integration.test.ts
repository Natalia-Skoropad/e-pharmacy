import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { adminClientProductsQuerySchema } from '../../schemas/clients/admin-client-read.schema';

import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { Product } from '../../models/catalog/product.model';
import { User } from '../../models/accounts/user.model';

import { getAdminClientProductsService } from '../admin/clients/admin-client-products.service';
import { getTestProductCategoryId } from '../catalog/__tests__/product-category-test.helper';
import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

import { getClientsService } from './client-registry.service';
import { getClientPurchasedProductsService } from './client-purchases.service';

//===================================================================

const TEST_MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;
const shouldSkip = !TEST_MONGODB_URI;

//===================================================================

function getTestMongoUri(): string {
  if (!TEST_MONGODB_URI) {
    throw new Error(
      'E_PHARMACY_TEST_MONGODB_URI is required for Mongo integration tests.'
    );
  }

  return TEST_MONGODB_URI;
}

//===================================================================

function testPhone(prefix: string, suffix: string): string {
  const digits = suffix
    .replace(/[^0-9]/g, '')
    .padEnd(7, '1')
    .slice(0, 7);

  return `+380${prefix}${digits}`;
}

//===================================================================

async function createSuccessfulOrder({
  pharmacyId,
  userId,
  productId,
  createdAt,
  totalPrice,
  quantity = 1,
  orderNumber,
  snapshot,
}: Readonly<{
  pharmacyId: Types.ObjectId;
  userId: Types.ObjectId;
  productId: Types.ObjectId;
  createdAt: Date;
  totalPrice: number;
  quantity?: number;
  orderNumber: string;

  snapshot: Readonly<{
    name: string;
    article: string;
    categoryId: Types.ObjectId;
    categoryNameSnapshot: string;
    categorySlugSnapshot: string;
    imageUrl?: string;
  }>;
}>) {
  const productOfferId = new Types.ObjectId();

  return Order.create({
    pharmacyId,
    userId,
    pharmacySnapshot: { name: 'Client Aggregate Test Pharmacy' },

    items: [
      {
        productId,
        productOfferId,
        productSnapshot: snapshot,
        quantity,
        unitPrice: totalPrice / quantity,
        totalPrice,
      },
    ],

    totalItems: quantity,
    totalPrice,
    currency: '₴',
    paymentMethod: 'cash',
    delivery: { method: 'pickup' },
    status: 'successful',
    statusHistory: [],
    activityHistory: [],
    managerComments: [],
    orderNumber,
    createdByType: 'client',
    createdAt,
    updatedAt: createdAt,
  });
}

//===================================================================

test(
  'first-order filters are applied after canonical client metrics are derived',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const medicineCategoryId = await getTestProductCategoryId();

    const ownerId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();
    const januaryClientId = new Types.ObjectId();
    const septemberClientId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const suffix = new Types.ObjectId().toHexString().slice(-8);

    await seedIntegrationPharmacyActors([ownerId]);

    await Pharmacy.create({
      _id: pharmacyId,
      ownerId,
      managerUserIds: [],
      documents: [],
      name: 'Client Aggregate Test Pharmacy',
      status: 'active',
    });

    await Promise.all([
      User.create({
        _id: januaryClientId,
        name: 'January Client',
        email: `client-january-${suffix}@example.com`,
        password: 'hashed-password',
        phone: testPhone('50', suffix),
        role: 'client',
        status: 'active',
      }),

      User.create({
        _id: septemberClientId,
        name: 'September Client',
        email: `client-september-${suffix}@example.com`,
        password: 'hashed-password',
        phone: testPhone('67', suffix.split('').reverse().join('')),
        role: 'client',
        status: 'active',
      }),
    ]);

    const snapshot = {
      name: 'Historical Medicine',
      article: `HIST-${suffix.toUpperCase()}`,
      categoryId: medicineCategoryId,
      categoryNameSnapshot: 'Medicine',
      categorySlugSnapshot: 'medicine',
    };

    await Promise.all([
      createSuccessfulOrder({
        pharmacyId,
        userId: januaryClientId,
        productId,
        createdAt: new Date('2026-01-10T10:00:00.000Z'),
        totalPrice: 100,
        orderNumber: `JAN-1-${suffix}`,
        snapshot,
      }),

      createSuccessfulOrder({
        pharmacyId,
        userId: januaryClientId,
        productId,
        createdAt: new Date('2026-09-10T10:00:00.000Z'),
        totalPrice: 200,
        quantity: 2,
        orderNumber: `JAN-2-${suffix}`,
        snapshot,
      }),

      createSuccessfulOrder({
        pharmacyId,
        userId: septemberClientId,
        productId,
        createdAt: new Date('2026-09-05T10:00:00.000Z'),
        totalPrice: 300,
        orderNumber: `SEP-1-${suffix}`,
        snapshot,
      }),

      createSuccessfulOrder({
        pharmacyId,
        userId: septemberClientId,
        productId,
        createdAt: new Date('2026-10-05T10:00:00.000Z'),
        totalPrice: 400,
        orderNumber: `SEP-2-${suffix}`,
        snapshot,
      }),
    ]);

    try {
      const filtered = await getClientsService(ownerId.toString(), {
        page: 1,
        perPage: 20,
        firstOrderFrom: '2026-09-01',
        successfulOrders: 'repeat',
      });

      assert.equal(filtered.total, 1);
      assert.equal(filtered.items[0]?.id, septemberClientId.toString());
      assert.equal(filtered.items[0]?.firstOrderAt, '2026-09-05T10:00:00.000Z');
      assert.equal(filtered.items[0]?.successfulOrdersCount, 2);
      assert.equal(filtered.items[0]?.successfulOrdersAmount, 700);

      const unfiltered = await getClientsService(ownerId.toString(), {
        page: 1,
        perPage: 20,
      });

      const januaryClient = unfiltered.items.find(
        (client) => client.id === januaryClientId.toString()
      );

      assert.ok(januaryClient);
      assert.equal(januaryClient.firstOrderAt, '2026-01-10T10:00:00.000Z');
      assert.equal(januaryClient.successfulOrdersCount, 2);
      assert.equal(januaryClient.successfulOrdersAmount, 300);
      assert.equal(unfiltered.statistics.repeat, 2);
      assert.equal(unfiltered.earliestCreatedAt, '2026-01-10');

      // The product's buyers have one row each: orders, units and revenue
      // are three independent metrics based only on successful orders.
      const productBuyers = await getClientsService(ownerId.toString(), {
        page: 1,
        perPage: 20,
        scope: 'owner',
        productId: productId.toString(),
      });

      assert.equal(productBuyers.total, 2);

      assert.deepEqual(productBuyers.availableClientAddedDates, [
        '2026-01-10',
        '2026-09-05',
      ]);

      // Available date choices are not limited by the current page or date
      // range: the calendar must still show real buyer dates after filtering.
      const noBuyersInPeriod = await getClientsService(ownerId.toString(), {
        page: 1,
        perPage: 1,
        scope: 'owner',
        productId: productId.toString(),
        firstOrderFrom: '2026-11-01',
      });

      assert.equal(noBuyersInPeriod.total, 0);

      assert.deepEqual(noBuyersInPeriod.availableClientAddedDates, [
        '2026-01-10',
        '2026-09-05',
      ]);

      const firstBuyer = productBuyers.items.find(
        (client) => client.id === januaryClientId.toString()
      );

      assert.equal(firstBuyer?.successfulOrdersCount, 2);
      assert.equal(firstBuyer?.productQuantity, 3);
      assert.equal(firstBuyer?.successfulOrdersAmount, 300);

      await createSuccessfulOrder({
        pharmacyId,
        userId: januaryClientId,
        productId,
        createdAt: new Date('2026-11-10T10:00:00.000Z'),
        quantity: 4,
        totalPrice: 400,
        orderNumber: `JAN-3-${suffix}`,
        snapshot,
      });

      const updatedBuyers = await getClientsService(ownerId.toString(), {
        page: 1,
        perPage: 20,
        scope: 'owner',
        productId: productId.toString(),
      });

      assert.equal(updatedBuyers.total, 2);

      const updatedBuyer = updatedBuyers.items.find(
        (client) => client.id === januaryClientId.toString()
      );

      assert.equal(updatedBuyer?.successfulOrdersCount, 3);
      assert.equal(updatedBuyer?.productQuantity, 7);
      assert.equal(updatedBuyer?.successfulOrdersAmount, 700);
    } finally {
      await Promise.all([
        Order.deleteMany({ pharmacyId }),

        User.deleteMany({
          _id: { $in: [ownerId, januaryClientId, septemberClientId] },
        }),

        Pharmacy.deleteOne({ _id: pharmacyId }),
      ]);

      await mongoose.disconnect();
    }
  }
);

//===================================================================

test(
  'purchased-product history stays on the order snapshot while current metadata controls availability',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const medicineCategoryId = await getTestProductCategoryId();
    const beautyCategoryId = await getTestProductCategoryId('beauty');

    const ownerId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const suffix = new Types.ObjectId().toHexString().slice(-8).toUpperCase();

    await seedIntegrationPharmacyActors([ownerId]);

    await Promise.all([
      Pharmacy.create({
        _id: pharmacyId,
        ownerId,
        managerUserIds: [],
        documents: [],
        name: 'Historical Product Test Pharmacy',
        status: 'active',
      }),

      User.create({
        _id: clientId,
        name: 'Historical Client',
        email: `history-${suffix.toLowerCase()}@example.com`,
        password: 'hashed-password',
        phone: testPhone('93', suffix),
        role: 'client',
        status: 'active',
      }),

      Product.create({
        _id: productId,
        name: 'Aspirin Forte',
        article: `NEW-${suffix}`,
        categoryId: beautyCategoryId,
        imageUrl: 'https://example.com/current.jpg',
        status: 'active',
        inStock: true,
      }),
    ]);

    await createSuccessfulOrder({
      pharmacyId,
      userId: clientId,
      productId,
      createdAt: new Date('2026-08-12T10:00:00.000Z'),
      totalPrice: 250,
      orderNumber: `HISTORY-${suffix}`,

      snapshot: {
        name: 'Aspirin 100',
        article: `OLD-${suffix}`,
        categoryId: medicineCategoryId,
        categoryNameSnapshot: 'Medicine',
        categorySlugSnapshot: 'medicine',
        imageUrl: 'https://example.com/historical.jpg',
      },
    });

    try {
      const current = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),
        { page: 1, perPage: 20 }
      );

      const currentItem = current.items[0];

      assert.ok(currentItem);
      assert.equal(currentItem.name, 'Aspirin 100');
      assert.equal(currentItem.article, `OLD-${suffix}`);

      assert.deepEqual(currentItem.category, {
        id: medicineCategoryId.toString(),
        name: 'Medicine',
        slug: 'medicine',
      });

      assert.equal(currentItem.photoUrl, 'https://example.com/historical.jpg');
      assert.equal(currentItem.totalAmount, 250);
      assert.equal(currentItem.currentProductExists, true);
      assert.equal(currentItem.currentStatus, 'active');

      // The global publication marker is identical in both cabinets. Neither
      // historical row exposes the private working copy itself.
      await Product.updateOne(
        { _id: productId },
        {
          $set: {
            pendingPublication: {
              name: 'Unpublished test name',
              article: `NEW-${suffix}`,
              categoryId: beautyCategoryId,
              brand: null,
              series: null,
              manufacturer: null,
              releaseForm: null,
              activeIngredients: null,
              activeIngredientCount: null,
              description: null,
              productImage: null,
            },
          },
        }
      );

      const adminQuery = adminClientProductsQuerySchema.parse({});

      const adminWithDraft = await getAdminClientProductsService(
        clientId.toString(),
        adminQuery
      );

      const pharmacyWithDraft = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),
        { page: 1, perPage: 20 }
      );

      assert.equal(adminWithDraft.items[0]?.hasUnpublishedChanges, true);
      assert.equal(pharmacyWithDraft.items[0]?.hasUnpublishedChanges, true);
      assert.equal(adminWithDraft.items[0]?.name, 'Aspirin 100');
      assert.ok(!('pendingPublication' in adminWithDraft.items[0]!));

      await Product.updateOne(
        { _id: productId },
        { $set: { status: 'blocked' } }
      );

      const blocked = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),
        { page: 1, perPage: 20 }
      );

      const blockedItem = blocked.items[0];

      assert.ok(blockedItem);
      assert.equal(blockedItem.name, 'Aspirin 100');
      assert.equal(blockedItem.article, `OLD-${suffix}`);

      assert.deepEqual(blockedItem.category, {
        id: medicineCategoryId.toString(),
        name: 'Medicine',
        slug: 'medicine',
      });

      assert.equal(blockedItem.photoUrl, 'https://example.com/historical.jpg');
      assert.equal(blockedItem.currentProductExists, true);
      assert.equal(blockedItem.currentStatus, 'blocked');

      const adminBlocked = await getAdminClientProductsService(
        clientId.toString(),
        adminQuery
      );

      assert.equal(adminBlocked.items[0]?.hasUnpublishedChanges, false);

      await Product.deleteOne({ _id: productId });

      const deleted = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),
        { page: 1, perPage: 20 }
      );

      const deletedItem = deleted.items[0];

      assert.ok(deletedItem);
      assert.equal(deletedItem.name, 'Aspirin 100');
      assert.equal(deletedItem.article, `OLD-${suffix}`);

      assert.deepEqual(deletedItem.category, {
        id: medicineCategoryId.toString(),
        name: 'Medicine',
        slug: 'medicine',
      });

      assert.equal(deletedItem.photoUrl, 'https://example.com/historical.jpg');
      assert.equal(deletedItem.currentProductExists, false);
      assert.equal(deletedItem.currentStatus, null);
    } finally {
      await Promise.all([
        Order.deleteMany({ pharmacyId }),
        Product.deleteOne({ _id: productId }),
        User.deleteMany({ _id: { $in: [ownerId, clientId] } }),
        Pharmacy.deleteOne({ _id: pharmacyId }),
      ]);

      await mongoose.disconnect();
    }
  }
);

//===================================================================

test(
  'purchased products aggregate repeated product purchases across successful orders',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const medicineCategoryId = await getTestProductCategoryId();
    const ownerId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const suffix = new Types.ObjectId().toHexString().slice(-8).toUpperCase();

    await seedIntegrationPharmacyActors([ownerId]);

    await Promise.all([
      Pharmacy.create({
        _id: pharmacyId,
        ownerId,
        managerUserIds: [],
        documents: [],
        name: 'Purchased Product Aggregate Pharmacy',
        status: 'active',
      }),

      User.create({
        _id: clientId,
        name: 'Aggregate Client',
        email: `aggregate-${suffix.toLowerCase()}@example.com`,
        password: 'hashed-password',
        phone: testPhone('68', suffix),
        role: 'client',
        status: 'active',
      }),

      Product.create({
        _id: productId,
        name: 'Current Aggregate Product',
        article: `EPH-${suffix}`,
        categoryId: medicineCategoryId,
        status: 'active',
        inStock: true,
      }),
    ]);

    await Promise.all([
      createSuccessfulOrder({
        pharmacyId,
        userId: clientId,
        productId,
        createdAt: new Date('2026-09-15T10:00:00.000Z'),
        totalPrice: 500,
        quantity: 5,
        orderNumber: `AGG-1-${suffix}`,

        snapshot: {
          name: 'Historical Aggregate Product',
          article: `EPH-${suffix}`,
          categoryId: medicineCategoryId,
          categoryNameSnapshot: 'Medicine',
          categorySlugSnapshot: 'medicine',
        },
      }),

      createSuccessfulOrder({
        pharmacyId,
        userId: clientId,
        productId,
        createdAt: new Date('2026-09-16T10:00:00.000Z'),
        totalPrice: 770,
        quantity: 7,
        orderNumber: `AGG-2-${suffix}`,

        snapshot: {
          name: 'Historical Aggregate Product',
          article: `EPH-${suffix}`,
          categoryId: medicineCategoryId,
          categoryNameSnapshot: 'Medicine',
          categorySlugSnapshot: 'medicine',
        },
      }),
    ]);

    try {
      const response = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),
        { page: 1, perPage: 20 }
      );

      assert.equal(response.total, 1);
      assert.equal(response.items.length, 1);

      const item = response.items[0];

      assert.ok(item);
      assert.equal(item.productId, productId.toString());
      assert.equal(item.firstOrderDate, '2026-09-15T10:00:00.000Z');
      assert.equal(item.ordersCount, 2);
      assert.equal(item.quantity, 12);
      assert.equal(item.totalAmount, 1270);
      assert.equal(response.earliestCreatedAt, '2026-09-15');
      assert.deepEqual(response.availableFirstOrderDates, ['2026-09-15']);

      // The date filter applies to the first purchase of each product,
      // not the date of every later order of the same product.
      const noMatchingFirstOrders = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),

        {
          page: 1,
          perPage: 20,
          dateFrom: '2026-09-16',
          dateTo: '2026-09-16',
        }
      );

      assert.equal(noMatchingFirstOrders.total, 0);

      assert.deepEqual(noMatchingFirstOrders.availableFirstOrderDates, [
        '2026-09-15',
      ]);

      const matchingFirstOrder = await getClientPurchasedProductsService(
        ownerId.toString(),
        clientId.toString(),

        {
          page: 1,
          perPage: 20,
          dateFrom: '2026-09-15',
          dateTo: '2026-09-15',
        }
      );

      assert.equal(matchingFirstOrder.total, 1);
    } finally {
      await Promise.all([
        Order.deleteMany({ pharmacyId }),
        Product.deleteOne({ _id: productId }),
        User.deleteMany({ _id: { $in: [ownerId, clientId] } }),
        Pharmacy.deleteOne({ _id: pharmacyId }),
      ]);

      await mongoose.disconnect();
    }
  }
);
