import type { Types } from 'mongoose';

import type {
  ProductCategoryKind,
  ProductCategoryStatus,
} from '../../constants/catalog/product-category';

//===============================================================

export type ProductCategoryPersistenceEntity = {
  name: string;
  normalizedName: string;
  slug: string;
  status: ProductCategoryStatus;
  kind: ProductCategoryKind;
  sortOrder: number;
  usageRevision?: number;
  color: string;
  icon?: string;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
};

//===============================================================

export type ProductCategoryReferenceDto = Readonly<{
  id: string;
  name: string;
  slug: string;
  color?: string;
  icon?: string;
}>;

//===============================================================

export type ProductCategorySnapshotDto = Readonly<{
  id?: string;
  name: string;
  slug: string;
  color?: string;
  icon?: string;
}>;
