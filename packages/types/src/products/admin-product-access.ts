/** Admin-only capabilities; not a substitute for server-side authorization. */
export type AdminProductAccess = Readonly<{
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canCreateFromRequest: boolean;
  canActivateFromRequest: boolean;
  canDeleteFromRequest: boolean;
  canViewPharmacies: boolean;
  canViewOwners: boolean;
  canViewClients: boolean;
  canViewOrders: boolean;
  canViewRequests: boolean;
  canViewReviews: boolean;
  canViewActivity: boolean;
}>;
