import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronRight, Info, LoaderCircle, LocateFixed, PawPrint, RotateCw, X } from 'lucide-react';
import { MapView, escapeHtml, type MapMarker } from '../components/MapView';
import { Chips, EmptyState, PetAvatar, Skeleton, useToast } from '../components/ui';
import { api } from '../lib/api';
import { DEFAULT_CENTER, useGeolocation, useReports } from '../lib/hooks';
import { distanceKm, distanceLabel, money, timeAgo } from '../lib/format';
import { navigate } from '../lib/router';
import { SPECIES_LABEL, type LatLng, type Report, FOUND_ON_MAP_MS, isListed } from '../lib/types';
import './map.css';

type Filter = 'all' | 'dog' | 'cat';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'dog', label: 'Psy' },
  { value: 'cat', label: 'Koty' }
];

/** Visible height of the collapsed sheet, in px. */
const PEEK = 212;

/** Polish plural: 1 → one, 2–4 (not 12–14) → few, otherwise many. */
function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one;
  const d = n % 10;
  const t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

const lastSeen = (r: Report) => r.lastSightingAt ?? r.lastSeenAt;

function pinHtml(r: Report, selected: boolean): string {
  const photo = r.photoUrls[0];
  const inner = photo
    ? `<img src="${escapeHtml(photo)}" alt="" />`
    : escapeHtml((r.name.trim()[0] ?? '?').toUpperCase());
  const reward = r.status === 'lost' && r.rewardTotal > 0 ? `<div class="pin-reward">${escapeHtml(money(r.rewardTotal))}</div>` : '';
  const home = r.status === 'found' ? '<div class="pin-home">Wrócił do domu!</div>' : '';
  const cls = ['pin', r.status === 'found' ? 'found' : '', selected ? 'selected' : ''].filter(Boolean).join(' ');
  return `<div class="${cls}"><div class="pin-avatar">${inner}</div>${reward}${home}</div>`;
}

function centroid(reports: Report[]): LatLng | null {
  if (!reports.length) return null;
  const s = reports.reduce((a, r) => ({ lat: a.lat + r.location.lat, lng: a.lng + r.location.lng }), { lat: 0, lng: 0 });
  return { lat: s.lat / reports.length, lng: s.lng / reports.length };
}

