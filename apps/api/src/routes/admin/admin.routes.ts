import { Router } from 'express';

import { ctrlWrapper } from '../../utils/http/ctrlWrapper';

import {
  listAdminOrders,
  listAdminOrderOptions,
  getAdminOrderDetail,
  getAdminOrderDelivery,
  getAdminOrderPayment,
} from '../../controllers/admin/admin-order-read.controller';

import {
  listClientActivity,
  listClientActivityActors,
  getClientActivityDetails,
} from '../../controllers/admin/admin-client-activity.controller';

import {
  listClientAdminCommentsByAdmin,
  createClientAdminCommentByAdmin,
  deleteClientAdminCommentByAdmin,
} from '../../controllers/admin/admin-client-comments.controller';

import {
  updateAdminClientStatus,
  listAdminClients,
  listAdminClientOptions,
  getAdminClientDetail,
  getAdminClientOrderStatistics,
  getAdminClientSalesStatistics,
  getAdminClientPharmacies,
  getAdminClientProducts,
} from '../../controllers/admin/admin-client-read.controller';

import {
  createProduct,
  getProductSource,
  updateProduct,
  changeProductStatus,
  deleteProduct,
  uploadProductDocument,
  downloadProductDocument,
  downloadProductPhoto,
} from '../../controllers/admin/admin-product-mutation.controller';

import {
  listAdminProducts,
  getAdminProductOptions,
  getAdminProductCategoryOptions,
  getAdminProductPharmacyOptions,
  getAdminProductStatistics,
  getAdminProductDetail,
  getAdminProductSales,
  getAdminProductPharmacies,
  getAdminProductClients,
  getAdminProductClientOptions,
} from '../../controllers/admin/admin-product-read.controller';

import {
  getAdminProductAccessByAdmin,
  getAdminProductCategoriesByAdmin,
} from '../../controllers/admin/admin-product-foundation.controller';

import {
  listPharmaciesByAdmin,
  getPharmacyRegistryStatisticsByAdmin,
  listPharmacyRegistryOptionsByAdmin,
  listPharmacyRegistryLocationsByAdmin,
  listPharmacyRegistryOwnerOptionsByAdmin,
  getPharmacyDetailByAdmin,
  getPharmacyPhotoSourceByAdmin,
  getPharmacySalesStatisticsByAdmin,
  listPharmacyDocumentsByAdmin,
  getAdminPharmacyDocument,
} from '../../controllers/admin/admin-pharmacy-read.controller';

import {
  listPharmacyAdminCommentsByAdmin,
  createPharmacyAdminCommentByAdmin,
  deletePharmacyAdminCommentByAdmin,
} from '../../controllers/admin/admin-pharmacy-comments.controller';

import {
  getPharmacyOwnerDetailByAdmin,
  getPharmacyOwnerSummaryByAdmin,
  listPharmacyOwnerOptionsByAdmin,
  listPharmacyOwnerPharmaciesByAdmin,
  listPharmacyOwnerLinkedPharmacyOptionsByAdmin,
  listPharmacyOwnerLinkedPharmacyLocationsByAdmin,
  listPharmacyOwnersByAdmin,
  getPharmacyOwnerSalesStatisticsByAdmin,
  getPharmacyOwnerSessionsByAdmin,
} from '../../controllers/admin/admin-owner-read.controller';

import {
  listRequestAdminComments,
  createRequestAdminComment,
  deleteRequestAdminComment,
  listRequestActivity,
  listRequestActivityActors,
  getRequestActivityDetails,
} from '../../controllers/admin/admin-product-request-resources.controller';

import {
  listProductAdminComments,
  createProductAdminComment,
  deleteProductAdminComment,
  listProductActivity,
  listProductActivityActors,
  getProductActivityDetails,
} from '../../controllers/admin/admin-product-resources.controller';

import {
  listPharmacyOwnerActivityByAdmin,
  listPharmacyOwnerActivityActorsByAdmin,
  getPharmacyOwnerActivityDetailsByAdmin,
  listPharmacyActivityByAdmin,
  listPharmacyActivityActorsByAdmin,
  getPharmacyActivityDetailsByAdmin,
} from '../../controllers/admin/admin-activity.controller';

import {
  downloadPharmacyOwnerDocumentByAdmin,
  listPharmacyOwnerDocumentsByAdmin,
} from '../../controllers/admin/admin-owner-documents.controller';

import {
  createPharmacyOwnerAdminCommentByAdmin,
  deletePharmacyOwnerAdminCommentByAdmin,
  listPharmacyOwnerAdminCommentsByAdmin,
} from '../../controllers/admin/admin-owner-comments.controller';

