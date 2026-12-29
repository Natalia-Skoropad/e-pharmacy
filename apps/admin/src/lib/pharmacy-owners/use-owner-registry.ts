'use client';

import { useRouter } from 'next/navigation';

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from 'react';

import {
  getOwnerRegistryPageCorrection,
  reconcileOwnerRegistryNavigation,
  updateOwnerRegistryNavigation,
  type OwnerRegistryNavigation,
} from './owner-registry-navigation';

//===================================================================

type RegistryState = Readonly<{ page: number; perPage: number }>;
type RegistryResponse = Readonly<{ totalPages: number }>;

//===================================================================

type OwnerRegistryOptions<
  State extends RegistryState,
  Response extends RegistryResponse,
> = Readonly<{
  scopeKey: string;
  initialState: State;
  buildUrl: (state: State) => string;
  load: (state: State, signal: AbortSignal) => Promise<Response>;
  getErrorMessage: (error: unknown) => string;
}>;

//===================================================================

export function useOwnerRegistry<
  State extends RegistryState,
  Response extends RegistryResponse,
>({
  scopeKey,
  initialState,
  buildUrl,
  load,
  getErrorMessage,
}: OwnerRegistryOptions<State, Response>) {
  const router = useRouter();
  const committedUrl = buildUrl(initialState);

  const [navigation, setNavigation] = useState<OwnerRegistryNavigation<State>>(
    () => ({ committedUrl, url: committedUrl, state: initialState })
  );

  const current = reconcileOwnerRegistryNavigation(
    navigation,
    committedUrl,
    initialState
  );

  if (navigation.committedUrl !== committedUrl) setNavigation(current);

  const { state, url } = current;
  const isNavigating = url !== committedUrl;
  const [reloadVersion, setReloadVersion] = useState(0);

  // Scope and request identity are separate: an old page in the same scope
  // may keep controls available, but a different owner must never reuse it.
  const scope = useMemo(() => ({ scopeKey }), [scopeKey]);

  const requestKey = useMemo(
    () => ({ scope, url, reloadVersion }),
    [scope, url, reloadVersion]
  );

  const [result, setResult] = useState<Readonly<{
    requestKey: typeof requestKey;
    state: State;
    data: Response | null;
    error: string | null;
  }> | null>(null);

  const data = result?.requestKey.scope === scope ? result.data : null;
  // The state that produced the retained response is needed for scope
  // statistics. Explicit refreshes invalidate that snapshot immediately.
  const dataState =
    result?.requestKey.scope === scope &&
    result.requestKey.reloadVersion === reloadVersion &&
    result.data
      ? result.state
      : null;
  const isLoading = result?.requestKey !== requestKey;
  const listError = result?.requestKey === requestKey ? result.error : null;

  const navigate = useCallback(
    (nextState: State) => {
      const nextUrl = buildUrl(nextState);

      setNavigation((previous) =>
        updateOwnerRegistryNavigation(previous, nextUrl, nextState)
      );

      router.replace(nextUrl, { scroll: false });
    },
    [buildUrl, router]
  );

  const retry = useCallback(
    () => setReloadVersion((version) => version + 1),
    []
  );

  // Read the current request and navigation at completion, without making
  // router/committed-URL changes a dependency of an otherwise identical load.
  const complete = useEffectEvent(
    (
      key: typeof requestKey,
      response: Response | null,
      error: string | null
    ) => {
      if (key !== requestKey) return;

      if (response) {
        const corrected = getOwnerRegistryPageCorrection(
          state,
          response.totalPages
        );

        if (corrected) {
          navigate(corrected);
          return;
        }
      }

      setResult({ requestKey: key, state, data: response, error });
    }
  );

  useEffect(() => {
    // A route may switch between different Next page segments and remount the
    // registry. Do not start the optimistic request before its URL commits.
    if (isNavigating) return;

    const controller = new AbortController();

    void load(state, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;

        complete(requestKey, response, null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        complete(requestKey, null, getErrorMessage(error));
      });

    return () => controller.abort();
  }, [getErrorMessage, isNavigating, load, requestKey, state]);

  return {
    state,
    data,
    dataState,
    isLoading,
    listError,
    navigate,
    retry,
    changePage: (page: number) => navigate({ ...state, page }),

    changeRowsPerPage: (perPage: State['perPage']) =>
      navigate({ ...state, perPage, page: 1 }),
  };
}
