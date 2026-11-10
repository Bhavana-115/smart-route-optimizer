import { useEffect, useState } from 'react';
import { api, hhmm, nowMin, inr } from '../api.js';
import MapView from '../MapView.jsx';

export default function Monitor() {
  const [routes, setRoutes] = useState([]), [depot, setDepot] = useState(null), [locations, setLocations] = useState([]), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const load = () => Promise.all([api('/routes'), api('/config'), api('/locations')]).then(([r, c, l]) => { setRoutes(r); setDepot(c.depot); setLocations(l); });
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  async function disrupt(r, type) {
    setErr(''); setMsg('');
    const next = r.stops.find((s) => s.status === 'pending');
    if (!next) return setErr('This route has no pending stops.');
    try {
      const out = await api(`/routes/${r.id}/recalculate`, { method: 'POST', body: { nowMin: nowMin(), events: [{
        type, name: next.customer, lat: next.lat, lng: next.lng, radiusKm: 1.2, factor: type === 'closure' ? 4 : 2 }] } });
      setMsg(`Route ${r.id} re-sequenced after ${type}. Time vs. keeping old order: ${out.savedMin >= 0 ? out.savedMin + ' min saved' : -out.savedMin + ' min added'}.`); load();
    } catch (e) { setErr(e.message); }
  }
  if (!depot) return <p>Loading…</p>;
  return (
    <>
      <h1>Live Route Monitoring</h1><p className="sub">Updates every 5 seconds. Simulate congestion or a road closure to trigger dynamic re-optimization of the remaining stops.</p>
      {err && <div className="err">{err}</div>}{msg && <div className="msg">{msg}</div>}
      <div className="card"><p className="small muted">Teal D markers show the latest GPS position shared by drivers. Location freshness depends on driver device permission and connectivity.</p><MapView depot={depot} routes={routes.filter((r) => r.status !== 'completed')} locations={locations} height={380} /></div>
      <div className="card"><h2>Driver GPS locations</h2>{locations.length === 0 ? <p className="muted small">No driver GPS positions received yet. Ask drivers to sign in and allow location access.</p> : <div className="scroll"><table><thead><tr><th>Driver</th><th>Vehicle</th><th>Latitude</th><th>Longitude</th><th>Last update</th></tr></thead><tbody>{locations.map((l) => <tr key={l.driverId}><td>{l.driverName}</td><td>{l.vehicleId || '—'}</td><td>{Number(l.lat).toFixed(5)}</td><td>{Number(l.lng).toFixed(5)}</td><td>{new Date(l.updatedAt).toLocaleString()}</td></tr>)}</tbody></table></div>}</div>
      {routes.length === 0 && <div className="card muted">No routes yet - create one in Route Planner.</div>}
      {routes.slice().reverse().map((r) => {
        const done = r.stops.filter((s) => s.status !== 'pending').length, next = r.stops.find((s) => s.status === 'pending');
        return (
          <div className="card" key={r.id}>
            <div className="row"><div><h2>{r.id} · {r.vehicleId} · driver {r.driverId || '—'} <span className={'badge ' + r.status}>{r.status}</span></h2>
              <p className="small muted">Next: {next ? `${next.customer} (ETA ${hhmm(next.etaMin)})` : 'finished'} · {r.distanceKm} km · {inr(r.fuelCost)} · traffic ×{r.trafficImpact} · {r.issues.length} issue(s) reported</p></div>
              <div style={{ flex: '0 0 auto', display: 'flex', gap: 8 }}><button className="warn sm" disabled={!next} onClick={() => disrupt(r, 'congestion')}>Simulate congestion</button><button className="bad sm" disabled={!next} onClick={() => disrupt(r, 'closure')}>Simulate road closure</button></div></div>
            <div className="bar" style={{ margin: '8px 0' }}><i style={{ width: (done / r.stops.length) * 100 + '%' }} /></div>
            <p className="small">{done}/{r.stops.length} stops closed ({r.stops.filter((s) => s.status === 'failed').length} failed)</p>
            {r.issues.map((i, k) => <p key={k} className="small" style={{ color: '#b45309' }}>⚠ Driver issue ({hhmm(i.nowMin)}): {i.message}</p>)}
            {r.history.map((h, k) => <p key={k} className="small muted">🔁 {h.text}</p>)}
          </div>);
      })}
    </>
  );
}
