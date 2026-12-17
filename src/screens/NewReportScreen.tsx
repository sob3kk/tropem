import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { HandCoins, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { DEFAULT_CENTER, loadPrefs } from '../lib/hooks';
import { navigate } from '../lib/router';
import { money, toLocalInput } from '../lib/format';
import { SPECIES_LABEL, type LatLng, type Species } from '../lib/types';
import { Chips, TopBar, useToast } from '../components/ui';
import { LocationPicker } from '../components/LocationPicker';
import { PhotoPicker } from '../components/PhotoPicker';
import { MapView } from '../components/MapView';
import './SightingScreen.css';
import './NewReportScreen.css';

const SPECIES_OPTIONS = (Object.keys(SPECIES_LABEL) as Species[]).map((s) => ({ value: s, label: SPECIES_LABEL[s] }));

const BEHAVIOUR_DEFAULT: Record<Species, string> = {
  dog: 'Nie goń i nie wołaj — zgłoś miejsce i zostań w pobliżu.',
  cat: 'Nie próbuj łapać — wystraszony kot ucieka i się chowa. Zgłoś miejsce i zajrzyj pod auta, do piwnic i zakamarków w pobliżu.',
  other: 'Nie próbuj łapać na siłę. Zgłoś miejsce i obserwuj z bezpiecznej odległości.'
};

const NAME_PLACEHOLDER: Record<Species, string> = { dog: 'Np. Burek', cat: 'Np. Mruczek', other: 'Np. Kiwi' };
const BREED_PLACEHOLDER: Record<Species, string> = {
  dog: 'Np. mieszaniec, średni, rudy',
  cat: 'Np. europejski, bury w paski',
  other: 'Np. papuga nimfa, szara z żółtą głową'
};

type RewardChoice = '0' | '100' | '200' | '500' | '1000' | 'other';
const REWARD_OPTIONS: { value: RewardChoice; label: string }[] = [
  { value: '0', label: 'Bez' },
  { value: '100', label: '100 zł' },
  { value: '200', label: '200 zł' },
  { value: '500', label: '500 zł' },
  { value: '1000', label: '1000 zł' },
  { value: 'other', label: 'Inna kwota' }
];

const RADIUS_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: '1 km' },
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' }
];
/** Zoom that fits the whole circle into the ~140 px preview. */
const RADIUS_ZOOM: Record<number, number> = { 1: 12, 3: 11, 5: 10 };

const NAME_MAX = 60;
const DESC_MIN = 10;
const DESC_MAX = 600;
const REWARD_MAX = 100_000;

type Errors = Partial<Record<'photos' | 'name' | 'description' | 'location' | 'lastSeen' | 'reward', string>>;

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

