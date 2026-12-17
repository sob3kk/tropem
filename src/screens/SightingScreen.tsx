import { useState, type FormEvent } from 'react';
import { Check, Eye, Heart, Loader2, Map as MapIcon, SearchX } from 'lucide-react';
import { api } from '../lib/api';
import { useReport } from '../lib/hooks';
import { navigate } from '../lib/router';
import { toLocalInput } from '../lib/format';
import { CERTAINTY_LABEL, type Certainty, type LatLng } from '../lib/types';
import { Chips, EmptyState, PetAvatar, Skeleton, TopBar } from '../components/ui';
import { LocationPicker } from '../components/LocationPicker';
import { PhotoPicker } from '../components/PhotoPicker';
import './SightingScreen.css';

type When = 'now' | '15' | '60' | 'earlier';

const WHEN_OPTIONS: { value: When; label: string }[] = [
  { value: 'now', label: 'Teraz' },
  { value: '15', label: '15 min temu' },
  { value: '60', label: 'Godzinę temu' },
  { value: 'earlier', label: 'Wcześniej' }
];

const CERTAINTY_OPTIONS = (Object.keys(CERTAINTY_LABEL) as Certainty[]).map((c) => ({ value: c, label: CERTAINTY_LABEL[c] }));

const NOTE_MAX = 500;

