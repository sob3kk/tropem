import { Component, useEffect, type ReactNode } from 'react';
import { Bell, HeartHandshake, Map as MapIcon, MessagesSquare, PawPrint, Plus, User } from 'lucide-react';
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
import { ClaimScreen } from './screens/ClaimScreen';
import { ChatScreen } from './screens/ChatScreen';
import { InboxScreen } from './screens/InboxScreen';
import { ChatsScreen, unreadChats } from './screens/ChatsScreen';
import { FoundListScreen } from './screens/FoundListScreen';
import { NewFoundScreen } from './screens/NewFoundScreen';
import { EditReportScreen } from './screens/EditReportScreen';
import { ModerationScreen } from './screens/ModerationScreen';
import { useNotifications } from './lib/hooks';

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
    case 'claim':
      return (
        <RequireLogin key={route.id} screenTitle="Kontakt" title="Zaloguj się, żeby wysłać zgłoszenie" reason="Druga osoba zobaczy Twoje zdjęcie i, jeśli się zgadza, napisze do Ciebie na czacie. Twój e-mail i numer telefonu nie są pokazywane.">
          <ClaimScreen id={route.id} />
        </RequireLogin>
      );
    case 'chat':
      return (
        <RequireLogin key={route.id} screenTitle="Czat" title="Zaloguj się, żeby zobaczyć rozmowę" reason="Rozmowy widzą tylko ich uczestnicy.">
          <ChatScreen id={route.id} />
        </RequireLogin>
      );
    case 'edit':
      return (
        <RequireLogin key={route.id} screenTitle="Edytuj ogłoszenie" title="Zaloguj się, żeby edytować" reason="Edytować może tylko osoba, która dodała ogłoszenie.">
          <EditReportScreen id={route.id} />
        </RequireLogin>
      );
    case 'admin':
      return (
        <RequireLogin screenTitle="Moderacja" title="Zaloguj się" reason="Ta strona jest tylko dla moderatorów.">
          <ModerationScreen />
        </RequireLogin>
      );
    case 'inbox': return <InboxScreen />;
    case 'chats': return <ChatsScreen />;
    case 'found': return <FoundListScreen />;
    case 'foundNew':
      return (
        <RequireLogin screenTitle="Znalazłem zwierzaka" title="Zaloguj się, żeby dodać znalezione zwierzę" reason="Właściciel napisze „To mój!”, a Ty zdecydujesz, czy z nim rozmawiać. Twój e-mail i numer telefonu nie są pokazywane.">
          <NewFoundScreen />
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
  { name: 'found', href: '#/znalezione', label: 'Znalezione' },
  { name: 'new', href: '#/new', label: 'Zgłoś' },
  { name: 'chats', href: '#/czaty', label: 'Czaty' },
  { name: 'inbox', href: '#/powiadomienia', label: 'Powiadomienia' },
  { name: 'me', href: '#/me', label: 'Moje' }
] as const;

/** Bell icon with the number of unread notifications. */
function BellIcon() {
  const { data } = useNotifications();
  const unread = data.filter((n) => !n.readAt).length;
  return (
    <span className="tab-icon">
      <Bell size={24} aria-hidden="true" />
      {unread > 0 && <span className="tab-badge" aria-label={`${unread} nowych`}>{unread > 9 ? '9+' : unread}</span>}
    </span>
  );
}

/** Chat bubble with the number of conversations that have something new. */
function ChatsIcon() {
  const { data } = useNotifications();
  const n = unreadChats(data).size;
  return (
    <span className="tab-icon">
      <MessagesSquare size={24} aria-hidden="true" />
      {n > 0 && <span className="tab-badge" aria-label={`${n} nowych rozmów`}>{n > 9 ? '9+' : n}</span>}
    </span>
  );
}

/** Shows a toast when coming back from a failed or cancelled Google/Facebook sign-in. */
function AuthErrorToast() {
  const toast = useToast();
  useEffect(() => onAuthError(toast), [toast]);
  return null;
}

export default function App() {
  // useRoute must be called only here: it tracks in-app history depth for Back buttons.
  const route = useRoute();
  const showTabs = route.name === 'map' || route.name === 'me' || route.name === 'inbox' || route.name === 'found' || route.name === 'chats';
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
              <a key={t.name} href={t.href} className={'tab' + (t.name === 'new' ? ' tab-primary' : '')} aria-current={route.name === t.name || (t.name === 'map' && route.name === 'report') || (t.name === 'chats' && route.name === 'chat') ? 'page' : undefined}>
                {t.name === 'map' && <MapIcon size={24} aria-hidden="true" />}
                {t.name === 'new' && (
                  <span className="tab-plus">
                    <Plus size={22} strokeWidth={2.6} aria-hidden="true" />
                  </span>
                )}
                {t.name === 'found' && <HeartHandshake size={24} aria-hidden="true" />}
                {t.name === 'chats' && <ChatsIcon />}
                {t.name === 'inbox' && <BellIcon />}
                {t.name === 'me' && <User size={24} aria-hidden="true" />}
                {t.label}
              </a>
            ))}
        </nav>
      </div>
    </ToastProvider>
  );
}
