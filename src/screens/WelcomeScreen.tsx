import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ChevronLeft, Loader2, Mail, MapPin, PawPrint, Smartphone } from 'lucide-react';
import { api } from '../lib/api';
import { DEFAULT_CENTER, loadPrefs, savePrefs, useGeolocation } from '../lib/hooks';
import type { LoginKind } from '../lib/types';
import { MapView } from '../components/MapView';
import { Chips } from '../components/ui';
import './WelcomeScreen.css';

type Step = { name: 'start' } | { name: 'address'; kind: LoginKind } | { name: 'code'; kind: LoginKind; address: string } | { name: 'area' };

const RADIUS_OPTIONS = [
  { value: 1, label: '1 km' },
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' }
];
const RADIUS_ZOOM: Record<number, number> = { 1: 13, 3: 11, 5: 10 };
const RESEND_SECONDS = 60;

/** "600 100 200" → "+48600100200"; numbers with a country code are kept. */
function normalizePhone(raw: string): string | null {
  const plus = raw.trim().startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (plus) return digits.length >= 8 ? '+' + digits : null;
  if (digits.length === 9) return '+48' + digits;
  if (digits.length === 11 && digits.startsWith('48')) return '+' + digits;
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="icon-btn flat wl-back" aria-label="Wstecz" onClick={onClick}>
      <ChevronLeft size={26} aria-hidden="true" />
    </button>
  );
}

/** First-run screens: sign in with a one-time code (or continue without an account), then set up "your area". */
export function WelcomeScreen({ onDone, startAt = 'start' }: { onDone: () => void; startAt?: 'start' | 'email' }) {
  const [step, setStep] = useState<Step>(startAt === 'email' ? { name: 'address', kind: 'email' } : { name: 'start' });
  const [methods, setMethods] = useState<Record<LoginKind, boolean>>({ email: true, phone: false });

  useEffect(() => {
    api.auth.methods().then(setMethods).catch(() => undefined);
  }, []);

  if (step.name === 'address') {
    return (
      <AddressStep
        kind={step.kind}
        onBack={() => (startAt === 'email' ? onDone() : setStep({ name: 'start' }))}
        onSent={(address) => setStep({ name: 'code', kind: step.kind, address })}
      />
    );
  }
  if (step.name === 'code') {
    return (
      <CodeStep
        kind={step.kind}
        address={step.address}
        onBack={() => setStep({ name: 'address', kind: step.kind })}
        onVerified={() => (startAt === 'email' || loadPrefs().onboarded ? onDone() : setStep({ name: 'area' }))}
      />
    );
  }
  if (step.name === 'area') return <AreaStep onDone={onDone} />;
  return <StartStep methods={methods} onPick={(kind) => setStep({ name: 'address', kind })} onGuest={() => (loadPrefs().onboarded ? onDone() : setStep({ name: 'area' }))} />;
}

