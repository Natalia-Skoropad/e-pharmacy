import {
  Boxes,
  PackageSearch,
  Building2,
  FilePenLine,
  FilePlus2,
  FileText,
  MessageSquareText,
  BriefcaseBusiness,
  ShoppingBag,
  Tags,
  UserCog,
  Users,
} from 'lucide-react';

import type {
  AdminAuditListItem,
  AdminAuditSection,
} from '@e-pharmacy/validation/audit';

import type { AuditNavigation } from '@e-pharmacy/validation/audit';

import { formatInitials } from '../../data-display';
import { TableImagePreview } from '../../media';
import { TextActionButton } from '../../primitives';

import css from './ActivityHistory.module.css';

//===================================================================

function SectionIcon({ section }: Readonly<{ section: AdminAuditSection }>) {
  const props = { size: 16, 'aria-hidden': true as const };

  switch (section) {
    case 'profile':
      return <UserCog {...props} />;
    case 'pharmacyOwners':
      return <UserCog {...props} />;
    case 'pharmacies':
      return <Building2 {...props} />;
    case 'ownProducts':
      return <Boxes {...props} />;
    case 'products':
      return <PackageSearch {...props} />;
    case 'productRequests':
      return <FilePlus2 {...props} />;
    case 'clients':
      return <Users {...props} />;
    case 'orders':
      return <ShoppingBag {...props} />;
    case 'productReviews':
    case 'pharmacyReviews':
      return <MessageSquareText {...props} />;
    case 'employees':
      return <UserCog {...props} />;
    case 'positions':
      return <BriefcaseBusiness {...props} />;
    case 'sitePages':
      return <FileText {...props} />;
    case 'categories':
      return <Tags {...props} />;
    default:
      return <FilePenLine {...props} />;
  }
}

//===================================================================

type ActivitySectionLinkProps = Readonly<{
  item: AdminAuditListItem;
  navigation: AuditNavigation;
}>;

//===================================================================

export function ActivitySectionLink({
  item,
  navigation,
}: ActivitySectionLinkProps) {
  const location = navigation.sectionLocation(item);

  return (
    <span className={css.sectionLink}>
      <span className={css.sectionIcon} aria-hidden="true">
        <SectionIcon section={location.section} />
      </span>
      {location.href ? (
        <TextActionButton
          className={css.actorIdentityNameLink}
          href={location.href}
        >
          {location.label}
        </TextActionButton>
      ) : (
        <span>{location.label}</span>
      )}
    </span>
  );
}

//===================================================================

export function ActivityPageLink({
  item,
  navigation,
  photoUrl,
  pageName,
}: ActivitySectionLinkProps &
  Readonly<{ photoUrl?: string; pageName?: string }>) {
  const location = navigation.pageLocation(item);

  if (!location) return <span className={css.pageLinkEmpty}>—</span>;

  return (
    <span className={css.sectionLink}>
      {location.section === 'clients' ||
      location.section === 'ownProducts' ||
      location.section === 'products' ||
      location.section === 'pharmacies' ||
      location.section === 'pharmacyOwners' ||
      location.section === 'employees' ||
      location.section === 'productRequests' ? (
        <TableImagePreview
          src={photoUrl}
          alt=""
          fallback={formatInitials(pageName ?? location.label, 'P')}
          size={22}
        />
      ) : (
        <span className={css.sectionIcon} aria-hidden="true">
          <SectionIcon section={location.section} />
        </span>
      )}
      {location.href ? (
        <TextActionButton
          className={css.actorIdentityNameLink}
          href={location.href}
        >
          {pageName ?? location.label}
        </TextActionButton>
      ) : (
        <span>{pageName ?? location.label}</span>
      )}
    </span>
  );
}
