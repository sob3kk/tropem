import { useState } from 'react';
import { CalendarCheck, ChevronRight, Gavel, HeartHandshake, MessageCircle, Eye, FileText, LogOut, PawPrint, Plus, ShieldAlert, Trash2, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAccount, useAmIBanned, useClaims, useIsAdmin, useReports, useUserId } from '../lib/hooks';
import { money, timeAgo } from '../lib/format';
import { checkinDue, isStale, type Account, type Claim, type Report, type ReportStatus } from '../lib/types';
import { PetAvatar, Skeleton, useToast } from '../components/ui';
import { LoginPanel } from '../components/LoginPanel';
import './MeScreen.css';

const STATUS: Record<ReportStatus, { label: string; cls: string }> = {
  lost: { label: 'Szukamy', cls: 'badge-reward' },
  found: { label: 'Odnaleziony', cls: 'badge-ok' },
  closed: { label: 'Zamknięte', cls: 'badge-neutral' }
};

/** "1 zgłoszenie widzenia", "3 zgłoszenia widzeń", "5 zgłoszeń widzeń". */
function sightingsLabel(n: number): string {
  if (n === 0) return 'Brak zgłoszeń widzeń';
  if (n === 1) return '1 zgłoszenie widzenia';
  const mod10 = n % 10;
  const mod100 = n % 100;
  const few = mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14);
  return `${n} ${few ? 'zgłoszenia' : 'zgłoszeń'} widzeń`;
}

const FOUND_STATUS: Record<ReportStatus, { label: string; cls: string }> = {
  lost: { label: 'Szuka właściciela', cls: 'badge-reward' },
  found: { label: 'Wrócił do domu', cls: 'badge-ok' },
  closed: { label: 'Zdjęte z listy', cls: 'badge-neutral' }
};

