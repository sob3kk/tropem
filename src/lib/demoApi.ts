import { NotSignedInError, type Api, type AuthApi, type NewReportInput, type NewSightingInput, type Report, type ReportStatus, type Sighting } from './types';
import { blobToDataUrl, shrinkImage } from './image';

/**
 * Device-only backend used when no Supabase project is configured.
 * Everything lives in localStorage, seeded with a few example reports so the app is explorable.
 */

const KEY = 'tropem-demo-v2';

type StoredReport = Omit<Report, 'sightingsCount' | 'lastSightingAt'>;
interface Db {
  me: string;
  reports: StoredReport[];
  sightings: Sighting[];
}

const id = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();

function seed(): Db {
  const me = id();
  const neighbour = 'demo-neighbour';
  const luna = id();
  const rex = id();
  const mruczek = id();
  const reports: StoredReport[] = [
    {
      id: luna, createdAt: ago(2 * 1440), ownerId: neighbour, name: 'Luna', species: 'dog', breed: 'mieszaniec, ok. 15 kg',
      description: 'Czarna z białą łatą na piersi, czerwona obroża. Lekko kuleje na tylną łapę.',
      behaviour: 'Płochliwa. Nie goń i nie wołaj jej — zgłoś miejsce i zostań w pobliżu.',
      photoUrls: [], lastSeenAt: ago(2 * 1440), location: { lat: 52.2006, lng: 21.0128 }, placeLabel: 'ul. Malczewskiego, Mokotów',
      status: 'lost', alertRadiusKm: 3, rewardTotal: 500
    },
    {
      id: rex, createdAt: ago(1300), ownerId: neighbour, name: 'Rex', species: 'dog', breed: 'owczarek niemiecki',
      description: 'Duży, podpalany, niebieska obroża z adresówką. Zachipowany.',
      behaviour: 'Przyjazny, ale nie podchodź do niego, gdy jest przy ulicy.',
      photoUrls: [], lastSeenAt: ago(1300), location: { lat: 52.1905, lng: 21.0262 }, placeLabel: 'ul. Woronicza, Mokotów',
      status: 'lost', alertRadiusKm: 5, rewardTotal: 1000
    },
    {
      id: mruczek, createdAt: ago(5 * 1440), ownerId: neighbour, name: 'Mruczek', species: 'cat', breed: 'europejski, rudy',
      description: 'Rudy pręgowany kocur, biała końcówka ogona, bez obroży.',
      behaviour: 'Chowa się w piwnicach i pod samochodami. Sprawdź piwnicę i daj znać.',
      photoUrls: [], lastSeenAt: ago(5 * 1440), location: { lat: 52.2071, lng: 21.0035 }, placeLabel: 'ul. Narbutta, Mokotów',
      status: 'lost', alertRadiusKm: 1, rewardTotal: 200
    }
  ];
  const sightings: Sighting[] = [
    { id: id(), reportId: luna, userId: 'demo-a', createdAt: ago(180), seenAt: ago(185), location: { lat: 52.1985, lng: 21.0176 }, placeLabel: 'ul. Odyńca / Puławska', certainty: 'likely', note: 'Biegła wzdłuż Puławskiej na południe.', photoUrl: null },
    { id: id(), reportId: luna, userId: 'demo-b', createdAt: ago(40), seenAt: ago(42), location: { lat: 52.1978, lng: 21.0236 }, placeLabel: 'Park Dreszera, przy stawie', certainty: 'sure', note: 'Piła wodę przy stawie, uciekła na mój widok.', photoUrl: null },
    { id: id(), reportId: rex, userId: 'demo-c', createdAt: ago(600), seenAt: ago(610), location: { lat: 52.1871, lng: 21.0219 }, placeLabel: 'Pole Mokotowskie, wejście od Żwirki', certainty: 'unsure', note: '', photoUrl: null }
  ];
  return { me, reports, sightings };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* corrupt storage: reseed */
  }
  const db = seed();
  save(db);
  return db;
}

