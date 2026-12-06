'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  FileText,
  Files,
  LogOut,
  Package,
  Save,
  Settings,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

import { useAuth } from '@e-pharmacy/auth/react';
import { isApiError } from '@e-pharmacy/api-client/transport';
import { PRODUCT_REQUEST_ERROR_CODES } from '@e-pharmacy/config/product-requests';
import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';
import { useUnsavedEditorNavigation } from '@e-pharmacy/hooks/dom';

import { CategoryIcon, type BrowserUploadFile } from '@e-pharmacy/ui/forms';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { Tabs, TabPanel, type TabItem } from '@e-pharmacy/ui/navigation';
import { Button } from '@e-pharmacy/ui/primitives';
import { ConfirmationModal, InfoTooltip } from '@e-pharmacy/ui/overlays';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';
import { useToast } from '@e-pharmacy/ui/feedback';
import { readFileAsDataUrl } from '@e-pharmacy/ui/media';

import {
  ProductEditorPanels,
  PRODUCT_EDITOR_CUSTOM_CATEGORY_OPTION,
  productEditorLayout,
  type ProductEditorTab,
} from '@e-pharmacy/ui/product-editor';

import {
  ADMIN_PRODUCT_INITIAL_VALUES,
  validateAdminProductForm,
  normalizeAdminProductDraft,
  type AdminProductFormValues,
} from '@e-pharmacy/validation/products';

import {
  toProductRequestFileMetadata,
  validateProductRequestAdditionalFiles,
  validateProductRequestImageFile,
} from '@e-pharmacy/validation/product-requests';

import {
  createAdminProductDraft,
  getAdminProductCategories,
  uploadAdminProductDocument,
} from '@/lib/api/browser/admin-products.api';

import {
  buildAdminProductsPath,
  DEFAULT_PRODUCT_FILTERS,
} from '@/lib/products/admin-products-paths';

import css from './AdminCreateProduct.module.css';

//===================================================================

const tabs: TabItem<ProductEditorTab>[] = [
  {
    value: 'product-data',
    label: 'Product data',
    icon: <Package size={17} aria-hidden="true" />,
  },
  {
    value: 'characteristics',
    label: 'Characteristics',
    icon: <ClipboardList size={17} aria-hidden="true" />,
  },
  {
    value: 'full-description',
    label: 'About product',
    icon: <FileText size={17} aria-hidden="true" />,
  },
  {
    value: 'note-for-admin',
    label: 'Note for Admin',
    icon: <StickyNote size={17} aria-hidden="true" />,
  },
  {
    value: 'documents',
    label: 'Documents',
    icon: <Files size={17} aria-hidden="true" />,
  },
];

//===================================================================

export function AdminCreateProduct() {
  const { user } = useAuth();

  return user?.id ? <AdminCreateProductEditor key={user.id} /> : null;
}

//===================================================================

