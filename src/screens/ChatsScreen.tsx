import { useMemo } from 'react';
import { ChevronRight, MessagesSquare } from 'lucide-react';
import { useAccount, useClaims, useNotifications, useUserId } from '../lib/hooks';
import { timeAgo } from '../lib/format';
import { chatOpen, type AppNotification, type Claim } from '../lib/types';
import { LoginPanel } from '../components/LoginPanel';
import { EmptyState, Skeleton } from '../components/ui';
import './ChatsScreen.css';

/** Notifications that belong to a conversation (not sightings or the weekly question). */
const CHAT_KINDS = new Set<AppNotification['kind']>(['claim', 'claim_accepted', 'claim_rejected', 'message']);

/** Conversation ids with unread notifications. */
export function unreadChats(notifications: AppNotification[]): Set<string> {
  return new Set(notifications.filter((n) => !n.readAt && n.claimId && CHAT_KINDS.has(n.kind)).map((n) => n.claimId!));
}

type Group = 'todo' | 'open' | 'waiting' | 'closed';

function groupOf(c: Claim, uid: string): Group {
  if (c.status === 'pending') return c.authorId === uid ? 'todo' : 'waiting';
  if (chatOpen(c)) return 'open';
  return 'closed';
}

const GROUP_TITLE: Record<Group, string> = {
  todo: 'Czekają na Twoją odpowiedź',
  open: 'Rozmowy',
  waiting: 'Wysłane — czekasz na odpowiedź',
  closed: 'Zakończone'
};

function statusLine(c: Claim, uid: string): string {
  const mine = c.authorId === uid;
  if (c.status === 'pending') {
    if (mine) return c.reportKind === 'found' ? 'Pisze, że to jego zwierzak — sprawdź zdjęcie' : 'Ma Twojego zwierzaka? Sprawdź zdjęcie';
    return 'Druga osoba jeszcze nie odpowiedziała';
  }
  if (c.status === 'rejected') return mine ? 'Oznaczono: to nie ten zwierzak' : 'To nie był ten zwierzak';
  if (c.status === 'blocked') return 'Rozmowa zamknięta';
  if (c.reportStatus !== 'lost') return c.reportKind === 'found' ? 'Zwierzak wrócił do domu' : 'Ogłoszenie zamknięte';
  return mine ? 'Twoje ogłoszenie' : c.reportKind === 'found' ? 'Twoje „To mój!”' : 'Twoje „Mam go!”';
}

/** The "Czaty" tab: every "Mam go!" / "To mój!" conversation in one place. */
export function ChatsScreen() {
  const account = useAccount();
  const uid = useUserId();
  const claims = useClaims();
  const notifications = useNotifications();
  const unread = useMemo(() => unreadChats(notifications.data), [notifications.data]);

  const groups = useMemo(() => {
    const out: Record<Group, Claim[]> = { todo: [], open: [], waiting: [], closed: [] };
    if (!uid) return out;
    const when = (c: Claim) => c.lastMessageAt ?? c.createdAt;
    for (const c of [...claims.data].sort((a, b) => when(b).localeCompare(when(a)))) out[groupOf(c, uid)].push(c);
    return out;
  }, [claims.data, uid]);

  return (
    <div className="screen me">
      <header className="me-header">
        <h1 className="large-title">Czaty</h1>
      </header>
      <div className="me-body">
        {account === null ? (
          <LoginPanel title="Zaloguj się" reason="Tu znajdziesz wszystkie rozmowy o „Mam go!” i „To mój!”. Rozmowy widzą tylko ich uczestnicy." />
        ) : account === undefined || !uid || (claims.loading && !claims.data.length) ? (
          <div className="stack gap-12">
            <Skeleton height={84} radius={20} />
            <Skeleton height={84} radius={20} />
          </div>
        ) : claims.error ? (
          <p className="error-text" role="alert">{claims.error}</p>
        ) : !claims.data.length ? (
          <div className="card">
            <EmptyState
              icon={<MessagesSquare size={40} aria-hidden="true" />}
              title="Nie masz jeszcze rozmów"
              body="Rozmowa zaczyna się, gdy ktoś kliknie „Mam go!” przy Twoim ogłoszeniu albo Ty klikniesz „Mam go!” lub „To mój!” przy cudzym."
            />
          </div>
        ) : (
          (Object.keys(groups) as Group[])
            .filter((g) => groups[g].length)
            .map((g) => (
              <section key={g} className="me-section" aria-labelledby={`chats-${g}`}>
                <h2 id={`chats-${g}`} className="section-title">{GROUP_TITLE[g]}</h2>
                <ul className="card chats-list">
                  {groups[g].map((c) => (
                    <ChatRow key={c.id} claim={c} uid={uid} unread={unread.has(c.id)} closed={g === 'closed'} />
                  ))}
                </ul>
              </section>
            ))
        )}
      </div>
    </div>
  );
}

function ChatRow({ claim: c, uid, unread, closed }: { claim: Claim; uid: string; unread: boolean; closed: boolean }) {
  const mine = c.authorId === uid;
  const other = mine ? c.claimantName : c.authorName;
  // The author decides on a new claim on the post's page; everything else opens the chat.
  const link = mine && c.status === 'pending' ? `#/r/${c.reportId}` : `#/czat/${c.id}`;
  return (
    <li>
      <a className={'chats-row' + (closed ? ' is-closed' : '') + (unread ? ' is-unread' : '')} href={link}>
        <span className="chats-photo">
          {c.reportPhoto || c.photoUrl ? <img src={c.reportPhoto || c.photoUrl} alt="" loading="lazy" /> : null}
          <span className="chats-initial" aria-hidden="true">{(other || '?').slice(0, 1).toUpperCase()}</span>
        </span>
        <span className="grow chats-text">
          <span className="chats-top">
            <span className="strong ellipsis">{other || 'Użytkownik'}</span>
            <span className="xsmall muted chats-time">{timeAgo(c.lastMessageAt ?? c.createdAt)}</span>
          </span>
          <span className="small ellipsis chats-pet">{c.reportName}</span>
          <span className="xsmall muted ellipsis">{statusLine(c, uid)}</span>
        </span>
        {unread && <span className="chats-dot" aria-label="Nowe" />}
        <ChevronRight size={20} className="me-row-chevron" aria-hidden="true" />
      </a>
    </li>
  );
}
