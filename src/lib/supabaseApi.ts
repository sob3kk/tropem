import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import {
  NotSignedInError, type Account, type Api, type AppNotification, type AuthApi, type Claim, type Message, type NewClaimInput,
  type NewFoundInput, type NewReportInput, type BannedUser, type EditReportInput, type ModItem, type NewSightingInput, type Provider, type Report, type ReportStatus, type Sighting, FOUND_TITLE, roundLocation
} from './types';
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
    id: r.id, createdAt: r.created_at, kind: r.kind ?? 'lost', ownerId: r.owner_id, name: r.name, species: r.species, breed: r.breed ?? '',
    description: r.description ?? '', behaviour: r.behaviour ?? '', photoUrls: r.photo_urls ?? [],
    lastSeenAt: r.last_seen_at, location: { lat: r.lat, lng: r.lng }, placeLabel: r.place_label ?? '',
    status: r.status, alertRadiusKm: r.alert_radius_km, rewardTotal: Number(r.reward_total ?? 0),
    sightingsCount: Number(r.sightings_count ?? 0), lastSightingAt: r.last_sighting_at ?? null,
    confirmedAt: r.confirmed_at ?? r.created_at, statusAt: r.status_at ?? r.created_at, modHidden: !!r.mod_hidden
  };
}

function toSighting(r: Row): Sighting {
  return {
    id: r.id, reportId: r.report_id, userId: r.user_id, createdAt: r.created_at, seenAt: r.seen_at,
    location: { lat: r.lat, lng: r.lng }, placeLabel: r.place_label ?? '', certainty: r.certainty,
    note: r.note ?? '', photoUrl: r.photo_url ?? null, hidden: !!r.hidden, modHidden: !!r.mod_hidden
  };
}

function toClaim(r: Row): Claim {
  return {
    id: r.id, reportId: r.report_id, claimantId: r.finder_id, authorId: r.owner_id, reportKind: r.report_kind ?? 'lost', createdAt: r.created_at, photoUrl: r.photo_url,
    note: r.note ?? '', status: r.status, claimantName: r.finder_name || 'Użytkownik', authorName: r.owner_name || 'Użytkownik',
    reportName: r.report_name, reportStatus: r.report_status, reportPhoto: r.report_photo ?? null, species: r.species,
    lastMessageAt: r.last_message_at ?? null
  };
}

function toMessage(r: Row): Message {
  return { id: r.id, claimId: r.claim_id, senderId: r.sender_id, createdAt: r.created_at, body: r.body ?? '', photoUrl: r.photo_url ?? null };
}

function toNotification(r: Row): AppNotification {
  return {
    id: r.id, kind: r.kind, createdAt: r.created_at, readAt: r.read_at ?? null, reportId: r.report_id ?? null,
    claimId: r.claim_id ?? null, reportName: r.report_name ?? '', reportKind: r.report_kind ?? 'lost', actorName: r.actor_name ?? ''
  };
}

