import {
  Boxes,
  Building2,
  FilePlus2,
  ShoppingBag,
  UsersRound,
} from 'lucide-react';

import type { AdminPharmacyOwnerOverviewStatistics } from '@e-pharmacy/types/admin';
import { formatMoney } from '@e-pharmacy/utils/money';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
  type StatsCardTone,
} from '@e-pharmacy/ui/statistics';

import type { AdminAccess } from '@/lib/permissions/admin-access';
import { canAdmin } from '@/lib/permissions/can-admin';

import {
  ADMIN_PERMISSIONS,
  type AdminPermission,
} from '@/lib/permissions/admin-permissions';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type Props = Readonly<{
  access: AdminAccess;
  statistics: AdminPharmacyOwnerOverviewStatistics | null;
}>;

//===================================================================

const CARDS = [
  {
    key: 'pharmacies',
    title: 'Pharmacies',
    permission: ADMIN_PERMISSIONS.pharmacies.view,
    tone: 'blue',
    icon: Building2,
  },
  {
    key: 'clients',
    title: 'Clients',
    permission: ADMIN_PERMISSIONS.clients.view,
    tone: 'purple',
    icon: UsersRound,
  },
  {
    key: 'orders',
    title: 'Successful orders',
    permission: ADMIN_PERMISSIONS.orders.view,
    tone: 'green',
    icon: ShoppingBag,
  },
  {
    key: 'products',
    title: 'Products',
    permission: ADMIN_PERMISSIONS.products.view,
    tone: 'orange',
    icon: Boxes,
  },
  {
    key: 'productRequests',
    title: 'Product requests',
    permission: ADMIN_PERMISSIONS.productRequests.view,
    tone: 'mustard',
    icon: FilePlus2,
  },
] as const satisfies readonly {
  key: keyof AdminPharmacyOwnerOverviewStatistics;
  title: string;
  permission: AdminPermission;
  tone: StatsCardTone;
  icon: typeof Building2;
}[];

//===================================================================

export function OwnerOverviewStatistics({ access, statistics }: Props) {
  if (!canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view)) return null;

  // The API omits unauthorized metrics. Also respect the current UI
  // permissions so a previously obtained value cannot be displayed after
  // permission loss. In particular, undefined is not a count of zero.
  const cards = CARDS.filter(
    (card) =>
      canAdmin(access, card.permission) &&
      (statistics === null || statistics[card.key] !== undefined)
  );

  if (!cards.length) return null;

  const columns = cards.length;
  const tabletColumns = Math.min(columns, 2);

  return (
    <div className={css.overviewStatistics}>
      {statistics === null ? (
        <StatsLoadingSkeleton
          count={columns}
          columns={columns}
          tabletColumns={tabletColumns}
          metaIndices={cards.flatMap((card, index) =>
            card.key === 'orders' ? [index] : []
          )}
          label="Loading pharmacy owner overview statistics"
        />
      ) : (
        <StatsGrid
          columns={columns}
          tabletColumns={tabletColumns}
          ariaLabel="Pharmacy owner overview statistics"
        >
          {cards.map((card) => {
            const value = statistics[card.key];
            if (value === undefined) return null;

            const Icon = card.icon;

            return (
              <StatsCard
                key={card.key}
                title={card.title}
                value={typeof value === 'number' ? value : value.count}
                meta={
                  typeof value === 'number'
                    ? undefined
                    : (formatMoney(value.amount) ?? undefined)
                }
                tone={card.tone}
                icon={<Icon size={26} aria-hidden="true" />}
                className={css.overviewCard}
              />
            );
          })}
        </StatsGrid>
      )}
    </div>
  );
}
