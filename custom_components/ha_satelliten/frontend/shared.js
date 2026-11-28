/* HA Satelliten – gemeinsame Helfer für Karten, Schoner, Editor und Panel. */

export const DOMAIN = 'ha_satelliten';

export const hassEl = () => document.querySelector('home-assistant');
export const getHass = () => { const h = hassEl(); return h ? h.hass : null; };

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function navigate(path, replace = false) {
  if (!path || location.pathname + location.search === path) return;
  if (replace) history.replaceState(null, '', path); else history.pushState(null, '', path);
  window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace } }));
}

export function moreInfo(el, entityId) {
  (el || hassEl()).dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
}

/* ---------- Einstellungen der Integration ---------- */

const SETTINGS_TTL = 120000;
let settingsP = null, settingsAt = 0;
const settingsListeners = new Set();

export function loadSettings(hass, force = false) {
  hass = hass || getHass();
  if (!hass) return Promise.resolve(null);
  if (force || !settingsP || Date.now() - settingsAt > SETTINGS_TTL) {
    settingsAt = Date.now();
    settingsP = hass.callWS({ type: `${DOMAIN}/config` }).catch(() => null);
    settingsP.then((s) => { if (s) settingsListeners.forEach((f) => { try { f(s); } catch (e) { /* ignore */ } }); });
  }
  return settingsP;
}
export function onSettings(fn) { settingsListeners.add(fn); return () => settingsListeners.delete(fn); }

export async function saveSettings(hass, changes) {
  const s = await hass.callWS({ type: `${DOMAIN}/config/update`, settings: changes });
  settingsP = Promise.resolve(s); settingsAt = Date.now();
  settingsListeners.forEach((f) => { try { f(s); } catch (e) { /* ignore */ } });
  return s;
}

/* ---------- Satelliten (Tablets, Pi-Panels) ---------- */

let satP = null, satAt = 0;
export function loadSatellites(hass, force = false) {
  hass = hass || getHass();
  if (!hass) return Promise.resolve([]);
  if (force || !satP || Date.now() - satAt > 60000) {
    satAt = Date.now();
    satP = hass.callWS({ type: `${DOMAIN}/satellites` }).catch(() => []);
  }
  return satP;
}

/** Kennung des Satelliten, auf dem diese Seite läuft (App meldet sie im User-Agent, sonst Zuordnung im Browser). */
export function thisSatellite() {
  try { const v = localStorage.getItem('haSatellit'); if (v) return v; } catch (e) { /* ignore */ }
  const m = /HASatellit\/([A-Za-z0-9_-]+)/.exec(navigator.userAgent);
  return m ? m[1] : null;
}
export function setThisSatellite(id) {
  try { if (id) localStorage.setItem('haSatellit', id); else localStorage.removeItem('haSatellit'); } catch (e) { /* ignore */ }
}

/* ---------- Helligkeitskurve (wie in App und Pi-Bridge) ---------- */

export const CURVE = { minLow: 1, minHigh: 50, maxLow: 30, maxHigh: 100, luxLow: 100, luxHigh: 2000, exp: 1.6 };
export function brightnessFor(lux, minPct, maxPct, fullLux) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.trunc(v)));
  const lo = clamp(minPct, CURVE.minLow, CURVE.minHigh);
  const hi = Math.max(lo, clamp(maxPct, CURVE.maxLow, CURVE.maxHigh));
  const full = clamp(fullLux, CURVE.luxLow, CURVE.luxHigh);
  const l = Number.isFinite(lux) ? Math.max(0, lux) : 0;
  const share = Math.pow(Math.min(1, Math.log1p(l) / Math.log1p(full)), CURVE.exp);
  return Math.max(lo, Math.min(hi, Math.floor(lo + (hi - lo) * share + 0.5)));
}

/* ---------- Dashboards ---------- */

/** Pfad des aktuellen Dashboards ("grundriss-2d"). */
export const currentDashboard = () => location.pathname.split('/')[1] || '';

/** Eintrag der Einstellungen für ein Dashboard mit Schoner, oder null. */
export function dashboardEntry(settings, dashboard) {
  const list = (settings && settings.dashboards) || [];
  return list.find((d) => d.dashboard === dashboard) || null;
}

/** Lovelace-Konfiguration lesen, ändern und speichern (Editor, Assistent). */
export async function editLovelace(hass, urlPath, fn) {
  const cfg = await hass.callWS({ type: 'lovelace/config', url_path: urlPath || null });
  const out = (await fn(cfg)) || cfg;
  await hass.callWS({ type: 'lovelace/config/save', url_path: urlPath || null, config: out });
  return out;
}

/** Bild hochladen (Integration "image_upload"); liefert die URL zum Anzeigen. */
export async function uploadImage(hass, file) {
  const fd = new FormData();
  fd.append('file', file);
  const resp = await hass.fetchWithAuth('/api/image/upload', { method: 'POST', body: fd });
  if (!resp.ok) throw new Error(`Hochladen fehlgeschlagen (${resp.status})`);
  const j = await resp.json();
  return `/api/image/serve/${j.id}/original`;
}
