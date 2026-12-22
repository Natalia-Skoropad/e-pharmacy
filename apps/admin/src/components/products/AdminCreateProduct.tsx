'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  CheckCircle2,
  ChartNoAxesCombined,
  Building2,
  ClipboardList,
  FileText,
  Files,
  LogOut,
  Package,
  PackageSearch,
  History,
  Info,
  MessageSquareText,
  Save,
  Trash2,
  Users,
  Star,
  X,
} from 'lucide-react';

import { useAuth } from '@e-pharmacy/auth/react';
import { useUnsavedEditorNavigation } from '@e-pharmacy/hooks/dom';
import { isApiError } from '@e-pharmacy/api-client/transport';
import { PRODUCT_REQUEST_ERROR_CODES } from '@e-pharmacy/config/product-requests';

import type {
  AdminProductDetail,
  ProductPublicationField,
} from '@e-pharmacy/types/products';

import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

import { CategoryIcon, type BrowserUploadFile } from '@e-pharmacy/ui/forms';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { RatingSummary } from '@e-pharmacy/ui/data-display';
import { Button } from '@e-pharmacy/ui/primitives';
import { ConfirmationModal, InfoTooltip } from '@e-pharmacy/ui/overlays';
import { useToast } from '@e-pharmacy/ui/feedback';
import { readFileAsDataUrl } from '@e-pharmacy/ui/media';

import {
  LinkButton,
  Tabs,
  TabPanel,
  type TabItem,
} from '@e-pharmacy/ui/navigation';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  ProductEditorPanels,
  ProductEditorSection,
  productEditorLayout,
  type ProductEditorTab,
} from '@e-pharmacy/ui/product-editor';

import {
  ADMIN_PRODUCT_INITIAL_VALUES,
  validateAdminProductForm,
  normalizeAdminProductDraft,
  type AdminProductFormValues,
} from '@e-pharmacy/validation/products';

import { parseActivityUrl } from '@e-pharmacy/validation/audit';

import {
  toProductRequestFileMetadata,
  validateProductRequestAdditionalFiles,
  validateProductRequestImageFile,
} from '@e-pharmacy/validation/product-requests';

import {
  createAdminProductDraft,
  getAdminProductCategories,
  getAdminProductSource,
  uploadAdminProductDocument,
  updateAdminProduct,
  updateAdminProductStatus,
  deleteAdminProductDraft,
} from '@/lib/api/browser/admin-products.api';

import { getAdminProductRequestDetail } from '@/lib/api/browser/admin-product-requests.api';
import { productCommentsApi } from '@/lib/api/browser/admin-product-resources.api';

import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';
import { requestTabPath } from '@/lib/product-requests/admin-product-request-detail';

import {
  buildAdminProductDetailPath,
  resolveAdminProductDetailRoute,
  isAdminProductSameTabPath,
  type ProductDetailTab,
} from '@/lib/products/admin-products-paths';

import {
  productEditorValues,
  publishedEditorValues,
  mergeProductEditorChanges,
  productUpdateForm,
  validateProductEdit,
  productSourceValues,
  productSourceCreatePayload,
  sourceDocumentIndex,
} from '@/lib/products/admin-product-editor';

import {
  getProductStatusActions,
  type ProductStatusAction,
} from '@/lib/products/admin-product-status';

import { getAdminProductDisplayImage } from '@/lib/products/admin-product-image';

import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';
import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';
import { ADMIN_ROUTES } from '@/lib/routes';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { ActivityHistory } from '@/components/activity/ActivityHistory';
import { PharmacyCommentsTab } from '@/components/pharmacies/PharmacyDetailsPageContent/PharmacyCommentsTab';
import { AdminOrdersPageContent } from '@/components/orders/AdminOrdersPageContent/AdminOrdersPageContent';

import { AdminProductOverview } from './AdminProductOverview';
import { AdminProductStatusActions } from './AdminProductStatusActions';
import { AdminProductPublicationReview } from './AdminProductPublicationReview';

import {
  AdminProductStatisticsTab,
  canViewAdminProductStatistics,
} from './AdminProductStatisticsTab';

import {
  AdminProductPharmaciesTab,
  canViewAdminProductPharmacies,
} from './AdminProductPharmaciesTab';

import {
  AdminProductClientsTab,
  canViewAdminProductClients,
} from './AdminProductClientsTab';

import css from './AdminCreateProduct.module.css';

//===================================================================

const tabs: TabItem<Exclude<ProductEditorTab, 'note-for-admin'>>[] = [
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
    value: 'documents',
    label: 'Documents',
    icon: <Files size={17} aria-hidden="true" />,
  },
];

//===================================================================

