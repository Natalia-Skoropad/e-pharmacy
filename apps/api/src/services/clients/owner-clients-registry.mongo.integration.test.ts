import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { Product } from '../../models/catalog/product.model';
import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import type { HttpError } from '../../types/http/errors';
import { ADMIN_PERMISSIONS } from '../../constants/admin/access/admin-permissions';

import {
  adminClientListQuerySchema,
  adminProductClientsQuerySchema,
  adminClientOptionsQuerySchema,
  adminClientPharmaciesQuerySchema,
  adminClientProductsQuerySchema,
} from '../../schemas/clients/admin-client-read.schema';

import { clientsQuerySchema } from '../../schemas/clients/client.schema';

import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';
import { getTestProductCategoryId } from '../catalog/__tests__/product-category-test.helper';

import {
  listAdminClientsService,
  listAdminProductClientsService,
  listAdminProductClientOptionsService,
  listAdminClientOptionsService,
  getAdminClientDetailService,
  getAdminClientOrderStatisticsService,
  getAdminClientSalesStatisticsService,
} from '../admin/clients/admin-client-read.service';

import { getAdminClientProductsService } from '../admin/clients/admin-client-products.service';
import { getAdminClientPharmaciesService } from '../admin/clients/admin-client-pharmacies.service';

import {
  getClientsService,
  getClientByIdService,
} from './client-registry.service';

import { getClientPharmaciesService } from './client-pharmacies.service';

import {
  getClientOrderStatisticsService,
  getClientSalesStatisticsService,
} from './client-analytics.service';

import { getOrdersService } from '../orders/order-query.service';

//===================================================================

const uri = process.env.E_PHARMACY_TEST_MONGODB_URI;

//===================================================================

function phoneFrom(id: Types.ObjectId): string {
  return `+380${(BigInt(`0x${id.toHexString()}`) % 1_000_000_000n).toString().padStart(9, '0')}`;
}

//===================================================================

