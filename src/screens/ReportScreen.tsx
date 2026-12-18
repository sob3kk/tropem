import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, ChevronLeft, CircleCheck, Clock, EyeOff, Eye, Flag, Hand, HandCoins, Loader2, MapPin, MessageCircle, Pencil, RotateCw, Share, ShieldAlert, X } from 'lucide-react';
import { MapView, type MapMarker } from '../components/MapView';
import { EmptyState, Skeleton, SpeciesIcon, TopBar, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useClaims, useReport, useSightings, useUserId } from '../lib/hooks';
import { ReportAbuse } from '../components/ReportAbuse';
import { dateTime, money, timeAgo } from '../lib/format';
import { back, navigate } from '../lib/router';
import { CERTAINTY_LABEL, SPECIES_LABEL, checkinDue, isStale, type Claim, type LatLng, type Report, type ReportKind, type ReportStatus, type Sighting } from '../lib/types';
import './report.css';
import './ClaimScreen.css';
import { FoundView } from './FoundScreen';

const DAY_MS = 86400000;

/** Polish plural: 1 → one, 2–4 (not 12–14) → few, otherwise many. */
function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one;
  const d = n % 10;
  const t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

const STATUS: Record<ReportStatus, { label: string; cls: string }> = {
  lost: { label: 'Zaginiony', cls: 'badge-reward' },
  found: { label: 'Odnaleziony', cls: 'badge-ok' },
  closed: { label: 'Zamknięte', cls: 'badge-neutral' }
};

