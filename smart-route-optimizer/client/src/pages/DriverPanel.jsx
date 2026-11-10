import { useEffect, useRef, useState } from 'react';
import { api, hhmm, nowMin } from '../api.js';
import MapView from '../MapView.jsx';

export default function DriverPanel() {
  const [routes, setRoutes] = useState([]), [depot, setDepot] = useState(null), [issue, setIssue] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [gpsState, setGpsState] = useState('Waiting for GPS permission');
  const lastGpsSent = useRef(0);
  const load = () => Promise.all([api('/routes'), api('/config')]).then(([r, c]) => { setRoutes(r); setDepot(c.depot); });
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!navigator.geolocation) { setGpsState('GPS is not supported by this browser'); return; }
    const watchId = navigator.geolocation.watchPosition(async (position) => {
      setGpsState('GPS active · accuracy ' + Math.round(position.coords.accuracy) + ' m');
      const now = Date.now(); if (now - lastGpsSent.current < 10000) return; lastGpsSent.current = now;
      try { await api('/driver/location', { method: 'POST', body: { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy, heading: position.coords.heading, speed: position.coords.speed } }); }
      catch (e) { setGpsState('Location upload failed: ' + e.message); }
    }, (error) => setGpsState('GPS unavailable: ' + error.message), { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);
  const guard = async (fn, ok) => { setErr(''); setMsg(''); try { await fn(); setMsg(ok || ''); await load(); } catch (e) { setErr(e.message); } };
  if (!depot) return <p>Loading…</p>;
  const active = routes.filter((r) => r.status !== 'completed'), finished = routes.filter((r) => r.status === 'completed');
  const mark = (r, s, status) => guard(() => api(`/routes/${r.id}/stops/${s.deliveryId}`, { method: 'PUT', body: { status, nowMin: nowMin() } }), `Stop ${s.seq} marked ${status}.`);
  return (
    <>
      <h1>My Deliveries</h1><p className="sub">Follow your route, navigate to each stop and update its status.</p>
      <div className="card"><b>Driver GPS sharing:</b> <span className="small muted">{gpsState}</span><p className="small muted">Allow location access and keep this page open during deliveries. GPS updates are sent approximately every 10 seconds over HTTPS.</p></div>
      {err && <div className="err">{err}</div>}{msg && <div className="msg">{msg}</div>}
      {active.length === 0 && <div className="card"><p className="muted">No active route assigned. Your fleet manager will assign one soon.</p></div>}
      {active.map((r) => {
        const next = r.stops.find((s) => s.status === 'pending'), done = r.stops.filter((s) => s.status !== 'pending').length;
        return (
          <div className="card" key={r.id}>
            <h2>Route {r.id} · {done}/{r.stops.length} stops · {r.distanceKm} km</h2>
            <div className="bar"><i style={{ width: (done / r.stops.length) * 100 + '%' }} /></div>
            {r.history?.length > 0 && <div className="err" style={{ marginTop: 10 }}>⚠ {r.history[r.history.length - 1].text}</div>}
            <div style={{ height: 12 }} /><MapView depot={depot} routes={[r]} height={300} />
            {next && <p style={{ marginTop: 12 }}>Next: <b>{next.customer}</b> · ETA {hhmm(next.etaMin)} · <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${next.lat},${next.lng}&travelmode=driving`}>🧭 Open turn-by-turn navigation</a></p>}
            <div className="scroll"><table><thead><tr><th>#</th><th>Customer</th><th>ETA</th><th>Status</th><th>Update</th></tr></thead><tbody>
              {r.stops.map((s) => <tr key={s.deliveryId}><td>{s.seq}</td><td>{s.customer} <span className={'badge ' + s.priority}>{s.priority}</span><br /><span className="small muted">{s.address} · {s.weightKg} kg</span></td><td>{hhmm(s.etaMin)}</td><td><span className={'badge ' + s.status}>{s.status}</span></td>
                <td><div className="row" style={{ flexWrap: 'nowrap' }}><button className="ok sm" disabled={s.status === 'completed'} onClick={() => mark(r, s, 'completed')}>Completed</button><button className="bad sm" disabled={s.status === 'failed'} onClick={() => mark(r, s, 'failed')}>Failed</button>{s.status !== 'pending' && <button className="sec sm" onClick={() => mark(r, s, 'pending')}>Undo</button>}</div></td></tr>)}
            </tbody></table></div>
            <h3 style={{ marginTop: 14 }}>Report an issue or delay</h3>
            <div className="row"><input value={issue} onChange={(e) => setIssue(e.target.value)} placeholder="e.g. Road blocked near Main Road, 20 min delay" />
              <button className="warn" style={{ flex: '0 0 auto' }} onClick={() => guard(async () => { await api(`/routes/${r.id}/issue`, { method: 'POST', body: { message: issue, nowMin: nowMin() } }); setIssue(''); }, 'Issue reported to your fleet manager.')}>Report</button></div>
            {r.issues.length > 0 && <ul className="small">{r.issues.map((i, k) => <li key={k}>{hhmm(i.nowMin)} - {i.message}</li>)}</ul>}
          </div>);
      })}
      {finished.length > 0 && <div className="card"><h2>Completed routes</h2>{finished.map((r) => <p key={r.id}>{r.id} - {r.stops.filter((s) => s.status === 'completed').length}/{r.stops.length} delivered</p>)}</div>}
    </>
  );
}