import {
  getCurrentAdminAccess,
  updatePharmacyOwnerStatusByAdmin,
  updatePharmacyStatusByAdmin,
  decidePharmacyModerationByAdmin,
  requestPharmacyCorrectionsByAdmin,
  updateProductRequestStatusByAdmin,
  getAdminProductRequests,
  getAdminProductRequestStatistics,
  getAdminProductRequestOwnerOptions,
  getAdminProductRequestCategories,
  getAdminProductRequestById,
} from '../../controllers/admin/admin.controller';

import {
  createMyAdminEmployeeDocument,
  createMyAdminEmployeePrivateNote,
  deleteMyAdminEmployeeDocument,
  deleteMyAdminEmployeePrivateNote,
  getMyAdminEmployeeDocument,
  listMyAdminEmployeeDocuments,
  listMyAdminEmployeePrivateNotes,
  replaceMyAdminEmployeeDocument,
  updateMyAdminEmployeeProfile,
} from '../../controllers/admin/admin-employee.controller';

import {
  createAdminPosition,
  createAdminProductCategory,
  deleteAdminPosition,
  deleteAdminProductCategory,
  listAdminPositions,
  listAdminProductCategories,
  updateAdminPosition,
  updateAdminProductCategory,
} from '../../controllers/admin/admin-settings.controller';

import {
  getAdminAuditActors,
  getAdminAuditLogDetails,
  getAdminAuditPhoto,
  getAdminScopedPharmacyAuditPhoto,
  getAdminAuditLogs,
} from '../../controllers/admin/admin-audit.controller';

import { downloadProductRequestDocumentByAdmin } from '../../controllers/catalog/product-request-document.controller';

import { USER_ROLES } from '../../constants/auth/auth';
import { ADMIN_PERMISSIONS } from '../../constants/admin/access/admin-permissions';

import {
  requireAdminPermission,
  requireAdminProductOperation,
  resolveAdminAuthorization,
} from '../../middlewares/admin/admin-permission.middleware';

import { authorizeRoles } from '../../middlewares/auth/role.middleware';
import { authenticate } from '../../middlewares/auth/auth.middleware';

import { validate } from '../../middlewares/http/validate.middleware';

import {
  adminPharmacyDocumentParamsSchema,
  pharmacyIdParamsSchema,
  updateAdminPharmacyStatusSchema,
  pharmacyModerationDecisionSchema,
  requestAdminPharmacyCorrectionsSchema,
} from '../../schemas/admin/admin.schema';

import {
  adminPharmacyRegistryListQuerySchema,
  adminPharmacyRegistryOptionsQuerySchema,
} from '../../schemas/admin/pharmacies/admin-pharmacy-registry.schema';

import {
  createPharmacyAdminCommentSchema,
  pharmacyAdminCommentParamsSchema,
} from '../../schemas/admin/pharmacies/pharmacy-admin-comment.schema';

import {
  adminPharmacyOwnerActivityQuerySchema,
  adminPharmacyOwnerActivityParamsSchema,
  adminPharmacyOwnerListQuerySchema,
  adminPharmacyOwnerOptionsQuerySchema,
  adminPharmacyOwnerParamsSchema,
  adminPharmacyOwnerPharmaciesQuerySchema,
  adminPharmacyOwnerLinkedPharmacyOptionsQuerySchema,
  adminPharmacyOwnerLinkedPharmacyLocationsQuerySchema,
  updateAdminPharmacyOwnerStatusSchema,
} from '../../schemas/admin/owners/admin-pharmacy-owner.schema';

import {
  adminEmployeeDocumentParamsSchema,
  adminEmployeeDocumentUploadSchema,
} from '../../schemas/admin/employees/admin-employee-document.schema';

import { updateMyAdminEmployeeProfileSchema } from '../../schemas/admin/employees/admin-employee-profile.schema';

import {
  adminEmployeePrivateNoteParamsSchema,
  adminEmployeePrivateNotesQuerySchema,
  createAdminEmployeePrivateNoteSchema,
} from '../../schemas/admin/employees/admin-employee-note.schema';

import { orderSalesStatisticsQuerySchema } from '../../schemas/orders/order.schema';

import {
  createPharmacyOwnerAdminCommentSchema,
  pharmacyOwnerAdminCommentParamsSchema,
} from '../../schemas/owners/pharmacy-owner-admin-comment.schema';

import { adminPharmacyOwnerDocumentParamsSchema } from '../../schemas/owners/pharmacy-owner-document.schema';

import {
  adminPositionParamsSchema,
  adminProductCategoryParamsSchema,
  adminSettingsDictionaryListQuerySchema,
  createAdminProductCategorySchema,
  createAdminSettingsDictionaryItemSchema,
  updateAdminProductCategorySchema,
  updateAdminSettingsDictionaryItemSchema,
} from '../../schemas/admin/settings/admin-settings.schema';

