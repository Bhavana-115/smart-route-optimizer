import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function AdminPanel() {
  const [ds, setDs] = useState([]), [f, setF] = useState({ name: '', phone: '', email: '', password: '' }), [prices, setPrices] = useState({ petrol: 105, diesel: 92 }), [err, setErr] = useState(''), [msg, setMsg] = useState('');
  const load = () => Promise.all([api('/drivers'), api('/config')]).then(([drivers, config]) => { setDs(drivers); setPrices(config.fuelPrices || { petrol: 105, diesel: 92 }); });
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const run = async (fn, ok) => { setErr(''); setMsg(''); try { await fn(); setMsg(ok || ''); await load(); } catch (e) { setErr(e.message); } };
  return (
    <>
      <h1>Admin Panel</h1><p className="sub">Manage driver accounts and performance. Drivers sign in with the credentials you create here.</p>
      {err && <div className="err">{err}</div>}{msg && <div className="msg">{msg}</div>}
      <div className="card"><h2>Add driver</h2>
        <div className="row">
          <div><label>Name</label><input value={f.name} onChange={set('name')} /></div>
          <div><label>Phone</label><input value={f.phone} onChange={set('phone')} /></div>
          <div><label>Login email</label><input type="email" value={f.email} onChange={set('email')} /></div>
          <div><label>Password</label><input type="password" value={f.password} onChange={set('password')} /></div>
          <button onClick={() => run(async () => { await api('/drivers', { method: 'POST', body: f }); setF({ name: '', phone: '', email: '', password: '' }); }, 'Driver added. Assign a vehicle on the Vehicles page.')}>Add</button>
        </div>
      </div>
      <div className="card scroll"><h2>Drivers</h2><table><thead><tr><th>Driver</th><th>Contact</th><th>Login</th><th>Vehicle</th><th>Completed</th><th>Failed</th><th>On-time</th><th /></tr></thead><tbody>
        {ds.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.phone}</td><td>{d.email}</td><td>{d.vehicleId || '—'}</td><td>{d.metrics.completed}</td><td>{d.metrics.failed}</td><td>{d.metrics.onTimeRate == null ? '—' : d.metrics.onTimeRate + '%'}</td>
          <td><button className="bad sm" onClick={() => confirm('Remove ' + d.name + '?') && run(() => api('/drivers/' + d.id, { method: 'DELETE' }))}>Remove</button></td></tr>)}
      </tbody></table></div>
      <div className="card"><h2>Fuel price settings</h2><p className="small muted">Update the estimated fuel price used by the route optimizer. Values are in Indian rupees per litre.</p><div className="row"><div><label>Petrol (₹/L)</label><input type="number" min="1" step="0.01" value={prices.petrol} onChange={(e) => setPrices({ ...prices, petrol: e.target.value })} /></div><div><label>Diesel (₹/L)</label><input type="number" min="1" step="0.01" value={prices.diesel} onChange={(e) => setPrices({ ...prices, diesel: e.target.value })} /></div><button onClick={() => run(() => api('/settings/fuel-prices', { method: 'PUT', body: { petrol: Number(prices.petrol), diesel: Number(prices.diesel) } }), 'Fuel prices updated.')}>Save fuel prices</button></div></div>
      <div className="card"><h2>Demo data</h2><p className="muted">Restore the seeded Kakinada deliveries, vehicles and drivers (clears all routes).</p>
        <button className="warn" onClick={() => confirm('Reset all data?') && run(() => api('/admin/reset', { method: 'POST' }), 'Demo data restored.')}>Reset demo data</button></div>
    </>
  );
}
