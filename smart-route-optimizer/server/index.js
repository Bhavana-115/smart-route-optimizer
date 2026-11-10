require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const store = require('./db');
const { planRoutes, replan, trafficFactor, setFuelPrices } = require('./optimizer');

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be configured in production.');
}
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---------- auth ----------
const auth = (roles) => (req, res, next) => {
  try {
    req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET);
  } catch { return res.status(401).json({ error: 'Please sign in again' }); }
  if (roles && !roles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed for your role' });
  next();
};
const admin = auth(['admin']), any = auth();
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => res.status(400).json({ error: e.message }));
const D = () => store.db;
const fail = (m) => { throw new Error(m); };

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const u = D().users.find((x) => x.email === String(email || '').toLowerCase().trim());
  if (!u || !bcrypt.compareSync(String(password || ''), u.hash)) return res.status(401).json({ error: 'Invalid email or password' });
  const user = { id: u.id, name: u.name, email: u.email, role: u.role, driverId: u.driverId };
  res.json({ token: jwt.sign(user, SECRET, { expiresIn: '12h' }), user });
});
app.get('/api/me', any, (req, res) => res.json(req.user));
app.get('/api/config', any, (req, res) => res.json({ depot: store.DEPOT, fuelPrices: D().fuelPrices }));

// ---------- driver GPS locations ----------
app.post('/api/driver/location', auth(['driver']), wrap((req, res) => {
  const lat = Number(req.body.lat), lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) fail('Valid GPS latitude and longitude are required');
  const driver = D().drivers.find((d) => d.id === req.user.driverId) || fail('Driver profile not found');
  const location = { driverId: driver.id, driverName: driver.name, vehicleId: driver.vehicleId || null, lat, lng, accuracy: Number(req.body.accuracy) || null, heading: Number.isFinite(Number(req.body.heading)) ? Number(req.body.heading) : null, speed: Number.isFinite(Number(req.body.speed)) ? Number(req.body.speed) : null, updatedAt: new Date().toISOString() };
  D().driverLocations = D().driverLocations.filter((x) => x.driverId !== driver.id);
  D().driverLocations.push(location); store.save(); res.json({ ok: true, location });
}));
app.get('/api/locations', admin, (req, res) => res.json(D().driverLocations || []));

// ---------- fuel price settings ----------
app.put('/api/settings/fuel-prices', admin, wrap((req, res) => {
  const petrol = Number(req.body.petrol), diesel = Number(req.body.diesel);
  if (!Number.isFinite(petrol) || petrol <= 0 || !Number.isFinite(diesel) || diesel <= 0) fail('Petrol and diesel prices must be positive numbers');
  D().fuelPrices = { petrol, diesel }; setFuelPrices(D().fuelPrices); store.save();
  res.json({ fuelPrices: D().fuelPrices });
}));

// ---------- vehicles ----------
const syncDrivers = () => {
  D().drivers.forEach((d) => { d.vehicleId = D().vehicles.find((v) => v.driverId === d.id)?.id || null; });
  store.save();
};
app.get('/api/vehicles', any, (req, res) => res.json(D().vehicles));
app.post('/api/vehicles', admin, wrap((req, res) => {
  const b = req.body, v = {
    id: store.uid('V'), name: String(b.name || '').trim(), type: b.type, fuelType: b.fuelType,
    mileage: +b.mileage, capacityKg: +b.capacityKg, driverId: b.driverId || null,
  };
  if (!v.name || !['bike', 'van', 'truck'].includes(v.type) || !['petrol', 'diesel'].includes(v.fuelType)) fail('Name, type and fuel type are required');
  if (!(v.mileage > 0) || !(v.capacityKg > 0)) fail('Mileage and capacity must be positive numbers');
  D().vehicles.push(v); syncDrivers(); res.status(201).json(v);
}));
app.put('/api/vehicles/:id', admin, wrap((req, res) => {
  const v = D().vehicles.find((x) => x.id === req.params.id) || fail('Vehicle not found');
  ['name', 'type', 'fuelType', 'driverId'].forEach((k) => k in req.body && (v[k] = req.body[k] || null));
  ['mileage', 'capacityKg'].forEach((k) => k in req.body && (v[k] = +req.body[k]));
  syncDrivers(); res.json(v);
}));
app.delete('/api/vehicles/:id', admin, (req, res) => {
  D().vehicles = D().vehicles.filter((x) => x.id !== req.params.id); syncDrivers(); res.json({ ok: true });
});

