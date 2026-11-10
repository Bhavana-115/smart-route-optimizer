# 🚚 Smart Route Optimizer - Last-Mile Delivery Platform

A full-stack web application that plans multi-stop, multi-vehicle delivery routes using distance, simulated real-time traffic, fuel efficiency and delivery priority. Fleet managers plan and monitor; drivers follow routes and update delivery status.

**Live demo:** Add the deployed Render URL after deployment.

## Features (mapped to the project brief)
| Requirement | Where |
|---|---|
| Route planning dashboard, manual + CSV upload, priority (urgent/standard), vehicle selection, ETAs | `Route Planner` page |
| Multi-stop, multi-vehicle optimization | `server/optimizer.js` (cheapest-insertion assignment + 2-opt) |
| Traffic-aware routing (simulated API) | time-of-day congestion model + `Normal / Heavy / Ignore` modes |
| Dynamic recalculation, congestion & road-closure handling | `Live Monitor` → *Simulate congestion / road closure* → `POST /api/routes/:id/recalculate` |
| Fuel estimation, route comparison, vehicle types | per-route litres/₹/CO₂; Fastest vs Balanced vs Lowest-fuel comparison table |
| Driver interface (route, navigation, status, issues) | `My Route` page, Google Maps turn-by-turn deep link |
| Admin dashboard (batches, assignments, planned vs actual, reports) | Dashboard, Vehicles, Live Monitor, Analytics, Admin Panel |
| Role-based auth (Admin / Driver) | JWT + bcrypt, route guards on client and server |
| Map integration | Leaflet + OpenStreetMap tiles, OSRM road geometry for map display (falls back to straight lines) |
| Driver GPS sharing | Browser Geolocation API; driver updates are stored and shown to fleet managers on Live Monitor |
| Persistent storage | MongoDB Atlas document storage in production; local JSON snapshot for development only |
| Fuel price settings | Admin can update petrol/diesel price per litre; optimizer uses saved prices |
| KPIs | avg delivery time, on-time rate, fuel cost/delivery, efficiency score, utilization, completion rate |

**8 pages:** Login · Dashboard · Route Planner · Vehicles · Live Monitor · Analytics · Admin Panel · Driver Panel

## Demo accounts
| Role | Email | Password |
|---|---|---|
| Fleet Manager | admin@fleet.com | admin123 |
| Driver | ravi@fleet.com (also srinivas@, imran@, raju@fleet.com) | driver123 |

Change demo credentials before any real use. Seed data: 15 Kakinada-locality demonstration deliveries (coordinates are approximate, not verified customer addresses), 4 vehicles, 4 drivers, petrol ₹105/L and diesel ₹92/L. Do not use demo credentials or sample coordinates for real deliveries.

## Run locally
```bash
npm install
npm run build        # installs client deps and builds React into client/dist
npm start            # http://localhost:5000  (serves API + UI)
```

