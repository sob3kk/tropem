import type { Api, AuthApi, NewReportInput, NewSightingInput, Pledge, Report, ReportStatus, Sighting } from './types';
import { blobToDataUrl, shrinkImage } from './image';

/**
 * Device-only backend used when no Supabase project is configured.
 * Everything lives in localStorage, seeded with a few example reports so the app is explorable.
 */

const KEY = 'tropem-demo-v1';

type StoredReport = Omit<Report, 'rewardTotal' | 'backers' | 'sightingsCount' | 'lastSightingAt'>;
interface Db {
  me: string;
  reports: StoredReport[];
  sightings: Sighting[];
  pledges: Pledge[];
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
      status: 'lost', alertRadiusKm: 3
    },
    {
      id: rex, createdAt: ago(1300), ownerId: neighbour, name: 'Rex', species: 'dog', breed: 'owczarek niemiecki',
      description: 'Duży, podpalany, niebieska obroża z adresówką. Zachipowany.',
      behaviour: 'Przyjazny, ale nie podchodź do niego, gdy jest przy ulicy.',
      photoUrls: [], lastSeenAt: ago(1300), location: { lat: 52.1905, lng: 21.0262 }, placeLabel: 'ul. Woronicza, Mokotów',
      status: 'lost', alertRadiusKm: 5
    },
    {
      id: mruczek, createdAt: ago(5 * 1440), ownerId: neighbour, name: 'Mruczek', species: 'cat', breed: 'europejski, rudy',
      description: 'Rudy pręgowany kocur, biała końcówka ogona, bez obroży.',
      behaviour: 'Chowa się w piwnicach i pod samochodami. Sprawdź piwnicę i daj znać.',
      photoUrls: [], lastSeenAt: ago(5 * 1440), location: { lat: 52.2071, lng: 21.0035 }, placeLabel: 'ul. Narbutta, Mokotów',
      status: 'lost', alertRadiusKm: 1
    }
  ];
  const sightings: Sighting[] = [
    { id: id(), reportId: luna, userId: 'demo-a', createdAt: ago(180), seenAt: ago(185), location: { lat: 52.1985, lng: 21.0176 }, placeLabel: 'ul. Odyńca / Puławska', certainty: 'likely', note: 'Biegła wzdłuż Puławskiej na południe.', photoUrl: null },
    { id: id(), reportId: luna, userId: 'demo-b', createdAt: ago(40), seenAt: ago(42), location: { lat: 52.1978, lng: 21.0236 }, placeLabel: 'Park Dreszera, przy stawie', certainty: 'sure', note: 'Piła wodę przy stawie, uciekła na mój widok.', photoUrl: null },
    { id: id(), reportId: rex, userId: 'demo-c', createdAt: ago(600), seenAt: ago(610), location: { lat: 52.1871, lng: 21.0219 }, placeLabel: 'Pole Mokotowskie, wejście od Żwirki', certainty: 'unsure', note: '', photoUrl: null }
  ];
  const pledges: Pledge[] = [
    { id: id(), reportId: luna, userId: neighbour, amount: 400, createdAt: ago(2 * 1440) },
    { id: id(), reportId: luna, userId: 'demo-a', amount: 50, createdAt: ago(1000) },
    { id: id(), reportId: luna, userId: 'demo-b', amount: 50, createdAt: ago(500) },
    { id: id(), reportId: rex, userId: neighbour, amount: 1000, createdAt: ago(1300) },
    { id: id(), reportId: mruczek, userId: neighbour, amount: 200, createdAt: ago(5 * 1440) }
  ];
  return { me, reports, sightings, pledges };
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
  const pledges = db.pledges.filter((p) => p.reportId === r.id);
  const sightings = db.sightings.filter((s) => s.reportId === r.id);
  const last = sightings.map((s) => s.seenAt).sort().pop() || null;
  return {
    ...r,
    rewardTotal: pledges.reduce((a, p) => a + p.amount, 0),
    backers: new Set(pledges.map((p) => p.userId)).size,
    sightingsCount: sightings.length,
    lastSightingAt: last
  };
}

async function toDataUrl(file: File) {
  return blobToDataUrl(await shrinkImage(file, 900, 0.75));
}

/* Demo sign-in: any address works, the code is always DEMO_CODE. The device keeps one user id throughout. */
const AUTH_KEY = 'tropem-demo-auth';
const DEMO_CODE = '123456';
interface DemoAuth {
  signedIn: boolean;
  email: string | null;
  phone: string | null;
}
const authListeners = new Set<() => void>();

function loadAuth(): DemoAuth {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { signedIn: false, email: null, phone: null };
}

function saveAuth(a: DemoAuth) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(a));
  authListeners.forEach((l) => l());
  notify();
}

const demoAuth: AuthApi = {
  demoCode: DEMO_CODE,
  async current() {
    const a = loadAuth();
    if (!a.signedIn) return null;
    return { userId: load().me, email: a.email, phone: a.phone, anonymous: !a.email && !a.phone };
  },
  async methods() {
    return { email: true, phone: true };
  },
  async sendCode() {
    await new Promise((r) => setTimeout(r, 400));
  },
  async verifyCode(kind, address, code) {
    await new Promise((r) => setTimeout(r, 300));
    if (code.trim() !== DEMO_CODE) throw new Error('Nieprawidłowy kod. W trybie demo wpisz ' + DEMO_CODE + '.');
    const a = loadAuth();
    saveAuth({ ...a, signedIn: true, [kind]: address });
  },
  async signOut() {
    saveAuth({ signedIn: false, email: null, phone: null });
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
    const a = loadAuth();
    if (!a.signedIn) saveAuth({ ...a, signedIn: true });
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
    const db = load();
    const photoUrls = await Promise.all(input.photos.map(toDataUrl));
    const r: StoredReport = {
      id: id(), createdAt: new Date().toISOString(), ownerId: db.me, name: input.name, species: input.species,
      breed: input.breed, description: input.description, behaviour: input.behaviour, photoUrls,
      lastSeenAt: new Date(input.lastSeenAt).toISOString(), location: input.location, placeLabel: input.placeLabel,
      status: 'lost', alertRadiusKm: input.alertRadiusKm
    };
    db.reports.push(r);
    if (input.reward > 0) db.pledges.push({ id: id(), reportId: r.id, userId: db.me, amount: input.reward, createdAt: r.createdAt });
    save(db);
    notify();
    return hydrate(db, r);
  },
  async createSighting(input: NewSightingInput) {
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
  async pledge(reportId, amount) {
    const db = load();
    db.pledges.push({ id: id(), reportId, userId: db.me, amount, createdAt: new Date().toISOString() });
    save(db);
    notify();
  },
  async setStatus(reportId, status: ReportStatus) {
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
