import { Types } from 'mongoose';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { API_MESSAGES } from '../../../constants/shared/messages';
import { MAX_REVIEW_RATING } from '../../../constants/shared/validation';

import { Order } from '../../../models/orders/order.model';
import { Product } from '../../../models/catalog/product.model';

import { adminOrderParamsSchema } from '../../../schemas/admin/orders/admin-order-read.schema';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import type { OrderEntity, OrderItemEntity } from '../../../types/orders/order';
import type { ProductEntity } from '../../../types/catalog/product';

import type {
  AdminOrderDetailItem,
  AdminOrderDetailResponse,
} from '../../../types/admin/orders/admin-order-read';

import { httpError } from '../../../utils/http/httpError';

import { assertAdminOrderReadAccess } from './admin-order-access';

import {
  projectAdminOrderRows,
  type AdminOrderRowSource,
} from './admin-order-row-projection';

//===============================================================

// Only include fields needed by the detail/product tabs. Delivery contacts,
// bank snapshots, manager notes, audit, actor IDs and offer data stay unread.
const DETAIL_PROJECTION = [
  '_id',
  'userId',
  'pharmacyId',
  'orderNumber',
  'createdAt',
  'status',
  'createdByType',
  'paymentMethod',
  'delivery.method',
  'totalItems',
  'totalPrice',
  'currency',
  'comment',
  'clientSnapshot.name',
  'clientSnapshot.pictureUrl',
  'clientSnapshot.isDefaultPharmacyClient',
  'pharmacySnapshot.name',
  'pharmacySnapshot.imageUrl',
  'rejectedByType',
  'rejectionReason',
  'rejectionReasonCode',
  'rejectedAt',
  'items._id',
  'items.productId',
  'items.quantity',
  'items.unitPrice',
  'items.totalPrice',
  'items.productSnapshot.name',
  'items.productSnapshot.article',
  'items.productSnapshot.imageUrl',
  'items.productSnapshot.rating',
  'items.productSnapshot.reviewsCount',
  'items.productSnapshot.categoryId',
  'items.productSnapshot.categoryNameSnapshot',
  'items.productSnapshot.categorySlugSnapshot',
  'items.productSnapshot.categoryIconSnapshot',
].join(' ');

//===============================================================

type DetailSource = Omit<
  AdminOrderRowSource,
  'deliveryMethod' | 'clientComment' | 'productSelection'
> &
  Pick<
    OrderEntity,
    | 'delivery'
    | 'comment'
    | 'items'
    | 'rejectionReason'
    | 'rejectionReasonCode'
    | 'rejectedAt'
  >;

//===============================================================

type ProductRatingSource = Pick<
  ProductEntity,
  'status' | 'rating' | 'reviewsCount'
> & { _id: Types.ObjectId };

//===============================================================

function readRating(value?: number): number | undefined {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_REVIEW_RATING
    ? value
    : undefined;
}

//===============================================================

function readReviewsCount(value?: number): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

//===============================================================

function projectItem(
  item: OrderItemEntity,
  index: number,
  orderId: string,
  product: ProductRatingSource | undefined,
  canViewProducts: boolean
): AdminOrderDetailItem {
  const snapshot = item.productSnapshot;
  const productId = String(item.productId);
  const exists = Boolean(product);

  // Match Pharmacy: prefer the saved rating, falling back only to published
  // product metrics for older lines with missing rating data.
  const fallback =
    product?.status === 'active' || product?.status === 'blocked'
      ? product
      : undefined;

  const rating = readRating(snapshot.rating) ?? readRating(fallback?.rating);

  const reviewsCount =
    readReviewsCount(snapshot.reviewsCount) ??
    readReviewsCount(fallback?.reviewsCount);

  return {
    // Legacy lines without a subdocument ID still have a stable, unique read key.
    id: item._id ? String(item._id) : `${orderId}-line-${index + 1}`,
    productId,
    name: snapshot.name,
    article: snapshot.article,

    ...(snapshot.imageUrl ? { imageUrl: snapshot.imageUrl } : {}),
    ...(rating === undefined ? {} : { rating }),
    ...(reviewsCount === undefined ? {} : { reviewsCount }),

    ...(snapshot.categoryNameSnapshot && snapshot.categorySlugSnapshot
      ? {
          category: {
            ...(snapshot.categoryId ? { id: String(snapshot.categoryId) } : {}),

            name: snapshot.categoryNameSnapshot,
            slug: snapshot.categorySlugSnapshot,

            ...(snapshot.categoryIconSnapshot
              ? { icon: snapshot.categoryIconSnapshot }
              : {}),
          },
        }
      : {}),

    quantity: item.quantity,
    unitPrice: item.unitPrice,
    totalPrice: item.totalPrice,
    exists,
    canOpen: exists && canViewProducts,
  };
}

//===============================================================

export async function getAdminOrderDetailService(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
): Promise<AdminOrderDetailResponse> {
  // Mandatory service boundary: no DB access for denied actors.
  const access = assertAdminOrderReadAccess(authorization, 'detail');
  const parsed = adminOrderParamsSchema.safeParse(input);

  if (!parsed.success) {
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR);
  }

  const order = await Order.findById(new Types.ObjectId(parsed.data.orderId))
    .select(DETAIL_PROJECTION)
    .lean<DetailSource | null>();

  if (!order) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Order was not found.');
  }

  // Resolve product link targets and optional legacy rating fallbacks in one
  // minimal read. Historical identity and monetary values stay snapshot-only.
  const productIds = [
    ...new Set(order.items.map((item) => String(item.productId))),
  ];

  const [rows, products] = await Promise.all([
    projectAdminOrderRows(
      [
        {
          ...order,
          deliveryMethod: order.delivery.method,
          clientComment: order.comment,
        },
      ],
      access
    ),

    productIds.length
      ? Product.find({
          _id: { $in: productIds.map((id) => new Types.ObjectId(id)) },
        })
          .select('_id status rating reviewsCount')
          .lean<ProductRatingSource[]>()
      : [],
  ]);

  const productsById = new Map(
    products.map((product) => [String(product._id), product])
  );

  const row = rows[0];

  return {
    ...row,

    items: order.items.map((item, index) =>
      projectItem(
        item,
        index,
        row.id,
        productsById.get(String(item.productId)),
        access.canViewProducts
      )
    ),

    ...(order.status === 'rejected' && order.rejectionReason
      ? { rejectionReason: order.rejectionReason }
      : {}),

    ...(order.status === 'rejected' && order.rejectionReasonCode
      ? { rejectionReasonCode: order.rejectionReasonCode }
      : {}),

    ...(order.status === 'rejected' && order.rejectedAt
      ? { rejectedAt: order.rejectedAt.toISOString() }
      : {}),
  };
}
