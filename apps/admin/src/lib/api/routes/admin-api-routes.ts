import { localAuthApiRoutes } from '@e-pharmacy/next-api/contracts';

//===================================================================

export const adminApiRoutes = {
  orders: {
    list: '/api/admin/orders',
    options: '/api/admin/orders/options',
    details: (id: string) => `/api/admin/orders/${encodeURIComponent(id)}`,

    delivery: (id: string) =>
      `/api/admin/orders/${encodeURIComponent(id)}/delivery`,

    payment: (id: string) =>
      `/api/admin/orders/${encodeURIComponent(id)}/payment`,
  },

  clients: {
    list: '/api/admin/clients',

    comments: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/comments`,

    comment: (id: string, commentId: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,

    options: '/api/admin/clients/options',
    details: (id: string) => `/api/admin/clients/${encodeURIComponent(id)}`,

    status: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/status`,

    pharmacies: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/pharmacies`,

    products: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/products`,

    salesStatistics: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/sales-statistics`,

    orderStatistics: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/order-statistics`,

    activity: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/activity`,

    activityActors: (id: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/activity/actors`,

    activityDetail: (id: string, auditLogId: string) =>
      `/api/admin/clients/${encodeURIComponent(id)}/activity/${encodeURIComponent(auditLogId)}`,
  },

  products: {
    access: '/api/admin/products/access',
    categories: '/api/admin/products/categories',
    list: '/api/admin/products',
    options: '/api/admin/products/options',
    categoryOptions: '/api/admin/products/category-options',
    pharmacyOptions: '/api/admin/products/pharmacy-options',
    statistics: '/api/admin/products/statistics',
    details: (id: string) => `/api/admin/products/${encodeURIComponent(id)}`,

    salesStatistics: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/sales-statistics`,

    clients: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/clients`,

    clientOptions: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/client-options`,

    pharmacies: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/pharmacies`,

    status: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/status`,

    source: (id: string) =>
      `/api/admin/products/source/${encodeURIComponent(id)}`,

    uploadDocument: '/api/admin/products/documents',

    document: (id: string, documentId: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}`,

    photo: (id: string, size: 'thumb' | 'medium' | 'large') =>
      `/api/admin/products/${encodeURIComponent(id)}/photo/${size}`,

    comments: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/comments`,

    comment: (id: string, commentId: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,

    activity: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/activity`,

    activityActors: (id: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/activity/actors`,

    activityDetail: (id: string, auditLogId: string) =>
      `/api/admin/products/${encodeURIComponent(id)}/activity/${encodeURIComponent(auditLogId)}`,
  },

  productRequests: {
    comments: (id: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}/comments`,

    comment: (id: string, commentId: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,

    activity: (id: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}/activity`,

    activityActors: (id: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}/activity/actors`,

    activityDetail: (id: string, auditLogId: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}/activity/${encodeURIComponent(auditLogId)}`,

    list: '/api/admin/product-requests',
    statistics: '/api/admin/product-requests/statistics',
    ownerOptions: '/api/admin/product-requests/owner-options',
    categories: '/api/admin/product-requests/categories',

    details: (id: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}`,

    status: (id: string) =>
      `/api/admin/product-requests/${encodeURIComponent(id)}/status`,
  },

  adminAccess: {
    current: '/api/admin/access/me',
  },

  adminEmployees: {
    myProfile: '/api/admin/employees/me/profile',
    myDocuments: '/api/admin/employees/me/documents',

    myDocument: (documentId: string) =>
      `/api/admin/employees/me/documents/${encodeURIComponent(documentId)}`,

    myComments: '/api/admin/employees/me/comments',

    myComment: (commentId: string) =>
      `/api/admin/employees/me/comments/${encodeURIComponent(commentId)}`,
  },

  pharmacyDocuments: {
    list: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/documents`,

    download: (pharmacyId: string, documentId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/documents/${encodeURIComponent(documentId)}`,
  },

  pharmacyComments: {
    list: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/comments`,

    detail: (pharmacyId: string, commentId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/comments/${encodeURIComponent(commentId)}`,
  },

  pharmacyDetail: {
    details: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}`,

    salesStatistics: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/sales-statistics`,

    decision: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/moderation-decisions`,

    status: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/status`,

    corrections: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/review/corrections`,
  },

  pharmacyActivity: {
    list: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/activity`,

    actors: (pharmacyId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/activity/actors`,

    details: (pharmacyId: string, auditLogId: string) =>
      `/api/admin/pharmacies/${encodeURIComponent(pharmacyId)}/activity/${encodeURIComponent(auditLogId)}`,
  },

  pharmacyRegistry: {
    list: '/api/admin/pharmacies',
    summary: '/api/admin/pharmacies/summary',
    options: '/api/admin/pharmacies/options',
    locations: '/api/admin/pharmacies/locations',
    ownerOptions: '/api/admin/pharmacies/owner-options',
  },

  pharmacyOwners: {
    list: '/api/admin/pharmacy-owners',
    summary: '/api/admin/pharmacy-owners/summary',
    options: '/api/admin/pharmacy-owners/options',

    details: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}`,

    status: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/status`,

    pharmacies: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/pharmacies`,

    pharmacyOptions: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/pharmacies/options`,

    pharmacyLocations: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/pharmacies/locations`,

    salesStatistics: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/sales-statistics`,

    sessions: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/sessions`,

    documents: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/documents`,

    document: (ownerId: string, documentId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/documents/${encodeURIComponent(documentId)}`,

    comments: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/comments`,

    comment: (ownerId: string, commentId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/comments/${encodeURIComponent(commentId)}`,

    activity: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/activity`,

    activityActors: (ownerId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/activity/actors`,

    activityDetail: (ownerId: string, auditLogId: string) =>
      `/api/admin/pharmacy-owners/${encodeURIComponent(ownerId)}/activity/${encodeURIComponent(auditLogId)}`,
  },

  productCategories: {
    list: '/api/admin/product-categories',

    details: (categoryId: string) =>
      `/api/admin/product-categories/${encodeURIComponent(categoryId)}`,
  },

  positions: {
    list: '/api/admin/positions',

    details: (positionId: string) =>
      `/api/admin/positions/${encodeURIComponent(positionId)}`,
  },

  audit: {
    list: '/api/admin/audit',
    actors: '/api/admin/audit/actors',

    details: (auditLogId: string) =>
      `/api/admin/audit/${encodeURIComponent(auditLogId)}`,
  },

  auth: {
    current: localAuthApiRoutes.current,
    login: localAuthApiRoutes.login,
    logout: localAuthApiRoutes.logout,
    logoutAll: localAuthApiRoutes.logoutAll,
    password: localAuthApiRoutes.password,
    sessions: localAuthApiRoutes.sessions,
    session: localAuthApiRoutes.session,
    passwordResetRequest: localAuthApiRoutes.passwordResetRequest,
    passwordResetConfirm: localAuthApiRoutes.passwordResetConfirm,
  },
} as const;
