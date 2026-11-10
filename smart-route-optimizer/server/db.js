// Storage adapter: MongoDB Atlas in production, JSON file for local development.
// The rest of the API uses a synchronous in-memory snapshot; save() persists it asynchronously.
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { MongoClient } = require('mongodb');

const FILE = process.env.DB_FILE || path.join(__dirname, 'data.json');
const DEPOT = { name: 'Kakinada Hub - Bhanugudi Junction', lat: 16.9604, lng: 82.2436 };
const uid = (p) => p + Math.random().toString(36).slice(2, 8).toUpperCase();
const DEFAULT_FUEL_PRICES = { petrol: 105, diesel: 92 };

function seed() {
  const hash = (p) => bcrypt.hashSync(p, 8);
  const drivers = [
    { id: 'D1', name: 'Ravi Kumar', phone: '+91 98480 11201', vehicleId: 'V1' },
    { id: 'D2', name: 'Srinivas Reddy', phone: '+91 98490 22302', vehicleId: 'V2' },
    { id: 'D3', name: 'Mohammed Imran', phone: '+91 99590 33403', vehicleId: 'V3' },
    { id: 'D4', name: 'Naga Raju', phone: '+91 94400 44504', vehicleId: 'V4' },
  ];
  const vehicles = [
    { id: 'V1', name: 'Honda Activa (Bike)', type: 'bike', fuelType: 'petrol', mileage: 45, capacityKg: 25, driverId: 'D1' },
    { id: 'V2', name: 'Tata Ace (Mini Van)', type: 'van', fuelType: 'diesel', mileage: 18, capacityKg: 750, driverId: 'D2' },
    { id: 'V3', name: 'Mahindra Bolero Pickup', type: 'van', fuelType: 'diesel', mileage: 14, capacityKg: 1200, driverId: 'D3' },
    { id: 'V4', name: 'Eicher Pro 2049 (Truck)', type: 'truck', fuelType: 'diesel', mileage: 7, capacityKg: 3000, driverId: 'D4' },
  ];
  const users = [
    { id: 'U0', name: 'Fleet Manager', email: 'admin@fleet.com', hash: hash('admin123'), role: 'admin' },
    { id: 'U1', name: 'Ravi Kumar', email: 'ravi@fleet.com', hash: hash('driver123'), role: 'driver', driverId: 'D1' },
    { id: 'U2', name: 'Srinivas Reddy', email: 'srinivas@fleet.com', hash: hash('driver123'), role: 'driver', driverId: 'D2' },
    { id: 'U3', name: 'Mohammed Imran', email: 'imran@fleet.com', hash: hash('driver123'), role: 'driver', driverId: 'D3' },
    { id: 'U4', name: 'Naga Raju', email: 'raju@fleet.com', hash: hash('driver123'), role: 'driver', driverId: 'D4' },
  ];
  // Demonstration dataset with locality-level approximate coordinates; replace with verified customer coordinates.
  const raw = [
    ['Sri Sai Pharmacy', 'Bhanugudi Junction, Kakinada', 'urgent', '09:00-11:00', 3, 16.9610, 82.2440],
    ['Lakshmi Traders', 'Main Road, Jagannaickpur, Kakinada', 'standard', '09:00-13:00', 12, 16.9430, 82.2345],
    ['Anjali Boutique', 'Suryaraopeta, Kakinada', 'standard', '10:00-17:00', 6, 16.9490, 82.2380],
    ['Venkata Electronics', 'Gandhi Nagar, Kakinada', 'standard', '10:00-18:00', 25, 16.9680, 82.2380],
    ['JNTUK Central Library', 'JNTU Kakinada Campus, Kakinada', 'standard', '09:30-16:00', 40, 16.9770, 82.2420],
    ['Sarpavaram Agro Stores', 'Sarpavaram Junction, Kakinada', 'standard', '10:00-15:00', 180, 16.9840, 82.2500],
    ['Kakinada Port Chandlers', 'Port Road, Kakinada', 'urgent', '09:00-12:00', 220, 16.9440, 82.2720],
    ['Sea Breeze Cafe', 'Beach Road, Kakinada', 'standard', '11:00-19:00', 15, 16.9600, 82.2880],
    ['Godavari Medicals', 'Pithapuram Road, Kakinada', 'urgent', '09:00-10:30', 5, 16.9850, 82.2580],
    ['Sri Durga Hardware', 'Vakalapudi, Kakinada', 'standard', '10:00-17:00', 320, 16.9470, 82.2600],
    ['Ashok Nagar Supermart', 'Ashok Nagar, Kakinada', 'standard', '09:00-14:00', 90, 16.9640, 82.2330],
    ['Kondayyapalem Gas Agency', 'Kondayyapalem, Kakinada', 'standard', '10:00-16:00', 60, 16.9560, 82.2450],
    ['Sri Nagar Tiffin Centre', 'Sri Nagar, Kakinada', 'standard', '08:30-12:00', 8, 16.9740, 82.2330],
    ['Ramanayyapeta Books', 'Ramanayyapeta, Kakinada', 'standard', '10:00-18:00', 10, 16.9840, 82.2340],
    ['Ramaraopeta Opticals', 'Ramaraopeta, Kakinada', 'standard', '10:00-17:00', 2, 16.9540, 82.2390],
  ];
  const deliveries = raw.map((r, i) => ({ id: 'DL' + String(i + 1).padStart(3, '0'), customer: r[0], address: r[1], priority: r[2], window: r[3], weightKg: r[4], lat: r[5], lng: r[6], status: 'unassigned', routeId: null }));
  return { users, drivers, vehicles, deliveries, routes: [], batches: [], driverLocations: [], fuelPrices: { ...DEFAULT_FUEL_PRICES } };
}

