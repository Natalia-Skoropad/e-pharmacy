type OwnerRequest = Readonly<{
  signal: AbortSignal;
  isCurrent: () => boolean;
  cancel: () => void;
  finish: () => void;
}>;

//===================================================================

// Each mounted owner resource owns a slot. Starting or invalidating a request
// makes its predecessor obsolete even when the transport ignores cancellation.
export function createOwnerRequestSlot() {
  let active: AbortController | null = null;

  const cancel = () => {
    const previous = active;

    active = null;
    previous?.abort();
  };

  return {
    cancel,
    isPending: () => active !== null,

    start(): OwnerRequest {
      cancel();

      const controller = new AbortController();

      active = controller;

      return {
        signal: controller.signal,
        isCurrent: () => active === controller && !controller.signal.aborted,

        cancel() {
          if (active === controller) active = null;

          controller.abort();
        },

        finish() {
          if (active === controller) active = null;
        },
      };
    },
  };
}

//===================================================================

// All scoped reads use the same cancellation and generation checks, including
// failures and transports that resolve after AbortSignal has been set.
export async function readOwnerResource<T>(
  request: OwnerRequest,
  load: (signal: AbortSignal) => Promise<T>,
  onSuccess: (value: T) => void,
  onError: (error: unknown) => void
): Promise<void> {
  try {
    const response = await load(request.signal);

    if (request.isCurrent()) onSuccess(response);
  } catch (error: unknown) {
    if (request.isCurrent()) onError(error);
  } finally {
    request.finish();
  }
}

//===================================================================

// Only the write belongs to this error boundary. A confirmed write must not
// be reported as failed just because a subsequent resource read fails.
export async function settleOwnerMutation<T>(mutate: () => Promise<T>) {
  try {
    return { confirmed: true, value: await mutate() } as const;
  } catch (error: unknown) {
    return { confirmed: false, error } as const;
  }
}