For local development, MongoDB is optional: without `MONGODB_URI`, the server uses `server/data.json`. To test MongoDB locally, copy `.env.example` to `.env` and fill in `MONGODB_URI`, `MONGODB_DB=smart_route_optimizer`, and a long random `JWT_SECRET` (do not commit `.env`). The server loads the MongoDB snapshot before accepting requests when `MONGODB_URI` is configured.
Development with hot reload (two terminals): `npm run dev:server` and `npm run dev:client` (http://localhost:5173, proxies `/api`).

Tests: `npm test` (optimizer unit tests, no dependencies).

## Deploy (Render + MongoDB Atlas)
1. Create a MongoDB Atlas cluster and database user. Add `0.0.0.0/0` to the Atlas IP access list only if required for Render connectivity; use a strong database password.
2. Copy the Atlas connection string and replace the username, password and database name placeholders.
3. Push this repository to GitHub.
4. In Render, create a **New → Blueprint** from the repository so Render reads `render.yaml` (or create a Web Service manually).
5. Set `MONGODB_URI` to the Atlas connection string. The blueprint generates `JWT_SECRET` and sets `MONGODB_DB`. If creating the service manually, also set `NODE_ENV=production`, `MONGODB_DB=smart_route_optimizer` and a long random `JWT_SECRET`.
6. Deploy and open `/api/health`. The server will fail to start in production if `MONGODB_URI` or `JWT_SECRET` is missing, preventing accidental use of temporary local storage.

### Driver GPS tracking
Drivers must sign in on a GPS-enabled phone, allow location access, and keep the Driver Panel open. The browser sends location updates approximately every 10 seconds over the deployed HTTPS site. Fleet managers can see the latest received positions on Live Monitor. GPS depends on device permissions, connectivity and browser support; it is not a dedicated hardware tracker and does not guarantee background tracking after the browser is closed.

### Maps and traffic limitations
The map uses Leaflet/OpenStreetMap tiles and OSRM for road geometry display. The optimizer currently estimates road distance using a straight-line distance multiplier and uses a time-of-day traffic model plus simulated congestion/closure events. This is not a live traffic feed. Do not describe simulated traffic as real-time traffic data in the final report. The public OSRM demo endpoint is rate-limited and intended for demonstration; use a hosted routing service for production-scale traffic and matrix queries.

### Demo credentials and security
The seeded demo accounts are for evaluation only. Change the passwords or create new accounts before public use. Do not commit `.env`, MongoDB credentials, JWT secrets or real customer data to GitHub.

## How the optimizer works
1. **Cost function** for a vehicle's ordered stops: `w_time × drive minutes + w_fuel × fuel ₹ + 3 × minutes late for time windows + 0.6 × minutes-until-arrival of urgent stops`. Objective presets set the weights (Fastest / Balanced / Lowest fuel).
2. **Distance & time:** haversine × 1.3 road factor; vehicle speed by type; × traffic multiplier by time of day (rush hours 08:00-10:30 and 17:00-20:30 ≈ ×1.55) and by congestion/closure events near a leg. Fuel = km ÷ mileage, increased in stop-go traffic.
3. **Assignment:** urgent and heavy parcels first; each parcel goes to the vehicle/position with the lowest added cost, respecting capacity (unfit parcels are reported as unassigned).
4. **Improvement:** 2-opt reversals per vehicle until no improvement.
5. **Recalculation:** completed stops are kept; remaining stops are re-sequenced from the driver's last position under the new congestion/closure events.
6. **Route efficiency score** = `70 + 0.6 × distance savings % vs. unoptimized order − 0.2 × late minutes − 20 × (traffic factor − 1)`, clamped 0-100.

Dijkstra/A* find the shortest path between two points; ordering many stops is the harder travelling-salesman problem, hence the insertion + 2-opt heuristic. Swap in true road distances by replacing `road()` in `optimizer.js` with a Mapbox/Google/OSRM matrix lookup.

## API summary
`POST /api/auth/login` · `GET|POST|PUT|DELETE /api/vehicles` · `GET|POST|DELETE /api/drivers` · `GET|POST /api/deliveries`, `POST /api/deliveries/bulk` · `POST /api/plan` · `GET /api/routes`, `PUT /api/routes/:id/stops/:deliveryId`, `POST /api/routes/:id/issue`, `POST /api/routes/:id/recalculate` · `GET /api/analytics` · `GET /api/traffic/profile` · `POST /api/driver/location` · `GET /api/locations` (admin) · `PUT /api/settings/fuel-prices` (admin) · `POST /api/admin/reset`

## Project structure
```
server/   index.js (REST API + auth + GPS)  optimizer.js (engine)  db.js (MongoDB/local storage + seed)  test.js
client/   React + Vite: src/pages/* (8 pages), MapView.jsx (Leaflet), api.js
sample-data/deliveries.csv
```

## Manual test checklist
1. Sign in as manager → Route Planner → *Select all* deliveries, tick 2-3 vehicles → **Optimize** → see routes, ETAs, comparison table, map.
2. Switch traffic to *Heavy* / change start time to 09:00 vs 14:00 and re-plan: ETAs and fuel change.
3. Live Monitor → *Simulate road closure* on a route → stops are re-sequenced and logged.
4. Sign out, sign in as `ravi@fleet.com` → mark stops Completed/Failed, report an issue.
5. Back as manager: Live Monitor shows progress and issue; Analytics shows planned vs actual.
6. Vehicles / Admin Panel: add, edit, delete records; update fuel prices; try a bad login and a driver visiting `/planner` (redirected).
7. On a phone, sign in as a driver, allow GPS access, and confirm the latest position appears on the manager's Live Monitor.
8. Restart/redeploy the service and confirm that routes, users and deliveries remain in MongoDB.
