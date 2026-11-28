/* HA Satelliten – Leerlauf-Wächter: nach einigen Minuten ohne Berührung wechselt ein Satellit
 * vom Dashboard auf dessen Schoner-Ansicht. Welche Dashboards einen Schoner haben, steht in
 * den Einstellungen (Seitenleiste „HA Satelliten“).
 * Aktiv auf Satelliten (App meldet „HASatellit/…“ im User-Agent) und auf Android-Geräten.
 * Auf einem Gerät abschalten: localStorage.tabletSchoner = '0'; erzwingen (z. B. am PC): '1'.
 */
import { getHass, hassEl, loadSettings, navigate } from './shared.js';

if (!window.__haSatellitenWatch) {
  const W = window.__haSatellitenWatch = { last: Date.now(), settings: null };
  // der alte Wächter aus der einzelnen Dashboard-Ressource soll nicht doppelt laufen
  window.__tabletSchonerWatch = window.__tabletSchonerWatch || { disabled: true, last: Date.now() };
  const touch = () => { W.last = Date.now(); };
  ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach((ev) => window.addEventListener(ev, touch, { capture: true, passive: true }));

  const enabled = () => {
    let f = null;
    try { f = localStorage.getItem('tabletSchoner'); } catch (e) { /* ignore */ }
    if (f === '0') return false;
    if (f === '1') return true;
    return /HASatellit\/|Android/i.test(navigator.userAgent);
  };

  setInterval(async () => {
    try {
      if (!enabled()) return;
      const hass = getHass();
      if (!hass) return;
      const s = W.settings = (await loadSettings(hass)) || W.settings;
      if (!s || !Array.isArray(s.dashboards)) return;
      const p = location.pathname;
      const d = s.dashboards.find((x) => (p + '/').startsWith(`/${x.dashboard}/`));
      if (!d) return;
      if (/[?&](edit=1|layout|bearbeiten)/.test(location.search)) return;
      const saver = `/${d.dashboard}/${d.saver || 'schoner'}`;
      const home = `/${d.dashboard}${d.home ? '/' + d.home : ''}`;
      const stayEnt = s.stay_on && hass.states[s.stay_on];
      const stay = !!(stayEnt && stayEnt.state === 'on');
      if (p === saver) { if (stay) { W.last = Date.now(); navigate(home); } return; }
      if (stay) return;
      if (Date.now() - W.last >= (Number(s.idle_minutes) || 5) * 60000) {
        // offene Dialoge schließen
        try { hassEl().dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: null }, bubbles: true, composed: true })); } catch (e) { /* ignore */ }
        W.last = Date.now();
        navigate(saver);
      }
    } catch (e) { /* ignore */ }
  }, 10000);
}
