import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, CircleCheck, Clock, Eye, HandCoins, MapPin, RotateCw, Share, ShieldAlert, X } from 'lucide-react';
import { MapView, type MapMarker } from '../components/MapView';
import { Chips, EmptyState, Skeleton, SpeciesIcon, TopBar, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useReport, useSightings, useUserId } from '../lib/hooks';
import { dateTime, money, timeAgo } from '../lib/format';
import { back, navigate } from '../lib/router';
import { CERTAINTY_LABEL, SPECIES_LABEL, type LatLng, type Report, type ReportStatus, type Sighting } from '../lib/types';
import './report.css';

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

function backersLabel(n: number) {
  if (n === 0) return 'Bądź pierwszą osobą, która się dołoży';
  return `${n} ${plural(n, 'osoba dołożyła', 'osoby dołożyły', 'osób dołożyło')} się`;
}

/* Share ----------------------------------------------------------------------- */
async function shareReport(r: Report, toast: (m: string) => void) {
  const url = location.href;
  const text =
    r.status === 'lost'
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

  const r = report;
  const isOwner = uid !== null && uid === r.ownerId;
  const status = STATUS[r.status];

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
          <button type="button" className="icon-btn" aria-label="Udostępnij" onClick={() => shareReport(r, toast)}>
            <Share size={20} aria-hidden="true" />
          </button>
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

        {r.status === 'found' && (
          <div className="banner rs-found" role="status">
            <CircleCheck size={20} aria-hidden="true" style={{ flex: 'none' }} />
            <span>{r.name} jest już w domu. Dziękujemy wszystkim, którzy pomagali w poszukiwaniach.</span>
          </div>
        )}

        <RewardCard report={r} onPledged={reload} />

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

        <Trail report={r} sightings={sightings.data} loading={sightings.loading} error={sightings.error} onRetry={sightings.reload} onPhoto={setViewer} />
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
            <button type="button" className="btn btn-primary btn-block" onClick={() => navigate({ name: 'sighting', id: r.id })}>
              <Eye size={20} aria-hidden="true" />
              Widziałem to zwierzę
            </button>
          )}
        </div>
      )}

      {viewer && <PhotoViewer src={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}

/* Hero carousel --------------------------------------------------------------- */
function Hero({ report }: { report: Report }) {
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
const AMOUNTS: { value: number | 'custom'; label: string }[] = [
  { value: 20, label: '20 zł' },
  { value: 50, label: '50 zł' },
  { value: 100, label: '100 zł' },
  { value: 200, label: '200 zł' },
  { value: 'custom', label: 'Inna kwota' }
];

function RewardCard({ report, onPledged }: { report: Report; onPledged: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<number | 'custom'>(50);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const active = report.status === 'lost';

  useEffect(() => {
    if (choice === 'custom') input.current?.focus();
  }, [choice]);

  const amount = choice === 'custom' ? Math.floor(Number(custom.replace(',', '.'))) : choice;
  const valid = Number.isFinite(amount) && amount >= 1 && amount <= 100000;

  async function confirm() {
    if (!valid) return;
    setBusy(true);
    try {
      await api.pledge(report.id, amount);
      toast(`Dziękujemy! Dodano ${money(amount)} do nagrody`);
      setOpen(false);
      setCustom('');
      onPledged();
    } catch {
      toast('Nie udało się dodać kwoty. Spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rs-reward" aria-label="Nagroda">
      <div className="row gap-8 rs-reward-label">
        <HandCoins size={18} aria-hidden="true" />
        <span>Nagroda za odnalezienie</span>
      </div>
      <div className="rs-reward-amount">{money(report.rewardTotal)}</div>
      <p className="rs-reward-backers">{backersLabel(report.backers)}</p>
      <p className="rs-reward-note">
        To deklaracja, nie płatność. Nagrodę wypłaca właściciel bezpośrednio znalazcy, gdy zwierzę wróci do domu — aplikacja nie pobiera
        ani nie przechowuje pieniędzy.
      </p>

      {!open ? (
        <button type="button" className="btn btn-primary btn-block" disabled={!active} onClick={() => setOpen(true)}>
          Dorzuć do nagrody
        </button>
      ) : (
        <div className="stack gap-12 rs-pledge">
          <Chips label="Kwota" options={AMOUNTS} value={choice} onChange={setChoice} />
          {choice === 'custom' && (
            <div className="field">
              <div className="rs-amount-input">
                <input
                  ref={input}
                  className="input"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="np. 150"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  onKeyDown={(e) => e.key === 'Enter' && confirm()}
                  aria-label="Własna kwota w złotych"
                />
                <span aria-hidden="true">zł</span>
              </div>
            </div>
          )}
          <button type="button" className="btn btn-primary btn-block" disabled={!valid || busy} onClick={confirm}>
            {busy ? 'Dodawanie…' : valid ? `Deklaruję ${money(amount)}` : 'Wpisz kwotę'}
          </button>
          <button type="button" className="btn rs-cancel" onClick={() => setOpen(false)} disabled={busy}>
            Anuluj
          </button>
        </div>
      )}
    </section>
  );
}

/* Sighting trail -------------------------------------------------------------- */
function Trail({
  report, sightings, loading, error, onRetry, onPhoto
}: {
  report: Report;
  sightings: Sighting[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPhoto: (src: string) => void;
}) {
  const now = Date.now();
  const sorted = useMemo(() => [...sightings].sort((a, b) => new Date(b.seenAt).getTime() - new Date(a.seenAt).getTime()), [sightings]);
  const latestId = sorted[0]?.id;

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
        {!loading && sightings.length > 0 && (
          <span className="muted small">
            {sightings.length} {plural(sightings.length, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń')}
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
          {sorted.length === 0 && (
            <li className="rs-tl-empty muted small">
              Nikt jeszcze nie zgłosił widzenia. Jeśli widziałeś to zwierzę, daj znać — każda informacja zawęża poszukiwania.
            </li>
          )}
          {sorted.map((s) => {
            const old = now - new Date(s.seenAt).getTime() > DAY_MS;
            return (
              <li key={s.id} className={'rs-tl-item' + (old ? ' old' : '') + (s.id === latestId ? ' latest' : '')}>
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
    </section>
  );
}

/* Full-size photo ------------------------------------------------------------- */
function PhotoViewer({ src, onClose }: { src: string; onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="rs-viewer" role="dialog" aria-modal="true" aria-label="Zdjęcie z widzenia" onClick={onClose}>
      <button ref={closeBtn} type="button" className="icon-btn rs-viewer-close" aria-label="Zamknij zdjęcie" onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <img src={src} alt="Zdjęcie z widzenia" onClick={(e) => e.stopPropagation()} />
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
