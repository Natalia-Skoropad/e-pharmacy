import type { AdminAuditActor } from '@e-pharmacy/validation/audit';
import type { AuditNavigation } from '@e-pharmacy/validation/audit';

import {
  getAuditActorStatusPresentation,
  getAdminAuditActorTypeLabel,
} from '@e-pharmacy/validation/audit';

import { formatInitials } from '../../data-display';
import { TableImagePreview } from '../../media';
import { TextActionButton } from '../../primitives';
import { StatusBadge } from '../../statistics';

import css from './ActivityHistory.module.css';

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

  const isInlineStatus = statusPlacement === 'inline';

  const name = href ? (
    <TextActionButton className={css.actorIdentityNameLink} href={href}>
      {actorLabel}
    </TextActionButton>
  ) : (
    <span className={css.actorIdentityName}>{actorLabel}</span>
  );

  return (
    <span className={css.employeeCell}>
      <span
        className={`${css.actorIdentityMain} ${
          isInlineStatus ? css.actorIdentityMainInline : ''
        }`}
      >
        {showPhoto ? (
          <TableImagePreview
            className={css.actorIdentityPhoto}
            src={actor?.pictureUrl ?? currentPhotoUrl}
            alt={`${actorNameSnapshot} photo`}
            fallback={formatInitials(actorNameSnapshot, 'A')}
            size={photoSize}
          />
        ) : null}

        <span
          className={`${css.actorIdentityCopy} ${
            isInlineStatus ? css.actorIdentityCopyInline : ''
          }`}
        >
          <span
            className={`${css.actorIdentityNameRow} ${
              isInlineStatus ? css.actorIdentityNameRowInline : ''
            }`}
          >
            {name}
            {isInlineStatus ? status : null}
          </span>

          {statusPlacement === 'stacked' ? status : null}
        </span>
      </span>
    </span>
  );
}
