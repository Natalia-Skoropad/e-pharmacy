'use client';

import type { ReactNode } from 'react';

import {
  ClipboardList,
  FileText,
  Files,
  Package,
  PackageSearch,
  StickyNote,
  Trash2,
} from 'lucide-react';

import {
  PRODUCT_REQUEST_ATTACHMENT_MAX_SIZE_MB,
  PRODUCT_REQUEST_ATTACHMENTS_ACCEPT,
  PRODUCT_REQUEST_ATTACHMENT_RULES,
  PRODUCT_REQUEST_IMAGE_ACCEPT,
  PRODUCT_REQUEST_IMAGE_RULES,
  PRODUCT_REQUEST_LIMITS,
  normalizeProductRequestLatinInput,
  normalizeProductRequestNameInput,
  normalizeProductRequestArticleInput,
  validateProductRequestAdditionalFiles,
  validateProductRequestImageFile,
  type ProductRequestFormErrors,
  type ProductRequestFormValues,
  type ProductRequestValidationMode,
} from '@e-pharmacy/validation/product-requests';

import type { BrowserUploadFile } from '../forms/types';
import { CommentInput } from '../forms/CommentInput/CommentInput';
import { DocumentUpload } from '../forms/DocumentUpload/DocumentUpload';
import { MarkdownTextarea } from '../forms/MarkdownTextarea';
import { NameInput } from '../forms/NameInput/NameInput';

import {
  SelectField,
  type SelectOption,
} from '../forms/SelectField/SelectField';

import { PharmacyPhotoPlaceholder } from '../media/PharmacyPhotoPlaceholder';
import { ResponsivePhoto } from '../media/ResponsivePhoto';

import { ProfileSectionHeader } from '../profile/ProfileSectionHeader';
import { Button } from '../primitives';

import { ProductEditorSection } from './ProductEditorSection';

import css from './ProductEditorPanels.module.css';

//===================================================================

export const PRODUCT_EDITOR_CUSTOM_CATEGORY_OPTION = '__custom__';

//===================================================================

export type ProductEditorTab =
  | 'product-data'
  | 'characteristics'
  | 'full-description'
  | 'note-for-admin'
  | 'documents';

//===================================================================

// Hosts own the form, revisions, permissions, upload/download and navigation.
// The common fields are identical; the two wire contracts name their note differently.
export type ProductEditorFields = Omit<
  ProductRequestFormValues,
  'pharmacyComment'
>;

export type ProductEditorErrors = Omit<
  ProductRequestFormErrors,
  'pharmacyComment'
>;

//===================================================================

// Keep the field/value pair correlated without requiring identical host form types.
// Request and Product hosts each have their own note field, handled separately.
type ProductEditorFieldChange = {
  [TField in keyof ProductEditorFields]: [
    field: TField,
    value: ProductEditorFields[TField],
  ];
}[keyof ProductEditorFields];

//===================================================================

export type ProductEditorPanelsProps = Readonly<{
  variant: 'request' | 'product';
  productMode?: 'create' | 'edit-draft' | 'edit-published';
  activeEditorTab: ProductEditorTab;
  saveAction?: ReactNode;
  publicationReview?: ReactNode;
  values: ProductEditorFields;
  errors: ProductEditorErrors;
  note: string;
  noteError?: string;
  onNoteChange: (value: string) => void;
  validationMode: ProductRequestValidationMode | 'activation' | null;
  canEdit: boolean;
  isMutating: boolean;
  isFileProcessing: boolean;
  displayedImageSrc: string | null;
  productImage: BrowserUploadFile[];
  productImageError: string;
  onKeepAcceptedImage?: () => void;

  /** Hosts enforce required-media rules before a removal is persisted. */
  allowPhotoRemoval?: boolean;
  allowDocumentRemoval?: boolean;
  articleCheckStatus: 'idle' | 'checking' | 'available' | 'conflict' | 'error';
  articleFormatError: string;
  categoryOptions: SelectOption<string>[];
  selectedCategoryValue: string;
  additionalFiles: BrowserUploadFile[];
  additionalFilesError: string;
  onKeepAcceptedDocuments?: () => void;
  onDownloadFile?: (file: BrowserUploadFile) => Promise<string>;
  updateValue: (...change: ProductEditorFieldChange) => void;
  handleProductImageChange: (files: BrowserUploadFile[]) => Promise<void>;
  handleAdditionalFilesChange: (files: BrowserUploadFile[]) => Promise<void>;
  setAdditionalFilesError: (value: string) => void;
}>;