import {
  adminAuditListQuerySchema,
  adminClientActivityQuerySchema,
  adminAuditActorsQuerySchema,
  adminAuditDetailsQuerySchema,
  adminAuditLogParamsSchema,
  adminAuditPhotoParamsSchema,
  adminPharmacyAuditPhotoParamsSchema,
  adminPharmacyAuditLogParamsSchema,
} from '../../schemas/admin/audit/admin-audit.schema';

import {
  productRequestModerationSchema,
  productRequestParamsSchema,
  adminProductRequestsQuerySchema,
  adminProductRequestStatisticsQuerySchema,
} from '../../schemas/catalog/product-request.schema';

import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminProductStatusSchema,
  adminProductDeleteQuerySchema,
  adminProductDocumentParamsSchema,
  adminProductPhotoParamsSchema,
} from '../../schemas/catalog/admin-product-mutation.schema';

import { productRequestDocumentParamsSchema } from '../../schemas/catalog/product-request-document.schema';
import { productRequestDocumentUploadSchema } from '../../schemas/catalog/product-request-document.schema';

import {
  adminProductListQuerySchema,
  adminProductStatisticsQuerySchema,
  adminProductSalesQuerySchema,
  adminProductPharmaciesQuerySchema,
  adminProductOptionsQuerySchema,
  adminProductParamsSchema,
} from '../../schemas/catalog/admin-product-read.schema';

import {
  adminClientStatusSchema,
  adminClientListQuerySchema,
  adminProductClientsQuerySchema,
  adminClientOptionsQuerySchema,
  adminClientParamsSchema,
  adminClientSalesQuerySchema,
  adminClientPharmaciesQuerySchema,
  adminClientProductsQuerySchema,
} from '../../schemas/clients/admin-client-read.schema';

import {
  createClientAdminCommentSchema,
  clientAdminCommentParamsSchema,
} from '../../schemas/clients/client-admin-comment.schema';

import {
  adminOrderListQuerySchema,
  adminOrderOptionsQuerySchema,
  adminOrderParamsSchema,
} from '../../schemas/admin/orders/admin-order-read.schema';

import { emptyQuerySchema } from '../../schemas/shared/index';

//=================================================================================

export const adminRoutes = Router();

//=================================================================================

adminRoutes.use(
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  resolveAdminAuthorization
);

//=================================================================================

adminRoutes.get('/access/me', ctrlWrapper(getCurrentAdminAccess));

//=================================================================================

// Stage 17.4.1: read-only Orders registry in global and fixed scopes.
adminRoutes.get(
  '/orders',
  requireAdminPermission(ADMIN_PERMISSIONS.orders.view),
  validate({ query: adminOrderListQuerySchema }),
  ctrlWrapper(listAdminOrders)
);

//=================================================================================

// Stage 17.4.2: scoped selector options and selected identity restore.
adminRoutes.get(
  '/orders/options',
  requireAdminPermission(ADMIN_PERMISSIONS.orders.view),
  validate({ query: adminOrderOptionsQuerySchema }),
  ctrlWrapper(listAdminOrderOptions)
);

//=================================================================================

