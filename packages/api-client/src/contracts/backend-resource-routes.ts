import type { PharmacyNoteEntityType } from '@e-pharmacy/types/notes';
import type { EntityId } from '@e-pharmacy/types/primitives';

import { encodeRouteSegment } from './route-segment';

//===================================================================

const segment = (value: string): string => encodeRouteSegment(value);

//===================================================================

export const backendRoutes = {
  health: '/health',

  media: {
    uploadPhoto: '/media/photos',

    photo: (photoId: string, size: 'thumb' | 'medium' | 'large') =>
      `/media/${segment(photoId)}/${size}`,
  },

  admin: {
    orders: {
      list: '/admin/orders',
      options: '/admin/orders/options',
      details: (id: EntityId) => `/admin/orders/${segment(id)}`,
      delivery: (id: EntityId) => `/admin/orders/${segment(id)}/delivery`,
      payment: (id: EntityId) => `/admin/orders/${segment(id)}/payment`,
    },

    clients: {
      list: '/admin/clients',
      options: '/admin/clients/options',
      details: (id: EntityId) => `/admin/clients/${segment(id)}`,
      status: (id: EntityId) => `/admin/clients/${segment(id)}/status`,
      pharmacies: (id: EntityId) => `/admin/clients/${segment(id)}/pharmacies`,
      products: (id: EntityId) => `/admin/clients/${segment(id)}/products`,
      comments: (id: EntityId) => `/admin/clients/${segment(id)}/comments`,

      comment: (id: EntityId, commentId: EntityId) =>
        `/admin/clients/${segment(id)}/comments/${segment(commentId)}`,

      salesStatistics: (id: EntityId) =>
        `/admin/clients/${segment(id)}/sales-statistics`,

      orderStatistics: (id: EntityId) =>
        `/admin/clients/${segment(id)}/order-statistics`,

      activity: (id: EntityId) => `/admin/clients/${segment(id)}/activity`,

      activityActors: (id: EntityId) =>
        `/admin/clients/${segment(id)}/activity/actors`,

      activityDetail: (id: EntityId, auditLogId: EntityId) =>
        `/admin/clients/${segment(id)}/activity/${segment(auditLogId)}`,
    },

    products: {
      access: '/admin/products/access',
      categories: '/admin/products/categories',
      list: '/admin/products',
      options: '/admin/products/options',
      categoryOptions: '/admin/products/category-options',
      pharmacyOptions: '/admin/products/pharmacy-options',
      statistics: '/admin/products/statistics',
      details: (id: EntityId) => `/admin/products/${segment(id)}`,

      salesStatistics: (id: EntityId) =>
        `/admin/products/${segment(id)}/sales-statistics`,

      clients: (id: EntityId) => `/admin/products/${segment(id)}/clients`,

      clientOptions: (id: EntityId) =>
        `/admin/products/${segment(id)}/client-options`,

      pharmacies: (id: EntityId) => `/admin/products/${segment(id)}/pharmacies`,
      status: (id: EntityId) => `/admin/products/${segment(id)}/status`,
      source: (id: EntityId) => `/admin/products/source/${segment(id)}`,
      uploadDocument: '/admin/products/documents',

      document: (id: EntityId, documentId: EntityId) =>
        `/admin/products/${segment(id)}/documents/${segment(documentId)}`,

      photo: (id: EntityId, size: 'thumb' | 'medium' | 'large') =>
        `/admin/products/${segment(id)}/photo/${segment(size)}`,

      comments: (id: EntityId) => `/admin/products/${segment(id)}/comments`,

      comment: (id: EntityId, commentId: EntityId) =>
        `/admin/products/${segment(id)}/comments/${segment(commentId)}`,

      activity: (id: EntityId) => `/admin/products/${segment(id)}/activity`,

      activityActors: (id: EntityId) =>
        `/admin/products/${segment(id)}/activity/actors`,

      activityDetail: (id: EntityId, auditLogId: EntityId) =>
        `/admin/products/${segment(id)}/activity/${segment(auditLogId)}`,
    },

    productRequests: {
      comments: (id: EntityId) =>
        `/admin/product-requests/${segment(id)}/comments`,

      comment: (id: EntityId, commentId: EntityId) =>
        `/admin/product-requests/${segment(id)}/comments/${segment(commentId)}`,

      activity: (id: EntityId) =>
        `/admin/product-requests/${segment(id)}/activity`,

      activityActors: (id: EntityId) =>
        `/admin/product-requests/${segment(id)}/activity/actors`,

      activityDetail: (id: EntityId, auditLogId: EntityId) =>
        `/admin/product-requests/${segment(id)}/activity/${segment(auditLogId)}`,

      list: '/admin/product-requests',
      statistics: '/admin/product-requests/statistics',
      ownerOptions: '/admin/product-requests/owner-options',
      categories: '/admin/product-requests/categories',

      details: (requestId: EntityId) =>
        `/admin/product-requests/${segment(requestId)}`,

      status: (requestId: EntityId) =>
        `/admin/product-requests/${segment(requestId)}/status`,
    },

    accessMe: '/admin/access/me',

    productRequestDocuments: {
      download: (requestId: EntityId, documentId: EntityId) =>
        `/admin/product-requests/${segment(requestId)}/documents/${segment(documentId)}`,
    },

    employees: {
      myProfile: '/admin/employees/me/profile',
      myDocuments: '/admin/employees/me/documents',

      myDocument: (documentId: EntityId) =>
        `/admin/employees/me/documents/${segment(documentId)}`,

      myComments: '/admin/employees/me/comments',

      myComment: (commentId: EntityId) =>
        `/admin/employees/me/comments/${segment(commentId)}`,
    },

    pharmacyDocuments: {
      list: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/documents`,

      download: (pharmacyId: EntityId, documentId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/documents/${segment(documentId)}`,
    },

    pharmacyComments: {
      list: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/comments`,

      detail: (pharmacyId: EntityId, commentId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/comments/${segment(commentId)}`,
    },

    pharmacyActivity: {
      list: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/activity`,

      actors: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/activity/actors`,

      details: (pharmacyId: EntityId, auditLogId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/activity/${segment(auditLogId)}`,

      photo: (
        pharmacyId: EntityId,
        auditLogId: EntityId,
        side: 'before' | 'after'
      ) =>
        `/admin/pharmacies/${segment(pharmacyId)}/activity/${segment(auditLogId)}/photos/${side}`,
    },

    pharmacyDetail: {
      details: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}`,

      photoSource: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/photo-source`,

      salesStatistics: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/sales-statistics`,

      decision: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/moderation-decisions`,

      status: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/status`,

      corrections: (pharmacyId: EntityId) =>
        `/admin/pharmacies/${segment(pharmacyId)}/review/corrections`,
    },

    pharmacyRegistry: {
      list: '/admin/pharmacies',
      summary: '/admin/pharmacies/summary',
      options: '/admin/pharmacies/options',
      locations: '/admin/pharmacies/locations',
      ownerOptions: '/admin/pharmacies/owner-options',
    },

    pharmacyOwners: {
      list: '/admin/pharmacy-owners',
      summary: '/admin/pharmacy-owners/summary',
      options: '/admin/pharmacy-owners/options',

      details: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}`,

      status: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/status`,

      pharmacies: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/pharmacies`,

      pharmacyOptions: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/pharmacies/options`,

      pharmacyLocations: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/pharmacies/locations`,

      salesStatistics: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/sales-statistics`,

      sessions: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/sessions`,

      documents: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/documents`,

      document: (ownerId: EntityId, documentId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/documents/${segment(documentId)}`,

      comments: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/comments`,

      comment: (ownerId: EntityId, commentId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/comments/${segment(commentId)}`,

      activity: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/activity`,

      activityActors: (ownerId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/activity/actors`,

      activityDetail: (ownerId: EntityId, auditLogId: EntityId) =>
        `/admin/pharmacy-owners/${segment(ownerId)}/activity/${segment(auditLogId)}`,
    },

    audit: {
      list: '/admin/audit',
      actors: '/admin/audit/actors',
      details: (auditLogId: EntityId) => `/admin/audit/${segment(auditLogId)}`,

      photo: (auditLogId: EntityId, side: 'before' | 'after') =>
        `/admin/audit/${segment(auditLogId)}/photos/${side}`,
    },

    productCategories: {
      list: '/admin/product-categories',

      details: (categoryId: EntityId) =>
        `/admin/product-categories/${segment(categoryId)}`,
    },

    positions: {
      list: '/admin/positions',

      details: (positionId: EntityId) =>
        `/admin/positions/${segment(positionId)}`,
    },
  },

  pharmacyOwners: {
    myPositions: '/pharmacy-owners/me/positions',

    myPosition: (positionId: EntityId) =>
      `/pharmacy-owners/me/positions/${segment(positionId)}`,

    myActivity: '/pharmacy-owners/me/activity',
    myActivityActors: '/pharmacy-owners/me/activity/actors',

    myActivityDetails: (auditLogId: EntityId) =>
      `/pharmacy-owners/me/activity/${segment(auditLogId)}`,

    myActivityPhoto: (auditLogId: EntityId, side: 'before' | 'after') =>
      `/pharmacy-owners/me/activity/${segment(auditLogId)}/photos/${side}`,

    myComments: '/pharmacy-owners/me/comments',

    myComment: (commentId: EntityId) =>
      `/pharmacy-owners/me/comments/${segment(commentId)}`,

    myDocuments: '/pharmacy-owners/me/documents',

    myDocument: (documentId: EntityId) =>
      `/pharmacy-owners/me/documents/${segment(documentId)}`,
  },

  productCategories: {
    list: '/product-categories',
  },

  pharmacies: {
    list: '/pharmacies',
    mySummary: '/pharmacies/me/summary',
    myProfile: '/pharmacies/me/profile',
    myDocumentUpload: '/pharmacies/me/documents',

    myDocument: (documentId: EntityId) =>
      `/pharmacies/me/documents/${segment(documentId)}`,

    sendMyProfileForVerification:
      '/pharmacies/me/profile/send-for-verification',

    submitMyProfileForModeration:
      '/pharmacies/me/profile/moderation-submission',

    options: '/pharmacies/options',
    searchOptions: '/pharmacies/search-options',
    favorites: '/pharmacies/favorites',
    favoriteIds: '/pharmacies/favorites/ids',
    filters: '/pharmacies/filters',

    details: (pharmacyId: EntityId) => `/pharmacies/${segment(pharmacyId)}`,

    photoSource: (pharmacyId: EntityId) =>
      `/pharmacies/${segment(pharmacyId)}/photo-source`,

    myMemberships: '/pharmacies/me/memberships',
    ownedRegistry: '/pharmacies/me/pharmacies',
    ownedRegistrySummary: '/pharmacies/me/pharmacies/summary',
    ownedRegistryOptions: '/pharmacies/me/pharmacies/options',
    ownedRegistryLocations: '/pharmacies/me/pharmacies/locations',

    createDraft: '/pharmacies',

    ownedProfile: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/profile`,

    ownedVerification: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/send-for-verification`,

    ownedModeration: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/moderation-submission`,

    ownedCancelReview: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/cancel-review`,
    ownedLifecycleHistory: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/lifecycle-history`,

    ownedRequestReactivation: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/request-reactivation`,

    ownedDeleteDraft: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/draft`,

    newPaymentAvailability: '/pharmacies/me/payment-availability',

    ownedPaymentAvailability: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/payment-availability`,

    ownedDeactivationEligibility: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/deactivation-eligibility`,

    ownedPendingChanges: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/pending-changes`,

    ownedDeactivation: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/deactivate`,

    ownedSalesStatistics: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/sales-statistics`,

    ownedDocuments: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/documents`,

    ownedDocument: (pharmacyId: EntityId, documentId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}/documents/${segment(documentId)}`,

    ownedRegistryDetail: (pharmacyId: EntityId) =>
      `/pharmacies/me/pharmacies/${segment(pharmacyId)}`,

    checkoutDetails: (pharmacyId: EntityId) =>
      `/pharmacies/${segment(pharmacyId)}/checkout-details`,

    reviews: (pharmacyId: EntityId) =>
      `/pharmacies/${segment(pharmacyId)}/reviews`,

    favorite: (pharmacyId: EntityId) =>
      `/pharmacies/${segment(pharmacyId)}/favorite`,
  },

  products: {
    list: '/products',
    managementList: '/products/management',
    managementStatistics: '/products/management/statistics',
    managementFilters: '/products/management/filters',

    managementDetails: (productId: EntityId) =>
      `/products/management/${segment(productId)}`,

    managementPhoto: (
      productId: EntityId,
      mediaId: EntityId,
      size: 'thumb' | 'medium' | 'large'
    ) =>
      `/products/management/${segment(productId)}/photo/${segment(mediaId)}/${segment(size)}`,

    managementReviews: (productId: EntityId) =>
      `/products/management/${segment(productId)}/reviews`,

    favorites: '/products/favorites',
    favoriteIds: '/products/favorites/ids',
    filters: '/products/filters',
    details: (productId: EntityId) => `/products/${segment(productId)}`,

    myPharmacy: (productId: EntityId) =>
      `/products/${segment(productId)}/my-pharmacy`,

    stockMovements: (productId: EntityId) =>
      `/products/${segment(productId)}/stock-movements`,

    reviews: (productId: EntityId) => `/products/${segment(productId)}/reviews`,

    favorite: (productId: EntityId) =>
      `/products/${segment(productId)}/favorite`,
  },

  cart: {
    current: '/cart',
    addItem: '/cart/items',
    item: (cartItemId: EntityId) => `/cart/items/${segment(cartItemId)}`,

    pharmacy: (pharmacyId: EntityId) =>
      `/cart/pharmacies/${segment(pharmacyId)}`,

    clear: '/cart/clear',
  },

  orders: {
    checkout: '/orders/checkout',
    list: '/orders',
    options: '/orders/options',
    salesStatistics: '/orders/sales-statistics',
    details: (orderId: EntityId) => `/orders/${segment(orderId)}`,
    status: (orderId: EntityId) => `/orders/${segment(orderId)}/status`,
    cancel: (orderId: EntityId) => `/orders/${segment(orderId)}/cancel`,
    comments: (orderId: EntityId) => `/orders/${segment(orderId)}/comments`,

    comment: (orderId: EntityId, commentId: EntityId) =>
      `/orders/${segment(orderId)}/comments/${segment(commentId)}`,
  },

  clients: {
    list: '/clients',
    details: (clientId: EntityId) => `/clients/${segment(clientId)}`,

    pharmacies: (clientId: EntityId) =>
      `/clients/${segment(clientId)}/pharmacies`,

    products: (clientId: EntityId) => `/clients/${segment(clientId)}/products`,

    orderStatistics: (clientId: EntityId) =>
      `/clients/${segment(clientId)}/order-statistics`,

    salesStatistics: (clientId: EntityId) =>
      `/clients/${segment(clientId)}/sales-statistics`,
  },

  productRequests: {
    list: '/product-requests',
    statistics: '/product-requests/statistics',
    articleAvailability: '/product-requests/article-availability',
    details: (requestId: EntityId) => `/product-requests/${segment(requestId)}`,

    submit: (requestId: string) =>
      `/product-requests/${segment(requestId)}/submit`,

    cancel: (requestId: string) =>
      `/product-requests/${segment(requestId)}/cancel`,

    documentUpload: '/product-requests/documents',

    documentDownload: (requestId: EntityId, documentId: EntityId) =>
      `/product-requests/${segment(requestId)}/documents/${segment(documentId)}`,
  },

  pharmacyNotes: {
    list: (entityType: PharmacyNoteEntityType, entityId: EntityId) =>
      `/pharmacy-notes/${segment(entityType)}/${segment(entityId)}`,

    details: (
      entityType: PharmacyNoteEntityType,
      entityId: EntityId,
      noteId: EntityId
    ) =>
      `/pharmacy-notes/${segment(entityType)}/${segment(entityId)}/${segment(noteId)}`,
  },
} as const;
