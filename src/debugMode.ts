const DEBUG_STORAGE_KEY = 'aetheris.debug';

/**
 * Returns true if debug mode is explicitly enabled via `?debug=1` URL param
 * or `localStorage['aetheris.debug'] === '1'`. Always defaults to false.
 */
export function isDebugEnabled(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const search = window.location?.search ?? '';
      if (search.includes('debug=1')) {
        const params = new URLSearchParams(search);
        if (params.get('debug') === '1') {
          return true;
        }
      }
      if (window.localStorage) {
        return window.localStorage.getItem(DEBUG_STORAGE_KEY) === '1';
      }
    }
  } catch {
    // Ignore storage/location access errors (private browsing, sandboxed iframes).
  }
  return false;
}

/**
 * Persists debug mode state in localStorage (best effort).
 */
export function setDebugEnabled(value: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (value) {
        window.localStorage.setItem(DEBUG_STORAGE_KEY, '1');
      } else {
        window.localStorage.removeItem(DEBUG_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage write errors.
  }
}
