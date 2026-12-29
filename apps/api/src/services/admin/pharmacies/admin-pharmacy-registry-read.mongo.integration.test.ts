import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { getBusinessCalendarDate } from '../../../utils/dates/date-range';

import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';

import { getPharmacyFiltersService } from '../../pharmacies/pharmacy-public-catalog.service';

import {
  listAdminPharmacyOwnerPharmaciesService,
  listAdminPharmacyOwnerLinkedPharmacyLocationsService,
  listAdminPharmacyOwnerLinkedPharmacyOptionsService,
} from '../owners/admin-pharmacy-owner-pharmacies.service';

import {
  listAdminPharmacyOwnersService,
  listAdminPharmacyOwnerOptionsService,
} from '../owners/admin-pharmacy-owner-registry.service';

import { getAdminPharmacyOwnerDetailService } from '../owners/admin-pharmacy-owner-detail.service';

import {
  getAdminPharmacyStatisticsService,
  listAdminPharmaciesService,
  listAdminPharmacyOptionsService,
  listAdminPharmacyLocationsService,
} from './admin-pharmacy-registry-read.service';

//===============================================================

const mongoUri = process.env.E_PHARMACY_TEST_MONGODB_URI;

//===============================================================

test(
  'Stage 14.4: registry filters and metrics match linked-owner pharmacies in MongoDB',
  { skip: !mongoUri },

  async () => {
    await mongoose.connect(mongoUri!);

    const unique = new Types.ObjectId().toHexString();
    const pharmacyId = new Types.ObjectId();
    const ownerId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const blockedOwnerId = new Types.ObjectId();
    const foreignPharmacyId = new Types.ObjectId();
    const emailMatchPharmacyId = new Types.ObjectId();

    const locationSuffix = [...unique]
      .map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)))
      .join('');

    const activeSettlement = `Registry Active ${locationSuffix}`;
    const pendingSettlement = `Registry Pending ${locationSuffix}`;
    const blockedOwnerSettlement = `Registry Hidden Owner ${locationSuffix}`;
    const ownerEmail = `registry-${unique}@example.com`;

    const authorization = {
      userId: String(new Types.ObjectId()),
      status: 'active' as const,
      isPlatformOwner: true,
      permissions: [],
    };

    try {
      await User.create([
        {
          _id: ownerId,
          name: 'Registry owner',
          email: ownerEmail,
          phone: `+38050${unique.replace(/[^0-9]/g, '4').slice(0, 7)}`,
          password: 'registry-test-only',
          role: 'pharmacy',
          status: 'active',
          createdAt: new Date('2026-01-11T22:00:00.000Z'),
        },
        {
          _id: blockedOwnerId,
          name: 'Registry blocked owner',
          email: `registry-blocked-${ownerId}@example.com`,
          phone: `+38063${unique.replace(/[^0-9]/g, '7').slice(-7)}`,
          password: 'registry-test-only',
          role: 'pharmacy',
          status: 'blocked',
        },
        {
          _id: clientId,
          name: 'Registry client',
          email: `registry-client-${unique}@example.com`,
          phone: `+38067${unique.replace(/[^0-9]/g, '6').slice(0, 7)}`,
          password: 'registry-test-only',
          role: 'client',
          status: 'active',
        },
      ]);

      assert.deepEqual(
        await listAdminPharmacyOwnerLinkedPharmacyLocationsService(
          String(ownerId)
        ),
        { items: [] }
      );

      assert.deepEqual(
        await listAdminPharmacyOwnerLinkedPharmacyOptionsService(
          String(ownerId),
          { page: 1, limit: 20 }
        ),
        { items: [] }
      );

      await assert.rejects(
        listAdminPharmacyOwnerLinkedPharmacyLocationsService(String(clientId)),
        /Pharmacy owner was not found/
      );

      await assert.rejects(
        listAdminPharmacyOwnerLinkedPharmacyOptionsService(String(clientId), {
          page: 1,
          limit: 20,
        }),
        /Pharmacy owner was not found/
      );

      assert.deepEqual(
        (
          await getAdminPharmacyOwnerDetailService(
            String(ownerId),
            authorization
          )
        ).overviewStatistics,

        {
          pharmacies: 0,
          clients: 0,
          orders: { count: 0, amount: 0 },
          products: 0,
          productRequests: 0,
        }
      );

      await Pharmacy.create({
        _id: pharmacyId,
        ownerId,
        status: 'active',
        name: 'Registry test pharmacy',
        location: { settlement: activeSettlement, region: 'Odesa Oblast' },
        createdAt: new Date('2026-07-11T21:00:00.000Z'),
        rating: 3.95,
        reviewsCount: 4,
        documents: [],
      });

      // One owner has pharmacies in every canonical status, including the
      // reactivation state formerly omitted from both registry counts.
      const additionalPharmacies = [
        { status: 'on_moderation', locationLabel: 'Moderation' },
        { status: 'new', locationLabel: 'New' },
        { status: 'on_verification', locationLabel: 'Verification' },
        { status: 'on_reactivation', locationLabel: 'Reactivation' },
        { status: 'blocked', locationLabel: 'Blocked' },
      ] as const;

      await Pharmacy.create(
        additionalPharmacies.map(({ status, locationLabel }) => ({
          ownerId,
          status,
          name: `Registry ${locationLabel} pharmacy`,

          ...(status === 'new'
            ? {
                _id: emailMatchPharmacyId,
                email: `registry-${pharmacyId}@example.com`,
              }
            : {}),

          location: {
            settlement: `Registry ${locationLabel} ${locationSuffix}`,
            region: 'Registry Test Region',
          },

          documents: [],

          createdAt: new Date(
            status === 'on_moderation'
              ? '2026-07-12T20:59:59.999Z'
              : '2026-07-12T21:00:00.000Z'
          ),

          ...(status === 'on_moderation'
            ? {
                pendingModeration: {
                  location: {
                    settlement: pendingSettlement,
                    region: 'Registry Test Region',
                  },
                },
              }
            : {}),
        }))
      );

      // An operational pharmacy document does not make a blocked owner public.
      await Pharmacy.create({
        _id: foreignPharmacyId,
        ownerId: blockedOwnerId,
        status: 'active',
        name: 'Registry blocked owner pharmacy',

        location: {
          settlement: blockedOwnerSettlement,
          region: 'Registry Test Region',
        },

        createdAt: new Date('2026-07-12T10:00:00.000Z'),
        documents: [],
      });

      const productId = new Types.ObjectId();

      await Order.create({
        userId: clientId,
        pharmacyId,
        pharmacySnapshot: { name: 'Registry test pharmacy' },

        items: [
          {
            productId,
            productOfferId: new Types.ObjectId(),

            productSnapshot: {
              name: 'Registry product',
              article: `REG-${unique}`,
            },

            quantity: 1,
            unitPrice: 123,
            totalPrice: 123,
          },
        ],

        totalItems: 1,
        totalPrice: 123,
        currency: '₴',
        paymentMethod: 'cash',
        delivery: { method: 'pickup' },
        status: 'successful',
        statusHistory: [],
        activityHistory: [],
        managerComments: [],
        orderNumber: `REG-${unique}`,
        createdByType: 'client',
      });

      const filter = {
        pharmacyId: String(pharmacyId),
        ownerSearch: ownerEmail,
        pharmacySearch: 'Odesa Oblast',
        rating: '3-3.9' as const,
        status: 'active' as const,
        sort: 'created_desc' as const,
        page: 1,
        perPage: 20 as const,
      };

      const registry = await listAdminPharmaciesService(filter);

      assert.equal(registry.total, 1);
      assert.equal(registry.items.length, 1);
      assert.equal(registry.items[0]?.owner?.id, String(ownerId));
      assert.equal(registry.items[0]?.successfulOrdersCount, 1);
      assert.equal(registry.items[0]?.successfulRevenue, 123);
      assert.equal(registry.items[0]?.activeClientsCount, 1);
      assert.equal(registry.items[0]?.reviewsCount, 4);

      const linked = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),
        {
          page: 1,
          perPage: 20,
          search: 'Registry test pharmacy',
        }
      );

      assert.equal(
        linked.items[0]?.activeClientsCount,
        registry.items[0]?.activeClientsCount
      );

      assert.equal(
        linked.items[0]?.successfulOrdersCount,
        registry.items[0]?.successfulOrdersCount
      );

      assert.equal(
        linked.items[0]?.successfulRevenue,
        registry.items[0]?.successfulRevenue
      );

      assert.equal('earliestCreatedAt' in linked, false);

      const owners = await listAdminPharmacyOwnersService({
        search: ownerEmail,
        registeredFrom: '2026-01-12',
        registeredTo: '2026-01-12',
        page: 1,
        perPage: 20,
      });

      assert.equal(owners.total, 1);
      assert.equal(owners.items[0]?.id, String(ownerId));
      assert.equal(owners.items[0]?.operatingPharmaciesCount, 2);
      assert.equal(owners.items[0]?.nonWorkingPharmaciesCount, 4);

      // Text search can match an ID appearing in another record's email;
      // a selected identity must match the indexed _id only.
      const paging = { page: 1, perPage: 20 } as const;

      const exactOwner = await listAdminPharmacyOwnersService({
        ...paging,
        ownerId: String(ownerId),
      });

      assert.equal(exactOwner.total, 1);

      assert.deepEqual(
        exactOwner.items.map((item) => item.id),
        [String(ownerId)]
      );

      const textOwners = await listAdminPharmacyOwnersService({
        ...paging,
        search: String(ownerId),
      });

      assert.equal(textOwners.total, 2);

      const selectedOption = await listAdminPharmacyOwnerOptionsService({
        ownerId: String(ownerId),
        page: 1,
        limit: 20,
      });

      assert.deepEqual(
        selectedOption.items.map((item) => item.id),
        [String(ownerId)]
      );

      const exactPharmacy = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),
        { ...paging, pharmacyId: String(pharmacyId) }
      );

      assert.equal(exactPharmacy.total, 1);

      assert.deepEqual(
        exactPharmacy.items.map((item) => item.id),
        [String(pharmacyId)]
      );

      assert.equal(exactPharmacy.items[0]?.successfulRevenue, 123);

      assert.equal(
        (
          await listAdminPharmacyOwnerPharmaciesService(String(ownerId), {
            ...paging,
            search: String(pharmacyId),
          })
        ).total,
        2
      );

      assert.equal(
        (
          await listAdminPharmacyOwnerPharmaciesService(String(ownerId), {
            ...paging,
            pharmacyId: String(foreignPharmacyId),
          })
        ).total,
        0
      );

      const byRegion = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),
        { ...paging, search: 'Test Region' }
      );

      assert.equal(byRegion.total, 5);

      assert.ok(
        byRegion.items.every((item) => item.id !== String(foreignPharmacyId))
      );

      const ownerOptions = await Promise.all(
        [1, 2, 3].map((page) =>
          listAdminPharmacyOwnerLinkedPharmacyOptionsService(String(ownerId), {
            search: 'Test Region',
            page,
            limit: 2,
          })
        )
      );

      assert.deepEqual(
        ownerOptions.map(({ items }) => items.length),
        [2, 2, 1]
      );

      const optionItems = ownerOptions.flatMap(({ items }) => items);

      assert.deepEqual(
        new Set(optionItems.map(({ id }) => id)),
        new Set(byRegion.items.map(({ id }) => id))
      );

      assert.ok(optionItems.every((item) => !('successfulRevenue' in item)));

      assert.deepEqual(
        (
          await listAdminPharmacyOwnerLinkedPharmacyOptionsService(
            String(ownerId),

            {
              pharmacyId: String(pharmacyId),
              page: 1,
              limit: 20,
            }
          )
        ).items.map(({ id }) => id),
        [String(pharmacyId)]
      );

      assert.deepEqual(
        await listAdminPharmacyOwnerLinkedPharmacyOptionsService(
          String(ownerId),

          {
            pharmacyId: String(foreignPharmacyId),
            page: 1,
            limit: 20,
          }
        ),

        { items: [] }
      );

      const scopedLocations =
        await listAdminPharmacyOwnerLinkedPharmacyLocationsService(
          String(ownerId)
        );

      assert.deepEqual(
        new Set(
          scopedLocations.items.map(({ location }) => location.settlement)
        ),

        new Set([
          activeSettlement,

          ...additionalPharmacies.map(
            ({ locationLabel }) => `Registry ${locationLabel} ${locationSuffix}`
          ),
        ])
      );

      assert.ok(
        scopedLocations.items.every((item) => Object.keys(item).length === 1)
      );

      const globalLocations = await listAdminPharmacyLocationsService();

      assert.ok(
        globalLocations.items.some(
          ({ location }) => location.settlement === blockedOwnerSettlement
        )
      );

      assert.equal(
        (
          await listAdminPharmacyOwnerPharmaciesService(String(ownerId), {
            ...paging,
            settlement: activeSettlement,
          })
        ).total,
        6
      );

      const locationMatch = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),
        { ...paging, region: 'odesa oblast', settlement: activeSettlement }
      );

      assert.equal(locationMatch.total, 1);

      assert.deepEqual(
        locationMatch.items.map((item) => item.id),
        [String(pharmacyId)]
      );

      const ownerDetail = await getAdminPharmacyOwnerDetailService(
        String(ownerId),
        authorization
      );

      assert.deepEqual(ownerDetail.overviewStatistics, {
        pharmacies: 6,
        clients: 1,
        orders: { count: 1, amount: 123 },
        products: 0,
        productRequests: 0,
      });

      assert.equal(ownerDetail.tabCounts.pharmacies, 6);

      assert.deepEqual(locationMatch.statistics, {
        all: 6,
        new: 1,
        onVerification: 1,
        onModeration: 1,
        onReactivation: 1,
        active: 1,
        blocked: 1,
      });

      const selectedStatistics = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),
        { ...paging, pharmacyId: String(pharmacyId), status: 'blocked' }
      );

      assert.equal(selectedStatistics.total, 0);
      assert.equal(selectedStatistics.statistics.all, 1);
      assert.equal(selectedStatistics.statistics.active, 1);

      const foreignStatistics = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),
        { ...paging, pharmacyId: String(foreignPharmacyId) }
      );

      assert.equal(foreignStatistics.total, 0);
      assert.equal(foreignStatistics.statistics.all, 0);

      const earliestOwner = await User.findOne({ role: 'pharmacy' })
        .sort({ createdAt: 1, _id: 1 })
        .select('createdAt')
        .lean();

      assert.ok(earliestOwner);

      assert.equal(
        owners.earliestCreatedAt,
        getBusinessCalendarDate(earliestOwner.createdAt)
      );

      const datedLinked = await listAdminPharmacyOwnerPharmaciesService(
        String(ownerId),

        {
          createdFrom: '2026-07-12',
          createdTo: '2026-07-12',
          page: 1,
          perPage: 20,
        }
      );

      assert.equal(datedLinked.total, 2);

      assert.deepEqual(datedLinked.items.map((item) => item.status).sort(), [
        'active',
        'on_moderation',
      ]);

      // Public location choices include the approved location of a pharmacy
      // undergoing moderation, not its draft, hidden statuses or blocked owners.
      const publicFilters = await getPharmacyFiltersService();

      const publicSettlements = new Set(
        publicFilters.locations.map((location) => location.settlement)
      );

      assert.ok(publicSettlements.has(activeSettlement));

      for (const { status, locationLabel } of additionalPharmacies) {
        assert.equal(
          publicSettlements.has(`Registry ${locationLabel} ${locationSuffix}`),
          status === 'on_moderation'
        );
      }

      assert.equal(publicSettlements.has(pendingSettlement), false);
      assert.equal(publicSettlements.has(blockedOwnerSettlement), false);

      assert.equal(
        (await listAdminPharmaciesService({ ...filter, rating: '4-5' })).total,
        0
      );

      assert.equal(
        (
          await listAdminPharmaciesService({
            ...filter,
            ownerSearch: 'not-the-owner',
          })
        ).total,
        0
      );

      assert.equal(
        (await listAdminPharmaciesService({ ...filter, page: 99 })).page,
        1
      );

      // Free-text search matches the exact ID and the other pharmacy's email.
      // It is not the exact-selection contract; results are sorted by name.
      const searchOptions = await listAdminPharmacyOptionsService({
        search: String(pharmacyId),
        limit: 10,
        page: 1,
      });

      assert.deepEqual(
        searchOptions.items.map(({ id }) => id).sort(),
        [String(pharmacyId), String(emailMatchPharmacyId)].sort()
      );

      // Restore a selected pharmacy by its exact ID, not its search rank.
      const exactOptions = await listAdminPharmacyOptionsService({
        pharmacyId: String(pharmacyId),
        limit: 10,
        page: 1,
      });

      assert.deepEqual(
        exactOptions.items.map(({ id }) => id),
        [String(pharmacyId)]
      );

      const counters = await getAdminPharmacyStatisticsService();

      assert.equal(
        counters.all,

        counters.new +
          counters.onVerification +
          counters.active +
          counters.onModeration +
          counters.onReactivation +
          counters.blocked
      );

      assert.ok(counters.active >= 1);
    } finally {
      await Order.deleteMany({ pharmacyId });

      await Pharmacy.deleteMany({
        ownerId: { $in: [ownerId, blockedOwnerId] },
      });

      await User.deleteMany({
        _id: { $in: [ownerId, clientId, blockedOwnerId] },
      });

      await mongoose.disconnect();
    }
  }
);
