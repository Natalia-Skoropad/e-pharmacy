import type { AuthUser } from '@e-pharmacy/types/auth';

import type { AuthSessionHintStorage } from '../session/session-hint-storage';

import type {
  AuthState,
  AuthStatus,
  AuthUnauthenticatedReason,
} from './auth-provider.types';

//===================================================================

export function createBootstrappingAuthState(): AuthState {
  return {
    status: 'bootstrapping',
    user: null,
    error: null,
  };
}

//===================================================================

export function createAuthenticatedAuthState(
  user: AuthUser,
  isRevalidating = false
): AuthState {
  return {
    status: 'authenticated',
    user,
    error: null,
    isRevalidating,
  };
}

//===================================================================

export function createUnauthenticatedAuthState(
  reason?: AuthUnauthenticatedReason
): AuthState {
  return {
    status: 'unauthenticated',
    user: null,
    error: null,
    ...(reason ? { reason } : {}),
  };
}

//===================================================================

export function createUnavailableAuthState(
  error: unknown,
  user: AuthUser | null
): AuthState {
  return {
    status: 'unavailable',
    user,
    error,
  };
}

//===================================================================

export function shouldRevalidateAuthOnFocus(
  status: AuthStatus,
  sessionHintStorage: AuthSessionHintStorage | null
): boolean {
  if (status === 'authenticated') return true;
  if (status !== 'unauthenticated') return false;

  // Always-bootstrap applications still check the server for guest sessions.
  // Hint-based applications check only when the BFF marker is present.
  return sessionHintStorage ? sessionHintStorage.hasHint() : true;
}
