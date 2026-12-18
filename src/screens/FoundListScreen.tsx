import { useMemo, useState } from 'react';
import { Clock, HeartHandshake, House, LocateFixed, Loader2, MapPin, Plus, RotateCw } from 'lucide-react';
import { useGeolocation, useReports } from '../lib/hooks';
import { distanceKm, distanceLabel, timeAgo } from '../lib/format';
import { isListed, type Report } from '../lib/types';
import { Chips, EmptyState, Skeleton, SpeciesIcon } from '../components/ui';
import './FoundScreen.css';

type Filter = 'all' | 'dog' | 'cat';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'dog', label: 'Psy' },
  { value: 'cat', label: 'Koty' }
];
/** "Blisko mnie" shows animals found within this distance. */
const NEAR_KM = 5;

/** "Znalazłem": animals someone found, newest first. No map: each post shows only the street and district. */
export function FoundListScreen() {
  const { data, loading, error, reload } = useReports();
  const geo = useGeolocation();
  const [filter, setFilter] = useState<Filter>('all');
  const [near, setNear] = useState(false);

  const posts = useMemo(
    () =>
      data
        .filter((r) => r.kind === 'found' && isListed(r))
        .filter((r) => filter === 'all' || r.species === filter)
        .map((r) => ({ r, km: geo.position ? distanceKm(geo.position, r.location) : null }))
        .filter((x) => !near || x.km === null || x.km <= NEAR_KM)
        .sort((a, b) => b.r.createdAt.localeCompare(a.r.createdAt)),
    [data, filter, near, geo.position]
  );

  async function toggleNear() {
    if (near) {
      setNear(false);
      return;
    }
    setNear(true);
    if (!geo.position) {
      const p = await geo.request();
      if (!p) setNear(false);
    }
  }

  const nearNote =
    geo.status === 'asking' ? 'Sprawdzam, gdzie jesteś…'
    : geo.status === 'denied' ? 'Brak dostępu do lokalizacji — zezwól na nią w przeglądarce, żeby filtrować po odległości.'
    : geo.status === 'unavailable' ? 'Nie udało się ustalić lokalizacji.'
    : near && geo.position ? `Pokazuję zwierzaki znalezione do ${NEAR_KM} km od Ciebie.`
    : null;

  return (
    <div className="screen found">
      <header className="me-header fl-header">
        <h1 className="large-title">Znalezione</h1>
        <p className="muted fl-lead">Zwierzaki, które ktoś znalazł i szuka ich właściciela. Rozpoznajesz swojego? Otwórz ogłoszenie i kliknij „To mój!”.</p>
        <a className="btn btn-primary fl-add" href="#/znalezione/nowe">
          <Plus size={20} aria-hidden="true" />
          Znalazłem zwierzaka
        </a>
      </header>

      <div className="me-body fl-body">
        <div className="fl-filters">
          <Chips label="Gatunek" options={FILTERS} value={filter} onChange={setFilter} />
          <button type="button" className="chip fl-near" aria-pressed={near && !!geo.position} onClick={toggleNear} disabled={geo.status === 'asking'}>
            {geo.status === 'asking' ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <LocateFixed size={16} aria-hidden="true" />}
            Blisko mnie
          </button>
        </div>
        {nearNote && <p className="small muted" role="status" style={{ marginTop: -18 }}>{nearNote}</p>}

        {error && !data.length ? (
          <div className="banner" role="alert" style={{ alignItems: 'center' }}>
            <span className="grow">Nie udało się wczytać listy.</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
              <RotateCw size={16} aria-hidden="true" />
              Ponów
            </button>
          </div>
        ) : loading && !data.length ? (
          <div className="fl-list" aria-busy="true" aria-label="Wczytywanie">
            <Skeleton height={128} radius={20} />
            <Skeleton height={128} radius={20} />
          </div>
        ) : !posts.length ? (
          <div className="card">
            <EmptyState
              icon={<HeartHandshake size={40} aria-hidden="true" />}
              title={near ? 'Nic w pobliżu' : 'Brak znalezionych zwierząt'}
              body={
                near
                  ? `Nikt nie zgłosił znalezionego zwierzaka w promieniu ${NEAR_KM} km. Wyłącz „Blisko mnie”, żeby zobaczyć wszystkie.`
                  : 'Gdy ktoś znajdzie zwierzaka i doda go tutaj, pojawi się na tej liście.'
              }
            />
          </div>
        ) : (
          <ul className="fl-list">
            {posts.map(({ r, km }) => (
              <FoundCard key={r.id} report={r} km={km} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function FoundCard({ report: r, km }: { report: Report; km: number | null }) {
  return (
    <li>
      <a className="card fl-card" href={`#/r/${r.id}`}>
        <div className="fl-photo">
          {r.photoUrls[0] ? <img src={r.photoUrls[0]} alt="" loading="lazy" /> : <SpeciesIcon species={r.species} size={36} />}
        </div>
        <div className="fl-info">
          <span className="strong fl-title">{r.name}</span>
          {r.breed && <span className="small ellipsis">{r.breed}</span>}
          <span className="row gap-4 small muted">
            <MapPin size={14} aria-hidden="true" style={{ flex: 'none' }} />
            <span className="ellipsis">
              {r.placeLabel}
              {km !== null ? ` · ok. ${distanceLabel(Math.max(km, 0.1))}` : ''}
            </span>
          </span>
          <span className="row gap-4 xsmall muted">
            <Clock size={13} aria-hidden="true" style={{ flex: 'none' }} />
            Znaleziony {timeAgo(r.lastSeenAt)}
          </span>
          {r.behaviour && (
            <span className="badge badge-neutral fl-where">
              <House size={12} aria-hidden="true" />
              {r.behaviour}
            </span>
          )}
        </div>
      </a>
    </li>
  );
}
