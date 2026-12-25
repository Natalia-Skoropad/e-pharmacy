import { Types } from 'mongoose';

import { USER_ROLES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { Order } from '../../models/orders/order.model';
import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';

import { httpError } from '../../utils/http/httpError';
import { createSafeRegExp } from '../../utils/validation/regexp';

import {
  getEndOfBusinessDay,
  getStartOfBusinessDay,
} from '../../utils/dates/date-range';

import type {
  OrdersQuery,
  OwnerOrderOptionsQuery,
} from '../../schemas/orders/order.schema';

import type {
  OrderResponseDto,
  OrderPharmacySnapshot,
  OrdersResponseDto,
} from '../../types/orders/order';

import type { UserRole } from '../../types/accounts/user';

import type {
  OrderDocument,
  UserDocument,
  ClientUserMap,
} from './order-shared';

import {
  serializeOrder,
  getOrderProductFallbacks,
  getOrderOfferFallbacks,
} from './order-shared';

import { buildOrderStatisticsPipeline } from './order-statistics-pipeline';

import {
  assertCanAccessPharmacyOrder,
  assertLegacyOrderRole,
  assertValidOrderId,
  getCurrentPharmacyId,
  getOwnerOrderPharmacyIds,
} from './order-access';

//===============================================================

const ORDER_STATUSES_FOR_STATISTICS = [
  'new',
  'in_progress',
  'successful',
  'rejected',
] as const;

//===============================================================

type PharmacyOptionSnapshot = Pick<
  OrderPharmacySnapshot,
  'name' | 'phone' | 'email' | 'address' | 'imageUrl'
> & {
  location?: Pick<NonNullable<OrderPharmacySnapshot['location']>, 'address'>;
};

//===============================================================

function orderReadProjection(role: UserRole | undefined) {
  const internalFields = '-managerRequestId -managerRequestFingerprint';

  return role === USER_ROLES.CLIENT
    ? `-managerComment -managerComments ${internalFields}`
    : internalFields;
}

//===============================================================

async function createOrderClientSearchCondition(
  rawSearch: string
): Promise<Record<string, unknown>> {
  const search = rawSearch.trim();
  const searchRegExp = createSafeRegExp(search);

  const matchingUsers = await User.find({
    isDefaultPharmacyClient: { $ne: true },

    $or: [
      { name: searchRegExp },
      { email: searchRegExp },
      { phone: searchRegExp },
      { address: searchRegExp },
    ],
  })
    .select('_id')
    .lean<Array<{ _id: Types.ObjectId }>>();

  const matchingUserIds = matchingUsers.map((user) => user._id);

  if (Types.ObjectId.isValid(search)) {
    matchingUserIds.push(new Types.ObjectId(search));
  }

  const canMatchIdText = /^[0-9a-f]+$/i.test(search);

  return {
    $or: [
      { 'clientSnapshot.name': searchRegExp },
      { 'clientSnapshot.email': searchRegExp },
      { 'clientSnapshot.phone': searchRegExp },
      { 'clientSnapshot.address': searchRegExp },
      { 'delivery.details.recipientName': searchRegExp },
      { 'delivery.details.recipientPhone': searchRegExp },
      { 'delivery.details.address': searchRegExp },

      ...(matchingUserIds.length > 0
        ? [{ userId: { $in: matchingUserIds } }]
        : []),

      ...(canMatchIdText
        ? [
            {
              $expr: {
                $regexMatch: {
                  input: { $toString: '$userId' },
                  regex: searchRegExp,
                },
              },
            },
          ]
        : []),
    ],
  };
}

//===============================================================

function createEmptyOrderStatistics() {
  return {
    new: { count: 0, amount: 0 },
    in_progress: { count: 0, amount: 0 },
    successful: { count: 0, amount: 0 },
    rejected: { count: 0, amount: 0 },
  };
}

//===============================================================

async function getOrderStatistics(
  filter: Record<string, unknown>,
  productId?: Types.ObjectId,
  selectedStatus?: OrdersQuery['status']
) {
  const rows = await Order.aggregate<{
    _id: (typeof ORDER_STATUSES_FOR_STATISTICS)[number];
    count: number;
    amount: number;
  }>(buildOrderStatisticsPipeline(filter, productId));

  const statistics = createEmptyOrderStatistics();

  for (const row of rows) {
    if (!ORDER_STATUSES_FOR_STATISTICS.includes(row._id)) continue;

    statistics[row._id] = {
      count: row.count,
      amount: row.amount,
    };
  }

  // The same scoped aggregation already counts every matching order.
  // Preserve the legacy total even for an unrecognized historical status.
  const total = selectedStatus
    ? statistics[selectedStatus].count
    : rows.reduce((sum, row) => sum + row.count, 0);

  return { statistics, total };
}

//===============================================================

function createOrderPharmacySearchCondition(searchValue: string) {
  const search = createSafeRegExp(searchValue);

  return {
    $or: [
      { 'pharmacySnapshot.name': search },
      { 'pharmacySnapshot.phone': search },
      { 'pharmacySnapshot.email': search },
      { 'pharmacySnapshot.address': search },
      { 'pharmacySnapshot.location.address': search },
      { 'pharmacySnapshot.location.settlement': search },
    ],
  };
}

//===============================================================

export async function getOrdersService(
  userId: string,
  query: OrdersQuery,
  role: UserRole | undefined
): Promise<OrdersResponseDto> {
  assertLegacyOrderRole(role, USER_ROLES.CLIENT, USER_ROLES.PHARMACY);

  const filter: Record<string, unknown> = {};

  if (role === USER_ROLES.PHARMACY && query.scope === 'owner') {
    const ownerIds = await getOwnerOrderPharmacyIds(userId);

    if (
      query.pharmacyId &&
      !ownerIds.some((id) => String(id) === query.pharmacyId)
    ) {
      throw httpError(
        HTTP_STATUS.FORBIDDEN,
        'Pharmacy does not belong to this owner.'
      );
    }

    filter.pharmacyId = query.pharmacyId
      ? new Types.ObjectId(query.pharmacyId)
      : { $in: ownerIds };
  } else if (role === USER_ROLES.PHARMACY) {
    const pharmacyId = await getCurrentPharmacyId(userId);

    if (!pharmacyId) {
      return {
        items: [],
        page: 1,
        perPage: query.perPage,
        total: 0,
        totalPages: 0,
        statistics: createEmptyOrderStatistics(),
        earliestCreatedAt: null,
        availableOrderDates: [],
      };
    }

    // A supplied pharmacy filter must agree with the selected membership.
    // Silently ignoring a foreign pharmacyId hides a broken caller and makes
    // multi-pharmacy operations appear to succeed against the wrong tenant.
    if (
      query.pharmacyId &&
      query.pharmacyId.toLowerCase() !== String(pharmacyId)
    ) {
      throw httpError(
        HTTP_STATUS.FORBIDDEN,
        'Selected pharmacy does not match the requested pharmacy.'
      );
    }

    filter.pharmacyId = pharmacyId;
  } else {
    // Aggregation does not cast string IDs like Mongoose find queries.
    filter.userId = new Types.ObjectId(userId);
  }

  // The clientId filter is for pharmacy operators. It must never replace the
  // authenticated customer's userId (including for other non-pharmacy roles).
  if (
    query.clientId &&
    role !== USER_ROLES.PHARMACY &&
    query.clientId.toLowerCase() !== userId.toLowerCase()
  ) {
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Client access is forbidden.');
  }

  const earliestDateFilter: Record<string, unknown> = { ...filter };

  if (query.orderId) {
    filter._id = new Types.ObjectId(query.orderId);
  }

  if (query.productId) {
    earliestDateFilter['items.productId'] = new Types.ObjectId(query.productId);
  }

  if (query.dateFrom || query.dateTo) {
    filter.createdAt = {
      ...(query.dateFrom
        ? { $gte: getStartOfBusinessDay(query.dateFrom) }
        : {}),

      ...(query.dateTo ? { $lte: getEndOfBusinessDay(query.dateTo) } : {}),
    };
  }

  if (query.orderNumber?.trim()) {
    filter.orderNumber = createSafeRegExp(query.orderNumber.trim());
  }

  if (query.client?.trim()) {
    const clientSearchCondition = await createOrderClientSearchCondition(
      query.client
    );

    filter.$and = [
      ...((filter.$and as Record<string, unknown>[] | undefined) ?? []),

      clientSearchCondition,
    ];
  }

  if (query.pharmacy?.trim()) {
    const pharmacyCondition = createOrderPharmacySearchCondition(
      query.pharmacy.trim()
    );

    filter.$and = [
      ...((filter.$and as Record<string, unknown>[] | undefined) ?? []),
      pharmacyCondition,
    ];

    if (role === USER_ROLES.CLIENT) {
      earliestDateFilter.$and = [pharmacyCondition];
    }
  }

  // A customer's pharmacy filter may narrow their own orders, never expand
  // the authenticated user scope.
  if (query.pharmacyId && role !== USER_ROLES.PHARMACY) {
    const pharmacyId = new Types.ObjectId(query.pharmacyId);

    filter.pharmacyId = pharmacyId;
    earliestDateFilter.pharmacyId = pharmacyId;
  }

  if (query.clientId && role === USER_ROLES.PHARMACY) {
    const clientObjectId = new Types.ObjectId(query.clientId);

    filter.userId = clientObjectId;
    earliestDateFilter.userId = clientObjectId;
  }

  if (query.deliveryMethod) {
    filter['delivery.method'] = query.deliveryMethod;
  }

  if (query.paymentMethod) {
    filter.paymentMethod = query.paymentMethod;
  }

  if (query.createdByType) {
    filter.createdByType = query.createdByType;
  }

  if (query.productId) {
    filter['items.productId'] = new Types.ObjectId(query.productId);
  }

  if (query.comment?.trim()) {
    const commentRegExp = createSafeRegExp(query.comment.trim());

    filter.$or = [
      { comment: commentRegExp },
      { 'statusHistory.comment': commentRegExp },

      // Private notes must not influence customer rows, totals or statistics.
      ...(role === USER_ROLES.PHARMACY
        ? [
            { managerComment: commentRegExp },
            { 'managerComments.text': commentRegExp },
          ]
        : []),
    ];
  }

  if (query.clientComment?.trim()) {
    filter.comment = createSafeRegExp(query.clientComment.trim());
  }

  if (query.clientCommentPresence === 'with') {
    filter.$and = [
      ...((filter.$and as Record<string, unknown>[] | undefined) ?? []),

      { comment: { $exists: true, $nin: ['', null] } },
    ];
  } else if (query.clientCommentPresence === 'without') {
    filter.$and = [
      ...((filter.$and as Record<string, unknown>[] | undefined) ?? []),

      {
        $or: [
          { comment: { $exists: false } },
          { comment: '' },
          { comment: null },
        ],
      },
    ];
  }

  const statisticsFilter = { ...filter };

  if (query.status) {
    filter.status = query.status;
  }

  const [
    { total, statistics },
    pharmacyOptions,
    availableOrderDates,
    orderNumberOptions,
  ] = await Promise.all([
    getOrderStatistics(
      statisticsFilter,

      role === USER_ROLES.PHARMACY && query.productId
        ? new Types.ObjectId(query.productId)
        : undefined,

      query.status
    ),

    role === USER_ROLES.PHARMACY
      ? Promise.resolve(
          [] as Array<{
            _id: Types.ObjectId;
            snapshot: PharmacyOptionSnapshot;
          }>
        )
      : Order.aggregate<{
          _id: Types.ObjectId;
          snapshot: PharmacyOptionSnapshot;
        }>([
          {
            $match: {
              userId: new Types.ObjectId(userId),

              // Pharmacy choices depend on the selected order, not on themselves.
              ...(query.orderNumber?.trim()
                ? { orderNumber: createSafeRegExp(query.orderNumber.trim()) }
                : {}),
            },
          },
          { $sort: { createdAt: -1, _id: -1 } },

          {
            $group: {
              _id: '$pharmacyId',

              snapshot: {
                $first: {
                  name: '$pharmacySnapshot.name',
                  phone: '$pharmacySnapshot.phone',
                  email: '$pharmacySnapshot.email',
                  address: '$pharmacySnapshot.address',
                  location: { address: '$pharmacySnapshot.location.address' },
                  imageUrl: '$pharmacySnapshot.imageUrl',
                },
              },
            },
          },

          { $sort: { 'snapshot.name': 1, _id: 1 } },
        ]),

    Order.aggregate<{ _id: string }>([
      { $match: earliestDateFilter },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$createdAt',
              timezone: 'Europe/Kyiv',
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),

    role === USER_ROLES.PHARMACY
      ? Promise.resolve([] as string[])
      : Order.distinct('orderNumber', {
          userId: new Types.ObjectId(userId),

          // Order choices depend on the selected pharmacy, not on themselves.
          ...(query.pharmacyId
            ? { pharmacyId: new Types.ObjectId(query.pharmacyId) }
            : query.pharmacy?.trim()
              ? createOrderPharmacySearchCondition(query.pharmacy.trim())
              : {}),
        }),
  ]);

  const totalPages = Math.ceil(total / query.perPage);
  const page = totalPages === 0 ? 1 : Math.min(query.page, totalPages);
  const skip = (page - 1) * query.perPage;

  const orders = total
    ? await Order.find(filter)
        .select(orderReadProjection(role))
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(query.perPage)
        .lean<OrderDocument[]>()
    : [];

  // The serializer never substitutes current user fields into a saved
  // snapshot. Only genuinely legacy rows need the current identity lookup.
  const missingClientIds = [
    ...new Set(
      orders
        .filter((order) => !order.clientSnapshot)
        .map((order) => String(order.userId))
    ),
  ];

  const clients = missingClientIds.length
    ? await User.find({ _id: { $in: missingClientIds } })
        .select(
          'name email pictureUrl phone address isDefaultPharmacyClient defaultClientPharmacyId'
        )
        .lean<UserDocument[]>()
    : [];

  const clientMap: ClientUserMap = new Map(
    clients.map((client) => [String(client._id), client])
  );

  return {
    items: orders.map((order) =>
      serializeOrder(
        order,
        role === USER_ROLES.PHARMACY ? 'pharmacy' : 'client',
        undefined,
        clientMap
      )
    ),

    page,
    perPage: query.perPage,
    total,
    totalPages,
    statistics,

    orderNumberOptions: orderNumberOptions
      .filter((number): number is string => typeof number === 'string')
      .sort((first, second) => second.localeCompare(first, 'en')),

    pharmacyOptions: pharmacyOptions.map(({ _id, snapshot }) => ({
      id: String(_id),
      name: snapshot.name,

      ...(snapshot.phone ? { phone: snapshot.phone } : {}),
      ...(snapshot.email ? { email: snapshot.email } : {}),

      ...(snapshot.location?.address || snapshot.address
        ? { address: snapshot.location?.address || snapshot.address }
        : {}),

      ...(snapshot.imageUrl ? { imageUrl: snapshot.imageUrl } : {}),
    })),

    earliestCreatedAt: availableOrderDates[0]?._id ?? null,
    availableOrderDates: availableOrderDates.map((row) => row._id),
  };
}

//===============================================================

export async function getOrderByIdService(
  userId: string,
  orderId: string,
  role: UserRole | undefined
): Promise<{ order: OrderResponseDto }> {
  assertLegacyOrderRole(role, USER_ROLES.CLIENT, USER_ROLES.PHARMACY);

  assertValidOrderId(orderId);

  // The order ID identifies its pharmacy. Do not resolve a tab-local
  // "current pharmacy" for an owner order card: a deep link or a new browser
  // tab must load the same resource without an implicit X-Pharmacy-ID header.
  const filter =
    role === USER_ROLES.PHARMACY ? { _id: orderId } : { _id: orderId, userId };

  const order = await Order.findOne(filter)
    .select(orderReadProjection(role))
    .lean<OrderDocument | null>();

  if (!order) throw httpError(HTTP_STATUS.NOT_FOUND, 'Order was not found');

  if (role === USER_ROLES.PHARMACY) {
    // Keep foreign orders indistinguishable from nonexistent ones (404).
    // The subsequent capability check still rejects managers who lack
    // read_orders and blocked accounts with their original 403 status.
    const isMember = await Pharmacy.exists({
      _id: order.pharmacyId,
      $or: [{ ownerId: userId }, { managerUserIds: userId }],
    });

    if (!isMember) {
      throw httpError(HTTP_STATUS.NOT_FOUND, 'Order was not found');
    }

    // Check capability against the order's ACTUAL pharmacy, not a browser
    // selection that may be absent or different in another tab.
    await assertCanAccessPharmacyOrder({ id: userId, role }, order);
  }

  const [productFallbacks, offerFallbacks, clientUser] = await Promise.all([
    getOrderProductFallbacks(order),
    getOrderOfferFallbacks(order),

    order.clientSnapshot
      ? Promise.resolve(null)
      : User.findById(order.userId)
          .select(
            'name email pictureUrl phone address isDefaultPharmacyClient defaultClientPharmacyId'
          )
          .lean<UserDocument | null>(),
  ]);

  const clientMap = clientUser
    ? new Map([[String(clientUser._id), clientUser]])
    : undefined;

  return {
    order: serializeOrder(
      order,
      role === USER_ROLES.PHARMACY ? 'pharmacy' : 'client',
      productFallbacks,
      clientMap,
      offerFallbacks
    ),
  };
}

//===============================================================

/** Scoped, paginated suggestions. Never derive options from just the visible table page. */
export async function getOwnerOrderOptionsService(
  userId: string,
  query: OwnerOrderOptionsQuery
): Promise<{
  items: Array<{ id: string; label: string; photoUrl?: string }>;
  page: number;
  totalPages: number;
}> {
  const pharmacyIds = await getOwnerOrderPharmacyIds(userId);

  if (
    query.pharmacyId &&
    !pharmacyIds.some((id) => String(id) === query.pharmacyId)
  ) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Pharmacy does not belong to this owner.'
    );
  }

  const filter: Record<string, unknown> = {
    pharmacyId: query.pharmacyId
      ? new Types.ObjectId(query.pharmacyId)
      : { $in: pharmacyIds },
  };

  if (query.productId)
    filter['items.productId'] = new Types.ObjectId(query.productId);

  if (query.clientId) filter.userId = new Types.ObjectId(query.clientId);
  if (query.orderId) filter._id = new Types.ObjectId(query.orderId);

  if (query.search?.trim()) {
    const search = query.search.trim();

    if (query.kind === 'client') {
      filter.$and = [await createOrderClientSearchCondition(search)];
    } else {
      const pattern = createSafeRegExp(search);

      filter.$or = [
        { orderNumber: pattern },
        { comment: pattern },
        { managerComment: pattern },
      ];
    }
  }

  if (query.kind === 'order') {
    const [total, documents] = await Promise.all([
      Order.countDocuments(filter),

      Order.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.perPage)
        .limit(query.perPage)
        .select('_id orderNumber')
        .lean<Array<{ _id: Types.ObjectId; orderNumber: string }>>(),
    ]);

    return {
      items: documents.map((item) => ({
        id: String(item._id),
        label: item.orderNumber,
      })),

      page: query.page,
      totalPages: Math.ceil(total / query.perPage),
    };
  }

  // Count distinct scoped clients without returning them all to Node.
  // Keep page rows separate from the count to avoid packing legacy photo
  // strings into a single facet result (subject to the BSON document limit).
  const [counts, pageItems] = await Promise.all([
    Order.aggregate<{ count: number }>([
      { $match: filter },
      { $group: { _id: '$userId' } },
      { $count: 'count' },
    ]),

    Order.aggregate<{
      _id: Types.ObjectId;
      snapshotName: string;
      snapshotPhoto?: string;
    }>([
      { $match: filter },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $group: {
          _id: '$userId',
          snapshotName: { $first: '$clientSnapshot.name' },
          snapshotPhoto: { $first: '$clientSnapshot.pictureUrl' },
        },
      },
      { $sort: { snapshotName: 1, _id: 1 } },
      { $skip: (query.page - 1) * query.perPage },
      { $limit: query.perPage },
    ]),
  ]);

  const totalPages = Math.ceil((counts[0]?.count ?? 0) / query.perPage);

  const users = pageItems.length
    ? await User.find({ _id: { $in: pageItems.map((row) => row._id) } })
        .select(
          'name pictureUrl isDefaultPharmacyClient defaultClientPharmacyId'
        )
        .lean<
          Array<{
            _id: Types.ObjectId;
            name?: string;
            pictureUrl?: string;
            isDefaultPharmacyClient?: boolean;
            defaultClientPharmacyId?: Types.ObjectId;
          }>
        >()
    : [];

  const byId = new Map(users.map((user) => [String(user._id), user]));

  // Walk-in clients belong to one pharmacy. Use that pharmacy's published
  // name and picture, matching the owner Clients registry presentation.
  // Only load pharmacies already authorized by the owner orders scope.
  const allowedIds = new Set(pharmacyIds.map(String));

  const walkInPharmacyIds = [
    ...new Set(
      users
        .filter(
          (user) => user.isDefaultPharmacyClient && user.defaultClientPharmacyId
        )
        .map((user) => String(user.defaultClientPharmacyId))
        .filter((id) => allowedIds.has(id))
    ),
  ];

  const walkInPharmacies = walkInPharmacyIds.length
    ? await Pharmacy.find({ _id: { $in: walkInPharmacyIds } })
        .select('_id name imageUrl')
        .lean<Array<{ _id: Types.ObjectId; name: string; imageUrl?: string }>>()
    : [];

  const walkInPharmacyById = new Map(
    walkInPharmacies.map((pharmacy) => [String(pharmacy._id), pharmacy])
  );

  return {
    items: pageItems.map((item) => {
      const user = byId.get(String(item._id));

      const walkInPharmacy =
        user?.isDefaultPharmacyClient && user.defaultClientPharmacyId
          ? walkInPharmacyById.get(String(user.defaultClientPharmacyId))
          : undefined;

      const photoUrl =
        walkInPharmacy?.imageUrl || user?.pictureUrl || item.snapshotPhoto;

      const label = walkInPharmacy
        ? `Walk-in client (${walkInPharmacy.name})`
        : user?.name?.trim() ||
          item.snapshotName ||
          `Client #${String(item._id).slice(-6)}`;

      return {
        id: String(item._id),
        label,
        ...(photoUrl ? { photoUrl } : {}),
      };
    }),

    page: query.page,
    totalPages,
  };
}