// ---------- drivers ----------
function driverStats(id) {
  const stops = D().routes.filter((r) => r.driverId === id).flatMap((r) => r.stops);
  const done = stops.filter((s) => s.status === 'completed'), failed = stops.filter((s) => s.status === 'failed');
  const onTime = done.filter((s) => s.completedMin <= s.etaMin + 15).length;
  return { completed: done.length, failed: failed.length, onTimeRate: done.length ? Math.round((onTime / done.length) * 100) : null };
}
app.get('/api/drivers', admin, (req, res) => res.json(D().drivers.map((d) => ({
  ...d, email: D().users.find((u) => u.driverId === d.id)?.email, metrics: driverStats(d.id),
}))));
app.post('/api/drivers', admin, wrap((req, res) => {
  const { name, phone, email, password } = req.body;
  if (!name || !email || !password) fail('Name, email and password are required');
  if (String(password).length < 6) fail('Password must be at least 6 characters');
  if (D().users.some((u) => u.email === email.toLowerCase())) fail('Email already in use');
  const d = { id: store.uid('D'), name, phone: phone || '', vehicleId: null };
  D().drivers.push(d);
  D().users.push({ id: store.uid('U'), name, email: email.toLowerCase(), hash: bcrypt.hashSync(password, 8), role: 'driver', driverId: d.id });
  store.save(); res.status(201).json(d);
}));
app.delete('/api/drivers/:id', admin, (req, res) => {
  D().drivers = D().drivers.filter((d) => d.id !== req.params.id);
  D().users = D().users.filter((u) => u.driverId !== req.params.id);
  D().vehicles.forEach((v) => { if (v.driverId === req.params.id) v.driverId = null; });
  syncDrivers(); res.json({ ok: true });
});

// ---------- deliveries ----------
async function geocode(q) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=' + encodeURIComponent(q), {
    headers: { 'User-Agent': 'smart-route-optimizer/1.0' },
  });
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon } : null;
}
async function makeDelivery(b) {
  const d = {
    id: store.uid('DL'), customer: String(b.customer || '').trim(), address: String(b.address || '').trim(),
    priority: b.priority === 'urgent' ? 'urgent' : 'standard', window: b.window || '09:00-18:00',
    weightKg: +b.weightKg || 1, lat: parseFloat(b.lat), lng: parseFloat(b.lng), status: 'unassigned', routeId: null,
  };
  if (!d.customer || !d.address) throw new Error('Customer and address are required');
  if (!/^\d{1,2}:\d{2}-\d{1,2}:\d{2}$/.test(d.window)) throw new Error('Time window must look like 09:00-12:00');
  if (Number.isNaN(d.lat) || Number.isNaN(d.lng)) {
    const g = await geocode(d.address);
    if (!g) throw new Error(`Could not locate "${d.address}" - add lat/lng`);
    Object.assign(d, g);
  }
  return d;
}
app.get('/api/deliveries', any, (req, res) => res.json(D().deliveries));
app.post('/api/deliveries', admin, wrap(async (req, res) => {
  const d = await makeDelivery(req.body); D().deliveries.push(d); store.save(); res.status(201).json(d);
}));
app.post('/api/deliveries/bulk', admin, wrap(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 200) : fail('rows required');
  const added = [], errors = [];
  let geocodes = 0;
  for (let i = 0; i < rows.length; i++) {
    try {
      const needsGeo = Number.isNaN(parseFloat(rows[i].lat)) || Number.isNaN(parseFloat(rows[i].lng));
      if (needsGeo) { if (++geocodes > 25) throw new Error('Too many rows without lat/lng (max 25 geocoded per upload)'); if (geocodes > 1) await new Promise((r) => setTimeout(r, 1100)); }
      const d = await makeDelivery(rows[i]); D().deliveries.push(d); added.push(d);
    } catch (e) { errors.push({ row: i + 2, error: e.message }); }
  }
  store.save(); res.json({ added: added.length, errors });
}));
app.delete('/api/deliveries/:id', admin, (req, res) => {
  D().deliveries = D().deliveries.filter((d) => d.id !== req.params.id); store.save(); res.json({ ok: true });
});