function productEditorTabs(
  isDetail: boolean,
  mayViewActivity: boolean,
  mayViewStatistics: boolean,
  mayViewPharmacies: boolean,
  mayViewClients: boolean,
  mayViewOrders: boolean
): TabItem<ProductDetailTab>[] {
  if (!isDetail) return tabs;

  return [
    {
      value: 'details',
      label: 'Details',
      icon: <PackageSearch size={17} aria-hidden="true" />,
    },

    ...tabs,

    ...(mayViewStatistics
      ? [
          {
            value: 'statistics' as const,
            label: 'Statistics',
            icon: <ChartNoAxesCombined size={17} aria-hidden="true" />,
          },
        ]
      : []),

    ...(mayViewPharmacies
      ? [
          {
            value: 'pharmacies' as const,
            label: 'Pharmacies',
            icon: <Building2 size={17} aria-hidden="true" />,
          },
        ]
      : []),

    ...(mayViewClients
      ? [
          {
            value: 'clients' as const,
            label: 'Clients',
            icon: <Users size={17} aria-hidden="true" />,
          },
        ]
      : []),

    ...(mayViewOrders
      ? [
          {
            value: 'related-orders' as const,
            label: 'Related orders',
            icon: <ClipboardList size={17} aria-hidden="true" />,
          },
        ]
      : []),
    {
      value: 'reviews',
      label: 'Reviews',
      icon: <Star size={17} aria-hidden="true" />,
    },
    {
      value: 'comments',
      label: 'Comments',
      icon: <MessageSquareText size={17} aria-hidden="true" />,
    },

    ...(mayViewActivity
      ? [
          {
            value: 'activity' as const,
            label: 'Activity history',
            icon: <History size={17} aria-hidden="true" />,
          },
        ]
      : []),
  ];
}

//===============================================================

const productSections = {
  details: {
    title: 'Product details',
    description: 'Review the saved product and its current status.',
    icon: PackageSearch,
    loadingTitle: 'Loading product details',
    loadingDescription: 'The product overview is being loaded.',
  },

  'product-data': {
    title: 'Product data',
    description: 'Review or update the saved product details.',
    icon: Package,
    loadingTitle: 'Loading product data',
    loadingDescription: 'The saved product data is being loaded.',
  },

  characteristics: {
    title: 'Characteristics',
    description: 'Enter the main properties of the global product.',
    icon: ClipboardList,
    loadingTitle: 'Loading characteristics',
    loadingDescription: 'The product characteristics are being loaded.',
  },

  'full-description': {
    title: 'About product',
    description:
      'Describe this product in detail using the same editor as About pharmacy.',
    icon: FileText,
    loadingTitle: 'Loading product description',
    loadingDescription: 'The product description is being loaded.',
  },

  documents: {
    title: 'Documents',
    description: 'Review the supporting documents for this product.',
    icon: Files,
    loadingTitle: 'Loading documents',
    loadingDescription: 'The supporting documents are being loaded.',
  },

  statistics: {
    title: 'Product statistics',
    description: 'Review successful sales across the system.',
    icon: ChartNoAxesCombined,
    loadingTitle: 'Loading product sales',
    loadingDescription: 'The product sales statistics are being loaded.',
  },

  pharmacies: {
    title: 'Product pharmacies',
    description: 'Review pharmacies carrying this product.',
    icon: Building2,
    loadingTitle: 'Loading product pharmacies',
    loadingDescription: 'The product pharmacies are being loaded.',
  },

  clients: {
    title: 'Clients',
    description: 'Review clients who successfully purchased this product.',
    icon: Users,
    loadingTitle: 'Loading product',
    loadingDescription: 'The product is being loaded.',
  },

  'related-orders': {
    title: 'Related orders',
    description: 'Review orders containing this product.',
    icon: ClipboardList,
    loadingTitle: 'Loading product',
    loadingDescription: 'The product is being loaded.',
  },

  reviews: {
    title: 'Reviews',

    description:
      'Product reviews will be available after the Reviews section is implemented.',

    icon: Star,
    loadingTitle: 'Loading product',
    loadingDescription: 'The product is being loaded.',
  },

  comments: {
    title: 'Comments',
    description: 'Private working notes visible to authorized Admin employees.',
    icon: MessageSquareText,
    loadingTitle: 'Loading comments',
    loadingDescription: 'The private product notes are being loaded.',
  },

  activity: {
    title: 'Activity history',
    description: 'Review the recorded changes to this product.',
    icon: History,
    loadingTitle: 'Loading activity history',
    loadingDescription: 'The product history is being loaded.',
  },
} satisfies Record<
  ProductDetailTab,
  {
    title: string;
    description: string;
    icon: typeof Package;
    loadingTitle: string;
    loadingDescription: string;
  }
>;

//===============================================================

function ProductSectionState({
  tab,
  error,
  onRetry,
}: Readonly<{
  tab: ProductDetailTab;
  error?: { title: string; description: string };
  onRetry?: () => void;
}>) {
  const section = productSections[tab];
  const Icon = section.icon;

  return (
    <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
      <ProductEditorSection titleId="product-resource-title">
        <ProfileSectionHeader
          title={section.title}
          titleId="product-resource-title"
          description={section.description}
          icon={
            <Icon size={tab === 'statistics' ? 23 : 21} aria-hidden="true" />
          }
        />

        <ProfileResourceState
          variant={error ? 'error' : 'loading'}
          title={error?.title ?? section.loadingTitle}
          description={error?.description ?? section.loadingDescription}
          retryLabel="Try again"
          sideActionOnDesktop={Boolean(error)}
          onRetry={onRetry}
        />
      </ProductEditorSection>
    </TabPanel>
  );
}

//===============================================================

// The initial detail request must not hide the page header or its tabs.
// The active tab follows the same canonical URL as the hydrated editor.
function ProductActivityPanel({
  productId,
  pathname,
}: Readonly<{ productId: string; pathname: string }>) {
  return (
    <TabPanel
      idBase="admin-product-editor"
      value="activity"
      activeValue="activity"
    >
      <ProductEditorSection titleId="product-activity-title">
        <ProfileSectionHeader
          title="Activity history"
          titleId="product-activity-title"
          description="Review the recorded changes to this product."
          icon={<History size={21} aria-hidden="true" />}
        />

        <ActivityHistory
          scopeProductId={productId}
          initialState={parseActivityUrl(pathname.split('/').slice(5), {
            cabinet: 'Admin',
            productScoped: true,
          })}
        />
      </ProductEditorSection>
    </TabPanel>
  );
}

