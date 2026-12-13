import type { Types } from 'mongoose';

import type { PharmacyLocationDraft } from '../pharmacies/pharmacy';
import type { ISODateTimeString } from '../shared/date';

import type { ProductCategoryReferenceDto } from './product-category';

//===============================================================

export type ProductStatus = 'new' | 'active' | 'blocked';
export type ReviewModerationStatus = 'on_moderation' | 'approved' | 'rejected';

//===============================================================

export type ProductStoredImage = {
  name: string;
  type: string;
  size: number;
  mediaId: string;
};

//===============================================================

export type ProductStoredDocument = {
  name: string;
  type: string;
  size: number;
  documentId: string;
};

//===============================================================

export type ProductPublicationDraft = {
  name: string;
  article: string;
  categoryId: Types.ObjectId;
  brand: string | null;
  series: string | null;
  manufacturer: string | null;
  releaseForm: string | null;
  activeIngredients: string | null;
  activeIngredientCount: string | null;
  description: string | null;
  productImage: ProductStoredImage | null;
};

//===============================================================

export type ProductEntity = {
  pendingPublication?: ProductPublicationDraft;
  publicUpdatedAt?: Date;
  name: string;
  slug?: string;
  article?: string;
  description?: string;
  categoryId?: Types.ObjectId;
  sourceRequestId?: Types.ObjectId;
  customCategory?: string;
  noteForAdmin?: string;
  productImage?: ProductStoredImage;
  additionalFiles?: ProductStoredDocument[];
  status: ProductStatus;
  inventoryRevision?: number;
  reactivatedAt?: Date;
  price?: number;
  imageUrl?: string;
  manufacturer?: string;
  brand?: string;
  series?: string;
  releaseForm?: string;
  activeIngredients?: string;
  activeIngredientCount?: string;
  pharmacyId?: Types.ObjectId;
  pharmacyName?: string;
  inStock: boolean;
  rating?: number;
  reviewsCount?: number;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

//===============================================================

/** Existing catalog readers must explicitly restrict queries to published statuses. */
export type PublishedProductEntity = ProductEntity & {
  article: string;
  categoryId: Types.ObjectId;
  status: Exclude<ProductStatus, 'new'>;
};

//===============================================================

export type ProductOfferEntity = {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  pharmacyId: Types.ObjectId;
  price: number;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  createdAt: Date;
  updatedAt: Date;
};

//===============================================================

export type ProductOfferResponseDto = {
  id: string;
  pharmacyId: string;
  pharmacyName: string;
  pharmacyLocation?: PharmacyLocationDraft;
  pharmacyPhone?: string;
  pharmacyEmail?: string;
  pharmacyImageUrl?: string;
  pharmacyRating?: number;
  pharmacyReviewsCount?: number;
  pharmacyIsFavorite?: boolean;
  price: number;
  totalQuantity?: number;
  availableQuantity: number;
  reservedQuantity?: number;
  inStock: boolean;
  hasRelatedOrders?: boolean;
  hasOperationalHistory?: boolean;
  lastPriceUpdate?: ISODateTimeString | null;
  lastPriceUpdateReconstructed?: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
};

//===============================================================

export type ProductCardSummaryResponseDto = {
  id: string;
  name: string;
  publicSlugId: string;
  article: string;
  category: ProductCategoryReferenceDto;
  status: ProductStatus;
  hasUnpublishedChanges?: boolean;
  price: number;
  minPrice: number | null;
  maxPrice: number | null;
  imageUrl?: string;
  manufacturer?: string;
  foundInPharmaciesCount: number;
  availableInPharmaciesCount: number;

  /** Current stock for a selected pharmacy, when product search is pharmacy-scoped. */
  availableQuantity?: number;
  inStock: boolean;
  rating: number;
  reviewsCount: number;
  isFavorite: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
};

//===============================================================

export type ProductResponseDto = {
  id: string;
  name: string;
  publicSlugId: string;
  slug?: string;
  article: string;
  description?: string;
  category: ProductCategoryReferenceDto;
  status: ProductStatus;
  hasUnpublishedChanges?: boolean;
  price: number;
  imageUrl?: string;
  manufacturer?: string;
  brand?: string;
  series?: string;
  releaseForm?: string;
  activeIngredients?: string;
  activeIngredientCount?: string;
  pharmacyId?: string;
  pharmacyName?: string;
  foundInPharmaciesCount: number;
  availableInPharmaciesCount: number;
  offers: ProductOfferResponseDto[];
  inStock: boolean;
  rating: number;
  reviewsCount: number;
  isFavorite: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
};

//===============================================================

export type ProductFilterOptionDto<TValue extends string = string> = {
  value: TValue;
  label: string;
  icon?: string;
};

//===============================================================

export type ProductFilterOptionsResponseDto = {
  categories: ProductFilterOptionDto[];
  availability: ProductFilterOptionDto<'all' | 'in-stock' | 'out-of-stock'>[];

  sort: ProductFilterOptionDto<
    | 'price-asc'
    | 'price-desc'
    | 'rating-desc'
    | 'rating-asc'
    | 'name-asc'
    | 'name-desc'
    | 'newest'
  >[];
};

//===============================================================

export type ProductReviewResponseDto = {
  id: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: ISODateTimeString;
};
