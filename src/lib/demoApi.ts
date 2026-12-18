import {
  NotSignedInError, chatOpen, type Api, type AppNotification, type AuthApi, type Claim, type ClaimStatus, type Message,
  type NewClaimInput, type NewFoundInput, type AbuseTarget, type BannedUser, type EditReportInput, type ModItem, type NewReportInput, type NewSightingInput, type NotificationKind, type Report, type ReportKind, type ReportStatus, type Sighting, CHECKIN_AFTER_MS, FOUND_TITLE, roundLocation
} from './types';
import { blobToDataUrl, shrinkImage } from './image';

/**
 * Device-only backend used when no Supabase project is configured.
 * Everything lives in localStorage, seeded with a few example reports so the app is explorable.
 */

const KEY = 'tropem-demo-v2';

type StoredReport = Omit<Report, 'sightingsCount' | 'lastSightingAt' | 'confirmedAt' | 'statusAt' | 'modHidden'> & {
  confirmedAt?: string;
  statusAt?: string;
  modHidden?: boolean;
  checkinSentAt?: string;
};
type StoredSighting = Omit<Sighting, 'hidden' | 'modHidden'> & { hidden?: boolean; modHidden?: boolean };
interface StoredAbuse {
  reporter: string;
  /** Whose content or conversation was reported. */
  reported?: string;
  claimId?: string;
  reportId?: string;
  sightingId?: string;
  reason: string;
  at: string;
  resolvedAt?: string;
}
interface StoredClaim {
  id: string;
  reportId: string;
  claimantId: string;
  createdAt: string;
  photoUrl: string;
  note: string;
  status: ClaimStatus;
}
type StoredNotification = AppNotification & { userId: string };
interface Db {
  me: string;
  reports: StoredReport[];
  sightings: StoredSighting[];
  claims: StoredClaim[];
  messages: Message[];
  notifications: StoredNotification[];
  blocks: { blocker: string; blocked: string }[];
  abuse: StoredAbuse[];
  /** Set once the stage 3 example "Znalazłem" posts were added to older saved data. */
  foundSeeded?: boolean;
  /** Accounts blocked from adding anything. */
  banned?: { userId: string; at: string; reason: string; auto: boolean }[];
  /** Set once the stage 4 example reports for the moderation page were added. */
  modSeeded?: boolean;
}

/** Author of the example "Znalazłem" posts, and an owner who answers the user's own "Znalazłem" post. */
const FOUND_AUTHOR = 'demo-found-author';
const LOOKING_OWNER = 'demo-looking-owner';
/** Posts the moderation examples. */
const TROLL = 'demo-troll';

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
      kind: 'lost', status: 'lost', alertRadiusKm: 3, rewardTotal: 500
    },
    {
      id: rex, createdAt: ago(1300), ownerId: neighbour, name: 'Rex', species: 'dog', breed: 'owczarek niemiecki',
      description: 'Duży, podpalany, niebieska obroża z adresówką. Zachipowany.',
      behaviour: 'Przyjazny, ale nie podchodź do niego, gdy jest przy ulicy.',
      photoUrls: [], lastSeenAt: ago(1300), location: { lat: 52.1905, lng: 21.0262 }, placeLabel: 'ul. Woronicza, Mokotów',
      kind: 'lost', status: 'lost', alertRadiusKm: 5, rewardTotal: 1000
    },
    {
      id: mruczek, createdAt: ago(5 * 1440), ownerId: neighbour, name: 'Mruczek', species: 'cat', breed: 'europejski, rudy',
      description: 'Rudy pręgowany kocur, biała końcówka ogona, bez obroży.',
      behaviour: 'Chowa się w piwnicach i pod samochodami. Sprawdź piwnicę i daj znać.',
      photoUrls: [], lastSeenAt: ago(5 * 1440), location: { lat: 52.2071, lng: 21.0035 }, placeLabel: 'ul. Narbutta, Mokotów',
      kind: 'lost', status: 'lost', alertRadiusKm: 1, rewardTotal: 200
    }
  ];
  const sightings: StoredSighting[] = [
    { id: id(), reportId: luna, userId: 'demo-a', createdAt: ago(180), seenAt: ago(185), location: { lat: 52.1985, lng: 21.0176 }, placeLabel: 'ul. Odyńca / Puławska', certainty: 'likely', note: 'Biegła wzdłuż Puławskiej na południe.', photoUrl: null },
    { id: id(), reportId: luna, userId: 'demo-b', createdAt: ago(40), seenAt: ago(42), location: { lat: 52.1978, lng: 21.0236 }, placeLabel: 'Park Dreszera, przy stawie', certainty: 'sure', note: 'Piła wodę przy stawie, uciekła na mój widok.', photoUrl: null },
    { id: id(), reportId: rex, userId: 'demo-c', createdAt: ago(600), seenAt: ago(610), location: { lat: 52.1871, lng: 21.0219 }, placeLabel: 'Pole Mokotowskie, wejście od Żwirki', certainty: 'unsure', note: '', photoUrl: null }
  ];
  return { me, reports: [...reports, ...seedFound()], sightings, claims: [], messages: [], notifications: [], blocks: [], abuse: [], foundSeeded: true };
}

