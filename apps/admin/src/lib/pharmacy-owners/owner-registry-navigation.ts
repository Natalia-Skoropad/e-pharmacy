type RegistryPageState = Readonly<{ page: number }>;

//===================================================================

export type OwnerRegistryNavigation<State> = Readonly<{
  committedUrl: string;
  url: string;
  state: State;
}>;

//===================================================================

// A newly committed route supersedes pending navigation. Keep the effective
// state's identity when the URL confirms it so the request need not restart.
export function reconcileOwnerRegistryNavigation<State>(
  navigation: OwnerRegistryNavigation<State>,
  committedUrl: string,
  initialState: State
): OwnerRegistryNavigation<State> {
  if (navigation.committedUrl === committedUrl) return navigation;

  return {
    committedUrl,
    url: committedUrl,
    state: navigation.url === committedUrl ? navigation.state : initialState,
  };
}

//===================================================================

export function updateOwnerRegistryNavigation<State>(
  navigation: OwnerRegistryNavigation<State>,
  url: string,
  state: State
): OwnerRegistryNavigation<State> {
  return navigation.url === url ? navigation : { ...navigation, url, state };
}

//===================================================================

export function getOwnerRegistryPageCorrection<State extends RegistryPageState>(
  state: State,
  totalPages: number
): State | null {
  if (state.page <= 1 || state.page <= totalPages) return null;

  return { ...state, page: Math.max(1, totalPages) };
}