//===============================================================

export function AdminProductDetailLoading({
  productId,
  initialTab,
  mayViewActivity,
  error,
  onRetry,
}: Readonly<{
  productId: string;
  initialTab: ProductDetailTab;
  mayViewActivity: boolean;
  error?: string;
  onRetry?: () => void;
}>) {
  const pathname = usePathname();
  const { access } = useAdminAuthorization();
  const mayViewStatistics = canViewAdminProductStatistics(access);
  const mayViewPharmacies = canViewAdminProductPharmacies(access);
  const mayViewClients = canViewAdminProductClients(access);

  const mayViewOrders =
    canAdmin(access, ADMIN_PERMISSIONS.products.view) &&
    canAdmin(access, ADMIN_PERMISSIONS.orders.view);

  const tab =
    resolveAdminProductDetailRoute(pathname.split('/').slice(3))?.tab ??
    initialTab;

  return (
    <main
      className={productEditorLayout.page}
      aria-labelledby="create-product-title"
    >
      <section className={productEditorLayout.contentCard}>
        <PageHeader
          title="Product"
          titleId="create-product-title"
          icon={<PackageSearch size={23} aria-hidden="true" />}
          className={productEditorLayout.detailHeader}
          actionsLayout="responsive"
          titleDetails={
            !error ? (
              <RatingSummary
                className={css.titleRating}
                isLoading
                rating={null}
                reviewsCount={0}
              />
            ) : undefined
          }
        />
      </section>

      <section
        className={productEditorLayout.editorCard}
        aria-label="Product editor sections"
      >
        <Tabs<ProductDetailTab>
          idBase="admin-product-editor"
          items={productEditorTabs(
            true,
            mayViewActivity,
            mayViewStatistics,
            mayViewPharmacies,
            mayViewClients,
            mayViewOrders
          )}
          activeValue={tab}
          ariaLabel="Product editor sections"
          mobileVisibleCount={1}
          tabletVisibleCount={3}
          onChange={(value) => {
            if (value !== tab)
              window.history.pushState(
                null,
                '',
                buildAdminProductDetailPath(productId, value)
              );
          }}
        />

        <ProductSectionState
          tab={tab}
          error={
            error
              ? { title: error, description: 'Check your access or try again.' }
              : undefined
          }
          onRetry={onRetry}
        />
      </section>
    </main>
  );
}

//===============================================================

export function AdminCreateProduct({
  sourceRequestId,
}: Readonly<{ sourceRequestId?: string }> = {}) {
  const { user } = useAuth();

  if (!user?.id) return null;

  return sourceRequestId ? (
    <ProductSourceResource
      key={`${user.id}:${sourceRequestId}`}
      requestId={sourceRequestId}
    />
  ) : (
    <AdminProductEditor key={user.id} />
  );
}

//===================================================================

function ProductSourceResource({ requestId }: Readonly<{ requestId: string }>) {
  const [attempt, setAttempt] = useState(0);

  const [resource, setResource] = useState<{
    attempt: number;
    source?: Awaited<ReturnType<typeof getAdminProductSource>>;
    error?: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void getAdminProductSource(requestId, { signal: controller.signal })
      .then((source) => {
        if (!controller.signal.aborted) setResource({ attempt, source });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResource({
            attempt,
            error:
              'The source request could not be loaded or is no longer awaiting moderation.',
          });
      });

    return () => controller.abort();
  }, [requestId, attempt]);

  const current = resource?.attempt === attempt ? resource : null;
  const source = current?.source;

  if (!current)
    return <AdminProductEditor key={`${requestId}:loading`} sourceLoading />;

  if (source && !source.existingProduct && !source.request.sourceDraftLocked)
    return (
      <AdminProductEditor
        key={`${requestId}:${source.request.updatedAt}`}
        source={source.request}
      />
    );

  return (
    <main className={productEditorLayout.page}>
      <section className={productEditorLayout.contentCard}>
        <PageHeader
          title="Create product from request"
          icon={<PackageSearch size={23} aria-hidden="true" />}
        />
        {source?.existingProduct ? (
          <>
            <p>
              {source.existingProduct.linked
                ? 'A related product already exists for this request.'
                : 'A catalog product already uses the source article. No product will be created or linked automatically.'}
            </p>

            <LinkButton
              href={buildAdminProductDetailPath(source.existingProduct.id)}
            >
              Open product
            </LinkButton>

            <LinkButton
              href={requestTabPath(requestId, 'details')}
              variant="secondary"
            >
              Back to product request
            </LinkButton>
          </>
        ) : (
          <ProfileResourceState
            variant="error"
            title="Source request unavailable"
            description={
              current.error ??
              'The source request is locked. Reload the latest data.'
            }
            retryLabel="Try again"
            onRetry={() => setAttempt((value) => value + 1)}
          />
        )}
      </section>
    </main>
  );
}

//===================================================================

