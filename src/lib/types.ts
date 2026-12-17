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

export interface Api {
  /** 'supabase' when connected to the shared backend, 'demo' when data stays on this device. */
  mode: 'supabase' | 'demo';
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
