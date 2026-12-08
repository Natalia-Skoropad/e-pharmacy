import { Schema, model, models } from 'mongoose';

import { MAX_REVIEW_RATING } from '../../constants/shared/validation';

import {
  PRODUCT_REQUEST_ARTICLE_PATTERN,
  PRODUCT_REQUEST_ATTACHMENT_RULES,
  PRODUCT_REQUEST_IMAGE_RULES,
  PRODUCT_REQUEST_LIMITS,
  PRODUCT_REQUEST_LONG_TEXT_PATTERN,
  PRODUCT_REQUEST_SHORT_TEXT_PATTERN,
} from '../../constants/catalog/product-request-validation';

import {
  PRODUCT_ARTICLE_INDEX_NAME,
  PRODUCT_ARTICLE_PARTIAL_FILTER,
  PRODUCT_SOURCE_REQUEST_INDEX_NAME,
  PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER,
} from '../../constants/catalog/product-indexes';

import type {
  ProductEntity,
  ProductStoredDocument,
  ProductStoredImage,
} from '../../types/catalog/product';

//===============================================================

const PRODUCT_STATUSES = ['new', 'active', 'blocked'] as const;

//===============================================================

// Only metadata is embedded. Bytes and access checks belong to the media/file services.
const productImageSchema = new Schema<ProductStoredImage>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.fileNameMax,
      match: PRODUCT_REQUEST_IMAGE_RULES.fileNamePattern,
    },

    type: {
      type: String,
      required: true,
      enum: [...PRODUCT_REQUEST_IMAGE_RULES.mimeTypes],
    },

    size: {
      type: Number,
      required: true,
      min: 1,
      max: PRODUCT_REQUEST_IMAGE_RULES.maxSizeBytes,
      validate: Number.isInteger,
    },

    mediaId: { type: String, required: true, match: /^[a-f\d]{24}$/ },
  },
  { _id: false }
);

//===============================================================

const productDocumentSchema = new Schema<ProductStoredDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.fileNameMax,
      match: PRODUCT_REQUEST_ATTACHMENT_RULES.fileNamePattern,
    },

    type: {
      type: String,
      required: true,
      enum: [...PRODUCT_REQUEST_ATTACHMENT_RULES.mimeTypes],
    },

    size: {
      type: Number,
      required: true,
      min: 1,
      max: PRODUCT_REQUEST_ATTACHMENT_RULES.maxSizeBytes,
      validate: Number.isInteger,
    },

    documentId: { type: String, required: true, match: /^[a-f\d]{24}$/ },
  },
  { _id: false }
);

//===============================================================

