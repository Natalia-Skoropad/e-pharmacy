import type { ApiPaginationResponse } from '../api';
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
  status?: ProductStatus;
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
  imageUrl: string | null;
  /** Admin-only flag; use the protected Product-ID photo route, never a raw media ID. */
  privatePhotoAvailable?: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}>;

//===================================================================

export type AdminProductListItem = AdminProductOption &
  Readonly<{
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

export type AdminProductOptionsResponse =
  ApiPaginationResponse<AdminProductOption>;

export type AdminProductStatistics = Readonly<{
  total: number;
  new: number;
  active: number;
  blocked: number;
}>;

//===================================================================

export type AdminProductDetail = AdminProductListItem &
  Readonly<{
    categoryId: EntityId | null;
    sourceRequestId: EntityId | null;
    canEdit: boolean;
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
