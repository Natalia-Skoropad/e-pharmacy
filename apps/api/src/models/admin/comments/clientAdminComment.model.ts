import { Schema, model, models, type Types } from 'mongoose';

import { PRIVATE_COMMENT_MAX_LENGTH } from '../../../constants/shared/private-comment';

//===============================================================

export type ClientAdminCommentEntity = {
  clientId: Types.ObjectId;
  text: string;
  createdByAdminUserId: Types.ObjectId;
  authorNameSnapshot: string;
  clientRequestId: string;
  createdAt: Date;
  updatedAt: Date;
};

//===============================================================

const clientAdminCommentSchema = new Schema<ClientAdminCommentEntity>(
  {
    clientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
      index: true,
    },

    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: PRIVATE_COMMENT_MAX_LENGTH,
    },

    createdByAdminUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
      index: true,
    },

    authorNameSnapshot: {
      type: String,
      required: true,
      trim: true,
      maxlength: 254,
    },

    clientRequestId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 36,

      match:
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

//===============================================================

clientAdminCommentSchema.index({
  clientId: 1,
  createdAt: -1,
  _id: -1,
});

//===============================================================

clientAdminCommentSchema.index(
  { createdByAdminUserId: 1, clientRequestId: 1 },
  { unique: true }
);

//===============================================================

export const ClientAdminComment =
  models.ClientAdminComment ||
  model<ClientAdminCommentEntity>(
    'ClientAdminComment',
    clientAdminCommentSchema
  );