/* Share ----------------------------------------------------------------------- */
export async function shareReport(r: Report, toast: (m: string) => void) {
  const url = location.href;
  const text =
    r.kind === 'found'
      ? `${r.name} — ${r.placeLabel}. To Twój? Zobacz w Tropem i kliknij „To mój!”.`
      : r.status === 'lost'
      ? `Zaginął ${SPECIES_LABEL[r.species].toLowerCase()} ${r.name} — ${r.placeLabel}. Widziałeś? Zgłoś w Tropem.`
      : `${r.name} — zgłoszenie w Tropem.`;
  if (navigator.share) {
    try {
      await navigator.share({ title: `${r.name} — Tropem`, text, url });
      return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Link skopiowany do schowka');
  } catch {
    toast('Nie udało się udostępnić. Skopiuj adres strony ręcznie.');
  }
}

/* Screen ---------------------------------------------------------------------- */
export function ReportScreen({ id }: { id: string }) {
  const { data: report, loading, error, reload } = useReport(id);
  const sightings = useSightings(id);
  const uid = useUserId();
  const toast = useToast();
  const claims = useClaims();

  const [scrolled, setScrolled] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !report) return <LoadingState />;

  if (error && !report) {
    return (
      <div className="screen">
        <TopBar />
        <EmptyState
          title="Nie udało się wczytać zgłoszenia"
          body="Sprawdź połączenie z internetem i spróbuj ponownie."
          action={
            <button type="button" className="btn btn-secondary" onClick={reload}>
              <RotateCw size={18} aria-hidden="true" />
              Spróbuj ponownie
            </button>
          }
        />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="screen">
        <TopBar />
        <EmptyState
          icon={<SpeciesIcon species="other" size={40} />}
          title="Nie ma takiego zgłoszenia"
          body="Mogło zostać usunięte albo link jest niepełny."
          action={
            <a className="btn btn-primary" href="#/">
              Wróć do mapy
            </a>
          }
        />
      </div>
    );
  }

  if (report.kind === 'found') return <FoundView report={report} onChanged={reload} />;

  const r = report;
  const isOwner = uid !== null && uid === r.ownerId;
  const status = STATUS[r.status];
  const myClaim = claims.data.find((c) => c.reportId === r.id && c.claimantId === uid && (c.status === 'pending' || c.status === 'accepted'));

  async function markFound() {
    if (!window.confirm(`Oznaczyć ${r.name} jako odnalezione? Zgłoszenie zniknie z listy zaginionych.`)) return;
    setBusy(true);
    try {
      await api.setStatus(r.id, 'found');
      toast('Wspaniale! Zgłoszenie oznaczone jako odnalezione.');
      reload();
    } catch {
      toast('Nie udało się zmienić statusu. Spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen rs-screen" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 260)}>
      <div className="rs-float">
        <div className={'rs-bar' + (scrolled ? ' is-solid' : '')}>
          <button type="button" className="icon-btn" aria-label="Wróć" onClick={() => back()}>
            <ChevronLeft size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <div className="rs-bar-title" aria-hidden={!scrolled}>
            {r.name}
          </div>
          <BarActions report={r} isOwner={isOwner} onShare={() => shareReport(r, toast)} />
        </div>
      </div>

      <Hero report={r} />

      <div className="rs-content">
        {/* Title */}
        <header className="stack gap-8">
          <div className="row gap-12" style={{ alignItems: 'flex-start' }}>
            <h1 className="large-title grow rs-name">{r.name}</h1>
            <span className={'badge ' + status.cls} style={{ marginTop: 6 }}>
              {status.label}
            </span>
          </div>
          <p className="rs-kind">
            {SPECIES_LABEL[r.species]}
            {r.breed ? ` · ${r.breed}` : ''}
          </p>
          <div className="stack gap-4 rs-meta">
            <span className="row gap-8">
              <Clock size={16} aria-hidden="true" />
              <span>
                Zaginął {timeAgo(r.lastSeenAt)} · {dateTime(r.lastSeenAt)}
              </span>
            </span>
            <span className="row gap-8">
              <MapPin size={16} aria-hidden="true" />
              <span>{r.placeLabel}</span>
            </span>
          </div>
        </header>

        {isOwner && <OwnerStatusBanner report={r} onChanged={reload} />}

        {r.status === 'found' && (
          <div className="banner rs-found" role="status">
            <CircleCheck size={20} aria-hidden="true" style={{ flex: 'none' }} />
            <span>{r.name} jest już w domu. Dziękujemy wszystkim, którzy pomagali w poszukiwaniach.</span>
          </div>
        )}

        {r.rewardTotal > 0 && <RewardCard report={r} />}

        {(r.description || r.behaviour) && (
          <div className="stack gap-16">
            {r.description && (
              <section className="section">
                <h2 className="section-title">Znaki szczególne</h2>
                <p className="rs-prose">{r.description}</p>
              </section>
            )}
            {r.behaviour && (
              <section className="section">
                <h2 className="section-title">Jak się zachować</h2>
                <div className="rs-callout">
                  <ShieldAlert size={20} aria-hidden="true" style={{ flex: 'none', marginTop: 1 }} />
                  <p>{r.behaviour}</p>
                </div>
              </section>
            )}
          </div>
        )}

        {isOwner && <OwnerClaims kind="lost" claims={claims.data.filter((c) => c.reportId === r.id)} onPhoto={setViewer} />}

        <Trail
          report={r}
          sightings={sightings.data}
          loading={sightings.loading}
          error={sightings.error}
          onRetry={sightings.reload}
          onPhoto={setViewer}
          isOwner={isOwner}
          uid={uid}
        />

        {!isOwner && <ReportContentLink kind="report" id={r.id} label="Zgłoś nadużycie — fałszywe lub obraźliwe ogłoszenie" />}
      </div>

      {r.status === 'lost' && (
        <div className="action-bar rs-actions">
          {isOwner ? (
            <div className="row gap-8">
              <button type="button" className="btn btn-primary grow" onClick={markFound} disabled={busy}>
                <CircleCheck size={20} aria-hidden="true" />
                Już w domu
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => shareReport(r, toast)} aria-label="Udostępnij plakat">
                <Share size={18} aria-hidden="true" />
                Plakat
              </button>
            </div>
          ) : (
            <div className="row gap-8">
              <button type="button" className="btn btn-secondary grow" onClick={() => navigate({ name: 'sighting', id: r.id })}>
                <Eye size={20} aria-hidden="true" />
                Widziałem
              </button>
              {myClaim ? (
                <a className="btn btn-primary grow" href={`#/czat/${myClaim.id}`}>
                  <MessageCircle size={20} aria-hidden="true" />
                  {myClaim.status === 'accepted' ? 'Czat' : 'Wysłano „Mam go!”'}
                </a>
              ) : (
                <button type="button" className="btn btn-primary grow" onClick={() => navigate({ name: 'claim', id: r.id })}>
                  <Hand size={20} aria-hidden="true" />
                  Mam go!
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {viewer && <PhotoViewer src={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}

/* Hero carousel --------------------------------------------------------------- */
export function Hero({ report }: { report: Report }) {
  const [index, setIndex] = useState(0);
  const photos = report.photoUrls;

  if (!photos.length) {
    return (
      <div className="rs-hero rs-hero-empty" role="img" aria-label={`${report.name} — brak zdjęcia`}>
        <SpeciesIcon species={report.species} size={88} />
        <span className="small">Brak zdjęcia</span>
      </div>
    );
  }

  return (
    <div className="rs-hero">
      <div
        className="rs-carousel"
        role="region"
        aria-roledescription="karuzela"
        aria-label={`Zdjęcia: ${report.name}`}
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {photos.map((src, i) => (
          <img key={src + i} src={src} alt={`${report.name}, zdjęcie ${i + 1} z ${photos.length}`} loading={i === 0 ? 'eager' : 'lazy'} />
        ))}
      </div>
      {photos.length > 1 && (
        <div className="rs-dots" aria-hidden="true">
          {photos.map((_, i) => (
            <span key={i} className={i === index ? 'on' : ''} />
          ))}
        </div>
      )}
    </div>
  );
}

/* Reward ---------------------------------------------------------------------- */
function RewardCard({ report }: { report: Report }) {
  return (
    <section className="rs-reward" aria-label="Nagroda">
      <div className="row gap-8 rs-reward-label">
        <HandCoins size={18} aria-hidden="true" />
        <span>Nagroda za odnalezienie</span>
      </div>
      <div className="rs-reward-amount">{money(report.rewardTotal)}</div>
      <p className="rs-reward-note">
        Nagrodę oferuje właściciel i przekazuje ją sam, gdy zwierzę wróci do domu. Tropem nie pośredniczy w płatnościach. Nigdy nie płać nikomu z góry.
      </p>
    </section>
  );
}

/* "Mam go!" claims, as the owner sees them ------------------------------------------ */
const CLAIM_ORDER: Record<Claim['status'], number> = { pending: 0, accepted: 1, rejected: 2, blocked: 3 };

/** Wording of the claims a post's author answers: "Mam go!" on a lost animal, "To mój!" on a found one. */
const CLAIM_TEXT: Record<ReportKind, { title: string; intro: string; empty: string | null; first: string; reject: string; rejected: string; confirm: string }> = {
  lost: {
    title: 'Zgłoszenia „Mam go!”',
    intro: 'Porównaj zdjęcie ze swoim zwierzakiem. Jeśli to on, napisz do tej osoby — dopiero wtedy będzie mogła Ci odpisać.',
    empty: null,
    first: 'Dzień dobry! To chyba mój zwierzak. Gdzie mogę po niego przyjechać?',
    reject: 'To nie mój zwierzak',
    rejected: 'To nie mój',
    confirm: 'Na pewno to nie Twój zwierzak? Ta osoba dostanie powiadomienie i podziękowanie.'
  },
  found: {
    title: 'Zgłoszenia „To mój!”',
    intro: 'Porównaj zdjęcie ze zwierzakiem, którego znalazłeś(-aś). Jeśli się zgadza, napisz do tej osoby — dopiero wtedy będzie mogła Ci odpisać. Przed oddaniem zapytaj o znak szczególny, którego nie widać na zdjęciach.',
    empty: 'Gdy ktoś rozpozna tego zwierzaka i kliknie „To mój!”, zobaczysz tu jego zdjęcie i zdecydujesz, czy z nim rozmawiać.',
    first: 'Dzień dobry! Możliwe, że to Twój zwierzak. Opisz proszę jakiś znak szczególny, którego nie widać na zdjęciach — wtedy umówimy się na odbiór.',
    reject: 'To nie ten zwierzak',
    rejected: 'To nie ten',
    confirm: 'Na pewno to nie ten zwierzak? Ta osoba dostanie powiadomienie.'
  }
};

export function OwnerClaims({ kind, claims, onPhoto }: { kind: ReportKind; claims: Claim[]; onPhoto: (src: string) => void }) {
  const t = CLAIM_TEXT[kind];
  if (!claims.length && !t.empty) return null;
  const sorted = [...claims].sort((a, b) => CLAIM_ORDER[a.status] - CLAIM_ORDER[b.status] || b.createdAt.localeCompare(a.createdAt));
  return (
    <section className="section" aria-labelledby="oc-title">
      <h2 id="oc-title" className="section-title">{t.title}</h2>
      <p className="small muted" style={{ marginTop: -4 }}>{claims.length ? t.intro : t.empty}</p>
      {claims.length > 0 && (
        <div className="oc-list">
          {sorted.map((c) => (
            <OwnerClaimCard key={c.id} kind={kind} claim={c} onPhoto={onPhoto} />
          ))}
        </div>
      )}
    </section>
  );
}

function OwnerClaimCard({ kind, claim: c, onPhoto }: { kind: ReportKind; claim: Claim; onPhoto: (src: string) => void }) {
  const t = CLAIM_TEXT[kind];
  const toast = useToast();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState(t.first);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);

  async function accept() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.acceptClaim(c.id, text);
      navigate({ name: 'chat', id: c.id });
    } catch (e) {
      toast((e as Error).message || 'Nie udało się wysłać wiadomości.');
      setBusy(false);
    }
  }

  async function reject() {
    if (!window.confirm(t.confirm)) return;
    setBusy(true);
    try {
      await api.rejectClaim(c.id);
      toast('Dziękujemy — odpowiedź wysłana.');
    } catch (e) {
      toast((e as Error).message || 'Nie udało się wysłać odpowiedzi.');
    } finally {
      setBusy(false);
    }
  }

  const statusBadge =
    c.status === 'accepted' ? <span className="badge badge-ok">Rozmowa otwarta</span>
    : c.status === 'rejected' ? <span className="badge badge-neutral">{t.rejected}</span>
    : c.status === 'blocked' ? <span className="badge badge-neutral">Zablokowane</span>
    : <span className="badge badge-reward">Nowe</span>;

  return (
    <article className={'card oc-card' + (c.status === 'pending' ? ' is-new' : '')}>
      <div className="oc-top">
        <button type="button" className="oc-photo" onClick={() => onPhoto(c.photoUrl)} aria-label={`Powiększ zdjęcie od ${c.claimantName}`}>
          <img src={c.photoUrl} alt="" />
        </button>
        <div className="grow stack gap-4" style={{ minWidth: 0 }}>
          <div className="row gap-8">
            <span className="strong grow ellipsis">{c.claimantName}</span>
            {statusBadge}
          </div>
          <span className="xsmall muted">{timeAgo(c.createdAt)}</span>
          {c.note && <p className="oc-note">{c.note}</p>}
        </div>
      </div>

      {c.status === 'pending' && !writing && (
        <div className="oc-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setWriting(true)} disabled={busy}>
            <MessageCircle size={18} aria-hidden="true" />
            Napisz do tej osoby
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reject} disabled={busy}>
            {t.reject}
          </button>
        </div>
      )}
      {c.status === 'pending' && writing && (
        <div className="stack gap-8">
          <textarea className="textarea" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Wiadomość do ${c.claimantName}`} autoFocus />
          <div className="oc-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={accept} disabled={busy || !text.trim()}>
              {busy ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
              Wyślij i otwórz czat
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWriting(false)} disabled={busy}>Anuluj</button>
          </div>
        </div>
      )}
      {c.status === 'accepted' && (
        <a className="btn btn-secondary btn-sm" href={`#/czat/${c.id}`}>
          <MessageCircle size={18} aria-hidden="true" />
          Otwórz czat
        </a>
      )}
      {(c.status === 'pending' || c.status === 'accepted') && (
        <button type="button" className="oc-link" onClick={() => setReporting(true)}>Zgłoś nadużycie</button>
      )}
      {reporting && <ReportAbuse claimId={c.id} who={c.claimantName} onClose={() => setReporting(false)} />}
    </article>
  );
}

/* Sighting trail -------------------------------------------------------------- */
function Trail({
  report, sightings, loading, error, onRetry, onPhoto, isOwner, uid
}: {
  report: Report;
  sightings: Sighting[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPhoto: (src: string) => void;
  isOwner: boolean;
  uid: string | null;
}) {
  const now = Date.now();
  const toast = useToast();
  const [reportingId, setReportingId] = useState<string | null>(null);
  const all = useMemo(() => [...sightings].sort((a, b) => new Date(b.seenAt).getTime() - new Date(a.seenAt).getTime()), [sightings]);
  // Hidden sightings stay in the owner's list (greyed) but are left off the map.
  const sorted = useMemo(() => all.filter((s) => !s.hidden && !s.modHidden), [all]);
  const latestId = sorted[0]?.id;

  async function toggleHidden(s: Sighting) {
    try {
      await api.setSightingHidden(s.id, !s.hidden);
      toast(s.hidden ? 'Widzenie znów jest widoczne' : 'Widzenie ukryte — inni go nie zobaczą');
      onRetry();
    } catch (e) {
      toast((e as Error).message || 'Nie udało się zmienić.');
    }
  }

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [
      {
        id: 'start', position: report.location, html: '<div class="dot-pin start"></div>', size: [18, 18], anchor: [9, 9],
        label: 'Miejsce zaginięcia'
      }
    ];
    for (const s of sorted) {
      const old = now - new Date(s.seenAt).getTime() > DAY_MS;
      const cls = ['dot-pin', old ? 'old' : '', s.id === latestId ? 'latest' : ''].filter(Boolean).join(' ');
      list.push({ id: s.id, position: s.location, html: `<div class="${cls}"></div>`, size: [18, 18], anchor: [9, 9], label: s.placeLabel });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.location, sorted, latestId]);

  const trail = useMemo<LatLng[]>(() => {
    const pts = [
      { at: new Date(report.lastSeenAt).getTime(), p: report.location },
      ...sorted.map((s) => ({ at: new Date(s.seenAt).getTime(), p: s.location }))
    ];
    return pts.sort((a, b) => a.at - b.at).map((x) => x.p);
  }, [report.lastSeenAt, report.location, sorted]);

  return (
    <section className="section">
      <div className="row gap-8">
        <h2 className="section-title grow">Ślad widzeń</h2>
        {!loading && sorted.length > 0 && (
          <span className="muted small">
            {sorted.length} {plural(sorted.length, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń')}
          </span>
        )}
      </div>

      <div className="rs-trail-map card">
        {loading ? (
          <Skeleton height={220} radius={0} />
        ) : (
          <MapView center={report.location} zoom={15} markers={markers} trail={trail} fitToContent interactive={false} style={{ height: 220 }} />
        )}
        <div className="rs-legend" aria-hidden="true">
          <span><i className="dot-pin start" />Zaginięcie</span>
          <span><i className="dot-pin" />Ostatnie 24 h</span>
          <span><i className="dot-pin old" />Starsze</span>
        </div>
      </div>

      {error && !sightings.length ? (
        <div className="banner" role="alert" style={{ alignItems: 'center' }}>
          <span className="grow">Nie udało się wczytać widzeń.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            Ponów
          </button>
        </div>
      ) : loading ? (
        <div className="stack gap-12" aria-busy="true">
          <Skeleton height={64} />
          <Skeleton height={64} />
        </div>
      ) : (
        <ol className="rs-timeline">
          {all.length === 0 && (
            <li className="rs-tl-empty muted small">
              Nikt jeszcze nie zgłosił widzenia. Jeśli widziałeś to zwierzę, daj znać — każda informacja zawęża poszukiwania.
            </li>
          )}
          {all.map((s) => {
            const old = now - new Date(s.seenAt).getTime() > DAY_MS;
            const off = s.hidden || s.modHidden;
            return (
              <li key={s.id} className={'rs-tl-item' + (old || off ? ' old' : '') + (s.id === latestId ? ' latest' : '') + (off ? ' is-hidden' : '')}>
                <span className="rs-tl-dot" aria-hidden="true" />
                <div className="rs-tl-body">
                  <div className="row gap-8" style={{ alignItems: 'flex-start' }}>
                    <div className="grow stack" style={{ gap: 2 }}>
                      <span className="strong">{s.placeLabel}</span>
                      <span className="muted small">
                        {timeAgo(s.seenAt)} · {dateTime(s.seenAt)}
                      </span>
                    </div>
                    <span className={'badge ' + (s.certainty === 'sure' ? 'badge-ok' : 'badge-neutral')}>{CERTAINTY_LABEL[s.certainty]}</span>
                  </div>
                  {s.note && <p className="rs-tl-note">{s.note}</p>}
                  {s.photoUrl && (
                    <button type="button" className="rs-thumb" onClick={() => onPhoto(s.photoUrl!)} aria-label="Powiększ zdjęcie z widzenia">
                      <img src={s.photoUrl} alt="" loading="lazy" />
                    </button>
                  )}
                  {off && (
                    <span className="xsmall muted rs-tl-hidden">
                      <EyeOff size={13} aria-hidden="true" />
                      {s.modHidden ? 'Ukryte po zgłoszeniach — czeka na moderatora' : isOwner ? 'Ukryte — inni go nie widzą' : 'Właściciel ukrył to widzenie'}
                    </span>
                  )}
                  {isOwner && !s.modHidden ? (
                    <button type="button" className="oc-link rs-tl-action" onClick={() => toggleHidden(s)}>
                      {s.hidden ? 'Pokaż innym' : 'Ukryj to widzenie'}
                    </button>
                  ) : (
                    !isOwner && uid !== s.userId && !off && (
                      <button type="button" className="oc-link rs-tl-action" onClick={() => setReportingId(s.id)}>
                        Zgłoś
                      </button>
                    )
                  )}
                </div>
              </li>
            );
          })}
          <li className="rs-tl-item start">
            <span className="rs-tl-dot" aria-hidden="true" />
            <div className="rs-tl-body stack" style={{ gap: 2 }}>
              <span className="strong">Zaginięcie · {report.placeLabel}</span>
              <span className="muted small">
                {timeAgo(report.lastSeenAt)} · {dateTime(report.lastSeenAt)}
              </span>
            </div>
          </li>
        </ol>
      )}
      {reportingId && <ReportAbuse content={{ kind: 'sighting', id: reportingId }} who="Autor widzenia" onClose={() => setReportingId(null)} />}
    </section>
  );
}

/* Owner's tools ---------------------------------------------------------------- */
export function BarActions({ report, isOwner, onShare }: { report: Report; isOwner: boolean; onShare: () => void }) {
  return (
    <div className="row gap-8">
      {isOwner && (
        <a className="icon-btn" href={`#/r/${report.id}/edytuj`} aria-label="Edytuj ogłoszenie">
          <Pencil size={19} aria-hidden="true" />
        </a>
      )}
      <button type="button" className="icon-btn" aria-label="Udostępnij" onClick={onShare}>
        <Share size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

/** The weekly "Dalej szukasz?" question, and why the post may be hidden. Shown to the author only. */
export function OwnerStatusBanner({ report: r, onChanged }: { report: Report; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (r.status !== 'lost') return null;
  const found = r.kind === 'found';

  if (r.modHidden) {
    return (
      <div className="banner rs-check is-warn" role="status">
        <EyeOff size={20} aria-hidden="true" style={{ flex: 'none' }} />
        <div className="stack gap-4">
          <strong>Ogłoszenie jest ukryte</strong>
          <span>Kilka osób je zgłosiło. Widzisz je tylko Ty, dopóki moderator go nie sprawdzi.</span>
        </div>
      </div>
    );
  }
  const stale = isStale(r);
  if (!stale && !checkinDue(r)) return null;

  async function run(action: () => Promise<void>, msg: string) {
    setBusy(true);
    try {
      await action();
      toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message || 'Nie udało się. Spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={'banner rs-check' + (stale ? ' is-warn' : '')} role="status">
      <CalendarCheck size={20} aria-hidden="true" style={{ flex: 'none' }} />
      <div className="stack gap-8 grow">
        <div className="stack gap-4">
          <strong>
            {stale ? 'Ogłoszenie jest ukryte z mapy i listy' : found ? 'Czy zwierzak dalej czeka na właściciela?' : `Czy dalej szukasz: ${r.name}?`}
          </strong>
          <span>
            {stale
              ? 'Przez 3 dni nie było odpowiedzi na pytanie, czy ogłoszenie jest aktualne. Przywróć je, jeśli nadal szukasz.'
              : 'Potwierdź raz w tygodniu, że ogłoszenie jest aktualne. Bez odpowiedzi w ciągu 3 dni ukryjemy je z mapy i listy.'}
          </span>
        </div>
        <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => api.confirmReport(r.id), stale ? 'Ogłoszenie przywrócone' : 'Dziękujemy — ogłoszenie jest aktualne')}>
            {stale ? 'Przywróć — dalej szukam' : found ? 'Dalej czeka' : 'Dalej szukam'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(() => api.setStatus(r.id, 'found'), 'Wspaniale! Ogłoszenie zamknięte.')}>
            {found ? 'Wrócił do domu' : 'Znalazł się!'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Small "Zgłoś nadużycie" link under a post that is not yours. */
export function ReportContentLink({ kind, id, label }: { kind: 'report' | 'sighting'; id: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="oc-link rs-abuse-link" onClick={() => setOpen(true)}>
        <Flag size={14} aria-hidden="true" />
        {label}
      </button>
      {open && <ReportAbuse content={{ kind, id }} who="Autor" onClose={() => setOpen(false)} />}
    </>
  );
}

/* Full-size photo ------------------------------------------------------------- */
export function PhotoViewer({ src, onClose, label = 'Zdjęcie z widzenia' }: { src: string; onClose: () => void; label?: string }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="rs-viewer" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <button ref={closeBtn} type="button" className="icon-btn rs-viewer-close" aria-label="Zamknij zdjęcie" onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <img src={src} alt={label} onClick={(e) => e.stopPropagation()} />
    </div>
  );
}

/* Loading --------------------------------------------------------------------- */
function LoadingState() {
  return (
    <div className="screen rs-screen" aria-busy="true" aria-label="Wczytywanie zgłoszenia">
      <div className="rs-float">
        <div className="rs-bar">
          <button type="button" className="icon-btn" aria-label="Wróć" onClick={() => back()}>
            <ChevronLeft size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="rs-hero">
        <Skeleton height={400} radius={0} />
      </div>
      <div className="rs-content">
        <div className="stack gap-12">
          <Skeleton height={34} width="50%" />
          <Skeleton height={16} width="35%" />
          <Skeleton height={16} width="70%" />
        </div>
        <Skeleton height={200} radius={20} />
        <Skeleton height={90} />
      </div>
    </div>
  );
}
