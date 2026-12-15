import { Mail, MapPin, Phone, UserRound } from 'lucide-react';

import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { formatShortDate } from '@e-pharmacy/utils/date';
import type { AdminClientDetailResponse } from '@e-pharmacy/types/admin';

import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { ShimmerImage } from '@e-pharmacy/ui/media';
import { PharmacyPhotoPlaceholder } from '@e-pharmacy/ui/media';

import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';
import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';

import css from './AdminClientDetailsPlaceholder.module.css';

//===================================================================

export function ClientInformationTab({
  client,
}: Readonly<{ client: AdminClientDetailResponse['client'] }>) {
  const clientImageSrc = getProductRequestImageSrc(
    client.photoUrl ?? undefined
  );

  const formatClientDate = (value: string | null) =>
    (value ? formatShortDate(value) : null) ?? 'Not specified';

  return (
    <div className={css.informationStack}>
      <div className={css.detailsGrid}>
        <section className={css.visualCard} aria-label="Client photo">
          {clientImageSrc ? (
            <span className={css.imageFrame}>
              <ShimmerImage
                src={clientImageSrc}
                alt={getAdminClientDisplayName(client)}
                className={css.clientImage}
                sizes="(min-width: 1440px) 44vw, (min-width: 768px) 360px, min(303px, calc(100vw - 72px))"
                unoptimized
              />
            </span>
          ) : (
            <PharmacyPhotoPlaceholder
              icon={UserRound}
              title="No client photo yet"
              description="The client has not uploaded a photo."
            />
          )}
        </section>

        <section className={css.detailsCard}>
          <dl className={css.detailsList}>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge {...USER_STATUS_PRESENTATION[client.status]} />
              </dd>
            </div>

            <div>
              <dt>Client ID</dt>
              <dd>{client.id}</dd>
            </div>

            <div>
              <dt>Email</dt>
              <dd>
                {client.email ? (
                  <a href={`mailto:${client.email}`}>
                    <Mail size={17} aria-hidden="true" />
                    {client.email}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>

            <div>
              <dt>Phone</dt>
              <dd>
                {client.phone ? (
                  <a href={`tel:${client.phone}`}>
                    <Phone size={17} aria-hidden="true" />
                    {client.phone}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>

            <div>
              <dt>Address</dt>
              <dd>
                {client.address ? (
                  <span className={css.detailValueWithIcon}>
                    <MapPin size={17} aria-hidden="true" />
                    {client.address}
                  </span>
                ) : (
                  '—'
                )}
              </dd>
            </div>

            <div>
              <dt>Registration date</dt>
              <dd>{formatClientDate(client.createdAt)}</dd>
            </div>
          </dl>

          {client.status === 'blocked' && client.statusReason ? (
            <div className={css.statusReason}>
              <strong>Inactive reason</strong>
              <p>{client.statusReason}</p>
            </div>
          ) : client.isDefault ? (
            <div className={`${css.statusReason} ${css.statusReasonActive}`}>
              <strong>Walk-in client</strong>
              <p>Service account for pharmacy counter sales.</p>
            </div>
          ) : client.status === 'active' ? (
            <div className={`${css.statusReason} ${css.statusReasonActive}`}>
              <strong>Active client</strong>
              <p>
                The client account is active and can place orders without
                additional account restrictions.
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
