import type {
  AdminAuditActor,
  AdminAuditListItem,
  AdminAuditSection,
} from './admin-audit';

//===================================================================

export type AuditLocation = Readonly<{
  section: AdminAuditSection;
  label: string;
  href?: string;
}>;

//===================================================================

export type AuditPageLocation = AuditLocation & Readonly<{ entityId: string }>;

//===================================================================

export type AuditNavigation = Readonly<{
  orderProductHref?: (productId: string) => string | null;
  actorHref: (actor: AdminAuditActor) => string | null;
  sectionLocation: (item: AdminAuditListItem) => AuditLocation;
  pageLocation: (item: AdminAuditListItem) => AuditPageLocation | null;
}>;
