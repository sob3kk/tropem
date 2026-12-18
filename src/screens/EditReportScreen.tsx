import { useState, type FormEvent } from 'react';
import { Loader2, SearchX, X } from 'lucide-react';
import { api } from '../lib/api';
import { useReport, useUserId } from '../lib/hooks';
import { navigate } from '../lib/router';
import type { LatLng, Report } from '../lib/types';
import { EmptyState, Skeleton, TopBar, useToast } from '../components/ui';
import { LocationPicker } from '../components/LocationPicker';
import { PhotoPicker } from '../components/PhotoPicker';
import './SightingScreen.css';
import './NewReportScreen.css';

const NAME_MAX = 60;
const DESC_MIN = 10;
const DESC_MAX = 600;
const REWARD_MAX = 100_000;

/** Edit a post: photos, texts, place and (for a lost animal) name and reward. */
export function EditReportScreen({ id }: { id: string }) {
  const { data: report, loading } = useReport(id);
  const uid = useUserId();

  if ((loading && !report) || uid === null) {
    return (
      <div className="screen">
        <TopBar title="Edytuj ogłoszenie" />
        <div className="stack gap-16 screen-pad">
          <Skeleton height={96} radius={20} />
          <Skeleton height={220} radius={20} />
        </div>
      </div>
    );
  }
  if (!report || report.ownerId !== uid) {
    return (
      <div className="screen">
        <TopBar title="Edytuj ogłoszenie" />
        <EmptyState
          icon={<SearchX size={44} aria-hidden="true" />}
          title={report ? 'To nie Twoje ogłoszenie' : 'Nie znaleziono ogłoszenia'}
          body={report ? 'Edytować może tylko osoba, która je dodała.' : 'Mogło zostać usunięte albo link jest niepełny.'}
          action={<a className="btn btn-secondary" href="#/me">Moje ogłoszenia</a>}
        />
      </div>
    );
  }
  return <EditForm report={report} />;
}

