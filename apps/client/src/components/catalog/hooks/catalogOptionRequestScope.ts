/** One request scope per remote selector; query changes cancel both first and subsequent pages. */
export function createCatalogOptionRequestScope() {
  let generation = 0;
  let activeController: AbortController | null = null;
  let loadingMore = false;
  let firstPageReady = false;

  const invalidate = () => {
    generation += 1;
    activeController?.abort();
    activeController = null;
    loadingMore = false;
    firstPageReady = false;
  };

  return {
    begin() {
      invalidate();

      const controller = new AbortController();

      activeController = controller;

      return { token: generation, controller };
    },

    isCurrent(token: number) {
      return token === generation;
    },

    get isLoadingMore() {
      return loadingMore;
    },

    finishFirst(token: number, controller: AbortController) {
      if (
        token !== generation ||
        activeController !== controller ||
        controller.signal.aborted
      )
        return false;

      activeController = null;
      firstPageReady = true;

      return true;
    },

    startNext() {
      if (!firstPageReady || loadingMore) return null;

      loadingMore = true;

      const controller = new AbortController();

      activeController = controller;

      return { token: generation, controller };
    },

    finishNext(token: number, controller: AbortController) {
      if (token !== generation || activeController !== controller) return false;

      activeController = null;
      loadingMore = false;

      return true;
    },

    invalidate,
  };
}