test(
  '14.18.16: owner Clients registry isolates two pharmacies, preserves default clients and rejects foreign filters',
  { skip: !uri },

  async () => {
    await mongoose.connect(uri!);

    const categoryId = await getTestProductCategoryId();
    const ownerId = new Types.ObjectId();
    const foreignOwnerId = new Types.ObjectId();
    const a = new Types.ObjectId();
    const b = new Types.ObjectId();
    const foreign = new Types.ObjectId();
    const sharedClient = new Types.ObjectId();
    const foreignClient = new Types.ObjectId();
    const defaultA = new Types.ObjectId();
    const defaultB = new Types.ObjectId();
    const removedPharmacy = new Types.ObjectId();
    const withoutOrders = new Types.ObjectId();
    const repeatedProductId = new Types.ObjectId();
    const ids = [a, b, foreign, removedPharmacy];

    const users = [
      ownerId,
      foreignOwnerId,
      sharedClient,
      foreignClient,
      defaultA,
      defaultB,
      withoutOrders,
    ];

    const suffix = ownerId.toHexString().slice(-8);

    try {
      await seedIntegrationPharmacyActors([ownerId, foreignOwnerId]);

      await Pharmacy.insertMany([
        {
          _id: a,
          ownerId,
          name: `Clients Alpha ${suffix}`,
          status: 'active',
          documents: [],
        },
        {
          _id: b,
          ownerId,
          name: `Clients Beta ${suffix}`,
          status: 'active',
          documents: [],
        },
        {
          _id: foreign,
          ownerId: foreignOwnerId,
          name: `Clients Foreign ${suffix}`,
          status: 'active',
          documents: [],
        },
      ]);

      await User.insertMany([
        {
          _id: sharedClient,
          name: 'Common Client',
          email: `common-${suffix}@example.com`,
          password: 'test-hash',
          phone: phoneFrom(sharedClient),
          address: 'Harbor Street 23',
          role: 'client',
          status: 'active',
        },
        {
          _id: foreignClient,
          name: 'Foreign Client',
          email: `foreign-${suffix}@example.com`,
          password: 'test-hash',
          phone: phoneFrom(foreignClient),
          role: 'client',
          status: 'active',
        },
        {
          _id: defaultA,
          name: 'Walk-in client',
          email: `walkina-${suffix}@example.com`,
          password: 'test-hash',
          phone: phoneFrom(defaultA),
          role: 'client',
          status: 'active',
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: a,
        },
        {
          _id: defaultB,
          name: 'Walk-in client',
          email: `walkinb-${suffix}@example.com`,
          password: 'test-hash',
          phone: phoneFrom(defaultB),
          role: 'client',
          status: 'active',
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: b,
        },
      ]);

      const placeOrder = (
        pharmacyId: Types.ObjectId,
        userId: Types.ObjectId,
        price: number,
        tag: string,
        productId = new Types.ObjectId()
      ) => ({
        pharmacyId,
        userId,
        pharmacySnapshot: { name: 'Pharmacy' },

        items: [
          {
            productId,
            productOfferId: new Types.ObjectId(),

            productSnapshot: {
              name: 'Historical product',
              article: `HIST-${suffix}-${tag}`,
              categoryId,
              categoryNameSnapshot: 'Medicine',
              categorySlugSnapshot: 'medicine',
            },

            quantity: 1,
            unitPrice: price,
            totalPrice: price,
          },
        ],

        totalItems: 1,
        totalPrice: price,
        currency: '₴',
        paymentMethod: 'cash',
        delivery: { method: 'pickup' },
        status: 'successful',
        successfulAt: new Date('2026-07-10T12:00:00Z'),
        statusHistory: [],
        activityHistory: [],
        managerComments: [],
        orderNumber: `CL-${suffix}-${tag}`,
        createdByType: 'client',
      });

      await Order.insertMany([
        placeOrder(a, sharedClient, 100, 'A1', repeatedProductId),
        placeOrder(a, sharedClient, 200, 'A2'),
        placeOrder(b, sharedClient, 400, 'B1'),
        placeOrder(foreign, foreignClient, 900, 'F1'),
      ]);

      const query = clientsQuerySchema.parse({
        page: 1,
        perPage: 20,
        scope: 'owner',
      });

      const result = await getClientsService(ownerId.toString(), query);

      assert.equal(result.total, 3); // one shared person + two distinct walk-in accounts
      assert.equal(result.statistics.total, 3);
      assert.equal(result.statistics.repeat, 1);

      const shared = result.items.filter(
        (row) => row.id === sharedClient.toString()
      );

      assert.equal(shared.length, 1);
      assert.equal(shared[0].successfulOrdersCount, 3);
      assert.equal(shared[0].successfulOrdersAmount, 700);

      const productBuyers = await getClientsService(ownerId.toString(), {
        ...query,
        productId: repeatedProductId.toString(),
      });

      assert.equal(productBuyers.total, 1);
      assert.equal(productBuyers.statistics.total, 1);
      assert.equal(productBuyers.items[0]?.id, sharedClient.toString());
      assert.equal(productBuyers.items[0]?.successfulOrdersCount, 1);
      assert.equal(productBuyers.items[0]?.successfulOrdersAmount, 100);
      assert.equal(productBuyers.items[0]?.productQuantity, 1);

      const selection = await getClientsService(ownerId.toString(), {
        ...query,
        orderPharmacyId: b.toString(),
        status: 'active',
      });

      assert.deepEqual(
        new Set(selection.items.map((row) => row.id)),
        new Set([sharedClient.toString(), defaultB.toString()])
      );

      await assert.rejects(
        getClientsService(ownerId.toString(), {
          ...query,
          orderPharmacyId: foreign.toString(),
        })
      );

      const clientDetail = await getClientByIdService(
        ownerId.toString(),
        sharedClient.toString(),
        true
      );

      assert.equal(clientDetail.client.successfulOrdersAmount, 700);
      assert.deepEqual(clientDetail.client, shared[0]);

      const canonicalDetail = await getClientByIdService(
        ownerId.toString(),
        sharedClient.toHexString().toUpperCase(),
        true
      );

      assert.deepEqual(canonicalDetail, clientDetail);

      await assert.rejects(
        getClientByIdService(ownerId.toString(), foreignClient.toString(), true)
      );

      const linkedPharmacies = await getClientPharmaciesService(
        ownerId.toString(),
        sharedClient.toString()
      );

      assert.equal(linkedPharmacies.items.length, 2);

      assert.deepEqual(
        new Set(linkedPharmacies.items.map((row) => row.pharmacyId)),
        new Set([a.toString(), b.toString()])
      );

      assert.equal(
        linkedPharmacies.items.find((row) => row.pharmacyId === a.toString())
          ?.successfulOrdersAmount,
        300
      );

      assert.equal(
        linkedPharmacies.items.find((row) => row.pharmacyId === b.toString())
          ?.successfulOrdersAmount,
        400
      );

      const walkInPharmacies = await getClientPharmaciesService(
        ownerId.toString(),
        defaultA.toString()
      );

      assert.equal(walkInPharmacies.items.length, 1);
      assert.equal(walkInPharmacies.items[0]?.pharmacyId, a.toString());
      assert.equal(walkInPharmacies.items[0]?.successfulOrdersCount, 0);
      assert.equal(walkInPharmacies.items[0]?.successfulOrdersAmount, 0);
      assert.equal(walkInPharmacies.items[0]?.firstOrderAt, null);

      assert.ok(
        result.items.some(
          (row) => row.isDefault && row.pharmacyId === a.toString()
        )
      );

      assert.ok(
        result.items.some(
          (row) => row.isDefault && row.pharmacyId === b.toString()
        )
      );

      assert.ok(
        result.items.every(
          (row) => row.pharmacyName && row.pharmacyId !== foreign.toString()
        )
      );

      assert.ok(
        !result.items.some((row) => row.id === foreignClient.toString())
      );

      // One remote searchable selector must match all five fields without
      // exposing another owner's clients or combining pharmacy-specific rows.
      for (const search of [
        sharedClient.toString().slice(-12),
        'Common Client',
        `common-${suffix}@example.com`,
        phoneFrom(sharedClient),
        'Harbor Street 23',
      ]) {
        const matches = await getClientsService(ownerId.toString(), {
          ...query,
          search,
        });

        assert.equal(matches.total, 1, `Client search field: ${search}`);

        assert.ok(
          matches.items.every((row) => row.id === sharedClient.toString())
        );
      }

      const foreignSearch = await getClientsService(ownerId.toString(), {
        ...query,
        search: 'Foreign Client',
      });

      assert.equal(foreignSearch.total, 0);

      const filtered = await getClientsService(ownerId.toString(), {
        ...query,
        pharmacyId: b.toString(),
      });

      assert.equal(filtered.total, 2);
      assert.equal(filtered.statistics.total, 2);

      assert.equal(
        filtered.items.find((row) => row.id === sharedClient.toString())
          ?.successfulOrdersAmount,
        400
      );

      const salesQuery = {
        dateFrom: '2026-07-01',
        dateTo: '2026-07-31',
        groupBy: 'month' as const,
      };

      const allOrderStats = await getClientOrderStatisticsService(
        ownerId.toString(),
        sharedClient.toString()
      );

      const pharmacyOrderStats = await getClientOrderStatisticsService(
        ownerId.toString(),
        sharedClient.toString(),
        b.toString()
      );

      assert.deepEqual(allOrderStats.successful, { count: 3, amount: 700 });

      assert.deepEqual(pharmacyOrderStats.successful, {
        count: 1,
        amount: 400,
      });

      const walkInOtherStats = await getClientOrderStatisticsService(
        ownerId.toString(),
        defaultA.toString(),
        b.toString()
      );

      assert.ok(
        Object.values(walkInOtherStats).every(
          ({ count, amount }) => count === 0 && amount === 0
        )
      );

      await assert.rejects(
        getClientOrderStatisticsService(
          ownerId.toString(),
          sharedClient.toString(),
          foreign.toString()
        ),
        { status: 403 }
      );

      const scopedOrdersQuery = {
        scope: 'owner',
        page: 1,
        perPage: 20,
        clientId: sharedClient.toString(),
        pharmacyId: b.toString(),
      } as const;

      const scopedOrders = await getOrdersService(
        ownerId.toString(),
        scopedOrdersQuery,
        'pharmacy'
      );

      assert.equal(scopedOrders.total, 1);
      assert.equal(scopedOrders.items.length, 1);
      assert.equal(scopedOrders.statistics.successful.amount, 400);

      await assert.rejects(
        getOrdersService(
          ownerId.toString(),
          { ...scopedOrdersQuery, pharmacyId: foreign.toString() },
          'pharmacy'
        ),

        { status: 403 }
      );

      const ownerSales = await getClientSalesStatisticsService(
        ownerId.toString(),
        sharedClient.toString(),
        salesQuery
      );

      const scopedSales = await getClientSalesStatisticsService(
        ownerId.toString(),
        sharedClient.toString(),
        { ...salesQuery, pharmacyId: b.toString() }
      );

      assert.ok(ownerSales.categories.length > 0);
      assert.deepEqual(scopedSales.categories, ownerSales.categories);
      assert.equal(ownerSales.points[0]?.values.medicine?.amount, 700);
      assert.equal(scopedSales.points[0]?.values.medicine?.amount, 400);

      await assert.rejects(
        getClientSalesStatisticsService(
          ownerId.toString(),
          sharedClient.toString(),

          { ...salesQuery, pharmacyId: foreign.toString() }
        ),

        (error: unknown) => (error as HttpError).status === 403
      );

      const walkInOtherSales = await getClientSalesStatisticsService(
        ownerId.toString(),
        defaultA.toString(),

        { ...salesQuery, pharmacyId: b.toString() }
      );

      assert.equal(walkInOtherSales.categories.length, 0);
      assert.ok(filtered.items.every((row) => row.pharmacyId === b.toString()));

      await assert.rejects(
        getClientsService(ownerId.toString(), {
          ...query,
          pharmacyId: foreign.toString(),
        }),

        (error: unknown) => (error as HttpError).status === 403
      );

      await assert.rejects(
        getClientsService(sharedClient.toString(), query),
        (error: unknown) => (error as HttpError).status === 403
      );

      const noRows = await getClientsService(foreignOwnerId.toString(), query);

      assert.equal(noRows.total, 1);

      // Stage 16.3: global read contracts use the same fixture only AFTER
      // existing owner assertions so no historical coverage is weakened.
      await User.create({
        _id: withoutOrders,
        name: 'No Orders Client',
        email: `no-orders-${suffix}@example.com`,
        password: 'test-hash',
        phone: phoneFrom(withoutOrders),
        role: 'client',
        status: 'blocked',
      });

      await Order.insertMany([
        placeOrder(foreign, sharedClient, 500, 'F2', repeatedProductId),
        placeOrder(removedPharmacy, sharedClient, 600, 'REMOVED'),

        {
          ...placeOrder(a, sharedClient, 80, 'REJECTED'),

          status: 'rejected',
          successfulAt: undefined,
        },
      ]);

      const auth = {
        userId: 'admin-test',
        status: 'active' as const,
        isPlatformOwner: false,

        permissions: [
          ADMIN_PERMISSIONS.clients.view,
          ADMIN_PERMISSIONS.clients.edit,
        ],
      };

      const global = await listAdminClientsService(
        adminClientListQuerySchema.parse({ clientId: sharedClient.toString() })
      );

      assert.equal(global.total, 1);
      assert.equal(global.items[0]?.successfulOrdersCount, 5);
      assert.equal(global.items[0]?.successfulOrdersAmount, 1800);
      assert.ok(global.statistics.total >= 5);

      // The deferred page lookup must return exactly the same row, dates and
      // global status counters as the eager successful-orders-filter path.
      const eagerGlobal = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          clientId: sharedClient.toString(),
          successfulOrders: 'successful',
          page: 99,
        })
      );

      assert.deepEqual(eagerGlobal, global);

      const absentClient = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          clientId: String(new Types.ObjectId()),
          page: 99,
        })
      );

      assert.deepEqual(absentClient.items, []);
      assert.equal(absentClient.page, 1);
      assert.equal(absentClient.total, 0);
      assert.deepEqual(absentClient.statistics, global.statistics);
      assert.deepEqual(absentClient.availableClientAddedDates, []);

      assert.equal(
        global.statistics.total,
        global.statistics.active + global.statistics.blocked
      );

      const allProducts = await getAdminClientProductsService(
        sharedClient.toString(),
        adminClientProductsQuerySchema.parse({ page: 99 })
      );

      assert.equal(allProducts.page, 1);
      assert.equal(allProducts.total, 4);

      const repeatedProduct = allProducts.items.find(
        (row) => row.productId === String(repeatedProductId)
      );

      assert.equal(repeatedProduct?.quantity, 2);
      assert.equal(repeatedProduct?.ordersCount, 2);
      assert.equal(repeatedProduct?.totalAmount, 600);

      assert.equal(
        allProducts.earliestCreatedAt,
        allProducts.availableFirstOrderDates[0]
      );

      assert.equal(
        allProducts.items.reduce((sum, row) => sum + row.totalAmount, 0),
        1800
      );

      assert.ok(allProducts.items.every((row) => row.currentStatus === null));

      assert.ok(
        allProducts.categories.some((category) => category.slug === 'medicine')
      );

      assert.ok(
        allProducts.items.every((row) => row.hasUnpublishedChanges === false)
      );

      const ownerProducts = await getAdminClientProductsService(
        sharedClient.toString(),
        adminClientProductsQuerySchema.parse({ ownerId: ownerId.toString() })
      );

      assert.equal(ownerProducts.total, 3);

      const ownerProduct = ownerProducts.items.find(
        (row) => row.productId === String(repeatedProductId)
      );

      assert.equal(ownerProduct?.quantity, 1);
      assert.equal(ownerProduct?.ordersCount, 1);
      assert.equal(ownerProduct?.totalAmount, 100);

      assert.equal(
        ownerProducts.items.reduce((sum, row) => sum + row.totalAmount, 0),
        700
      );

      const emptyProducts = await getAdminClientProductsService(
        sharedClient.toString(),

        adminClientProductsQuerySchema.parse({
          ownerId: new Types.ObjectId().toString(),
        })
      );

      assert.equal(emptyProducts.total, 0);
      assert.deepEqual(emptyProducts.categories, []);

      for (const id of [withoutOrders, defaultA]) {
        const purchases = await getAdminClientProductsService(
          id.toString(),
          adminClientProductsQuerySchema.parse({})
        );

        assert.equal(purchases.total, 0);
      }

      const adminPharmacies = await getAdminClientPharmaciesService(
        sharedClient.toString(),
        adminClientPharmaciesQuerySchema.parse({ page: 99 })
      );

      assert.equal(adminPharmacies.page, 1);
      assert.equal(adminPharmacies.total, 3);

      assert.deepEqual(
        new Set(adminPharmacies.items.map((row) => row.pharmacyId)),
        new Set([a, b, foreign].map(String))
      );

      assert.equal(
        adminPharmacies.items.reduce(
          (sum, row) => sum + row.successfulOrdersAmount,
          0
        ),
        1200
      );

      const alpha = adminPharmacies.items.find(
        (row) => row.pharmacyId === String(a)
      );

      assert.equal(alpha?.owner?.id, String(ownerId));
      assert.equal(alpha?.ordersCount, 3);
      assert.equal(alpha?.successfulOrdersCount, 2);
      assert.equal(alpha?.successfulOrdersAmount, 300);

      const ownerPharmacies = await getAdminClientPharmaciesService(
        sharedClient.toString(),
        adminClientPharmaciesQuerySchema.parse({
          ownerId: String(foreignOwnerId),
        })
      );

      assert.deepEqual(
        ownerPharmacies.items.map((row) => row.pharmacyId),
        [String(foreign)]
      );

      assert.equal(ownerPharmacies.items[0]?.owner?.id, String(foreignOwnerId));

      const selectedPharmacy = await getAdminClientPharmaciesService(
        sharedClient.toString(),

        adminClientPharmaciesQuerySchema.parse({
          ownerId: String(ownerId),
          pharmacyId: String(b),
          pharmacySearch: 'Beta',
          status: 'active',
        })
      );

      assert.deepEqual(
        selectedPharmacy.items.map((row) => row.pharmacyId),
        [String(b)]
      );

      assert.equal(selectedPharmacy.items[0]?.successfulOrdersAmount, 400);

      for (const query of [
        { ownerId: String(ownerId), pharmacyId: String(foreign) },
        { ownerId: String(ownerId), pharmacyId: String(removedPharmacy) },
        { pharmacySearch: 'does-not-match' },
        { createdTo: '2000-01-01' },
      ]) {
        const empty = await getAdminClientPharmaciesService(
          sharedClient.toString(),
          adminClientPharmaciesQuerySchema.parse(query)
        );

        assert.equal(empty.total, 0);
        assert.equal(empty.items.length, 0);
      }

      const adminWalkIn = await getAdminClientPharmaciesService(
        defaultA.toString(),
        adminClientPharmaciesQuerySchema.parse({})
      );

      assert.equal(adminWalkIn.total, 1);
      assert.equal(adminWalkIn.items[0]?.pharmacyId, String(a));
      assert.equal(adminWalkIn.items[0]?.successfulOrdersCount, 0);
      assert.equal(adminWalkIn.items[0]?.firstOrderAt, null);

      const noPharmacies = await getAdminClientPharmaciesService(
        withoutOrders.toString(),
        adminClientPharmaciesQuerySchema.parse({})
      );

      assert.equal(noPharmacies.total, 0);
      assert.equal(noPharmacies.earliestCreatedAt, null);

      await assert.rejects(
        getAdminClientPharmaciesService(
          String(ownerId),
          adminClientPharmaciesQuerySchema.parse({})
        ),

        (error: unknown) => (error as HttpError).status === 404
      );

      const scoped = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          ownerId: ownerId.toString(),
          clientId: sharedClient.toString(),
          status: 'active',
        })
      );

      assert.equal(scoped.statistics.total, 3);
      assert.equal(scoped.total, 1);
      assert.equal(scoped.items[0]?.successfulOrdersCount, 3);
      assert.equal(scoped.items[0]?.successfulOrdersAmount, 700);

      // Stage 16.14.1: the Owner Clients tab reuses this exact registry scope.
      const ownerRegistry = await listAdminClientsService(
        adminClientListQuerySchema.parse({ ownerId: String(ownerId) })
      );

      assert.deepEqual(
        new Set(ownerRegistry.items.map((row) => row.id)),
        new Set([String(sharedClient), String(defaultA), String(defaultB)])
      );

      assert.equal(ownerRegistry.statistics.total, 3);
      assert.equal(ownerRegistry.total, 3);

      const ownerPharmacyRegistry = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          ownerId: String(ownerId),
          pharmacyId: String(b),
        })
      );

      assert.deepEqual(
        new Set(ownerPharmacyRegistry.items.map((row) => row.id)),
        new Set([String(sharedClient), String(defaultB)])
      );

      assert.equal(ownerPharmacyRegistry.statistics.total, 2);

      assert.equal(
        ownerPharmacyRegistry.items.find(
          (row) => row.id === String(sharedClient)
        )?.successfulOrdersAmount,
        400
      );

      // Stage 16.14.2: the pharmacy tab uses both fixed IDs for the registry and search.
      const pharmacyScope = { ownerId: String(ownerId), pharmacyId: String(b) };

      const pharmacyOptions = await listAdminClientOptionsService(
        adminClientOptionsQuerySchema.parse(pharmacyScope)
      );

      assert.deepEqual(
        new Set(pharmacyOptions.items.map((row) => row.id)),
        new Set([String(sharedClient), String(defaultB)])
      );

      const foreignClientOption = await listAdminClientOptionsService(
        adminClientOptionsQuerySchema.parse({
          ...pharmacyScope,
          clientId: String(defaultA),
        })
      );

      assert.equal(foreignClientOption.total, 0);

      const outsidePharmacy = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          ...pharmacyScope,
          clientId: String(defaultA),
          page: 99,
        })
      );

      assert.equal(outsidePharmacy.total, 0);
      assert.equal(outsidePharmacy.page, 1);
      assert.equal(outsidePharmacy.statistics.total, 2);

      await assert.rejects(
        listAdminClientOptionsService(
          adminClientOptionsQuerySchema.parse({
            ownerId: String(ownerId),
            pharmacyId: String(foreign),
          })
        ),

        (error: unknown) => (error as HttpError).status === 400
      );

      const ownerOptions = await listAdminClientOptionsService(
        adminClientOptionsQuerySchema.parse({ ownerId: String(ownerId) })
      );

      assert.deepEqual(
        new Set(ownerOptions.items.map((row) => row.id)),
        new Set([String(sharedClient), String(defaultA), String(defaultB)])
      );

      const emptyOwnerScope = { ownerId: String(new Types.ObjectId()) };

      const emptyOwnerRegistry = await listAdminClientsService(
        adminClientListQuerySchema.parse(emptyOwnerScope)
      );

      assert.deepEqual(emptyOwnerRegistry.items, []);
      assert.equal(emptyOwnerRegistry.statistics.total, 0);
      assert.equal(emptyOwnerRegistry.total, 0);

      const emptyOwnerOptions = await listAdminClientOptionsService(
        adminClientOptionsQuerySchema.parse(emptyOwnerScope)
      );

      assert.deepEqual(emptyOwnerOptions.items, []);

      const filteredOut = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          ownerId: ownerId.toString(),
          status: 'blocked',
          page: 99,
        })
      );

      assert.equal(filteredOut.total, 0);
      assert.equal(filteredOut.page, 1);
      assert.equal(filteredOut.statistics.total, 3);

      const emptyAccount = await getAdminClientDetailService(
        withoutOrders.toString(),
        auth
      );

      assert.equal(emptyAccount.client.firstOrderAt, null);
      assert.equal(emptyAccount.client.address, '');
      assert.equal(emptyAccount.client.successfulOrdersCount, 0);
      assert.equal(emptyAccount.client.status, 'blocked');

      const deferredEmptyAccount = await listAdminClientsService(
        adminClientListQuerySchema.parse({ clientId: withoutOrders.toString() })
      );

      assert.equal(deferredEmptyAccount.total, 1);
      assert.equal(deferredEmptyAccount.items[0]?.firstOrderAt, null);
      assert.equal(deferredEmptyAccount.items[0]?.successfulOrdersCount, 0);
      assert.equal(deferredEmptyAccount.items[0]?.successfulOrdersAmount, 0);

      const emptyRegistry = await listAdminClientsService(
        adminClientListQuerySchema.parse({
          clientId: withoutOrders.toString(),
          successfulOrders: 'other',
          page: 99,
        })
      );

      assert.equal(emptyRegistry.total, 1);
      assert.equal(emptyRegistry.page, 1);

      const walkIn = await getAdminClientDetailService(
        defaultA.toString(),
        auth
      );

      assert.equal(walkIn.client.isDefault, true);
      assert.equal(walkIn.client.firstOrderAt, null);
      assert.equal(walkIn.client.email, '');
      assert.equal(walkIn.client.phone, '');
      assert.equal(walkIn.client.address, '');
      assert.equal(walkIn.access.canChangeStatus, false);

      await User.updateOne(
        { _id: defaultA },
        { $set: { isDefaultPharmacyClient: false } }
      );

      try {
        const legacyWalkIn = await getAdminClientDetailService(
          String(defaultA),
          auth
        );

        assert.equal(legacyWalkIn.client.isDefault, true);
        assert.equal(legacyWalkIn.client.email, '');
        assert.equal(legacyWalkIn.client.phone, '');
        assert.equal(legacyWalkIn.client.address, '');
        assert.equal(legacyWalkIn.access.canChangeStatus, false);

        const pharmacyWalkIn = await getClientByIdService(
          String(ownerId),
          String(defaultA),
          true
        );

        assert.equal(pharmacyWalkIn.client.isDefault, true);
        assert.equal(pharmacyWalkIn.client.email, '');
        assert.equal(pharmacyWalkIn.client.pharmacyId, String(a));
      } finally {
        await User.updateOne(
          { _id: defaultA },
          { $set: { isDefaultPharmacyClient: true } }
        );
      }

      const options = await listAdminClientOptionsService(
        adminClientOptionsQuerySchema.parse({
          ownerId: ownerId.toString(),
          pharmacyId: a.toString(),
          clientId: defaultA.toString(),
        })
      );

      assert.equal(options.total, 1);
      assert.equal(options.items[0]?.id, defaultA.toString());
      assert.ok(!Object.hasOwn(options.items[0]!, 'email'));

      await assert.rejects(
        listAdminClientsService(
          adminClientListQuerySchema.parse({
            ownerId: ownerId.toString(),
            pharmacyId: foreign.toString(),
          })
        ),

        (error: unknown) => (error as HttpError).status === 400
      );

      await assert.rejects(
        getAdminClientDetailService(ownerId.toString(), auth),
        (error: unknown) => (error as HttpError).status === 404
      );

      const globalSales = await getAdminClientSalesStatisticsService(
        sharedClient.toString(),
        salesQuery
      );

      assert.equal(globalSales.points[0]?.values.medicine?.amount, 1800);

      const adminOwnerSales = await getAdminClientSalesStatisticsService(
        sharedClient.toString(),
        { ...salesQuery, ownerId: ownerId.toString() }
      );

      assert.equal(adminOwnerSales.points[0]?.values.medicine?.amount, 700);

      const adminPharmacySales = await getAdminClientSalesStatisticsService(
        sharedClient.toString(),
        { ...salesQuery, ownerId: ownerId.toString(), pharmacyId: b.toString() }
      );

      assert.equal(adminPharmacySales.points[0]?.values.medicine?.amount, 400);

      const emptySales = await getAdminClientSalesStatisticsService(
        sharedClient.toString(),
        { ...salesQuery, ownerId: withoutOrders.toString() }
      );

      assert.equal(emptySales.categories.length, 0);

      assert.equal(
        (
          await getAdminClientSalesStatisticsService(
            withoutOrders.toString(),
            salesQuery
          )
        ).categories.length,
        0
      );

      await assert.rejects(
        getAdminClientSalesStatisticsService(sharedClient.toString(), {
          ...salesQuery,
          ownerId: ownerId.toString(),
          pharmacyId: foreign.toString(),
        }),

        (error: unknown) => (error as HttpError).status === 400
      );

      await assert.rejects(
        getAdminClientSalesStatisticsService(ownerId.toString(), salesQuery),
        (error: unknown) => (error as HttpError).status === 404
      );

      const totals = await getAdminClientOrderStatisticsService(
        sharedClient.toString()
      );

      assert.deepEqual(totals.successful, { count: 5, amount: 1800 });
      assert.deepEqual(totals.rejected, { count: 1, amount: 80 });
      assert.deepEqual(totals.new, { count: 0, amount: 0 });

      assert.deepEqual(
        await getAdminClientOrderStatisticsService(withoutOrders.toString()),
        {
          new: { count: 0, amount: 0 },
          in_progress: { count: 0, amount: 0 },
          successful: { count: 0, amount: 0 },
          rejected: { count: 0, amount: 0 },
        }
      );
      // Stage 16.13: use an actual global product after the historical
      // missing-product assertions above. Include a multi-line order,
      // a removed pharmacy, Walk-in sale and a rejected matching order.
      await Product.create({
        _id: repeatedProductId,
        name: 'Product Clients fixture',
        article: `BUYERS-${suffix}`,
        categoryId,
        status: 'active',
        inStock: true,
      });

      const mixed = placeOrder(b, sharedClient, 40, 'MIXED', repeatedProductId);

      const second = placeOrder(
        b,
        sharedClient,
        25,
        'MIXED2',
        repeatedProductId
      );

      const unrelated = placeOrder(b, sharedClient, 999, 'OTHER');

      await Order.insertMany([
        {
          ...mixed,
          items: [...mixed.items, ...second.items, ...unrelated.items],
          totalItems: 3,
          totalPrice: 1064,
          createdAt: new Date('2026-07-10T21:30:00Z'), // 11 July in Kyiv
        },
        {
          ...placeOrder(
            removedPharmacy,
            sharedClient,
            80,
            'BUYREM',
            repeatedProductId
          ),

          createdAt: new Date('2026-07-13T12:00:00Z'),
        },
        {
          ...placeOrder(a, defaultA, 20, 'BUYWALK', repeatedProductId),
          createdAt: new Date('2026-07-12T12:00:00Z'),
        },
        {
          ...placeOrder(a, withoutOrders, 80, 'BUYREJECT', repeatedProductId),
          status: 'rejected',
          successfulAt: undefined,
        },
      ]);

      // Set the existing matching fixture timestamps after the earlier
      // registry assertions. The calendar and last-order checks are deterministic.
      await Order.collection.updateOne(
        { orderNumber: `CL-${suffix}-A1` },
        { $set: { createdAt: new Date('2026-07-12T10:00:00Z') } }
      );

      await Order.collection.updateOne(
        { orderNumber: `CL-${suffix}-F2` },
        { $set: { createdAt: new Date('2026-07-14T10:00:00Z') } }
      );

      const productId = String(repeatedProductId);

      const buyers = await listAdminProductClientsService(
        productId,
        adminProductClientsQuerySchema.parse({ page: 99 })
      );

      assert.equal(buyers.page, 1);
      assert.equal(buyers.total, 2);
      assert.deepEqual(buyers.statistics, { total: 2, active: 2, blocked: 0 });

      const buyer = buyers.items.find((row) => row.id === String(sharedClient));

      assert.equal(buyer?.successfulOrdersCount, 4);
      assert.equal(buyer?.successfulOrdersAmount, 745);
      assert.equal(buyer?.productQuantity, 5);
      assert.equal(buyer?.firstOrderAt, '2026-07-10T21:30:00.000Z');
      assert.equal(buyer?.lastOrderAt, '2026-07-14T10:00:00.000Z');
      assert.equal(buyers.earliestFirstOrderDate, '2026-07-11');

      assert.deepEqual(buyers.availableFirstOrderDates, [
        '2026-07-11',
        '2026-07-12',
      ]);

      assert.equal(
        buyers.items.find((row) => row.id === String(defaultA))?.isDefault,
        true
      );

      const ownerBuyers = await listAdminProductClientsService(
        productId,

        adminProductClientsQuerySchema.parse({
          ownerId: String(ownerId),
          clientId: String(sharedClient),
        })
      );

      assert.equal(ownerBuyers.total, 1);
      assert.equal(ownerBuyers.items[0]?.successfulOrdersCount, 2);
      assert.equal(ownerBuyers.items[0]?.successfulOrdersAmount, 165);
      assert.equal(ownerBuyers.items[0]?.productQuantity, 3);

      const pharmacyBuyers = await listAdminProductClientsService(
        productId,

        adminProductClientsQuerySchema.parse({
          ownerId: String(ownerId),
          pharmacyId: String(b),
        })
      );

      assert.equal(pharmacyBuyers.total, 1);
      assert.equal(pharmacyBuyers.items[0]?.successfulOrdersAmount, 65);
      assert.equal(pharmacyBuyers.items[0]?.productQuantity, 2);

      const buyerOptions = await listAdminProductClientOptionsService(
        productId,

        adminClientOptionsQuerySchema.parse({
          ownerId: String(ownerId),
          pharmacyId: String(b),
        })
      );

      assert.deepEqual(
        buyerOptions.items.map((row) => row.id),
        [String(sharedClient)]
      );

      assert.ok(!Object.hasOwn(buyerOptions.items[0]!, 'email'));

      const filteredBuyers = await listAdminProductClientsService(
        productId,
        adminProductClientsQuerySchema.parse({ firstOrderTo: '2000-01-01' })
      );

      assert.equal(filteredBuyers.total, 0);

      assert.deepEqual(
        filteredBuyers.availableFirstOrderDates,
        buyers.availableFirstOrderDates
      );

      await assert.rejects(
        listAdminProductClientsService(
          productId,

          adminProductClientsQuerySchema.parse({
            ownerId: String(ownerId),
            pharmacyId: String(foreign),
          })
        ),

        (error: unknown) => (error as HttpError).status === 400
      );

      await assert.rejects(
        listAdminProductClientOptionsService(
          String(new Types.ObjectId()),
          adminClientOptionsQuerySchema.parse({})
        ),

        (error: unknown) => (error as HttpError).status === 404
      );

      const kyivDay = await listAdminProductClientsService(
        productId,

        adminProductClientsQuerySchema.parse({
          firstOrderFrom: '2026-07-11',
          firstOrderTo: '2026-07-11',
        })
      );

      assert.deepEqual(
        kyivDay.items.map((row) => row.id),
        [String(sharedClient)]
      );

      // The first-order filter selects buyers, not individual order lines.
      assert.equal(kyivDay.items[0]?.successfulOrdersAmount, 745);
      assert.deepEqual(kyivDay.statistics, buyers.statistics);

      const emptyOwnerQuery = {
        ownerId: String(new Types.ObjectId()),
        page: 99,
      };

      const emptyOwner = await listAdminProductClientsService(
        productId,
        adminProductClientsQuerySchema.parse(emptyOwnerQuery)
      );

      assert.deepEqual(emptyOwner.items, []);
      assert.equal(emptyOwner.page, 1);
      assert.equal(emptyOwner.totalPages, 0);

      assert.deepEqual(emptyOwner.statistics, {
        total: 0,
        active: 0,
        blocked: 0,
      });

      assert.equal(emptyOwner.earliestFirstOrderDate, null);
      assert.deepEqual(emptyOwner.availableFirstOrderDates, []);

      const emptyOptions = await listAdminProductClientOptionsService(
        productId,
        adminClientOptionsQuerySchema.parse(emptyOwnerQuery)
      );

      assert.deepEqual(emptyOptions.items, []);
      assert.equal(emptyOptions.total, 0);
      assert.equal(emptyOptions.page, 1);

      const wrongScopeOption = await listAdminProductClientOptionsService(
        productId,

        adminClientOptionsQuerySchema.parse({
          ownerId: String(ownerId),
          pharmacyId: String(b),
          clientId: String(defaultA),
        })
      );

      assert.equal(wrongScopeOption.total, 0);

      await assert.rejects(
        listAdminProductClientsService(
          String(new Types.ObjectId()),
          adminProductClientsQuerySchema.parse({})
        ),

        (error: unknown) => (error as HttpError).status === 404
      );

      // An existing blocked client remains a buyer after a historical sale.
      // This adds a successful fixture only after the no-sale assertions.
      await Order.create({
        ...placeOrder(a, withoutOrders, 35, 'BUYBLOCKED', repeatedProductId),
        createdAt: new Date('2026-07-15T12:00:00Z'),
      });

      const blockedBuyers = await listAdminProductClientsService(
        productId,
        adminProductClientsQuerySchema.parse({ status: 'blocked' })
      );

      assert.deepEqual(
        blockedBuyers.items.map((row) => row.id),
        [String(withoutOrders)]
      );

      assert.equal(blockedBuyers.items[0]?.successfulOrdersAmount, 35);

      assert.deepEqual(blockedBuyers.statistics, {
        total: 3,
        active: 2,
        blocked: 1,
      });

      assert.deepEqual(blockedBuyers.availableFirstOrderDates, ['2026-07-15']);

      await Product.updateOne(
        { _id: repeatedProductId },
        { $set: { status: 'blocked' } }
      );

      const blockedProductBuyers = await listAdminProductClientsService(
        productId,
        adminProductClientsQuerySchema.parse({})
      );

      assert.equal(blockedProductBuyers.total, buyers.total + 1);
    } finally {
      await Order.deleteMany({ pharmacyId: { $in: ids } });
      await Product.deleteOne({ _id: repeatedProductId });
      await User.deleteMany({ _id: { $in: users } });
      await Pharmacy.deleteMany({ _id: { $in: ids } });
      await mongoose.disconnect();
    }
  }
);

