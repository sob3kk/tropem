import { Component, useEffect, type ReactNode } from 'react';
import { Map as MapIcon, PawPrint, Plus, User } from 'lucide-react';
import { useRoute, type Route } from './lib/router';
import { onAuthError } from './lib/authReturn';
import { ToastProvider, useToast } from './components/ui';
import { RequireLogin } from './components/LoginPanel';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { MapScreen } from './screens/MapScreen';
import { ReportScreen } from './screens/ReportScreen';
import { SightingScreen } from './screens/SightingScreen';
import { NewReportScreen } from './screens/NewReportScreen';
import { MeScreen } from './screens/MeScreen';

/** Keeps one broken screen from blanking the whole app. */
class ScreenBoundary extends Component<{ children: ReactNode; routeKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prev: { routeKey: string }) {
    if (prev.routeKey !== this.props.routeKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="screen" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
        <h2 style={{ fontSize: 20 }}>Coś poszło nie tak</h2>
        <p className="muted small">Spróbuj ponownie za chwilę.</p>
        <button type="button" className="btn btn-primary" onClick={() => location.reload()}>Odśwież</button>
        <a href="#/" className="btn btn-ghost">Wróć do mapy</a>
      </div>
    );
  }
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'report': return <ReportScreen key={route.id} id={route.id} />;
    case 'sighting':
      return (
        <RequireLogin key={route.id} screenTitle="Widziałem to zwierzę" title="Zaloguj się, żeby zgłosić widzenie" reason="Dzięki temu właściciel wie, że zgłoszenie jest prawdziwe, a my możemy chronić ślad przed fałszywymi wpisami.">
          <SightingScreen id={route.id} />
        </RequireLogin>
      );
    case 'new':
      return (
        <RequireLogin screenTitle="Zgłoś zaginięcie" title="Zaloguj się, żeby dodać ogłoszenie" reason="Konto pozwala zarządzać ogłoszeniem: oznaczyć zwierzaka jako odnalezionego i odpowiadać osobom, które go widziały.">
          <NewReportScreen />
        </RequireLogin>
      );
    case 'privacy': return <PrivacyScreen />;
    case 'me': return <MeScreen />;
    default: return <MapScreen />;
  }
}

const TABS = [
  { name: 'map', href: '#/', label: 'Mapa' },
  { name: 'new', href: '#/new', label: 'Zgłoś' },
  { name: 'me', href: '#/me', label: 'Moje' }
] as const;

/** Shows a toast when coming back from a failed or cancelled Google/Facebook sign-in. */
function AuthErrorToast() {
  const toast = useToast();
  useEffect(() => onAuthError(toast), [toast]);
  return null;
}

export default function App() {
  // useRoute must be called only here: it tracks in-app history depth for Back buttons.
  const route = useRoute();
  const showTabs = route.name === 'map' || route.name === 'me';
  const content = <Screen route={route} />;

  return (
    <ToastProvider>
      <AuthErrorToast />
      <div className="app">
        <main className="app-main">
          <ScreenBoundary routeKey={location.hash}>{content}</ScreenBoundary>
        </main>
        {/* Bottom tab bar on phones (main screens only); top navigation bar on computers (always). */}
        <nav className={'tabbar' + (showTabs ? '' : ' tabbar-wide-only')} aria-label="Główne">
            <a href="#/" className="tabbar-brand">
              <span className="tabbar-logo" aria-hidden="true">
                <PawPrint size={18} strokeWidth={2.4} />
              </span>
              Tropem
            </a>
            {TABS.map((t) => (
              <a key={t.name} href={t.href} className={'tab' + (t.name === 'new' ? ' tab-primary' : '')} aria-current={route.name === t.name || (t.name === 'map' && route.name === 'report') ? 'page' : undefined}>
                {t.name === 'map' && <MapIcon size={24} aria-hidden="true" />}
                {t.name === 'new' && (
                  <span className="tab-plus">
                    <Plus size={22} strokeWidth={2.6} aria-hidden="true" />
                  </span>
                )}
                {t.name === 'me' && <User size={24} aria-hidden="true" />}
                {t.label}
              </a>
            ))}
        </nav>
      </div>
    </ToastProvider>
  );
}
