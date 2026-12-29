import { Types, type PipelineStage } from 'mongoose';

import type {
  ProductEntity,
  ProductPublicationDraft,
  ProductStatus,
} from '../../../types/catalog/product';

import type { AdminAuditLogEntity } from '../../../types/admin/audit/admin-audit';

import { Product } from '../../../models/catalog/product.model';
import { ProductCategory } from '../../../models/catalog/productCategory.model';
import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';

import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type {
  AdminProductReadQuery,
  AdminProductStatisticsQuery,
} from '../../../schemas/catalog/admin-product-read.schema';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { ADMIN_AUDIT_ACTIONS } from '../../../constants/admin/audit/admin-audit';

import { httpError } from '../../../utils/http/httpError';
import { getMissingProductActivationFields } from '../../../utils/catalog/product-required-fields';
import { createSafeRegExp } from '../../../utils/validation/regexp';

import { getProductCategoryReferenceMap } from '../../catalog/product-category.service';
import { workingProductStages } from '../../catalog/product-publication';

import {
  adminProductMatch,
  adminProductListProjection,
  adminProductMetricsStages,
  adminProductFilterStages,
  requiresMetricsFilter,
  adminProductScopeStages,
  adminProductScopeInventoryStages,
} from './admin-product-read-pipeline';

import { hasAdminProductDeleteDependencies } from './admin-product-delete-eligibility';

//===================================================================

type Metrics = {
  scopeInventory?: {
    pharmaciesCount: number;
    stockQuantity: number;
    reservedQuantity: number;
    availableQuantity: number;
    price: number | null;
  };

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

type Row = ProductEntity & {
  _id: Types.ObjectId;
  privatePhotoAvailable: boolean;
  hasUnpublishedChanges?: boolean;
  publishedName?: string;
  unpublishedSections?: string[];
  publishedValues?: ProductPublicationDraft & { imageUrl?: string | null };
} & Metrics;

//===================================================================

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
    hasUnpublishedChanges: Boolean(row.hasUnpublishedChanges),

    // New photos have no public URL; the Admin client may use the private Product-ID photo route.
    imageUrl:
      row.status === 'new' || row.privatePhotoAvailable
        ? null
        : row.imageUrl?.trim() || null,

    privatePhotoAvailable: row.privatePhotoAvailable,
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
    ...(row.scopeInventory ? { scopeInventory: row.scopeInventory } : {}),

    rating: row.rating ?? 0,
    reviewsCount: row.reviewsCount ?? 0,
  };
}

//===================================================================

