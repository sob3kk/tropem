import { useEffect, useState } from 'react';
import { CalendarCheck, CheckCircle2, ChevronRight, Compass, Eye, LogOut, Mail, PawPrint, Plus, PlusSquare, Share, ShieldAlert, UserRound, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAccount, useReports, useUserId } from '../lib/hooks';
import { money, timeAgo } from '../lib/format';
import type { Report, ReportStatus } from '../lib/types';
import { PetAvatar, Skeleton, useToast } from '../components/ui';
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

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

function useStandalone(): boolean {
  const [standalone, setStandalone] = useState(isStandalone);
  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    if (!mq) return;
    const on = () => setStandalone(isStandalone());
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return standalone;
}

function ReportRow({ report }: { report: Report }) {
  const st = STATUS[report.status];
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
          </div>
          <div className="row gap-4 xsmall muted" style={{ marginTop: 6 }}>
            <Eye size={14} aria-hidden="true" />
            <span className="ellipsis">
              {sightingsLabel(report.sightingsCount)}
              {report.lastSightingAt ? ` · ostatnie ${timeAgo(report.lastSightingAt)}` : ''}
            </span>
          </div>
        </div>
        <ChevronRight size={20} className="me-row-chevron" aria-hidden="true" />
      </a>
    </li>
  );
}

function AccountSection() {
  const account = useAccount();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const address = account.email ?? account.phone;

  async function signOut() {
    setBusy(true);
    try {
      await api.auth.signOut();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="me-section" aria-labelledby="me-account">
      <h2 id="me-account" className="section-title">Konto</h2>
      {account.anonymous || !address ? (
        <div className="card card-pad stack gap-12">
          <div className="row gap-12">
            <span className="me-account-icon" aria-hidden="true"><UserRound size={22} /></span>
            <div className="grow">
              <div className="strong">Bez konta</div>
              <p className="small muted">Twoje ogłoszenia są przypisane do tego urządzenia. Dodaj e-mail, żeby ich nie stracić po zmianie telefonu.</p>
            </div>
          </div>
          <a className="btn btn-secondary btn-block" href="#/login">
            <Mail size={20} aria-hidden="true" />
            Dodaj e-mail
          </a>
        </div>
      ) : (
        <div className="card me-about">
          <div className="me-about-row">
            <span className="row gap-8 grow" style={{ minWidth: 0 }}>
              <CheckCircle2 size={20} aria-hidden="true" style={{ color: 'var(--ok)', flex: 'none' }} />
              <span className="ellipsis">{address}</span>
            </span>
          </div>
          <div className="me-about-row">
            <button type="button" className="btn btn-ghost" style={{ paddingLeft: 0 }} onClick={signOut} disabled={busy}>
              <LogOut size={18} aria-hidden="true" />
              Wyloguj się
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function MeScreen() {
  const uid = useUserId();
  const { data: reports, loading, error } = useReports();
  const standalone = useStandalone();

  const mine = uid
    ? reports
        .filter((r) => r.ownerId === uid)
        .sort((a, b) => {
          // Active searches first, then newest.
          if ((a.status === 'lost') !== (b.status === 'lost')) return a.status === 'lost' ? -1 : 1;
          return b.createdAt.localeCompare(a.createdAt);
        })
    : [];
  const showSkeleton = (loading && reports.length === 0) || uid === null;

  return (
    <div className="screen me">
      <header className="me-header">
        <h1 className="large-title">Moje</h1>
      </header>

      <div className="me-body">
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
                Gdy zaginie Twój zwierzak, dodaj ogłoszenie — osoby w okolicy od razu dostaną powiadomienie.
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

        {/* Account --------------------------------------------------------- */}
        <AccountSection />

        {/* Install --------------------------------------------------------- */}
        <section className="me-section" aria-labelledby="me-install">
          <div className="me-section-head">
            <h2 id="me-install" className="section-title">Zainstaluj na iPhonie</h2>
          </div>
          {standalone ? (
            <div className="card card-pad row gap-12">
              <CheckCircle2 size={24} aria-hidden="true" style={{ color: 'var(--ok)', flex: 'none' }} />
              <div className="grow">
                <span className="badge badge-ok">Aplikacja zainstalowana</span>
                <p className="small muted" style={{ marginTop: 6 }}>Tropem działa z ekranu początkowego jak zwykła aplikacja.</p>
              </div>
            </div>
          ) : (
            <div className="card card-pad stack gap-4">
              <p className="small muted">Dodaj Tropem do ekranu początkowego — będzie zawsze pod ręką, na pełnym ekranie.</p>
              <ol className="me-steps">
                <li className="me-step">
                  <span className="me-step-num" aria-hidden="true">1</span>
                  <span className="grow">Otwórz tę stronę w <strong>Safari</strong></span>
                  <span className="me-step-icon"><Compass size={20} aria-hidden="true" /></span>
                </li>
                <li className="me-step">
                  <span className="me-step-num" aria-hidden="true">2</span>
                  <span className="grow">Stuknij <strong>Udostępnij</strong> na dolnym pasku</span>
                  <span className="me-step-icon"><Share size={20} aria-hidden="true" /></span>
                </li>
                <li className="me-step">
                  <span className="me-step-num" aria-hidden="true">3</span>
                  <span className="grow">Wybierz <strong>Do ekranu początkowego</strong></span>
                  <span className="me-step-icon"><PlusSquare size={20} aria-hidden="true" /></span>
                </li>
              </ol>
            </div>
          )}
        </section>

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
          <h2 id="me-about" className="section-title">O aplikacji</h2>
          <div className="card me-about">
            <div className="me-about-row">
              <span className="row gap-8">
                <span
                  className="me-status-dot"
                  style={{ background: api.mode === 'demo' ? 'var(--accent)' : 'var(--ok)' }}
                  aria-hidden="true"
                />
                {api.mode === 'demo' ? 'Tryb demo: dane tylko na tym urządzeniu' : 'Połączono z serwerem Tropem'}
              </span>
            </div>
            <div className="me-about-row">
              <span>Wersja</span>
              <span className="muted">0.1.0</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