// Stage 17.9.1: read-only order detail and historical product lines.
adminRoutes.get(
  '/orders/:orderId',
  requireAdminPermission(ADMIN_PERMISSIONS.orders.view),
  validate({ params: adminOrderParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getAdminOrderDetail)
);

//=================================================================================

adminRoutes.get(
  '/orders/:orderId/delivery',
  requireAdminPermission(ADMIN_PERMISSIONS.orders.view),
  validate({ params: adminOrderParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getAdminOrderDelivery)
);

//=================================================================================

adminRoutes.get(
  '/orders/:orderId/payment',
  requireAdminPermission(ADMIN_PERMISSIONS.orders.view),
  validate({ params: adminOrderParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getAdminOrderPayment)
);

//=================================================================================

// Stage 16.3: private, read-only global client foundation.
adminRoutes.get(
  '/clients',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  validate({ query: adminClientListQuerySchema }),
  ctrlWrapper(listAdminClients)
);

//=================================================================================

adminRoutes.get(
  '/clients/options',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  validate({ query: adminClientOptionsQuerySchema }),
  ctrlWrapper(listAdminClientOptions)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/order-statistics',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  validate({ params: adminClientParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getAdminClientOrderStatistics)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/sales-statistics',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),

  validate({
    params: adminClientParamsSchema,
    query: adminClientSalesQuerySchema,
  }),

  ctrlWrapper(getAdminClientSalesStatistics)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/pharmacies',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),

  validate({
    params: adminClientParamsSchema,
    query: adminClientPharmaciesQuerySchema,
  }),

  ctrlWrapper(getAdminClientPharmacies)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/products',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),

  validate({
    params: adminClientParamsSchema,
    query: adminClientProductsQuerySchema,
  }),

  ctrlWrapper(getAdminClientProducts)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  validate({ params: adminClientParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(listClientAdminCommentsByAdmin)
);

//=================================================================================

adminRoutes.post(
  '/clients/:clientId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  requireAdminPermission(ADMIN_PERMISSIONS.clients.edit),

  validate({
    params: adminClientParamsSchema,
    body: createClientAdminCommentSchema,
    query: emptyQuerySchema,
  }),

  ctrlWrapper(createClientAdminCommentByAdmin)
);

//=================================================================================

adminRoutes.delete(
  '/clients/:clientId/comments/:commentId',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  requireAdminPermission(ADMIN_PERMISSIONS.clients.edit),
  validate({ params: clientAdminCommentParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(deleteClientAdminCommentByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/activity',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),

  validate({
    params: adminClientParamsSchema,
    query: adminClientActivityQuerySchema,
  }),

  ctrlWrapper(listClientActivity)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/activity/actors',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),
  validate({ params: adminClientParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(listClientActivityActors)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId/activity/:auditLogId',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),

  validate({
    params: adminClientParamsSchema.extend(adminAuditLogParamsSchema.shape),
    query: emptyQuerySchema,
  }),

  ctrlWrapper(getClientActivityDetails)
);

//=================================================================================

adminRoutes.get(
  '/clients/:clientId',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  validate({ params: adminClientParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getAdminClientDetail)
);

//=================================================================================

adminRoutes.patch(
  '/clients/:clientId/status',
  requireAdminPermission(ADMIN_PERMISSIONS.clients.view),
  requireAdminPermission(ADMIN_PERMISSIONS.clients.edit),

  validate({
    params: adminClientParamsSchema,
    body: adminClientStatusSchema,
    query: emptyQuerySchema,
  }),

  ctrlWrapper(updateAdminClientStatus)
);

//=================================================================================

// Stage 15.3–15.5: protected Product read and standalone draft mutation routes.
// The parent admin router already authenticates and resolves active Admin access.
adminRoutes.get(
  '/products/access',
  requireAdminProductOperation('canView'),
  validate({ query: emptyQuerySchema }),
  ctrlWrapper(getAdminProductAccessByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/products/categories',
  requireAdminProductOperation('canView'),
  validate({ query: emptyQuerySchema }),
  ctrlWrapper(getAdminProductCategoriesByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/products',
  requireAdminProductOperation('canView'),
  validate({ query: adminProductListQuerySchema }),
  ctrlWrapper(listAdminProducts)
);

//=================================================================================

adminRoutes.get(
  '/products/options',
  requireAdminProductOperation('canView'),
  validate({ query: adminProductOptionsQuerySchema }),
  ctrlWrapper(getAdminProductOptions)
);

//=================================================================================

adminRoutes.get(
  '/products/category-options',
  requireAdminProductOperation('canView'),
  validate({ query: adminProductOptionsQuerySchema }),
  ctrlWrapper(getAdminProductCategoryOptions)
);

//=================================================================================

adminRoutes.get(
  '/products/pharmacy-options',
  requireAdminProductOperation('canViewPharmacies'),
  validate({ query: adminProductOptionsQuerySchema }),
  ctrlWrapper(getAdminProductPharmacyOptions)
);

//=================================================================================

adminRoutes.get(
  '/products/statistics',
  requireAdminProductOperation('canView'),
  validate({ query: adminProductStatisticsQuerySchema }),
  ctrlWrapper(getAdminProductStatistics)
);

//=================================================================================

adminRoutes.get(
  '/products/source/:requestId',
  requireAdminProductOperation('canCreateFromRequest'),
  validate({ params: productRequestParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getProductSource)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/clients',
  requireAdminProductOperation('canViewClients'),
  requireAdminProductOperation('canViewOwners'),
  requireAdminProductOperation('canViewPharmacies'),

  validate({
    params: adminProductParamsSchema,
    query: adminProductClientsQuerySchema,
  }),

  ctrlWrapper(getAdminProductClients)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/client-options',
  requireAdminProductOperation('canViewClients'),
  requireAdminProductOperation('canViewOwners'),
  requireAdminProductOperation('canViewPharmacies'),

  validate({
    params: adminProductParamsSchema,
    query: adminClientOptionsQuerySchema,
  }),

  ctrlWrapper(getAdminProductClientOptions)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/pharmacies',
  requireAdminProductOperation('canViewOwners'),
  requireAdminProductOperation('canViewPharmacies'),

  validate({
    params: adminProductParamsSchema,
    query: adminProductPharmaciesQuerySchema,
  }),

  ctrlWrapper(getAdminProductPharmacies)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/sales-statistics',
  requireAdminProductOperation('canViewOrders'),
  requireAdminProductOperation('canViewClients'),
  requireAdminProductOperation('canViewOwners'),
  requireAdminProductOperation('canViewPharmacies'),

  validate({
    params: adminProductParamsSchema,
    query: adminProductSalesQuerySchema,
  }),

  ctrlWrapper(getAdminProductSales)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId',
  requireAdminProductOperation('canView'),
  validate({ params: adminProductParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(getAdminProductDetail)
);

//=================================================================================

adminRoutes.post(
  '/products',
  requireAdminProductOperation('canCreate'),
  validate({ body: adminProductCreateSchema, query: emptyQuerySchema }),
  ctrlWrapper(createProduct)
);

//=================================================================================

adminRoutes.post(
  '/products/documents',
  requireAdminProductOperation('canView'),

  validate({
    body: productRequestDocumentUploadSchema,
    query: emptyQuerySchema,
  }),

  ctrlWrapper(uploadProductDocument)
);

//=================================================================================

adminRoutes.patch(
  '/products/:productId',
  requireAdminProductOperation('canEdit'),

  validate({
    params: adminProductParamsSchema,
    body: adminProductUpdateSchema,
    query: emptyQuerySchema,
  }),

  ctrlWrapper(updateProduct)
);

//=================================================================================

adminRoutes.patch(
  '/products/:productId/status',
  requireAdminProductOperation('canEdit'),

  validate({
    params: adminProductParamsSchema,
    body: adminProductStatusSchema,
    query: emptyQuerySchema,
  }),

  ctrlWrapper(changeProductStatus)
);

//=================================================================================

adminRoutes.delete(
  '/products/:productId',
  requireAdminProductOperation('canDelete'),

  validate({
    params: adminProductParamsSchema,
    query: adminProductDeleteQuerySchema,
  }),

  ctrlWrapper(deleteProduct)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/documents/:documentId',
  requireAdminProductOperation('canView'),

  validate({
    params: adminProductDocumentParamsSchema,
    query: emptyQuerySchema,
  }),

  ctrlWrapper(downloadProductDocument)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/photo/:size',
  requireAdminProductOperation('canView'),
  validate({ params: adminProductPhotoParamsSchema, query: emptyQuerySchema }),
  ctrlWrapper(downloadProductPhoto)
);

//=================================================================================

adminRoutes.patch(
  '/employees/me/profile',
  validate({ body: updateMyAdminEmployeeProfileSchema }),
  ctrlWrapper(updateMyAdminEmployeeProfile)
);

//=================================================================================

adminRoutes.get(
  '/employees/me/documents',
  ctrlWrapper(listMyAdminEmployeeDocuments)
);

//=================================================================================

adminRoutes.get(
  '/employees/me/documents/:documentId',
  validate({ params: adminEmployeeDocumentParamsSchema }),
  ctrlWrapper(getMyAdminEmployeeDocument)
);

//=================================================================================

adminRoutes.post(
  '/employees/me/documents',
  validate({ body: adminEmployeeDocumentUploadSchema }),
  ctrlWrapper(createMyAdminEmployeeDocument)
);

//=================================================================================

adminRoutes.put(
  '/employees/me/documents/:documentId',

  validate({
    params: adminEmployeeDocumentParamsSchema,
    body: adminEmployeeDocumentUploadSchema,
  }),

  ctrlWrapper(replaceMyAdminEmployeeDocument)
);

//=================================================================================

adminRoutes.delete(
  '/employees/me/documents/:documentId',
  validate({ params: adminEmployeeDocumentParamsSchema }),
  ctrlWrapper(deleteMyAdminEmployeeDocument)
);

//=================================================================================

adminRoutes.get(
  '/employees/me/comments',
  validate({ query: adminEmployeePrivateNotesQuerySchema }),
  ctrlWrapper(listMyAdminEmployeePrivateNotes)
);

//=================================================================================

adminRoutes.post(
  '/employees/me/comments',
  validate({ body: createAdminEmployeePrivateNoteSchema }),
  ctrlWrapper(createMyAdminEmployeePrivateNote)
);

//=================================================================================

adminRoutes.delete(
  '/employees/me/comments/:commentId',
  validate({ params: adminEmployeePrivateNoteParamsSchema }),
  ctrlWrapper(deleteMyAdminEmployeePrivateNote)
);

//=================================================================================

adminRoutes.get(
  '/product-categories',
  requireAdminPermission(ADMIN_PERMISSIONS.categories.view),
  validate({ query: adminSettingsDictionaryListQuerySchema }),
  ctrlWrapper(listAdminProductCategories)
);

//=================================================================================

adminRoutes.post(
  '/product-categories',
  requireAdminPermission(ADMIN_PERMISSIONS.categories.create),
  validate({ body: createAdminProductCategorySchema }),
  ctrlWrapper(createAdminProductCategory)
);

//=================================================================================

adminRoutes.patch(
  '/product-categories/:categoryId',
  requireAdminPermission(ADMIN_PERMISSIONS.categories.edit),

  validate({
    params: adminProductCategoryParamsSchema,
    body: updateAdminProductCategorySchema,
  }),

  ctrlWrapper(updateAdminProductCategory)
);

//=================================================================================

adminRoutes.delete(
  '/product-categories/:categoryId',
  requireAdminPermission(ADMIN_PERMISSIONS.categories.delete),
  validate({ params: adminProductCategoryParamsSchema }),
  ctrlWrapper(deleteAdminProductCategory)
);

//=================================================================================

adminRoutes.get(
  '/positions',
  requireAdminPermission(ADMIN_PERMISSIONS.positions.view),
  validate({ query: adminSettingsDictionaryListQuerySchema }),
  ctrlWrapper(listAdminPositions)
);

//=================================================================================

adminRoutes.post(
  '/positions',
  requireAdminPermission(ADMIN_PERMISSIONS.positions.create),
  validate({ body: createAdminSettingsDictionaryItemSchema }),
  ctrlWrapper(createAdminPosition)
);

//=================================================================================

adminRoutes.patch(
  '/positions/:positionId',
  requireAdminPermission(ADMIN_PERMISSIONS.positions.edit),

  validate({
    params: adminPositionParamsSchema,
    body: updateAdminSettingsDictionaryItemSchema,
  }),

  ctrlWrapper(updateAdminPosition)
);

//=================================================================================

adminRoutes.delete(
  '/positions/:positionId',
  requireAdminPermission(ADMIN_PERMISSIONS.positions.delete),
  validate({ params: adminPositionParamsSchema }),
  ctrlWrapper(deleteAdminPosition)
);

//=================================================================================

adminRoutes.get(
  '/audit',
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),
  validate({ query: adminAuditListQuerySchema }),
  ctrlWrapper(getAdminAuditLogs)
);

//=================================================================================

adminRoutes.get(
  '/audit/actors',
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),
  validate({ query: adminAuditActorsQuerySchema }),
  ctrlWrapper(getAdminAuditActors)
);

//=================================================================================

adminRoutes.get(
  '/audit/:auditLogId/photos/:side',
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),
  validate({ params: adminAuditPhotoParamsSchema }),
  ctrlWrapper(getAdminAuditPhoto)
);

//===================================================================

adminRoutes.get(
  '/audit/:auditLogId',
  requireAdminPermission(ADMIN_PERMISSIONS.audit.view),

  validate({
    params: adminAuditLogParamsSchema,
    query: adminAuditDetailsQuerySchema,
  }),

  ctrlWrapper(getAdminAuditLogDetails)
);

//=================================================================================

// Stage 14.4: read-only registry routes must precede the dynamic pharmacyId paths.
adminRoutes.get(
  '/pharmacies',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ query: adminPharmacyRegistryListQuerySchema }),
  ctrlWrapper(listPharmaciesByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacies/summary',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  ctrlWrapper(getPharmacyRegistryStatisticsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacies/options',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ query: adminPharmacyRegistryOptionsQuerySchema }),
  ctrlWrapper(listPharmacyRegistryOptionsByAdmin)
);

//=================================================================================

// Stage 14.10: pharmacy-scoped owner suggestions need pharmacies.view,
// not an additional, unrelated pharmacyOwners.view permission.
adminRoutes.get(
  '/pharmacies/locations',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  ctrlWrapper(listPharmacyRegistryLocationsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacies/owner-options',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ query: adminPharmacyRegistryOptionsQuerySchema }),
  ctrlWrapper(listPharmacyRegistryOwnerOptionsByAdmin)
);

//=================================================================================

// Stage 14.7: pharmacy activity is always exact-scoped on the backend;
// shared Audit handles the filters, pagination, action facets, and details.
adminRoutes.get(
  '/pharmacies/:pharmacyId/activity',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),

  validate({
    params: pharmacyIdParamsSchema,
    query: adminAuditListQuerySchema,
  }),

  ctrlWrapper(listPharmacyActivityByAdmin)
);

//===================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId/activity/actors',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: pharmacyIdParamsSchema }),
  ctrlWrapper(listPharmacyActivityActorsByAdmin)
);

//===================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId/activity/:auditLogId/photos/:side',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: adminPharmacyAuditPhotoParamsSchema }),
  ctrlWrapper(getAdminScopedPharmacyAuditPhoto)
);

//===================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId/activity/:auditLogId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: adminPharmacyAuditLogParamsSchema }),
  ctrlWrapper(getPharmacyActivityDetailsByAdmin)
);

//=================================================================================

// Stage 14.5: exact pharmacy detail, before documents and status mutations.
// Read-only lazy image source: same pharmacy permission as the detail page.
adminRoutes.get(
  '/pharmacies/:pharmacyId/photo-source',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: pharmacyIdParamsSchema }),
  ctrlWrapper(getPharmacyPhotoSourceByAdmin)
);

//===================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId/sales-statistics',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),

  validate({
    params: pharmacyIdParamsSchema,
    query: orderSalesStatisticsQuerySchema,
  }),

  ctrlWrapper(getPharmacySalesStatisticsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: pharmacyIdParamsSchema }),
  ctrlWrapper(getPharmacyDetailByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ query: adminPharmacyOwnerListQuerySchema }),
  ctrlWrapper(listPharmacyOwnersByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/summary',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  ctrlWrapper(getPharmacyOwnerSummaryByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/options',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ query: adminPharmacyOwnerOptionsQuerySchema }),
  ctrlWrapper(listPharmacyOwnerOptionsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerParamsSchema }),
  ctrlWrapper(getPharmacyOwnerDetailByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/sessions',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerParamsSchema }),
  ctrlWrapper(getPharmacyOwnerSessionsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/sales-statistics',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    query: orderSalesStatisticsQuerySchema,
  }),

  ctrlWrapper(getPharmacyOwnerSalesStatisticsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/pharmacies',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    query: adminPharmacyOwnerPharmaciesQuerySchema,
  }),

  ctrlWrapper(listPharmacyOwnerPharmaciesByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/pharmacies/options',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    query: adminPharmacyOwnerLinkedPharmacyOptionsQuerySchema,
  }),

  ctrlWrapper(listPharmacyOwnerLinkedPharmacyOptionsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/pharmacies/locations',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    query: adminPharmacyOwnerLinkedPharmacyLocationsQuerySchema,
  }),

  ctrlWrapper(listPharmacyOwnerLinkedPharmacyLocationsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/activity',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    query: adminPharmacyOwnerActivityQuerySchema,
  }),

  ctrlWrapper(listPharmacyOwnerActivityByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/activity/actors',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerParamsSchema }),
  ctrlWrapper(listPharmacyOwnerActivityActorsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/activity/:auditLogId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerActivityParamsSchema }),
  ctrlWrapper(getPharmacyOwnerActivityDetailsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/documents',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerParamsSchema }),
  ctrlWrapper(listPharmacyOwnerDocumentsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/documents/:documentId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerDocumentParamsSchema }),
  ctrlWrapper(downloadPharmacyOwnerDocumentByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacy-owners/:ownerId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.view),
  validate({ params: adminPharmacyOwnerParamsSchema }),
  ctrlWrapper(listPharmacyOwnerAdminCommentsByAdmin)
);

