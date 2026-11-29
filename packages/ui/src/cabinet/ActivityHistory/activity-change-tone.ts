import { getAdminAuditChangeTone } from '@e-pharmacy/validation/audit';

import css from './ActivityHistory.module.css';

//===================================================================

export function getChangeToneClassName(
  tone: ReturnType<typeof getAdminAuditChangeTone>
): string {
  if (tone === 'success') return css.changeSuccess;
  if (tone === 'danger') return css.changeDanger;
  if (tone === 'mustard') return css.changeMustard;
  if (tone === 'pending') return css.changePending;
  if (tone === 'warning') return css.changeWarning;
  if (tone === 'neutral') return css.changeNeutral;

  return css.changeInfo;
}
