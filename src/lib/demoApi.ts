import {
  NotSignedInError, chatOpen, type Api, type AppNotification, type AuthApi, type Claim, type ClaimStatus, type Message,
  type NewClaimInput, type NewReportInput, type NewSightingInput, type NotificationKind, type Report, type ReportStatus, type Sighting
} from './types';
import { blobToDataUrl, shrinkImage } from './image';

/**
 * Device-only backend used when no Supabase project is configured.
 * Everything lives in localStorage, seeded with a few example reports so the app is explorable.
 */

const KEY = 'tropem-demo-v2';

type StoredReport = Omit<Report, 'sightingsCount' | 'lastSightingAt'>;
interface StoredClaim {
  id: string;
  reportId: string;
  finderId: string;
  createdAt: string;
  photoUrl: string;
  note: string;
  status: ClaimStatus;
}
type StoredNotification = AppNotification & { userId: string };
interface Db {
  me: string;
  reports: StoredReport[];
  sightings: Sighting[];
  claims: StoredClaim[];
  messages: Message[];
  notifications: StoredNotification[];
  blocks: { blocker: string; blocked: string }[];
  abuse: { reporter: string; claimId: string; reason: string; at: string }[];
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
  return { me, reports, sightings, claims: [], messages: [], notifications: [], blocks: [], abuse: [] };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw) as Db;
      // Data saved by the stage 1 version has no chat tables yet.
      db.claims ??= [];
      db.messages ??= [];
      db.notifications ??= [];
      db.blocks ??= [];
      db.abuse ??= [];
      return db;
    }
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
    const gone = new Set(db.claims.filter((c) => c.finderId === db.me || mine.has(c.reportId)).map((c) => c.id));
    db.claims = db.claims.filter((c) => !gone.has(c.id));
    db.messages = db.messages.filter((m) => !gone.has(m.claimId));
    db.notifications = db.notifications.filter((n) => n.userId !== db.me);
    db.me = id();
    save(db);
    setSignedIn(false);
  },
  onChange(cb) {
    authListeners.add(cb);
    return () => authListeners.delete(cb);
  }
};

/* "Mam go!", chat and notifications ------------------------------------------------
 * The demo plays the other person too: owners of the example reports answer a claim and reply in the chat,
 * and a made-up finder sends a claim a few seconds after you add your own report. */
const NEIGHBOUR = 'demo-neighbour';
const FINDER = 'demo-finder';
const NAMES: Record<string, string> = { [NEIGHBOUR]: 'Marek', [FINDER]: 'Kasia' };
const nameOf = (db: Db, uid: string) => (uid === db.me ? 'Ola' : NAMES[uid] ?? 'Sąsiad');

function hydrateClaim(db: Db, c: StoredClaim): Claim | null {
  const r = db.reports.find((x) => x.id === c.reportId);
  if (!r) return null;
  const last = db.messages.filter((m) => m.claimId === c.id).map((m) => m.createdAt).sort().pop() ?? null;
  return {
    ...c, ownerId: r.ownerId, finderName: nameOf(db, c.finderId), ownerName: nameOf(db, r.ownerId), reportName: r.name,
    reportStatus: r.status, reportPhoto: r.photoUrls[0] ?? null, species: r.species, lastMessageAt: last
  };
}

/** Same rules as the database trigger: nothing for your own actions, one unread "message" entry per chat. */
function pushNotification(db: Db, userId: string, kind: NotificationKind, reportId: string, claimId: string | null, actorId: string) {
  if (userId === actorId) return;
  const report = db.reports.find((r) => r.id === reportId);
  const now = new Date().toISOString();
  if (kind === 'message') {
    const open = db.notifications.find((n) => n.userId === userId && n.kind === 'message' && n.claimId === claimId && !n.readAt);
    if (open) {
      open.createdAt = now;
      return;
    }
  }
  db.notifications.push({
    id: id(), userId, kind, createdAt: now, readAt: null, reportId, claimId, reportName: report?.name ?? '', actorName: nameOf(db, actorId)
  });
}

