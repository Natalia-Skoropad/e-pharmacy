import type { Types } from 'mongoose';

import type { PRODUCT_REQUEST_CATEGORY_MODES } from '../../constants/catalog/product-request';
import type { PRODUCT_REQUEST_STATUSES } from '../../constants/catalog/product-request-validation';

import type { CalendarDateString, ISODateTimeString } from '../shared/date';

import type { ProductCategoryReferenceDto } from './product-category';

//===============================================================

export type ProductRequestStatus = (typeof PRODUCT_REQUEST_STATUSES)[number];

//===============================================================

export type ProductRequestCategoryMode =
  (typeof PRODUCT_REQUEST_CATEGORY_MODES)[number];

//===============================================================

export type ProductRequestFile = {
  name: string;
  type: string;
  size: number;
  dataUrl?: string;
  documentId?: string;
};

//===============================================================

export type ProductRequestHistoryEntry = {
  status: ProductRequestStatus;
  title: string;
  description: string;
  createdAt: Date;
  actorNameSnapshot?: string;
};

//===============================================================

export type ProductRequestEntity = {
  ownerId?: Types.ObjectId;
  pharmacyId?: Types.ObjectId;
  name: string;
  article: string;
  categoryMode: ProductRequestCategoryMode;
  categoryId?: Types.ObjectId;
  customCategory?: string;
  status: ProductRequestStatus;
  productId?: Types.ObjectId;
  productSourceRevision?: number;
  productImage?: ProductRequestFile;
  brand?: string;
  series?: string;
  manufacturer?: string;
  releaseForm?: string;
  activeIngredients?: string;
  activeIngredientCount?: string;
  fullDescription?: string;
  pharmacyComment?: string;
  additionalFiles?: ProductRequestFile[];
  rejectionReason?: string;
  cancelledBy?: 'owner' | 'admin';
  reviewState?: 'changes_requested';
  history?: ProductRequestHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
};

//===============================================================

export type ProductRequestResponseDto = {
  id: string;
  createdAt: ISODateTimeString;
  updatedAt?: ISODateTimeString;
  requestNumber?: string;
  productId?: string;
  productImageUrl?: string;
  productArticle?: string;
  productName?: string;
  article: string;
  name: string;
  categoryMode: ProductRequestCategoryMode;
  category?: ProductCategoryReferenceDto;
  customCategory?: string;
  status: ProductRequestStatus;
  productImage?: ProductRequestFile;
  brand?: string;
  series?: string;
  manufacturer?: string;
  releaseForm?: string;
  activeIngredients?: string;
  activeIngredientCount?: string;
  fullDescription?: string;
  pharmacyComment?: string;
  additionalFiles?: ProductRequestFile[];
  rejectionReason?: string;
  cancelledBy?: 'owner' | 'admin';
  reviewState?: 'changes_requested';

  history?: Array<{
    id: string;
    status: ProductRequestStatus;
    title: string;
    description: string;
    createdAt: ISODateTimeString;
    isInferred: boolean;

    /** Present in authorized request detail and mutation responses. */
    actorName?: string;
    actorNameSource?: 'current_owner';
  }>;

  commentsTotal?: number;
  sourceDraftLocked?: boolean;
};

//===============================================================

export type ProductRequestsResponseDto = {
  items: ProductRequestResponseDto[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
  earliestCreatedAt: CalendarDateString | null;
};
