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
  /** Sum of all pledges, including the owner's own. */
  rewardTotal: number;
  backers: number;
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

export interface Pledge {
  id: string;
  reportId: string;
  userId: string;
  amount: number;
  createdAt: string;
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

export type LoginKind = 'email' | 'phone';

export interface Account {
  userId: string;
  email: string | null;
  phone: string | null;
  /** Signed in without an e-mail or phone number. */
  anonymous: boolean;
}

export interface AuthApi {
  /** The signed-in account, or null when nobody is signed in yet. */
  current(): Promise<Account | null>;
  /** Which one-time-code logins the backend can deliver. */
  methods(): Promise<Record<LoginKind, boolean>>;
  /** Send a one-time code. An anonymous user keeps their reports: the address is attached to the same account. */
  sendCode(kind: LoginKind, address: string): Promise<void>;
  verifyCode(kind: LoginKind, address: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  /** Called after sign-in, sign-out or a change of account. Returns unsubscribe. */
  onChange(cb: () => void): () => void;
  /** Demo mode only: the code that always works, shown on the code screen. */
  demoCode?: string;
}

export interface Api {
  /** 'supabase' when connected to the shared backend, 'demo' when data stays on this device. */
  mode: 'supabase' | 'demo';
  auth: AuthApi;
  /** The signed-in user's id; signs in anonymously when nobody is signed in. */
  userId(): Promise<string>;
  listReports(): Promise<Report[]>;
  getReport(id: string): Promise<Report | null>;
  listSightings(reportId: string): Promise<Sighting[]>;
  createReport(input: NewReportInput): Promise<Report>;
  createSighting(input: NewSightingInput): Promise<Sighting>;
  pledge(reportId: string, amount: number): Promise<void>;
  setStatus(reportId: string, status: ReportStatus): Promise<void>;
  /** Called whenever reports or sightings change (realtime in supabase mode). Returns unsubscribe. */
  subscribe(onChange: () => void): () => void;
}

export const SPECIES_LABEL: Record<Species, string> = { dog: 'Pies', cat: 'Kot', other: 'Inne' };
export const CERTAINTY_LABEL: Record<Certainty, string> = { sure: 'Na pewno', likely: 'Chyba tak', unsure: 'Nie wiem' };