export function SightingScreen({ id }: { id: string }) {
  const { data: report, loading } = useReport(id);

  const [location, setLocation] = useState<LatLng | null>(null);
  const [placeLabel, setPlaceLabel] = useState('');
  const [when, setWhen] = useState<When>('now');
  const [earlier, setEarlier] = useState(() => toLocalInput(new Date(Date.now() - 2 * 3600_000)));
  const [certainty, setCertainty] = useState<Certainty>('likely');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);

  const [errors, setErrors] = useState<{ location?: string; when?: string; note?: string }>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const goBack = () => navigate({ name: 'report', id }, true);

  function seenAtIso(): string | null {
    const now = Date.now();
    if (when === 'now') return new Date(now).toISOString();
    if (when === '15') return new Date(now - 15 * 60_000).toISOString();
    if (when === '60') return new Date(now - 60 * 60_000).toISOString();
    const d = new Date(earlier);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next: typeof errors = {};
    if (!location) next.location = 'Ustaw na mapie miejsce, w którym widziałeś(-aś) zwierzę.';
    const seenAt = seenAtIso();
    if (!seenAt) next.when = 'Podaj datę i godzinę.';
    else if (new Date(seenAt).getTime() > Date.now() + 60_000) next.when = 'Ta godzina jest w przyszłości.';
    if (note.length > NOTE_MAX) next.note = `Maksymalnie ${NOTE_MAX} znaków.`;
    setErrors(next);
    if (Object.keys(next).length || !location || !seenAt) return;

    setSaving(true);
    setSubmitError(null);
    try {
      await api.createSighting({
        reportId: id,
        seenAt,
        location,
        placeLabel: placeLabel || `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`,
        certainty,
        note: note.trim(),
        photo: photos[0] ?? null
      });
      setDone(true);
    } catch (err) {
      setSubmitError((err as Error)?.message || 'Nie udało się wysłać zgłoszenia. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  }

  /* Loading / missing / not lost ------------------------------------------ */
  if (loading && !report) {
    return (
      <div className="screen">
        <TopBar title="Widziałem to zwierzę" onBack={goBack} />
        <div className="stack gap-16 screen-pad">
          <Skeleton height={80} radius={20} />
          <Skeleton height={220} radius={20} />
          <Skeleton height={48} />
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="screen">
        <TopBar title="Widziałem to zwierzę" onBack={() => navigate({ name: 'map' }, true)} />
        <EmptyState
          icon={<SearchX size={44} aria-hidden="true" />}
          title="Nie znaleziono ogłoszenia"
          body="Mogło zostać usunięte albo link jest niepełny."
          action={<a className="btn btn-secondary" href="#/">Wróć do mapy</a>}
        />
      </div>
    );
  }

  if (done) {
    return (
      <div className="screen form-screen">
        <div className="success" role="status" aria-live="polite">
          <div className="success-icon">
            <Check size={52} strokeWidth={2.6} aria-hidden="true" />
          </div>
          <h1>Dziękujemy!</h1>
          <p>
            Właściciel widzi już Twoją pinezkę na trasie poszukiwań. Jeśli Twoje zgłoszenie pomoże odnaleźć
            zwierzaka, właściciel może podzielić się z Tobą nagrodą.
          </p>
          <div className="success-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={goBack}>
              Wróć do ogłoszenia
            </button>
            <button type="button" className="btn btn-secondary btn-block" onClick={() => navigate({ name: 'map' }, true)}>
              <MapIcon size={20} aria-hidden="true" />
              Mapa
            </button>
          </div>
        </div>
      </div>
    );
  }

  const header = (
    <div className="card sighting-head">
      <PetAvatar report={report} size={52} />
      <div className="grow stack gap-4">
        <span className="sighting-kicker">Pomagasz szukać</span>
        <span className="strong ellipsis" style={{ fontSize: 18 }}>{report.name}</span>
      </div>
    </div>
  );

  if (report.status !== 'lost') {
    return (
      <div className="screen">
        <TopBar title="Widziałem to zwierzę" onBack={goBack} />
        <div className="stack gap-16 screen-pad">
          {header}
          <div className="banner" role="status">
            <Heart size={20} aria-hidden="true" style={{ flex: 'none', color: 'var(--ok)' }} />
            <div className="stack gap-4">
              <strong style={{ color: 'var(--ink)' }}>
                {report.status === 'found' ? `${report.name} jest już w domu!` : 'To ogłoszenie jest zamknięte'}
              </strong>
              <span>Zgłoszenia widzeń nie są już potrzebne. Dziękujemy, że chcesz pomóc.</span>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-block" onClick={goBack}>
            Wróć do ogłoszenia
          </button>
        </div>
      </div>
    );
  }

  /* Form ------------------------------------------------------------------ */
  const nowMax = toLocalInput(new Date());

  return (
    <form className="screen form-screen" onSubmit={submit} noValidate>
      <TopBar title="Widziałem to zwierzę" onBack={goBack} />
      <div className="form-body">
        {header}

        <div className="hint-card">
          <Eye size={20} aria-hidden="true" />
          <span>Nie goń zwierzęcia. Zostań w pobliżu i obserwuj — właściciel zobaczy Twoje zgłoszenie na śladzie.</span>
        </div>

        <section className="section" aria-labelledby="s-where">
          <h2 id="s-where" className="section-title">Gdzie?</h2>
          <LocationPicker
            fallback={report.location}
            onChange={(p, label) => {
              setLocation(p);
              setPlaceLabel(label);
              if (errors.location) setErrors((e) => ({ ...e, location: undefined }));
            }}
          />
          {errors.location && <p className="error-text" role="alert">{errors.location}</p>}
        </section>

        <section className="section" aria-labelledby="s-when">
          <h2 id="s-when" className="section-title">Kiedy?</h2>
          <Chips label="Kiedy widziałeś(-aś) zwierzę" options={WHEN_OPTIONS} value={when} onChange={setWhen} />
          {when === 'earlier' && (
            <div className="field">
              <label className="label" htmlFor="seen-at">Data i godzina</label>
              <input
                id="seen-at"
                type="datetime-local"
                className="input"
                value={earlier}
                max={nowMax}
                onChange={(e) => setEarlier(e.target.value)}
                aria-invalid={!!errors.when}
                aria-describedby={errors.when ? 'seen-at-err' : undefined}
              />
            </div>
          )}
          {errors.when && <p id="seen-at-err" className="error-text" role="alert">{errors.when}</p>}
        </section>

        <section className="section" aria-labelledby="s-sure">
          <h2 id="s-sure" className="section-title">Jak bardzo jesteś pewien(-na)?</h2>
          <Chips label="Pewność" options={CERTAINTY_OPTIONS} value={certainty} onChange={setCertainty} />
        </section>

        <section className="section" aria-labelledby="s-details">
          <h2 id="s-details" className="section-title">Szczegóły</h2>
          <div className="field">
            <label className="label" htmlFor="note">Co robił(a), w którą stronę szedł/szła?</label>
            <textarea
              id="note"
              className="textarea"
              rows={4}
              value={note}
              maxLength={NOTE_MAX}
              placeholder="Np. biegł wzdłuż ogrodzenia parku w stronę ul. Puławskiej, bez smyczy."
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={!!errors.note}
            />
            <div className="field-foot">
              <span className="hint">Opcjonalnie</span>
              <span className="counter">{note.length}/{NOTE_MAX}</span>
            </div>
            {errors.note && <p className="error-text" role="alert">{errors.note}</p>}
          </div>
          <div className="field">
            <span className="label" id="photo-label">Zdjęcie (opcjonalnie)</span>
            <div aria-labelledby="photo-label" role="group">
              <PhotoPicker files={photos} onChange={setPhotos} max={1} label="Dodaj zdjęcie" />
            </div>
          </div>
        </section>

        {submitError && <p className="error-text" role="alert">{submitError}</p>}
      </div>

      <div className="action-bar form-action-bar">
        <button type="submit" className="btn btn-primary btn-block" disabled={saving} aria-busy={saving}>
          {saving ? (
            <>
              <Loader2 size={20} className="spin" aria-hidden="true" />
              Wysyłanie…
            </>
          ) : (
            'Wyślij zgłoszenie'
          )}
        </button>
      </div>
    </form>
  );
}