function save(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function hydrate(db: Db, r: StoredReport): Report {
  const sightings = db.sightings.filter((s) => s.reportId === r.id);
  const last = sightings.map((s) => s.seenAt).sort().pop() || null;
  return {
    ...r,
    sightingsCount: sightings.length,
    lastSightingAt: last
  };
}

async function toDataUrl(file: File) {
  return blobToDataUrl(await shrinkImage(file, 900, 0.75));
}

/* Demo sign-in: "Google" and "Facebook" sign in at once as a made-up user. The device keeps one user id. */
const AUTH_KEY = 'tropem-demo-auth-v2';
const authListeners = new Set<() => void>();
const signedIn = () => localStorage.getItem(AUTH_KEY) === '1';

function setSignedIn(on: boolean) {
  if (on) localStorage.setItem(AUTH_KEY, '1');
  else localStorage.removeItem(AUTH_KEY);
  authListeners.forEach((l) => l());
  notify();
}

const demoAuth: AuthApi = {
  async current() {
    if (!signedIn()) return null;
    return { userId: load().me, name: 'Ola Kowalska', email: 'ola@przyklad.pl', avatarUrl: null };
  },
  async providers() {
    return { google: true, facebook: true };
  },
  async signIn() {
    await new Promise((r) => setTimeout(r, 300));
    setSignedIn(true);
  },
  async signOut() {
    setSignedIn(false);
  },
  async deleteAccount() {
    const db = load();
    const mine = new Set(db.reports.filter((r) => r.ownerId === db.me).map((r) => r.id));
    db.reports = db.reports.filter((r) => !mine.has(r.id));
    db.sightings = db.sightings.filter((x) => x.userId !== db.me && !mine.has(x.reportId));
    db.me = id();
    save(db);
    setSignedIn(false);
  },
  onChange(cb) {
    authListeners.add(cb);
    return () => authListeners.delete(cb);
  }
};

export const demoApi: Api = {
  mode: 'demo',
  auth: demoAuth,
  async userId() {
    if (!signedIn()) throw new NotSignedInError();
    return load().me;
  },
  async listReports() {
    const db = load();
    return db.reports.map((r) => hydrate(db, r)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async getReport(reportId) {
    const db = load();
    const r = db.reports.find((x) => x.id === reportId);
    return r ? hydrate(db, r) : null;
  },
  async listSightings(reportId) {
    return load().sightings.filter((s) => s.reportId === reportId).sort((a, b) => b.seenAt.localeCompare(a.seenAt));
  },
  async createReport(input: NewReportInput) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const photoUrls = await Promise.all(input.photos.map(toDataUrl));
    const r: StoredReport = {
      id: id(), createdAt: new Date().toISOString(), ownerId: db.me, name: input.name, species: input.species,
      breed: input.breed, description: input.description, behaviour: input.behaviour, photoUrls,
      lastSeenAt: new Date(input.lastSeenAt).toISOString(), location: input.location, placeLabel: input.placeLabel,
      status: 'lost', alertRadiusKm: input.alertRadiusKm, rewardTotal: input.reward
    };
    db.reports.push(r);
    save(db);
    notify();
    return hydrate(db, r);
  },
  async createSighting(input: NewSightingInput) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const s: Sighting = {
      id: id(), reportId: input.reportId, userId: db.me, createdAt: new Date().toISOString(),
      seenAt: new Date(input.seenAt).toISOString(), location: input.location, placeLabel: input.placeLabel,
      certainty: input.certainty, note: input.note, photoUrl: input.photo ? await toDataUrl(input.photo) : null
    };
    db.sightings.push(s);
    save(db);
    notify();
    return s;
  },
  async setStatus(reportId, status: ReportStatus) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const r = db.reports.find((x) => x.id === reportId);
    if (r && r.ownerId === db.me) r.status = status;
    save(db);
    notify();
  },
  subscribe(onChange) {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener('storage', onStorage);
    };
  }
};