// ---------- planning ----------
app.get('/api/traffic/profile', any, (req, res) => {
  const mode = req.query.mode || 'normal';
  res.json(Array.from({ length: 24 }, (_, h) => ({ hour: h, factor: +trafficFactor(h * 60, mode).toFixed(2) })));
});

app.post('/api/plan', admin, wrap((req, res) => {
  const { deliveryIds = [], vehicleIds = [], objective = 'balanced', traffic = 'normal', startMin = 540, events = [] } = req.body;
  const deliveries = D().deliveries.filter((d) => deliveryIds.includes(d.id) && ['unassigned', 'failed'].includes(d.status));
  const vehicles = D().vehicles.filter((v) => vehicleIds.includes(v.id));
  if (!deliveries.length) fail('Select at least one unassigned delivery');
  if (!vehicles.length) fail('Select at least one vehicle');
  const t0 = Date.now();
  const result = planRoutes({ deliveries, vehicles, depot: store.DEPOT, objective, traffic, startMin: +startMin, events });
  const batch = { id: store.uid('B'), name: `Batch ${D().batches.length + 1}`, createdAt: new Date().toISOString(), objective, traffic };
  D().batches.push(batch);
  const routes = result.routes.map((r) => {
    const route = { ...r, id: store.uid('R'), batchId: batch.id, status: 'planned', traffic, events, issues: [], history: [] };
    route.stops.forEach((s) => {
      const d = D().deliveries.find((x) => x.id === s.deliveryId); d.status = 'assigned'; d.routeId = route.id;
    });
    D().routes.push(route); return route;
  });
  store.save();
  res.json({ batch, routes, unassigned: result.unassigned, comparison: result.comparison, computeMs: Date.now() - t0 });
}));

// ---------- routes ----------
const visible = (u) => (r) => u.role === 'admin' || r.driverId === u.driverId;
const canSee = (req, r) => visible(req.user)(r);
app.get('/api/routes', any, (req, res) => res.json(D().routes.filter(visible(req.user))));
app.get('/api/routes/:id', any, wrap((req, res) => {
  const r = D().routes.find((x) => x.id === req.params.id);
  if (!r || !canSee(req, r)) fail('Route not found'); res.json(r);
}));
app.delete('/api/routes/:id', admin, (req, res) => {
  const r = D().routes.find((x) => x.id === req.params.id);
  if (r) r.stops.forEach((s) => { const d = D().deliveries.find((x) => x.id === s.deliveryId); if (d && d.status !== 'completed') { d.status = 'unassigned'; d.routeId = null; } });
  D().routes = D().routes.filter((x) => x.id !== req.params.id); store.save(); res.json({ ok: true });
});

app.put('/api/routes/:id/stops/:did', any, wrap((req, res) => {
  const r = D().routes.find((x) => x.id === req.params.id);
  if (!r || !canSee(req, r)) fail('Route not found');
  const s = r.stops.find((x) => x.deliveryId === req.params.did) || fail('Stop not found');
  const { status, nowMin, note } = req.body;
  if (!['pending', 'completed', 'failed'].includes(status)) fail('Invalid status');
  s.status = status; s.completedMin = status === 'pending' ? null : +nowMin || s.etaMin; if (note) s.note = note;
  const d = D().deliveries.find((x) => x.id === s.deliveryId);
  if (d) d.status = status === 'pending' ? 'assigned' : status;
  const open = r.stops.filter((x) => x.status === 'pending').length;
  r.status = open === r.stops.length ? 'planned' : open === 0 ? 'completed' : 'in_progress';
  store.save(); res.json(r);
}));

app.post('/api/routes/:id/issue', any, wrap((req, res) => {
  const r = D().routes.find((x) => x.id === req.params.id);
  if (!r || !canSee(req, r)) fail('Route not found');
  if (!String(req.body.message || '').trim()) fail('Describe the issue');
  r.issues.push({ message: req.body.message.trim(), by: req.user.name, nowMin: +req.body.nowMin || null, at: new Date().toISOString() });
  store.save(); res.json(r);
}));