/** A drawn picture standing in for a real photo (the demo has no real pictures). */
function drawing(species: 'dog' | 'cat', bg: [string, string], fur: string) {
  const head = species === 'cat'
    ? '<path d="M140 120 L160 60 L190 105 Z M260 120 L240 60 L210 105 Z" fill="' + fur + '"/><circle cx="200" cy="150" r="70" fill="' + fur + '"/>'
    : '<ellipse cx="135" cy="140" rx="26" ry="52" fill="' + fur + '"/><ellipse cx="265" cy="140" rx="26" ry="52" fill="' + fur + '"/><circle cx="200" cy="150" r="68" fill="' + fur + '"/>';
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + bg[0] + '"/><stop offset="1" stop-color="' + bg[1] + '"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/>' +
    head + '<circle cx="176" cy="140" r="8" fill="#1d1a17"/><circle cx="224" cy="140" r="8" fill="#1d1a17"/><ellipse cx="200" cy="172" rx="12" ry="8" fill="#1d1a17"/>' +
    '<text x="200" y="284" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle">przykładowe zdjęcie (tryb demo)</text></svg>'
  );
}

/** Example "Znalazłem" posts: animals people found and keep until the owner turns up. */
function seedFound(): StoredReport[] {
  const base = { ownerId: FOUND_AUTHOR, kind: 'found' as const, status: 'lost' as const, alertRadiusKm: 1, rewardTotal: 0 };
  return [
    {
      ...base, id: id(), createdAt: ago(35), name: FOUND_TITLE.dog, species: 'dog', breed: 'mały, biszkoptowy, kręcona sierść',
      description: 'Bez obroży, bardzo przyjazny, zadbany. Chyba niedawno się zgubił.', behaviour: 'U mnie w domu',
      photoUrls: [drawing('dog', ['#f3dfc1', '#d9a86c'], '#c98a4b')], lastSeenAt: ago(60),
      location: { lat: 52.204, lng: 21.017 }, placeLabel: 'ul. Rakowiecka, Mokotów'
    },
    {
      ...base, id: id(), createdAt: ago(5 * 60), name: FOUND_TITLE.cat, species: 'cat', breed: 'szary pręgowany, biały brzuch',
      description: 'Siedział na klatce schodowej i miauczał. Obroża z dzwoneczkiem, bez adresówki.', behaviour: 'U mnie w domu',
      photoUrls: [drawing('cat', ['#dfe6ee', '#9fb0c4'], '#6f7782')], lastSeenAt: ago(6 * 60),
      location: { lat: 52.193, lng: 21.035 }, placeLabel: 'ul. Bukowińska, Mokotów'
    },
    {
      ...base, id: id(), createdAt: ago(2 * 1440), name: FOUND_TITLE.dog, species: 'dog', breed: 'duży, czarny, labrador?',
      description: 'Ma czerwoną obrożę i chip (sprawdzone u weterynarza, ale chip niezarejestrowany).', behaviour: 'W schronisku na Paluchu',
      photoUrls: [drawing('dog', ['#e4e9dc', '#a9b796'], '#2b2724')], lastSeenAt: ago(2 * 1440 + 120),
      location: { lat: 52.165, lng: 20.98 }, placeLabel: 'ul. Łopuszańska, Włochy'
    }
  ];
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
      for (const r of db.reports) r.kind ??= 'lost';
      // Stage 2 saved the claim's sender as "finderId".
      for (const c of db.claims as (StoredClaim & { finderId?: string })[]) c.claimantId ??= c.finderId!;
      if (!db.foundSeeded) {
        db.reports.push(...seedFound());
        db.foundSeeded = true;
        save(db);
      }
      db.banned ??= [];
      if (!db.modSeeded) {
        seedModeration(db);
        save(db);
      }
      if (createCheckins(db)) save(db);
      return db;
    }
  } catch {
    /* corrupt storage: reseed */
  }
  const db = seed();
  db.banned = [];
  seedModeration(db);
  save(db);
  return db;
}

