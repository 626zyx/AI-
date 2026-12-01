/* Local demonstration session only. Passwords are never stored or transmitted. */
export const DEMO_SESSION_KEY = 'ai-range.demo-session.v1';
let enabled = false;
let user = null;
let ready = false;
const browserStorage = name => { try { return globalThis.window?.[name] || globalThis[name] || null; } catch { return null; } };
const write = (name, key, value) => { try { if (value == null) browserStorage(name)?.removeItem(key); else browserStorage(name)?.setItem(key,value); } catch { /* A private browser can still use an in-memory demo session. */ } };
export function initializeDemoSession() {
  if (enabled) return;
  enabled = true;
  // Each document load starts the demo again, including a reload of a deep link.
  // Old sessionStorage records must never skip the initial homepage or guidance.
  user = null;
  ready = false;
  write('sessionStorage',DEMO_SESSION_KEY,null);
}
export const isAuthenticated = () => !enabled || Boolean(user);
export const isDemoReady = () => !enabled || Boolean(user && ready);
export const currentDemoUser = () => user ? { ...user } : null;
export function signInDemo(username, password) {
  const name = String(username || '').trim();
  if (!name || !String(password || '').trim()) throw Error('请输入用户名和密码');
  if (name.length > 60) throw Error('用户名最多 60 个字符');
  user = { username:name };
  ready = false;
  write('sessionStorage',DEMO_SESSION_KEY,JSON.stringify(user));
  return { ...user };
}
export function activateDemo() { if (!isAuthenticated()) return false; ready = true; return true; }
export function signOutDemo() { user = null; ready = false; write('sessionStorage',DEMO_SESSION_KEY,null); }
/* Explicit fixture setup for integration tests; never exposed as a product action. */
export function configureDemoSessionForTest(options = {}) { enabled = true; user = options.username ? {username:options.username} : null; ready = Boolean(user) && options.ready !== false; }