function ReportRow({ report }: { report: Report }) {
  const found = report.kind === 'found';
  const st = (found ? FOUND_STATUS : STATUS)[report.status];
  return (
    <li>
      <a className="list-row" href={`#/r/${report.id}`}>
        <PetAvatar report={report} size={56} />
        <div className="grow">
          <div className="row gap-8">
            <span className="strong ellipsis" style={{ fontSize: 17 }}>{report.name}</span>
          </div>
          <div className="me-row-meta">
            <span className={`badge ${st.cls}`}>{st.label}</span>
            {report.rewardTotal > 0 && <span className="badge badge-neutral">{money(report.rewardTotal)}</span>}
            {report.status === 'lost' && report.modHidden && <span className="badge me-badge-warn">Ukryte po zgłoszeniach</span>}
            {report.status === 'lost' && !report.modHidden && isStale(report) && <span className="badge me-badge-warn">Ukryte — przywróć</span>}
            {report.status === 'lost' && !report.modHidden && !isStale(report) && checkinDue(report) && <span className="badge me-badge-warn">Potwierdź, że szukasz</span>}
          </div>
          <div className="row gap-4 xsmall muted" style={{ marginTop: 6 }}>
            {found ? <HeartHandshake size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            <span className="ellipsis">
              {found ? `Znalezione · ${report.placeLabel}` : sightingsLabel(report.sightingsCount)}
              {!found && report.lastSightingAt ? ` · ostatnie ${timeAgo(report.lastSightingAt)}` : ''}
            </span>
          </div>
        </div>
        <ChevronRight size={20} className="me-row-chevron" aria-hidden="true" />
      </a>
    </li>
  );
}

const CLAIM_STATUS: Record<Claim['status'], { label: string; cls: string }> = {
  pending: { label: 'Czeka na odpowiedź', cls: 'badge-reward' },
  accepted: { label: 'Rozmowa', cls: 'badge-ok' },
  rejected: { label: 'To nie ten zwierzak', cls: 'badge-neutral' },
  blocked: { label: 'Zamknięta', cls: 'badge-neutral' }
};

/** "Mam go!" and "To mój!" conversations: ones the user started and ones about the user's posts. */
function ChatsSection({ claims, uid }: { claims: Claim[]; uid: string }) {
  if (!claims.length) return null;
  return (
    <section className="me-section" aria-labelledby="me-chats">
      <h2 id="me-chats" className="section-title">Rozmowy</h2>
      <ul className="me-list">
        {claims.map((c) => {
          const owner = c.authorId === uid;
          const st = owner && c.status === 'pending' ? { label: 'Nowe — odpowiedz', cls: 'badge-reward' } : CLAIM_STATUS[c.status];
          return (
            <li key={c.id}>
              <a className="list-row" href={owner && c.status === 'pending' ? `#/r/${c.reportId}` : `#/czat/${c.id}`}>
                <div className="avatar" style={{ width: 56, height: 56 }}>
                  <img src={c.photoUrl} alt="" loading="lazy" />
                </div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="strong ellipsis" style={{ fontSize: 17 }}>{owner ? c.claimantName : c.authorName} · {c.reportName}</div>
                  <div className="me-row-meta">
                    <span className={`badge ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="row gap-4 xsmall muted" style={{ marginTop: 6 }}>
                    <MessageCircle size={14} aria-hidden="true" />
                    <span className="ellipsis">{owner ? 'Twoje ogłoszenie' : c.reportKind === 'found' ? 'Twoje „To mój!”' : 'Twoje „Mam go!”'} · {timeAgo(c.lastMessageAt ?? c.createdAt)}</span>
                  </div>
                </div>
                <ChevronRight size={20} className="me-row-chevron" aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AccountSection({ account }: { account: Account }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="me-section" aria-labelledby="me-account">
      <h2 id="me-account" className="section-title">Konto</h2>
      <div className="card me-about">
        <div className="me-about-row me-account">
          {account.avatarUrl ? (
            <img className="me-account-avatar" src={account.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="me-account-avatar" aria-hidden="true">{account.name.trim()[0]?.toUpperCase() ?? '?'}</span>
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="strong ellipsis">{account.name}</div>
            {account.email && <div className="xsmall muted ellipsis">{account.email}</div>}
          </div>
        </div>
        <div className="me-about-row">
          <button type="button" className="btn btn-ghost me-row-btn" onClick={() => run(() => api.auth.signOut())} disabled={busy}>
            <LogOut size={18} aria-hidden="true" />
            Wyloguj się
          </button>
        </div>
        <div className="me-about-row">
          {confirmDelete ? (
            <div className="stack gap-8 me-delete">
              <p className="small">Usuniemy konto, Twoje ogłoszenia, zgłoszenia widzeń i zdjęcia. Tego nie da się cofnąć.</p>
              <div className="row gap-8">
                <button type="button" className="btn btn-sm me-danger" onClick={() => run(() => api.auth.deleteAccount())} disabled={busy}>
                  Usuń na zawsze
                </button>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Anuluj
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost me-row-btn me-danger-text" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={18} aria-hidden="true" />
              Usuń konto i dane
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function MeScreen() {
  const account = useAccount();
  const uid = useUserId();
  const admin = useIsAdmin();
  const banned = useAmIBanned();
  const { data: reports, loading, error } = useReports();
  const claims = useClaims();

  if (account === null) {
    return (
      <div className="screen me">
        <header className="me-header">
          <h1 className="large-title">Moje</h1>
        </header>
        <div className="me-body">
          <LoginPanel title="Zaloguj się" reason="Tu znajdziesz swoje ogłoszenia i ustawienia konta. Przeglądanie mapy i ogłoszeń działa bez logowania." />
        </div>
      </div>
    );
  }

  const mine = uid
    ? reports
        .filter((r) => r.ownerId === uid)
        .sort((a, b) => {
          // Active searches first, then newest.
          if ((a.status === 'lost') !== (b.status === 'lost')) return a.status === 'lost' ? -1 : 1;
          return b.createdAt.localeCompare(a.createdAt);
        })
    : [];
  const showSkeleton = (loading && reports.length === 0) || uid === null || account === undefined;

  return (
    <div className="screen me">
      <header className="me-header">
        <h1 className="large-title">Moje</h1>
      </header>

      <div className="me-body">
        {banned.data && (
          <div className="banner me-banned" role="alert">
            <ShieldAlert size={20} aria-hidden="true" style={{ flex: 'none' }} />
            <div className="stack gap-4">
              <strong>Twoje konto jest zablokowane</strong>
              <span>Po zgłoszeniach innych osób nie możesz na razie nic dodawać ani pisać. Moderator sprawdzi sprawę. Przeglądanie i usuwanie swoich danych działa.</span>
            </div>
          </div>
        )}

        {admin.data && (
          <a className="list-row me-admin" href="#/moderacja">
            <span className="me-empty-icon" style={{ margin: 0, width: 44, height: 44 }}><Gavel size={22} aria-hidden="true" /></span>
            <span className="grow strong">Moderacja zgłoszeń</span>
            <ChevronRight size={20} className="me-row-chevron" aria-hidden="true" />
          </a>
        )}

        {/* My reports ------------------------------------------------------ */}
        <section className="me-section" aria-labelledby="me-reports">
          <div className="me-section-head">
            <h2 id="me-reports" className="section-title">Moje ogłoszenia</h2>
            {mine.length > 0 && (
              <a className="btn btn-ghost" href="#/new">
                <Plus size={18} aria-hidden="true" />
                Nowe
              </a>
            )}
          </div>

          {error && !showSkeleton && mine.length === 0 ? (
            <p className="error-text" role="alert">Nie udało się wczytać ogłoszeń: {error}</p>
          ) : showSkeleton ? (
            <div className="stack gap-8" aria-busy="true" aria-label="Wczytywanie">
              <Skeleton height={80} radius={20} />
              <Skeleton height={80} radius={20} />
            </div>
          ) : mine.length === 0 ? (
            <div className="card me-empty">
              <div className="me-empty-icon">
                <PawPrint size={28} aria-hidden="true" />
              </div>
              <h3 style={{ fontSize: 18 }}>Nie masz jeszcze ogłoszeń</h3>
              <p className="small muted" style={{ maxWidth: 300 }}>
                Gdy zaginie Twój zwierzak, dodaj ogłoszenie — od razu pojawi się na mapie dla osób w okolicy.
              </p>
              <a className="btn btn-primary" href="#/new" style={{ marginTop: 6 }}>
                <Plus size={20} aria-hidden="true" />
                Zgłoś zaginięcie
              </a>
            </div>
          ) : (
            <ul className="me-list">
              {mine.map((r) => (
                <ReportRow key={r.id} report={r} />
              ))}
            </ul>
          )}
        </section>

        {uid && <ChatsSection claims={claims.data} uid={uid} />}

        {/* Account --------------------------------------------------------- */}
        {account && <AccountSection account={account} />}

        {/* Safety ---------------------------------------------------------- */}
        <section className="me-section" aria-labelledby="me-safety">
          <h2 id="me-safety" className="section-title">Bezpieczeństwo</h2>
          <ul className="card me-tips">
            <li className="me-tip">
              <ShieldAlert size={20} aria-hidden="true" />
              <span>Nigdy nie płać z góry osobie, która twierdzi, że ma Twoje zwierzę. Nagrodę przekazujesz dopiero po odzyskaniu zwierzaka.</span>
            </li>
            <li className="me-tip">
              <Users size={20} aria-hidden="true" />
              <span>Umawiaj się w miejscu publicznym i najlepiej nie sam(a).</span>
            </li>
            <li className="me-tip">
              <CalendarCheck size={20} aria-hidden="true" />
              <span>Poproś o zdjęcie zwierzęcia z dzisiejszą datą albo ze znakiem szczególnym, który znasz tylko Ty.</span>
            </li>
          </ul>
        </section>

        {/* About ----------------------------------------------------------- */}
        <section className="me-section" aria-labelledby="me-about">
          <h2 id="me-about" className="section-title">O serwisie</h2>
          <div className="card me-about">
            <div className="me-about-row">
              <span className="row gap-8">
                <span
                  className="me-status-dot"
                  style={{ background: api.mode === 'demo' ? 'var(--accent)' : 'var(--ok)' }}
                  aria-hidden="true"
                />
                {api.mode === 'demo' ? 'Tryb demo: dane tylko w tej przeglądarce' : 'Połączono z serwerem Tropem'}
              </span>
            </div>
            <div className="me-about-row">
              <span>Wersja</span>
              <span className="muted">0.4.0</span>
            </div>
            <a className="me-about-row me-link" href="#/prywatnosc">
              <span className="row gap-8"><FileText size={18} aria-hidden="true" />Regulamin i prywatność</span>
              <ChevronRight size={18} aria-hidden="true" className="muted" />
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
