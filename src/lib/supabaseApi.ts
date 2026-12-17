import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { NotSignedInError, type Api, type AuthApi, type Account, type Provider, type NewReportInput, NewSightingInput, Report, ReportStatus, Sighting } from './types';
import { shrinkImage } from './image';
import { finishRedirect, rememberReturn } from './authReturn';

/**
 * Shared backend. Schema: supabase/schema.sql. Anyone can browse; adding anything needs a Google or Facebook
 * sign-in (Authentication → Sign In / Providers in the Supabase dashboard).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function toReport(r: Row): Report {
  return {
    id: r.id, createdAt: r.created_at, ownerId: r.owner_id, name: r.name, species: r.species, breed: r.breed ?? '',
    description: r.description ?? '', behaviour: r.behaviour ?? '', photoUrls: r.photo_urls ?? [],
    lastSeenAt: r.last_seen_at, location: { lat: r.lat, lng: r.lng }, placeLabel: r.place_label ?? '',
    status: r.status, alertRadiusKm: r.alert_radius_km, rewardTotal: Number(r.reward_total ?? 0),
    sightingsCount: Number(r.sightings_count ?? 0), lastSightingAt: r.last_sighting_at ?? null
  };
}

function toSighting(r: Row): Sighting {
  return {
    id: r.id, reportId: r.report_id, userId: r.user_id, createdAt: r.created_at, seenAt: r.seen_at,
    location: { lat: r.lat, lng: r.lng }, placeLabel: r.place_label ?? '', certainty: r.certainty,
    note: r.note ?? '', photoUrl: r.photo_url ?? null
  };
}

export function createSupabaseApi(url: string, anonKey: string): Api {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
  });
  let uidPromise: Promise<string> | null = null;
  const listeners = new Set<() => void>();
  let channel: RealtimeChannel | null = null;

  /** A signed-in Google/Facebook user. Old anonymous sessions from earlier versions do not count. */
  async function sessionUser() {
    const { data } = await sb.auth.getSession();
    const u = data.session?.user;
    if (!u) return null;
    if (u.is_anonymous) {
      await sb.auth.signOut({ scope: 'local' });
      return null;
    }
    return u;
  }

  function userId(): Promise<string> {
    if (!uidPromise) {
      uidPromise = sessionUser().then((u) => {
        if (!u) {
          uidPromise = null;
          throw new NotSignedInError();
        }
        return u.id;
      });
    }
    return uidPromise;
  }

  async function upload(file: File, folder: string): Promise<string> {
    const uid = await userId();
    const blob = await shrinkImage(file);
    const path = `${uid}/${folder}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error('Nie udało się wysłać zdjęcia: ' + error.message);
    return sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
  }

  // Auth ----------------------------------------------------------------
  // Once Supabase has read the sign-in result from the address, tidy the address and go back to the screen the user left.
  sb.auth.getSession().finally(finishRedirect);
  const authListeners = new Set<() => void>();
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
    uidPromise = session && !session.user.is_anonymous ? Promise.resolve(session.user.id) : null;
    // Defer: listeners call back into supabase, which must not happen inside this callback.
    setTimeout(() => {
      authListeners.forEach((l) => l());
      listeners.forEach((l) => l());
    });
  });

  const auth: AuthApi = {
    async current(): Promise<Account | null> {
      const u = await sessionUser();
      if (!u) return null;
      const m = u.user_metadata ?? {};
      return {
        userId: u.id,
        name: m.full_name || m.name || u.email || 'Użytkownik',
        email: u.email || null,
        avatarUrl: m.avatar_url || m.picture || null
      };
    },
    async providers() {
      try {
        const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
        const s = await res.json();
        return { google: !!s.external?.google, facebook: !!s.external?.facebook };
      } catch {
        return { google: false, facebook: false };
      }
    },
    async signIn(provider: Provider) {
      rememberReturn();
      const { error } = await sb.auth.signInWithOAuth({
        provider,
        options: { redirectTo: location.origin + location.pathname, scopes: provider === 'facebook' ? 'email,public_profile' : undefined }
      });
      if (error) throw new Error('Nie udało się otworzyć logowania: ' + error.message);
    },
    async signOut() {
      const { error } = await sb.auth.signOut();
      uidPromise = null;
      if (error) throw new Error('Nie udało się wylogować: ' + error.message);
    },
    async deleteAccount() {
      const uid = await userId();
      // Photos first: the database function cannot reach Storage files.
      for (const folder of ['reports', 'sightings']) {
        const { data: files } = await sb.storage.from('photos').list(`${uid}/${folder}`, { limit: 1000 });
        if (files?.length) await sb.storage.from('photos').remove(files.map((f) => `${uid}/${folder}/${f.name}`));
      }
      const { error } = await sb.rpc('delete_my_account');
      if (error) throw new Error('Nie udało się usunąć konta: ' + error.message);
      await sb.auth.signOut({ scope: 'local' });
      uidPromise = null;
    },
    onChange(cb) {
      authListeners.add(cb);
      return () => authListeners.delete(cb);
    }
  };

  function check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  }

  return {
    mode: 'supabase',
    auth,
    userId,
    async listReports() {
      const rows = check(await sb.from('reports_view').select('*').order('created_at', { ascending: false }).limit(300));
      return (rows as Row[]).map(toReport);
    },
    async getReport(id) {
      const row = check(await sb.from('reports_view').select('*').eq('id', id).maybeSingle());
      return row ? toReport(row as Row) : null;
    },
    async listSightings(reportId) {
      const rows = check(await sb.from('sightings').select('*').eq('report_id', reportId).order('seen_at', { ascending: false }));
      return (rows as Row[]).map(toSighting);
    },
    async createReport(input: NewReportInput) {
      const uid = await userId();
      const photoUrls = await Promise.all(input.photos.map((f) => upload(f, 'reports')));
      const row = check(
        await sb.from('reports').insert({
          owner_id: uid, name: input.name, species: input.species, breed: input.breed, description: input.description,
          behaviour: input.behaviour, photo_urls: photoUrls, last_seen_at: new Date(input.lastSeenAt).toISOString(),
          lat: input.location.lat, lng: input.location.lng, place_label: input.placeLabel, alert_radius_km: input.alertRadiusKm,
          reward: input.reward
        }).select('id').single()
      ) as Row;
      const created = await this.getReport(row.id);
      if (!created) throw new Error('Zgłoszenie zapisane, ale nie udało się go odczytać.');
      return created;
    },
    async createSighting(input: NewSightingInput) {
      const uid = await userId();
      const photoUrl = input.photo ? await upload(input.photo, 'sightings') : null;
      const row = check(
        await sb.from('sightings').insert({
          report_id: input.reportId, user_id: uid, seen_at: new Date(input.seenAt).toISOString(),
          lat: input.location.lat, lng: input.location.lng, place_label: input.placeLabel,
          certainty: input.certainty, note: input.note, photo_url: photoUrl
        }).select('*').single()
      );
      return toSighting(row as Row);
    },
    async setStatus(reportId, status: ReportStatus) {
      await userId();
      check(await sb.from('reports').update({ status }).eq('id', reportId));
    },
    subscribe(onChange) {
      // One realtime channel shared by every screen; Supabase refuses a second channel of the same name.
      listeners.add(onChange);
      if (!channel) {
        const fire = () => listeners.forEach((l) => l());
        channel = sb
          .channel('tropem-changes')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'sightings' }, fire)
          .subscribe();
      }
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0 && channel) {
          sb.removeChannel(channel);
          channel = null;
        }
      };
    }
  };
}
