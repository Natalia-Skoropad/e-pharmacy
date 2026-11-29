import {
  BriefcaseBusiness,
  LockKeyhole,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';

import { normalizeReferenceDataNameInput } from '@e-pharmacy/validation/reference-data';
import type { PositionListItem } from '@e-pharmacy/types/reference-data';

import type {
  SettingsDictionaryApi,
  SettingsDictionaryConfig,
} from './settings-dictionary.types';

//===================================================================

function renderPositionUsage(item: PositionListItem): string {
  const { employeesCount } = item.usage;

  if (employeesCount === 0) return 'Not applied';

  return `${employeesCount} ${employeesCount === 1 ? 'employee' : 'employees'}`;
}

//===================================================================

export function createPositionsConfig(
  basePath: string,
  cabinet: 'Admin' | 'Pharmacy',
  api: SettingsDictionaryApi<PositionListItem>
): SettingsDictionaryConfig<PositionListItem> {
  return {
    basePath,
    title: 'Positions',
    pageIcon: <BriefcaseBusiness size={23} aria-hidden="true" />,
    singularLabel: 'position',
    pluralLabel: 'positions',
    addLabel: 'Add position',
    infoTitle: 'Employee positions',
    infoIcon: <BriefcaseBusiness size={20} aria-hidden="true" />,

    infoItems: [
      {
        title: 'What positions are for',
        description:
          cabinet === 'Admin'
            ? 'Positions are descriptive employee reference data used to identify an employee’s role in the Admin Cabinet.'
            : 'Positions are descriptive employee reference data shared across all pharmacies of this owner.',
        icon: <UsersRound size={17} aria-hidden="true" />,
      },
      {
        title: 'Permissions stay separate',
        description:
          cabinet === 'Admin'
            ? 'A position does not grant permissions. Access is controlled independently by the Admin permission model.'
            : 'A position does not grant permissions. Access is controlled independently of the assigned position.',
        icon: <ShieldCheck size={17} aria-hidden="true" />,
      },
      {
        title: 'When a position is in use',
        description:
          'A position assigned to one or more employees cannot be edited or deleted until those assignments are removed.',
        icon: <LockKeyhole size={17} aria-hidden="true" />,
      },
    ],

    searchPlaceholder: 'Search positions',
    normalizeNameInput: normalizeReferenceDataNameInput,
    appliedToColumnTitle: 'Applied to',
    renderUsage: renderPositionUsage,

    usageLockMessage:
      'This position is assigned to one or more employees and cannot be edited or deleted.',

    emptyLabel: 'No positions have been created yet.',
    filteredEmptyLabel: 'No positions match the current search or filters.',

    messages: {
      created: 'Position was created successfully.',
      updated: 'Position was updated successfully.',
      deleted: 'Position was deleted successfully.',
    },

    api,
  };
}
