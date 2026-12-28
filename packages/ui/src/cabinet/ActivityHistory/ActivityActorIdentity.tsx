import type { AdminAuditActor } from '@e-pharmacy/validation/audit';
import type { AuditNavigation } from '@e-pharmacy/validation/audit';

import {
  getAuditActorStatusPresentation,
  getAdminAuditActorTypeLabel,
} from '@e-pharmacy/validation/audit';

import { EntityTableCell, formatInitials } from '../../data-display';
import { StatusBadge } from '../../statistics';

//===================================================================

type ActivityActorIdentityProps = Readonly<{
  actor: AdminAuditActor | null | undefined;
  navigation: AuditNavigation;
  actorNameSnapshot: string;
  showPhoto?: boolean;
  currentPhotoUrl?: string;
  showStatus?: boolean;
  photoSize?: number;
  statusPlacement?: 'stacked' | 'inline';
}>;

//===================================================================

export function ActivityActorIdentity({
  actor,
  navigation,
  actorNameSnapshot,
  showPhoto = false,
  currentPhotoUrl,
  showStatus = true,
  photoSize = 34,
  statusPlacement = 'stacked',
}: ActivityActorIdentityProps) {
  const href = actor ? navigation.actorHref(actor) : null;

  const actorLabel = actor
    ? `${actorNameSnapshot} (${getAdminAuditActorTypeLabel(actor.actorType)})`
    : actorNameSnapshot;

  // When an actor was deleted we retain the immutable name snapshot.
  // Do not invent a user status ("Historical account" was not a real status).
  const status =
    showStatus && actor ? (
      <StatusBadge {...getAuditActorStatusPresentation(actor.status)} />
    ) : null;

  return (
    <EntityTableCell
      name={actorLabel}
      href={href}
      photo={
        showPhoto
          ? {
              src: actor?.pictureUrl ?? currentPhotoUrl,
              alt: `${actorNameSnapshot} photo`,
              fallback: formatInitials(actorNameSnapshot, 'A'),
              size: photoSize,
            }
          : undefined
      }
      status={status}
      statusPlacement={statusPlacement}
    />
  );
}
