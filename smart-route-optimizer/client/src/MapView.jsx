import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];
const pin = (label, bg) => L.divIcon({
  className: '', iconSize: [26, 26], iconAnchor: [13, 13],
  html: `<div style="background:${bg};color:#fff;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:600 12px sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)">${label}</div>`,
});

// Leaflet + OpenStreetMap tiles; road geometry from the public OSRM router (straight lines if unavailable).
export default function MapView({ depot, routes = [], locations = [], height = 420 }) {
  const el = useRef(), map = useRef(), layer = useRef();
  useEffect(() => {
    map.current = L.map(el.current).setView([depot.lat, depot.lng], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => map.current.remove();
  }, []);
  useEffect(() => {
    let cancelled = false;
    layer.current.clearLayers();
    L.marker([depot.lat, depot.lng], { icon: pin('H', '#111827') }).bindTooltip('Depot: ' + depot.name).addTo(layer.current);
    const bounds = [[depot.lat, depot.lng]];
    routes.forEach((r, ri) => {
      const color = COLORS[ri % COLORS.length];
      const pts = [[depot.lat, depot.lng], ...r.stops.map((s) => [s.lat, s.lng]), [depot.lat, depot.lng]];
      const line = L.polyline(pts, { color, weight: 3, opacity: 0.55, dashArray: '6 6' }).addTo(layer.current);
      r.stops.forEach((s) => {
        const bg = s.status === 'completed' ? '#16a34a' : s.status === 'failed' ? '#6b7280' : s.priority === 'urgent' ? '#dc2626' : color;
        L.marker([s.lat, s.lng], { icon: pin(s.seq, bg) }).bindTooltip(`${s.seq}. ${s.customer} (${s.status})`).addTo(layer.current);
        bounds.push([s.lat, s.lng]);
      });
      const coords = pts.map((p) => p[1] + ',' + p[0]).join(';');
      fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`)
        .then((x) => x.json())
        .then((j) => {
          if (cancelled || !j.routes?.[0]) return;
          layer.current.removeLayer(line);
          L.geoJSON(j.routes[0].geometry, { style: { color, weight: 4, opacity: 0.85 } }).addTo(layer.current);
        }).catch(() => {});
    });
    (locations || []).forEach((loc) => {
      if (!Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng))) return;
      const point = [Number(loc.lat), Number(loc.lng)];
      L.marker(point, { icon: pin('D', '#0f766e') }).bindTooltip(`Driver: ${loc.driverName || loc.driverId} · ${loc.vehicleId || 'No vehicle'} · updated ${new Date(loc.updatedAt).toLocaleTimeString()}`).addTo(layer.current);
      bounds.push(point);
    });
    if (bounds.length > 1) map.current.fitBounds(bounds, { padding: [30, 30] });
    return () => { cancelled = true; };
  }, [routes, depot, locations]);
  return <div ref={el} style={{ height, borderRadius: 10 }} />;
}
