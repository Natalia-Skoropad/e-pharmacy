// S10.4: Canonical Auth login domain.
import { AUTH_ERROR_CODES, USER_STATUSES } from '../../constants/auth/auth';
import { API_MESSAGES } from '../../constants/shared/messages';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { User } from '../../models/accounts/user.model';

import type { AuthSessionResult, LoginInput } from '../../types/auth/auth';
import type { SessionContext } from '../../types/auth/session';

import { httpError } from '../../utils/http/httpError';
import { comparePassword } from '../../utils/auth/password';

import { buildAuthSessionResult } from './auth-sessions.service';

//===============================================================

// A fixed bcrypt hash prevents login timing from revealing unknown accounts.
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

//===============================================================

export async function loginUserService(
  input: LoginInput,
  context?: SessionContext
): Promise<AuthSessionResult> {
  const user = await User.findOne({ email: input.email }).select('+password');

  const isWalkIn = Boolean(
    user?.isDefaultPharmacyClient || user?.defaultClientPharmacyId
  );

  const passwordHash = user && !isWalkIn ? user.password : DUMMY_PASSWORD_HASH;
  const isPasswordValid = await comparePassword(input.password, passwordHash);

  // Do not expose whether an email exists or which application owns it.
  // Application mismatch is intentionally indistinguishable from an unknown
  // account or wrong password.
  if (
    !user ||
    isWalkIn ||
    !isPasswordValid ||
    user.role !== input.application
  ) {
    throw httpError(
      HTTP_STATUS.UNAUTHORIZED,
      API_MESSAGES.INVALID_CREDENTIALS,
      undefined,

      AUTH_ERROR_CODES.INVALID_CREDENTIALS
    );
  }

  // Blocked status is exposed only after the caller has proved knowledge of
  // the account password, avoiding status enumeration with arbitrary secrets.
  if (user.status === USER_STATUSES.BLOCKED) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      API_MESSAGES.USER_BLOCKED,
      undefined,

      AUTH_ERROR_CODES.USER_BLOCKED
    );
  }

  return buildAuthSessionResult(user, context);
}
