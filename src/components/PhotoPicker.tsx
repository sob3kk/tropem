import { useEffect, useMemo, useRef } from 'react';
import { Camera, X } from 'lucide-react';

/** Choose up to `max` photos from the camera or library, with removable thumbnails. */
export function PhotoPicker({
  files, onChange, max = 5, label = 'Dodaj zdjęcia'
}: { files: File[]; onChange: (f: File[]) => void; max?: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  return (
    <div className="stack gap-8">
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={max > 1}
        hidden
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          onChange([...files, ...picked].slice(0, max));
          e.target.value = '';
        }}
      />
      {files.length > 0 && (
        <div className="row gap-8" style={{ overflowX: 'auto', paddingBottom: 2 }}>
          {urls.map((u, i) => (
            <div key={u} style={{ position: 'relative', flex: 'none' }}>
              <img src={u} alt={`Zdjęcie ${i + 1}`} style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 12 }} />
              <button
                type="button"
                aria-label={`Usuń zdjęcie ${i + 1}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                style={{ position: 'absolute', top: -6, right: -6, width: 28, height: 28, borderRadius: 14, border: '2px solid var(--bg)', background: 'var(--ink)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      {files.length < max && (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          style={{ borderStyle: 'dashed', boxShadow: 'none', border: '1.5px dashed var(--line-strong)', minHeight: files.length ? 50 : 96 }}
          onClick={() => input.current?.click()}
        >
          <Camera size={20} aria-hidden="true" />
          {files.length ? 'Dodaj kolejne' : label}
        </button>
      )}
    </div>
  );
}
