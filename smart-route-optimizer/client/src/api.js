const BASE = import.meta.env.VITE_API_URL || '';
export const session = {
  get token() { return localStorage.getItem('token'); },
  get user() { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } },
  set(token, user) { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); },
  clear() { localStorage.removeItem('token'); localStorage.removeItem('user'); },
};
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(session.token ? { Authorization: 'Bearer ' + session.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session.token) { session.clear(); window.location.href = '/login'; }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
export const hhmm = (m) => {
  if (m == null) return '--:--';
  const x = Math.round(m) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
};
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
