export type Species = 'dog' | 'cat' | 'other';
/** lost: an owner looks for their animal (shown on the map). found: someone found an animal and looks for its owner ("Znalazłem", no map). */
export type ReportKind = 'lost' | 'found';
/** 'lost' means the post is open (still searching), whatever its kind. 'found' = back home, 'closed' = withdrawn. */
export type ReportStatus = 'lost' | 'found' | 'closed';
export type Certainty = 'sure' | 'likely' | 'unsure';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Report {
  id: string;
  createdAt: string;
  kind: ReportKind;
  /** The author of the post: the owner for a lost animal, the finder for a found one. */
  ownerId: string;
  name: string;
  species: Species;
  breed: string;
  description: string;
  /** How to behave when you meet the animal, e.g. "nie goń, nie wołaj". */
  behaviour: string;
  photoUrls: string[];
  lastSeenAt: string;
  location: LatLng;
  placeLabel: string;
  status: ReportStatus;
  alertRadiusKm: number;
  /** Reward the owner offers for finding the animal (0 = none). */
  rewardTotal: number;
  sightingsCount: number;
  lastSightingAt: string | null;
  /** The author last said "Dalej szukam" (or created the post). */
  confirmedAt: string;
  /** When the status last changed. */
  statusAt: string;
  /** Hidden by moderation: only the author and moderators see it. */
  modHidden: boolean;
}

export interface Sighting {
  id: string;
  reportId: string;
  userId: string;
  createdAt: string;
  seenAt: string;
  location: LatLng;
  placeLabel: string;
  certainty: Certainty;
  note: string;
  photoUrl: string | null;
  /** The animal's owner hid it from others. */
  hidden: boolean;
  /** Hidden by moderation. */
  modHidden: boolean;
}

export interface NewReportInput {
  name: string;
  species: Species;
  breed: string;
  description: string;
  behaviour: string;
  photos: File[];
  lastSeenAt: string;
  location: LatLng;
  placeLabel: string;
  alertRadiusKm: number;
  reward: number;
}

export interface NewSightingInput {
  reportId: string;
  seenAt: string;
  location: LatLng;
  placeLabel: string;
  certainty: Certainty;
  note: string;
  photo: File | null;
}

/** A request to talk about one post. pending → the post's author writes first (accepted) or answers "not this one" (rejected).
 *  On a lost animal it is "Mam go!" (sent by a finder); on a found animal it is "To mój!" (sent by an owner). */
export type ClaimStatus = 'pending' | 'accepted' | 'rejected' | 'blocked';

export interface Claim {
  id: string;
  reportId: string;
  reportKind: ReportKind;
  /** Who sent the claim: the finder for "Mam go!", the owner for "To mój!". */
  claimantId: string;
  /** The post's author, who decides and writes first. */
  authorId: string;
  createdAt: string;
  /** "Mam go!": a fresh photo of the animal. "To mój!": the owner's own photo of their animal. */
  photoUrl: string;
  note: string;
  status: ClaimStatus;
  /** First names only; e-mails and phone numbers are never shown. */
  claimantName: string;
  authorName: string;
  reportName: string;
  reportStatus: ReportStatus;
  reportPhoto: string | null;
  species: Species;
  lastMessageAt: string | null;
}

export interface Message {
  id: string;
  claimId: string;
  senderId: string;
  createdAt: string;
  body: string;
  photoUrl: string | null;
}

export type NotificationKind = 'claim' | 'claim_accepted' | 'claim_rejected' | 'message' | 'sighting' | 'checkin';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  createdAt: string;
  readAt: string | null;
  reportId: string | null;
  claimId: string | null;
  reportName: string;
  reportKind: ReportKind;
  actorName: string;
}

export interface NewFoundInput {
  species: Species;
  breed: string;
  description: string;
  /** Where the animal is now, e.g. "U mnie w domu". */
  whereNow: string;
  photos: File[];
  foundAt: string;
  location: LatLng;
  placeLabel: string;
}

/** Changes to a post. Fields that do not apply to its kind are ignored (name and reward only for lost animals). */
export interface EditReportInput {
  name: string;
  breed: string;
  description: string;
  /** Lost: how to behave. Found: where the animal is now. */
  behaviour: string;
  reward: number;
  location: LatLng;
  placeLabel: string;
  /** Photos already in the post that stay, in order. */
  keepPhotos: string[];
  newPhotos: File[];
}

/** Something a person can report to moderators. */
export type AbuseTarget = 'report' | 'sighting' | 'claim';

/** One reported thing on the moderation page. */
export interface ModItem {
  targetKind: AbuseTarget;
  targetId: string;
  /** The post to open for context. */
  reportId: string | null;
  createdAt: string;
  reasons: string[];
  reporters: number;
  authorId: string;
  authorName: string;
  /** Distinct people with open reports against the author. */
  authorReports: number;
  authorBanned: boolean;
  title: string;
  body: string;
  photoUrl: string | null;
  /** Already hidden (automatically or by a moderator); for a chat: closed. */
  hidden: boolean;
}

export interface BannedUser {
  userId: string;
  name: string;
  createdAt: string;
  reason: string;
  auto: boolean;
}

export interface NewClaimInput {
  reportId: string;
  photo: File;
  note: string;
}

/** A chat can be written in only while the claim is accepted and the animal is still being searched for. */
export const chatOpen = (c: Pick<Claim, 'status' | 'reportStatus'>) => c.status === 'accepted' && c.reportStatus === 'lost';

/** 'guest' = test mode without an account (Supabase anonymous sign-in), shown only while it is switched on. */
export type Provider = 'google' | 'facebook' | 'guest';

export interface Account {
  userId: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
}

