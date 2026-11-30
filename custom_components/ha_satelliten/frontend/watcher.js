/* HA Satelliten – Leerlauf-Wächter: nach einigen Minuten ohne Berührung wechselt ein Satellit
 * vom Dashboard auf dessen Schoner-Ansicht. Welche Dashboards einen Schoner haben, steht in
 * den Einstellungen (Seitenleiste „HA Satelliten“).
 * Aktiv auf Satelliten (App meldet „HASatellit/…“ im User-Agent) und auf Android-Geräten.
 * Mit „Satelliten starten auf dem Schoner“ geht ein Satellit nach dem Laden einmal direkt dorthin.
 * Auf einem Gerät abschalten: localStorage.tabletSchoner = '0'; erzwingen (z. B. am PC): '1'.
 *
 * Außerdem hält er alle Satelliten (Tablets und Pi-Panels) auf demselben Stand: Läuft in Home
 * Assistant eine andere Version der Integration als die geladene, oder wurde im Panel „Alle
 * Satelliten neu laden“ gedrückt, lädt der Satellit seine Seite von selbst neu.
 */
import { getHass, hassEl, loadSettings, navigate } from './shared.js';

if (!window.__haSatellitenWatch) {
  const W = window.__haSatellitenWatch = { last: Date.now(), settings: null };
  // der alte Wächter aus der einzelnen Dashboard-Ressource soll nicht doppelt laufen
  window.__tabletSchonerWatch = window.__tabletSchonerWatch || { disabled: true, last: Date.now() };
  const touch = () => { W.last = Date.now(); };
  ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach((ev) => window.addEventListener(ev, touch, { capture: true, passive: true }));

  /* Version der geladenen Dateien: sie liegen unter /ha_satelliten_static/<version>/ */
  const LOADED = (/\/ha_satelliten_static\/([^/]+)\//.exec(import.meta.url) || [])[1] || '';
  const RELOAD_IDLE_MS = 20000, RELOAD_RETRY_MS = 10 * 60000;
  /** Neu laden, wenn der Server eine andere Version hat oder das Panel es verlangt. */
  const sync = (s) => {
    const token = String(s.reload_token || '');
    if (W.token === undefined) W.token = token;   // Stand beim Laden der Seite
    const version = LOADED && s.version && s.version !== LOADED ? s.version : '';
    if (!version && token === W.token) return false;
    if (Date.now() - W.last < RELOAD_IDLE_MS) return false;   // nicht mitten in einer Bedienung
    if (/[?&](edit=1|layout|bearbeiten)/.test(location.search)) return false;
    // derselbe Anlass höchstens alle zehn Minuten, damit ein alter Cache keine Schleife auslöst
    const key = `${version}|${token}`;
    try {
      const [k, at] = JSON.parse(sessionStorage.getItem('haSatellitenReload') || '[]');
      if (k === key && Date.now() - at < RELOAD_RETRY_MS) return false;
      sessionStorage.setItem('haSatellitenReload', JSON.stringify([key, Date.now()]));
    } catch (e) { /* ohne Speicher: einmal je Seitenaufruf */ if (W.reloaded === key) return false; }
    W.reloaded = key;
    location.reload();
    return true;
  };

  const enabled = () => {
    let f = null;
    try { f = localStorage.getItem('tabletSchoner'); } catch (e) { /* ignore */ }
    if (f === '0') return false;
    if (f === '1') return true;
    return /HASatellit\/|Android/i.test(navigator.userAgent);
  };

  const tick = async () => {
    try {
      if (!enabled()) return;
      const hass = getHass();
      if (!hass) return;
      const s = W.settings = (await loadSettings(hass)) || W.settings;
      if (s && sync(s)) return;
      if (!s || !Array.isArray(s.dashboards)) return;
      const p = location.pathname;
      const first = !W.started;   // erster Durchlauf nach dem Laden der Seite
      W.started = true;
      const d = s.dashboards.find((x) => (p + '/').startsWith(`/${x.dashboard}/`));
      if (!d) return;
      if (/[?&](edit=1|layout|bearbeiten)/.test(location.search)) return;
      const saver = `/${d.dashboard}/${d.saver || 'schoner'}`;
      const home = `/${d.dashboard}${d.home ? '/' + d.home : ''}`;
      // Startseite: einmal nach dem Laden vom Grundriss direkt auf den Schoner
      if (first && s.start_saver && p === home) { W.last = Date.now(); navigate(saver); return; }
      const stayEnt = s.stay_on && hass.states[s.stay_on];
      const stay = !!(stayEnt && stayEnt.state === 'on');
      if (p === saver) {
        // Seit wann der Schoner offen ist. Wer ihn bei aktiver Sperre (z. B. Babyphone) selbst öffnet,
        // behält ihn; zurück zum Grundriss geht es nur, wenn die Sperre erst danach angeht.
        if (W.saverPath !== p) { W.saverPath = p; W.saverSince = Date.now(); }
        const since = stayEnt ? Date.parse(stayEnt.last_changed) || 0 : 0;
        if (stay && since > W.saverSince) { W.last = Date.now(); navigate(home); }
        return;
      }
      W.saverPath = null;
      if (stay) return;
      if (Date.now() - W.last >= (Number(s.idle_minutes) || 5) * 60000) {
        // offene Dialoge schließen
        try { hassEl().dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: null }, bubbles: true, composed: true })); } catch (e) { /* ignore */ }
        W.last = Date.now();
        navigate(saver);
      }
    } catch (e) { /* ignore */ }
  };
  setInterval(tick, 10000);
  setTimeout(tick, 2500);
}