function addMessage(db: Db, claimId: string, senderId: string, body: string, photoUrl: string | null = null) {
  db.messages.push({ id: id(), claimId, senderId, createdAt: new Date().toISOString(), body, photoUrl });
}

/** Runs a change by the simulated other person after a pause, as if it came from the server. */
function later(ms: number, change: (db: Db) => void) {
  window.setTimeout(() => {
    const db = load();
    change(db);
    save(db);
    notify();
  }, ms);
}

function ownerOf(db: Db, c: StoredClaim) {
  return db.reports.find((r) => r.id === c.reportId)?.ownerId;
}

const OWNER_REPLIES = [
  'Dziękuję! Już wsiadam w samochód, będę za ok. 15 minut.',
  'Proszę, nie puszczaj jej/go. Jeśli możesz, daj trochę wody.',
  'Jestem na miejscu, widzę Cię!'
];
const FINDER_REPLIES = [
  'Dzień dobry! Jestem przy wejściu do parku od Puławskiej, czekam z nim/nią.',
  'Jest spokojny/a, ale przestraszony/a. Mogę podać numer telefonu, jeśli wolisz zadzwonić.',
  'Super, czekamy!'
];

/** A drawn "photo" for the made-up finder's claim (the demo has no real pictures). */
const SAMPLE_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfe3c8"/><stop offset="1" stop-color="#8fb39a"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><g fill="#3b2f2a" opacity="0.85"><ellipse cx="200" cy="190" rx="62" ry="54"/><ellipse cx="128" cy="120" rx="24" ry="32"/><ellipse cx="176" cy="88" rx="24" ry="32"/><ellipse cx="224" cy="88" rx="24" ry="32"/><ellipse cx="272" cy="120" rx="24" ry="32"/></g><text x="200" y="284" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle">przykładowe zdjęcie (tryb demo)</text></svg>'
  );

