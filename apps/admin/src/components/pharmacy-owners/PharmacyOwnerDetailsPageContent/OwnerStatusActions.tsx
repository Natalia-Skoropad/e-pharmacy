'use client';

import { AdminStatusActionMenu } from '../../profile/AdminStatusActionMenu/AdminStatusActionMenu';

//===================================================================

type Props = Readonly<{
  isDeactivateAction: boolean;
  disabled: boolean;
  onAction: () => void;
}>;

//===================================================================

export function OwnerStatusActions(props: Props) {
  return (
    <AdminStatusActionMenu
      {...props}
      menuLabel="Manage owner status"
      actionLabel={
        props.isDeactivateAction ? 'Deactivate owner' : 'Activate owner'
      }
    />
  );
}
