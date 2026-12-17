import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Camera, Check, Hand, Heart, Loader2, MessageCircle, RotateCw, SearchX, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { useClaims, useReport, useUserId } from '../lib/hooks';
import { navigate } from '../lib/router';
import { EmptyState, PetAvatar, Skeleton, TopBar } from '../components/ui';
import './SightingScreen.css';
import './ClaimScreen.css';

const NOTE_MAX = 500;
/** A photo older than this is treated as not taken just now. */
const FRESH_MS = 30 * 60_000;

/** One photo, preferably straight from the camera. Rejects photos that were not taken in the last 30 minutes. */
function FreshPhoto({ file, onChange, error }: { file: File | null; onChange: (f: File | null, error?: string) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  return (
    <div className="stack gap-8">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = '';
          if (!f) return;
          if (Date.now() - f.lastModified > FRESH_MS) onChange(null, 'To zdjęcie nie jest świeże. Zrób teraz nowe zdjęcie zwierzęcia, które masz przy sobie.');
          else onChange(f);
        }}
      />
      {url ? (
        <div className="cl-photo">
          <img src={url} alt="Twoje zdjęcie zwierzęcia" />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
            <RotateCw size={16} aria-hidden="true" />
            Zrób inne
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary btn-block cl-shoot" onClick={() => input.current?.click()} aria-invalid={!!error}>
          <Camera size={26} aria-hidden="true" />
          Zrób zdjęcie teraz
        </button>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}

/** "Mam go!" — the person has the animal with them and sends a fresh photo for the owner to compare. */
export function ClaimScreen({ id }: { id: string }) {
  const { data: report, loading } = useReport(id);
  const uid = useUserId();
  const claims = useClaims();
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const goBack = () => navigate({ name: 'report', id }, true);
  const title = 'Mam go!';

  if ((loading && !report) || uid === null || (claims.loading && !claims.data.length)) {
    return (
      <div className="screen">
        <TopBar title={title} onBack={goBack} />
        <div className="stack gap-16 screen-pad">
          <Skeleton height={80} radius={20} />
          <Skeleton height={220} radius={20} />
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="screen">
        <TopBar title={title} onBack={() => navigate({ name: 'map' }, true)} />
        <EmptyState icon={<SearchX size={44} aria-hidden="true" />} title="Nie znaleziono ogłoszenia" body="Mogło zostać usunięte albo link jest niepełny." action={<a className="btn btn-secondary" href="#/">Wróć do mapy</a>} />
      </div>
    );
  }

  const header = (
    <div className="card sighting-head">
      <PetAvatar report={report} size={52} />
      <div className="grow stack gap-4">
        <span className="sighting-kicker">Masz to zwierzę przy sobie?</span>
        <span className="strong ellipsis" style={{ fontSize: 18 }}>{report.name}</span>
      </div>
    </div>
  );

  if (done) {
    return (
      <div className="screen form-screen">
        <div className="success" role="status" aria-live="polite">
          <div className="success-icon">
            <Check size={52} strokeWidth={2.6} aria-hidden="true" />
          </div>
          <h1>Wysłane!</h1>
          <p>
            Właściciel porówna Twoje zdjęcie ze swoim zwierzakiem i napisze do Ciebie na czacie — zobaczysz to pod dzwonkiem.
            Do tego czasu, jeśli możesz, zostań ze zwierzęciem w bezpiecznym miejscu.
          </p>
          <div className="success-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={goBack}>Wróć do ogłoszenia</button>
          </div>
        </div>
      </div>
    );
  }

  const mine = claims.data.find((c) => c.reportId === id && c.finderId === uid && (c.status === 'pending' || c.status === 'accepted'));
  const blocker = report.ownerId === uid
    ? { title: 'To Twoje ogłoszenie', body: 'Zgłoszenia „Mam go!” od innych zobaczysz na karcie zwierzaka.' }
    : report.status !== 'lost'
      ? { title: report.status === 'found' ? `${report.name} jest już w domu!` : 'To ogłoszenie jest zamknięte', body: 'Dziękujemy, że chcesz pomóc.' }
      : null;

  if (blocker || mine) {
    return (
      <div className="screen">
        <TopBar title={title} onBack={goBack} />
        <div className="stack gap-16 screen-pad">
          {header}
          <div className="banner" role="status">
            <Heart size={20} aria-hidden="true" style={{ flex: 'none', color: 'var(--ok)' }} />
            <div className="stack gap-4">
              <strong style={{ color: 'var(--ink)' }}>{blocker ? blocker.title : 'Już wysłałeś(-aś) „Mam go!”'}</strong>
              <span>{blocker ? blocker.body : mine?.status === 'accepted' ? 'Właściciel odpisał — rozmowa czeka na czacie.' : 'Czekasz na odpowiedź właściciela.'}</span>
            </div>
          </div>
          {mine && (
            <a className="btn btn-primary btn-block" href={`#/czat/${mine.id}`}>
              <MessageCircle size={20} aria-hidden="true" />
              {mine.status === 'accepted' ? 'Otwórz czat' : 'Zobacz zgłoszenie'}
            </a>
          )}
          <button type="button" className="btn btn-secondary btn-block" onClick={goBack}>Wróć do ogłoszenia</button>
        </div>
      </div>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!photo) {
      setPhotoError('Zrób zdjęcie — bez niego właściciel nie rozpozna, czy to jego zwierzak.');
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await api.createClaim({ reportId: id, photo, note: note.trim() });
      setDone(true);
    } catch (err) {
      setSubmitError((err as Error)?.message || 'Nie udało się wysłać. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="screen form-screen" onSubmit={submit} noValidate>
      <TopBar title={title} onBack={goBack} />
      <div className="form-body">
        {header}

        <div className="hint-card">
          <Hand size={20} aria-hidden="true" />
          <span>
            Zrób teraz zdjęcie zwierzęcia, które masz przy sobie. Właściciel porówna je ze swoim zwierzakiem i, jeśli to on, napisze do Ciebie.
          </span>
        </div>

        <section className="section" aria-labelledby="c-photo">
          <h2 id="c-photo" className="section-title">Świeże zdjęcie <span className="req">*</span></h2>
          <FreshPhoto
            file={photo}
            error={photoError}
            onChange={(f, err) => {
              setPhoto(f);
              setPhotoError(err);
            }}
          />
        </section>

        <section className="section" aria-labelledby="c-note">
          <h2 id="c-note" className="section-title">Gdzie jesteście?</h2>
          <div className="field">
            <label className="label" htmlFor="c-note-input">Miejsce, stan zwierzęcia, obroża (opcjonalnie)</label>
            <textarea
              id="c-note-input"
              className="textarea"
              rows={3}
              value={note}
              maxLength={NOTE_MAX}
              placeholder="Np. jestem z nim przy wejściu do parku od ul. Puławskiej, ma czerwoną obrożę."
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="field-foot">
              <span className="hint">Nie wpisuj numeru telefonu — ustalicie to na czacie.</span>
              <span className="counter">{note.length}/{NOTE_MAX}</span>
            </div>
          </div>
        </section>

        <div className="rs-callout cl-safety">
          <ShieldAlert size={20} aria-hidden="true" style={{ flex: 'none', marginTop: 1 }} />
          <p>Nie oddawaj zwierzęcia nikomu, kto nie potwierdzi, że jest właścicielem. Nie żądaj pieniędzy z góry.</p>
        </div>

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
            'Wyślij właścicielowi'
          )}
        </button>
      </div>
    </form>
  );
}