async function categoryMap(rows: Row[]) {
  return getProductCategoryReferenceMap(
    rows.flatMap((row) =>
      [row.categoryId, row.publishedValues?.categoryId].filter(
        (id): id is Types.ObjectId => Boolean(id)
      )
    )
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

    ...(!optionsOnly ? adminProductScopeInventoryStages(query) : []),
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

export async function getAdminProductStatisticsService(
  scope: AdminProductStatisticsQuery = {}
) {
  const rows = await Product.aggregate<{ _id: ProductStatus; count: number }>([
    { $match: { status: { $in: ['new', 'active', 'blocked'] } } },
    ...adminProductScopeStages(scope),
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = { new: 0, active: 0, blocked: 0 };

  for (const row of rows) counts[row._id] = row.count;

  return { ...counts, total: counts.new + counts.active + counts.blocked };
}

//===================================================================

export async function getAdminProductDetailService(
  productId: string,
  canViewRequests: boolean,
  canEdit = false,
  canManageSource = false,
  canDelete = false,
  canDeleteFromRequest = false,
  canViewActivity = false
) {
  const id = new Types.ObjectId(productId);

  const [row] = await Product.aggregate<Row>([
    { $match: { _id: id, status: { $in: ['new', 'active', 'blocked'] } } },
    {
      $addFields: {
        publishedValues: {
          $cond: [
            { $eq: [{ $type: '$pendingPublication' }, 'object'] },
            Object.fromEntries(
              [
                'name',
                'article',
                'categoryId',
                'brand',
                'series',
                'manufacturer',
                'releaseForm',
                'activeIngredients',
                'activeIngredientCount',
                'description',
                'productImage',
                'imageUrl',
              ].map((field) => [field, { $ifNull: [`$${field}`, null] }])
            ),
            null,
          ],
        },
      },
    },
    ...workingProductStages(),

    {
      $project: {
        ...adminProductListProjection,
        hasUnpublishedChanges: 1,

        // Only the editor may request a private replacement photo.
        privatePhotoAvailable: {
          $and: [
            { $or: [{ $eq: ['$status', 'new'] }, '$workingPhotoPrivate'] },
            { $eq: [{ $type: '$productImage.mediaId' }, 'string'] },
          ],
        },

        publishedValues: 1,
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

  const mayDelete =
    canDelete &&
    row.status === 'new' &&
    (!row.sourceRequestId || canDeleteFromRequest);

  const [
    categories,
    lastMovement,
    activeCategory,
    hasDeleteDependencies,
    latestActivity,
  ] = await Promise.all([
    categoryMap([row]),

    StockMovement.findOne({ productId: id })
      .sort({ occurredAt: -1, _id: -1 })
      .select('occurredAt')
      .lean<{ occurredAt: Date } | null>(),

    row.categoryId
      ? ProductCategory.exists({ _id: row.categoryId, status: 'active' })
      : null,

    mayDelete ? hasAdminProductDeleteDependencies(productId) : false,

    canViewActivity
      ? AdminAuditLog.findOne({
          entityType: 'product',
          entityId: productId,
          section: 'products',

          action: {
            $in: [
              ADMIN_AUDIT_ACTIONS.PRODUCT_CREATED,
              ADMIN_AUDIT_ACTIONS.PRODUCT_STATUS_CHANGED,
            ],
          },
        })
          .sort({ createdAt: -1, _id: -1 })
          .select(
            'action before.status after.status actorNameSnapshot reason createdAt'
          )
          .lean<Pick<
            AdminAuditLogEntity,
            | 'action'
            | 'before'
            | 'after'
            | 'actorNameSnapshot'
            | 'reason'
            | 'createdAt'
          > | null>()
      : null,
  ]);

  const isStatus = (value: unknown): value is ProductStatus =>
    value === 'new' || value === 'active' || value === 'blocked';

  const statusActivity =
    latestActivity &&
    isStatus(latestActivity.after?.status) &&
    latestActivity.after.status === row.status
      ? {
          created:
            latestActivity.action === ADMIN_AUDIT_ACTIONS.PRODUCT_CREATED,

          before: isStatus(latestActivity.before?.status)
            ? latestActivity.before.status
            : null,

          after: latestActivity.after.status,
          actorName: latestActivity.actorNameSnapshot,
          reason: latestActivity.reason ?? null,
          createdAt: latestActivity.createdAt.toISOString(),
        }
      : null;

  return {
    ...listItem(row, categories),
    categoryId: row.categoryId ? String(row.categoryId) : null,

    canEdit:
      canEdit &&
      (row.status !== 'new' || !row.sourceRequestId || canManageSource),

    hasUnpublishedChanges: Boolean(row.hasUnpublishedChanges),
    publishedName: row.publishedName ?? row.name,
    unpublishedSections: row.unpublishedSections ?? [],

    publishedValues: row.publishedValues
      ? {
          name: row.publishedValues.name,
          article: row.publishedValues.article,
          categoryId: String(row.publishedValues.categoryId),

          category:
            categories.get(String(row.publishedValues.categoryId)) ?? null,

          brand: row.publishedValues.brand ?? null,
          series: row.publishedValues.series ?? null,
          manufacturer: row.publishedValues.manufacturer ?? null,
          releaseForm: row.publishedValues.releaseForm ?? null,
          activeIngredients: row.publishedValues.activeIngredients ?? null,

          activeIngredientCount:
            row.publishedValues.activeIngredientCount ?? null,

          description: row.publishedValues.description ?? null,

          productImage: row.publishedValues.productImage
            ? {
                name: row.publishedValues.productImage.name,
                type: row.publishedValues.productImage.type,
                size: row.publishedValues.productImage.size,
                mediaId: row.publishedValues.productImage.mediaId,
              }
            : null,

          imageUrl: row.publishedValues.imageUrl ?? null,
        }
      : null,

    canDelete: mayDelete,
    hasDeleteDependencies,
    statusActivity,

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
      categoryId: row.categoryId && activeCategory ? row.categoryId : undefined,
    }),
  };
}

//===================================================================

/** Category facet excludes its own selected category, but respects all other Product filters. */
export async function listAdminProductCategoryOptions(
  query: AdminProductReadQuery
) {
  const scope = { ...query, categoryId: undefined, categorySlug: undefined };

  const rows = await Product.aggregate<{ _id: Types.ObjectId }>([
    adminProductMatch(scope),
    { $project: adminProductListProjection },
    ...adminProductFilterStages(scope),
    { $match: { categoryId: { $type: 'objectId' } } },
    { $group: { _id: '$categoryId' } },
  ]);

  const categories = await getProductCategoryReferenceMap(
    rows.map((row) => row._id)
  );

  return [...categories.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  );
}

//===================================================================

/** Pharmacy facet: search the identities linked to products matching the other filters.
 * Join in MongoDB; no per-pharmacy browser requests or unbounded ID arrays. */
export async function listAdminProductPharmacyOptions(
  query: AdminProductReadQuery
) {
  // Do not let the facet's self-exclusion bypass validation of an explicit
  // owner/pharmacy pair. A valid pair still expands to the owner's pharmacies;
  // an incompatible pair cannot yield any candidates.
  const scope = {
    ...query,
    pharmacyId: query.ownerId ? query.pharmacyId : undefined,
    search: undefined,
  };

  const regex = query.search ? createSafeRegExp(query.search) : null;

  const pharmacySearch: PipelineStage[] = regex
    ? [
        {
          $match: {
            $or: [
              ...[
                'name',
                'email',
                'phone',
                'location.address',
                'location.settlement',
                'location.region',
              ].map((field) => ({ [field]: regex })),
              {
                $expr: { $regexMatch: { input: { $toString: '$_id' }, regex } },
              },
            ],
          },
        },
      ]
    : [];

  const items = await Product.aggregate<{
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    imageUrl: string | null;
    location: Record<string, unknown> | null;
  }>([
    adminProductMatch(scope),
    { $match: { status: { $in: ['active', 'blocked'] } } },
    { $project: adminProductListProjection },
    ...adminProductFilterStages(scope),

    {
      $lookup: {
        from: OwnerProductSelection.collection.name,
        localField: '_id',
        foreignField: 'productId',
        as: 'selections',

        pipeline: [
          ...(scope.ownerId
            ? [{ $match: { ownerId: new Types.ObjectId(scope.ownerId) } }]
            : []),
          { $project: { ownerId: 1, _id: 0 } },
        ],
      },
    },
    { $unwind: '$selections' },

    // Deduplicate owners before joining pharmacies; no offer-based fallback.
    { $group: { _id: '$selections.ownerId' } },
    {
      $lookup: {
        from: Pharmacy.collection.name,
        localField: '_id',
        foreignField: 'ownerId',
        as: 'pharmacy',
      },
    },

    { $unwind: '$pharmacy' },
    { $replaceRoot: { newRoot: '$pharmacy' } },

    ...pharmacySearch,

    { $sort: { name: 1, _id: 1 } },
    { $skip: (query.page - 1) * query.perPage },
    { $limit: query.perPage },

    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        name: 1,
        email: { $ifNull: ['$email', null] },
        phone: { $ifNull: ['$phone', null] },

        imageUrl: {
          $cond: [
            { $lte: [{ $strLenCP: { $ifNull: ['$imageUrl', ''] } }, 4096] },
            '$imageUrl',
            null,
          ],
        },

        location: { $ifNull: ['$location', null] },
      },
    },
  ]);

  return {
    items: items.map((item) => ({
      id: item.id,
      name: item.name,

      ...(item.email ? { email: item.email } : {}),
      ...(item.phone ? { phone: item.phone } : {}),
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      ...(item.location ? { location: item.location } : {}),
    })),
  };
}
