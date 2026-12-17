'use client';

import { useMemo } from 'react';
import { ShoppingBag, Boxes, Wallet } from 'lucide-react';

import type { ClientAccountStatus } from '@e-pharmacy/types/auth';
import { formatAmount } from '@e-pharmacy/utils/money';

import {
  DataTable,
  formatInitials,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '../../data-display';

import { InfoTooltip, OrderMetricsTooltip } from '../../overlays';
import { TableImagePreview } from '../../media';
import { TextActionButton } from '../../primitives';
import { StatusBadge, type StatusTone } from '../../statistics';

import css from './ClientRegistryTable.module.css';

//===================================================================

// Presentation-only shared row contract. Date semantics and routes are owned
// by the cabinet adapter (registration in Admin, first association in Pharmacy).
type RegistryRow = Readonly<{
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  successfulOrdersCount: number;
  successfulOrdersAmount: number;
  productQuantity?: number;
  status: ClientAccountStatus;
}>;

//===================================================================

type ClientRegistryTableProps<T extends RegistryRow> = Readonly<{
  clients: readonly T[];
  emptyMessage: string;
  isLoading?: boolean;
  showProductQuantity?: boolean;
  getLastOrderDate?: (client: T) => string | null;
  addedDateLabel?: readonly [string, string];
  getAddedDate: (client: T) => string | null;
  getClientHref: (client: T) => string;
  getImageSrc: (client: T) => string | undefined;
  getClientDisplayName: (client: T) => string;

  statusPresentation: Readonly<
    Record<ClientAccountStatus, { label: string; tone: StatusTone }>
  >;
}>;

//===================================================================

function AddedDate({ value }: Readonly<{ value: string | null }>) {
  if (!value) return 'Not specified';

  return <TableDateTime value={value} />;
}

//===================================================================

export function ClientRegistryTable<T extends RegistryRow>({
  clients,
  emptyMessage,
  isLoading = false,
  showProductQuantity = false,
  getLastOrderDate,
  addedDateLabel,
  getAddedDate,
  getClientHref,
  getImageSrc,
  getClientDisplayName,
  statusPresentation,
}: ClientRegistryTableProps<T>) {
  const columns = useMemo<Array<DataTableColumn<T>>>(() => {
    return [
      {
        key: 'firstOrderAt',

        title: (
          <TableHeaderTitle parts={addedDateLabel ?? ['Client', 'added']} />
        ),

        render: (client) => <AddedDate value={getAddedDate(client)} />,
        width: '60px',
      },
      {
        key: 'photo',
        title: <TableHeaderTitle parts={['Client', 'photo']} />,

        render: (client) => (
          <TableImagePreview
            src={getImageSrc(client)}
            alt={`${client.name} photo`}
            fallback={formatInitials(client.name, 'C')}
          />
        ),
      },
      {
        key: 'clientId',
        title: <TableHeaderTitle parts={['Client', 'ID']} />,
        width: '80px',

        render: (client) => (
          <TextActionButton
            className={css.breakableLink}
            href={getClientHref(client)}
          >
            {client.id}
          </TextActionButton>
        ),
      },
      {
        key: 'name',
        title: <TableHeaderTitle parts={['Client', 'name']} />,

        render: (client) => (
          <TextActionButton
            className={css.breakableLink}
            href={getClientHref(client)}
          >
            {getClientDisplayName(client)}
          </TextActionButton>
        ),
      },
      {
        key: 'email',
        title: <TableHeaderTitle parts={['Client', 'email']} />,

        render: (client) => (
          <span className={css.breakableText}>{client.email || '—'}</span>
        ),
      },
      {
        key: 'phone',
        title: <TableHeaderTitle parts={['Client', 'phone']} />,
        render: (client) => client.phone || '—',
      },
      {
        key: 'address',
        title: <TableHeaderTitle parts={['Client', 'address']} />,

        render: (client) => {
          if (!client.address) return '—';

          const characters = Array.from(client.address);

          return characters.length > 50 ? (
            <span className={css.breakableText} title={client.address}>
              {characters.slice(0, 50).join('')}…
            </span>
          ) : (
            <span className={css.breakableText}>{client.address}</span>
          );
        },
      },
      {
        key: 'successfulOrdersCount',

        title: (
          <span className={css.headerWithHelp}>
            <TableHeaderTitle parts={['Orders', 'count']} />
            {showProductQuantity ? (
              <InfoTooltip
                label="Product orders count explanation"
                title="Product purchase metrics"
                icon={<ShoppingBag size={20} aria-hidden="true" />}
                escapeOverflow
                preferTopLayer
                items={[
                  {
                    title: 'Successful orders',
                    description:
                      'Number of completed orders containing this product. Each order counts once, regardless of quantity.',
                    icon: <ShoppingBag size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Products quantity',
                    description:
                      'Total units of this product across the client’s successful orders, not the number of orders.',
                    icon: <Boxes size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Orders amount, ₴',
                    description:
                      'Sum of this product’s line totals in completed orders, excluding other products in those orders.',
                    icon: <Wallet size={17} aria-hidden="true" />,
                  },
                ]}
              />
            ) : (
              <OrderMetricsTooltip scope="client" preferTopLayer />
            )}
          </span>
        ),

        render: (client) => client.successfulOrdersCount,
      },

      ...(showProductQuantity
        ? [
            {
              key: 'productQuantity',
              title: <TableHeaderTitle parts={['Products', 'quantity']} />,
              render: (client: T) => client.productQuantity ?? 0,
            } satisfies DataTableColumn<T>,
          ]
        : []),
      {
        key: 'successfulOrdersAmount',
        title: <TableHeaderTitle parts={['Orders', 'amount, ₴']} />,
        render: (client) => formatAmount(client.successfulOrdersAmount) ?? '—',
      },

      ...(getLastOrderDate
        ? [
            {
              key: 'lastOrderAt',
              title: <TableHeaderTitle parts={['Last order', 'date']} />,

              render: (client: T) => (
                <AddedDate value={getLastOrderDate(client)} />
              ),
            } satisfies DataTableColumn<T>,
          ]
        : []),
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Client', 'status']} />,

        render: (client) => (
          <StatusBadge {...statusPresentation[client.status]} />
        ),
      },
    ];
  }, [
    showProductQuantity,
    getLastOrderDate,
    addedDateLabel,
    getAddedDate,
    getClientHref,
    getImageSrc,
    getClientDisplayName,
    statusPresentation,
  ]);

  return (
    <DataTable
      columns={columns}
      items={clients}
      getItemKey={(client) => client.id}
      isLoading={isLoading}
      minWidth={getLastOrderDate ? 1100 : 960}
      labels={{
        loading: 'Loading clients...',
        empty: emptyMessage,
      }}
    />
  );
}
