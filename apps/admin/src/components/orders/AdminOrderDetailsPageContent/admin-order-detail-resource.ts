import { isApiError } from '@e-pharmacy/api-client/transport';
import type { AdminOrderDetailResponse } from '@e-pharmacy/types/admin';

//===================================================================

type ReadOrder<T> = (
  orderId: string,
  options: Readonly<{ signal: AbortSignal }>
) => Promise<T>;

//===================================================================

export type AdminOrderDetailError = Readonly<{
  kind: 'error';
  title: string;
  description: string;
  canRetry: boolean;
}>;

//===================================================================

type SettledResult<T = AdminOrderDetailResponse> =
  | Readonly<{ kind: 'success'; data: T }>
  | AdminOrderDetailError;

//===================================================================

type LoadResult<T> = SettledResult<T> | Readonly<{ kind: 'aborted' }>;

//===================================================================

export type AdminOrderDetailSnapshot<T = AdminOrderDetailResponse> = Readonly<{
  orderId: string;
  retry: number;
  result: SettledResult<T>;
}>;

//===================================================================

function getDetailError(error: unknown): AdminOrderDetailError {
  if (isApiError(error)) {
    if (error.httpStatus === 401)
      return {
        kind: 'error',
        title: 'Session expired',
        description: 'Sign in again to view order details.',
        canRetry: false,
      };

    if (error.httpStatus === 403)
      return {
        kind: 'error',
        title: 'Permission required',
        description: 'You do not have permission to view this order.',
        canRetry: false,
      };

    if (error.httpStatus === 404 || error.httpStatus === 400)
      return {
        kind: 'error',
        title: 'Order not found',
        description: 'This order does not exist or the link is invalid.',
        canRetry: false,
      };

    if (error.transportCode === 'NETWORK_ERROR')
      return {
        kind: 'error',
        title: 'Could not load order details',
        description:
          'Could not reach the server. Check your connection and try again.',
        canRetry: true,
      };

    if (error.transportCode === 'TIMEOUT')
      return {
        kind: 'error',
        title: 'Could not load order details',
        description: 'The request took too long. Please try again.',
        canRetry: true,
      };
  }

  return {
    kind: 'error',
    title: 'Could not load order details',
    description: 'The order information could not be loaded. Please try again.',
    canRetry: true,
  };
}

//===================================================================

export async function loadAdminOrderDetailResource<T extends { id: string }>(
  orderId: string,
  signal: AbortSignal,
  read: ReadOrder<T>
): Promise<LoadResult<T>> {
  if (signal.aborted) return { kind: 'aborted' };

  try {
    const data = await read(orderId, { signal });

    if (signal.aborted) return { kind: 'aborted' };

    // Never present a result belonging to a different route.
    if (data.id !== orderId) return getDetailError(undefined);

    return { kind: 'success', data };
  } catch (error: unknown) {
    if (signal.aborted) return { kind: 'aborted' };

    return getDetailError(error);
  }
}

//===================================================================

export function getAdminOrderDetailCurrentResult<T = AdminOrderDetailResponse>(
  snapshot: AdminOrderDetailSnapshot<T> | null,
  orderId: string,
  retry: number
): SettledResult<T> | null {
  return snapshot?.orderId === orderId && snapshot.retry === retry
    ? snapshot.result
    : null;
}
