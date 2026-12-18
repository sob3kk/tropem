import { useEffect, useState } from 'react';

/** Hash routes (work on GitHub Pages without server rewrites):
 *  #/            map
 *  #/r/:id       report detail
 *  #/r/:id/seen  report a sighting
 *  #/r/:id/mam   "Mam go!" — I have this animal ("To mój!" on a found one)
 *  #/r/:id/edytuj  edit a post
 *  #/moderacja   moderation (moderators only)
 *  #/czaty       all conversations (tab)
 *  #/czat/:id    chat about one "Mam go!" claim
 *  #/powiadomienia  notifications (bell)
 *  #/znalezione       "Znalazłem": found animals looking for their owner (a list, no map)
 *  #/znalezione/nowe  add a found animal
 *  #/new         new report
 *  #/me          my reports & settings
 *  #/prywatnosc  terms and privacy policy
 */
export type Route =
  | { name: 'map' }
  | { name: 'report'; id: string }
  | { name: 'sighting'; id: string }
  | { name: 'claim'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'admin' }
  | { name: 'chat'; id: string }
  | { name: 'chats' }
  | { name: 'inbox' }
  | { name: 'found' }
  | { name: 'foundNew' }
  | { name: 'new' }
  | { name: 'me' }
  | { name: 'privacy' };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'r' && parts[1]) {
    if (parts[2] === 'seen') return { name: 'sighting', id: parts[1] };
    if (parts[2] === 'mam') return { name: 'claim', id: parts[1] };
    if (parts[2] === 'edytuj') return { name: 'edit', id: parts[1] };
    return { name: 'report', id: parts[1] };
  }
  if (parts[0] === 'czat' && parts[1]) return { name: 'chat', id: parts[1] };
  if (parts[0] === 'czaty') return { name: 'chats' };
  if (parts[0] === 'powiadomienia') return { name: 'inbox' };
  if (parts[0] === 'moderacja') return { name: 'admin' };
  if (parts[0] === 'znalezione') return parts[1] === 'nowe' ? { name: 'foundNew' } : { name: 'found' };
  if (parts[0] === 'new') return { name: 'new' };
  if (parts[0] === 'me') return { name: 'me' };
  if (parts[0] === 'prywatnosc') return { name: 'privacy' };
  return { name: 'map' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'report': return `#/r/${route.id}`;
    case 'sighting': return `#/r/${route.id}/seen`;
    case 'claim': return `#/r/${route.id}/mam`;
    case 'edit': return `#/r/${route.id}/edytuj`;
    case 'admin': return '#/moderacja';
    case 'chat': return `#/czat/${route.id}`;
    case 'chats': return '#/czaty';
    case 'inbox': return '#/powiadomienia';
    case 'found': return '#/znalezione';
    case 'foundNew': return '#/znalezione/nowe';
    case 'new': return '#/new';
    case 'me': return '#/me';
    case 'privacy': return '#/prywatnosc';
    default: return '#/';
  }
}

/** How many in-app pages are behind the current one (so Back never leaves the app). */
let depth = 0;
let goingBack = false;
let replacing = false;

export function navigate(route: Route, replace = false) {
  const h = href(route);
  if (replace) {
    replacing = true;
    history.replaceState(null, '', h);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = h;
  }
}

/** Go back inside the app if there is in-app history, otherwise to a fallback route. */
export function back(fallback: Route = { name: 'map' }) {
  if (depth > 0) {
    goingBack = true;
    history.back();
  } else navigate(fallback, true);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      if (goingBack) {
        depth = Math.max(0, depth - 1);
        goingBack = false;
      } else if (replacing) replacing = false;
      else depth++;
      setRoute(parse(location.hash));
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