export interface AuthApi {
  /** The signed-in account, or null when nobody is signed in. */
  current(): Promise<Account | null>;
  /** Which sign-in providers are switched on in the backend. */
  providers(): Promise<Record<Provider, boolean>>;
  /** Leaves the page for the provider's sign-in and comes back to the current screen. */
  signIn(provider: Provider): Promise<void>;
  signOut(): Promise<void>;
  /** Deletes the user's reports, sightings, photos and account. */
  deleteAccount(): Promise<void>;
  /** Called after sign-in, sign-out or a change of account. Returns unsubscribe. */
  onChange(cb: () => void): () => void;
}

/** Thrown when an action needs a signed-in user. */
export class NotSignedInError extends Error {
  constructor() {
    super('Zaloguj się, żeby to zrobić.');
    this.name = 'NotSignedInError';
  }
}

export interface Api {
  /** 'supabase' when connected to the shared backend, 'demo' when data stays on this device. */
  mode: 'supabase' | 'demo';
  auth: AuthApi;
  /** The signed-in user's id. Throws NotSignedInError when nobody is signed in. */
  userId(): Promise<string>;
  /** Posts of both kinds, newest first. */
  listReports(): Promise<Report[]>;
  getReport(id: string): Promise<Report | null>;
  listSightings(reportId: string): Promise<Sighting[]>;
  createReport(input: NewReportInput): Promise<Report>;
  /** "Znalazłem": a found animal looking for its owner. */
  createFound(input: NewFoundInput): Promise<Report>;
  createSighting(input: NewSightingInput): Promise<Sighting>;
  setStatus(reportId: string, status: ReportStatus): Promise<void>;
  updateReport(reportId: string, input: EditReportInput): Promise<void>;
  /** "Dalej szukam": answers the weekly question, and brings back a post hidden for want of an answer. */
  confirmReport(reportId: string): Promise<void>;
  /** The animal's owner hides or shows a sighting. */
  setSightingHidden(sightingId: string, hidden: boolean): Promise<void>;
  /** "Zgłoś nadużycie" on a post or a sighting. 3 reports hide it until a moderator decides. */
  reportContent(target: 'report' | 'sighting', id: string, reason: string): Promise<void>;
  /** Whether the signed-in account is blocked from adding anything. */
  amIBanned(): Promise<boolean>;

  /* Moderation (only for moderators) ------------------------------------- */
  isAdmin(): Promise<boolean>;
  moderationQueue(): Promise<ModItem[]>;
  /** keep: show again and close the reports. remove: delete the post or sighting, close the chat. */
  moderate(target: AbuseTarget, id: string, action: 'keep' | 'remove'): Promise<void>;
  setBanned(userId: string, banned: boolean): Promise<void>;
  listBanned(): Promise<BannedUser[]>;

  /* "Mam go!" and chat ---------------------------------------------------- */
  createClaim(input: NewClaimInput): Promise<Claim>;
  /** Claims the user made, plus claims on the user's reports. */
  listClaims(): Promise<Claim[]>;
  getClaim(id: string): Promise<Claim | null>;
  /** Owner opens the chat; their first message goes with it. */
  acceptClaim(id: string, firstMessage: string): Promise<void>;
  /** Owner: "To nie mój zwierzak". */
  rejectClaim(id: string): Promise<void>;
  listMessages(claimId: string): Promise<Message[]>;
  sendMessage(claimId: string, body: string, photo: File | null): Promise<void>;
  /** "Zgłoś / zablokuj": reports the other person; with block, closes the chat and stops new claims from them. */
  reportClaim(id: string, reason: string, block: boolean): Promise<void>;

  /* Notifications (bell) -------------------------------------------------- */
  listNotifications(): Promise<AppNotification[]>;
  markNotificationsRead(ids?: string[]): Promise<void>;

  /** Called whenever reports or sightings change (realtime in supabase mode). Returns unsubscribe. */
  subscribe(onChange: () => void): () => void;
}

export const SPECIES_LABEL: Record<Species, string> = { dog: 'Pies', cat: 'Kot', other: 'Inne' };
export const CERTAINTY_LABEL: Record<Certainty, string> = { sure: 'Na pewno', likely: 'Chyba tak', unsure: 'Nie wiem' };

export const FOUND_TITLE: Record<Species, string> = { dog: 'Znaleziony pies', cat: 'Znaleziony kot', other: 'Znalezione zwierzę' };

/** Where a found animal was picked up is kept only to about 100 m: the list shows the street, never the exact spot. */
export const roundLocation = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });

const DAY = 86400000;
/** The weekly question comes 7 days after the last "Dalej szukam"; 3 days without an answer hide the post. */
export const CHECKIN_AFTER_MS = 7 * DAY;
export const HIDE_AFTER_MS = 10 * DAY;
/** A found animal stays on the map this long, with a "Wrócił do domu!" badge. */
export const FOUND_ON_MAP_MS = 12 * 3600000;

const openFor = (r: Pick<Report, 'status' | 'confirmedAt'>, now: number) => (r.status === 'lost' ? now - new Date(r.confirmedAt).getTime() : 0);
export const checkinDue = (r: Pick<Report, 'status' | 'confirmedAt'>, now = Date.now()) => openFor(r, now) > CHECKIN_AFTER_MS;
/** Not confirmed for 10 days: hidden from the map and the list until the author restores it. */
export const isStale = (r: Pick<Report, 'status' | 'confirmedAt'>, now = Date.now()) => openFor(r, now) > HIDE_AFTER_MS;
/** Shown on the map or the "Znalezione" list. */
export const isListed = (r: Report, now = Date.now()) => r.status === 'lost' && !r.modHidden && !isStale(r, now);