/** Example abuse reports so the moderation page has something on it: a scam post hidden after 3 reports, and a sighting. */
function seedModeration(db: Db) {
  db.modSeeded = true;
  const scam: StoredReport = {
    id: id(), createdAt: ago(300), kind: 'lost', ownerId: TROLL, name: 'Pies', species: 'dog', breed: '',
    description: 'Mam waszego psa. Przelej 300 zł na konto, to oddam. Inaczej go sprzedam.', behaviour: '', photoUrls: [],
    lastSeenAt: ago(300), location: { lat: 52.215, lng: 21.02 }, placeLabel: 'ul. Wiejska, Śródmieście',
    status: 'lost', alertRadiusKm: 1, rewardTotal: 0, modHidden: true
  };
  db.reports.push(scam);
  for (const [who, reason] of [['demo-a', 'Żąda pieniędzy'], ['demo-b', 'Oszustwo'], ['demo-c', 'Żąda pieniędzy: chce przelewu z góry']])
    db.abuse.push({ reporter: who, reported: TROLL, reportId: scam.id, reason, at: ago(200) });
  const luna = db.reports.find((r) => r.name === 'Luna');
  if (luna) {
    const fake: StoredSighting = {
      id: id(), reportId: luna.id, userId: TROLL, createdAt: ago(90), seenAt: ago(95), location: { lat: 52.199, lng: 21.0 },
      placeLabel: 'ul. Wołoska, Mokotów', certainty: 'sure', note: 'hehe widziałem go w kosmosie', photoUrl: null
    };
    db.sightings.push(fake);
    db.abuse.push({ reporter: 'demo-b', reported: TROLL, sightingId: fake.id, reason: 'Spam / żart', at: ago(80) });
  }
}

/** Same rule as public.create_checkins(): ask once a week while a post is open. */
function createCheckins(db: Db): boolean {
  let changed = false;
  const now = Date.now();
  for (const r of db.reports) {
    const confirmed = r.confirmedAt ?? r.createdAt;
    if (r.status !== 'lost' || r.modHidden || now - new Date(confirmed).getTime() <= CHECKIN_AFTER_MS) continue;
    if (r.checkinSentAt && r.checkinSentAt >= confirmed) continue;
    r.checkinSentAt = new Date().toISOString();
    pushNotification(db, r.ownerId, 'checkin', r.id, null, 'system');
    changed = true;
  }
  return changed;
}

const isAdmin = (db: Db) => signedIn() && !!db.me; // In the demo, you are the moderator.
const isBanned = (db: Db, uid: string) => !!db.banned?.some((b) => b.userId === uid);
function assertCanAdd(db: Db) {
  if (!signedIn()) throw new NotSignedInError();
  if (isBanned(db, db.me)) throw new Error(BANNED_TEXT);
}
const BANNED_TEXT = 'Twoje konto jest zablokowane po zgłoszeniach innych osób. Moderator sprawdzi sprawę.';
const visibleSighting = (db: Db, s: StoredSighting) =>
  (!s.hidden && !s.modHidden) || s.userId === db.me || db.reports.find((r) => r.id === s.reportId)?.ownerId === db.me || isAdmin(db);
