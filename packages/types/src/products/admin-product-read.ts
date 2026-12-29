import type { ApiPaginationResponse } from '../api';
import type { PharmacyStatus } from '../pharmacies';
import type { EntityId, ISODateTimeString } from '../primitives';
import type { ProductCategoryReference } from '../reference-data';

import type { ProductStatus } from './product-summary';

import type {
  AdminProductImage,
  AdminProductDocument,
} from './admin-product-editor';

//===================================================================

export type AdminProductQuery = Readonly<{
  page?: number;
  perPage?: number;
  search?: string;
  productId?: EntityId;
  categoryId?: EntityId;
  categorySlug?: string;
  ownerId?: EntityId;
  rating?: '0-0.9' | '1-1.9' | '2-2.9' | '3-3.9' | '4-5';
  status?: ProductStatus;

  /** Pharmacy inherits its owner's catalog. With ownerId, a pharmacy belonging
   * to a different owner matches no products or scoped suggestions. */
  pharmacyId?: EntityId;
  addedToPharmacies?: 'added' | 'not-added';
  withoutStock?: 'true' | 'false';
  withoutUnfinishedOrders?: 'true' | 'false';
  eligibleForDeactivation?: 'true' | 'false';
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
  lastSaleFrom?: string;
  lastSaleTo?: string;
}>;

//===================================================================

export type AdminProductOption = Readonly<{
  id: EntityId;
  name: string;
  article: string | null;
  category: ProductCategoryReference | null;
  status: ProductStatus;

  /** Administrative information only; not a separate lifecycle status. */
  hasUnpublishedChanges?: boolean;
  imageUrl: string | null;

  /** Admin-only flag; use the protected Product-ID photo route, never a raw media ID. */
  privatePhotoAvailable?: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}>;

//===================================================================

export type AdminProductListItem = AdminProductOption &
  Readonly<{
    /** List-only offer totals in the selected owner/pharmacy scope. Global lifecycle metrics remain unchanged. */
    scopeInventory: Readonly<{
      pharmaciesCount: number;
      stockQuantity: number;
      reservedQuantity: number;
      availableQuantity: number;
      price: number | null;
    }>;

    rating: number;
    reviewsCount: number;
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
    lastSuccessfulOrderAt: ISODateTimeString | null;
    lastAddedToPharmacyAt: ISODateTimeString | null;
  }>;

//===================================================================

export type AdminProductListResponse =
  ApiPaginationResponse<AdminProductListItem>;

//===================================================================

export type AdminProductOptionsResponse =
  ApiPaginationResponse<AdminProductOption>;

//===================================================================

export type AdminProductStatistics = Readonly<{
  total: number;
  new: number;
  active: number;
  blocked: number;
}>;

//===================================================================

export type ProductPublicationField =
  | 'name'
  | 'article'
  | 'categoryId'
  | 'brand'
  | 'series'
  | 'manufacturer'
  | 'releaseForm'
  | 'activeIngredients'
  | 'activeIngredientCount'
  | 'description'
  | 'productImage';

//===================================================================

type AdminProductPublishedValues = Readonly<{
  name: string;
  article: string;
  categoryId: EntityId;
  category: ProductCategoryReference | null;
  brand: string | null;
  series: string | null;
  manufacturer: string | null;
  releaseForm: string | null;
  activeIngredients: string | null;
  activeIngredientCount: string | null;
  description: string | null;
  productImage: AdminProductImage | null;
  imageUrl: string | null;
}>;

//===================================================================

export type AdminProductDetail = Omit<AdminProductListItem, 'scopeInventory'> &
  Readonly<{
    categoryId: EntityId | null;
    sourceRequestId: EntityId | null;
    canEdit: boolean;
    publishedName?: string;
    unpublishedSections?: readonly string[];
    publishedValues?: AdminProductPublishedValues | null;
    canDelete: boolean;
    hasDeleteDependencies: boolean;

    statusActivity: Readonly<{
      created: boolean;
      before: ProductStatus | null;
      after: ProductStatus;
      actorName: string;
      reason: string | null;
      createdAt: ISODateTimeString;
    }> | null;

    customCategory: string | null;
    description: string | null;
    brand: string | null;
    series: string | null;
    manufacturer: string | null;
    releaseForm: string | null;
    activeIngredients: string | null;
    activeIngredientCount: string | null;
    noteForAdmin: string | null;
    productImage: AdminProductImage | null;
    additionalFiles: readonly AdminProductDocument[];
    createdBy: EntityId | null;
    updatedBy: EntityId | null;
    lastStockMovementAt: ISODateTimeString | null;
    missingActivationFields: readonly string[];
  }>;

//===================================================================

/** Successful product sales for the product sales chart in a single calendar period. */
export type AdminProductSales = Readonly<{
  currency: '₴';
  groupBy: 'day' | 'month';

  points: readonly Readonly<{
    key: string;
    label: string;
    quantity: number;
    amount: number;
  }>[];
}>;

//===================================================================

export type AdminProductPharmaciesQuery = Readonly<{
  ownerId?: EntityId;
  pharmacyId?: EntityId;
  status?: PharmacyStatus;
  stock?: 'available' | 'reserved' | 'out-of-stock' | 'unavailable';
  region?: string;
  settlement?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  perPage?: number;
}>;

//===================================================================

export type AdminProductPharmacyRow = Readonly<{
  id: EntityId;
  ownerId: EntityId;
  ownerName: string | null;
  ownerPictureUrl: string | null;
  name: string;
  imageUrl: string | null;
  status: PharmacyStatus;
  reviewState: 'pending' | 'changes_requested' | null;
  blockSource: 'owner_deactivated' | 'admin_blocked' | null;
  addedAt: ISODateTimeString;
  lastPriceUpdate: ISODateTimeString | null;
  lastPriceUpdateReconstructed?: boolean;
  price: number;
  stock: number;
  reserved: number;
  available: number;
  sellable: boolean;
}>;

//===================================================================

export type AdminProductPharmacies =
  ApiPaginationResponse<AdminProductPharmacyRow> &
    Readonly<{
      filterOptions: Readonly<{
        dates: readonly string[];
        locations: readonly Readonly<{ region: string; settlement: string }>[];
      }>;
    }>;