//===================================================================

test(
  '14.18.82: walk-in clients enable Client added even without orders',
  { skip: !uri },

  async () => {
    await mongoose.connect(uri!);

    const ownerId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();
    const defaultClientId = new Types.ObjectId();
    const suffix = ownerId.toHexString().slice(-8);

    try {
      await seedIntegrationPharmacyActors([ownerId]);

      await Pharmacy.create({
        _id: pharmacyId,
        ownerId,
        name: `Client Date ${suffix}`,
        status: 'active',
        documents: [],
      });

      await User.create({
        _id: defaultClientId,
        name: 'Walk-in client',
        email: `walkindate-${suffix}@example.com`,
        password: 'test-hash',
        phone: phoneFrom(defaultClientId),
        role: 'client',
        status: 'active',
        isDefaultPharmacyClient: true,
        defaultClientPharmacyId: pharmacyId,
      });

      const query = clientsQuerySchema.parse({
        page: 1,
        perPage: 20,
        scope: 'owner',
      });

      const result = await getClientsService(ownerId.toString(), query);

      assert.equal(result.total, 1);

      assert.ok(
        result.earliestCreatedAt,
        'Date filter must not be disabled for walk-in clients'
      );

      assert.equal(
        result.earliestCreatedAt,
        result.items[0]?.firstOrderAt.slice(0, 10)
      );

      const filtered = await getClientsService(ownerId.toString(), {
        ...query,

        firstOrderFrom: result.earliestCreatedAt!,
        firstOrderTo: result.earliestCreatedAt!,
      });

      assert.equal(filtered.total, 1);
    } finally {
      await User.deleteOne({ _id: defaultClientId });
      await Pharmacy.deleteOne({ _id: pharmacyId });
      await User.deleteOne({ _id: ownerId });
      await mongoose.disconnect();
    }
  }
);
