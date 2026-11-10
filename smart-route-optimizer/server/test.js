// Dependency-free tests for the optimization engine: node server/test.js
const assert = require('assert');
const { planRoutes, replan, trafficFactor } = require('./optimizer');
const depot = { lat: 16.9604, lng: 82.2436 };
const vehicles = [
  { id: 'V1', type: 'bike', fuelType: 'petrol', mileage: 45, capacityKg: 25, driverId: 'D1' },
  { id: 'V2', type: 'van', fuelType: 'diesel', mileage: 18, capacityKg: 750, driverId: 'D2' },
];
const mk = (id, lat, lng, priority = 'standard', w = 5, window = '09:00-18:00') =>
  ({ id, customer: id, address: id, lat, lng, priority, weightKg: w, window });
const deliveries = [
  mk('A', 16.9430, 82.2345), mk('B', 16.9840, 82.2500, 'urgent', 3, '09:00-10:00'), mk('C', 16.9490, 82.2380),
  mk('D', 16.9680, 82.2380, 'standard', 200), mk('E', 16.9440, 82.2720), mk('F', 16.9850, 82.2580), mk('G', 16.9560, 82.2450),
];
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ok -', name); };

const res = planRoutes({ deliveries, vehicles, depot, objective: 'balanced', traffic: 'normal', startMin: 540 });
ok('every delivery assigned exactly once', () => {
  const ids = res.routes.flatMap((r) => r.stops.map((s) => s.deliveryId)).sort();
  assert.deepStrictEqual(ids, deliveries.map((d) => d.id).sort()); assert.strictEqual(res.unassigned.length, 0);
});
ok('capacity respected (200 kg parcel goes to the van)', () => {
  const van = res.routes.find((r) => r.vehicleId === 'V2'); assert.ok(van.stops.some((s) => s.deliveryId === 'D'));
  res.routes.forEach((r) => assert.ok(r.utilization <= 100));
});
ok('optimized distance <= unoptimized baseline', () => res.routes.forEach((r) => assert.ok(r.distanceKm <= r.baselineKm + 0.01)));
ok('urgent stop is visited early on its route', () => {
  const r = res.routes.find((x) => x.stops.some((s) => s.deliveryId === 'B'));
  assert.ok(r.stops.findIndex((s) => s.deliveryId === 'B') <= 1);
});
ok('ETAs strictly increase along each route', () => res.routes.forEach((r) => r.stops.forEach((s, i) => i && assert.ok(s.etaMin > r.stops[i - 1].etaMin))));
ok('rush hour is slower than night', () => assert.ok(trafficFactor(9 * 60, 'normal') > trafficFactor(2 * 60, 'normal')));
ok('rush-hour plan takes longer than a no-traffic plan', () => {
  const off = planRoutes({ deliveries, vehicles, depot, traffic: 'off', startMin: 540 });
  assert.ok(res.comparison.find((c) => c.objective === 'balanced').durationMin > off.comparison.find((c) => c.objective === 'balanced').durationMin);
});
ok('fuel objective never costs more fuel than fastest objective', () => {
  const f = res.comparison.find((c) => c.objective === 'fuel'), t = res.comparison.find((c) => c.objective === 'fastest');
  assert.ok(f.fuelCost <= t.fuelCost + 1);
});
ok('oversized parcel is reported as unassigned', () => {
  const r = planRoutes({ deliveries: [mk('X', 16.95, 82.24, 'standard', 9999)], vehicles, depot });
  assert.deepStrictEqual(r.unassigned, ['X']);
});
ok('replan keeps completed stops and re-sequences pending ones', () => {
  const route = res.routes[0]; route.stops[0].status = 'completed'; route.stops[0].completedMin = route.stops[0].etaMin;
  const veh = vehicles.find((v) => v.id === route.vehicleId);
  const ev = [{ lat: route.stops[route.stops.length - 1].lat, lng: route.stops[route.stops.length - 1].lng, radiusKm: 1.5, factor: 3, type: 'closure' }];
  const out = replan(route, { vehicle: veh, depot, events: ev, nowMin: 560, objective: 'balanced', traffic: 'normal' });
  assert.strictEqual(out.route.stops[0].status, 'completed');
  assert.strictEqual(out.route.stops.length, route.stops.length);
});
console.log(`\n${n} tests passed`);