// Dynamic recalculation after congestion / road closure
app.post('/api/routes/:id/recalculate', admin, wrap((req, res) => {
  const r = D().routes.find((x) => x.id === req.params.id) || fail('Route not found');
  const events = [...(r.events || []), ...(req.body.events || [])];
  const vehicle = D().vehicles.find((v) => v.id === r.vehicleId) || fail('Vehicle missing');
  const out = replan(r, { vehicle, depot: store.DEPOT, events, nowMin: req.body.nowMin, objective: r.objective, traffic: r.traffic });
  Object.assign(r, out.route, { events, status: r.status });
  (req.body.events || []).forEach((e) => r.history.push({ at: new Date().toISOString(), text: `${e.type === 'closure' ? 'Road closure' : 'Congestion'} near ${e.name || 'stop'} - route re-sequenced (${out.savedMin} min vs. keeping old order)` }));
  store.save(); res.json({ route: r, savedMin: out.savedMin });
}));

// ---------- analytics ----------
app.get('/api/analytics', admin, (req, res) => {
  const routes = D().routes, stops = routes.flatMap((r) => r.stops.map((s) => ({ ...s, startMin: r.startMin })));
  const done = stops.filter((s) => s.status === 'completed'), failed = stops.filter((s) => s.status === 'failed');
  const closed = done.length + failed.length, sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
  const avg = (a, f) => (a.length ? sum(a, f) / a.length : 0);
  const kpis = {
    totalRoutes: routes.length, totalStops: stops.length, completed: done.length, failed: failed.length,
    avgDeliveryMin: Math.round(avg(done, (s) => s.completedMin - s.startMin)),
    onTimeRate: done.length ? Math.round((done.filter((s) => s.completedMin <= s.etaMin + 15).length / done.length) * 100) : 0,
    completionRate: closed ? Math.round((done.length / closed) * 100) : 0,
    fuelCostPerDelivery: stops.length ? Math.round(sum(routes, (r) => r.fuelCost) / stops.length) : 0,
    efficiencyScore: Math.round(avg(routes, (r) => r.efficiencyScore)),
    utilization: Math.round(avg(routes, (r) => r.utilization)),
    totalKm: +sum(routes, (r) => r.distanceKm).toFixed(1), baselineKm: +sum(routes, (r) => r.baselineKm).toFixed(1),
    fuelCost: sum(routes, (r) => r.fuelCost), co2Kg: +sum(routes, (r) => r.co2Kg).toFixed(1),
  };
  const perRoute = routes.map((r) => {
    const fin = r.stops.filter((s) => s.completedMin != null);
    return { id: r.id, vehicleId: r.vehicleId, status: r.status, plannedKm: r.distanceKm, baselineKm: r.baselineKm,
      plannedMin: r.durationMin, actualMin: fin.length === r.stops.length ? Math.max(...fin.map((s) => s.completedMin)) - r.startMin : null,
      fuelCost: r.fuelCost, score: r.efficiencyScore, done: fin.length, total: r.stops.length };
  });
  const byVehicle = D().vehicles.map((v) => {
    const rs = routes.filter((r) => r.vehicleId === v.id);
    return { id: v.id, name: v.name, km: +sum(rs, (r) => r.distanceKm).toFixed(1), fuelCost: sum(rs, (r) => r.fuelCost), utilization: Math.round(avg(rs, (r) => r.utilization)) };
  });
  res.json({ kpis, perRoute, byVehicle });
});

app.post('/api/admin/reset', admin, (req, res) => { store.reset(); setFuelPrices(store.DEFAULT_FUEL_PRICES); res.json({ ok: true }); });
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// ---------- serve React build ----------
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
const PORT = process.env.PORT || 5000;
if (require.main === module) {
  store.init().then(() => {
    setFuelPrices(D().fuelPrices);
    app.listen(PORT, () => console.log(`Route optimizer running on :${PORT}`));
  }).catch((error) => {
    console.error('Database initialization failed:', error);
    process.exit(1);
  });
}
module.exports = app;