//===================================================================

export function ProductEditorPanels({
  variant,
  productMode = 'create',
  activeEditorTab,
  saveAction,
  publicationReview,
  values,
  errors,
  note,
  noteError,
  onNoteChange,
  validationMode,
  canEdit,
  isMutating,
  isFileProcessing,
  displayedImageSrc,
  productImage,
  productImageError,
  onKeepAcceptedImage,
  allowPhotoRemoval = true,
  allowDocumentRemoval = true,
  articleCheckStatus,
  articleFormatError,
  categoryOptions,
  selectedCategoryValue,
  additionalFiles,
  additionalFilesError,
  onKeepAcceptedDocuments,
  onDownloadFile,
  updateValue,
  handleProductImageChange,
  handleAdditionalFilesChange,
  setAdditionalFilesError,
}: ProductEditorPanelsProps) {
  const isRequest = variant === 'request';
  const fieldPrefix = isRequest ? 'product-request' : 'product';

  const fullValidation =
    validationMode === 'moderation' || validationMode === 'activation';

  const detailFieldsTouched = isRequest
    ? fullValidation
    : Boolean(validationMode);

  const fieldsDisabled = !canEdit || (!isRequest && isMutating);

  const categoryField = (
    <SelectField
      className={css.categoryField}
      id={`${fieldPrefix}-category`}
      label="Category"
      hint="Select a catalog category for this product or device"
      required
      reserveMessageSpace
      value={selectedCategoryValue}
      options={categoryOptions}
      disabled={fieldsDisabled}
      error={errors.categoryId ?? errors.categoryMode}
      onChange={(categoryValue) => {
        if (
          isRequest &&
          categoryValue === PRODUCT_EDITOR_CUSTOM_CATEGORY_OPTION
        ) {
          updateValue('categoryMode', 'custom');
          updateValue('categoryId', '');

          return;
        }

        updateValue('categoryMode', 'catalog');
        updateValue('categoryId', categoryValue);
        updateValue('customCategory', '');
      }}
    />
  );

  return (
    <>
      {activeEditorTab === 'product-data' ? (
        <ProductEditorSection titleId="product-data-title">
          <ProfileSectionHeader
            action={saveAction}
            title="Product data"
            titleId="product-data-title"
            description={
              isRequest
                ? 'Add the product name and details for Admin review. Only a valid name is required for saving a draft.'
                : productMode === 'edit-published'
                  ? 'Review or update the published product details. To remove an existing photo, choose a replacement before saving.'
                  : productMode === 'edit-draft'
                    ? 'Review or update the saved product draft. A valid name and unique article are required to save.'
                    : 'Add the global product name and details. A valid name and unique article are required to save a draft.'
            }
            icon={<Package size={21} aria-hidden="true" />}
          />

          {publicationReview}

          <div className={css.imageGrid}>
            <div className={css.imagePreview}>
              {displayedImageSrc ? (
                isRequest ? (
                  <img src={displayedImageSrc} alt="Selected product preview" />
                ) : (
                  // Private BFF images must bypass the Next image optimizer.
                  <ResponsivePhoto
                    src={displayedImageSrc}
                    alt="Selected product preview"
                    preset="panel"
                    unoptimized
                  />
                )
              ) : (
                <PharmacyPhotoPlaceholder
                  icon={PackageSearch}
                  title="No product photo yet"
                  description={
                    isRequest
                      ? 'No photo has been added to this product request.'
                      : 'No photo has been added to this product.'
                  }
                />
              )}
            </div>

            <div className={css.imageUploadSlot}>
              <DocumentUpload
                className={css.productImageUpload}
                id={`${fieldPrefix}-image`}
                name="productImage"
                label="Product image"
                value={productImage}
                error={productImageError || errors.productImage}
                onKeepAcceptedFiles={
                  productImageError ? onKeepAcceptedImage : undefined
                }
                isTouched={Boolean(
                  productImageError ||
                  (isRequest ? fullValidation : errors.productImage)
                )}
                required
                disabled={!canEdit || isMutating || isFileProcessing}
                readOnly={!isRequest && !canEdit}
                multiple={false}
                allowReplacement={!isRequest}
                allowRemove={allowPhotoRemoval}
                maxFiles={PRODUCT_REQUEST_IMAGE_RULES.maxFiles}
                accept={PRODUCT_REQUEST_IMAGE_ACCEPT}
                hint={`JPG, PNG or WebP up to ${isRequest ? 10 : 2} MB. Optimized versions are generated automatically.`}
                validateSelection={(files) => {
                  const file = files[0];

                  if (!file) return '';
                  if (!file.file) return validateProductRequestImageFile(file);
                  if (!isRequest) return validateProductRequestImageFile(file);

                  if (file.size > 10 * 1024 * 1024)
                    return 'Photo must be no larger than 10 MB.';

                  return PRODUCT_REQUEST_IMAGE_RULES.mimeTypes.some(
                    (mimeType) => mimeType === file.type
                  )
                    ? ''
                    : 'Upload JPG, PNG or WebP.';
                }}
                labels={{
                  dropzoneTitle: isFileProcessing
                    ? 'Preparing image preview...'
                    : 'Choose product image',

                  dropzoneText: 'Upload one clear product photo.',
                  removeAriaLabel: (fileName) => `Remove image ${fileName}`,
                }}
                onChange={(files) => void handleProductImageChange(files)}
              />
              {!isRequest &&
              productMode === 'edit-published' &&
              displayedImageSrc &&
              !productImage.length &&
              canEdit &&
              allowPhotoRemoval ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className={css.removeLegacyPhoto}
                  disabled={isMutating || isFileProcessing}
                  iconLeft={<Trash2 size={16} aria-hidden="true" />}
                  onClick={() => void handleProductImageChange([])}
                >
                  Remove photo
                </Button>
              ) : null}
            </div>
          </div>

          <div className={css.fieldGroups}>
            <div className={css.fieldGroup}>
              <div className={css.fieldsGrid}>
                <NameInput
                  id={`${fieldPrefix}-name`}
                  name="name"
                  label="Product name"
                  hint="Use the official name shown on the package"
                  placeholder="Enter product name"
                  value={values.name}
                  error={errors.name}
                  isTouched={Boolean(validationMode)}
                  maxLength={PRODUCT_REQUEST_LIMITS.nameMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'name',
                      normalizeProductRequestNameInput(event.target.value)
                    )
                  }
                />

                <NameInput
                  id={`${fieldPrefix}-article`}
                  name="article"
                  label="Product article"
                  required
                  hint={
                    articleCheckStatus === 'checking'
                      ? 'Checking article availability…'
                      : 'Uppercase English letters, numbers, . / _ -; no spaces'
                  }
                  placeholder="Enter product article"
                  value={values.article}
                  error={errors.article}
                  isTouched={
                    Boolean(validationMode) ||
                    Boolean(articleFormatError) ||
                    articleCheckStatus === 'conflict' ||
                    articleCheckStatus === 'error'
                  }
                  maxLength={PRODUCT_REQUEST_LIMITS.articleMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'article',
                      normalizeProductRequestArticleInput(event.target.value)
                    )
                  }
                />
              </div>
            </div>

            <div className={css.fieldGroup}>
              {isRequest ? (
                <div className={`${css.fieldsGrid} ${css.categoryFieldsGrid}`}>
                  {categoryField}

                  <NameInput
                    className={css.categoryField}
                    id={`${fieldPrefix}-custom-category`}
                    name="customCategory"
                    label="Other category"
                    hint={
                      isRequest
                        ? 'Enter the name that will be used in the global catalog'
                        : 'Proposed category. Select a catalog category before activation.'
                    }
                    placeholder="Enter category name"
                    value={values.customCategory}
                    error={errors.customCategory}
                    isTouched={
                      isRequest
                        ? values.categoryMode === 'custom' &&
                          Boolean(validationMode)
                        : Boolean(validationMode)
                    }
                    required={values.categoryMode === 'custom'}
                    maxLength={PRODUCT_REQUEST_LIMITS.customCategoryMax}
                    disabled={
                      fieldsDisabled || values.categoryMode !== 'custom'
                    }
                    autoComplete="off"
                    onChange={(event) =>
                      updateValue(
                        'customCategory',
                        normalizeProductRequestLatinInput(event.target.value)
                      )
                    }
                  />
                </div>
              ) : (
                categoryField
              )}
            </div>
          </div>
        </ProductEditorSection>
      ) : null}

      {activeEditorTab === 'characteristics' ? (
        <ProductEditorSection titleId="characteristics-title">
          <ProfileSectionHeader
            action={saveAction}
            title="Characteristics"
            titleId="characteristics-title"
            description={
              isRequest
                ? 'Review the main product properties supplied for this request.'
                : 'Enter the main properties of the global product.'
            }
            icon={<ClipboardList size={21} aria-hidden="true" />}
          />

          {publicationReview}

          <div className={css.fieldGroups}>
            <div className={css.fieldGroup}>
              <div className={css.fieldsGrid}>
                <NameInput
                  id={`${fieldPrefix}-brand`}
                  name="brand"
                  label="Brand"
                  required
                  placeholder="Enter brand"
                  value={values.brand}
                  error={errors.brand}
                  isTouched={detailFieldsTouched}
                  maxLength={PRODUCT_REQUEST_LIMITS.brandMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'brand',
                      normalizeProductRequestLatinInput(event.target.value)
                    )
                  }
                />

                <NameInput
                  id={`${fieldPrefix}-series`}
                  name="series"
                  label="Series / Line"
                  required
                  placeholder="Enter series or line"
                  value={values.series}
                  error={errors.series}
                  isTouched={detailFieldsTouched}
                  maxLength={PRODUCT_REQUEST_LIMITS.seriesMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'series',
                      normalizeProductRequestLatinInput(event.target.value)
                    )
                  }
                />
              </div>
            </div>

            <div className={css.fieldGroup}>
              <div className={css.fieldsGrid}>
                <NameInput
                  id={`${fieldPrefix}-manufacturer`}
                  name="manufacturer"
                  label="Manufacturer"
                  required
                  placeholder="Enter manufacturer"
                  value={values.manufacturer}
                  error={errors.manufacturer}
                  isTouched={detailFieldsTouched}
                  maxLength={PRODUCT_REQUEST_LIMITS.manufacturerMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'manufacturer',
                      normalizeProductRequestLatinInput(event.target.value)
                    )
                  }
                />

                <NameInput
                  id={`${fieldPrefix}-releaseForm`}
                  name="releaseForm"
                  required={false}
                  label="Release form"
                  placeholder="Example: tablets, capsules, cream"
                  value={values.releaseForm}
                  error={errors.releaseForm}
                  isTouched={detailFieldsTouched}
                  maxLength={PRODUCT_REQUEST_LIMITS.releaseFormMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'releaseForm',
                      normalizeProductRequestLatinInput(event.target.value)
                    )
                  }
                />
              </div>
            </div>

            <div className={css.fieldGroup}>
              <div className={css.stackedFields}>
                <NameInput
                  id={`${fieldPrefix}-activeIngredients`}
                  name="activeIngredients"
                  required={false}
                  label="Active ingredients"
                  placeholder="Enter active ingredients"
                  value={values.activeIngredients}
                  error={errors.activeIngredients}
                  isTouched={detailFieldsTouched}
                  maxLength={PRODUCT_REQUEST_LIMITS.activeIngredientsMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'activeIngredients',
                      normalizeProductRequestLatinInput(event.target.value)
                    )
                  }
                />

                <NameInput
                  id={`${fieldPrefix}-activeIngredientCount`}
                  name="activeIngredientCount"
                  required={false}
                  label="Active ingredient count"
                  placeholder="Example: Vitamin C: 500 mg, calcium: 55 mg"
                  value={values.activeIngredientCount}
                  error={errors.activeIngredientCount}
                  isTouched={detailFieldsTouched}
                  maxLength={PRODUCT_REQUEST_LIMITS.activeIngredientCountMax}
                  disabled={fieldsDisabled}
                  autoComplete="off"
                  onChange={(event) =>
                    updateValue(
                      'activeIngredientCount',
                      normalizeProductRequestLatinInput(event.target.value)
                    )
                  }
                />
              </div>
            </div>
          </div>
        </ProductEditorSection>
      ) : null}

      {activeEditorTab === 'full-description' ? (
        <ProductEditorSection titleId="description-title">
          <ProfileSectionHeader
            action={saveAction}
            title="About product"
            titleId="description-title"
            description="Describe this product in detail using the same editor as About pharmacy."
            icon={<FileText size={21} aria-hidden="true" />}
          />

          {publicationReview}

          <MarkdownTextarea
            id={`${fieldPrefix}-full-description`}
            name="fullDescription"
            expanded
            label="About product"
            placeholder="Describe the product, composition, use, package, and other important details."
            hint="At least 100 characters when filled. You can use simple formatting or type plain text."
            value={values.fullDescription}
            error={errors.fullDescription}
            isTouched={detailFieldsTouched}
            maxLength={PRODUCT_REQUEST_LIMITS.fullDescriptionMax}
            disabled={fieldsDisabled}
            onValueChange={(nextValue) =>
              updateValue('fullDescription', nextValue)
            }
          />
        </ProductEditorSection>
      ) : null}

      {isRequest && activeEditorTab === 'note-for-admin' ? (
        <ProductEditorSection titleId="admin-comment-title">
          <ProfileSectionHeader
            action={saveAction}
            title="Note for Admin"
            titleId="admin-comment-title"
            description={
              isRequest
                ? 'Use this optional field to explain something directly to Admin.'
                : 'Use this optional field for internal information visible to authorized Admin users.'
            }
            icon={<StickyNote size={21} aria-hidden="true" />}
          />

          <CommentInput
            id={
              isRequest
                ? `${fieldPrefix}-pharmacy-comment`
                : `${fieldPrefix}-note-for-admin`
            }
            name={isRequest ? 'pharmacyComment' : 'noteForAdmin'}
            className={css.noteField}
            label={isRequest ? 'Pharmacy note for Admin' : 'Note for Admin'}
            placeholder="Add an optional note for Admin."
            value={note}
            error={isRequest ? undefined : noteError}
            isTouched={!isRequest && Boolean(validationMode)}
            required={false}
            maxLength={PRODUCT_REQUEST_LIMITS.pharmacyCommentMax}
            disabled={fieldsDisabled}
            onChange={(event) => onNoteChange(event.target.value)}
          />
        </ProductEditorSection>
      ) : null}

      {activeEditorTab === 'documents' ? (
        <ProductEditorSection titleId="documents-title">
          <ProfileSectionHeader
            action={saveAction}
            title="Documents"
            titleId="documents-title"
            description={
              isRequest
                ? 'Attach at least one supporting document before sending the request for moderation. Drafts can be saved without documents.'
                : productMode === 'edit-published'
                  ? 'Review or replace supporting documents. Keep at least one document if the product already has saved documents.'
                  : 'Attach at least one supporting document before activating the product. New drafts can be saved without documents.'
            }
            icon={<Files size={21} aria-hidden="true" />}
          />

          <DocumentUpload
            id={`${fieldPrefix}-documents`}
            name="additionalFiles"
            label="Files and documents"
            required
            value={additionalFiles}
            error={additionalFilesError || errors.additionalFiles}
            onKeepAcceptedFiles={
              additionalFilesError ? onKeepAcceptedDocuments : undefined
            }
            isTouched={Boolean(additionalFilesError || errors.additionalFiles)}
            disabled={!canEdit || isMutating || isFileProcessing}
            readOnly={!isRequest && !canEdit}
            allowRemove={allowDocumentRemoval}
            maxFiles={PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles}
            accept={PRODUCT_REQUEST_ATTACHMENTS_ACCEPT}
            hint={`PDF, DOC, DOCX, JPG, PNG or WEBP. Up to ${PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles} files, ${PRODUCT_REQUEST_ATTACHMENT_MAX_SIZE_MB} MB each.`}
            validateSelection={(files) =>
              validateProductRequestAdditionalFiles(files)
            }
            confirmRemove
            labels={{
              dropzoneTitle: 'Upload supporting files',

              dropzoneText:
                'PDF, DOC, DOCX, JPG, PNG or WEBP. Up to 6 files, 10 MB each.',

              removeTitle: 'Remove additional file?',

              removeText: (fileName) =>
                isRequest
                  ? `The file “${fileName}” will be removed from this request after you confirm and save the draft.`
                  : `The file “${fileName}” will be removed from this product after you confirm and save the changes.`,

              removeConfirm: 'Remove file',
              removeCancel: 'Keep file',
            }}
            onSelectionError={setAdditionalFilesError}
            onDownloadFile={onDownloadFile}
            onChange={(files) => void handleAdditionalFilesChange(files)}
          />
        </ProductEditorSection>
      ) : null}
    </>
  );
}
