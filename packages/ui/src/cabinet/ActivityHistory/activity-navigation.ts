import type {
  AdminAuditActor,
  AdminAuditListItem,
  AdminAuditSection,
} from '@e-pharmacy/validation/audit';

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
  actorHref: (actor: AdminAuditActor) => string | null;
  sectionLocation: (item: AdminAuditListItem) => AuditLocation;
  pageLocation: (item: AdminAuditListItem) => AuditPageLocation | null;
}>;
