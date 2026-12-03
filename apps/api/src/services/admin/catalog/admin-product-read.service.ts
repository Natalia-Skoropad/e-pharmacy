import { Types, type PipelineStage } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import type {
  ProductEntity,
  ProductStatus,
} from '../../../types/catalog/product';

import type { AdminProductReadQuery } from '../../../schemas/catalog/admin-product-read.schema';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { httpError } from '../../../utils/http/httpError';
import { getMissingProductActivationFields } from '../../../utils/catalog/product-required-fields';

import { getProductCategoryReferenceMap } from '../../catalog/product-category.service';

import {
  adminProductMatch,
  adminProductListProjection,
  adminProductMetricsStages,
  adminProductFilterStages,
  requiresMetricsFilter,
} from './admin-product-read-pipeline';

//===================================================================

type Metrics = {
  pharmaciesCount: number;
  ownersCount: number;
  requestsCount: number;
  stockQuantity: number;
  reservedQuantity: number;
  pharmaciesWithStock: number;
  invalidBalances: number;
  newOrders: number;
  inProgressOrders: number;
  eligibleForDeactivation: boolean;
  lastSuccessfulOrderAt: Date | null;
  lastAddedToPharmacyAt: Date | null;
};

//===================================================================

type Row = ProductEntity & { _id: Types.ObjectId } & Metrics;
type CategoryMap = Awaited<ReturnType<typeof getProductCategoryReferenceMap>>;

//===================================================================

function base(row: Row, categories: CategoryMap) {
  return {
    id: String(row._id),
    name: row.name,
    article: row.article ?? null,

    category: row.categoryId
      ? (categories.get(String(row.categoryId)) ?? null)
      : null,

    status: row.status,

    // New photos are not public. Private binary access arrives in 15.5.
    imageUrl: row.status === 'new' ? null : row.imageUrl?.trim() || null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

//===================================================================

function metrics(row: Row) {
  return {
    pharmaciesCount: row.pharmaciesCount,
    ownersCount: row.ownersCount,
    requestsCount: row.requestsCount,
    stockQuantity: row.stockQuantity,
    reservedQuantity: row.reservedQuantity,
    pharmaciesWithStock: row.pharmaciesWithStock,
    invalidBalances: row.invalidBalances,
    newOrders: row.newOrders,
    inProgressOrders: row.inProgressOrders,
    eligibleForDeactivation: row.eligibleForDeactivation,
    lastSuccessfulOrderAt: row.lastSuccessfulOrderAt?.toISOString() ?? null,
    lastAddedToPharmacyAt: row.lastAddedToPharmacyAt?.toISOString() ?? null,
  };
}

//===================================================================

function listItem(row: Row, categories: CategoryMap) {
  return {
    ...base(row, categories),
    ...metrics(row),

    rating: row.rating ?? 0,
    reviewsCount: row.reviewsCount ?? 0,
  };
}

//===================================================================

async function categoryMap(rows: Row[]) {
  return getProductCategoryReferenceMap(
    rows.flatMap((row) => (row.categoryId ? [row.categoryId] : []))
  );
}

//===================================================================

async function aggregatePage(
  query: AdminProductReadQuery,
  page: number,
  optionsOnly: boolean
) {
  const items: PipelineStage.FacetPipelineStage[] = [
    { $sort: optionsOnly ? { name: 1, _id: 1 } : { createdAt: -1, _id: -1 } },
    { $skip: (page - 1) * query.perPage },
    { $limit: query.perPage },

    ...(!optionsOnly && !requiresMetricsFilter(query)
      ? adminProductMetricsStages()
      : []),
  ];

  const [result] = await Product.aggregate<{
    items: Row[];
    total: { count: number }[];
  }>([
    adminProductMatch(query),
    { $project: adminProductListProjection },

    ...adminProductFilterStages(query),

    { $facet: { items, total: [{ $count: 'count' }] } },
  ]);

  return { rows: result?.items ?? [], total: result?.total[0]?.count ?? 0 };
}

//===================================================================

export async function listAdminProductsService(
  query: AdminProductReadQuery,
  optionsOnly = false
) {
  let page = query.page;
  let result = await aggregatePage(query, page, optionsOnly);

  const safePage = Math.min(
    page,
    Math.max(1, Math.ceil(result.total / query.perPage))
  );

  if (safePage !== page) {
    page = safePage;
    result = await aggregatePage(query, page, optionsOnly);
  }

  const categories = await categoryMap(result.rows);

  return {
    items: result.rows.map((row) =>
      optionsOnly ? base(row, categories) : listItem(row, categories)
    ),

    page,
    perPage: query.perPage,
    total: result.total,
    totalPages: Math.ceil(result.total / query.perPage),
  };
}

//===================================================================

export async function getAdminProductStatisticsService() {
  const rows = await Product.aggregate<{ _id: ProductStatus; count: number }>([
    { $match: { status: { $in: ['new', 'active', 'blocked'] } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = { new: 0, active: 0, blocked: 0 };

  for (const row of rows) counts[row._id] = row.count;

  return { ...counts, total: counts.new + counts.active + counts.blocked };
}

//===================================================================

export async function getAdminProductDetailService(
  productId: string,
  canViewRequests: boolean
) {
  const id = new Types.ObjectId(productId);

  const [row] = await Product.aggregate<Row>([
    { $match: { _id: id, status: { $in: ['new', 'active', 'blocked'] } } },
    {
      $project: {
        ...adminProductListProjection,
        description: 1,
        customCategory: 1,
        brand: 1,
        series: 1,
        manufacturer: 1,
        releaseForm: 1,
        activeIngredients: 1,
        activeIngredientCount: 1,
        noteForAdmin: 1,
        productImage: 1,
        additionalFiles: 1,
        createdBy: 1,
        updatedBy: 1,
      },
    },

    ...adminProductMetricsStages(),
  ]);

  if (!row) throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');

  const [categories, lastMovement] = await Promise.all([
    categoryMap([row]),

    StockMovement.findOne({ productId: id })
      .sort({ occurredAt: -1, _id: -1 })
      .select('occurredAt')
      .lean<{ occurredAt: Date } | null>(),
  ]);

  return {
    ...listItem(row, categories),

    categoryId: row.categoryId ? String(row.categoryId) : null,

    sourceRequestId:
      canViewRequests && row.sourceRequestId
        ? String(row.sourceRequestId)
        : null,

    customCategory: row.customCategory ?? null,
    description: row.description ?? null,
    brand: row.brand ?? null,
    series: row.series ?? null,
    manufacturer: row.manufacturer ?? null,
    releaseForm: row.releaseForm ?? null,
    activeIngredients: row.activeIngredients ?? null,
    activeIngredientCount: row.activeIngredientCount ?? null,
    noteForAdmin: row.noteForAdmin ?? null,

    productImage: row.productImage
      ? {
          name: row.productImage.name,
          type: row.productImage.type,
          size: row.productImage.size,
          mediaId: row.productImage.mediaId,
        }
      : null,

    additionalFiles: (row.additionalFiles ?? []).map((file) => ({
      name: file.name,
      type: file.type,
      size: file.size,
      documentId: file.documentId,
    })),

    createdBy: row.createdBy ? String(row.createdBy) : null,
    updatedBy: row.updatedBy ? String(row.updatedBy) : null,

    lastStockMovementAt: lastMovement?.occurredAt.toISOString() ?? null,
    // Completeness indicator, not authorization or an activation guarantee.
    missingActivationFields: getMissingProductActivationFields({
      ...row,

      categoryId:
        row.categoryId && categories.has(String(row.categoryId))
          ? row.categoryId
          : undefined,
    }),
  };
}
