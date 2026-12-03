import { Schema, model, models, type Types } from 'mongoose';

import {
  PRODUCT_REQUEST_ATTACHMENT_RULES,
  PRODUCT_REQUEST_LIMITS,
} from '../../constants/catalog/product-request-validation';

//=================================================================================

// Separate binary storage: never embed Base64 attachments in Product.
export type ProductDocumentFileEntity = {
  name: string;
  size: number;
  type: string;
  sha256: string;
  content: Buffer;
  uploadedByUserId: Types.ObjectId;
  productId?: Types.ObjectId;
  attachedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

//=================================================================================

const productDocumentFileSchema = new Schema<ProductDocumentFileEntity>(
  {
    name: {
      type: String,
      trim: true,
      required: true,
      maxlength: PRODUCT_REQUEST_LIMITS.fileNameMax,
      match: PRODUCT_REQUEST_ATTACHMENT_RULES.fileNamePattern,
    },

    size: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
      max: PRODUCT_REQUEST_ATTACHMENT_RULES.maxSizeBytes,
    },

    type: {
      type: String,
      required: true,
      enum: [...PRODUCT_REQUEST_ATTACHMENT_RULES.mimeTypes],
    },

    sha256: { type: String, required: true, match: /^[a-f\d]{64}$/ },
    content: { type: Buffer, required: true, select: false },

    uploadedByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      index: true,
    },

    attachedAt: { type: Date, default: undefined },
    expiresAt: { type: Date, default: undefined },
  },

  { timestamps: true, versionKey: false }
);

//=================================================================================

productDocumentFileSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

//=================================================================================

productDocumentFileSchema.index({
  uploadedByUserId: 1,
  productId: 1,
  attachedAt: 1,
});

//=================================================================================

export const ProductDocumentFile =
  models.ProductDocumentFile ||
  model<ProductDocumentFileEntity>(
    'ProductDocumentFile',
    productDocumentFileSchema
  );