export function AdminProductEditor({
  detail,
  source,
  sourceLoading = false,
  initialTab = 'product-data',
  canEdit = true,
  canDelete = false,
  mayViewActivity = false,
  onReload,
  reloadState,
  resourceProductId,
  resourceCanManage = false,
  resourceError,
}: Readonly<{
  detail?: AdminProductDetail;
  source?: Awaited<ReturnType<typeof getAdminProductSource>>['request'];
  sourceLoading?: boolean;
  initialTab?: ProductDetailTab;
  canEdit?: boolean;
  canDelete?: boolean;
  mayViewActivity?: boolean;
  onReload?: () => void;
  reloadState?: 'loading' | 'error';
  resourceProductId?: string;
  resourceCanManage?: boolean;
  resourceError?: string;
}> = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { access } = useAdminAuthorization();
  const mayViewStatistics = canViewAdminProductStatistics(access);
  const mayViewPharmacies = canViewAdminProductPharmacies(access);
  const mayViewClients = canViewAdminProductClients(access);

  const mayViewOrders =
    canAdmin(access, ADMIN_PERMISSIONS.products.view) &&
    canAdmin(access, ADMIN_PERMISSIONS.orders.view);

  const [createTab, setCreateTab] =
    useState<Exclude<ProductEditorTab, 'note-for-admin'>>('product-data');

  const productId = detail?.id ?? resourceProductId;

  const tab: ProductDetailTab = productId
    ? (resolveAdminProductDetailRoute(pathname.split('/').slice(3))?.tab ??
      initialTab)
    : createTab;

  const originalValues = detail
    ? publishedEditorValues(detail)
    : source
      ? productSourceValues(source.values)
      : ADMIN_PRODUCT_INITIAL_VALUES;

  const [values, setValues] = useState<AdminProductFormValues>(originalValues);

  const editorPhoto = detail?.publishedValues
    ? detail.publishedValues.productImage
    : detail?.productImage;

  const [image, setImage] = useState<BrowserUploadFile[]>(() =>
    editorPhoto
      ? [
          {
            name: editorPhoto.name,
            type: editorPhoto.type,
            size: editorPhoto.size,
            id: 'saved-photo',
          },
        ]
      : source?.image
        ? [
            {
              id: 'source-photo',
              name: source.image.name,
              type: source.image.type,
              size: source.image.size,
            },
          ]
        : []
  );

  const [documents, setDocuments] = useState<BrowserUploadFile[]>(
    () =>
      detail?.additionalFiles.map((file) => ({
        ...file,
        id: file.documentId,
      })) ??
      source?.files.map((file, index) => ({
        id: `source-document-${index}`,
        name: file.name,
        type: file.type,
        size: file.size,
      })) ??
      []
  );

  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const published = Boolean(detail && detail.status !== 'new');

  const existingPhoto = detail
    ? getAdminProductDisplayImage(detail)
    : (getProductRequestImageSrc(
        source?.image?.dataUrl ?? source?.productImageUrl
      ) ?? null);

  const sourceFileCount = source?.files.length ?? 0;

  const getSourceIndex = (file: BrowserUploadFile) =>
    sourceDocumentIndex(file.id, sourceFileCount);

  const allowPhotoRemoval = true;

  const documentsChanged =
    JSON.stringify(documents.map((file) => file.id)) !==
    JSON.stringify(
      detail?.additionalFiles.map((file) => file.documentId) ??
        source?.files.map((_, index) => `source-document-${index}`) ??
        []
    );

  const photoChanged = Boolean(image[0]?.dataUrl) || photoRemoved;

  const changed =
    !resourceProductId &&
    (JSON.stringify(values) !== JSON.stringify(originalValues) ||
      photoChanged ||
      documentsChanged);

  const isInternalPath = (destination: string) =>
    isAdminProductSameTabPath(productId, tab, destination);

  useEffect(() => {
    if (detail)
      dispatchAdminBreadcrumbLabel(detail.publishedValues?.name ?? detail.name);
  }, [detail, pathname]);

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
  const [statusBusy, setStatusBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [categoryAttempt, setCategoryAttempt] = useState(0);

  const [categoryResource, setCategoryResource] = useState<{
    attempt: number;
    categories: readonly ProductCategoryReference[] | null;
  } | null>(null);

  const fileOperation = useRef<AbortController | null>(null);
  const saveOperation = useRef<AbortController | null>(null);

  useEffect(() => {
    if (resourceProductId || sourceLoading) return;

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
  }, [categoryAttempt, resourceProductId, sourceLoading]);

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
  const dirty = !saved && (changed || processing || saving || statusBusy);

  const { pendingPath, setPendingPath, allowNavigationRef } =
    useUnsavedEditorNavigation(dirty, pathname, isInternalPath);

  const setTab = (value: ProductDetailTab) => {
    if (value === tab || sourceLoading) return;

    if (productId) {
      if (saving || statusBusy || saved || (reloadState && !resourceProductId))
        return;

      const destination = buildAdminProductDetailPath(productId, value);

      if (dirty) {
        setPendingPath(destination);
        return;
      }

      router.push(destination, { scroll: false });
    } else {
      const createTabItem = tabs.find((item) => item.value === value);

      if (createTabItem) setCreateTab(createTabItem.value);
    }
  };

  const context = {
    hasProductImage:
      image.length > 0 || Boolean(existingPhoto && !photoRemoved),

    productImage: image[0]?.dataUrl || !published ? (image[0] ?? null) : null,
    storedProductImage: image[0]?.id === 'saved-photo',
    additionalFiles: source ? undefined : documents,
  };

  const workingValues = detail
    ? mergeProductEditorChanges(values, originalValues, detail)
    : values;

  const errors = detail
    ? validateProductEdit(workingValues, detail, context)
    : validateAdminProductForm(values, 'draft', context);

  if (
    published &&
    photoRemoved &&
    (detail?.productImage ||
      detail?.imageUrl ||
      detail?.publishedValues?.imageUrl)
  )
    errors.productImage = 'Choose a replacement photo before saving changes.';

  if (source) {
    const fileError = validateProductRequestAdditionalFiles(documents);

    if (fileError) errors.additionalFiles = fileError;
  }

  if (
    workingValues.categoryId &&
    categories &&
    !categories.some((category) => category.id === workingValues.categoryId) &&
    (!published || workingValues.categoryId !== detail?.categoryId)
  )
    errors.categoryId = 'Choose an active catalog category.';

  const articleConflict = Boolean(
    workingValues.article && conflictingArticle === workingValues.article
  );

  const canSave =
    !sourceLoading &&
    canEdit &&
    (!detail || changed) &&
    !refreshRequired &&
    Boolean(categories) &&
    !Object.values(errors).some(Boolean) &&
    !articleConflict &&
    !imageError &&
    !documentError &&
    !processing &&
    !saving &&
    !statusBusy &&
    !saved &&
    !unknownOutcome &&
    documents.every(
      (file) => Boolean(file.documentId) || getSourceIndex(file) !== undefined
    );

  const availableCategories = categories ?? [];

  const savedCategory = detail?.publishedValues
    ? detail.publishedValues.category
    : (detail?.category ?? source?.category);

  const displayCategories =
    savedCategory &&
    !availableCategories.some((category) => category.id === savedCategory.id)
      ? [...availableCategories, savedCategory]
      : availableCategories;

  const categoryOptions = [
    ...displayCategories.map((category) => ({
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

    ...(originalValues.categoryId &&
    !displayCategories.some(
      (category) => category.id === originalValues.categoryId
    )
      ? [
          {
            value: originalValues.categoryId,
            label: `Unavailable category (${originalValues.categoryId})`,
          },
        ]
      : []),
  ];

  function updateValue<TField extends keyof AdminProductFormValues>(
    field: TField,
    value: AdminProductFormValues[TField]
  ) {
    if (
      !canEdit ||
      refreshRequired ||
      saveOperation.current ||
      saved ||
      unknownOutcome
    )
      return;

    setValues((previous) => ({ ...previous, [field]: value }));

    if (field === 'article') setConflictingArticle(null);

    setSaveError('');
  }

  async function changeImage(files: BrowserUploadFile[]) {
    if (
      !canEdit ||
      refreshRequired ||
      fileOperation.current ||
      saveOperation.current ||
      saved ||
      unknownOutcome
    )
      return;

    const selected = files[0];

    if (!selected) {
      if (allowPhotoRemoval && (image.length || existingPhoto))
        setRemovePhoto(true);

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
      else {
        setImage([next]);
        setPhotoRemoved(false);
      }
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
      !canEdit ||
      refreshRequired ||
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
    const completed = files.filter(
      (file) => file.documentId || getSourceIndex(file) !== undefined
    );

    setDocuments([...completed]);

    try {
      for (const file of files) {
        if (controller.signal.aborted) return;
        if (file.documentId || getSourceIndex(file) !== undefined) continue;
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

  // Deleting a draft discards its unsaved fields and files. Only pending
  // operations or an uncertain saved revision prevent a destructive request.
  const deleteUnavailable =
    reloadState || refreshRequired || unknownOutcome || saved
      ? 'Reload saved product data before continuing.'
      : processing || saving || statusBusy
        ? 'Wait for the current operation to finish.'
        : '';

  const statusUnavailable =
    deleteUnavailable ||
    (changed
      ? 'Save or discard unsaved changes before managing the product status.'
      : imageError || documentError
        ? 'Resolve the file errors before managing the product status.'
        : '');

  async function runStatusAction(action: ProductStatusAction, reason: string) {
    if (!detail || saveOperation.current || fileOperation.current || !onReload)
      return;

    const choice = getProductStatusActions(
      detail,
      canEdit,
      canDelete,
      statusUnavailable,
      deleteUnavailable
    ).find((item) => item.action === action);

    if (
      !choice ||
      choice.problems.length ||
      (action === 'deactivate' &&
        (!reason.trim() || reason.trim().length > 1000))
    )
      return;

    const controller = new AbortController();

    saveOperation.current = controller;
    setStatusBusy(true);
    setSaveError('');

    try {
      if (action === 'delete')
        await deleteAdminProductDraft(detail.id, detail.updatedAt, {
          signal: controller.signal,
        });
      else
        await updateAdminProductStatus(
          detail.id,
          {
            action,
            expectedRevision: detail.updatedAt,
            ...(action === 'deactivate' ? { reason: reason.trim() } : {}),
          },
          { signal: controller.signal }
        );

      if (controller.signal.aborted) return;

      setSaved(true);
      allowNavigationRef.current = true;
      setPendingPath(null);

      toast.success(
        action === 'delete'
          ? 'Product deleted successfully.'
          : action === 'publish'
            ? 'Product changes published successfully.'
            : 'Product status updated successfully.'
      );

      if (action === 'delete') router.replace(ADMIN_ROUTES.PRODUCTS);
      else onReload();
    } catch (error) {
      if (controller.signal.aborted) return;

      setRefreshRequired(true);

      const knownFailure =
        isApiError(error) &&
        [400, 401, 403, 404, 409, 422, 429].includes(error.httpStatus ?? 0);

      setSaveError(
        knownFailure && isApiError(error)
          ? `${error.message} Reload saved data before trying again.`
          : 'The result of the operation is unknown. Reload the product before trying again.'
      );

      toast.error('Could not confirm the product operation.');
    } finally {
      if (saveOperation.current === controller) {
        saveOperation.current = null;

        if (!controller.signal.aborted) setStatusBusy(false);
      }
    }
  }

  async function discardPublicationChange(field: ProductPublicationField) {
    if (
      !detail ||
      !onReload ||
      !canEdit ||
      dirty ||
      refreshRequired ||
      unknownOutcome ||
      saved ||
      saveOperation.current ||
      fileOperation.current
    )
      return;

    const controller = new AbortController();

    saveOperation.current = controller;
    setStatusBusy(true);
    setSaveError('');

    try {
      await updateAdminProduct(
        detail.id,
        {
          form: productUpdateForm(productEditorValues(detail), detail, {}),
          expectedRevision: detail.updatedAt,
          discardPublicationField: field,
        },
        { signal: controller.signal }
      );

      if (controller.signal.aborted) return;

      setSaved(true);
      setPendingPath(null);
      allowNavigationRef.current = true;
      toast.success('Saved changes removed successfully.');
      onReload();
    } catch (error) {
      if (controller.signal.aborted) return;

      setRefreshRequired(true);

      setSaveError(
        isApiError(error)
          ? error.message
          : 'Could not confirm removal. Reload saved data before continuing.'
      );

      toast.error('Could not confirm removal of saved changes.');
    } finally {
      if (saveOperation.current === controller) {
        saveOperation.current = null;

        if (!controller.signal.aborted) setStatusBusy(false);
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
      const files = {
        productImage: image[0]?.dataUrl
          ? toProductRequestFileMetadata(image[0])
          : undefined,

        additionalFiles:
          !detail || documentsChanged
            ? documents
                .filter((file) => getSourceIndex(file) === undefined)
                .map((file) => toProductRequestFileMetadata(file))
            : undefined,
      };

      const form = detail
        ? productUpdateForm(workingValues, detail, files)
        : normalizeAdminProductDraft(values, files);

      const result = detail
        ? await updateAdminProduct(
            detail.id,
            {
              form,
              expectedRevision: detail.updatedAt,
              removePhoto: photoRemoved,
            },
            { signal: controller.signal }
          )
        : await createAdminProductDraft(
            source
              ? productSourceCreatePayload(
                  form,
                  source,
                  documents.map((file) => file.id),
                  Boolean(image[0]?.id === 'source-photo' && !photoRemoved)
                )
              : { form },
            { signal: controller.signal }
          );

      if (controller.signal.aborted) return;

      setSaved(true);
      allowNavigationRef.current = true;
      setPendingPath(null);

      toast.success(
        detail
          ? 'Product changes saved successfully.'
          : 'Product draft created successfully.'
      );

      if (detail) onReload?.();
      else router.replace(buildAdminProductDetailPath(result.id));
    } catch (error) {
      if (controller.signal.aborted) return;

      if (
        isApiError(error) &&
        error.backendCode === PRODUCT_REQUEST_ERROR_CODES.ARTICLE_CONFLICT
      ) {
        setConflictingArticle(workingValues.article);

        if (!detail) setCreateTab('product-data');

        setSaveError(
          'This article is already used by a catalog product or another active request.'
        );
      } else if (
        source &&
        isApiError(error) &&
        [403, 404, 409].includes(error.httpStatus ?? 0)
      ) {
        setRefreshRequired(true);

        setSaveError(
          'The source request, permissions or article conflict has changed. Return to the request and reopen the editor.'
        );
      } else if (
        detail &&
        isApiError(error) &&
        [403, 404, 409].includes(error.httpStatus ?? 0)
      ) {
        setRefreshRequired(true);

        setSaveError(
          'The product or its permissions have changed. Reload saved data before editing again.'
        );
      } else if (
        isApiError(error) &&
        error.httpStatus &&
        [400, 401, 403, 404, 409, 413, 422, 429].includes(error.httpStatus)
      ) {
        const fallback = detail
          ? 'The product changes could not be saved. Check the entered data and uploaded files, then try again.'
          : 'The product draft could not be saved. Check the entered data and uploaded files, then try again.';

        // Show the API's safe rejection message and request reference rather than
        // hiding the reason for a rejected draft behind a generic message.
        setSaveError(
          `${error.message.trim() || fallback}${error.requestId ? ` (Request ID: ${error.requestId})` : ''}`
        );
      } else {
        // A lost POST response does not prove that the draft was not created.
        setUnknownOutcome(true);

        setSaveError(
          detail
            ? 'The result of saving is unknown. Reload the saved product before trying again.'
            : 'The result of saving is unknown. Check Products before creating another draft to avoid duplicates.'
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
          icon={<PackageSearch size={23} aria-hidden="true" />}
          className={
            productId
              ? productEditorLayout.detailHeader
              : productEditorLayout.centeredHeader
          }
          actionsLayout="responsive"
          titleDetails={
            detail ? (
              <RatingSummary
                className={css.titleRating}
                isLoading={reloadState === 'loading'}
                rating={detail.rating}
                reviewsCount={detail.reviewsCount}
              />
            ) : resourceProductId && !resourceError ? (
              <RatingSummary
                className={css.titleRating}
                isLoading
                rating={null}
                reviewsCount={0}
              />
            ) : undefined
          }
          title={
            detail ? (
              <span className={productEditorLayout.titleWithTooltip}>
                {detail.publishedValues?.name ?? detail.name}
              </span>
            ) : resourceProductId ? (
              'Product'
            ) : (
              <span className={productEditorLayout.titleWithTooltip}>
                Create product{' '}
                <InfoTooltip
                  className={productEditorLayout.titleTooltip}
                  label="How products are created"
                  title="Creating a product"
                  icon={<PackageSearch size={20} aria-hidden="true" />}
                  escapeOverflow
                  preferTopLayer
                  items={[
                    {
                      title: 'Save draft',
                      description:
                        'Enter a valid product name and unique article. Other fields are optional, but all entered data must be valid.',
                      icon: <Save size={17} aria-hidden="true" />,
                    },
                    {
                      title: 'Complete product details',
                      description:
                        'Before activation, add a photo, active catalog category, brand, series, manufacturer, description and at least one supporting document.',
                      icon: <CheckCircle2 size={17} aria-hidden="true" />,
                    },
                  ]}
                />
              </span>
            )
          }
          actions={
            canEdit || (detail && canDelete) ? (
              <div className={productEditorLayout.headerActions}>
                {canEdit && !productId ? (
                  <Button
                    iconLeft={<Save size={17} aria-hidden="true" />}
                    isLoading={saving}
                    disabled={!canSave}
                    onClick={() => void saveDraft()}
                  >
                    Save draft
                  </Button>
                ) : null}

                {detail ? (
                  <AdminProductStatusActions
                    detail={detail}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    unavailable={statusUnavailable}
                    deleteUnavailable={deleteUnavailable}
                    busy={statusBusy}
                    onConfirm={runStatusAction}
                  />
                ) : null}
              </div>
            ) : undefined
          }
        />

        {saveError ? (
          <p role="alert" className={css.saveError}>
            <Info size={17} aria-hidden="true" />
            <span>{saveError}</span>
          </p>
        ) : null}

        {detail && (refreshRequired || unknownOutcome) ? (
          <Button
            variant="secondary"
            onClick={() => {
              if (changed || processing)
                setPendingPath(buildAdminProductDetailPath(detail.id, tab));
              else onReload?.();
            }}
          >
            Reload saved product
          </Button>
        ) : null}

        {detail && !canEdit && !reloadState ? (
          <p>Read-only: you do not have permission to edit this product.</p>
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
        <Tabs<ProductDetailTab>
          idBase="admin-product-editor"
          items={productEditorTabs(
            Boolean(productId),
            mayViewActivity,
            mayViewStatistics,
            mayViewPharmacies,
            mayViewClients,
            mayViewOrders
          )}
          activeValue={tab}
          ariaLabel="Product editor sections"
          mobileVisibleCount={1}
          tabletVisibleCount={3}
          onChange={setTab}
        />

        {productId && tab === 'comments' && reloadState !== 'error' ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <PharmacyCommentsTab
              pharmacyId={productId}
              resource="product"
              api={productCommentsApi}
              canManage={detail ? canEdit : resourceCanManage}
            />
          </TabPanel>
        ) : productId &&
          tab === 'activity' &&
          mayViewActivity &&
          reloadState !== 'error' ? (
          <ProductActivityPanel productId={productId} pathname={pathname} />
        ) : productId && tab === 'statistics' && reloadState !== 'error' ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <AdminProductStatisticsTab productId={productId} />
          </TabPanel>
        ) : productId && tab === 'pharmacies' && reloadState !== 'error' ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <AdminProductPharmaciesTab productId={productId} />
          </TabPanel>
        ) : productId && tab === 'clients' && reloadState !== 'error' ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <AdminProductClientsTab productId={productId} />
          </TabPanel>
        ) : productId && tab === 'related-orders' && !mayViewOrders ? (
          <ProfileResourceState
            variant="error"
            title="Permission required"
            description="You do not have permission to view Related orders."
          />
        ) : productId && tab === 'related-orders' && reloadState !== 'error' ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <AdminOrdersPageContent scopeProductId={productId} />
          </TabPanel>
        ) : sourceLoading || reloadState === 'loading' ? (
          <ProductSectionState tab={tab} />
        ) : reloadState === 'error' ? (
          <ProductSectionState
            tab={tab}
            error={{
              title: resourceError ?? 'Could not refresh product',
              description: 'Reload saved data before continuing.',
            }}
            onRetry={onReload}
          />
        ) : detail && tab === 'reviews' ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <ProductEditorSection titleId="product-deferred-title">
              <ProfileSectionHeader
                title={productSections[tab].title}
                titleId="product-deferred-title"
                icon={<Star size={21} />}
              />

              <ProfileResourceState
                variant="empty"
                title="Coming soon"
                description={productSections[tab].description}
              />
            </ProductEditorSection>
          </TabPanel>
        ) : tab === 'details' && detail ? (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <AdminProductOverview detail={detail} />
          </TabPanel>
        ) : detail && tab === 'activity' ? (
          <ProfileResourceState
            variant="error"
            title="Permission required"
            description="You do not have permission to view Activity history."
          />
        ) : canEdit && categoriesLoading ? (
          <ProductSectionState tab={tab} />
        ) : canEdit && !categories ? (
          <ProductSectionState
            tab={tab}
            error={{
              title: 'Could not load product categories',
              description: 'Please try again.',
            }}
            onRetry={() => setCategoryAttempt((previous) => previous + 1)}
          />
        ) : (
          <TabPanel idBase="admin-product-editor" value={tab} activeValue={tab}>
            <form
              className={productEditorLayout.form}
              noValidate
              onSubmit={(event) => event.preventDefault()}
            >
              {source?.values.customCategory &&
              tab === 'product-data' &&
              !values.categoryId ? (
                <p className={css.sourceCategoryHint}>
                  Requested category: {source.values.customCategory}. Create it
                  in Product categories if needed, then select an existing
                  category.
                </p>
              ) : null}

              <ProductEditorPanels
                variant="product"
                publicationReview={
                  detail?.publishedValues ? (
                    <AdminProductPublicationReview
                      detail={detail}
                      tab={tab}
                      canRemove={canEdit}
                      busy={dirty || refreshRequired || unknownOutcome || saved}
                      onRemove={discardPublicationChange}
                    />
                  ) : undefined
                }
                saveAction={
                  detail && canEdit ? (
                    <Button
                      className={productEditorLayout.saveAction}
                      iconLeft={<Save size={17} aria-hidden="true" />}
                      isLoading={saving}
                      disabled={!canSave}
                      onClick={() => void saveDraft()}
                    >
                      Save changes
                    </Button>
                  ) : undefined
                }
                productMode={
                  detail
                    ? published
                      ? 'edit-published'
                      : 'edit-draft'
                    : 'create'
                }
                key={uploadFeedbackVersion}
                activeEditorTab={
                  tab === 'details' ||
                  tab === 'activity' ||
                  tab === 'comments' ||
                  tab === 'statistics' ||
                  tab === 'pharmacies' ||
                  tab === 'clients' ||
                  tab === 'related-orders' ||
                  tab === 'reviews'
                    ? 'product-data'
                    : tab
                }
                values={values}
                errors={
                  articleConflict
                    ? { ...errors, article: 'This article is already in use.' }
                    : errors
                }
                note=""
                onNoteChange={() => {}}
                validationMode={dirty ? 'draft' : null}
                canEdit={
                  canEdit &&
                  !statusBusy &&
                  !saved &&
                  !unknownOutcome &&
                  !refreshRequired
                }
                isMutating={saving || statusBusy}
                isFileProcessing={processing}
                displayedImageSrc={
                  image[0]?.dataUrl ?? (photoRemoved ? null : existingPhoto)
                }
                allowPhotoRemoval={allowPhotoRemoval}
                productImage={image}
                productImageError={imageError}
                articleCheckStatus={articleConflict ? 'conflict' : 'idle'}
                articleFormatError={errors.article ?? ''}
                categoryOptions={categoryOptions}
                selectedCategoryValue={values.categoryId}
                additionalFiles={documents}
                allowDocumentRemoval
                additionalFilesError={documentError}
                onDownloadFile={
                  detail
                    ? async (file) =>
                        file.documentId &&
                        detail.additionalFiles.some(
                          (savedFile) =>
                            savedFile.documentId === file.documentId
                        )
                          ? adminApiRoutes.products.document(
                              detail.id,
                              file.documentId
                            )
                          : ''
                    : source
                      ? async (file) => {
                          const index = getSourceIndex(file);

                          if (index === undefined) return '';

                          const sourceFile = source.files[index];

                          if (!sourceFile) return '';

                          if (sourceFile.documentId)
                            return `${adminApiRoutes.productRequests.details(source.id)}/documents/${encodeURIComponent(sourceFile.documentId)}`;

                          // Legacy inline files are not included in the source DTO.
                          // Load the original only on an explicit download action.
                          try {
                            const original = await getAdminProductRequestDetail(
                              source.id
                            );

                            const attachment = original.files[index];
                            const dataUrl = attachment?.dataUrl;

                            if (
                              original.updatedAt === source.updatedAt &&
                              attachment &&
                              attachment.name === sourceFile.name &&
                              attachment.type === sourceFile.type &&
                              attachment.size === sourceFile.size &&
                              typeof dataUrl === 'string' &&
                              dataUrl.startsWith('data:') &&
                              !validateProductRequestAdditionalFiles(
                                [attachment],
                                { requireDataUrl: true }
                              )
                            )
                              return dataUrl;
                          } catch {
                            // Keep the source selection intact after a failed read.
                          }

                          toast.error(
                            'Could not download the original document. Open the source request to check its latest files.'
                          );

                          return '';
                        }
                      : undefined
                }
                updateValue={updateValue}
                handleProductImageChange={changeImage}
                handleAdditionalFilesChange={changeDocuments}
                setAdditionalFilesError={setDocumentError}
              />
            </form>
          </TabPanel>
        )}
      </section>

      {pendingPath && !saving && !statusBusy ? (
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

            if (
              detail &&
              (refreshRequired || unknownOutcome) &&
              pendingPath === buildAdminProductDetailPath(detail.id, tab)
            )
              onReload?.();
            else router.push(pendingPath, { scroll: false });
          }}
        />
      ) : null}

      {removePhoto ? (
        <ConfirmationModal
          eyebrow="PHOTO"
          title="Remove photo?"
          text={
            detail
              ? published
                ? 'Remove this photo from the editor? A replacement is required before saving a published product.'
                : 'This photo will be removed after you save changes. Are you sure?'
              : 'This photo will be removed. Are you sure?'
          }
          destructive
          confirmLabel="Remove photo"
          cancelLabel="Keep photo"
          confirmIconLeft={<Trash2 size={17} aria-hidden="true" />}
          cancelIconLeft={<X size={17} aria-hidden="true" />}
          onCancel={() => setRemovePhoto(false)}
          onConfirm={() => {
            setImage([]);

            setPhotoRemoved(
              Boolean(existingPhoto || editorPhoto || source?.image)
            );

            setImageError('');
            setRemovePhoto(false);
          }}
        />
      ) : null}
    </main>
  );
}
