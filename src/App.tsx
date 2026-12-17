import { Component, type ReactNode } from 'react';
import { Map as MapIcon, Plus, User } from 'lucide-react';
import { useRoute, type Route } from './lib/router';
import { ToastProvider } from './components/ui';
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
    case 'sighting': return <SightingScreen key={route.id} id={route.id} />;
    case 'new': return <NewReportScreen />;
    case 'me': return <MeScreen />;
    default: return <MapScreen />;
  }
}

const TABS = [
  { name: 'map', href: '#/', label: 'Mapa' },
  { name: 'new', href: '#/new', label: 'Zgłoś' },
  { name: 'me', href: '#/me', label: 'Moje' }
] as const;

export default function App() {
  // useRoute must be called only here: it tracks in-app history depth for Back buttons.
  const route = useRoute();
  const showTabs = route.name === 'map' || route.name === 'me';
  return (
    <ToastProvider>
      <div className="app">
        <main className="app-main">
          <ScreenBoundary routeKey={location.hash}>
            <Screen route={route} />
          </ScreenBoundary>
        </main>
        {showTabs && (
          <nav className="tabbar" aria-label="Główne">
            {TABS.map((t) => (
              <a key={t.name} href={t.href} className={'tab' + (t.name === 'new' ? ' tab-primary' : '')} aria-current={route.name === t.name ? 'page' : undefined}>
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
        )}
      </div>
    </ToastProvider>
  );
}
