'use client';

import {
  CircleCheckBig,
  Clock3,
  ImageOff,
  Mail,
  Phone,
  UserRound,
} from 'lucide-react';

import { formatDateTime } from '@e-pharmacy/utils/date';
import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';

import { ResponsivePhoto, isPublicManagedPhotoUrl } from '@e-pharmacy/ui/media';
import { CopyButton } from '@e-pharmacy/ui/primitives';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { useToast } from '@e-pharmacy/ui/feedback';

import { OwnerStatusActivity } from './OwnerStatusActivity';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type Props = Readonly<{
  detail: AdminPharmacyOwnerDetail | null;
  isLoading: boolean;
}>;

//===================================================================

function formatOwnerDate(value: string): string {
  return formatDateTime(value) ?? '—';
}

//===================================================================

export function OwnerPersonalInformationTab({ detail, isLoading }: Props) {
  const toast = useToast();

  const copyContact = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);

      toast.success(`${label} copied.`);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}.`);
    }
  };

  return (
    <div className={css.personalTabStack}>
      <ProfileSectionHeader
        title="Personal information"
        titleId="owner-personal-information-title"
        description="Review the pharmacy owner's account identity and read-only contact details."
        icon={<UserRound size={22} />}
      />

      {isLoading || !detail ? (
        <ProfileResourceState
          variant="loading"
          title="Loading personal information"
          description="Please wait while the pharmacy owner details are loaded."
        />
      ) : (
        <>
          <div className={css.detailsGrid}>
            <section className={css.visualCard} aria-label="Owner photo">
              {detail.pictureUrl ? (
                <span className={css.imageFrame}>
                  <ResponsivePhoto
                    as="span"
                    preset="detail"
                    src={detail.pictureUrl}
                    alt={detail.name}
                    className={css.ownerImage}
                    sizes="(min-width: 1440px) 504px, (min-width: 768px) 662px, min(303px, calc(100vw - 72px))"
                    unoptimized={!isPublicManagedPhotoUrl(detail.pictureUrl)}
                  />
                </span>
              ) : (
                <div className={css.imagePlaceholder}>
                  <div
                    className={css.imagePlaceholderVisual}
                    aria-hidden="true"
                  >
                    <span className={css.imagePlaceholderIcon}>
                      <UserRound size={58} />
                    </span>

                    <span className={css.imagePlaceholderBadge}>
                      <ImageOff size={16} />
                    </span>
                  </div>

                  <div className={css.imagePlaceholderCopy}>
                    <strong>No profile photo yet</strong>

                    <span>
                      The pharmacy owner has not uploaded a profile photo.
                    </span>
                  </div>
                </div>
              )}
            </section>

            <section
              className={css.detailsCard}
              aria-labelledby="owner-personal-information-title"
            >
              <dl className={css.detailsList}>
                <div>
                  <dt>Account status</dt>

                  <dd>
                    <StatusBadge {...USER_STATUS_PRESENTATION[detail.status]} />
                  </dd>
                </div>

                <div>
                  <dt>Owner ID</dt>
                  <dd>{detail.id}</dd>
                </div>

                <div>
                  <dt>Name</dt>
                  <dd>{detail.name}</dd>
                </div>

                <div>
                  <dt>Email</dt>

                  <dd>
                    <span className={css.contactValue}>
                      <Mail size={17} aria-hidden="true" />

                      <a
                        className={css.contactText}
                        href={`mailto:${detail.email}`}
                      >
                        {detail.email}
                      </a>

                      <CopyButton
                        label={`Copy owner email: ${detail.email}`}
                        onClick={() => void copyContact(detail.email, 'Email')}
                      />
                    </span>
                  </dd>
                </div>

                <div>
                  <dt>Phone</dt>

                  <dd>
                    <span className={css.contactValue}>
                      <Phone size={17} aria-hidden="true" />

                      <a
                        className={css.contactText}
                        href={`tel:${detail.phone}`}
                      >
                        {detail.phone}
                      </a>

                      <CopyButton
                        label={`Copy owner phone: ${detail.phone}`}
                        onClick={() => void copyContact(detail.phone, 'Phone')}
                      />
                    </span>
                  </dd>
                </div>

                <div>
                  <dt>Registration date</dt>

                  <dd>
                    <span className={css.detailValueWithIcon}>
                      <CircleCheckBig size={17} aria-hidden="true" />

                      <time dateTime={detail.registeredAt}>
                        {formatOwnerDate(detail.registeredAt)}
                      </time>
                    </span>
                  </dd>
                </div>

                <div>
                  <dt>Last personal data change</dt>

                  <dd>
                    <span className={css.detailValueWithIcon}>
                      <Clock3 size={17} aria-hidden="true" />

                      <time dateTime={detail.lastPersonalDataUpdateAt}>
                        {formatOwnerDate(detail.lastPersonalDataUpdateAt)}
                      </time>
                    </span>
                  </dd>
                </div>
              </dl>

              {detail.status === 'blocked' ? (
                <div
                  className={`${css.statusSummary} ${css.statusSummaryBlocked}`}
                >
                  <strong>Blocked owner</strong>

                  <p>
                    {detail.statusReason ||
                      'The owner account is blocked and cannot access pharmacy management.'}
                  </p>
                </div>
              ) : detail.status === 'active' ? (
                <div
                  className={`${css.statusSummary} ${css.statusSummaryActive}`}
                >
                  <strong>Active owner</strong>

                  <p>
                    The owner account is active and can access pharmacy
                    management without account restrictions.
                  </p>
                </div>
              ) : (
                <div className={`${css.statusSummary} ${css.statusSummaryNew}`}>
                  <strong>New owner</strong>

                  <p>
                    The account is waiting for the first linked pharmacy to
                    complete verification or moderation before it becomes
                    active.
                  </p>
                </div>
              )}
            </section>
          </div>
          <OwnerStatusActivity detail={detail} />
        </>
      )}
    </div>
  );
}
