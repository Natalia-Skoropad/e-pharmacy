'use client';

import { isApiError } from '@e-pharmacy/api-client/transport';

import {
  createPositionsConfig,
  SettingsDictionaryPage,
} from '@e-pharmacy/ui/cabinet';

import {
  createAdminPosition,
  deleteAdminPosition,
  getAdminPositions,
  updateAdminPosition,
} from '@/lib/api/browser/admin-positions.api';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

//===================================================================

const POSITIONS_CONFIG = createPositionsConfig(
  '/admin/settings/positions',
  'Admin',

  {
    list: getAdminPositions,
    create: ({ name }) => createAdminPosition({ name }),
    update: (positionId, { name }) => updateAdminPosition(positionId, { name }),
    delete: deleteAdminPosition,
  }
);

//===================================================================

export function PositionsSettings() {
  const { access } = useAdminAuthorization();

  return (
    <SettingsDictionaryPage
      config={POSITIONS_CONFIG}
      isApiError={isApiError}
      access={{
        create: canAdmin(access, ADMIN_PERMISSIONS.positions.create),
        edit: canAdmin(access, ADMIN_PERMISSIONS.positions.edit),
        delete: canAdmin(access, ADMIN_PERMISSIONS.positions.delete),
      }}
    />
  );
}
