import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, inr } from '../api.js';
import MapView from '../MapView.jsx';

export const Kpi = ({ v, l }) => <div className="card kpi"><div className="v">{v}</div><div className="l">{l}</div></div>;

export default function Dashboard() {
  const [a, setA] = useState(null), [routes, setRoutes] = useState([]), [dels, setDels] = useState([]), [depot, setDepot] = useState(null);
  useEffect(() => {
    Promise.all([api('/analytics'), api('/routes'), api('/deliveries'), api('/config')]).then(([an, r, d, c]) => { setA(an); setRoutes(r); setDels(d); setDepot(c.depot); });
  }, []);
  if (!a || !depot) return <p>Loading…</p>;
  const k = a.kpis, pending = dels.filter((d) => d.status === 'unassigned').length;
  return (
    <>
      <h1>Fleet Dashboard</h1><p className="sub">Overview of today's deliveries, fuel and routes.</p>
      <div className="grid g4">
        <Kpi v={pending} l="Deliveries awaiting planning" /><Kpi v={k.totalRoutes} l="Active / planned routes" />
        <Kpi v={k.completionRate + '%'} l="Delivery completion rate" /><Kpi v={inr(k.fuelCostPerDelivery)} l="Fuel cost per delivery" />
      </div>
      <div className="grid g4">
        <Kpi v={k.efficiencyScore} l="Avg route efficiency score" /><Kpi v={k.utilization + '%'} l="Vehicle utilization" />
        <Kpi v={k.onTimeRate + '%'} l="On-time delivery rate" /><Kpi v={(k.baselineKm - k.totalKm).toFixed(1) + ' km'} l="Distance saved vs. unoptimized" />
      </div>
      <div className="card"><h2>Route map</h2><MapView depot={depot} routes={routes} height={380} /></div>
      <div className="card">
        <h2>Recent routes</h2>
        {routes.length === 0 ? <p className="muted">No routes yet. <Link to="/planner">Plan your first batch →</Link></p> : (
          <div className="scroll"><table><thead><tr><th>Route</th><th>Vehicle</th><th>Stops</th><th>Distance</th><th>Fuel cost</th><th>Status</th></tr></thead><tbody>
            {routes.slice(-6).reverse().map((r) => <tr key={r.id}><td>{r.id}</td><td>{r.vehicleId}</td><td>{r.stops.length}</td><td>{r.distanceKm} km</td><td>{inr(r.fuelCost)}</td><td><span className={'badge ' + r.status}>{r.status}</span></td></tr>)}
          </tbody></table></div>)}
      </div>
    </>
  );
}
