import { useState, type FormEvent, type ReactNode } from 'react';
import { EyeOff, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { toLocalInput } from '../lib/format';
import { type LatLng, type Species } from '../lib/types';
import { Chips, TopBar, useToast } from '../components/ui';
import { LocationPicker } from '../components/LocationPicker';
import { PhotoPicker } from '../components/PhotoPicker';
import './SightingScreen.css';
import './NewReportScreen.css';

const SPECIES_OPTIONS: { value: Species; label: string }[] = [
  { value: 'dog', label: 'Pies' },
  { value: 'cat', label: 'Kot' },
  { value: 'other', label: 'Inne' }
];

type WhereNow = 'home' | 'vet' | 'shelter' | 'other';
const WHERE_OPTIONS: { value: WhereNow; label: string }[] = [
  { value: 'home', label: 'U mnie w domu' },
  { value: 'vet', label: 'U weterynarza' },
  { value: 'shelter', label: 'W schronisku' },
  { value: 'other', label: 'Inaczej' }
];

const BREED_PLACEHOLDER: Record<Species, string> = {
  dog: 'Np. mały, biszkoptowy, kręcona sierść',
  cat: 'Np. szary pręgowany, biały brzuch',
  other: 'Np. papuga nimfa, szara z żółtą głową'
};

const DESC_MIN = 10;
const DESC_MAX = 600;
const WHERE_MAX = 120;

type Errors = Partial<Record<'photos' | 'description' | 'where' | 'location' | 'foundAt', string>>;

function Section({ id, step, title, children }: { id: string; step: number; title: string; children: ReactNode }) {
  return (
    <section className="nr-section" aria-labelledby={id}>
      <div className="nr-section-head">
        <span className="nr-step" aria-hidden="true">{step}</span>
        <h2 id={id} className="section-title">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function FieldError({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null;
  return (
    <p id={id} className="error-text" role="alert">
      {msg}
    </p>
  );
}

/** "Znalazłem zwierzaka": the finder adds an animal they found, so its owner can recognise it on the list. */
export function NewFoundScreen() {
  const toast = useToast();
  const [photos, setPhotos] = useState<File[]>([]);
  const [species, setSpecies] = useState<Species>('dog');
  const [breed, setBreed] = useState('');
  const [description, setDescription] = useState('');
  const [where, setWhere] = useState<WhereNow>('home');
  const [whereOther, setWhereOther] = useState('');
  const [location, setLocation] = useState<LatLng | null>(null);
  const [placeLabel, setPlaceLabel] = useState('');
  const [foundAt, setFoundAt] = useState(() => toLocalInput(new Date()));

  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const dirty = photos.length > 0 || breed.trim() !== '' || description.trim() !== '';

  function leave() {
    if (dirty && !saving && !window.confirm('Odrzucić to zgłoszenie? Wpisane dane zostaną utracone.')) return;
    navigate({ name: 'found' }, true);
  }

  function clearError(k: keyof Errors) {
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const next: Errors = {};
    if (!photos.length) next.photos = 'Dodaj co najmniej jedno zdjęcie — po nim właściciel rozpozna swojego zwierzaka.';
    const desc = description.trim();
    if (desc.length < DESC_MIN) next.description = `Opisz zwierzaka (co najmniej ${DESC_MIN} znaków): obroża, znaki szczególne, zachowanie.`;
    const whereNow = where === 'other' ? whereOther.trim() : WHERE_OPTIONS.find((o) => o.value === where)!.label;
    if (!whereNow) next.where = 'Napisz, gdzie jest teraz zwierzak.';
    if (!location) next.location = 'Ustaw na mapie, gdzie go znalazłeś(-aś).';
    const at = new Date(foundAt);
    if (!foundAt || Number.isNaN(at.getTime())) next.foundAt = 'Podaj datę i godzinę.';
    else if (at.getTime() > Date.now() + 60_000) next.foundAt = 'Ta godzina jest w przyszłości.';

    setErrors(next);
    const firstKey = (['photos', 'description', 'where', 'location', 'foundAt'] as const).find((k) => next[k]);
    if (firstKey) {
      document.getElementById(`nf-${firstKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!location) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const post = await api.createFound({
        species,
        breed: breed.trim(),
        description: desc,
        whereNow,
        photos,
        foundAt: at.toISOString(),
        location,
        placeLabel: placeLabel || 'okolica nieznana'
      });
      toast('Dodano do listy „Znalezione”');
      navigate({ name: 'report', id: post.id }, true);
    } catch (err) {
      setSubmitError((err as Error)?.message || 'Nie udało się dodać. Spróbuj ponownie.');
      setSaving(false);
    }
  }

  return (
    <form className="screen form-screen" onSubmit={submit} noValidate>
      <TopBar title="Znalazłem zwierzaka" onBack={leave} />
      <div className="form-body">
        <p className="nr-intro">
          Dodaj zwierzaka, którego znalazłeś(-aś). Właściciel rozpozna go na liście, kliknie „To mój!”, a Ty zdecydujesz, czy z nim rozmawiać.
        </p>

        <Section id="nf-h-photos" step={1} title="Zdjęcia">
          <div className="field" id="nf-photos">
            <p className="hint">Do 3 zdjęć — wyraźnie, z boku i od przodu. Nie pokazuj adresówki ani numeru chipa: o to zapytasz właściciela.</p>
            <PhotoPicker
              files={photos}
              onChange={(f) => {
                setPhotos(f);
                clearError('photos');
              }}
              max={3}
              label="Dodaj zdjęcia"
            />
            <FieldError id="nf-photos-err" msg={errors.photos} />
          </div>
        </Section>

        <Section id="nf-h-about" step={2} title="O zwierzaku">
          <div className="field">
            <span className="label">Gatunek</span>
            <Chips label="Gatunek" options={SPECIES_OPTIONS} value={species} onChange={setSpecies} />
          </div>
          <div className="field">
            <label className="label" htmlFor="nf-breed">Wygląd ogólny</label>
            <input
              id="nf-breed"
              className="input"
              type="text"
              autoComplete="off"
              maxLength={120}
              placeholder={BREED_PLACEHOLDER[species]}
              value={breed}
              onChange={(e) => setBreed(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="nf-description">
              Opis <span className="req" aria-hidden="true">*</span>
            </label>
            <textarea
              id="nf-description"
              className="textarea"
              rows={3}
              maxLength={DESC_MAX}
              placeholder="Np. czerwona obroża bez adresówki, przyjazny, zadbany, lekko kuleje."
              value={description}
              aria-invalid={!!errors.description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearError('description');
              }}
            />
            <div className="field-foot">
              <span className="hint">Zostaw jeden znak szczególny dla siebie — zapytasz o niego właściciela.</span>
              <span className="counter">{description.length}/{DESC_MAX}</span>
            </div>
            <FieldError id="nf-description-err" msg={errors.description} />
          </div>
          <div className="field" id="nf-where">
            <span className="label">Gdzie jest teraz?</span>
            <Chips
              label="Gdzie jest teraz zwierzak"
              options={WHERE_OPTIONS}
              value={where}
              onChange={(v) => {
                setWhere(v);
                clearError('where');
              }}
            />
            {where === 'other' && (
              <input
                className="input"
                type="text"
                maxLength={WHERE_MAX}
                placeholder="Np. u sąsiadki z parteru"
                value={whereOther}
                aria-label="Gdzie jest teraz zwierzak"
                aria-invalid={!!errors.where}
                onChange={(e) => {
                  setWhereOther(e.target.value);
                  clearError('where');
                }}
                style={{ marginTop: 6 }}
              />
            )}
            <FieldError id="nf-where-err" msg={errors.where} />
          </div>
        </Section>

        <Section id="nf-h-where" step={3} title="Gdzie i kiedy go znalazłeś(-aś)">
          <div className="field" id="nf-location">
            <LocationPicker
              onChange={(p, label) => {
                setLocation(p);
                setPlaceLabel(label);
                clearError('location');
              }}
            />
            <div className="nr-note">
              <EyeOff size={18} aria-hidden="true" />
              <span>Na liście pokażemy tylko ulicę i dzielnicę, bez mapy. Dokładne miejsce podasz właścicielowi na czacie.</span>
            </div>
            <FieldError id="nf-location-err" msg={errors.location} />
          </div>
          <div className="field">
            <label className="label" htmlFor="nf-foundAt">Kiedy</label>
            <input
              id="nf-foundAt"
              className="input"
              type="datetime-local"
              value={foundAt}
              max={toLocalInput(new Date())}
              aria-invalid={!!errors.foundAt}
              onChange={(e) => {
                setFoundAt(e.target.value);
                clearError('foundAt');
              }}
            />
            <FieldError id="nf-foundAt-err" msg={errors.foundAt} />
          </div>
        </Section>

        {submitError && (
          <p className="error-text" role="alert">
            {submitError}
          </p>
        )}
      </div>

      <div className="action-bar form-action-bar">
        <button type="submit" className="btn btn-primary btn-block" disabled={saving} aria-busy={saving}>
          {saving ? (
            <>
              <Loader2 size={20} className="spin" aria-hidden="true" />
              Wysyłanie…
            </>
          ) : (
            'Dodaj do listy „Znalezione”'
          )}
        </button>
      </div>
    </form>
  );
}
