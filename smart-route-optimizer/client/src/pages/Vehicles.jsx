import { useEffect, useState } from 'react';
import { api } from '../api.js';

const blank = { name: '', type: 'van', fuelType: 'diesel', mileage: 15, capacityKg: 500, driverId: '' };
export default function Vehicles() {
  const [vs, setVs] = useState([]), [ds, setDs] = useState([]), [f, setF] = useState(blank), [err, setErr] = useState('');
  const load = () => Promise.all([api('/vehicles'), api('/drivers')]).then(([v, d]) => { setVs(v); setDs(d); });
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const run = async (fn) => { setErr(''); try { await fn(); await load(); } catch (e) { setErr(e.message); } };
  return (
    <>
      <h1>Vehicle Management</h1><p className="sub">Fleet vehicles, fuel type, mileage, capacity and assigned drivers.</p>
      {err && <div className="err">{err}</div>}
      <div className="card"><h2>Add vehicle</h2>
        <div className="row">
          <div><label>Name</label><input value={f.name} onChange={set('name')} placeholder="e.g. Tata Ace" /></div>
          <div><label>Type</label><select value={f.type} onChange={set('type')}><option value="bike">Bike</option><option value="van">Van</option><option value="truck">Truck</option></select></div>
          <div><label>Fuel</label><select value={f.fuelType} onChange={set('fuelType')}><option>diesel</option><option>petrol</option></select></div>
          <div><label>Mileage (km/l)</label><input type="number" value={f.mileage} onChange={set('mileage')} /></div>
          <div><label>Capacity (kg)</label><input type="number" value={f.capacityKg} onChange={set('capacityKg')} /></div>
          <div><label>Driver</label><select value={f.driverId} onChange={set('driverId')}><option value="">Unassigned</option>{ds.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          <button onClick={() => run(async () => { await api('/vehicles', { method: 'POST', body: f }); setF(blank); })}>Add</button>
        </div>
      </div>
      <div className="card scroll"><table><thead><tr><th>ID</th><th>Vehicle</th><th>Type</th><th>Fuel</th><th>km/l</th><th>Capacity</th><th>Driver</th><th /></tr></thead><tbody>
        {vs.map((v) => (
          <tr key={v.id}><td>{v.id}</td><td>{v.name}</td><td>{v.type}</td><td>{v.fuelType}</td><td>{v.mileage}</td><td>{v.capacityKg} kg</td>
            <td><select value={v.driverId || ''} onChange={(e) => run(() => api('/vehicles/' + v.id, { method: 'PUT', body: { driverId: e.target.value } }))}>
              <option value="">Unassigned</option>{ds.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></td>
            <td><button className="bad sm" onClick={() => confirm('Delete ' + v.name + '?') && run(() => api('/vehicles/' + v.id, { method: 'DELETE' }))}>Delete</button></td></tr>))}
      </tbody></table></div>
    </>
  );
}
