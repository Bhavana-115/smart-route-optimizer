import { useEffect, useState } from 'react';
import { api, inr } from '../api.js';
import { Kpi } from './Dashboard.jsx';

const Bars = ({ rows, unit }) => {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return rows.map((r) => <div key={r.l} style={{ marginBottom: 8 }}><div className="small">{r.l} - <b>{r.v}{unit}</b></div><div className="bar"><i style={{ width: (r.v / max) * 100 + '%' }} /></div></div>);
};

export default function Analytics() {
  const [a, setA] = useState(null);
  useEffect(() => { api('/analytics').then(setA); }, []);
  if (!a) return <p>Loading…</p>;
  const k = a.kpis, saved = k.baselineKm ? (((k.baselineKm - k.totalKm) / k.baselineKm) * 100).toFixed(1) : 0;
  return (
    <>
      <h1>Analytics</h1><p className="sub">KPIs and planned-vs-actual performance across all routes.</p>
      <div className="grid g4">
        <Kpi v={k.avgDeliveryMin + ' min'} l="Average delivery time (from route start)" /><Kpi v={k.onTimeRate + '%'} l="On-time delivery rate (±15 min of ETA)" />
        <Kpi v={inr(k.fuelCostPerDelivery)} l="Fuel cost per delivery" /><Kpi v={k.efficiencyScore + '/100'} l="Route efficiency score" />
        <Kpi v={k.utilization + '%'} l="Vehicle utilization rate" /><Kpi v={k.completionRate + '%'} l="Delivery completion rate" />
        <Kpi v={saved + '%'} l={`Distance saved vs. unoptimized (${k.baselineKm} → ${k.totalKm} km)`} /><Kpi v={k.co2Kg + ' kg'} l="Estimated CO₂ emissions" />
      </div>
      <div className="grid g2">
        <div className="card"><h2>Distance by vehicle</h2><Bars unit=" km" rows={a.byVehicle.map((v) => ({ l: v.name, v: v.km }))} /></div>
        <div className="card"><h2>Fuel cost by vehicle</h2><Bars unit="" rows={a.byVehicle.map((v) => ({ l: v.name, v: v.fuelCost }))} /></div>
      </div>
      <div className="card scroll"><h2>Planned vs actual</h2>
        {a.perRoute.length === 0 ? <p className="muted">No routes yet.</p> : <table><thead><tr><th>Route</th><th>Vehicle</th><th>Progress</th><th>Planned km</th><th>Unoptimized km</th><th>Planned time</th><th>Actual time</th><th>Fuel cost</th><th>Score</th></tr></thead><tbody>
          {a.perRoute.map((r) => <tr key={r.id}><td>{r.id}</td><td>{r.vehicleId}</td><td>{r.done}/{r.total}</td><td>{r.plannedKm}</td><td>{r.baselineKm}</td><td>{r.plannedMin} min</td><td>{r.actualMin == null ? 'in progress' : r.actualMin + ' min'}</td><td>{inr(r.fuelCost)}</td><td>{r.score}</td></tr>)}
        </tbody></table>}
      </div>
    </>
  );
}