function StartStep({ methods, onPick, onGuest }: { methods: Record<LoginKind, boolean>; onPick: (k: LoginKind) => void; onGuest: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guest() {
    setBusy(true);
    setError(null);
    try {
      await api.userId();
      onGuest();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen wl wl-start">
      <div className="wl-glow" aria-hidden="true" />
      <div className="wl-hero">
        <span className="wl-logo" aria-hidden="true">
          <PawPrint size={44} strokeWidth={2.2} />
        </span>
        <h1 className="wl-brand">Tropem</h1>
        <p className="wl-tagline">Pomóż zaginionym zwierzętom wrócić do domu.</p>
      </div>
      <div className="wl-actions">
        {methods.phone && (
          <button type="button" className="btn btn-dark btn-block" onClick={() => onPick('phone')}>
            <Smartphone size={20} aria-hidden="true" />
            Kontynuuj z numerem
          </button>
        )}
        {methods.email && (
          <button type="button" className={'btn btn-block ' + (methods.phone ? 'btn-secondary' : 'btn-dark')} onClick={() => onPick('email')}>
            <Mail size={20} aria-hidden="true" />
            Kontynuuj przez e-mail
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-block" onClick={guest} disabled={busy}>
          {busy ? <Loader2 size={20} className="spin" aria-hidden="true" /> : null}
          Wejdź bez konta
        </button>
        {error && <p className="error-text" role="alert" style={{ textAlign: 'center' }}>{error}</p>}
        <p className="wl-fine">Bez konta możesz przeglądać mapę, zgłaszać widzenia i dodawać ogłoszenia na tym urządzeniu. Twój e-mail ani numer nigdy nie są publiczne.</p>
      </div>
    </div>
  );
}

function AddressStep({ kind, onBack, onSent }: { kind: LoginKind; onBack: () => void; onSent: (address: string) => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEmail = kind === 'email';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const address = isEmail ? value.trim().toLowerCase() : normalizePhone(value);
    if (!address || (isEmail && !EMAIL_RE.test(address))) {
      setError(isEmail ? 'Wpisz poprawny adres e-mail.' : 'Wpisz 9-cyfrowy numer telefonu.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.auth.sendCode(kind, address);
      onSent(address);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="screen wl wl-form" onSubmit={submit} noValidate>
      <Back onClick={onBack} />
      <h1 className="wl-title">{isEmail ? 'Twój e-mail' : 'Twój numer telefonu'}</h1>
      <p className="wl-lead">
        {isEmail ? 'Wyślemy Ci jednorazowy kod. Bez haseł do zapamiętania.' : 'Wyślemy Ci SMS z jednorazowym kodem. Bez haseł do zapamiętania.'}
      </p>
      <label className="field">
        <span className="label">{isEmail ? 'Adres e-mail' : 'Numer telefonu'}</span>
        <div className={isEmail ? '' : 'wl-phone'}>
          {!isEmail && <span className="wl-prefix">+48</span>}
          <input
            className="input"
            type={isEmail ? 'email' : 'tel'}
            inputMode={isEmail ? 'email' : 'tel'}
            autoComplete={isEmail ? 'email' : 'tel-national'}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={isEmail ? 'ty@przyklad.pl' : '600 100 200'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={!!error}
            autoFocus
          />
        </div>
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="grow" />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !value.trim()}>
        {busy && <Loader2 size={20} className="spin" aria-hidden="true" />}
        Wyślij kod
      </button>
    </form>
  );
}

function CodeStep({ kind, address, onBack, onVerified }: { kind: LoginKind; address: string; onBack: () => void; onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (code.length < 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.auth.verifyCode(kind, address, code);
      onVerified();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    setResent(false);
    try {
      await api.auth.sendCode(kind, address);
      setWait(RESEND_SECONDS);
      setResent(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form className="screen wl wl-form" onSubmit={submit} noValidate>
      <Back onClick={onBack} />
      <h1 className="wl-title">Wpisz kod</h1>
      <p className="wl-lead">
        Wysłaliśmy go {kind === 'email' ? 'na' : 'SMS-em na'} <strong className="wl-address">{address}</strong>.
        {kind === 'email' && ' Sprawdź też folder Spam.'}
      </p>
      {api.auth.demoCode && <p className="wl-demo">Tryb demo: wpisz {api.auth.demoCode}</p>}
      <label className="field">
        <span className="label">Kod jednorazowy</span>
        <input
          className="input wl-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={8}
          placeholder="••••••"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          aria-invalid={!!error}
          autoFocus
        />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      {resent && !error && <p className="small muted" role="status">Wysłaliśmy nowy kod.</p>}
      <button type="button" className="btn btn-ghost wl-resend" onClick={resend} disabled={wait > 0}>
        {wait > 0 ? `Wyślij ponownie za ${wait} s` : 'Wyślij kod ponownie'}
      </button>
      <div className="grow" />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length < 6}>
        {busy && <Loader2 size={20} className="spin" aria-hidden="true" />}
        Potwierdź
      </button>
    </form>
  );
}

function AreaStep({ onDone }: { onDone: () => void }) {
  const [radius, setRadius] = useState(() => loadPrefs().radiusKm);
  const geo = useGeolocation();
  const center = geo.position ?? DEFAULT_CENTER;
  const circle = useMemo(() => ({ center, radiusKm: radius }), [center.lat, center.lng, radius]); // eslint-disable-line react-hooks/exhaustive-deps
  const located = geo.status === 'ok';

  function finish() {
    savePrefs({ onboarded: true, radiusKm: radius });
    onDone();
  }

  return (
    <div className="screen wl wl-form">
      <h1 className="wl-title">Twoja okolica</h1>
      <p className="wl-lead">Pokażemy Ci zaginione zwierzęta w pobliżu i ustawimy zasięg Twoich ogłoszeń.</p>
      <div className="wl-map" aria-hidden="true">
        <MapView key={radius + (located ? '-me' : '')} center={center} zoom={RADIUS_ZOOM[radius] ?? 11} interactive={false} circle={circle} />
        {located && <span className="wl-me" />}
      </div>
      <Chips label="Zasięg" options={RADIUS_OPTIONS} value={radius} onChange={setRadius} />
      <div className="card wl-perm">
        <MapPin size={22} aria-hidden="true" className="wl-perm-icon" />
        <div className="grow">
          <div className="strong">Lokalizacja</div>
          <div className="xsmall muted">
            {located
              ? 'Włączona — mapa zacznie się w Twojej okolicy.'
              : geo.status === 'denied'
                ? 'Brak zgody. Możesz ją dać w Ustawieniach → Safari → Lokalizacja.'
                : geo.status === 'unavailable'
                  ? 'Nie udało się ustalić położenia.'
                  : 'Mapa zacznie się w Twojej okolicy.'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={located}
          aria-label="Lokalizacja"
          className="wl-switch"
          onClick={() => !located && geo.request()}
          disabled={geo.status === 'asking'}
        >
          <span />
        </button>
      </div>
      <div className="grow" />
      <button type="button" className="btn btn-primary btn-block" onClick={finish}>
        Gotowe
      </button>
    </div>
  );
}