export function MapScreen() {
  const { data: posts, loading, error, reload } = useReports();
  // Found animals have their own list ("Znalezione"); the map shows lost ones.
  const reports = useMemo(() => posts.filter((r) => r.kind === 'lost'), [posts]);
  const geo = useGeolocation();
  const toast = useToast();

  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [fly, setFly] = useState<{ to: LatLng; key: number } | null>(null);

  const flyTo = useCallback((to: LatLng) => setFly((f) => ({ to, key: (f?.key ?? 0) + 1 })), []);

  // If location access was granted earlier, use it straight away (no prompt is shown).
  const { request } = geo;
  useEffect(() => {
    const perms = (navigator as Navigator & { permissions?: Permissions }).permissions;
    perms
      ?.query({ name: 'geolocation' as PermissionName })
      .then((s) => {
        if (s.state === 'granted') request();
      })
      .catch(() => {});
  }, [request]);

  // Centre on the user the first time their position becomes known.
  const centredOnUser = useRef(false);
  useEffect(() => {
    if (geo.position && !centredOnUser.current) {
      centredOnUser.current = true;
      flyTo(geo.position);
    }
  }, [geo.position, flyTo]);

  const now = Date.now();
  // Open, confirmed in the last 10 days, not hidden by moderation.
  const lost = useMemo(() => reports.filter((r) => isListed(r, now)), [reports]); // eslint-disable-line react-hooks/exhaustive-deps
  // Found animals stay for 12 h after they came home, with a "Wrócił do domu!" badge.
  const onMap = useMemo(
    () =>
      reports.filter(
        (r) => isListed(r, now) || (r.status === 'found' && !r.modHidden && now - new Date(r.statusAt).getTime() < FOUND_ON_MAP_MS)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reports]
  );

  // Initial map centre is fixed once the map first mounts.
  const initialCenter = useRef<LatLng | null>(null);
  if (!loading && !initialCenter.current) initialCenter.current = geo.position ?? centroid(lost) ?? DEFAULT_CENTER;

  const listed = useMemo(() => {
    const items = lost
      .filter((r) => filter === 'all' || r.species === filter)
      .map((r) => ({ report: r, km: geo.position ? distanceKm(geo.position, r.location) : null }));
    if (geo.position) items.sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
    else items.sort((a, b) => new Date(lastSeen(b.report)).getTime() - new Date(lastSeen(a.report)).getTime());
    return items;
  }, [lost, filter, geo.position]);

  const select = useCallback(
    (r: Report) => {
      setSelectedId(r.id);
      setExpanded(false);
      flyTo(r.location);
    },
    [flyTo]
  );

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = onMap.map((r) => {
      const withReward = r.status === 'lost' && r.rewardTotal > 0;
      return {
        id: r.id,
        position: r.location,
        html: pinHtml(r, r.id === selectedId),
        size: withReward ? [96, 66] : r.status === 'found' ? [120, 68] : [52, 48],
        label: `${r.name}, ${SPECIES_LABEL[r.species].toLowerCase()}`,
        onClick: () => select(r)
      };
    });
    if (geo.position) {
      list.push({ id: 'me', position: geo.position, html: '<div class="me-dot"></div>', size: [16, 16], anchor: [8, 8], label: 'Twoja lokalizacja' });
    }
    return list;
  }, [onMap, selectedId, geo.position, select]);

  const selected = selectedId ? reports.find((r) => r.id === selectedId) ?? null : null;

  async function locate() {
    const p = geo.position ?? (await request());
    if (p) flyTo(p);
    else toast('Brak dostępu do lokalizacji. Włącz ją w ustawieniach telefonu.');
  }

  /* Bottom sheet drag -------------------------------------------------------- */
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; base: number; max: number; dy: number; t: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const justDragged = useRef(false);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!sheet.current || (e.target as HTMLElement).closest('.chips')) return;
    const max = sheet.current.offsetHeight - PEEK;
    drag.current = { startY: e.clientY, base: expanded ? 0 : max, max, dy: 0, t: performance.now() };
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    d.dy = e.clientY - d.startY;
    if (Math.abs(d.dy) > 4) {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
      setDragOffset(Math.min(d.max, Math.max(0, d.base + d.dy)));
    }
  }
  function onPointerUp() {
    const d = drag.current;
    drag.current = null;
    setDragOffset(null);
    if (!d || Math.abs(d.dy) <= 4) return; // a tap: the grabber button handles it
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 50);
    const velocity = d.dy / Math.max(1, performance.now() - d.t);
    const pos = Math.min(d.max, Math.max(0, d.base + d.dy));
    const open = Math.abs(velocity) > 0.5 ? velocity < 0 : pos < d.max / 2;
    setExpanded(open);
    if (open) setSelectedId(null);
  }

  const sheetStyle =
    dragOffset !== null
      ? { transform: `translateY(${dragOffset}px)`, transition: 'none' }
      : expanded
        ? { transform: 'translateY(0)' }
        : { transform: `translateY(calc(100% - ${PEEK}px))` };

  const subline = loading
    ? 'Wczytywanie zgłoszeń…'
    : `${lost.length} ${plural(lost.length, 'zaginione zwierzę', 'zaginione zwierzęta', 'zaginionych zwierząt')}` +
      (geo.position ? ' · wokół Ciebie' : api.mode === 'demo' ? ' · tryb demo' : '');

  return (
    <div className="ms-root">
      <div className="ms-map">
        {initialCenter.current ? (
          <MapView
            center={fly?.to ?? initialCenter.current}
            zoom={14}
            markers={markers}
            recenterKey={fly?.key}
            onMapClick={() => setSelectedId(null)}
          />
        ) : (
          <div className="map" aria-hidden="true" />
        )}
      </div>

      <div className="ms-top">
        <div className="ms-brand">
          <span className="ms-logo" aria-hidden="true">
            <PawPrint size={20} strokeWidth={2.4} />
          </span>
          <div className="grow">
            <h1 className="ms-title">Tropem</h1>
            <p className="ms-sub ellipsis">{subline}</p>
          </div>
        </div>
        <button
          type="button"
          className="icon-btn ms-locate"
          aria-label="Pokaż moją lokalizację"
          aria-busy={geo.status === 'asking'}
          onClick={locate}
          data-active={geo.position ? 'true' : undefined}
        >
          {geo.status === 'asking' ? (
            <LoaderCircle size={22} className="ms-spin" aria-hidden="true" />
          ) : (
            <LocateFixed size={22} aria-hidden="true" />
          )}
        </button>
      </div>

      {selected && !expanded && (
        <div className="ms-preview card" style={{ bottom: PEEK + 12 }} role="region" aria-label={`Podgląd: ${selected.name}`}>
          <PetAvatar report={selected} size={64} />
          <div className="grow stack gap-4">
            <div className="row gap-8">
              <span className="strong ellipsis grow">
                {selected.name} · {SPECIES_LABEL[selected.species]}
              </span>
              {selected.status === 'found' && <span className="badge badge-ok">Odnaleziony</span>}
            </div>
            <span className="muted small ellipsis">
              {geo.position ? distanceLabel(distanceKm(geo.position, selected.location)) + ' · ' : ''}
              widziany {timeAgo(lastSeen(selected))}
            </span>
            <div className="row gap-8">
              {selected.status === 'lost' && selected.rewardTotal > 0 && (
                <span className="badge badge-reward">{money(selected.rewardTotal)}</span>
              )}
              <a className="btn btn-primary btn-sm ms-see" href={`#/r/${selected.id}`}>
                Zobacz
                <ChevronRight size={18} aria-hidden="true" />
              </a>
            </div>
          </div>
          <button type="button" className="icon-btn flat ms-close" aria-label="Zamknij podgląd" onClick={() => setSelectedId(null)}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      )}

      <section
        ref={sheet}
        className={'ms-sheet' + (expanded ? ' is-open' : '')}
        style={sheetStyle}
        aria-label="Zaginione w pobliżu"
      >
        <div
          className="ms-sheet-head"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <button
            type="button"
            className="ms-grabber"
            aria-label={expanded ? 'Zwiń listę' : 'Rozwiń listę'}
            aria-expanded={expanded}
            onClick={() => {
              if (justDragged.current) return;
              setExpanded((v) => !v);
              setSelectedId(null);
            }}
          >
            <span aria-hidden="true" />
          </button>
          <div className="row gap-8 ms-sheet-title">
            <h2 className="section-title grow">Zaginione w pobliżu</h2>
            {!loading && lost.length > 0 && <span className="muted small">{listed.length}</span>}
          </div>
          <Chips label="Filtruj według gatunku" options={FILTERS} value={filter} onChange={setFilter} />
        </div>

        <div className="ms-sheet-body" style={{ overflowY: expanded ? 'auto' : 'hidden' }}>
          {api.mode === 'demo' && (
            <div className="banner ms-demo">
              <Info size={18} aria-hidden="true" style={{ flex: 'none', marginTop: 1 }} />
              <span>Tryb demo — dane zapisują się tylko w tej przeglądarce.</span>
            </div>
          )}

          {error && !reports.length ? (
            <div className="banner ms-error" role="alert">
              <span className="grow">Nie udało się wczytać zgłoszeń. Sprawdź połączenie z internetem.</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
                <RotateCw size={16} aria-hidden="true" />
                Ponów
              </button>
            </div>
          ) : loading ? (
            <ul className="ms-list" aria-busy="true" aria-label="Wczytywanie">
              {[0, 1, 2].map((i) => (
                <li key={i} className="list-row">
                  <Skeleton height={56} width={56} radius={14} />
                  <div className="grow stack gap-8">
                    <Skeleton height={16} width="55%" />
                    <Skeleton height={12} width="80%" />
                  </div>
                </li>
              ))}
            </ul>
          ) : lost.length === 0 ? (
            <EmptyState
              icon={<PawPrint size={40} aria-hidden="true" />}
              title="Nikt tu nie zaginął"
              body="W okolicy nie ma teraz zgłoszeń. Gdy ktoś zgłosi zaginięcie, zobaczysz je tutaj i na mapie."
              action={
                <a className="btn btn-primary" href="#/new">
                  Zgłoś zaginięcie
                </a>
              }
            />
          ) : listed.length === 0 ? (
            <div className="stack gap-12 ms-filter-empty">
              <p className="muted">
                {filter === 'dog' ? 'Brak zaginionych psów w tej okolicy.' : 'Brak zaginionych kotów w tej okolicy.'}
              </p>
              <button type="button" className="btn btn-ghost" onClick={() => setFilter('all')}>
                Pokaż wszystkie
              </button>
            </div>
          ) : (
            <ul className="ms-list">
              {listed.map(({ report: r, km }) => (
                <li key={r.id}>
                  <button type="button" className="list-row" onClick={() => navigate({ name: 'report', id: r.id })}>
                    <PetAvatar report={r} size={56} />
                    <div className="grow stack" style={{ gap: 2 }}>
                      <span className="strong ellipsis">
                        {r.name} · {SPECIES_LABEL[r.species]}
                      </span>
                      <span className="muted small ellipsis">
                        {km !== null ? distanceLabel(km) + ' · ' : ''}widziany {timeAgo(lastSeen(r))}
                      </span>
                      <span className="muted xsmall ellipsis">{r.placeLabel}</span>
                    </div>
                    {r.rewardTotal > 0 && <span className="badge badge-reward">{money(r.rewardTotal)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