//=================================================================================

adminRoutes.post(
  '/pharmacy-owners/:ownerId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.edit),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    body: createPharmacyOwnerAdminCommentSchema,
  }),

  ctrlWrapper(createPharmacyOwnerAdminCommentByAdmin)
);

//=================================================================================

adminRoutes.delete(
  '/pharmacy-owners/:ownerId/comments/:commentId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.edit),
  validate({ params: pharmacyOwnerAdminCommentParamsSchema }),
  ctrlWrapper(deletePharmacyOwnerAdminCommentByAdmin)
);

//=================================================================================

adminRoutes.patch(
  '/pharmacy-owners/:ownerId/status',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacyOwners.edit),

  validate({
    params: adminPharmacyOwnerParamsSchema,
    body: updateAdminPharmacyOwnerStatusSchema,
  }),

  ctrlWrapper(updatePharmacyOwnerStatusByAdmin)
);

//=================================================================================

// Stage 14.6: documents are read-only and always pharmacy-scoped.
adminRoutes.get(
  '/pharmacies/:pharmacyId/documents',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: pharmacyIdParamsSchema }),
  ctrlWrapper(listPharmacyDocumentsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: pharmacyIdParamsSchema }),
  ctrlWrapper(listPharmacyAdminCommentsByAdmin)
);

