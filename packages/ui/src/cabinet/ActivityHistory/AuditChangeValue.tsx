'use client';

import type { AdminAuditValue } from '@e-pharmacy/validation/audit';

import {
  formatAdminAuditValue,
  getAdminAuditStatusPresentation,
  getAuditOrderStatusPresentation,
  getAuditColorSwatch,
} from '@e-pharmacy/validation/audit';

import { WorkingHours } from '../../data-display';

import {
  OrderRejectionSourceBadge,
  PharmacyBlockSourceBadge,
  StatusBadge,
} from '../../statistics';

import { ResponsivePhoto, TableImagePreview } from '../../media';
import { TextActionButton } from '../../primitives';

import { AuditLongText } from './AuditLongText';

import css from './ActivityHistory.module.css';

//===================================================================

export function RenderAuditValue({
  value,
  field,
  isStatus = false,
  photoUrl,
  blockSource,
  rejectedByType,
  orderProductHref,
}: Readonly<{
  value: AdminAuditValue | undefined;
  field: string;
  isStatus?: boolean;
  photoUrl?: string | null;
  blockSource?: 'owner_deactivated' | 'admin_blocked';
  rejectedByType?: 'manager' | 'client';
  orderProductHref?: (id: string) => string | null;
}>) {
  const color = getAuditColorSwatch(value);

  const orderStatus =
    field === 'orderStatus' && typeof value === 'string'
      ? getAuditOrderStatusPresentation(value)
      : null;

  const status =
    orderStatus ??
    (isStatus && typeof value === 'string'
      ? getAdminAuditStatusPresentation(value)
      : null);

  return (
    <div className={css.changeValue}>
      {color ? (
        <span
          className={css.colorSwatch}
          style={{ backgroundColor: color }}
          aria-label={`Color ${color}`}
        />
      ) : null}
      {/^orderProducts(?:\.\d+)?$/.test(field) && Array.isArray(value) ? (
        value.map((entry: string, index: number) => {
          try {
            const product: unknown = JSON.parse(entry);

            if (!product || typeof product !== 'object')
              return <span key={index}>{entry}</span>;

            const { productId, name, unitPrice, quantity, image } =
              product as Record<string, unknown>;

            if (
              typeof productId !== 'string' ||
              !/^[a-f0-9]{24}$/i.test(productId) ||
              typeof name !== 'string' ||
              typeof unitPrice !== 'number' ||
              typeof quantity !== 'number'
            )
              return <span key={index}>{entry}</span>;

            const href = orderProductHref?.(productId);

            const imageSrc =
              typeof image === 'string' &&
              (/^\/images\/seed\/products\/[a-zA-Z0-9_./-]+$/.test(image) ||
                /^\/api\/media\/[a-f0-9]{24}\/(?:thumb|medium|large)$/i.test(
                  image
                )) &&
              !image.includes('..')
                ? image
                : undefined;

            const label = `${name} (${unitPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴, ${quantity} items)`;

            return (
              <span key={index} className={css.sectionLink}>
                <TableImagePreview src={imageSrc} alt={name} size={30} />
                {href ? (
                  <TextActionButton href={href}>{label}</TextActionButton>
                ) : (
                  <span>{label}</span>
                )}
              </span>
            );
          } catch {
            return <span key={index}>{entry}</span>;
          }
        })
      ) : field === 'photoFingerprint' ? (
        photoUrl ? (
          <span className={css.auditPhotoPreview}>
            <ResponsivePhoto
              preset="table"
              src={photoUrl}
              alt="Pharmacy photo at this change"
              sizes="110px"
              unoptimized
            />
          </span>
        ) : (
          <span className={css.auditPhotoUnavailable}>
            {value === null
              ? 'No pharmacy photo'
              : 'Historical photo preview unavailable'}
          </span>
        )
      ) : status ? (
        <>
          <StatusBadge {...status} />
          {orderStatus ? (
            <OrderRejectionSourceBadge
              status={typeof value === 'string' ? value : ''}
              rejectedByType={rejectedByType}
            />
          ) : (
            <PharmacyBlockSourceBadge
              status={typeof value === 'string' ? value : ''}
              blockSource={blockSource}
            />
          )}
        </>
      ) : field === 'workingHours' &&
        typeof value === 'string' &&
        value.trim() ? (
        <WorkingHours value={value} />
      ) : [
          'description',
          'shortDescription',
          'text',
          'fullDescription',
          'pharmacyComment',
        ].includes(field) && typeof value === 'string' ? (
        <AuditLongText key={value} value={value} />
      ) : (
        formatAdminAuditValue(value)
      )}
    </div>
  );
}
