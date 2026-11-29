'use client';

import { isApiError } from '@e-pharmacy/api-client/transport';
import {
  createPositionsConfig,
  SettingsDictionaryPage,
} from '@e-pharmacy/ui/cabinet';

import { PHARMACY_ROUTES } from '@/lib/routes';

import {
  getOwnerPositions,
  createOwnerPosition,
  updateOwnerPosition,
  deleteOwnerPosition,
} from '@/lib/api/browser/owner-positions.api';

//===================================================================

const POSITIONS_CONFIG = createPositionsConfig(
  PHARMACY_ROUTES.SETTINGS_POSITIONS,
  'Pharmacy',

  {
    list: getOwnerPositions,
    create: ({ name }) => createOwnerPosition({ name }),
    update: (positionId, { name }) => updateOwnerPosition(positionId, { name }),
    delete: deleteOwnerPosition,
  }
);

//===================================================================

// PharmacyShell verifies the account session; the API enforces owner scope.
// Employee-specific permissions will replace these capabilities when Employees ships.
const OWNER_ACCESS = { create: true, edit: true, delete: true } as const;

//===================================================================

export function PositionsSettings() {
  return (
    <SettingsDictionaryPage
      config={POSITIONS_CONFIG}
      access={OWNER_ACCESS}
      isApiError={isApiError}
    />
  );
}
