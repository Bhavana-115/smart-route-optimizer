import { useEffect, useState } from 'react';
import { api, hhmm, inr, nowMin } from '../api.js';
import MapView, { COLORS } from '../MapView.jsx';

function parseCSV(text) {
  const rows = []; let cur = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some((x) => x.trim())) rows.push(cur); cur = []; }
    else f += c;
  }
  cur.push(f); if (cur.some((x) => x.trim())) rows.push(cur);
  const [h, ...r] = rows; const keys = h.map((x) => x.trim());
  return r.map((row) => Object.fromEntries(keys.map((k, i) => [k, (row[i] || '').trim()])));
}
const blank = { customer: '', address: '', priority: 'standard', window: '09:00-18:00', weightKg: 5, lat: '', lng: '' };

export default function Planner() {
  const [dels, setDels] = useState([]), [vehicles, setVehicles] = useState([]), [depot, setDepot] = useState(null);
  const [selD, setSelD] = useState({}), [selV, setSelV] = useState({});
  const [objective, setObjective] = useState('balanced'), [traffic, setTraffic] = useState('normal'), [start, setStart] = useState(hhmm(nowMin()));
  const [f, setF] = useState(blank), [res, setRes] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [profile, setProfile] = useState([]);

  const load = async () => {
    const [d, v, c] = await Promise.all([api('/deliveries'), api('/vehicles'), api('/config')]);
    setDels(d); setVehicles(v); setDepot(c.depot);
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { api('/traffic/profile?mode=' + traffic).then(setProfile); }, [traffic]);

  const open = dels.filter((d) => ['unassigned', 'failed'].includes(d.status));
  const guard = async (fn) => { setErr(''); setMsg(''); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const addOne = () => guard(async () => { await api('/deliveries', { method: 'POST', body: f }); setF(blank); await load(); setMsg('Delivery added.'); });
  const upload = (e) => {
    const file = e.target.files[0]; if (!file) return;
    guard(async () => {
      const rows = parseCSV(await file.text());
      const r = await api('/deliveries/bulk', { method: 'POST', body: { rows } });
      await load(); setMsg(`${r.added} deliveries imported.` + (r.errors.length ? ' Issues: ' + r.errors.map((x) => `row ${x.row}: ${x.error}`).join('; ') : ''));
    }); e.target.value = '';
  };
  const optimize = () => guard(async () => {
    const [h, m] = start.split(':').map(Number);
    const r = await api('/plan', { method: 'POST', body: {
      deliveryIds: open.filter((d) => selD[d.id]).map((d) => d.id), vehicleIds: vehicles.filter((v) => selV[v.id]).map((v) => v.id),
      objective, traffic, startMin: h * 60 + m } });
    setRes(r); setSelD({}); await load();
  });
  const all = (on) => setSelD(Object.fromEntries(open.map((d) => [d.id, on])));
  if (!depot) return <p>Loading…</p>;

  return (
    <>
      <h1>Route Planner</h1><p className="sub">Add deliveries, choose vehicles, and generate traffic-, fuel- and priority-aware multi-stop routes.</p>
      {err && <div className="err">{err}</div>}{msg && <div className="msg">{msg}</div>}
      <div className="split">
        <div>
          <div className="card"><h2>1. Deliveries ({open.length} awaiting)</h2>
            <div className="row" style={{ marginBottom: 8 }}>
              <button className="sec sm" onClick={() => all(true)}>Select all</button><button className="sec sm" onClick={() => all(false)}>Clear</button>
              <div><label>Import deliveries from CSV</label><input type="file" accept=".csv" onChange={upload} /></div>
            </div>
            <p className="small muted">CSV columns: customer, address, priority, window, weightKg, lat, lng (lat/lng optional - address is geocoded if blank). Sample in <code>sample-data/deliveries.csv</code>.</p>
            <div style={{ maxHeight: 300, overflowY: 'auto' }}>
              {open.length === 0 && <p className="muted">No deliveries waiting. Add one below or reset demo data in Admin Panel.</p>}
              {open.map((d) => (
                <div className="pick" key={d.id}><input type="checkbox" checked={!!selD[d.id]} onChange={(e) => setSelD({ ...selD, [d.id]: e.target.checked })} />
                  <div className="grow"><b>{d.customer}</b> <span className={'badge ' + d.priority}>{d.priority}</span><br /><span className="small muted">{d.address} · {d.window} · {d.weightKg} kg</span></div></div>))}
            </div>
          </div>
          <div className="card"><h2>Add a delivery</h2>
            <div className="row"><div><label>Customer</label><input value={f.customer} onChange={set('customer')} /></div><div><label>Address</label><input value={f.address} onChange={set('address')} /></div></div>
            <div className="row" style={{ marginTop: 8 }}>
              <div><label>Priority</label><select value={f.priority} onChange={set('priority')}><option>standard</option><option>urgent</option></select></div>
              <div><label>Window</label><input value={f.window} onChange={set('window')} /></div><div><label>Weight kg</label><input type="number" value={f.weightKg} onChange={set('weightKg')} /></div>
              <div><label>Lat (optional)</label><input value={f.lat} onChange={set('lat')} /></div><div><label>Lng (optional)</label><input value={f.lng} onChange={set('lng')} /></div>
              <button disabled={busy} onClick={addOne}>Add</button></div>
          </div>
        </div>
        <div>
          <div className="card"><h2>2. Vehicles</h2>
            {vehicles.map((v) => <div className="pick" key={v.id}><input type="checkbox" checked={!!selV[v.id]} onChange={(e) => setSelV({ ...selV, [v.id]: e.target.checked })} />
              <div className="grow"><b>{v.name}</b><br /><span className="small muted">{v.type} · {v.fuelType} · {v.mileage} km/l · {v.capacityKg} kg · driver {v.driverId || 'none'}</span></div></div>)}
          </div>
          <div className="card"><h2>3. Constraints</h2>
            <div className="row">
              <div><label>Optimize for</label><select value={objective} onChange={(e) => setObjective(e.target.value)}><option value="balanced">Balanced</option><option value="fastest">Fastest</option><option value="fuel">Lowest fuel cost</option></select></div>
              <div><label>Traffic model</label><select value={traffic} onChange={(e) => setTraffic(e.target.value)}><option value="normal">Normal (time-of-day)</option><option value="heavy">Heavy</option><option value="off">Ignore traffic</option></select></div>
              <div><label>Start time</label><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            </div>
            <p className="small muted" style={{ margin: '10px 0 4px' }}>Simulated traffic multiplier by hour (red = rush hour):</p>
            <div className="hours">{profile.map((p) => <i key={p.hour} className={p.factor >= 1.5 ? 'hot' : ''} title={`${p.hour}:00 → ×${p.factor}`} style={{ height: (p.factor / 2) * 100 + '%' }} />)}</div>
            <div style={{ height: 12 }} />
            <button disabled={busy || !Object.values(selD).some(Boolean) || !Object.values(selV).some(Boolean)} onClick={optimize}>{busy ? 'Optimizing…' : '⚡ Optimize routes'}</button>
          </div>
        </div>
      </div>

      {res && (
        <>
          <div className="card"><h2>Result - {res.routes.length} route(s) in {res.computeMs} ms</h2>
            {res.unassigned.length > 0 && <div className="err">{res.unassigned.length} delivery(ies) exceed vehicle capacity: {res.unassigned.join(', ')}</div>}
            <h3>Objective comparison (all selected deliveries)</h3>
            <div className="scroll"><table><thead><tr><th>Objective</th><th>Distance</th><th>Fuel cost</th><th>Total time</th><th>Late minutes</th></tr></thead><tbody>
              {res.comparison.map((c) => <tr key={c.objective} style={c.objective === objective ? { fontWeight: 700 } : {}}><td>{c.objective}{c.objective === objective && ' ✓'}</td><td>{c.distanceKm} km</td><td>{inr(c.fuelCost)}</td><td>{c.durationMin} min</td><td>{c.lateMin}</td></tr>)}
            </tbody></table></div>
          </div>
          <div className="card"><MapView depot={depot} routes={res.routes} height={400} /></div>
          {res.routes.map((r, i) => (
            <div className="card" key={r.id}>
              <h2 style={{ color: COLORS[i % COLORS.length] }}>Route {r.id} · {vehicles.find((v) => v.id === r.vehicleId)?.name} · driver {r.driverId || 'unassigned'}</h2>
              <p className="small">{r.distanceKm} km (unoptimized {r.baselineKm} km, saved {r.savingsPct}%) · fuel {r.fuelL} L = {inr(r.fuelCost)} · {r.durationMin} min · traffic ×{r.trafficImpact} · load {r.utilization}% · score {r.efficiencyScore}/100 · CO₂ {r.co2Kg} kg</p>
              <div className="scroll"><table><thead><tr><th>#</th><th>Customer</th><th>Priority</th><th>Window</th><th>ETA</th><th>Leg</th><th>Traffic</th></tr></thead><tbody>
                {r.stops.map((s) => <tr key={s.deliveryId}><td>{s.seq}</td><td>{s.customer}<br /><span className="small muted">{s.address}</span></td><td><span className={'badge ' + s.priority}>{s.priority}</span></td><td>{s.window}</td><td>{hhmm(s.etaMin)}</td><td>{s.legKm} km / {s.legMin} min</td><td>×{s.traffic}</td></tr>)}
              </tbody></table></div>
            </div>))}
        </>
      )}
    </>
  );
}