let db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : seed();
let timer, mongoClient, mongoCollection, mongoReady = false, saveQueue = Promise.resolve();
function normalize(data) {
  const base = seed();
  return { ...base, ...data, driverLocations: data.driverLocations || [], fuelPrices: { ...DEFAULT_FUEL_PRICES, ...(data.fuelPrices || {}) } };
}
async function init() {
  if (!process.env.MONGODB_URI) {
    if (process.env.NODE_ENV === 'production') throw new Error('MONGODB_URI must be configured in production. Create a MongoDB Atlas database and add its connection string.');
    if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
    console.warn('MONGODB_URI is not set: using local JSON storage. Configure MongoDB Atlas for persistent production data.');
    return;
  }
  mongoClient = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  await mongoClient.connect();
  const database = mongoClient.db(process.env.MONGODB_DB || 'smart_route_optimizer');
  mongoCollection = database.collection('application_state');
  const saved = await mongoCollection.findOne({ _id: 'main' });
  if (saved?.state) db = normalize(saved.state);
  else {
    db = normalize(db);
    await mongoCollection.updateOne({ _id: 'main' }, { $set: { state: db, updatedAt: new Date() } }, { upsert: true });
  }
  mongoReady = true;
  console.log('MongoDB connected; application data loaded.');
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const snapshot = JSON.parse(JSON.stringify(db));
    if (mongoReady) {
      saveQueue = saveQueue.then(() => mongoCollection.updateOne({ _id: 'main' }, { $set: { state: snapshot, updatedAt: new Date() } }, { upsert: true }))
        .catch((e) => console.error('MongoDB save failed:', e.message));
    } else if (!process.env.MONGODB_URI) {
      try { fs.writeFileSync(FILE, JSON.stringify(snapshot)); } catch (e) { console.error('Local database save failed:', e.message); }
    }
  }, 150);
}
function reset() { db = seed(); save(); }
async function close() { if (mongoClient) await mongoClient.close(); }
module.exports = { get db() { return db; }, save, reset, init, close, uid, DEPOT, DEFAULT_FUEL_PRICES };
