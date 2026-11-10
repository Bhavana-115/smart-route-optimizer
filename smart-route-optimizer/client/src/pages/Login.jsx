import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, session } from '../api.js';

export default function Login() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const nav = useNavigate();
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const { token, user } = await api('/auth/login', { method: 'POST', body: { email, password } });
      session.set(token, user); nav(user.role === 'admin' ? '/dashboard' : '/driver');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  const fill = (e, p) => { setEmail(e); setPassword(p); };
  return (
    <div className="card login">
      <h1>🚚 Smart Route Optimizer</h1>
      <p className="sub">Last-mile delivery planning for fleet managers and drivers.</p>
      {err && <div className="err">{err}</div>}
      <form onSubmit={submit}>
        <label>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <div style={{ height: 10 }} /><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <div style={{ height: 14 }} /><button disabled={busy} style={{ width: '100%' }}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="small muted" style={{ marginTop: 14 }}>Demo accounts:</p>
      <div className="row">
        <button type="button" className="sec sm" onClick={() => fill('admin@fleet.com', 'admin123')}>Fleet Manager</button>
        <button type="button" className="sec sm" onClick={() => fill('ravi@fleet.com', 'driver123')}>Driver (Ravi)</button>
      </div>
    </div>
  );
}