//=================================================================================

adminRoutes.post(
  '/pharmacies/:pharmacyId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.edit),

  validate({
    params: pharmacyIdParamsSchema,
    body: createPharmacyAdminCommentSchema,
  }),

  ctrlWrapper(createPharmacyAdminCommentByAdmin)
);

//=================================================================================

adminRoutes.delete(
  '/pharmacies/:pharmacyId/comments/:commentId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.edit),
  validate({ params: pharmacyAdminCommentParamsSchema }),
  ctrlWrapper(deletePharmacyAdminCommentByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/pharmacies/:pharmacyId/documents/:documentId',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.view),
  validate({ params: adminPharmacyDocumentParamsSchema }),
  ctrlWrapper(getAdminPharmacyDocument)
);

//=================================================================================

adminRoutes.post(
  '/pharmacies/:pharmacyId/moderation-decisions',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.moderate),

  validate({
    params: pharmacyIdParamsSchema,
    body: pharmacyModerationDecisionSchema,
  }),

  ctrlWrapper(decidePharmacyModerationByAdmin)
);

//=================================================================================

adminRoutes.patch(
  '/pharmacies/:pharmacyId/status',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.moderate),

  validate({
    params: pharmacyIdParamsSchema,
    body: updateAdminPharmacyStatusSchema,
  }),

  ctrlWrapper(updatePharmacyStatusByAdmin)
);

