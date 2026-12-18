import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Camera, Flag, Info, Loader2, Lock, MessageCircleOff, SendHorizontal, ShieldAlert, X } from 'lucide-react';
import { api } from '../lib/api';
import { useClaim, useMessages, useNotifications, useUserId } from '../lib/hooks';
import { back } from '../lib/router';
import type { Claim, Message } from '../lib/types';
import { EmptyState, PetAvatar, Skeleton, TopBar, useToast } from '../components/ui';
import { ReportAbuse } from '../components/ReportAbuse';
import { PhotoViewer } from './ReportScreen';
import './ChatScreen.css';

const time = (iso: string) => new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });

/** Why the user cannot write right now, or null when they can. The post's author ("isAuthor") always writes first. */
function closedReason(c: Claim, isAuthor: boolean): { title: string; body: string } | null {
  const found = c.reportKind === 'found';
  if (c.status === 'pending') {
    if (isAuthor) {
      return {
        title: 'Ta osoba czeka na Twoją odpowiedź',
        body: found ? 'Wróć do ogłoszenia i wybierz „Napisz do tej osoby” albo „To nie ten zwierzak”.' : 'Wróć do ogłoszenia i wybierz „Napisz do tej osoby” albo „To nie mój zwierzak”.'
      };
    }
    return found
      ? { title: 'Czekasz na odpowiedź znalazcy', body: 'Znalazca porówna Twoje zdjęcie i, jeśli się zgadza, napisze pierwszy. Dostaniesz powiadomienie.' }
      : { title: 'Czekasz na odpowiedź właściciela', body: 'Właściciel porówna Twoje zdjęcie i, jeśli to jego zwierzak, napisze pierwszy. Dostaniesz powiadomienie.' };
  }
  if (c.status === 'rejected') {
    if (isAuthor) return { title: found ? 'Odpowiedziałeś(-aś): to nie ten zwierzak' : 'Odpowiedziałeś(-aś): to nie Twój zwierzak', body: 'Ta rozmowa jest zamknięta.' };
    return found
      ? { title: 'To nie ten zwierzak', body: 'Znalazca porównał zdjęcie — to inne zwierzę. Trzymamy kciuki, sprawdź resztę listy „Znalezione”.' }
      : { title: 'To nie był ten zwierzak', body: 'Właściciel porównał zdjęcie — to nie jego zwierzę. Dziękujemy, że pomagasz!' };
  }
  if (c.status === 'blocked') return { title: 'Rozmowa zamknięta', body: 'Jedna z osób zgłosiła tę rozmowę. Nie można już pisać.' };
  if (c.reportStatus !== 'lost') {
    const home = found ? 'Zwierzak wrócił do właściciela' : `${c.reportName} jest już w domu`;
    return { title: c.reportStatus === 'found' ? home : 'Ogłoszenie zamknięte', body: 'Rozmowa jest teraz tylko do odczytu.' };
  }
  return null;
}

const claimWord = (c: Claim) => (c.reportKind === 'found' ? '„To mój!”' : '„Mam go!”');

