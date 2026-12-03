import { Schema, model, models } from 'mongoose';

import {
  PRODUCT_REQUEST_ARTICLE_PATTERN,
  PRODUCT_REQUEST_LIMITS,
} from '../../constants/catalog/product-request-validation';

//===================================================================

// A durable serialization key, not an article ownership/reservation record.
// Do not TTL or delete these rows: every competing writer must touch the same key.
type ProductArticleGuardEntity = { _id: string; revision: number };

//===================================================================

const productArticleGuardSchema = new Schema<ProductArticleGuardEntity>(
  {
    _id: {
      type: String,
      required: true,
      match: PRODUCT_REQUEST_ARTICLE_PATTERN,
      maxlength: PRODUCT_REQUEST_LIMITS.articleMax,
    },
    revision: { type: Number, required: true },
  },
  { versionKey: false }
);

//===================================================================

export const ProductArticleGuard =
  models.ProductArticleGuard ||
  model<ProductArticleGuardEntity>(
    'ProductArticleGuard',
    productArticleGuardSchema
  );
