import { useEffect, useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { api } from '../lib/api';
import { Chips, useToast } from './ui';
import './ReportAbuse.css';

const REASONS = [
  { value: 'Żąda pieniędzy', label: 'Żąda pieniędzy' },
  { value: 'Oszustwo / to nie to zwierzę', label: 'Oszustwo' },
  { value: 'Obraźliwe wiadomości', label: 'Obraźliwe wiadomości' },
  { value: 'Spam', label: 'Spam' },
  { value: 'Inne', label: 'Inne' }
];

/** "Zgłoś / zablokuj" sheet for one "Mam go!" conversation. */
export function ReportAbuse({ claimId, who, onClose }: { claimId: string; who: string; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState(REASONS[0].value);
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function send() {
    setBusy(true);
    try {
      await api.reportClaim(claimId, details.trim() ? `${reason}: ${details.trim()}` : reason, block);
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
          <h2 id="ra-title" className="grow" style={{ fontSize: 19 }}>Zgłoś / zablokuj</h2>
          <button type="button" className="icon-btn flat" aria-label="Zamknij" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <p className="small muted">Co jest nie tak? Zgłoszenie zobaczy moderator. {who} nie dowie się, kto zgłosił.</p>
        <Chips label="Powód" options={REASONS} value={reason} onChange={setReason} />
        <textarea
          className="textarea"
          rows={3}
          maxLength={400}
          placeholder="Szczegóły (opcjonalnie)"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          aria-label="Szczegóły zgłoszenia"
        />
        <label className="ra-check">
          <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} />
          <span>
            <strong>Zablokuj tę osobę</strong>
            <span className="xsmall muted"> — rozmowa zostanie zamknięta dla was obojga.</span>
          </span>
        </label>
        <button type="button" className="btn btn-block ra-send" onClick={send} disabled={busy}>
          {busy ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <Flag size={18} aria-hidden="true" />}
          {block ? 'Zgłoś i zablokuj' : 'Wyślij zgłoszenie'}
        </button>
      </div>
    </div>
  );
}
