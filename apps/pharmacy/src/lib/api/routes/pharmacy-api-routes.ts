import { encodeRouteSegment } from '@e-pharmacy/api-client/contracts';
import { localAuthApiRoutes } from '@e-pharmacy/next-api/contracts';

import type { PharmacyNoteEntityType } from '@e-pharmacy/types/notes';

//===================================================================

const segment = (value: string): string => encodeRouteSegment(value);

//===================================================================

export const pharmacyApiRoutes = {
  media: {
    photos: '/api/media/photos',
  },

  productCategories: {
    list: '/api/product-categories',
  },

  products: {
    list: '/api/products',
    statistics: '/api/products/statistics',
    filters: '/api/products/filters',
    details: (productId: string) => `/api/products/${segment(productId)}`,

    myPharmacy: (productId: string) =>
      `/api/products/${segment(productId)}/my-pharmacy`,

    stockMovements: (productId: string) =>
      `/api/products/${segment(productId)}/stock-movements`,

    reviews: (productId: string) =>
      `/api/products/${segment(productId)}/reviews`,

    ownerReviews: (productId: string) =>
      `/api/products/${segment(productId)}/owner-reviews`,
  },

  orders: {
    list: '/api/orders',
    options: '/api/orders/options',
    salesStatistics: '/api/orders/sales-statistics',
    details: (orderId: string) => `/api/orders/${segment(orderId)}`,
    status: (orderId: string) => `/api/orders/${segment(orderId)}/status`,
    comments: (orderId: string) => `/api/orders/${segment(orderId)}/comments`,

    comment: (orderId: string, commentId: string) =>
      `/api/orders/${segment(orderId)}/comments/${segment(commentId)}`,
  },

  clients: {
    list: '/api/clients',
    details: (clientId: string) => `/api/clients/${segment(clientId)}`,

    pharmacies: (clientId: string) =>
      `/api/clients/${segment(clientId)}/pharmacies`,

    products: (clientId: string) =>
      `/api/clients/${segment(clientId)}/products`,

    orderStatistics: (clientId: string) =>
      `/api/clients/${segment(clientId)}/order-statistics`,

    salesStatistics: (clientId: string) =>
      `/api/clients/${segment(clientId)}/sales-statistics`,
  },

  productRequests: {
    list: '/api/product-requests',
    statistics: '/api/product-requests/statistics',
    articleAvailability: '/api/product-requests/article-availability',

    details: (requestId: string) =>
      `/api/product-requests/${segment(requestId)}`,

    submit: (requestId: string) =>
      `/api/product-requests/${segment(requestId)}/submit`,

    cancel: (requestId: string) =>
      `/api/product-requests/${segment(requestId)}/cancel`,

    documentUpload: '/api/product-requests/documents',

    documentDownload: (requestId: string, documentId: string) =>
      `/api/product-requests/${segment(requestId)}/documents/${segment(documentId)}`,
  },

  pharmacyNotes: {
    list: (entityType: PharmacyNoteEntityType, entityId: string) =>
      `/api/pharmacy-notes/${segment(entityType)}/${segment(entityId)}`,

    details: (
      entityType: PharmacyNoteEntityType,
      entityId: string,
      noteId: string
    ) =>
      `/api/pharmacy-notes/${segment(entityType)}/${segment(entityId)}/${segment(noteId)}`,
  },

  pharmacyOwners: {
    myActivity: '/api/pharmacy-owners/me/activity',
    myActivityActors: '/api/pharmacy-owners/me/activity/actors',

    myActivityDetails: (auditLogId: string) =>
      `/api/pharmacy-owners/me/activity/${segment(auditLogId)}`,

    myPositions: '/api/pharmacy-owners/me/positions',

    myPosition: (positionId: string) =>
      `/api/pharmacy-owners/me/positions/${segment(positionId)}`,

    myComments: '/api/pharmacy-owners/me/comments',

    myComment: (commentId: string) =>
      `/api/pharmacy-owners/me/comments/${segment(commentId)}`,

    myDocuments: '/api/pharmacy-owners/me/documents',

    myDocument: (documentId: string) =>
      `/api/pharmacy-owners/me/documents/${segment(documentId)}`,
  },

  pharmacies: {
    checkoutDetails: (pharmacyId: string) =>
      `/api/pharmacies/${segment(pharmacyId)}/checkout-details`,

    myMemberships: '/api/pharmacies/me/memberships',
    ownedRegistry: '/api/pharmacies/me/pharmacies',
    ownedRegistrySummary: '/api/pharmacies/me/pharmacies/summary',
    ownedRegistryOptions: '/api/pharmacies/me/pharmacies/options',
    ownedRegistryLocations: '/api/pharmacies/me/pharmacies/locations',

    createDraft: '/api/pharmacies',

    ownedProfile: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/profile`,

    ownedVerification: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/send-for-verification`,

    ownedModeration: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/moderation-submission`,

    ownedCancelReview: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/cancel-review`,
    ownedLifecycleHistory: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/lifecycle-history`,

    ownedRequestReactivation: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/request-reactivation`,

    ownedDeleteDraft: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/draft`,

    newPaymentAvailability: '/api/pharmacies/me/payment-availability',

    ownedPaymentAvailability: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/payment-availability`,

    ownedDeactivationEligibility: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/deactivation-eligibility`,

    ownedPendingChanges: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/pending-changes`,

    ownedDeactivation: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/deactivate`,

    ownedSalesStatistics: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/sales-statistics`,

    ownedDocuments: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/documents`,

    ownedDocument: (pharmacyId: string, documentId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}/documents/${segment(documentId)}`,

    ownedRegistryDetail: (pharmacyId: string) =>
      `/api/pharmacies/me/pharmacies/${segment(pharmacyId)}`,

    mySummary: '/api/pharmacies/me/summary',
    myProfile: '/api/pharmacies/me/profile',
    myDocumentUpload: '/api/pharmacies/me/documents',

    myDocument: (documentId: string) =>
      `/api/pharmacies/me/documents/${segment(documentId)}`,

    sendMyProfileForVerification:
      '/api/pharmacies/me/profile/send-for-verification',

    submitMyProfileForModeration:
      '/api/pharmacies/me/profile/moderation-submission',
  },

  auth: {
    current: localAuthApiRoutes.current,
    logout: localAuthApiRoutes.logout,
    logoutAll: localAuthApiRoutes.logoutAll,
    password: localAuthApiRoutes.password,
    sessions: localAuthApiRoutes.sessions,
    session: localAuthApiRoutes.session,
  },
} as const;
