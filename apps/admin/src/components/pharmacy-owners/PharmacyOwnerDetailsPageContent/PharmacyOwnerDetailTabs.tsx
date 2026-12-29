'use client';

import {
  UserRound,
  ChartNoAxesCombined,
  Building2,
  Boxes,
  Users,
  ShoppingBag,
  FilePlus2,
  Files,
  MessageSquareText,
  History,
  MonitorSmartphone,
} from 'lucide-react';

import { Tabs, type TabItem } from '@e-pharmacy/ui/navigation';

import type { AdminAccess } from '@/lib/permissions/admin-access';

import type { AdminPharmacyOwnerDetailTab } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';
import { canViewPharmacyOwnerTab } from '@/lib/pharmacy-owners/admin-pharmacy-owner-permissions';

//===================================================================

type Props = Readonly<{
  access: AdminAccess | null | undefined;
  activeTab: AdminPharmacyOwnerDetailTab;
  onChange: (tab: AdminPharmacyOwnerDetailTab) => void;
}>;

//===================================================================

export function PharmacyOwnerDetailTabs({
  access,
  activeTab,
  onChange,
}: Props) {
  const tabs: Array<TabItem<AdminPharmacyOwnerDetailTab>> = [
    {
      value: 'personal',
      label: 'Personal info',
      icon: <UserRound size={17} aria-hidden="true" />,
    },
    {
      value: 'statistics',
      label: 'Statistics',
      icon: <ChartNoAxesCombined size={17} aria-hidden="true" />,
    },
    {
      value: 'pharmacies',
      label: 'Pharmacies',
      icon: <Building2 size={17} aria-hidden="true" />,
    },
    {
      value: 'products',
      label: 'Products',
      icon: <Boxes size={17} aria-hidden="true" />,
    },
    {
      value: 'clients',
      label: 'Clients',
      icon: <Users size={17} aria-hidden="true" />,
    },
    {
      value: 'orders',
      label: 'Orders',
      icon: <ShoppingBag size={17} aria-hidden="true" />,
    },
    {
      value: 'product-requests',
      label: 'Product requests',
      icon: <FilePlus2 size={17} aria-hidden="true" />,
    },
    {
      value: 'documents',
      label: 'Documents',
      icon: <Files size={17} aria-hidden="true" />,
    },
    {
      value: 'comments',
      label: 'Comments',
      icon: <MessageSquareText size={17} aria-hidden="true" />,
    },
    {
      value: 'activity',
      label: 'Activity history',
      icon: <History size={17} aria-hidden="true" />,
    },
    {
      value: 'sessions',
      label: 'Active sessions',
      icon: <MonitorSmartphone size={17} aria-hidden="true" />,
    },
  ];

  return (
    <Tabs
      idBase="pharmacy-owner-details"
      items={tabs.filter((tab) => canViewPharmacyOwnerTab(access, tab.value))}
      activeValue={activeTab}
      ariaLabel="Pharmacy owner details tabs"
      mobileVisibleCount={1}
      tabletVisibleCount={4}
      onChange={onChange}
    />
  );
}
