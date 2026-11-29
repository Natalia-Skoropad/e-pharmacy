import { Schema, model, models, type Types } from 'mongoose';

import {
  SETTINGS_DICTIONARY_NAME_MAX_LENGTH,
  SETTINGS_DICTIONARY_NAME_PATTERN,
  normalizeSettingsDictionaryName,
  normalizeSettingsDictionaryNameKey,
} from '../../constants/admin/settings/settings-dictionary';

import type { PositionPersistenceEntity } from '../../types/admin/settings/position';

//===============================================================

type PharmacyPositionPersistenceEntity = PositionPersistenceEntity & {
  ownerUserId: Types.ObjectId;
};

//===============================================================

const positionSchema = new Schema<PharmacyPositionPersistenceEntity>(
  {
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },

    name: {
      type: String,
      required: [true, 'Position name is required'],
      trim: true,

      maxlength: [
        SETTINGS_DICTIONARY_NAME_MAX_LENGTH,
        `Position name must be at most ${SETTINGS_DICTIONARY_NAME_MAX_LENGTH} characters`,
      ],

      match: [
        SETTINGS_DICTIONARY_NAME_PATTERN,
        'Use Latin letters and spaces, starting with an uppercase letter',
      ],
    },

    normalizedName: {
      type: String,
      required: true,
      trim: true,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

//===============================================================

positionSchema.pre('validate', function normalizePositionIdentity() {
  if (typeof this.name === 'string') {
    this.name = normalizeSettingsDictionaryName(this.name);
    this.normalizedName = normalizeSettingsDictionaryNameKey(this.name);
  }
});

//===============================================================

positionSchema.index(
  { ownerUserId: 1, normalizedName: 1 },
  { unique: true, name: 'pharmacy_position_owner_name_unique' }
);

positionSchema.index({ ownerUserId: 1, createdAt: -1, _id: -1 });

//===============================================================

export const PharmacyPosition =
  models.PharmacyPosition ||
  model<PharmacyPositionPersistenceEntity>('PharmacyPosition', positionSchema);
