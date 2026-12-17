import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Api, NewReportInput, NewSightingInput, Report, ReportStatus, Sighting } from './types';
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

  function check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  }

  return {
    mode: 'supabase',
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
