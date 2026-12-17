export type Species = 'dog' | 'cat' | 'other';
export type ReportStatus = 'lost' | 'found' | 'closed';
export type Certainty = 'sure' | 'likely' | 'unsure';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Report {
  id: string;
  createdAt: string;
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

export type Provider = 'google' | 'facebook';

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
  listReports(): Promise<Report[]>;
  getReport(id: string): Promise<Report | null>;
  listSightings(reportId: string): Promise<Sighting[]>;
  createReport(input: NewReportInput): Promise<Report>;
  createSighting(input: NewSightingInput): Promise<Sighting>;
  setStatus(reportId: string, status: ReportStatus): Promise<void>;
  /** Called whenever reports or sightings change (realtime in supabase mode). Returns unsubscribe. */
  subscribe(onChange: () => void): () => void;
}

export const SPECIES_LABEL: Record<Species, string> = { dog: 'Pies', cat: 'Kot', other: 'Inne' };
export const CERTAINTY_LABEL: Record<Certainty, string> = { sure: 'Na pewno', likely: 'Chyba tak', unsure: 'Nie wiem' };