function AdminCreateProductEditor() {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [tab, setTab] = useState<ProductEditorTab>('product-data');

  const [values, setValues] = useState<AdminProductFormValues>(
    ADMIN_PRODUCT_INITIAL_VALUES
  );

  const [image, setImage] = useState<BrowserUploadFile[]>([]);
  const [documents, setDocuments] = useState<BrowserUploadFile[]>([]);
  const [imageError, setImageError] = useState('');
  const [documentError, setDocumentError] = useState('');
  const [uploadFeedbackVersion, setUploadFeedbackVersion] = useState(0);

  const [conflictingArticle, setConflictingArticle] = useState<string | null>(
    null
  );

  const [saveError, setSaveError] = useState('');
  const [unknownOutcome, setUnknownOutcome] = useState(false);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [categoryAttempt, setCategoryAttempt] = useState(0);

  const [categoryResource, setCategoryResource] = useState<{
    attempt: number;
    categories: readonly ProductCategoryReference[] | null;
  } | null>(null);

  const fileOperation = useRef<AbortController | null>(null);
  const saveOperation = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void getAdminProductCategories({ signal: controller.signal })
      .then((categories) => {
        if (!controller.signal.aborted)
          setCategoryResource({ attempt: categoryAttempt, categories });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setCategoryResource({ attempt: categoryAttempt, categories: null });
      });

    return () => controller.abort();
  }, [categoryAttempt]);

  useEffect(
    () => () => {
      fileOperation.current?.abort();
      saveOperation.current?.abort();
    },
    []
  );

  const categories =
    categoryResource?.attempt === categoryAttempt
      ? categoryResource.categories
      : null;

  const categoriesLoading = categoryResource?.attempt !== categoryAttempt;

  const dirty =
    !saved &&
    (JSON.stringify(values) !== JSON.stringify(ADMIN_PRODUCT_INITIAL_VALUES) ||
      image.length > 0 ||
      documents.length > 0 ||
      processing ||
      saving);

  const { pendingPath, setPendingPath, allowNavigationRef } =
    useUnsavedEditorNavigation(dirty, pathname);

  const context = {
    hasProductImage: image.length > 0,
    productImage: image[0] ?? null,
    additionalFiles: documents,
  };

  const errors = validateAdminProductForm(values, 'draft', context);

  const articleConflict = Boolean(
    values.article && conflictingArticle === values.article
  );

  const canSave =
    Boolean(categories) &&
    !Object.values(errors).some(Boolean) &&
    !articleConflict &&
    !imageError &&
    !documentError &&
    !processing &&
    !saving &&
    !saved &&
    !unknownOutcome &&
    documents.every((file) => Boolean(file.documentId));

  const categoryOptions = [
    ...(categories ?? []).map((category) => ({
      value: category.id,
      label: category.name,

      content: (
        <span className={productEditorLayout.optionWithIcon}>
          <span className={productEditorLayout.optionIcon}>
            <CategoryIcon name={category.icon} size={16} />
          </span>
          {category.name}
        </span>
      ),
    })),
    {
      value: PRODUCT_EDITOR_CUSTOM_CATEGORY_OPTION,
      label: 'Other / custom category',

      content: (
        <span className={productEditorLayout.optionWithIcon}>
          <span className={productEditorLayout.optionIcon}>
            <Settings size={16} aria-hidden="true" />
          </span>
          Other / custom category
        </span>
      ),
    },
  ];

  function updateValue<TField extends keyof AdminProductFormValues>(
    field: TField,
    value: AdminProductFormValues[TField]
  ) {
    setValues((previous) => ({ ...previous, [field]: value }));

    if (field === 'article') setConflictingArticle(null);

    setSaveError('');
  }

  async function changeImage(files: BrowserUploadFile[]) {
    if (
      fileOperation.current ||
      saveOperation.current ||
      saved ||
      unknownOutcome
    )
      return;

    const selected = files[0];

    if (!selected) {
      if (image.length) setRemovePhoto(true);
      return;
    }

    const invalid = validateProductRequestImageFile(selected);

    if (invalid || !selected.file) {
      setImageError(invalid || 'Choose a local image file.');
      return;
    }

    const controller = new AbortController();

    fileOperation.current = controller;
    setProcessing(true);
    setImageError('');

    try {
      const metadata = toProductRequestFileMetadata(selected);

      const normalized = new File([selected.file], metadata.name, {
        type: metadata.type,
      });

      const dataUrl = await readFileAsDataUrl(normalized, controller.signal);
      const next = { ...metadata, id: selected.id, dataUrl };
      const error = validateProductRequestImageFile(next);

      if (controller.signal.aborted) return;
      if (error) setImageError(error);
      else setImage([next]);
    } catch {
      if (!controller.signal.aborted)
        setImageError('The selected image could not be read.');
    } finally {
      if (fileOperation.current === controller) {
        fileOperation.current = null;
        if (!controller.signal.aborted) setProcessing(false);
      }
    }
  }

  async function changeDocuments(files: BrowserUploadFile[]) {
    if (
      fileOperation.current ||
      saveOperation.current ||
      saved ||
      unknownOutcome
    )
      return;

    const error = validateProductRequestAdditionalFiles(files);

    if (error) {
      setDocumentError(error);
      return;
    }

    const controller = new AbortController();

    fileOperation.current = controller;
    setProcessing(true);
    setDocumentError('');

    // Keep the completed subset on partial failure. Staged files expire on the server.
    const completed = files.filter((file) => file.documentId);

    setDocuments(completed);

    try {
      for (const file of files) {
        if (controller.signal.aborted) return;
        if (file.documentId) continue;
        if (!file.file) throw new Error('Missing local document.');

        const metadata = toProductRequestFileMetadata(file);

        // FileReader uses the Blob MIME, which can be empty on some OSes.
        const normalized = new File([file.file], metadata.name, {
          type: metadata.type,
        });

        const dataUrl = await readFileAsDataUrl(normalized, controller.signal);

        const uploaded = await uploadAdminProductDocument(
          {
            name: metadata.name,
            type: metadata.type,
            size: metadata.size,
            dataUrl,
          },
          { signal: controller.signal }
        );

        if (controller.signal.aborted) return;

        completed.push({
          ...uploaded,
          id: uploaded.documentId,
          file: file.file,
        });

        setDocuments([...completed]);
      }
    } catch {
      if (!controller.signal.aborted)
        setDocumentError(
          'Some selected files could not be uploaded. Select the missing files again or keep only the accepted files.'
        );
    } finally {
      if (fileOperation.current === controller) {
        fileOperation.current = null;

        if (!controller.signal.aborted) setProcessing(false);
      }
    }
  }

  async function saveDraft() {
    if (!canSave || saveOperation.current || fileOperation.current) return;

    const controller = new AbortController();

    saveOperation.current = controller;
    setSaving(true);
    setSaveError('');

    try {
      const form = normalizeAdminProductDraft(values, {
        productImage: image[0]
          ? toProductRequestFileMetadata(image[0])
          : undefined,

        additionalFiles: documents.map((file) =>
          toProductRequestFileMetadata(file)
        ),
      });

      const result = await createAdminProductDraft(
        { form },
        { signal: controller.signal }
      );

      if (controller.signal.aborted) return;

      setSaved(true);
      allowNavigationRef.current = true;
      setPendingPath(null);
      toast.success('Product draft created successfully.');

      // Stage 15.12 will replace the filtered registry with the saved detail route.
      router.replace(
        buildAdminProductsPath({
          ...DEFAULT_PRODUCT_FILTERS,
          productId: result.id,
        })
      );
    } catch (error) {
      if (controller.signal.aborted) return;

      if (
        isApiError(error) &&
        error.backendCode === PRODUCT_REQUEST_ERROR_CODES.ARTICLE_CONFLICT
      ) {
        setConflictingArticle(values.article);
        setTab('product-data');
        setSaveError(
          'This article is already used by a catalog product or another active request.'
        );
      } else if (
        isApiError(error) &&
        error.httpStatus &&
        [400, 401, 403, 404, 409, 413, 422, 429].includes(error.httpStatus)
      ) {
        setSaveError(
          'The product draft could not be saved. Check the entered data and uploaded files, then try again.'
        );
      } else {
        // A lost POST response does not prove that a name-only draft was not created.
        setUnknownOutcome(true);
        setSaveError(
          'The result of saving is unknown. Check Products before creating another draft to avoid duplicates.'
        );
      }
    } finally {
      if (saveOperation.current === controller) {
        saveOperation.current = null;
        if (!controller.signal.aborted) setSaving(false);
      }
    }
  }

  return (
    <main
      className={productEditorLayout.page}
      aria-labelledby="create-product-title"
    >
      <section className={productEditorLayout.contentCard}>
        <PageHeader
          titleId="create-product-title"
          icon={<FilePlus2 size={23} aria-hidden="true" />}
          actionsLayout="responsive"
          title={
            <span className={productEditorLayout.titleWithTooltip}>
              Create product{' '}
              <InfoTooltip
                className={productEditorLayout.titleTooltip}
                label="How products are created"
                title="Creating a product"
                icon={<FilePlus2 size={20} aria-hidden="true" />}
                escapeOverflow
                preferTopLayer
                items={[
                  {
                    title: 'Save draft',
                    description:
                      'Enter a valid product name. Other fields are optional, but all entered data must be valid.',
                    icon: <Save size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Complete product details',
                    description:
                      'Before activation, add a photo, unique article, active catalog category, brand, series, manufacturer, description and at least one supporting document.',
                    icon: <CheckCircle2 size={17} aria-hidden="true" />,
                  },
                ]}
              />
            </span>
          }
          actions={
            <div className={productEditorLayout.headerActions}>
              <Button
                iconLeft={<Save size={17} aria-hidden="true" />}
                isLoading={saving}
                disabled={!canSave}
                onClick={() => void saveDraft()}
              >
                Save draft
              </Button>
            </div>
          }
        />
        {saveError ? (
          <p role="alert" className={css.saveError}>
            {saveError}
          </p>
        ) : null}
        {!processing &&
        !saving &&
        !saved &&
        !unknownOutcome &&
        (imageError || documentError) ? (
          <div className={css.uploadWarning}>
            <p role="alert">
              {[imageError, documentError].filter(Boolean).join(' ')}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setImageError('');
                setDocumentError('');
                setUploadFeedbackVersion((version) => version + 1);
              }}
            >
              Keep accepted files only
            </Button>
          </div>
        ) : null}
      </section>

      <section
        className={productEditorLayout.editorCard}
        aria-label="Product editor sections"
      >
        <Tabs
          idBase="admin-product-editor"
          items={tabs}
          activeValue={tab}
          ariaLabel="Product editor sections"
          mobileVisibleCount={1}
          tabletVisibleCount={3}
          onChange={setTab}
        />
        {categoriesLoading ? (
          <ProfileResourceState
            variant="loading"
            title="Loading product editor"
            description="Loading product categories…"
          />
        ) : !categories ? (
          <ProfileResourceState
            variant="error"
            title="Could not load product categories"
            description="Please try again."
            onRetry={() => setCategoryAttempt((previous) => previous + 1)}
          />
        ) : (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <form
              className={productEditorLayout.form}
              noValidate
              onSubmit={(event) => event.preventDefault()}
            >
              <ProductEditorPanels
                variant="product"
                key={uploadFeedbackVersion}
                activeEditorTab={tab}
                values={values}
                errors={
                  articleConflict
                    ? { ...errors, article: 'This article is already in use.' }
                    : errors
                }
                note={values.noteForAdmin}
                noteError={errors.noteForAdmin}
                onNoteChange={(value) => updateValue('noteForAdmin', value)}
                validationMode={dirty ? 'draft' : null}
                canEdit={!saved && !unknownOutcome}
                isMutating={saving}
                isFileProcessing={processing}
                displayedImageSrc={image[0]?.dataUrl ?? null}
                productImage={image}
                productImageError={imageError}
                articleCheckStatus={articleConflict ? 'conflict' : 'idle'}
                articleFormatError={errors.article ?? ''}
                categoryOptions={categoryOptions}
                selectedCategoryValue={
                  values.categoryMode === 'custom'
                    ? PRODUCT_EDITOR_CUSTOM_CATEGORY_OPTION
                    : values.categoryId
                }
                additionalFiles={documents}
                additionalFilesError={documentError}
                updateValue={updateValue}
                handleProductImageChange={changeImage}
                handleAdditionalFilesChange={changeDocuments}
                setAdditionalFilesError={setDocumentError}
              />
            </form>
          </TabPanel>
        )}
      </section>

      {pendingPath && !saving ? (
        <ConfirmationModal
          eyebrow="UNSAVED CHANGES"
          title="Leave product editor?"
          text="The changes you have made to this product have not been saved and will be lost."
          destructive
          confirmLabel="Leave page"
          cancelLabel="Keep editing"
          confirmIconLeft={<LogOut size={17} aria-hidden="true" />}
          cancelIconLeft={<X size={17} aria-hidden="true" />}
          onCancel={() => setPendingPath(null)}
          onConfirm={() => {
            fileOperation.current?.abort();
            setPendingPath(null);
            allowNavigationRef.current = true;
            router.push(pendingPath);
          }}
        />
      ) : null}

      {removePhoto ? (
        <ConfirmationModal
          eyebrow="PHOTO"
          title="Remove photo?"
          text="This photo will be removed. Are you sure?"
          destructive
          confirmLabel="Remove photo"
          cancelLabel="Keep photo"
          confirmIconLeft={<Trash2 size={17} aria-hidden="true" />}
          cancelIconLeft={<X size={17} aria-hidden="true" />}
          onCancel={() => setRemovePhoto(false)}
          onConfirm={() => {
            setImage([]);
            setImageError('');
            setRemovePhoto(false);
          }}
        />
      ) : null}
    </main>
  );
}
