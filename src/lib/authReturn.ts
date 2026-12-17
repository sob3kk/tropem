import { navigate, parse } from './router';

/** Google/Facebook sign-in leaves the page. These helpers bring the user back to the screen they left. */

const KEY = 'tropem-return';
let pendingError: string | null = null;
const errorListeners = new Set<(msg: string) => void>();

/** Call right before leaving for the provider's sign-in page. */
export function rememberReturn() {
  sessionStorage.setItem(KEY, location.hash || '#/');
}

/** After coming back: drop ?code / ?error from the address and return to the screen the user left. */
export function finishRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  if (q.has('error')) {
    const desc = q.get('error_description') ?? '';
    pendingError = /denied|cancel/i.test(q.get('error') + desc) ? 'Logowanie zostało przerwane.' : 'Nie udało się zalogować' + (desc ? ': ' + desc : '.');
    errorListeners.forEach((l) => l(pendingError!));
  }
  const back = sessionStorage.getItem(KEY) || '#/';
  sessionStorage.removeItem(KEY);
  history.replaceState(null, '', location.pathname + location.hash);
  navigate(parse(back), true);
}

/** The sign-in error from the last redirect, once. */
export function onAuthError(cb: (msg: string) => void): () => void {
  if (pendingError) {
    cb(pendingError);
    pendingError = null;
  }
  errorListeners.add(cb);
  return () => errorListeners.delete(cb);
}
