import {
  Building2,
  Search,
  ShoppingBag,
  UserCog,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

import type { AdminOrderScopeSelectorKind } from '@/lib/orders/admin-order-scope-options';

//===================================================================

type HelpItem = Readonly<{
  title: string;
  description: string;
  Icon: LucideIcon;
}>;

type Presentation = Readonly<{
  label: string;
  allLabel: string;
  plural: string;
  unavailableLabel: string;
  placeholder: string;
  initials: string;
  Icon: LucideIcon;
  help: readonly HelpItem[];
}>;

//===================================================================

const ownerDependency: HelpItem = {
  title: 'Select an owner first',

  description:
    'Pharmacy search is disabled until you select a pharmacy owner. Only pharmacies belonging to that owner can be selected. Clearing or changing the owner resets the pharmacy, client and order filters.',

  Icon: UserCog,
};

//===================================================================

export function getAdminOrderScopePresentation(
  kind: AdminOrderScopeSelectorKind,
  maySearchProfile: boolean,
  fixedOwner = false,
  productScoped = false,
  clientScoped = false
): Presentation {
  const dependency = clientScoped
    ? {
        ...ownerDependency,
        description:
          'Pharmacy search is disabled until you select a pharmacy owner. Only pharmacies belonging to that owner can be selected. Clearing or changing the owner resets the pharmacy and order filters.',
      }
    : ownerDependency;

  switch (kind) {
    case 'owner':
      return {
        label: 'Pharmacy owner search',
        allLabel: 'All pharmacy owners',
        plural: 'pharmacy owners',
        unavailableLabel: 'Selected pharmacy owner unavailable',

        placeholder: maySearchProfile
          ? 'Name, ID, email, or phone'
          : 'Name or ID',

        initials: 'O',
        Icon: UserCog,

        help: [
          {
            title: 'Search fields',

            description: maySearchProfile
              ? 'Find a pharmacy owner by name, account ID, email address, or phone number.'
              : 'Find a pharmacy owner by name or account ID.',

            Icon: Search,
          },

          dependency,
          {
            title: clientScoped ? 'Order scope' : 'Statistics scope',

            description: clientScoped
              ? 'All pharmacy owners shows this client’s orders across all pharmacies. Select an owner to review this client’s orders within that owner’s pharmacies.'
              : 'All pharmacy owners shows orders across all owners and their pharmacies. Select an owner to review orders within that owner’s pharmacies.',

            Icon: Building2,
          },
        ],
      };

    case 'pharmacy':
      return {
        label:
          productScoped || clientScoped ? 'Pharmacy search' : 'Select pharmacy',

        allLabel: 'All pharmacies',
        plural: 'pharmacies',
        unavailableLabel: 'Selected pharmacy unavailable',

        placeholder: maySearchProfile
          ? 'Name, ID, email, phone, or address'
          : 'Name or ID',

        initials: 'P',
        Icon: Building2,

        help: [
          {
            title: 'Search fields',

            description: maySearchProfile
              ? 'Find a pharmacy by ID, name, email, phone, street address, settlement, or region.'
              : 'Find a pharmacy by ID or name.',

            Icon: Search,
          },

          ...(fixedOwner ? [] : [dependency]),

          {
            title: clientScoped ? 'Order scope' : 'Statistics scope',

            description: clientScoped
              ? 'Select one pharmacy to review only this client’s orders at that location. Changing or clearing a pharmacy resets the order filter.'
              : fixedOwner
                ? 'All pharmacies combines orders across this owner’s pharmacies. Select one pharmacy to review only its orders. Changing or clearing a pharmacy resets the client and order filters.'
                : 'All pharmacies combines orders across the selected owner’s pharmacies. Select one pharmacy to review only its orders. Changing or clearing a pharmacy resets the client and order filters.',

            Icon: Building2,
          },
        ],
      };

    case 'client':
      return {
        label: 'Client search',
        allLabel: 'All clients',
        plural: 'clients',
        unavailableLabel: 'Selected client unavailable',

        placeholder: maySearchProfile
          ? 'Name, ID, email, phone, or address'
          : 'Name or ID',

        initials: 'C',
        Icon: UsersRound,

        help: [
          {
            title: 'Search fields',

            description: maySearchProfile
              ? 'Search by client name, ID, email, phone number, or address. Suggestions include clients with orders in the selected scope, including walk-in clients.'
              : 'Search by client name or ID. Suggestions include clients with orders in the selected scope, including walk-in clients.',

            Icon: Search,
          },
          {
            title: 'Order search',

            description:
              'Selecting a client limits order suggestions to that client. Changing or clearing the client resets the order filter.',

            Icon: ShoppingBag,
          },
        ],
      };

    case 'order':
      return {
        label: 'Order search',
        allLabel: 'All orders',
        plural: 'orders',
        unavailableLabel: 'Selected order unavailable',
        placeholder: 'Order number or comment',
        initials: '',
        Icon: ShoppingBag,

        help: [
          {
            title: 'Search fields',

            description:
              'Search by order number or client comment. Suggestions are limited to orders within the selected scope and client. Manager comments are not searched.',

            Icon: Search,
          },
        ],
      };
  }
}