export function NewReportScreen() {
  const toast = useToast();

  const [photos, setPhotos] = useState<File[]>([]);
  const [species, setSpecies] = useState<Species>('dog');
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [description, setDescription] = useState('');
  const [behaviour, setBehaviour] = useState(BEHAVIOUR_DEFAULT.dog);
  const [behaviourTouched, setBehaviourTouched] = useState(false);
  const [location, setLocation] = useState<LatLng | null>(null);
  const [placeLabel, setPlaceLabel] = useState('');
  const [lastSeen, setLastSeen] = useState(() => toLocalInput(new Date()));
  const [rewardChoice, setRewardChoice] = useState<RewardChoice>('0');
  const [customReward, setCustomReward] = useState('');
  const [radius, setRadius] = useState(() => loadPrefs().radiusKm);

  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const nowMax = toLocalInput(new Date());
  const previewCenter = location ?? DEFAULT_CENTER;
  const circle = useMemo(() => ({ center: previewCenter, radiusKm: radius }), [previewCenter.lat, previewCenter.lng, radius]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = photos.length > 0 || name.trim() !== '' || breed.trim() !== '' || description.trim() !== '';

  function leave() {
    if (dirty && !saving && !window.confirm('Odrzucić to zgłoszenie? Wpisane dane zostaną utracone.')) return;
    navigate({ name: 'map' }, true);
  }

  function changeSpecies(s: Species) {
    setSpecies(s);
    if (!behaviourTouched) setBehaviour(BEHAVIOUR_DEFAULT[s]);
  }

  function clearError(k: keyof Errors) {
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  }

  function rewardAmount(): number | null {
    if (rewardChoice !== 'other') return Number(rewardChoice);
    const n = Number(customReward.replace(/\s/g, '').replace(',', '.'));
    if (!customReward.trim() || !Number.isFinite(n) || n < 1 || n > REWARD_MAX || !Number.isInteger(n)) return null;
    return n;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const next: Errors = {};
    const trimmedName = name.trim();
    if (!trimmedName) next.name = 'Podaj imię zwierzaka.';
    else if (trimmedName.length > NAME_MAX) next.name = `Imię może mieć maksymalnie ${NAME_MAX} znaków.`;
    const desc = description.trim();
    if (desc.length < DESC_MIN) next.description = `Opisz znaki szczególne (co najmniej ${DESC_MIN} znaków) — po nich ludzie rozpoznają zwierzaka.`;
    if (!location) next.location = 'Ustaw na mapie miejsce zaginięcia.';
    const seen = new Date(lastSeen);
    if (!lastSeen || Number.isNaN(seen.getTime())) next.lastSeen = 'Podaj datę i godzinę.';
    else if (seen.getTime() > Date.now() + 60_000) next.lastSeen = 'Ta godzina jest w przyszłości.';
    const reward = rewardAmount();
    if (reward === null) next.reward = `Wpisz kwotę w złotych (od 1 do ${money(REWARD_MAX)}).`;

    setErrors(next);
    const firstKey = (['photos', 'name', 'description', 'location', 'lastSeen', 'reward'] as const).find((k) => next[k]);
    if (firstKey) {
      document.getElementById(`nr-${firstKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!location || reward === null) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const report = await api.createReport({
        name: trimmedName,
        species,
        breed: breed.trim(),
        description: desc,
        behaviour: behaviour.trim(),
        photos,
        lastSeenAt: seen.toISOString(),
        location,
        placeLabel: placeLabel || `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`,
        alertRadiusKm: radius,
        reward
      });
      toast('Ogłoszenie opublikowane');
      navigate({ name: 'report', id: report.id }, true);
    } catch (err) {
      setSubmitError((err as Error)?.message || 'Nie udało się opublikować ogłoszenia. Spróbuj ponownie.');
      setSaving(false);
    }
  }

  return (
    <form className="screen form-screen" onSubmit={submit} noValidate>
      <TopBar title="Zgłoś zaginięcie" onBack={leave} />
      <div className="form-body">
        <p className="nr-intro">Zajmie to około 2 minut. Ogłoszenie od razu zobaczą osoby w okolicy.</p>

        {/* a) Photos */}
        <Section id="nr-h-photos" step={1} title="Zdjęcia">
          <div className="field" id="nr-photos">
            <p className="hint" id="nr-photos-hint">Do 5 zdjęć — najlepiej wyraźne, z boku i od przodu. Ogłoszenia ze zdjęciem dużo łatwiej rozpoznać.</p>
            <div role="group" aria-labelledby="nr-h-photos" aria-describedby="nr-photos-hint">
              <PhotoPicker
                files={photos}
                onChange={(f) => {
                  setPhotos(f);
                  clearError('photos');
                }}
                max={5}
                label="Dodaj zdjęcia"
              />
            </div>
            <FieldError id="nr-photos-err" msg={errors.photos} />
          </div>
        </Section>

        {/* b) About */}
        <Section id="nr-h-about" step={2} title="O zwierzaku">
          <div className="field">
            <span className="label" id="nr-species-label">Gatunek</span>
            <Chips label="Gatunek" options={SPECIES_OPTIONS} value={species} onChange={changeSpecies} />
          </div>

          <div className="field">
            <label className="label" htmlFor="nr-name">
              Imię <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="nr-name"
              className="input"
              type="text"
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={NAME_MAX}
              placeholder={NAME_PLACEHOLDER[species]}
              value={name}
              required
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'nr-name-err' : undefined}
              onChange={(e) => {
                setName(e.target.value);
                clearError('name');
              }}
            />
            <FieldError id="nr-name-err" msg={errors.name} />
          </div>

          <div className="field">
            <label className="label" htmlFor="nr-breed">Rasa / wygląd ogólny</label>
            <input
              id="nr-breed"
              className="input"
              type="text"
              autoComplete="off"
              enterKeyHint="next"
              maxLength={120}
              placeholder={BREED_PLACEHOLDER[species]}
              value={breed}
              onChange={(e) => setBreed(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="nr-description">
              Znaki szczególne <span className="req" aria-hidden="true">*</span>
            </label>
            <textarea
              id="nr-description"
              className="textarea"
              rows={3}
              maxLength={DESC_MAX}
              placeholder="Np. biała łata na piersi, czerwona obroża z adresówką, lekko kuleje na lewą tylną łapę."
              value={description}
              required
              aria-invalid={!!errors.description}
              aria-describedby={errors.description ? 'nr-description-err' : 'nr-description-hint'}
              onChange={(e) => {
                setDescription(e.target.value);
                clearError('description');
              }}
            />
            <div className="field-foot">
              <span className="hint" id="nr-description-hint">Po tym ludzie rozpoznają właśnie Twojego zwierzaka.</span>
              <span className="counter">{description.length}/{DESC_MAX}</span>
            </div>
            <FieldError id="nr-description-err" msg={errors.description} />
          </div>

          <div className="field">
            <label className="label" htmlFor="nr-behaviour">Jak się zachować przy spotkaniu</label>
            <textarea
              id="nr-behaviour"
              className="textarea"
              rows={3}
              maxLength={400}
              value={behaviour}
              aria-describedby="nr-behaviour-hint"
              onChange={(e) => {
                setBehaviour(e.target.value);
                setBehaviourTouched(true);
              }}
            />
            <span className="hint" id="nr-behaviour-hint">Podpowiedź dla osób, które zobaczą zwierzaka. Możesz ją zmienić.</span>
          </div>
        </Section>

        {/* c) Where & when */}
        <Section id="nr-h-where" step={3} title="Gdzie i kiedy zaginął">
          <div className="field" id="nr-location">
            <LocationPicker
              onChange={(p, label) => {
                setLocation(p);
                setPlaceLabel(label);
                clearError('location');
              }}
            />
            <FieldError id="nr-location-err" msg={errors.location} />
          </div>
          <div className="field">
            <label className="label" htmlFor="nr-lastSeen">Ostatnio widziany</label>
            <input
              id="nr-lastSeen"
              className="input"
              type="datetime-local"
              value={lastSeen}
              max={nowMax}
              aria-invalid={!!errors.lastSeen}
              aria-describedby={errors.lastSeen ? 'nr-lastSeen-err' : undefined}
              onChange={(e) => {
                setLastSeen(e.target.value);
                clearError('lastSeen');
              }}
            />
            <FieldError id="nr-lastSeen-err" msg={errors.lastSeen} />
          </div>
        </Section>

        {/* d) Reward */}
        <Section id="nr-h-reward" step={4} title="Nagroda">
          <div className="field" id="nr-reward">
            <Chips
              label="Nagroda za odnalezienie"
              options={REWARD_OPTIONS}
              value={rewardChoice}
              onChange={(v) => {
                setRewardChoice(v);
                clearError('reward');
              }}
            />
            {rewardChoice === 'other' && (
              <div className="field" style={{ marginTop: 6 }}>
                <label className="label" htmlFor="nr-reward-amount">Kwota nagrody</label>
                <div className="nr-amount">
                  <input
                    id="nr-reward-amount"
                    className="input"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    placeholder="Np. 300"
                    value={customReward}
                    aria-invalid={!!errors.reward}
                    aria-describedby={errors.reward ? 'nr-reward-err' : undefined}
                    onChange={(e) => {
                      setCustomReward(e.target.value.replace(/[^\d\s]/g, ''));
                      clearError('reward');
                    }}
                  />
                  <span className="nr-amount-suffix" aria-hidden="true">zł</span>
                </div>
              </div>
            )}
            <FieldError id="nr-reward-err" msg={errors.reward} />
          </div>
          <div className="nr-note">
            <HandCoins size={18} aria-hidden="true" />
            <span>
              Nagroda to deklaracja widoczna dla wszystkich. Płacisz ją sam(a) osobie, która pomogła — aplikacja nie pobiera
              żadnych pieniędzy. Inni mogą dorzucić się do nagrody.
            </span>
          </div>
        </Section>

        {/* e) Alert radius */}
        <Section id="nr-h-radius" step={5} title="Zasięg powiadomień">
          <p className="hint" style={{ marginTop: -6 }}>Powiadomimy osoby w tym promieniu od miejsca zaginięcia.</p>
          <Chips label="Zasięg powiadomień" options={RADIUS_OPTIONS} value={radius} onChange={setRadius} />
          <div className="nr-radius-map" aria-hidden="true">
            <MapView
              key={radius}
              center={previewCenter}
              zoom={RADIUS_ZOOM[radius] ?? 11}
              interactive={false}
              circle={circle}
              recenterKey={`${previewCenter.lat.toFixed(5)},${previewCenter.lng.toFixed(5)}`}
            />
            <span className="nr-radius-label">Promień {radius} km</span>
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
            'Opublikuj ogłoszenie'
          )}
        </button>
      </div>
    </form>
  );
}
