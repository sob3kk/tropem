import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '../lib/types';

export interface MapMarker {
  id: string;
  position: LatLng;
  /** Inner HTML of the marker (use the .pin / .dot-pin classes from styles.css). Escape user text with escapeHtml. */
  html: string;
  /** Pixel size of the marker box, and its anchor point (default: centre bottom). */
  size: [number, number];
  anchor?: [number, number];
  label?: string;
  onClick?: () => void;
}

export interface MapViewProps {
  center: LatLng;
  zoom?: number;
  markers?: MapMarker[];
  /** Polyline through these points (e.g. a sighting trail, oldest first). */
  trail?: LatLng[];
  /** Circle radius in km around `circleCenter` (alert radius). */
  circle?: { center: LatLng; radiusKm: number };
  /** Fit the view to markers + trail once they are known. */
  fitToContent?: boolean;
  interactive?: boolean;
  onMove?: (center: LatLng) => void;
  onMapClick?: (p: LatLng) => void;
  /** Change this value to fly the map to `center` again. */
  recenterKey?: unknown;
  className?: string;
  style?: React.CSSProperties;
}

const NO_MARKERS: MapMarker[] = [];

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Thin Leaflet wrapper with OpenStreetMap tiles. */
export function MapView({
  center, zoom = 14, markers = NO_MARKERS, trail, circle, fitToContent, interactive = true, onMove, onMapClick, recenterKey, className, style
}: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);
  const fitBoundsRef = useRef<L.LatLngBounds | null>(null);
  const userMoved = useRef(false);
  const cbs = useRef({ onMove, onMapClick });
  cbs.current = { onMove, onMapClick };

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, {
      center: [center.lat, center.lng], zoom, zoomControl: false, attributionControl: true,
      dragging: interactive, touchZoom: interactive, scrollWheelZoom: interactive, doubleClickZoom: interactive, boxZoom: false, keyboard: interactive
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(m);
    m.attributionControl.setPrefix(false);
    layer.current = L.layerGroup().addTo(m);
    m.on('moveend', () => {
      if (map.current !== m) return; // map already removed (screen closed mid-animation)
      const c = m.getCenter();
      cbs.current.onMove?.({ lat: c.lat, lng: c.lng });
    });
    m.on('click', (e: L.LeafletMouseEvent) => cbs.current.onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    // The container may still be sizing (sheet animations, tab switches).
    const ro = new ResizeObserver(() => {
      m.invalidateSize();
      // Re-fit while the user hasn't moved the map yet, so late sizing doesn't crop the content.
      if (fitBoundsRef.current && !userMoved.current) m.fitBounds(fitBoundsRef.current, { padding: [48, 48], maxZoom: 16, animate: false });
    });
    m.on('dragstart', () => (userMoved.current = true));
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.off();
      m.stop();
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstRecenter = useRef(true);
  useEffect(() => {
    if (firstRecenter.current) {
      firstRecenter.current = false;
      return;
    }
    if (map.current && recenterKey !== undefined) map.current.flyTo([center.lat, center.lng], Math.max(map.current.getZoom(), zoom), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterKey]);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (circle) {
      L.circle([circle.center.lat, circle.center.lng], {
        radius: circle.radiusKm * 1000, color: '#b4440b', weight: 1.5, fillColor: '#b4440b', fillOpacity: 0.08
      }).addTo(g);
    }
    if (trail && trail.length > 1) {
      L.polyline(trail.map((p) => [p.lat, p.lng] as [number, number]), { color: '#b4440b', weight: 3, dashArray: '2 8', lineCap: 'round' }).addTo(g);
    }
    for (const mk of markers) {
      const icon = L.divIcon({
        html: mk.html, className: '', iconSize: mk.size, iconAnchor: mk.anchor ?? [mk.size[0] / 2, mk.size[1]]
      });
      const marker = L.marker([mk.position.lat, mk.position.lng], { icon, title: mk.label, alt: mk.label, keyboard: !!mk.onClick, riseOnHover: true });
      if (mk.onClick) marker.on('click', mk.onClick);
      marker.addTo(g);
    }
    if (fitToContent && !fitted.current) {
      const pts = [...markers.map((x) => x.position), ...(trail ?? [])];
      if (pts.length > 1) {
        fitBoundsRef.current = L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number]));
        m.fitBounds(fitBoundsRef.current, { padding: [48, 48], maxZoom: 16 });
        fitted.current = true;
      } else if (pts.length === 1) {
        m.setView([pts[0].lat, pts[0].lng], 15);
        fitted.current = true;
      }
    }
  }, [markers, trail, circle, fitToContent]);

  return <div ref={el} className={'map ' + (className ?? '')} style={style} />;
}