/** "…/storage/v1/object/public/photos/<path>" → "<path>", for photos stored by this app. */
function storagePath(publicUrl: string): string | null {
  const m = publicUrl.match(/\/object\/public\/photos\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Set once the server says this account is blocked, so refusals can say why. */
let bannedHint = false;

/** Database errors in words a person understands. */
function friendly(message: string): string {
  if (/claims_one_open|duplicate key/.test(message)) return 'Już wysłałeś(-aś) zgłoszenie dla tego zwierzaka.';
  if (/row-level security/.test(message) && bannedHint) return 'Twoje konto jest zablokowane po zgłoszeniach innych osób. Moderator sprawdzi sprawę.';
  if (/row-level security/.test(message)) return 'Nie możesz tego zrobić — rozmowa lub ogłoszenie mogły zostać zamknięte.';
  if (/already answered/.test(message)) return 'Na to zgłoszenie już odpowiedziano.';
  if (/report closed/.test(message)) return 'To ogłoszenie jest już zamknięte.';
  if (/sighting limit/.test(message)) return 'Możesz zgłosić najwyżej 5 widzeń na godzinę. Spróbuj trochę później.';
  if (/own content/.test(message)) return 'To Twoja treść.';
  if (/not a moderator/.test(message)) return 'Ta strona jest tylko dla moderatorów.';
  return message;
}

export function createSupabaseApi(url: string, anonKey: string): Api {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
  });
  let uidPromise: Promise<string> | null = null;
  const listeners = new Set<() => void>();
  let channel: RealtimeChannel | null = null;

  /** The signed-in user. Guests (anonymous sessions) count only while test mode is switched on. */
  async function sessionUser() {
    const { data } = await sb.auth.getSession();
    const u = data.session?.user;
    if (!u) return null;
    if (u.is_anonymous && !(u.user_metadata ?? {}).tropem_guest) {
      // Leftover anonymous session from the very first version.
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
    uidPromise = session ? Promise.resolve(session.user.id) : null;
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
        return { google: !!s.external?.google, facebook: !!s.external?.facebook, guest: !!s.external?.anonymous_users };
      } catch {
        return { google: false, facebook: false, guest: false };
      }
    },
    async signIn(provider: Provider) {
      if (provider === 'guest') {
        const name = 'Gość ' + Math.floor(1000 + Math.random() * 9000);
        const { error } = await sb.auth.signInAnonymously({ options: { data: { full_name: name, tropem_guest: true } } });
        if (error) throw new Error('Nie udało się wejść bez konta: ' + error.message);
        return;
      }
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
      for (const folder of ['reports', 'found', 'sightings', 'claims', 'chat']) {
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
    if (res.error) throw new Error(friendly(res.error.message));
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
    async createFound(input: NewFoundInput) {
      const uid = await userId();
      const photoUrls = await Promise.all(input.photos.map((f) => upload(f, 'found')));
      const at = roundLocation(input.location);
      const row = check(
        await sb.from('reports').insert({
          owner_id: uid, kind: 'found', name: FOUND_TITLE[input.species], species: input.species, breed: input.breed,
          description: input.description, behaviour: input.whereNow, photo_urls: photoUrls, last_seen_at: new Date(input.foundAt).toISOString(),
          lat: at.lat, lng: at.lng, place_label: input.placeLabel, alert_radius_km: 1, reward: 0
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
    async updateReport(reportId, input: EditReportInput) {
      await userId();
      const current = await this.getReport(reportId);
      if (!current) throw new Error('Nie znaleziono ogłoszenia.');
      const added = await Promise.all(input.newPhotos.map((f) => upload(f, current.kind === 'found' ? 'found' : 'reports')));
      const keep = input.keepPhotos.filter((u) => current.photoUrls.includes(u));
      const photoUrls = [...keep, ...added].slice(0, current.kind === 'found' ? 3 : 5);
      const patch: Row = {
        breed: input.breed, description: input.description, behaviour: input.behaviour, photo_urls: photoUrls,
        lat: input.location.lat, lng: input.location.lng, place_label: input.placeLabel
      };
      if (current.kind === 'lost') Object.assign(patch, { name: input.name, reward: input.reward });
      check(await sb.from('reports').update(patch).eq('id', reportId));
      // Removed photos leave storage too.
      const gone = current.photoUrls.filter((u) => !keep.includes(u)).map(storagePath).filter((p): p is string => !!p);
      if (gone.length) await sb.storage.from('photos').remove(gone);
    },
    async confirmReport(reportId) {
      const uid = await userId();
      // The server sets confirmed_at to "now" whatever is sent.
      check(await sb.from('reports').update({ confirmed_at: new Date().toISOString() }).eq('id', reportId));
      await sb.from('notifications').update({ read_at: new Date().toISOString() })
        .eq('user_id', uid).eq('kind', 'checkin').eq('report_id', reportId).is('read_at', null);
    },
    async setSightingHidden(sightingId, hidden) {
      await userId();
      check(await sb.rpc('set_sighting_hidden', { p_sighting: sightingId, p_hidden: hidden }));
    },
    async reportContent(target, id, reason) {
      await userId();
      check(await sb.rpc('report_content', { p_kind: target, p_id: id, p_reason: reason }));
    },
    async amIBanned() {
      try {
        await userId();
      } catch {
        return false;
      }
      const res = await sb.rpc('am_i_banned');
      bannedHint = res.data === true;
      return bannedHint;
    },
    async isAdmin() {
      try {
        await userId();
      } catch {
        return false;
      }
      const res = await sb.rpc('is_admin');
      return res.data === true;
    },
    async moderationQueue() {
      await userId();
      const rows = check(await sb.rpc('moderation_queue')) as Row[];
      return rows.map((r): ModItem => ({
        targetKind: r.target_kind, targetId: r.target_id, reportId: r.report_id ?? null, createdAt: r.created_at, reasons: r.reasons ?? [],
        reporters: r.reporters, authorId: r.author_id, authorName: r.author_name || 'Użytkownik', authorReports: r.author_reports,
        authorBanned: !!r.author_banned, title: r.title ?? '', body: r.body ?? '', photoUrl: r.photo_url ?? null, hidden: !!r.hidden
      }));
    },
    async moderate(target, id, action) {
      await userId();
      check(await sb.rpc('moderate', { p_kind: target, p_id: id, p_action: action }));
    },
    async setBanned(user, banned) {
      await userId();
      check(await sb.rpc('set_banned', { p_user: user, p_banned: banned }));
    },
    async listBanned() {
      await userId();
      const rows = check(await sb.rpc('banned_list')) as Row[];
      return rows.map((r): BannedUser => ({ userId: r.user_id, name: r.name || 'Użytkownik', createdAt: r.created_at, reason: r.reason, auto: !!r.auto }));
    },
    async createClaim(input: NewClaimInput) {
      const uid = await userId();
      const photoUrl = await upload(input.photo, 'claims');
      const row = check(
        await sb.from('claims').insert({ report_id: input.reportId, finder_id: uid, photo_url: photoUrl, note: input.note }).select('id').single()
      ) as Row;
      const created = await this.getClaim(row.id);
      if (!created) throw new Error('Zgłoszenie wysłane, ale nie udało się go odczytać.');
      return created;
    },
    async listClaims() {
      try {
        await userId();
      } catch {
        return [];
      }
      const rows = check(await sb.from('claims_view').select('*').order('created_at', { ascending: false }).limit(200));
      return (rows as Row[]).map(toClaim).sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
    },
    async getClaim(id) {
      await userId();
      const row = check(await sb.from('claims_view').select('*').eq('id', id).maybeSingle());
      return row ? toClaim(row as Row) : null;
    },
    async acceptClaim(id, firstMessage) {
      await userId();
      check(await sb.rpc('accept_claim', { p_claim: id, p_message: firstMessage.trim() }));
    },
    async rejectClaim(id) {
      await userId();
      check(await sb.rpc('reject_claim', { p_claim: id }));
    },
    async listMessages(claimId) {
      await userId();
      const rows = check(await sb.from('messages').select('*').eq('claim_id', claimId).order('created_at', { ascending: true }).limit(500));
      return (rows as Row[]).map(toMessage);
    },
    async sendMessage(claimId, body, photo) {
      const uid = await userId();
      if (!body.trim() && !photo) return;
      const photoUrl = photo ? await upload(photo, 'chat') : null;
      check(await sb.from('messages').insert({ claim_id: claimId, sender_id: uid, body: body.trim(), photo_url: photoUrl }));
    },
    async reportClaim(id, reason, block) {
      await userId();
      check(await sb.rpc('report_claim', { p_claim: id, p_reason: reason, p_block: block }));
    },
    async listNotifications() {
      try {
        await userId();
      } catch {
        return [];
      }
      const rows = check(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50));
      return (rows as Row[]).map(toNotification);
    },
    async markNotificationsRead(ids) {
      const uid = await userId();
      let q = sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', uid).is('read_at', null);
      if (ids) q = q.in('id', ids);
      check(await q);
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
          .on('postgres_changes', { event: '*', schema: 'public', table: 'claims' }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, fire)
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
