import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Api, AuthApi, NewReportInput, NewSightingInput, Report, ReportStatus, Sighting } from './types';
import { shrinkImage } from './image';

/**
 * Shared backend. Schema: supabase/schema.sql. Users sign in anonymously (no account needed),
 * so "Anonymous sign-ins" must be enabled in the Supabase dashboard (Authentication → Sign In / Providers).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function toReport(r: Row): Report {
  return {
    id: r.id, createdAt: r.created_at, ownerId: r.owner_id, name: r.name, species: r.species, breed: r.breed ?? '',
    description: r.description ?? '', behaviour: r.behaviour ?? '', photoUrls: r.photo_urls ?? [],
    lastSeenAt: r.last_seen_at, location: { lat: r.lat, lng: r.lng }, placeLabel: r.place_label ?? '',
    status: r.status, alertRadiusKm: r.alert_radius_km, rewardTotal: Number(r.reward_total ?? 0),
    backers: Number(r.backers ?? 0), sightingsCount: Number(r.sightings_count ?? 0), lastSightingAt: r.last_sighting_at ?? null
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
  const sb: SupabaseClient = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  let uidPromise: Promise<string> | null = null;
  const listeners = new Set<() => void>();
  let channel: RealtimeChannel | null = null;

  function userId(): Promise<string> {
    if (!uidPromise) {
      uidPromise = (async () => {
        const { data } = await sb.auth.getSession();
        if (data.session) return data.session.user.id;
        const { data: signed, error } = await sb.auth.signInAnonymously();
        if (error || !signed.user) {
          uidPromise = null;
          throw new Error('Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.');
        }
        return signed.user.id;
      })();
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
  const authListeners = new Set<() => void>();
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
    uidPromise = session ? Promise.resolve(session.user.id) : null;
    // Defer: listeners call back into supabase, which must not happen inside this callback.
    setTimeout(() => {
      authListeners.forEach((l) => l());
      listeners.forEach((l) => l());
    });
  });

  /** How the code that was last sent must be verified (a new login, or an address added to an anonymous account). */
  const pendingType = new Map<string, 'email' | 'sms' | 'email_change' | 'phone_change'>();

  function authError(e: { code?: string; message: string }): Error {
    const byCode: Record<string, string> = {
      over_email_send_rate_limit: 'Wysłaliśmy już kilka kodów. Spróbuj ponownie za kilka minut.',
      over_sms_send_rate_limit: 'Wysłaliśmy już kilka kodów. Spróbuj ponownie za kilka minut.',
      over_request_rate_limit: 'Za dużo prób. Spróbuj ponownie za kilka minut.',
      otp_expired: 'Kod jest nieprawidłowy albo wygasł. Wyślij nowy.',
      email_address_invalid: 'Ten adres e-mail wygląda na nieprawidłowy.',
      validation_failed: 'Sprawdź, czy adres jest wpisany poprawnie.',
      phone_provider_disabled: 'Logowanie numerem telefonu nie jest jeszcze włączone.',
      email_provider_disabled: 'Logowanie e-mailem nie jest jeszcze włączone.'
    };
    return new Error((e.code && byCode[e.code]) || 'Nie udało się: ' + e.message);
  }

  const auth: AuthApi = {
    async current() {
      const { data } = await sb.auth.getSession();
      const u = data.session?.user;
      if (!u) return null;
      return { userId: u.id, email: u.email || null, phone: u.phone || null, anonymous: !!u.is_anonymous };
    },
    async methods() {
      try {
        const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
        const s = await res.json();
        return { email: !!s.external?.email, phone: !!s.external?.phone };
      } catch {
        return { email: true, phone: false };
      }
    },
    async sendCode(kind, address) {
      const key = kind + ':' + address;
      const { data } = await sb.auth.getSession();
      if (data.session?.user.is_anonymous) {
        // Attach the address to the anonymous account, so its reports stay with the user.
        const { error } = await sb.auth.updateUser(kind === 'email' ? { email: address } : { phone: address });
        if (!error) {
          pendingType.set(key, kind === 'email' ? 'email_change' : 'phone_change');
          return;
        }
        // The address already has an account: log in to that one instead.
        if (error.code !== 'email_exists' && error.code !== 'phone_exists') throw authError(error);
      }
      const { error } = await sb.auth.signInWithOtp(
        kind === 'email' ? { email: address, options: { shouldCreateUser: true } } : { phone: address, options: { shouldCreateUser: true } }
      );
      if (error) throw authError(error);
      pendingType.set(key, kind === 'email' ? 'email' : 'sms');
    },
    async verifyCode(kind, address, code) {
      const type = pendingType.get(kind + ':' + address) ?? (kind === 'email' ? 'email' : 'sms');
      const token = code.trim();
      const { error } =
        type === 'email' || type === 'email_change'
          ? await sb.auth.verifyOtp({ email: address, token, type })
          : await sb.auth.verifyOtp({ phone: address, token, type });
      if (error) throw authError(error);
      pendingType.clear();
    },
    async signOut() {
      const { error } = await sb.auth.signOut();
      if (error) throw authError(error);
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
          lat: input.location.lat, lng: input.location.lng, place_label: input.placeLabel, alert_radius_km: input.alertRadiusKm
        }).select('id').single()
      ) as Row;
      if (input.reward > 0) check(await sb.from('pledges').insert({ report_id: row.id, user_id: uid, amount: input.reward }));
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
    async pledge(reportId, amount) {
      const uid = await userId();
      check(await sb.from('pledges').insert({ report_id: reportId, user_id: uid, amount }));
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
          .on('postgres_changes', { event: '*', schema: 'public', table: 'pledges' }, fire)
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
