import type { Types } from 'mongoose';
import type { z } from 'zod';

import type { PHARMACY_STATUSES } from '../../constants/auth/auth';

import type {
  submitMyPharmacyModerationSchema,
  updateMyPharmacyProfileSchema,
} from '../../schemas/pharmacies/pharmacy.schema';

import type { ISODateTimeString } from '../shared/date';

//===============================================================

export type PharmacyStatus =
  (typeof PHARMACY_STATUSES)[keyof typeof PHARMACY_STATUSES];

//===============================================================

export type PharmacyMembershipRole = 'owner' | 'manager';

//===============================================================

export type PharmacyGeoPoint = Readonly<{
  type: 'Point';
  coordinates: readonly [longitude: number, latitude: number];
}>;

export type PharmacyLocation = Readonly<{
  address: string;
  settlement: string;
  region?: string;
  countryCode: string;
  geo?: PharmacyGeoPoint;
}>;

//===================================================================

/** Draft persistence may remain incomplete while Pharmacy.status === 'new'. */
export type PharmacyLocationDraft = Readonly<Partial<PharmacyLocation>>;

//===============================================================

export type ReviewModerationStatus = 'on_moderation' | 'approved' | 'rejected';

//===============================================================

export type PharmacyVerificationDocumentMetadata = {
  id: string;
  name: string;
  size: number;
  type: string;
  sha256: string;
  uploadedAt: ISODateTimeString;
};

export type PharmacyProfileVerificationDocumentResponseDto = Omit<
  PharmacyVerificationDocumentMetadata,
  'sha256'
>;

export type EditablePharmacyBankDetails = Partial<{
  recipientName: string;
  taxId: string;
  iban: string;
  bankName: string;
  receiptEmail: string;
  paymentPurpose: string;
}>;

export type EditablePharmacyBankDetailsPatch = Partial<{
  recipientName: string | null;
  taxId: string | null;
  iban: string | null;
  bankName: string | null;
  receiptEmail: string | null;
  paymentPurpose: string | null;
}>;

export type CompletePharmacyBankDetails = {
  recipientName: string;
  taxId: string;
  iban: string;
  bankName: string;
  receiptEmail: string;
  paymentPurpose: string;
};

export type PharmacyPendingModeration = {
  name?: string;
  location?: PharmacyLocationDraft;
  phone?: string | null;
  email?: string | null;
  workingHours?: string | null;
  imageUrl?: string | null;
  description?: string | null;
  shortDescription?: string | null;
  documents?: PharmacyVerificationDocumentMetadata[];
  bankDetails?: EditablePharmacyBankDetailsPatch;
};

//===================================================================

export type PharmacyPendingModerationResponseDto = Omit<
  PharmacyPendingModeration,
  'documents'
> & {
  documents?: PharmacyProfileVerificationDocumentResponseDto[];
};

//===================================================================

export type PharmacyModerationReviewState = 'pending' | 'changes_requested';
export type PharmacyBlockSource = 'owner_deactivated' | 'admin_blocked';

//===================================================================

export type PharmacyEntity = {
  name: string;
  location?: PharmacyLocationDraft;
  phone?: string;
  email?: string;
  workingHours?: string;
  bankDetails?: EditablePharmacyBankDetails;
  license?: string;
  documents: PharmacyVerificationDocumentMetadata[];
  status: PharmacyStatus;
  rating: number;
  imageUrl?: string;
  description?: string;
  shortDescription?: string;
  statusReason?: string;
  blockSource?: PharmacyBlockSource;
  reviewState?: PharmacyModerationReviewState;
  reviewFeedback?: string;
  reviewedAt?: Date;
  reviewedBy?: Types.ObjectId;
  pendingModeration?: PharmacyPendingModeration;
  reviewsCount?: number;
  ownerId: Types.ObjectId;

  /** Internal transaction revision for sale admission; never public. */
  salesRevision?: number;

  /** Private owner-scoped idempotency key; never supplied as an ownerId. */
  creationRequestId?: string;
  creationFingerprint?: string;
  managerUserIds: Types.ObjectId[];
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  activatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

//===================================================================

export type PharmacyOptionResponseDto = {
  id: string;
  name: string;
};

export type PharmacyFilterOptionDto<TValue extends string = string> = {
  value: TValue;
  label: string;
};

//===============================================================

export type PharmacyLocationFilterOptionDto = {
  settlement: string;
  region?: string;
  label: string;
};

//===================================================================

export type PharmacyFilterOptionsResponseDto = {
  locations: PharmacyLocationFilterOptionDto[];

  sort: PharmacyFilterOptionDto<
    'newest' | 'rating-desc' | 'rating-asc' | 'name-asc' | 'name-desc'
  >[];
};

//===============================================================

export type PharmacyCardSummaryResponseDto = {
  id: string;
  name: string;
  publicSlugId: string;
  location?: PharmacyLocationDraft;
  email?: string;
  phone?: string;
  rating: number;
  imageUrl?: string;
  availableProductsCount: number;
  reviewsCount: number;
  isFavorite: boolean;
};

//===================================================================

export type PublicPharmacyResponseDto = {
  id: string;
  name: string;
  publicSlugId: string;
  location?: PharmacyLocationDraft;
  phone?: string;
  email?: string;
  workingHours?: string;
  bankTransferAvailable: boolean;
  rating: number;
  imageUrl?: string;
  description?: string;
  shortDescription?: string;
  availableProductsCount: number;
  reviewsCount: number;
  isFavorite: boolean;
  updatedAt: ISODateTimeString;
};

//===================================================================

export type PharmacyReviewResponseDto = {
  id: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: ISODateTimeString;
};

export type CurrentPharmacySummaryResponseDto = {
  id: string;
  name: string;
  status: PharmacyStatus;
  imageUrl?: string;
  membershipRole: PharmacyMembershipRole;
};

//===============================================================

export type PharmacyProfileResponseDto = {
  id: string;
  name: string;
  location?: PharmacyLocationDraft;
  phone?: string;
  email?: string;
  workingHours?: string;
  bankDetails?: EditablePharmacyBankDetails;
  bankTransferAvailable: boolean;
  documents: PharmacyProfileVerificationDocumentResponseDto[];
  status: PharmacyStatus;
  rating: number;
  imageUrl?: string;
  description?: string;
  shortDescription?: string;
  statusReason?: string;
  reviewState?: PharmacyModerationReviewState;
  reviewFeedback?: string;
  reviewedAt?: ISODateTimeString;
  reviewedBy?: string;
  pendingModeration?: PharmacyPendingModerationResponseDto;
  reviewsCount: number;
  updatedAt: ISODateTimeString;
};

//===================================================================

export type MyPharmacyProfileResponseDto = PharmacyProfileResponseDto & {
  membershipRole: PharmacyMembershipRole;
};

//===============================================================

export type UpdateMyPharmacyProfileInput = z.infer<
  typeof updateMyPharmacyProfileSchema
>;

export type SubmitMyPharmacyModerationInput = z.infer<
  typeof submitMyPharmacyModerationSchema
>;
