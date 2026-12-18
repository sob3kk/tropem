import { useEffect, useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { api } from '../lib/api';
import { Chips, useToast } from './ui';
import './ReportAbuse.css';

const CONTENT_REASONS = [
  { value: 'Fałszywe ogłoszenie', label: 'Fałszywe' },
  { value: 'Żąda pieniędzy', label: 'Żąda pieniędzy' },
  { value: 'Obraźliwe treści', label: 'Obraźliwe' },
  { value: 'Spam / żart', label: 'Spam / żart' },
  { value: 'Inne', label: 'Inne' }
];

const REASONS = [
  { value: 'Żąda pieniędzy', label: 'Żąda pieniędzy' },
  { value: 'Oszustwo / to nie to zwierzę', label: 'Oszustwo' },
  { value: 'Obraźliwe wiadomości', label: 'Obraźliwe wiadomości' },
  { value: 'Spam', label: 'Spam' },
  { value: 'Inne', label: 'Inne' }
];

/** "Zgłoś / zablokuj" sheet for a conversation (claimId), or "Zgłoś nadużycie" for a post or a sighting (content). */
export function ReportAbuse({
  claimId, content, who, onClose
}: { claimId?: string; content?: { kind: 'report' | 'sighting'; id: string }; who: string; onClose: () => void }) {
  const toast = useToast();
  const reasons = content ? CONTENT_REASONS : REASONS;
  const [reason, setReason] = useState(reasons[0].value);
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(!content);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function send() {
    setBusy(true);
    try {
      const text = details.trim() ? `${reason}: ${details.trim()}` : reason;
      if (content) await api.reportContent(content.kind, content.id, text);
      else if (claimId) await api.reportClaim(claimId, text, block);
      toast(block ? `Zgłoszono i zablokowano: ${who}` : 'Dziękujemy, zgłoszenie trafiło do moderacji.');
      onClose();
    } catch (e) {
      toast((e as Error).message || 'Nie udało się wysłać zgłoszenia.');
      setBusy(false);
    }
  }

  return (
    <div className="ra-backdrop" onClick={onClose}>
      <div className="ra-sheet card" role="dialog" aria-modal="true" aria-labelledby="ra-title" onClick={(e) => e.stopPropagation()}>
        <div className="row gap-8">
          <Flag size={20} aria-hidden="true" style={{ color: 'var(--danger)' }} />
          <h2 id="ra-title" className="grow" style={{ fontSize: 19 }}>{content ? 'Zgłoś nadużycie' : 'Zgłoś / zablokuj'}</h2>
          <button type="button" className="icon-btn flat" aria-label="Zamknij" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <p className="small muted">
          Co jest nie tak? Zgłoszenie zobaczy moderator. {who} nie dowie się, kto zgłosił.
          {content && ' Po 3 zgłoszeniach od różnych osób ukrywamy treść do decyzji moderatora.'}
        </p>
        <Chips label="Powód" options={reasons} value={reason} onChange={setReason} />
        <textarea
          className="textarea"
          rows={3}
          maxLength={400}
          placeholder="Szczegóły (opcjonalnie)"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          aria-label="Szczegóły zgłoszenia"
        />
        {!content && <label className="ra-check">
          <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} />
          <span>
            <strong>Zablokuj tę osobę</strong>
            <span className="xsmall muted"> — rozmowa zostanie zamknięta dla was obojga.</span>
          </span>
        </label>}
        <button type="button" className="btn btn-block ra-send" onClick={send} disabled={busy}>
          {busy ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <Flag size={18} aria-hidden="true" />}
          {block ? 'Zgłoś i zablokuj' : 'Wyślij zgłoszenie'}
        </button>
      </div>
    </div>
  );
}