const toSighting = (s: StoredSighting): Sighting => ({ ...s, hidden: !!s.hidden, modHidden: !!s.modHidden });

/** 5 different people reporting one account block it until a moderator decides. */
function autoModerate(db: Db, uid: string | undefined) {
  if (!uid) return;
  const people = new Set(db.abuse.filter((a) => a.reported === uid && !a.resolvedAt).map((a) => a.reporter));
  if (people.size >= 5 && !isBanned(db, uid)) db.banned!.push({ userId: uid, at: new Date().toISOString(), reason: 'automatycznie: 5 zgłoszeń od różnych osób', auto: true });
}

function save(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function hydrate(db: Db, r: StoredReport): Report {
  const sightings = db.sightings.filter((s) => s.reportId === r.id && !s.hidden && !s.modHidden);
  const last = sightings.map((s) => s.seenAt).sort().pop() || null;
  const { checkinSentAt: _c, ...rest } = r;
  return {
    ...rest,
    confirmedAt: r.confirmedAt ?? r.createdAt,
    statusAt: r.statusAt ?? r.createdAt,
    modHidden: !!r.modHidden,
    sightingsCount: sightings.length,
    lastSightingAt: last
  };
}
/** Posts hidden by moderation are seen only by their author and moderators. */
const canSee = (db: Db, r: StoredReport) => !r.modHidden || r.ownerId === db.me || isAdmin(db);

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
    return { google: true, facebook: true, guest: true };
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
    const gone = new Set(db.claims.filter((c) => c.claimantId === db.me || mine.has(c.reportId)).map((c) => c.id));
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
const NAMES: Record<string, string> = { [NEIGHBOUR]: 'Marek', [FINDER]: 'Kasia', [FOUND_AUTHOR]: 'Tomek', [LOOKING_OWNER]: 'Ania', [TROLL]: 'Krzysiek' };
const nameOf = (db: Db, uid: string) => (uid === db.me ? 'Ola' : NAMES[uid] ?? 'Sąsiad');

function hydrateClaim(db: Db, c: StoredClaim): Claim | null {
  const r = db.reports.find((x) => x.id === c.reportId);
  if (!r) return null;
  const last = db.messages.filter((m) => m.claimId === c.id).map((m) => m.createdAt).sort().pop() ?? null;
  return {
    ...c, authorId: r.ownerId, reportKind: r.kind, claimantName: nameOf(db, c.claimantId), authorName: nameOf(db, r.ownerId), reportName: r.name,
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
    id: id(), userId, kind, createdAt: now, readAt: null, reportId, claimId, reportName: report?.name ?? '', reportKind: report?.kind ?? 'lost', actorName: nameOf(db, actorId)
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

const LOOKING_OWNER_REPLIES = [
  'Ma małą bliznę nad lewym okiem i biały pazur na prawej przedniej łapie. Mogę też pokazać książeczkę szczepień.',
  'Mogę przyjechać dziś po 17. Pasuje?',
  'Dziękuję ogromnie, do zobaczenia!'
];
const FOUND_AUTHOR_REPLIES = [
  'Zgadza się! Możesz przyjechać dziś po 17 — napiszę dokładny adres, jak będziesz w drodze.',
  'Weź proszę smycz albo transporter.',
  'Do zobaczenia!'
];

const SIGHTING_LIMIT_TEXT = 'Możesz zgłosić najwyżej 5 widzeń na godzinę. Spróbuj trochę później.';

/** A drawn "photo" for the made-up finder's claim (the demo has no real pictures). */
const SAMPLE_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfe3c8"/><stop offset="1" stop-color="#8fb39a"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><g fill="#3b2f2a" opacity="0.85"><ellipse cx="200" cy="190" rx="62" ry="54"/><ellipse cx="128" cy="120" rx="24" ry="32"/><ellipse cx="176" cy="88" rx="24" ry="32"/><ellipse cx="224" cy="88" rx="24" ry="32"/><ellipse cx="272" cy="120" rx="24" ry="32"/></g><text x="200" y="284" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle">przykładowe zdjęcie (tryb demo)</text></svg>'
  );

function demoFinderClaims(reportId: string, kind: ReportKind) {
  later(6000, (db) => {
    const r = db.reports.find((x) => x.id === reportId);
    if (!r || r.status !== 'lost') return;
    const c: StoredClaim = kind === 'lost'
      ? {
          id: id(), reportId, claimantId: FINDER, createdAt: new Date().toISOString(), photoUrl: SAMPLE_PHOTO,
          note: 'Siedzi przy mnie przy wejściu do parku. Ma obrożę, jest spokojny/a.', status: 'pending'
        }
      : {
          id: id(), reportId, claimantId: LOOKING_OWNER, createdAt: new Date().toISOString(), photoUrl: SAMPLE_PHOTO,
          note: 'To chyba mój! Zginął wczoraj wieczorem niedaleko. Ma małą bliznę nad lewym okiem.', status: 'pending'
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
    return db.reports.filter((r) => canSee(db, r)).map((r) => hydrate(db, r)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async getReport(reportId) {
    const db = load();
    const r = db.reports.find((x) => x.id === reportId);
    return r && canSee(db, r) ? hydrate(db, r) : null;
  },
  async listSightings(reportId) {
    const db = load();
    return db.sightings
      .filter((s) => s.reportId === reportId && visibleSighting(db, s))
      .map(toSighting)
      .sort((a, b) => b.seenAt.localeCompare(a.seenAt));
  },
  async createReport(input: NewReportInput) {
    const db = load();
    assertCanAdd(db);
    const photoUrls = await Promise.all(input.photos.map(toDataUrl));
    const r: StoredReport = {
      id: id(), createdAt: new Date().toISOString(), kind: 'lost', ownerId: db.me, name: input.name, species: input.species,
      breed: input.breed, description: input.description, behaviour: input.behaviour, photoUrls,
      lastSeenAt: new Date(input.lastSeenAt).toISOString(), location: input.location, placeLabel: input.placeLabel,
      status: 'lost', alertRadiusKm: input.alertRadiusKm, rewardTotal: input.reward
    };
    db.reports.push(r);
    save(db);
    notify();
    demoFinderClaims(r.id, 'lost');
    return hydrate(db, r);
  },
  async createFound(input: NewFoundInput) {
    const db = load();
    assertCanAdd(db);
    const photoUrls = await Promise.all(input.photos.map(toDataUrl));
    const r: StoredReport = {
      id: id(), createdAt: new Date().toISOString(), kind: 'found', ownerId: db.me, name: FOUND_TITLE[input.species], species: input.species,
      breed: input.breed, description: input.description, behaviour: input.whereNow, photoUrls,
      lastSeenAt: new Date(input.foundAt).toISOString(), location: roundLocation(input.location), placeLabel: input.placeLabel,
      status: 'lost', alertRadiusKm: 1, rewardTotal: 0
    };
    db.reports.push(r);
    save(db);
    notify();
    demoFinderClaims(r.id, 'found');
    return hydrate(db, r);
  },
  async createSighting(input: NewSightingInput) {
    const db = load();
    assertCanAdd(db);
    const hourAgo = new Date(Date.now() - 3600000).toISOString();
    if (db.sightings.filter((x) => x.userId === db.me && x.createdAt > hourAgo).length >= 5) throw new Error(SIGHTING_LIMIT_TEXT);
    if (db.reports.find((x) => x.id === input.reportId)?.kind !== 'lost') throw new Error('Widzenia zgłasza się tylko dla zaginionych zwierząt.');
    const s: StoredSighting = {
      id: id(), reportId: input.reportId, userId: db.me, createdAt: new Date().toISOString(),
      seenAt: new Date(input.seenAt).toISOString(), location: input.location, placeLabel: input.placeLabel,
      certainty: input.certainty, note: input.note, photoUrl: input.photo ? await toDataUrl(input.photo) : null
    };
    db.sightings.push(s);
    const owner = db.reports.find((x) => x.id === s.reportId)?.ownerId;
    if (owner) pushNotification(db, owner, 'sighting', s.reportId, null, db.me);
    save(db);
    notify();
    return toSighting(s);
  },
  async setStatus(reportId, status: ReportStatus) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const r = db.reports.find((x) => x.id === reportId);
    if (r && r.ownerId === db.me && r.status !== status) {
      r.status = status;
      r.statusAt = new Date().toISOString();
    }
    save(db);
    notify();
  },
  async updateReport(reportId, input: EditReportInput) {
    const db = load();
    assertCanAdd(db);
    const r = db.reports.find((x) => x.id === reportId);
    if (!r || r.ownerId !== db.me) throw new Error('To nie Twoje ogłoszenie.');
    const added = await Promise.all(input.newPhotos.map(toDataUrl));
    r.photoUrls = [...input.keepPhotos.filter((u) => r.photoUrls.includes(u)), ...added].slice(0, r.kind === 'found' ? 3 : 5);
    if (r.kind === 'lost') {
      r.name = input.name;
      r.rewardTotal = input.reward;
      r.location = input.location;
    } else r.location = roundLocation(input.location);
    r.breed = input.breed;
    r.description = input.description;
    r.behaviour = input.behaviour;
    r.placeLabel = input.placeLabel;
    save(db);
    notify();
  },
  async confirmReport(reportId) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const r = db.reports.find((x) => x.id === reportId);
    if (!r || r.ownerId !== db.me) throw new Error('To nie Twoje ogłoszenie.');
    r.confirmedAt = new Date().toISOString();
    // The weekly question is answered.
    for (const n of db.notifications) if (n.userId === db.me && n.kind === 'checkin' && n.reportId === r.id && !n.readAt) n.readAt = r.confirmedAt;
    save(db);
    notify();
  },
  async setSightingHidden(sightingId, hidden) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const s = db.sightings.find((x) => x.id === sightingId);
    if (!s || db.reports.find((r) => r.id === s.reportId)?.ownerId !== db.me) throw new Error('To nie Twoje ogłoszenie.');
    s.hidden = hidden;
    save(db);
    notify();
  },
  async reportContent(target, targetId, reason) {
    const db = load();
    assertCanAdd(db);
    const author = target === 'report' ? db.reports.find((r) => r.id === targetId)?.ownerId : db.sightings.find((x) => x.id === targetId)?.userId;
    if (!author) throw new Error('Nie znaleziono — mogło zostać usunięte.');
    if (author === db.me) throw new Error('To Twoja treść.');
    const key = target === 'report' ? 'reportId' : 'sightingId';
    if (!db.abuse.some((a) => a.reporter === db.me && a[key] === targetId)) {
      db.abuse.push({ reporter: db.me, reported: author, [key]: targetId, reason, at: new Date().toISOString() });
    }
    const open = new Set(db.abuse.filter((a) => a[key] === targetId && !a.resolvedAt).map((a) => a.reporter));
    if (open.size >= 3) {
      const item = target === 'report' ? db.reports.find((r) => r.id === targetId) : db.sightings.find((x) => x.id === targetId);
      if (item) item.modHidden = true;
    }
    autoModerate(db, author);
    save(db);
    notify();
  },
  async amIBanned() {
    if (!signedIn()) return false;
    const db = load();
    return isBanned(db, db.me);
  },
  async isAdmin() {
    return isAdmin(load());
  },
  async moderationQueue() {
    const db = load();
    if (!isAdmin(db)) throw new Error('Ta strona jest tylko dla moderatorów.');
    const groups = new Map<string, StoredAbuse[]>();
    for (const a of db.abuse) {
      if (a.resolvedAt) continue;
      const k = a.reportId ? 'report:' + a.reportId : a.sightingId ? 'sighting:' + a.sightingId : 'claim:' + a.claimId;
      groups.set(k, [...(groups.get(k) ?? []), a]);
    }
    const items: ModItem[] = [];
    for (const [k, list] of groups) {
      const [kind, tid] = k.split(':') as [AbuseTarget, string];
      list.sort((a, b) => b.at.localeCompare(a.at));
      let author = list[0].reported;
      let reportId: string | null = null, title = '', body = '', photoUrl: string | null = null, hidden = false;
      if (kind === 'report') {
        const r = db.reports.find((x) => x.id === tid);
        if (!r) continue;
        reportId = r.id; title = r.name; body = r.description; photoUrl = r.photoUrls[0] ?? null; hidden = !!r.modHidden; author ??= r.ownerId;
      } else if (kind === 'sighting') {
        const x = db.sightings.find((y) => y.id === tid);
        if (!x) continue;
        reportId = x.reportId; title = 'Widzenie: ' + (db.reports.find((r) => r.id === x.reportId)?.name ?? ''); body = x.placeLabel + ' — ' + x.note;
        photoUrl = x.photoUrl; hidden = !!x.modHidden; author ??= x.userId;
      } else {
        const c = db.claims.find((y) => y.id === tid);
        if (!c) continue;
        reportId = c.reportId; title = 'Rozmowa: ' + (db.reports.find((r) => r.id === c.reportId)?.name ?? '');
        body = db.messages.filter((m) => m.claimId === c.id).slice(-5).reverse().map((m) => m.body).join(' / ');
        photoUrl = c.photoUrl; hidden = c.status === 'blocked';
        author ??= list[0].reporter === c.claimantId ? ownerOf(db, c) : c.claimantId;
      }
      const uid = author ?? '';
      items.push({
        targetKind: kind, targetId: tid, reportId, createdAt: list[0].at, reasons: list.map((a) => a.reason),
        reporters: new Set(list.map((a) => a.reporter)).size, authorId: uid, authorName: nameOf(db, uid),
        authorReports: new Set(db.abuse.filter((a) => a.reported === uid && !a.resolvedAt).map((a) => a.reporter)).size,
        authorBanned: isBanned(db, uid), title, body, photoUrl, hidden
      });
    }
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async moderate(target, targetId, action) {
    const db = load();
    if (!isAdmin(db)) throw new Error('Ta strona jest tylko dla moderatorów.');
    const now = new Date().toISOString();
    const key = target === 'report' ? 'reportId' : target === 'sighting' ? 'sightingId' : 'claimId';
    for (const a of db.abuse) if (a[key] === targetId && !a.resolvedAt) a.resolvedAt = now;
    if (target === 'report') {
      if (action === 'keep') { const r = db.reports.find((x) => x.id === targetId); if (r) r.modHidden = false; }
      else {
        db.reports = db.reports.filter((x) => x.id !== targetId);
        db.sightings = db.sightings.filter((x) => x.reportId !== targetId);
      }
    } else if (target === 'sighting') {
      if (action === 'keep') { const x = db.sightings.find((y) => y.id === targetId); if (x) x.modHidden = false; }
      else db.sightings = db.sightings.filter((y) => y.id !== targetId);
    } else if (action === 'remove') {
      const c = db.claims.find((y) => y.id === targetId);
      if (c) c.status = 'blocked';
    }
    save(db);
    notify();
  },
  async setBanned(userId, banned) {
    const db = load();
    if (!isAdmin(db)) throw new Error('Ta strona jest tylko dla moderatorów.');
    if (banned) {
      if (!isBanned(db, userId)) db.banned!.push({ userId, at: new Date().toISOString(), reason: 'przez moderatora', auto: false });
    } else {
      db.banned = db.banned!.filter((b) => b.userId !== userId);
      const now = new Date().toISOString();
      for (const a of db.abuse) if (a.reported === userId && !a.resolvedAt) a.resolvedAt = now;
    }
    save(db);
    notify();
  },
  async listBanned(): Promise<BannedUser[]> {
    const db = load();
    if (!isAdmin(db)) throw new Error('Ta strona jest tylko dla moderatorów.');
    return db.banned!.map((b) => ({ userId: b.userId, name: nameOf(db, b.userId), createdAt: b.at, reason: b.reason, auto: b.auto }));
  },
  async createClaim(input: NewClaimInput) {
    const db = load();
    assertCanAdd(db);
    const r = db.reports.find((x) => x.id === input.reportId);
    if (!r || r.status !== 'lost') throw new Error('To ogłoszenie jest już zamknięte.');
    if (r.ownerId === db.me) throw new Error('To Twoje ogłoszenie.');
    if (db.claims.some((c) => c.reportId === r.id && c.claimantId === db.me && (c.status === 'pending' || c.status === 'accepted')))
      throw new Error(r.kind === 'found' ? 'Już wysłałeś(-aś) „To mój!” dla tego zwierzaka.' : 'Już wysłałeś(-aś) „Mam go!” dla tego zwierzaka.');
    if (db.blocks.some((b) => b.blocker === r.ownerId && b.blocked === db.me)) throw new Error('Nie możesz wysłać zgłoszenia do tej osoby.');
    const c: StoredClaim = {
      id: id(), reportId: r.id, claimantId: db.me, createdAt: new Date().toISOString(),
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
        addMessage(d, cl.id, r.ownerId, r.kind === 'found'
          ? 'Dzień dobry! Możliwe, że to Twój zwierzak. Opisz proszę jakiś znak szczególny, którego nie widać na zdjęciach — wtedy umówimy się na odbiór.'
          : `Dzień dobry! Na zdjęciu to chyba ${r.name}! Gdzie jesteś? Mogę od razu podjechać.`);
        cl.status = 'accepted';
        pushNotification(d, cl.claimantId, 'claim_accepted', r.id, cl.id, r.ownerId);
      });
    }
    return hydrateClaim(db, c)!;
  },
  async listClaims() {
    if (!signedIn()) return [];
    const db = load();
    return db.claims
      .filter((c) => c.claimantId === db.me || ownerOf(db, c) === db.me)
      .map((c) => hydrateClaim(db, c))
      .filter((c): c is Claim => !!c)
      .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  },
  async getClaim(claimId) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    if (!c || (c.claimantId !== db.me && ownerOf(db, c) !== db.me)) return null;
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
    pushNotification(db, c.claimantId, 'claim_accepted', c.reportId, c.id, db.me);
    save(db);
    notify();
    const claimant = c.claimantId;
    const replies = claimant === FINDER ? FINDER_REPLIES : claimant === LOOKING_OWNER ? LOOKING_OWNER_REPLIES : null;
    if (replies) later(3500, (d) => {
      addMessage(d, c.id, claimant, replies[0]);
      pushNotification(d, d.me, 'message', c.reportId, c.id, claimant);
    });
  },
  async rejectClaim(claimId) {
    if (!signedIn()) throw new NotSignedInError();
    const db = load();
    const c = db.claims.find((x) => x.id === claimId);
    if (!c || ownerOf(db, c) !== db.me || c.status !== 'pending') throw new Error('Nie można odrzucić tego zgłoszenia.');
    c.status = 'rejected';
    pushNotification(db, c.claimantId, 'claim_rejected', c.reportId, c.id, db.me);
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
    if (!c || !full || (c.claimantId !== db.me && full.authorId !== db.me)) throw new Error('Nie masz dostępu do tej rozmowy.');
    if (!chatOpen(full)) throw new Error('Ta rozmowa jest zamknięta.');
    if (!body.trim() && !photo) return;
    addMessage(db, c.id, db.me, body.trim(), photo ? await toDataUrl(photo) : null);
    const other = c.claimantId === db.me ? full.authorId : c.claimantId;
    pushNotification(db, other, 'message', c.reportId, c.id, db.me);
    save(db);
    notify();
    const theirs = db.messages.filter((m) => m.claimId === c.id && m.senderId === other).length;
    // The claimant's first reply went out when the chat opened; the author's first message opened it.
    const replies = other === FINDER ? FINDER_REPLIES : other === LOOKING_OWNER ? LOOKING_OWNER_REPLIES : other === FOUND_AUTHOR ? FOUND_AUTHOR_REPLIES : OWNER_REPLIES;
    const reply = replies[other === FINDER || other === LOOKING_OWNER ? theirs : theirs - 1];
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
    if (!c || (c.claimantId !== db.me && owner !== db.me)) throw new Error('Nie masz dostępu do tej rozmowy.');
    const other = c.claimantId === db.me ? owner! : c.claimantId;
    db.abuse.push({ reporter: db.me, reported: other, claimId, reason, at: new Date().toISOString() });
    if (block) {
      db.blocks.push({ blocker: db.me, blocked: other });
      c.status = 'blocked';
    }
    autoModerate(db, other);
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
