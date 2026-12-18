import { useState } from 'react';
import { Ban, Check, ExternalLink, Gavel, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useBanned, useIsAdmin, useModerationQueue } from '../lib/hooks';
import { timeAgo } from '../lib/format';
import type { AbuseTarget, ModItem } from '../lib/types';
import { EmptyState, Skeleton, TopBar, useToast } from '../components/ui';
import './ModerationScreen.css';

const KIND_LABEL: Record<AbuseTarget, string> = { report: 'Ogłoszenie', sighting: 'Widzenie', claim: 'Rozmowa' };

/** Reported posts, sightings and chats, and blocked accounts. Moderators only. */
export function ModerationScreen() {
  const admin = useIsAdmin();
  const queue = useModerationQueue();
  const banned = useBanned();

  if (admin.loading) {
    return (
      <div className="screen">
        <TopBar title="Moderacja" />
        <div className="stack gap-12 screen-pad">
          <Skeleton height={140} radius={20} />
          <Skeleton height={140} radius={20} />
        </div>
      </div>
    );
  }
  if (!admin.data) {
    return (
      <div className="screen">
        <TopBar title="Moderacja" />
        <EmptyState icon={<Gavel size={44} aria-hidden="true" />} title="Tylko dla moderatorów" body="To konto nie ma dostępu do tej strony." action={<a className="btn btn-secondary" href="#/">Wróć do mapy</a>} />
      </div>
    );
  }

  const reload = () => {
    queue.reload();
    banned.reload();
  };

  return (
    <div className="screen mod">
      <TopBar title="Moderacja" />
      <div className="me-body mod-body">
        <section className="me-section" aria-labelledby="mod-queue">
          <div className="me-section-head">
            <h2 id="mod-queue" className="section-title">Zgłoszenia do sprawdzenia</h2>
            {queue.data.length > 0 && <span className="badge badge-reward">{queue.data.length}</span>}
          </div>
          <p className="small muted" style={{ marginTop: -4 }}>
            3 zgłoszenia od różnych osób ukrywają ogłoszenie lub widzenie automatycznie. 5 osób zgłaszających to samo konto blokuje je automatycznie.
          </p>
          {queue.loading && !queue.data.length ? (
            <Skeleton height={160} radius={20} />
          ) : queue.error ? (
            <p className="error-text" role="alert">{queue.error}</p>
          ) : !queue.data.length ? (
            <div className="card">
              <EmptyState icon={<ShieldCheck size={40} aria-hidden="true" />} title="Wszystko sprawdzone" body="Nie ma nowych zgłoszeń." />
            </div>
          ) : (
            <ul className="mod-list">
              {queue.data.map((item) => (
                <ModCard key={item.targetKind + item.targetId} item={item} onDone={reload} />
              ))}
            </ul>
          )}
        </section>

        <section className="me-section" aria-labelledby="mod-banned">
          <h2 id="mod-banned" className="section-title">Zablokowane konta</h2>
          {!banned.data.length ? (
            <p className="small muted">Brak zablokowanych kont.</p>
          ) : (
            <ul className="card mod-banned">
              {banned.data.map((b) => (
                <li key={b.userId} className="mod-banned-row">
                  <div className="grow stack" style={{ gap: 2, minWidth: 0 }}>
                    <span className="strong">{b.name || 'Użytkownik'}</span>
                    <span className="xsmall muted">
                      {b.auto ? 'Automatycznie' : 'Przez moderatora'} · {timeAgo(b.createdAt)}
                    </span>
                  </div>
                  <UnbanButton userId={b.userId} name={b.name} onDone={reload} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function ModCard({ item: m, onDone }: { item: ModItem; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, msg: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await action();
      toast(msg);
      onDone();
    } catch (e) {
      toast((e as Error).message || 'Nie udało się.');
    } finally {
      setBusy(false);
    }
  }

  const removeLabel = m.targetKind === 'claim' ? 'Zamknij rozmowę' : 'Usuń';
  return (
    <li className="card mod-card">
      <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
        <span className="badge badge-neutral">{KIND_LABEL[m.targetKind]}</span>
        {m.hidden && <span className="badge mod-badge-hidden">{m.targetKind === 'claim' ? 'Zamknięta' : 'Ukryte automatycznie'}</span>}
        <span className="badge badge-reward">Zgłosiło: {m.reporters}</span>
        <span className="xsmall muted grow" style={{ textAlign: 'right' }}>{timeAgo(m.createdAt)}</span>
      </div>

      <div className="mod-content">
        {m.photoUrl && <img className="mod-photo" src={m.photoUrl} alt="" loading="lazy" />}
        <div className="stack gap-4" style={{ minWidth: 0 }}>
          <span className="strong">{m.title || '—'}</span>
          {m.body && <p className="small mod-body-text">{m.body}</p>}
        </div>
      </div>

      <ul className="mod-reasons" aria-label="Powody zgłoszeń">
        {m.reasons.slice(0, 5).map((r, i) => (
          <li key={i}>„{r}”</li>
        ))}
      </ul>

      <div className="mod-author">
        <span className="small">
          Autor: <strong>{m.authorName}</strong> · zgłoszeń na konto: {m.authorReports}
        </span>
        {m.authorBanned && <span className="badge mod-badge-hidden">Zablokowany</span>}
      </div>

      <div className="mod-actions">
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(() => api.moderate(m.targetKind, m.targetId, 'keep'), 'Zostawione — zgłoszenia zamknięte')}>
          <Check size={16} aria-hidden="true" />
          Zostaw
        </button>
        <button
          type="button"
          className="btn btn-sm mod-danger"
          disabled={busy}
          onClick={() => run(() => api.moderate(m.targetKind, m.targetId, 'remove'), m.targetKind === 'claim' ? 'Rozmowa zamknięta' : 'Usunięte', m.targetKind === 'claim' ? undefined : 'Usunąć na zawsze? Tego nie da się cofnąć.')}
        >
          <Trash2 size={16} aria-hidden="true" />
          {removeLabel}
        </button>
        {m.authorBanned ? (
          <UnbanButton userId={m.authorId} name={m.authorName} onDone={onDone} />
        ) : (
          <button
            type="button"
            className="btn btn-sm mod-danger-outline"
            disabled={busy || !m.authorId}
            onClick={() => run(() => api.setBanned(m.authorId, true), `Zablokowano: ${m.authorName}`, `Zablokować konto ${m.authorName}? Nie będzie mogło niczego dodawać ani pisać.`)}
          >
            <Ban size={16} aria-hidden="true" />
            Zablokuj konto
          </button>
        )}
        {m.reportId && m.targetKind !== 'claim' && (
          <a className="btn btn-ghost btn-sm" href={`#/r/${m.reportId}`}>
            <ExternalLink size={16} aria-hidden="true" />
            Otwórz
          </a>
        )}
      </div>
    </li>
  );
}

function UnbanButton({ userId, name, onDone }: { userId: string; name: string; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api.setBanned(userId, false);
          toast(`Odblokowano: ${name || 'użytkownika'}`);
          onDone();
        } catch (e) {
          toast((e as Error).message || 'Nie udało się.');
          setBusy(false);
        }
      }}
    >
      <UserCheck size={16} aria-hidden="true" />
      Odblokuj
    </button>
  );
}