function demoFinderClaims(reportId: string) {
  later(6000, (db) => {
    const r = db.reports.find((x) => x.id === reportId);
    if (!r || r.status !== 'lost') return;
    const c: StoredClaim = {
      id: id(), reportId, finderId: FINDER, createdAt: new Date().toISOString(), photoUrl: SAMPLE_PHOTO,
      note: 'Siedzi przy mnie przy wejściu do parku. Ma obrożę, jest spokojny/a.', status: 'pending'
    };
    db.claims.push(c);
    pushNotification(db, r.ownerId, 'claim', reportId, c.id, FINDER);
  });
}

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
    demoFinderClaims(r.id);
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
    const owner = db.reports.find((x) => x.id === s.reportId)?.ownerId;
    if (owner) pushNotification(db, owner, 'sighting', s.reportId, null, db.me);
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
  async createClaim(input: NewClaimInput) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const r = db.reports.find((x) => x.id === input.reportId);
    if (!r || r.status !== 'lost') throw new Error('To ogłoszenie jest już zamknięte.');
    if (r.ownerId === db.me) throw new Error('To Twoje ogłoszenie.');
    if (db.claims.some((c) => c.reportId === r.id && c.finderId === db.me && (c.status === 'pending' || c.status === 'accepted')))
      throw new Error('Już wysłałeś(-aś) „Mam go!” dla tego zwierzaka.');
    if (db.blocks.some((b) => b.blocker === r.ownerId && b.blocked === db.me)) throw new Error('Nie możesz wysłać zgłoszenia do tej osoby.');
    const c: StoredClaim = {
      id: id(), reportId: r.id, finderId: db.me, createdAt: new Date().toISOString(),
      photoUrl: await toDataUrl(input.photo), note: input.note, status: 'pending'
    };
    db.claims.push(c);
    pushNotification(db, r.ownerId, 'claim', r.id, c.id, db.me);
    save(db);
    notify();
    if (r.ownerId !== db.me) {
      later(4000, (d) => {
        const cl = d.claims.find((x) => x.id === c.id);
        if (!cl || cl.status !== 'pending') return;
        addMessage(d, cl.id, r.ownerId, `Dzień dobry! Na zdjęciu to chyba ${r.name}! Gdzie jesteś? Mogę od razu podjechać.`);
        cl.status = 'accepted';
        pushNotification(d, cl.finderId, 'claim_accepted', r.id, cl.id, r.ownerId);
      });
    }
    return hydrateClaim(db, c)!;
  },
  async listClaims() {
    if (!signedIn()) return [];
    const db = load();
    return db.claims
      .filter((c) => c.finderId === db.me || ownerOf(db, c) === db.me)
      .map((c) => hydrateClaim(db, c))
      .filter((c): c is Claim => !!c)
      .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  },
  async getClaim(claimId) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    if (!c || (c.finderId !== db.me && ownerOf(db, c) !== db.me)) return null;
    return hydrateClaim(db, c);
  },
  async acceptClaim(claimId, firstMessage) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    if (!c || ownerOf(db, c) !== db.me) throw new Error('To nie Twoje ogłoszenie.');
    if (c.status !== 'pending') throw new Error('Na to zgłoszenie już odpowiedziałeś(-aś).');
    addMessage(db, c.id, db.me, firstMessage.trim());
    c.status = 'accepted';
    pushNotification(db, c.finderId, 'claim_accepted', c.reportId, c.id, db.me);
    save(db);
    notify();
    if (c.finderId === FINDER) later(3500, (d) => {
      addMessage(d, c.id, FINDER, FINDER_REPLIES[0]);
      pushNotification(d, d.me, 'message', c.reportId, c.id, FINDER);
    });
  },
  async rejectClaim(claimId) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    if (!c || ownerOf(db, c) !== db.me || c.status !== 'pending') throw new Error('Nie można odrzucić tego zgłoszenia.');
    c.status = 'rejected';
    pushNotification(db, c.finderId, 'claim_rejected', c.reportId, c.id, db.me);
    save(db);
    notify();
  },
  async listMessages(claimId) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    return db.messages.filter((m) => m.claimId === claimId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async sendMessage(claimId, body, photo) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    const full = c && hydrateClaim(db, c);
    if (!c || !full || (c.finderId !== db.me && full.ownerId !== db.me)) throw new Error('Nie masz dostępu do tej rozmowy.');
    if (!chatOpen(full)) throw new Error('Ta rozmowa jest zamknięta.');
    if (!body.trim() && !photo) return;
    addMessage(db, c.id, db.me, body.trim(), photo ? await toDataUrl(photo) : null);
    const other = c.finderId === db.me ? full.ownerId : c.finderId;
    pushNotification(db, other, 'message', c.reportId, c.id, db.me);
    save(db);
    notify();
    const theirs = db.messages.filter((m) => m.claimId === c.id && m.senderId === other).length;
    const replies = other === FINDER ? FINDER_REPLIES : OWNER_REPLIES;
    const reply = replies[other === FINDER ? theirs : theirs - 1];
    if (other in NAMES && reply) later(3000, (d) => {
      const cl = d.claims.find((x) => x.id === c.id);
      if (!cl || cl.status !== 'accepted') return;
      addMessage(d, c.id, other, reply);
      pushNotification(d, d.me, 'message', c.reportId, c.id, other);
    });
  },
  async reportClaim(claimId, reason, block) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    const owner = c && ownerOf(db, c);
    if (!c || (c.finderId !== db.me && owner !== db.me)) throw new Error('Nie masz dostępu do tej rozmowy.');
    db.abuse.push({ reporter: db.me, claimId, reason, at: new Date().toISOString() });
    if (block) {
      db.blocks.push({ blocker: db.me, blocked: c.finderId === db.me ? owner! : c.finderId });
      c.status = 'blocked';
    }
    save(db);
    notify();
  },
  async listNotifications() {
    if (!signedIn()) return [];
    const db = load();
    return db.notifications
      .filter((n) => n.userId === db.me)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50)
      .map(({ userId: _u, ...n }) => n);
  },
  async markNotificationsRead(ids) {
    if (!signedIn()) return;
    const db = load();
    const now = new Date().toISOString();
    let changed = false;
    for (const n of db.notifications) {
      if (n.userId === db.me && !n.readAt && (!ids || ids.includes(n.id))) {
        n.readAt = now;
        changed = true;
      }
    }
    if (!changed) return;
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