//=================================================================================

adminRoutes.post(
  '/pharmacies/:pharmacyId/review/corrections',
  requireAdminPermission(ADMIN_PERMISSIONS.pharmacies.moderate),

  validate({
    params: pharmacyIdParamsSchema,
    body: requestAdminPharmacyCorrectionsSchema,
  }),

  ctrlWrapper(requestPharmacyCorrectionsByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/product-requests',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ query: adminProductRequestsQuerySchema }),
  ctrlWrapper(getAdminProductRequests)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/statistics',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ query: adminProductRequestStatisticsQuerySchema }),
  ctrlWrapper(getAdminProductRequestStatistics)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/owner-options',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ query: adminProductRequestsQuerySchema }),
  ctrlWrapper(getAdminProductRequestOwnerOptions)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/categories',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  ctrlWrapper(getAdminProductRequestCategories)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/:requestId',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ params: productRequestParamsSchema }),
  ctrlWrapper(getAdminProductRequestById)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/:requestId/documents/:documentId',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ params: productRequestDocumentParamsSchema }),
  ctrlWrapper(downloadProductRequestDocumentByAdmin)
);

//=================================================================================

adminRoutes.patch(
  '/product-requests/:requestId/status',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.moderate),

  validate({
    params: productRequestParamsSchema,
    body: productRequestModerationSchema,
  }),

  ctrlWrapper(updateProductRequestStatusByAdmin)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/:requestId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ params: productRequestParamsSchema }),
  ctrlWrapper(listRequestAdminComments)
);

