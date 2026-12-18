import { useState } from 'react';
import { ChevronLeft, CircleCheck, Clock, Heart, House, MapPin, MessageCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useClaims, useUserId } from '../lib/hooks';
import { dateTime, timeAgo } from '../lib/format';
import { back, navigate } from '../lib/router';
import type { Report, ReportStatus } from '../lib/types';
import { useToast } from '../components/ui';
import { BarActions, Hero, OwnerClaims, OwnerStatusBanner, PhotoViewer, ReportContentLink, shareReport } from './ReportScreen';
import './report.css';
import './ClaimScreen.css';
import './FoundScreen.css';

const STATUS: Record<ReportStatus, { label: string; cls: string }> = {
  lost: { label: 'Szuka właściciela', cls: 'badge-reward' },
  found: { label: 'Wrócił do domu', cls: 'badge-ok' },
  closed: { label: 'Zamknięte', cls: 'badge-neutral' }
};

/** A found animal ("Znalazłem"). The owner sends "To mój!"; the finder, who wrote the post, decides and writes first. */
export function FoundView({ report: r, onChanged }: { report: Report; onChanged: () => void }) {
  const uid = useUserId();
  const claims = useClaims();
  const toast = useToast();
  const [scrolled, setScrolled] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isAuthor = uid !== null && uid === r.ownerId;
  const status = STATUS[r.status];
  const myClaim = claims.data.find((c) => c.reportId === r.id && c.claimantId === uid && (c.status === 'pending' || c.status === 'accepted'));

  async function close(next: ReportStatus) {
    const question =
      next === 'found'
        ? 'Zwierzak wrócił do właściciela? Ogłoszenie zniknie z listy, a rozmowy zostaną tylko do odczytu.'
        : 'Usunąć ogłoszenie z listy? Rozmowy zostaną tylko do odczytu.';
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await api.setStatus(r.id, next);
      toast(next === 'found' ? 'Wspaniale! Dziękujemy, że pomogłeś(-aś).' : 'Ogłoszenie zdjęte z listy.');
      onChanged();
    } catch {
      toast('Nie udało się zmienić statusu. Spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen rs-screen" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 260)}>
      <div className="rs-float">
        <div className={'rs-bar' + (scrolled ? ' is-solid' : '')}>
          <button type="button" className="icon-btn" aria-label="Wróć" onClick={() => back({ name: 'found' })}>
            <ChevronLeft size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <div className="rs-bar-title" aria-hidden={!scrolled}>
            {r.name}
          </div>
          <BarActions report={r} isOwner={isAuthor} onShare={() => shareReport(r, toast)} />
        </div>
      </div>

      <Hero report={r} />

      <div className="rs-content">
        <header className="stack gap-8">
          <div className="row gap-12" style={{ alignItems: 'flex-start' }}>
            <h1 className="large-title grow rs-name">{r.name}</h1>
            <span className={'badge ' + status.cls} style={{ marginTop: 6 }}>
              {status.label}
            </span>
          </div>
          {r.breed && <p className="rs-kind">{r.breed}</p>}
          <div className="stack gap-4 rs-meta">
            <span className="row gap-8">
              <Clock size={16} aria-hidden="true" />
              <span>
                Znaleziony {timeAgo(r.lastSeenAt)} · {dateTime(r.lastSeenAt)}
              </span>
            </span>
            <span className="row gap-8">
              <MapPin size={16} aria-hidden="true" />
              <span>{r.placeLabel}</span>
            </span>
            {r.behaviour && (
              <span className="row gap-8">
                <House size={16} aria-hidden="true" />
                <span>Teraz: {r.behaviour}</span>
              </span>
            )}
          </div>
        </header>

        {isAuthor && <OwnerStatusBanner report={r} onChanged={onChanged} />}

        {r.status === 'found' && (
          <div className="banner rs-found" role="status">
            <CircleCheck size={20} aria-hidden="true" style={{ flex: 'none' }} />
            <span>Ten zwierzak wrócił już do właściciela. Dziękujemy!</span>
          </div>
        )}

        {r.description && (
          <section className="section">
            <h2 className="section-title">Opis</h2>
            <p className="rs-prose">{r.description}</p>
          </section>
        )}

        {isAuthor ? (
          <OwnerClaims kind="found" claims={claims.data.filter((c) => c.reportId === r.id)} onPhoto={setViewer} />
        ) : (
          r.status === 'lost' && (
            <section className="section">
              <h2 className="section-title">To Twój zwierzak?</h2>
              <p className="rs-prose">
                Kliknij „To mój!” i wyślij swoje zdjęcie tego zwierzaka. Znalazca porówna je i, jeśli się zgadza, napisze do Ciebie na czacie.
              </p>
              <div className="rs-callout fs-callout">
                <ShieldAlert size={20} aria-hidden="true" style={{ flex: 'none', marginTop: 1 }} />
                <p>Przygotuj dowód, że to Twój zwierzak: zdjęcia, książeczkę zdrowia albo numer chipa. Nikomu nie płać za oddanie zwierzaka.</p>
              </div>
            </section>
          )
        )}

        <p className="xsmall muted fs-privacy">
          Na liście pokazujemy tylko ulicę i dzielnicę. Dokładne miejsce i kontakt znalazca podaje dopiero na czacie.
        </p>
        {!isAuthor && <ReportContentLink kind="report" id={r.id} label="Zgłoś nadużycie — fałszywe lub obraźliwe ogłoszenie" />}
      </div>

      {r.status === 'lost' && (
        <div className="action-bar rs-actions">
          {isAuthor ? (
            <div className="row gap-8">
              <button type="button" className="btn btn-primary grow" onClick={() => close('found')} disabled={busy}>
                <Heart size={20} aria-hidden="true" />
                Wrócił do domu
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => close('closed')} disabled={busy} aria-label="Zdejmij ogłoszenie z listy">
                <Trash2 size={18} aria-hidden="true" />
                Zdejmij
              </button>
            </div>
          ) : myClaim ? (
            <a className="btn btn-primary btn-block" href={`#/czat/${myClaim.id}`}>
              <MessageCircle size={20} aria-hidden="true" />
              {myClaim.status === 'accepted' ? 'Czat ze znalazcą' : 'Wysłano „To mój!” — czekasz na odpowiedź'}
            </a>
          ) : (
            <button type="button" className="btn btn-primary btn-block" onClick={() => navigate({ name: 'claim', id: r.id })}>
              <Heart size={20} aria-hidden="true" />
              To mój!
            </button>
          )}
        </div>
      )}

      {viewer && <PhotoViewer src={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}