export function ChatScreen({ id }: { id: string }) {
  const uid = useUserId();
  const claim = useClaim(id);
  const messages = useMessages(id);
  const notifications = useNotifications();
  const [viewer, setViewer] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  // Opening the chat reads its notifications.
  const unread = useMemo(() => notifications.data.filter((n) => n.claimId === id && !n.readAt).map((n) => n.id), [notifications.data, id]);
  useEffect(() => {
    if (unread.length) api.markNotificationsRead(unread).catch(() => {});
  }, [unread]);

  const c = claim.data;
  if ((claim.loading && !c) || uid === null) {
    return (
      <div className="screen">
        <TopBar title="Czat" />
        <div className="stack gap-12 screen-pad">
          <Skeleton height={72} radius={20} />
          <Skeleton height={56} width="70%" radius={18} />
          <Skeleton height={56} width="60%" radius={18} />
        </div>
      </div>
    );
  }
  if (!c) {
    return (
      <div className="screen">
        <TopBar title="Czat" />
        <EmptyState
          icon={<MessageCircleOff size={44} aria-hidden="true" />}
          title="Nie ma takiej rozmowy"
          body={claim.error ? 'Sprawdź połączenie z internetem i spróbuj ponownie.' : 'Mogła zostać usunięta albo należy do innego konta.'}
          action={<a className="btn btn-secondary" href="#/czaty">Wszystkie czaty</a>}
        />
      </div>
    );
  }

  const isOwner = c.authorId === uid;
  const other = isOwner ? c.claimantName : c.authorName;
  const closed = closedReason(c, isOwner);

  return (
    <div className="screen chat">
      <TopBar
        title={other}
        onBack={() => back({ name: 'me' })}
        right={
          c.status !== 'blocked' && c.status !== 'rejected' ? (
            <button type="button" className="icon-btn flat" aria-label="Zgłoś / zablokuj" onClick={() => setReporting(true)}>
              <Flag size={20} aria-hidden="true" />
            </button>
          ) : undefined
        }
      />

      <a className="chat-context card" href={`#/r/${c.reportId}`}>
        <PetAvatar report={{ photoUrls: c.reportPhoto ? [c.reportPhoto] : [], species: c.species, name: c.reportName }} size={44} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="xsmall muted">{isOwner ? 'Twoje ogłoszenie' : 'Ogłoszenie'}</div>
          <div className="strong ellipsis">{c.reportName}</div>
        </div>
        <button
          type="button"
          className="chat-claim-photo"
          onClick={(e) => {
            e.preventDefault();
            setViewer(c.photoUrl);
          }}
          aria-label={`Zdjęcie z ${claimWord(c)}`}
        >
          <img src={c.photoUrl} alt="" />
        </button>
      </a>

      <Thread claim={c} uid={uid} messages={messages.data} loading={messages.loading} onPhoto={setViewer} />

      {closed ? (
        <div className="chat-closed" role="status">
          {c.status === 'pending' ? <Info size={20} aria-hidden="true" /> : <Lock size={20} aria-hidden="true" />}
          <div className="stack gap-4">
            <strong>{closed.title}</strong>
            <span>{closed.body}</span>
          </div>
        </div>
      ) : (
        <Composer claimId={c.id} />
      )}

      {viewer && <PhotoViewer src={viewer} onClose={() => setViewer(null)} label="Zdjęcie z rozmowy" />}
      {reporting && <ReportAbuse claimId={c.id} who={other} onClose={() => setReporting(false)} />}
    </div>
  );
}

function Thread({ claim, uid, messages, loading, onPhoto }: { claim: Claim; uid: string; messages: Message[]; loading: boolean; onPhoto: (s: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [messages.length]);

  let lastDay = '';
  return (
    <div className="chat-thread" ref={box} aria-live="polite">
      <div className="chat-safety">
        <ShieldAlert size={18} aria-hidden="true" />
        <span>Numer telefonu podaj dopiero, gdy masz pewność. Nigdy nie płać nikomu z góry.</span>
      </div>
      {claim.note && (
        <div className="chat-bubble-row">
          <div className="chat-bubble is-note">
            <span className="xsmall muted">{claimWord(claim)} od {claim.claimantName}:</span>
            <p>{claim.note}</p>
          </div>
        </div>
      )}
      {loading && !messages.length && <Skeleton height={48} width="60%" radius={18} />}
      {messages.map((m) => {
        const d = day(m.createdAt);
        const showDay = d !== lastDay;
        lastDay = d;
        const mine = m.senderId === uid;
        return (
          <div key={m.id}>
            {showDay && <div className="chat-day">{d}</div>}
            <div className={'chat-bubble-row' + (mine ? ' is-mine' : '')}>
              <div className={'chat-bubble' + (mine ? ' is-mine' : '')}>
                {m.photoUrl && (
                  <button type="button" className="chat-photo" onClick={() => onPhoto(m.photoUrl!)} aria-label="Powiększ zdjęcie">
                    <img src={m.photoUrl} alt="" />
                  </button>
                )}
                {m.body && <p>{m.body}</p>}
                <time dateTime={m.createdAt}>{time(m.createdAt)}</time>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Composer({ claimId }: { claimId: string }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (sending || (!text.trim() && !photo)) return;
    setSending(true);
    try {
      await api.sendMessage(claimId, text, photo);
      setText('');
      setPhoto(null);
    } catch (err) {
      toast((err as Error).message || 'Nie udało się wysłać wiadomości.');
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="chat-composer" onSubmit={send}>
      {preview && (
        <div className="chat-attach">
          <img src={preview} alt="Zdjęcie do wysłania" />
          <button type="button" className="chat-attach-x" aria-label="Usuń zdjęcie" onClick={() => setPhoto(null)}>
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="chat-composer-row">
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            setPhoto(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
        <button type="button" className="icon-btn flat" aria-label="Dodaj zdjęcie" onClick={() => input.current?.click()} disabled={sending}>
          <Camera size={22} aria-hidden="true" />
        </button>
        <textarea
          className="chat-input"
          rows={1}
          maxLength={2000}
          placeholder="Napisz wiadomość…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          aria-label="Wiadomość"
        />
        <button type="submit" className="chat-send" aria-label="Wyślij" disabled={sending || (!text.trim() && !photo)}>
          {sending ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <SendHorizontal size={20} aria-hidden="true" />}
        </button>
      </div>
    </form>
  );
}
