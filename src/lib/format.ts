import type { LatLng } from './types';

const rtf = new Intl.RelativeTimeFormat('pl', { numeric: 'auto' });

/** "40 min temu", "wczoraj", "5 dni temu". */
export function timeAgo(iso: string, now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'przed chwilą';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return new Date(iso).toLocaleDateString('pl-PL');
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function money(amount: number): string {
  return new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 }).format(amount) + ' zł';
}

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function distanceLabel(km: number): string {
  if (km < 1) return Math.round(km * 1000 / 10) * 10 + ' m';
  return km.toFixed(1).replace('.', ',') + ' km';
}

/** Value for <input type="datetime-local"> from a Date. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Reverse-geocode to a short street label with OpenStreetMap Nominatim. Falls back to coordinates. */
export async function placeLabelFor(p: LatLng): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=pl&lat=${p.lat}&lon=${p.lng}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    const a = j.address || {};
    const street = a.road || a.pedestrian || a.footway || a.park || a.neighbourhood;
    const area = a.suburb || a.city_district || a.city || a.town || a.village;
    const label = [street, area].filter(Boolean).join(', ');
    if (label) return label;
  } catch {
    /* offline or rate-limited */
  }
  return `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
}
