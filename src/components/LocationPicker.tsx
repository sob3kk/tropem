import { useEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { MapView } from './MapView';
import { DEFAULT_CENTER, useGeolocation } from '../lib/hooks';
import { placeLabelFor } from '../lib/format';
import type { LatLng } from '../lib/types';

/**
 * Pick a place by panning the map under a fixed pin. Reports the chosen point and a street label.
 * Starts at `initial`, otherwise asks for the device location.
 */
export function LocationPicker({
  initial, fallback, onChange, height = 220
}: { initial?: LatLng; fallback?: LatLng; onChange: (p: LatLng, label: string) => void; height?: number }) {
  const geo = useGeolocation();
  const [center, setCenter] = useState<LatLng>(initial ?? fallback ?? DEFAULT_CENTER);
  const [recenter, setRecenter] = useState(0);
  const [label, setLabel] = useState('');
  const seq = useRef(0);
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (initial) return;
    geo.request().then((p) => {
      if (p) {
        setCenter(p);
        setRecenter((k) => k + 1);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const my = ++seq.current;
    setLabel('Szukam adresu…');
    const t = window.setTimeout(async () => {
      const l = await placeLabelFor(center);
      if (my === seq.current) {
        setLabel(l);
        cb.current(center, l);
      }
    }, 450);
    cb.current(center, '');
    return () => window.clearTimeout(t);
  }, [center]);

  return (
    <div className="stack gap-8">
      <div style={{ position: 'relative', isolation: 'isolate', height, borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <MapView center={center} zoom={16} recenterKey={recenter} onMove={setCenter} />
        <svg className="picker-pin" width="34" height="44" viewBox="0 0 24 30" aria-hidden="true">
          <path d="M12 29s10-10 10-17A10 10 0 0 0 2 12c0 7 10 17 10 17z" fill="#b4440b" />
          <circle cx="12" cy="12" r="4" fill="#fff" />
        </svg>
        <button
          type="button"
          className="icon-btn"
          aria-label="Użyj mojej lokalizacji"
          style={{ position: 'absolute', right: 10, bottom: 10, zIndex: 600 }}
          onClick={async () => {
            const p = await geo.request();
            if (p) {
              setCenter(p);
              setRecenter((k) => k + 1);
            }
          }}
        >
          <LocateFixed size={20} aria-hidden="true" />
        </button>
      </div>
      <p className="small muted" aria-live="polite">
        {geo.status === 'denied' ? 'Brak dostępu do lokalizacji — przesuń mapę ręcznie. ' : ''}
        Przesuń mapę, aby ustawić pinezkę{label ? ': ' : '.'}
        {label && <strong style={{ color: 'var(--ink)' }}>{label}</strong>}
      </p>
    </div>
  );
}
