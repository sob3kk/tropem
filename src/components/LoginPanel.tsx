import { useEffect, useState, type ReactNode } from 'react';
import { FlaskConical, Loader2, PawPrint } from 'lucide-react';
import { api } from '../lib/api';
import { useAccount } from '../lib/hooks';
import { back } from '../lib/router';
import type { Provider } from '../lib/types';
import { Skeleton, TopBar } from './ui';
import './LoginPanel.css';

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function FacebookLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#fff" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
    </svg>
  );
}

/** Google / Facebook sign-in buttons with a short explanation of why signing in is needed. */
export function LoginPanel({ title, reason }: { title: string; reason: string }) {
  const [providers, setProviders] = useState<Record<Provider, boolean> | null>(null);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.auth.providers().then(setProviders).catch(() => setProviders({ google: false, facebook: false, guest: false }));
  }, []);

  async function signIn(p: Provider) {
    setBusy(p);
    setError(null);
    try {
      await api.auth.signIn(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      // Supabase leaves the page; in demo mode sign-in is instant.
      setBusy(null);
    }
  }

  const none = providers && !providers.google && !providers.facebook && !providers.guest;

  return (
    <div className="lp card">
      <span className="lp-logo" aria-hidden="true">
        <PawPrint size={30} strokeWidth={2.2} />
      </span>
      <h2 className="lp-title">{title}</h2>
      <p className="lp-reason">{reason}</p>
      {providers === null ? (
        <div className="stack gap-8" style={{ width: '100%' }}>
          <Skeleton height={50} radius={14} />
          <Skeleton height={50} radius={14} />
        </div>
      ) : none ? (
        <p className="error-text" role="alert">Logowanie nie jest jeszcze włączone na serwerze. Spróbuj ponownie później.</p>
      ) : (
        <div className="lp-buttons">
          {providers.google && (
            <button type="button" className="btn btn-block lp-google" onClick={() => signIn('google')} disabled={busy !== null}>
              {busy === 'google' ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <GoogleLogo />}
              Kontynuuj z Google
            </button>
          )}
          {providers.facebook && (
            <button type="button" className="btn btn-block lp-facebook" onClick={() => signIn('facebook')} disabled={busy !== null}>
              {busy === 'facebook' ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <FacebookLogo />}
              Kontynuuj z Facebookiem
            </button>
          )}
          {providers.guest && (
            <>
              <button type="button" className="btn btn-block btn-secondary" onClick={() => signIn('guest')} disabled={busy !== null}>
                {busy === 'guest' ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <FlaskConical size={20} aria-hidden="true" />}
                Wejdź bez konta (testy)
              </button>
              <p className="lp-fine" style={{ marginTop: 0 }}>Tryb testowy: konto gościa działa tylko na tym urządzeniu i znika po wylogowaniu.</p>
            </>
          )}
        </div>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="lp-fine">
        Przeglądanie mapy nie wymaga konta. Logując się, akceptujesz <a href="#/prywatnosc">regulamin i politykę prywatności</a>. Nie publikujemy Twojego e-maila.
      </p>
    </div>
  );
}

/** Shows `children` to signed-in users and a sign-in panel to everyone else. */
export function RequireLogin({ title, reason, screenTitle, children }: { title: string; reason: string; screenTitle: string; children: ReactNode }) {
  const account = useAccount();
  if (account) return <>{children}</>;
  return (
    <div className="screen">
      <TopBar title={screenTitle} onBack={() => back()} />
      <div className="lp-wrap">
        {account === undefined ? <Skeleton height={320} radius={20} /> : <LoginPanel title={title} reason={reason} />}
      </div>
    </div>
  );
}
