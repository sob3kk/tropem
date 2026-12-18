import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { Account, AppNotification, BannedUser, Claim, LatLng, Message, ModItem, Report, Sighting } from './types';

interface Loadable<T> {
  data: T;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** Loads with `fetcher`, and reloads whenever the backend reports a change. */
function useLive<T>(fetcher: () => Promise<T>, initial: T, deps: unknown[]): Loadable<T> {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => api.subscribe(reload), [reload]);

  useEffect(() => {
    let alive = true;
    fetcher()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: Error) => alive && setError(e.message || 'Coś poszło nie tak.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);

  return { data, loading, error, reload };
}

export const useReports = () => useLive<Report[]>(() => api.listReports(), [], []);
export const useReport = (id: string) => useLive<Report | null>(() => api.getReport(id), null, [id]);
export const useSightings = (id: string) => useLive<Sighting[]>(() => api.listSightings(id), [], [id]);
/** "Mam go!" claims the user made or received (empty when signed out). */
export const useClaims = () => useLive<Claim[]>(() => api.listClaims(), [], []);
export const useClaim = (id: string) => useLive<Claim | null>(() => api.getClaim(id), null, [id]);
export const useMessages = (claimId: string) => useLive<Message[]>(() => api.listMessages(claimId), [], [claimId]);
export const useIsAdmin = () => useLive<boolean>(() => api.isAdmin(), false, []);
export const useAmIBanned = () => useLive<boolean>(() => api.amIBanned(), false, []);
export const useModerationQueue = () => useLive<ModItem[]>(() => api.moderationQueue(), [], []);
export const useBanned = () => useLive<BannedUser[]>(() => api.listBanned(), [], []);
export const useNotifications = () => useLive<AppNotification[]>(() => api.listNotifications(), [], []);

export function useUserId(): string | null {
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    // '' = could not sign in (offline): treat as "no own reports" instead of loading forever.
    api.userId().then((id) => alive && setUid(id)).catch(() => alive && setUid(''));
    // After sign-in or sign-out only read the account: signing in again here would undo a sign-out.
    const off = api.auth.onChange(() => {
      api.auth.current().then((a) => alive && setUid(a?.userId ?? '')).catch(() => alive && setUid(''));
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return uid;
}

/** The signed-in account: undefined while loading, null when nobody is signed in. */
export function useAccount(): Account | null | undefined {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const load = () => api.auth.current().then((a) => alive && setAccount(a)).catch(() => alive && setAccount(null));
    load();
    const off = api.auth.onChange(load);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return account;
}

/** Default map centre when location is unknown: Warsaw. */
export const DEFAULT_CENTER: LatLng = { lat: 52.2297, lng: 21.0122 };

type GeoState = { position: LatLng | null; status: 'idle' | 'asking' | 'ok' | 'denied' | 'unavailable' };

/** Current device position. Call `request()` from a user gesture (iOS asks for permission then). */
export function useGeolocation(auto = false) {
  const [state, setState] = useState<GeoState>({ position: null, status: 'idle' });
  const request = useCallback((): Promise<LatLng | null> => {
    if (!('geolocation' in navigator)) {
      setState({ position: null, status: 'unavailable' });
      return Promise.resolve(null);
    }
    setState((s) => ({ ...s, status: 'asking' }));
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          const position = { lat: p.coords.latitude, lng: p.coords.longitude };
          setState({ position, status: 'ok' });
          resolve(position);
        },
        (err) => {
          setState({ position: null, status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' });
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }, []);
  useEffect(() => {
    if (auto) request();
  }, [auto, request]);
  return { ...state, request };
}