const productSchema = new Schema<ProductEntity>(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,

      maxlength: [
        PRODUCT_REQUEST_LIMITS.nameMax,
        'Product name must be at most 160 characters',
      ],

      validate: {
        validator: function (this: unknown, value: string) {
          // Mongoose also invokes validators with a Query context on updates.
          const isPublishedDocument =
            typeof this === 'object' &&
            this !== null &&
            'status' in this &&
            (this.status === 'active' || this.status === 'blocked');

          return (
            isPublishedDocument ||
            PRODUCT_REQUEST_SHORT_TEXT_PATTERN.test(value)
          );
        },

        message: 'Use English letters, numbers, spaces and basic punctuation',
      },
    },

    slug: {
      type: String,
      trim: true,
      lowercase: true,
      default: undefined,
    },

    article: {
      type: String,

      required: [
        function (this: ProductEntity) {
          return this.status !== 'new';
        },
        'Product article is required',
      ],

      // Blank drafts must be absent from the partial index. Nonempty spaces
      // are rejected by the match rule rather than silently normalized.
      set: (value: string | null | undefined) =>
        value === '' || value === null ? undefined : value?.toUpperCase(),

      match: PRODUCT_REQUEST_ARTICLE_PATTERN,

      maxlength: [
        PRODUCT_REQUEST_LIMITS.articleMax,
        'Product article must be at most 40 characters',
      ],

      default: undefined,
    },

    description: {
      type: String,
      trim: true,

      maxlength: [
        PRODUCT_REQUEST_LIMITS.fullDescriptionMax,
        'Description must be at most 5000 characters',
      ],

      default: undefined,
    },

    status: {
      type: String,
      enum: PRODUCT_STATUSES,
      default: 'new',
      required: true,
      index: true,
    },

    // Working copy is private. Only the publication transaction changes public fields.
    pendingPublication: {
      type: Schema.Types.Mixed,
      select: false,
      default: undefined,
    },

    publicUpdatedAt: { type: Date, default: undefined },

    // Private coordination marker, not an editor revision or business timestamp.
    inventoryRevision: { type: Number, select: false },
    reactivatedAt: { type: Date, select: false },

    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductCategory',

      required: function (this: ProductEntity) {
        return this.status !== 'new';
      },

      set: (value: unknown) =>
        value === '' || value === null ? undefined : value,

      default: undefined,
    },

    sourceRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductRequest',
      default: undefined,
      select: false,
    },

    customCategory: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.customCategoryMax,
      match: PRODUCT_REQUEST_SHORT_TEXT_PATTERN,
      default: undefined,
      select: false,
    },

    noteForAdmin: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.pharmacyCommentMax,
      match: PRODUCT_REQUEST_LONG_TEXT_PATTERN,
      default: undefined,
      select: false,
    },

    productImage: {
      type: productImageSchema,
      default: undefined,
      select: false,
    },

    additionalFiles: {
      type: [productDocumentSchema],
      default: undefined,
      select: false,

      validate: {
        validator: (files: ProductStoredDocument[]) =>
          Array.isArray(files) &&
          files.length <= PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles &&
          files.reduce((total, file) => total + file.size, 0) <=
            PRODUCT_REQUEST_ATTACHMENT_RULES.maxTotalSizeBytes &&
          new Set(files.map((file) => file.documentId)).size === files.length,

        message: 'Invalid product supporting documents.',
      },
    },

    price: {
      type: Number,
      min: 0,
      default: undefined,
    },

    imageUrl: {
      type: String,
      trim: true,
      default: undefined,
    },

    brand: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.brandMax,
      default: undefined,
    },

    series: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.seriesMax,
      default: undefined,
    },

    releaseForm: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.releaseFormMax,
      default: undefined,
    },

    activeIngredients: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.activeIngredientsMax,
      default: undefined,
    },

    activeIngredientCount: {
      type: String,
      trim: true,
      maxlength: PRODUCT_REQUEST_LIMITS.activeIngredientCountMax,
      default: undefined,
    },

    manufacturer: {
      type: String,
      trim: true,

      maxlength: [
        PRODUCT_REQUEST_LIMITS.manufacturerMax,
        'Manufacturer must be at most 160 characters',
      ],

      default: undefined,
    },

    pharmacyId: {
      type: Schema.Types.ObjectId,
      ref: 'Pharmacy',
      default: undefined,
    },

    pharmacyName: {
      type: String,
      trim: true,
      default: undefined,
    },

    inStock: {
      type: Boolean,

      default: function (this: ProductEntity) {
        return this.status !== 'new';
      },

      required: true,
    },

    rating: {
      type: Number,
      min: 0,
      max: MAX_REVIEW_RATING,
      default: 0,
    },

    reviewsCount: {
      type: Number,
      min: 0,
      default: 0,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

//===============================================================

productSchema.index({
  name: 'text',
  description: 'text',
  manufacturer: 'text',
  article: 'text',
});

//===============================================================

productSchema.index(
  { article: 1 },
  {
    name: PRODUCT_ARTICLE_INDEX_NAME,
    unique: true,
    partialFilterExpression: PRODUCT_ARTICLE_PARTIAL_FILTER,
  }
);

//===============================================================

productSchema.index(
  { sourceRequestId: 1 },
  {
    name: PRODUCT_SOURCE_REQUEST_INDEX_NAME,
    unique: true,
    partialFilterExpression: PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER,
  }
);

//===============================================================

productSchema.index({ categoryId: 1 });
productSchema.index({ status: 1, rating: -1 });
productSchema.index({ status: 1, categoryId: 1, rating: -1 });
productSchema.index({ pharmacyId: 1 });
productSchema.index({ price: 1 });
productSchema.index({ rating: -1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ inStock: 1 });
productSchema.index({ createdBy: 1 });
productSchema.index({ updatedBy: 1 });

//===============================================================

export const Product =
  models.Product || model<ProductEntity>('Product', productSchema);