//=================================================================================

adminRoutes.post(
  '/product-requests/:requestId/comments',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.edit),

  validate({
    params: productRequestParamsSchema,
    body: createPharmacyAdminCommentSchema,
  }),

  ctrlWrapper(createRequestAdminComment)
);

//=================================================================================

adminRoutes.delete(
  '/product-requests/:requestId/comments/:commentId',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.edit),

  validate({
    params: productRequestParamsSchema.extend({
      commentId: pharmacyAdminCommentParamsSchema.shape.commentId,
    }),
  }),

  ctrlWrapper(deleteRequestAdminComment)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/:requestId/activity',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),

  validate({
    params: productRequestParamsSchema,
    query: adminAuditListQuerySchema,
  }),

  ctrlWrapper(listRequestActivity)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/:requestId/activity/actors',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),
  validate({ params: productRequestParamsSchema }),
  ctrlWrapper(listRequestActivityActors)
);

//=================================================================================

adminRoutes.get(
  '/product-requests/:requestId/activity/:auditLogId',
  requireAdminPermission(ADMIN_PERMISSIONS.productRequests.view),

  validate({
    params: productRequestParamsSchema.extend(adminAuditLogParamsSchema.shape),
  }),

  ctrlWrapper(getRequestActivityDetails)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/comments',
  requireAdminProductOperation('canView'),
  validate({ params: adminProductParamsSchema }),
  ctrlWrapper(listProductAdminComments)
);

//=================================================================================

adminRoutes.post(
  '/products/:productId/comments',
  requireAdminProductOperation('canEdit'),

  validate({
    params: adminProductParamsSchema,
    body: createPharmacyAdminCommentSchema,
  }),

  ctrlWrapper(createProductAdminComment)
);

//=================================================================================

adminRoutes.delete(
  '/products/:productId/comments/:commentId',
  requireAdminProductOperation('canEdit'),

  validate({
    params: adminProductParamsSchema.extend({
      commentId: pharmacyAdminCommentParamsSchema.shape.commentId,
    }),
  }),

  ctrlWrapper(deleteProductAdminComment)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/activity',
  requireAdminProductOperation('canViewActivity'),

  validate({
    params: adminProductParamsSchema,
    query: adminAuditListQuerySchema,
  }),

  ctrlWrapper(listProductActivity)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/activity/actors',
  requireAdminProductOperation('canViewActivity'),
  validate({ params: adminProductParamsSchema }),
  ctrlWrapper(listProductActivityActors)
);

//=================================================================================

adminRoutes.get(
  '/products/:productId/activity/:auditLogId',
  requireAdminProductOperation('canViewActivity'),

  validate({
    params: adminProductParamsSchema.extend(adminAuditLogParamsSchema.shape),
  }),

  ctrlWrapper(getProductActivityDetails)
);