function EditForm({ report: r }: { report: Report }) {
  const toast = useToast();
  const lost = r.kind === 'lost';
  const maxPhotos = lost ? 5 : 3;
  const [keep, setKeep] = useState<string[]>(r.photoUrls);
  const [added, setAdded] = useState<File[]>([]);
  const [name, setName] = useState(r.name);
  const [breed, setBreed] = useState(r.breed);
  const [description, setDescription] = useState(r.description);
  const [behaviour, setBehaviour] = useState(r.behaviour);
  const [reward, setReward] = useState(String(r.rewardTotal || ''));
  const [location, setLocation] = useState<LatLng>(r.location);
  const [placeLabel, setPlaceLabel] = useState(r.placeLabel);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const goBack = () => navigate({ name: 'report', id: r.id }, true);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next: Record<string, string | undefined> = {};
    if (lost && !name.trim()) next.name = 'Podaj imię zwierzaka.';
    if (description.trim().length < DESC_MIN) next.description = `Opis musi mieć co najmniej ${DESC_MIN} znaków.`;
    if (!keep.length && !added.length && !lost) next.photos = 'Zostaw co najmniej jedno zdjęcie.';
    const amount = reward.trim() ? Number(reward.replace(/\s/g, '')) : 0;
    if (lost && (!Number.isInteger(amount) || amount < 0 || amount > REWARD_MAX)) next.reward = 'Wpisz kwotę w pełnych złotych (0 = bez nagrody).';
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    setSaving(true);
    setSubmitError(null);
    try {
      await api.updateReport(r.id, {
        name: name.trim(),
        breed: breed.trim(),
        description: description.trim(),
        behaviour: behaviour.trim(),
        reward: amount,
        location,
        placeLabel: placeLabel || r.placeLabel,
        keepPhotos: keep,
        newPhotos: added
      });
      toast('Zapisano zmiany');
      goBack();
    } catch (err) {
      setSubmitError((err as Error)?.message || 'Nie udało się zapisać. Spróbuj ponownie.');
      setSaving(false);
    }
  }

  return (
    <form className="screen form-screen" onSubmit={submit} noValidate>
      <TopBar title="Edytuj ogłoszenie" onBack={goBack} />
      <div className="form-body">
        <section className="nr-section" aria-labelledby="ed-photos">
          <h2 id="ed-photos" className="section-title">Zdjęcia</h2>
          {keep.length > 0 && (
            <div className="row gap-8" style={{ overflowX: 'auto', paddingBottom: 2 }}>
              {keep.map((u, i) => (
                <div key={u} style={{ position: 'relative', flex: 'none' }}>
                  <img src={u} alt={`Zdjęcie ${i + 1}`} style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 12 }} />
                  <button
                    type="button"
                    className="ed-remove"
                    aria-label={`Usuń zdjęcie ${i + 1}`}
                    onClick={() => setKeep((k) => k.filter((x) => x !== u))}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {keep.length < maxPhotos && (
            <PhotoPicker files={added} onChange={setAdded} max={maxPhotos - keep.length} label="Dodaj zdjęcia" />
          )}
          {errors.photos && <p className="error-text" role="alert">{errors.photos}</p>}
        </section>

        <section className="nr-section" aria-labelledby="ed-about">
          <h2 id="ed-about" className="section-title">O zwierzaku</h2>
          {lost && (
            <div className="field">
              <label className="label" htmlFor="ed-name">Imię</label>
              <input id="ed-name" className="input" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
              {errors.name && <p className="error-text" role="alert">{errors.name}</p>}
            </div>
          )}
          <div className="field">
            <label className="label" htmlFor="ed-breed">{lost ? 'Rasa / wygląd ogólny' : 'Wygląd ogólny'}</label>
            <input id="ed-breed" className="input" maxLength={120} value={breed} onChange={(e) => setBreed(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="ed-description">{lost ? 'Znaki szczególne' : 'Opis'}</label>
            <textarea id="ed-description" className="textarea" rows={3} maxLength={DESC_MAX} value={description} onChange={(e) => setDescription(e.target.value)} aria-invalid={!!errors.description} />
            <div className="field-foot">
              <span />
              <span className="counter">{description.length}/{DESC_MAX}</span>
            </div>
            {errors.description && <p className="error-text" role="alert">{errors.description}</p>}
          </div>
          <div className="field">
            <label className="label" htmlFor="ed-behaviour">{lost ? 'Jak się zachować przy spotkaniu' : 'Gdzie jest teraz'}</label>
            {lost ? (
              <textarea id="ed-behaviour" className="textarea" rows={3} maxLength={400} value={behaviour} onChange={(e) => setBehaviour(e.target.value)} />
            ) : (
              <input id="ed-behaviour" className="input" maxLength={120} value={behaviour} onChange={(e) => setBehaviour(e.target.value)} />
            )}
          </div>
          {lost && (
            <div className="field">
              <label className="label" htmlFor="ed-reward">Nagroda (zł, 0 = bez nagrody)</label>
              <div className="nr-amount">
                <input
                  id="ed-reward"
                  className="input"
                  inputMode="numeric"
                  value={reward}
                  onChange={(e) => setReward(e.target.value.replace(/[^\d\s]/g, ''))}
                  aria-invalid={!!errors.reward}
                />
                <span className="nr-amount-suffix" aria-hidden="true">zł</span>
              </div>
              {errors.reward && <p className="error-text" role="alert">{errors.reward}</p>}
            </div>
          )}
        </section>

        <section className="nr-section" aria-labelledby="ed-where">
          <h2 id="ed-where" className="section-title">{lost ? 'Miejsce zaginięcia' : 'Miejsce znalezienia'}</h2>
          <LocationPicker
            initial={r.location}
            onChange={(p, label) => {
              setLocation(p);
              // Keep the street name the author wrote unless the pin was actually moved.
              const moved = Math.abs(p.lat - r.location.lat) > 1e-5 || Math.abs(p.lng - r.location.lng) > 1e-5;
              if (label && moved) setPlaceLabel(label);
              else if (!moved) setPlaceLabel(r.placeLabel);
            }}
          />
        </section>

        {submitError && <p className="error-text" role="alert">{submitError}</p>}
      </div>

      <div className="action-bar form-action-bar">
        <button type="submit" className="btn btn-primary btn-block" disabled={saving} aria-busy={saving}>
          {saving ? (
            <>
              <Loader2 size={20} className="spin" aria-hidden="true" />
              Zapisywanie…
            </>
          ) : (
            'Zapisz zmiany'
          )}
        </button>
      </div>
    </form>
  );
}
