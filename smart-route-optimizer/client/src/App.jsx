import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { session } from './api.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Planner from './pages/Planner.jsx';
import Vehicles from './pages/Vehicles.jsx';
import Monitor from './pages/Monitor.jsx';
import Analytics from './pages/Analytics.jsx';
import AdminPanel from './pages/AdminPanel.jsx';
import DriverPanel from './pages/DriverPanel.jsx';

const ADMIN_LINKS = [['/dashboard', 'Dashboard'], ['/planner', 'Route Planner'], ['/vehicles', 'Vehicles'], ['/monitor', 'Live Monitor'], ['/analytics', 'Analytics'], ['/admin', 'Admin Panel']];

function Shell({ role, children }) {
  const user = session.user, nav = useNavigate();
  if (!session.token || !user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/dashboard' : '/driver'} replace />;
  const links = user.role === 'admin' ? ADMIN_LINKS : [['/driver', 'My Route']];
  return (
    <>
      <div className="nav">
        <span className="brand">🚚 Smart Route Optimizer</span>
        {links.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>)}
        <span className="sp" />
        <span className="who">{user.name} · {user.role === 'admin' ? 'Fleet Manager' : 'Driver'}</span>
        <button className="sec sm" onClick={() => { session.clear(); nav('/login'); }}>Sign out</button>
      </div>
      <div className="page">{children}</div>
    </>
  );
}

export default function App() {
  const home = session.user?.role === 'driver' ? '/driver' : '/dashboard';
  const A = (el) => <Shell role="admin">{el}</Shell>;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/dashboard" element={A(<Dashboard />)} />
      <Route path="/planner" element={A(<Planner />)} />
      <Route path="/vehicles" element={A(<Vehicles />)} />
      <Route path="/monitor" element={A(<Monitor />)} />
      <Route path="/analytics" element={A(<Analytics />)} />
      <Route path="/admin" element={A(<AdminPanel />)} />
      <Route path="/driver" element={<Shell role="driver"><DriverPanel /></Shell>} />
      <Route path="*" element={<Navigate to={session.token ? home : '/login'} replace />} />
    </Routes>
  );
}
