import { useEffect, useRef } from 'react';
import { Bell, CalendarCheck, Eye, Hand, HeartHandshake, MessageCircle, SearchX } from 'lucide-react';
import { api } from '../lib/api';
import { useAccount, useNotifications } from '../lib/hooks';
import { timeAgo } from '../lib/format';
import type { AppNotification, NotificationKind } from '../lib/types';
import { EmptyState, Skeleton } from '../components/ui';
import { LoginPanel } from '../components/LoginPanel';
import './InboxScreen.css';

const ICON: Record<NotificationKind, typeof Bell> = {
  claim: Hand,
  claim_accepted: MessageCircle,
  claim_rejected: SearchX,
  message: MessageCircle,
  sighting: Eye,
  checkin: CalendarCheck
};

/** Title, detail and destination of one notification. */
export function describe(n: AppNotification): { title: string; body: string; href: string } {
  const who = n.actorName || 'Ktoś';
  const chat = n.claimId ? `#/czat/${n.claimId}` : '#/me';
  const report = n.reportId ? `#/r/${n.reportId}` : '#/me';
  if (n.kind === 'checkin') {
    return {
      title: n.reportKind === 'found' ? 'Czy zwierzak dalej szuka właściciela?' : `Czy dalej szukasz: ${n.reportName}?`,
      body: 'Odpowiedz w ogłoszeniu. Bez odpowiedzi w ciągu 3 dni ukryjemy je z mapy i listy.',
      href: report
    };
  }
  if (n.reportKind === 'found') {
    // "To mój!" on a found animal: the finder decides, the owner waits.
    switch (n.kind) {
      case 'claim':
        return { title: `${who}: „To mój!”`, body: `${n.reportName} — zobacz zdjęcie i zdecyduj, czy to ten zwierzak.`, href: report };
      case 'claim_accepted':
        return { title: `${who} odpisał(a) na Twoje „To mój!”`, body: `Rozmowa o: ${n.reportName}`, href: chat };
      case 'claim_rejected':
        return { title: `${n.reportName}: to nie ten zwierzak`, body: 'Znalazca porównał zdjęcie. Sprawdź resztę listy „Znalezione”.', href: chat };
      default:
        break;
    }
  }
  switch (n.kind) {
    case 'claim':
      return { title: `${who} ma chyba: ${n.reportName}!`, body: 'Zobacz zdjęcie i zdecyduj, czy to Twój zwierzak.', href: report };
    case 'claim_accepted':
      return { title: `${who} odpisał(a) na Twoje „Mam go!”`, body: `Rozmowa o: ${n.reportName}`, href: chat };
    case 'claim_rejected':
      return { title: `${n.reportName}: to nie ten zwierzak`, body: 'Właściciel porównał zdjęcie. Dziękujemy, że pomagasz!', href: chat };
    case 'message':
      return { title: `Nowa wiadomość od ${who}`, body: `Rozmowa o: ${n.reportName}`, href: chat };
    case 'sighting':
      return { title: `Nowe widzenie: ${n.reportName}`, body: `${who} zgłosił(a), gdzie widział(a) Twojego zwierzaka.`, href: report };
    default:
      return { title: n.reportName, body: '', href: report };
  }
}

/** Notifications under the bell. Opening the screen marks them read; new ones stay highlighted until you leave. */
export function InboxScreen() {
  const account = useAccount();
  const { data, loading } = useNotifications();
  const highlighted = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (loading || !account) return;
    if (!highlighted.current) highlighted.current = new Set(data.filter((n) => !n.readAt).map((n) => n.id));
    if (data.some((n) => !n.readAt)) api.markNotificationsRead().catch(() => {});
  }, [data, loading, account]);

  return (
    <div className="screen inbox">
      <header className="me-header">
        <h1 className="large-title">Powiadomienia</h1>
      </header>
      <div className="me-body">
        {account === null ? (
          <LoginPanel title="Zaloguj się" reason="Tu zobaczysz odpowiedzi na „Mam go!” i „To mój!”, wiadomości i nowe widzenia Twojego zwierzaka." />
        ) : (loading && !data.length) || account === undefined ? (
          <div className="stack gap-12">
            <Skeleton height={72} radius={20} />
            <Skeleton height={72} radius={20} />
          </div>
        ) : !data.length ? (
          <div className="card">
            <EmptyState
              icon={<HeartHandshake size={40} aria-hidden="true" />}
              title="Nic nowego"
              body="Gdy ktoś zgłosi widzenie Twojego zwierzaka, kliknie „Mam go!” lub „To mój!” albo napisze do Ciebie, zobaczysz to tutaj."
            />
          </div>
        ) : (
          <ul className="card inbox-list">
            {data.map((n) => {
              const d = describe(n);
              const Icon = ICON[n.kind];
              const isNew = !n.readAt || highlighted.current?.has(n.id);
              return (
                <li key={n.id}>
                  <a className={'inbox-row' + (isNew ? ' is-new' : '')} href={d.href}>
                    <span className={'inbox-icon kind-' + n.kind} aria-hidden="true"><Icon size={20} /></span>
                    <span className="grow stack gap-4" style={{ minWidth: 0 }}>
                      <span className="strong">{d.title}</span>
                      <span className="small muted">{d.body}</span>
                    </span>
                    <span className="xsmall muted inbox-time">{timeAgo(n.createdAt)}</span>
                    {isNew && <span className="inbox-dot" aria-label="Nowe" />}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
