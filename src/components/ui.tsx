import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Cat, ChevronLeft, Dog, PawPrint } from 'lucide-react';
import type { Report, Species } from '../lib/types';
import { back } from '../lib/router';

/* Top bar with back button ------------------------------------------------- */
export function TopBar({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <header className="topbar">
      <button type="button" className="icon-btn flat" aria-label="Wróć" onClick={onBack ?? (() => back())}>
        <ChevronLeft size={26} strokeWidth={2.2} aria-hidden="true" />
      </button>
      <div className="topbar-title">{title}</div>
      <div style={{ width: 44, display: 'flex', justifyContent: 'flex-end' }}>{right}</div>
    </header>
  );
}

/* Segmented choice chips --------------------------------------------------- */
export function Chips<T extends string | number>({
  options, value, onChange, label
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className="chip" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* Pet avatar: first photo, else species icon ------------------------------- */
export function SpeciesIcon({ species, size = 22 }: { species: Species; size?: number }) {
  if (species === 'dog') return <Dog size={size} aria-hidden="true" />;
  if (species === 'cat') return <Cat size={size} aria-hidden="true" />;
  return <PawPrint size={size} aria-hidden="true" />;
}

export function PetAvatar({ report, size = 56 }: { report: Pick<Report, 'photoUrls' | 'species' | 'name'>; size?: number }) {
  const src = report.photoUrls[0];
  return (
    <div className="avatar" style={{ width: size, height: size }}>
      {src ? <img src={src} alt={report.name} loading="lazy" /> : <SpeciesIcon species={report.species} size={Math.round(size * 0.45)} />}
    </div>
  );
}

/* Toasts ------------------------------------------------------------------- */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 2800);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status" aria-live="polite">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

/* Empty / error states ----------------------------------------------------- */
export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="stack gap-12" style={{ alignItems: 'center', textAlign: 'center', padding: '48px 24px' }}>
      {icon && <div style={{ color: 'var(--muted)' }}>{icon}</div>}
      <h2 style={{ fontSize: 20 }}>{title}</h2>
      {body && <p className="muted small">{body}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ height, width = '100%', radius }: { height: number; width?: number | string; radius?: number }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius }} aria-hidden="true" />;
}
