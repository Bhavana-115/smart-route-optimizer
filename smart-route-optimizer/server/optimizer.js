// Route optimization engine: assignment (cheapest insertion) + 2-opt improvement,
// with a traffic-, fuel-, window- and priority-aware cost function.
const ROAD = 1.3;                                   // road-distance / straight-line factor
const SERVICE = { bike: 4, van: 6, truck: 10 };     // minutes spent at each stop
const SPEED = { bike: 28, van: 30, truck: 24 };     // free-flow urban km/h
const PRICE = { petrol: 105, diesel: 92 };          // INR per litre; updated from persisted admin settings
const CO2 = { petrol: 2.31, diesel: 2.68 };         // kg CO2 per litre
const WEIGHTS = {                                   // objective -> [time, fuel-cost]
  fastest: [1, 0.1], balanced: [0.6, 0.6], fuel: [0.1, 1.2],
};
const rad = (x) => (x * Math.PI) / 180;
const r2 = (x) => Math.round(x * 100) / 100;

function gc(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const road = (a, b) => gc(a, b) * ROAD;

function winEnd(w) {
  const m = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(w || '');
  return m ? +m[3] * 60 + +m[4] : null;
}

// Simulated time-of-day traffic profile (stand-in for a live traffic API).
function trafficFactor(minute, mode) {
  if (mode === 'off') return 1;
  const h = (minute / 60) % 24;
  let f = 1.1;
  if ((h >= 8 && h < 10.5) || (h >= 17 && h < 20.5)) f = 1.55;
  else if (h >= 12 && h < 14) f = 1.25;
  else if (h >= 22 || h < 6) f = 1.0;
  return mode === 'heavy' ? f * 1.3 : f;
}
function legFactor(a, b, t, mode, events) {
  let f = trafficFactor(t, mode);
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  for (const e of events || []) if (gc(mid, e) < e.radiusKm || gc(b, e) < e.radiusKm) f *= e.factor;
  return f;
}

function simulate(stops, v, o) {
  let pos = o.from, t = o.t0, km = 0, drive = 0, late = 0, urgent = 0, weighted = 0;
  const legs = [];
  for (const s of stops) {
    const d = road(pos, s), f = legFactor(pos, s, t, o.mode, o.events);
    const m = (d / SPEED[v.type]) * 60 * f;
    t += m; km += d; drive += m; weighted += d * f;
    if (s.windowEnd != null && t > s.windowEnd) late += t - s.windowEnd;
    if (s.priority === 'urgent') urgent += t - o.t0;
    legs.push({ km: d, min: m, f, arrive: t });
    t += SERVICE[v.type]; pos = s;
  }
  if (o.returnTo && stops.length) {
    const d = road(pos, o.returnTo), f = legFactor(pos, o.returnTo, t, o.mode, o.events);
    const m = (d / SPEED[v.type]) * 60 * f;
    t += m; km += d; drive += m; weighted += d * f;
  }
  const avgF = km ? weighted / km : 1;
  const fuel = (km / v.mileage) * (1 + 0.15 * (avgF - 1)); // stop-go traffic burns more fuel
  return { legs, km, drive, end: t, late, urgent, avgF, fuel };
}

function cost(sim, v, obj) {
  const [wt, wf] = WEIGHTS[obj] || WEIGHTS.balanced;
  return wt * sim.drive + wf * sim.fuel * PRICE[v.fuelType] + 3 * sim.late + 0.6 * sim.urgent;
}

function twoOpt(seq, v, o, obj) {
  let best = cost(simulate(seq, v, o), v, obj), improved = true, pass = 0;
  while (improved && pass++ < 8) {
    improved = false;
    for (let i = 0; i < seq.length - 1; i++) {
      for (let j = i + 1; j < seq.length; j++) {
        const cand = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
        const c = cost(simulate(cand, v, o), v, obj);
        if (c < best - 1e-6) { seq = cand; best = c; improved = true; }
      }
    }
  }
  return seq;
}

function toStop(d) {
  return { id: d.id, lat: d.lat, lng: d.lng, priority: d.priority, weight: d.weightKg, windowEnd: winEnd(d.window),
    customer: d.customer, address: d.address, window: d.window };
}

function buildRoute(v, seq, o, baselineSeq, obj) {
  const s = simulate(seq, v, o), base = simulate(baselineSeq, v, o);
  const load = seq.reduce((a, x) => a + x.weight, 0);
  const savingsPct = base.km ? Math.max(0, ((base.km - s.km) / base.km) * 100) : 0;
  const score = 70 + 0.6 * savingsPct - 0.2 * s.late - 20 * (s.avgF - 1);
  return {
    vehicleId: v.id, driverId: v.driverId || null, objective: obj, startMin: o.t0,
    stops: seq.map((x, i) => ({
      deliveryId: x.id, seq: i + 1, customer: x.customer, address: x.address, lat: x.lat, lng: x.lng,
      priority: x.priority, window: x.window, weightKg: x.weight, windowEnd: x.windowEnd,
      etaMin: Math.round(s.legs[i].arrive), legKm: r2(s.legs[i].km), legMin: Math.round(s.legs[i].min),
      traffic: r2(s.legs[i].f), status: 'pending',
    })),
    distanceKm: r2(s.km), fuelL: r2(s.fuel), fuelCost: Math.round(s.fuel * PRICE[v.fuelType]),
    durationMin: Math.round(s.end - o.t0), lateMin: Math.round(s.late), trafficImpact: r2(s.avgF),
    loadKg: load, utilization: Math.round((load / v.capacityKg) * 100), baselineKm: r2(base.km),
    savingsPct: r2(savingsPct), co2Kg: r2(s.fuel * CO2[v.fuelType]),
    efficiencyScore: Math.round(Math.max(0, Math.min(100, score))),
  };
}

function runPlan(stops, vehicles, o, obj) {
  const sorted = [...stops].sort((a, b) => (a.priority === 'urgent' ? 0 : 1) - (b.priority === 'urgent' ? 0 : 1) || b.weight - a.weight);
  const bins = vehicles.map((v) => ({ v, seq: [], load: 0 })), unassigned = [];
  for (const s of sorted) {
    let best = null;
    for (const b of bins) {
      if (b.load + s.weight > b.v.capacityKg) continue;
      const base = cost(simulate(b.seq, b.v, o), b.v, obj);
      for (let i = 0; i <= b.seq.length; i++) {
        const trial = [...b.seq.slice(0, i), s, ...b.seq.slice(i)];
        const c = cost(simulate(trial, b.v, o), b.v, obj) - base + b.seq.length * 1.5; // small balancing term
        if (!best || c < best.c) best = { c, b, i };
      }
    }
    if (!best) { unassigned.push(s.id); continue; }
    best.b.seq.splice(best.i, 0, s); best.b.load += s.weight;
  }
  const routes = bins.filter((b) => b.seq.length).map((b) => {
    const seq = twoOpt(b.seq, b.v, o, obj);
    return buildRoute(b.v, seq, o, stops.filter((x) => b.seq.includes(x)), obj);
  });
  return { routes, unassigned };
}

const totals = (routes) => ({
  distanceKm: r2(routes.reduce((a, r) => a + r.distanceKm, 0)),
  fuelCost: routes.reduce((a, r) => a + r.fuelCost, 0),
  durationMin: routes.reduce((a, r) => a + r.durationMin, 0),
  lateMin: routes.reduce((a, r) => a + r.lateMin, 0),
});

function planRoutes({ deliveries, vehicles, depot, objective = 'balanced', traffic = 'normal', startMin = 540, events = [] }) {
  const stops = deliveries.map(toStop);
  const o = { from: depot, t0: startMin, mode: traffic, events, returnTo: depot };
  const main = runPlan(stops, vehicles, o, objective);
  const comparison = Object.keys(WEIGHTS).map((obj) => ({
    objective: obj, ...totals((obj === objective ? main : runPlan(stops, vehicles, o, obj)).routes),
  }));
  return { ...main, comparison };
}

// Dynamic recalculation: keep finished stops, re-sequence what is left under new conditions.
function replan(route, { vehicle, depot, events, nowMin, objective, traffic }) {
  const done = route.stops.filter((s) => s.status !== 'pending');
  const pending = route.stops.filter((s) => s.status === 'pending');
  if (!pending.length) return { route, savedMin: 0 };
  const lastDone = done[done.length - 1];
  const from = lastDone ? { lat: lastDone.lat, lng: lastDone.lng } : depot;
  const t0 = Math.max(nowMin ?? route.startMin, lastDone?.completedMin ?? 0);
  const o = { from, t0, mode: traffic, events, returnTo: depot };
  const seq = pending.map((s) => ({ ...s, id: s.deliveryId, weight: s.weightKg }));
  const before = simulate(seq, vehicle, o);
  const opt = twoOpt(seq, vehicle, o, objective);
  const best = cost(simulate(opt, vehicle, o), vehicle, objective) < cost(before, vehicle, objective) ? opt : seq;
  const sim = simulate(best, vehicle, o);
  const newStops = best.map((x, i) => ({
    ...pending.find((p) => p.deliveryId === x.id),
    seq: done.length + i + 1, etaMin: Math.round(sim.legs[i].arrive), legKm: r2(sim.legs[i].km),
    legMin: Math.round(sim.legs[i].min), traffic: r2(sim.legs[i].f),
  }));
  const doneKm = done.reduce((a, s) => a + s.legKm, 0);
  const km = doneKm + sim.km, fuel = doneKm / vehicle.mileage + sim.fuel;
  return {
    savedMin: Math.round(before.end - sim.end),
    route: { ...route, stops: [...done, ...newStops], distanceKm: r2(km), fuelL: r2(fuel),
      fuelCost: Math.round(fuel * PRICE[vehicle.fuelType]), durationMin: Math.round(sim.end - route.startMin),
      trafficImpact: r2(sim.avgF), co2Kg: r2(fuel * CO2[vehicle.fuelType]) },
  };
}

function setFuelPrices(prices = {}) {
  for (const type of ['petrol', 'diesel']) {
    const value = Number(prices[type]);
    if (Number.isFinite(value) && value > 0) PRICE[type] = value;
  }
}

module.exports = { planRoutes, replan, trafficFactor, simulate, PRICE, CO2, ROAD, setFuelPrices };
