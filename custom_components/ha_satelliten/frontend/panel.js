/* HA Satelliten – Seitenleisten-Panel: Satelliten, Dashboards mit Grundriss und Schoner, Einstellungen. */
import './ha-satelliten.js';
import { esc, loadSatellites, loadSettings, saveSettings, setThisSatellite, thisSatellite, uploadImage } from './shared.js';

const CSS = `
:host{display:block;height:100%;background:var(--primary-background-color);color:var(--primary-text-color);font-family:var(--paper-font-body1_-_font-family,Roboto,sans-serif);overflow:auto}
.top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;height:56px;padding:0 12px;background:var(--app-header-background-color,var(--primary-color));color:var(--app-header-text-color,#fff)}
.top h1{font-size:20px;font-weight:400;margin:0 8px;flex-grow:1}
.tabs{display:flex;gap:4px}
.tabs button{border:0;background:transparent;color:inherit;font:inherit;padding:8px 12px;border-radius:8px;cursor:pointer;opacity:.8}
.tabs button.on{background:rgba(255,255,255,.18);opacity:1}
.menu{border:0;background:transparent;color:inherit;cursor:pointer;width:40px;height:40px;display:none}
.narrow .menu{display:block}
main{max-width:980px;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:16px}
ha-card,.card{display:block;padding:16px;border-radius:12px;background:var(--card-background-color);box-shadow:var(--ha-card-box-shadow,0 1px 3px rgba(0,0,0,.2))}
h2{font-size:18px;font-weight:500;margin:0 0 12px}
p{line-height:1.5;margin:0 0 10px}
.muted{color:var(--secondary-text-color)}
.grid{display:grid;grid-template-columns:220px 1fr;gap:12px 16px;align-items:center}
.grid label{color:var(--primary-text-color)}
input,select{font:inherit;padding:8px 10px;border-radius:8px;border:1px solid var(--divider-color,#555);background:var(--card-background-color);color:var(--primary-text-color)}
input[type=checkbox]{width:18px;height:18px;padding:0}
button.b{font:inherit;border:0;border-radius:8px;padding:9px 14px;background:var(--primary-color,#03a9f4);color:var(--text-primary-color,#fff);cursor:pointer}
button.b2{font:inherit;border:1px solid var(--divider-color,#555);border-radius:8px;padding:8px 12px;background:transparent;color:var(--primary-text-color);cursor:pointer}
.checks{display:flex;flex-wrap:wrap;gap:8px 16px}
.checks label{display:flex;gap:6px;align-items:center}
.cals{display:flex;flex-direction:column;gap:8px}
.calrow{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.calrow label{display:flex;gap:8px;align-items:center;flex:1 1 220px;min-width:0}
.calrow input[type=color]{width:44px;height:36px;padding:2px}
.calrow input[type=color]:disabled{opacity:.3}
.taskrow input.tname{flex:1 1 140px;min-width:0}
.taskrow .mv{width:36px;height:36px;padding:0}
table{width:100%;border-collapse:collapse}
td,th{padding:8px 6px;border-bottom:1px solid var(--divider-color,#3334);text-align:left;vertical-align:middle}
th{font-weight:500;color:var(--secondary-text-color)}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.msg{padding:10px 12px;border-radius:8px;background:rgba(76,175,80,.15)}
.err{background:rgba(244,67,54,.15)}
@media (max-width:640px){.grid{grid-template-columns:1fr}}
`;

class HaSatellitenPanel extends HTMLElement {
  set hass(h) { const first = !this._hass; this._hass = h; if (first) this._init(); else if (this._card) this._card.hass = h; }
  set narrow(n) { this._narrow = n; if (this.$top) this.$top.classList.toggle('narrow', !!n); }
  set panel(p) { this._panel = p; }

  async _init() {
    this.attachShadow({ mode: 'open' });
    this._tab = (location.hash || '#satelliten').slice(1);
    this._settings = await loadSettings(this._hass, true);
    this._render();
  }

  _render() {
    const tabs = [['satelliten', 'Satelliten'], ['dashboards', 'Dashboards'], ['schoner', 'Bildschirmschoner']];
    this.shadowRoot.innerHTML = `<style>${CSS}</style>
      <div class="top${this._narrow ? ' narrow' : ''}" id="top">
        <button class="menu" id="menu" title="Menü"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg></button>
        <h1>HA Satelliten</h1>
        <div class="tabs">${tabs.map(([k, t]) => `<button data-t="${k}" class="${this._tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <main id="main"></main>`;
    this.$top = this.shadowRoot.getElementById('top');
    this.shadowRoot.getElementById('menu').addEventListener('click', () => this.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true })));
    this.shadowRoot.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { this._tab = b.dataset.t; history.replaceState(null, '', '#' + this._tab); this._render(); }));
    const main = this.shadowRoot.getElementById('main');
    this._card = null;
    if (this._tab === 'dashboards') this._renderDashboards(main);
    else if (this._tab === 'schoner') this._renderSchoner(main);
    else this._renderSatelliten(main);
  }

  _note(main, text, error) {
    let n = main.querySelector('.msg');
    if (!n) { n = document.createElement('div'); main.prepend(n); }
    n.className = 'msg' + (error ? ' err' : '');
    n.textContent = text;
  }

  /* ---------- Satelliten ---------- */

  async _renderSatelliten(main) {
    const sats = await loadSatellites(this._hass, true);
    const me = thisSatellite();
    main.innerHTML = `
      <div class="card"><h2>Satelliten</h2>
        <p class="muted">Wand-Tablets mit der App „HA Satelliten“ und Raspberry-Pi-Panels mit der Pi-Bridge. Sie melden sich über MQTT bei Home Assistant. Helligkeit und Automatik lassen sich hier, in der App am Tablet und auf dem Bildschirmschoner einstellen.</p>
        <div class="row"><span>Dieser Browser ist:</span>
          <select id="me"><option value="">kein Satellit</option>${sats.map((s) => `<option value="${esc(s.id)}"${s.id === me ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
          <span class="muted">Die App erkennt sich selbst; die Zuordnung braucht es nur für Browser ohne App (z. B. ein Pi-Kiosk).</span></div>
        <div class="row" style="margin-top:14px"><button class="b2" id="reloadall">Alle Satelliten neu laden</button>
          <span class="muted">Tablets und Pi-Panels laden ihr Dashboard innerhalb von etwa zwei Minuten neu. Nach einem Update der Integration tun sie das von selbst.</span></div>
      </div>
      <div id="cardhost"></div>`;
    main.querySelector('#me').addEventListener('change', (e) => { setThisSatellite(e.target.value); this._note(main, e.target.value ? 'Zugeordnet. Der Schoner zeigt in diesem Browser jetzt den Helligkeitsknopf.' : 'Zuordnung entfernt.'); });
    main.querySelector('#reloadall').addEventListener('click', async () => {
      try { this._settings = await saveSettings(this._hass, { reload_token: String(Date.now()) }); this._note(main, 'Die Satelliten laden ihr Dashboard innerhalb von etwa zwei Minuten neu.'); }
      catch (e) { this._note(main, 'Fehler: ' + (e.message || e), true); }
    });
    const card = document.createElement('satelliten-helligkeit-card');
    card.setConfig({ satellites: sats.map((s) => s.id) });
    card.hass = this._hass;
    this._card = card;
    main.querySelector('#cardhost').append(card);
  }

  /* ---------- Dashboards ---------- */

  async _renderDashboards(main) {
    const s = this._settings || {};
    let dashes = [];
    try { dashes = await this._hass.callWS({ type: 'lovelace/dashboards/list' }); } catch (e) { /* ignore */ }
    const sch = new Map((s.dashboards || []).map((d) => [d.dashboard, d]));
    const ed = new Set(s.editor_dashboards || []);
    main.innerHTML = `
      <div class="card"><h2>Neues Grundriss-Dashboard</h2>
        <p class="muted">Legt ein Dashboard mit einem Grundriss und einem Bildschirmschoner an. Danach öffnet sich der Editor: Geräte hinzufügen und an die richtige Stelle ziehen.</p>
        <div class="grid">
          <label for="ntitle">Name</label><input id="ntitle" value="Grundriss" maxlength="40">
          <label for="nimg">Bild des Grundrisses</label><input id="nimg" type="file" accept="image/*">
          <label for="nlights">Alle Lampen gleich auf den Plan</label><input id="nlights" type="checkbox" checked>
        </div>
        <div class="row" style="margin-top:14px"><button class="b" id="ncreate">Dashboard anlegen</button></div>
      </div>
      <div class="card"><h2>Vorhandene Dashboards</h2>
        <p class="muted">„Schoner“: nach einigen Minuten ohne Berührung wechseln Satelliten auf die Schoner-Ansicht dieses Dashboards. „Startansicht“ ist die Ansicht, zu der der Schoner zurückführt. „Layout-Editor“ bietet in Grundrissen aus picture-elements-Karten den Knopf „✥ Layout“ an.</p>
        <table><thead><tr><th>Dashboard</th><th>Schoner</th><th>Startansicht</th><th>Schoner-Ansicht</th><th>Layout-Editor</th><th></th></tr></thead><tbody>
        ${dashes.map((d) => { const e = sch.get(d.url_path); return `<tr data-d="${esc(d.url_path)}">
          <td>${esc(d.title)}<div class="muted">/${esc(d.url_path)}</div></td>
          <td><input type="checkbox" class="sch"${e ? ' checked' : ''}></td>
          <td><input class="home" value="${esc(e ? e.home : '')}" placeholder="(erste)" style="width:110px"></td>
          <td><input class="saver" value="${esc(e ? e.saver : 'schoner')}" style="width:110px"></td>
          <td><input type="checkbox" class="ed"${ed.has(d.url_path) ? ' checked' : ''}></td>
          <td><button class="b2 addsaver" title="Fügt die Ansicht für den Schoner hinzu, falls sie fehlt">Schoner-Ansicht anlegen</button></td></tr>`; }).join('')}
        </tbody></table>
        <div class="row" style="margin-top:14px"><button class="b" id="dsave">Speichern</button></div>
      </div>`;
    main.querySelector('#ncreate').addEventListener('click', () => this._createDashboard(main));
    main.querySelector('#dsave').addEventListener('click', async () => {
      const rows = [...main.querySelectorAll('tbody tr')];
      const dashboards = rows.filter((r) => r.querySelector('.sch').checked).map((r) => ({ dashboard: r.dataset.d, home: r.querySelector('.home').value.trim(), saver: r.querySelector('.saver').value.trim() || 'schoner' }));
      const editor_dashboards = rows.filter((r) => r.querySelector('.ed').checked).map((r) => r.dataset.d);
      try { this._settings = await saveSettings(this._hass, { dashboards, editor_dashboards }); this._note(main, 'Gespeichert.'); }
      catch (e) { this._note(main, 'Fehler: ' + (e.message || e), true); }
    });
    main.querySelectorAll('.addsaver').forEach((b) => b.addEventListener('click', async () => {
      const tr = b.closest('tr');
      const url = tr.dataset.d, saver = tr.querySelector('.saver').value.trim() || 'schoner';
      try {
        const cfg = await this._hass.callWS({ type: 'lovelace/config', url_path: url });
        cfg.views = cfg.views || [];
        if (cfg.views.some((v) => v.path === saver)) { this._note(main, `/${url}/${saver} gibt es schon.`); return; }
        cfg.views.push({ title: 'Schoner', path: saver, type: 'panel', subview: true, cards: [{ type: 'custom:satelliten-schoner-card' }] });
        await this._hass.callWS({ type: 'lovelace/config/save', url_path: url, config: cfg });
        tr.querySelector('.sch').checked = true;
        this._note(main, `Ansicht /${url}/${saver} angelegt. „Speichern“ drücken, damit der Schoner dort startet.`);
      } catch (e) { this._note(main, 'Fehler: ' + (e.message || e), true); }
    }));
  }

  async _createDashboard(main) {
    const title = main.querySelector('#ntitle').value.trim() || 'Grundriss';
    const file = main.querySelector('#nimg').files[0];
    const lights = main.querySelector('#nlights').checked;
    const base = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'grundriss';
    // Home Assistant verlangt einen Bindestrich im Pfad
    const stem = base.includes('-') ? base : base + '-plan';
    let url = stem;
    try {
      const existing = new Set((await this._hass.callWS({ type: 'lovelace/dashboards/list' })).map((d) => d.url_path));
      for (let n = 2; existing.has(url); n++) url = `${stem}-${n}`;
      this._note(main, 'Lege das Dashboard an …');
      const image = file ? await uploadImage(this._hass, file) : '';
      const elements = [];
      if (lights) {
        Object.keys(this._hass.states).filter((id) => id.startsWith('light.')).sort().forEach((id, i) => {
          elements.push({ entity: id, x: 8 + (i % 12) * 7.5, y: 8 + Math.floor(i / 12) * 7.5 });
        });
      }
      await this._hass.callWS({ type: 'lovelace/dashboards/create', url_path: url, title, icon: 'mdi:floor-plan', show_in_sidebar: true, require_admin: false, mode: 'storage' });
      const id = 'g-' + Math.random().toString(36).slice(2, 10);
      await this._hass.callWS({ type: 'lovelace/config/save', url_path: url, config: { views: [
        { title, path: 'grundriss', type: 'panel', cards: [{ type: 'custom:pinch-zoom-card', card: { type: 'custom:satelliten-grundriss-card', id, image, elements } }] },
        { title: 'Schoner', path: 'schoner', type: 'panel', subview: true, cards: [{ type: 'custom:satelliten-schoner-card' }] },
        { title: 'Helligkeit', path: 'helligkeit', subview: true, cards: [{ type: 'custom:satelliten-helligkeit-card' }] },
      ] } });
      const dashboards = [...((this._settings || {}).dashboards || []), { dashboard: url, home: 'grundriss', saver: 'schoner' }];
      this._settings = await saveSettings(this._hass, { dashboards });
      history.pushState(null, '', `/${url}/grundriss?bearbeiten`);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    } catch (e) { this._note(main, 'Fehler: ' + (e.message || e), true); }
  }

  /* ---------- Schoner ---------- */

  _renderSchoner(main) {
    const s = this._settings || {};
    const ids = (d) => Object.keys(this._hass.states).filter((id) => id.startsWith(d + '.')).sort();
    const name = (id) => { const st = this._hass.states[id]; return (st && st.attributes.friendly_name) || id; };
    const sel = (key, domain, empty) => `<select id="${key}"><option value="">${empty}</option>${ids(domain).map((id) => `<option value="${esc(id)}"${s[key] === id ? ' selected' : ''}>${esc(name(id))}</option>`).join('')}</select>`;
    const cals = new Set(s.calendars || []);
    const colors = s.calendar_colors || {};
    const PRESETS = [['#22d3ee', 'Cyan'], ['#4caf50', 'Grün'], ['#1e66d8', 'Blau'], ['#e5484d', 'Rot'], ['#f5923e', 'Orange'], ['#f2c94c', 'Gelb'], ['#9b6cf0', 'Violett'], ['#ec6aa9', 'Pink']];
    const calRow = (id) => {
      const c = /^#[0-9a-f]{6}$/i.test(colors[id] || '') ? colors[id].toLowerCase() : '';
      const preset = PRESETS.some((p) => p[0] === c);
      return `<div class="calrow" data-id="${esc(id)}"><label><input type="checkbox" class="cal" value="${esc(id)}"${cals.has(id) ? ' checked' : ''}>${esc(name(id))}</label>
        <select class="colsel" aria-label="Farbe für ${esc(name(id))}"><option value="">keine Farbe</option>${PRESETS.map(([v, t]) => `<option value="${v}"${v === c ? ' selected' : ''}>${t}</option>`).join('')}<option value="custom"${c && !preset ? ' selected' : ''}>Eigene Farbe</option></select>
        <input type="color" class="colpick" aria-label="Farbwert für ${esc(name(id))}" value="${c || PRESETS[0][0]}"${c ? '' : ' disabled'}></div>`;
    };
    /* Listen mit Haken, Namen und Reihenfolge – für Einkauf (kind „shop“) und Aufgaben (kind „task“) */
    const listGroup = (kind, sel, names) => {
      const order = [...sel.filter((id) => this._hass.states[id]), ...ids('todo').filter((id) => !sel.includes(id))];
      return order.map((id) => `<div class="calrow taskrow" data-kind="${kind}" data-id="${esc(id)}"><label><input type="checkbox" class="${kind}" value="${esc(id)}"${sel.includes(id) ? ' checked' : ''}>${esc(name(id))}</label>
        <input class="tname" aria-label="Name auf dem Reiter für ${esc(name(id))}" maxlength="40" placeholder="${esc(name(id))}" value="${esc(names[id] || '')}">
        <button class="b mv" type="button" data-mv="-1" aria-label="nach oben">▲</button><button class="b mv" type="button" data-mv="1" aria-label="nach unten">▼</button></div>`).join('') || '<span class="muted">Keine Listen vorhanden.</span>';
    };
    const shopSel = (s.shopping && s.shopping.length) ? s.shopping : (s.todo ? [s.todo] : []);
    main.innerHTML = `
      <div class="card"><h2>Bildschirmschoner</h2>
        <p class="muted">Gilt für alle Satelliten. Einzelne Schoner-Karten können Werte in ihrer eigenen Konfiguration überschreiben.</p>
        <div class="grid">
          <label for="idle_minutes">Schoner nach (Minuten ohne Berührung)</label><input id="idle_minutes" type="number" min="1" max="120" value="${esc(s.idle_minutes)}">
          <label for="weather">Wetter</label>${sel('weather', 'weather', '(keins)')}
          <label for="forecast_hours">Stunden in der Vorhersage</label><input id="forecast_hours" type="number" min="1" max="24" value="${esc(s.forecast_hours)}">
          <label>Kalender und Farben</label><div class="cals">${ids('calendar').map(calRow).join('') || '<span class="muted">Keine Kalender vorhanden.</span>'}<span class="muted">Angehakte Kalender erscheinen auf dem Schoner und in der Monatsübersicht (keiner angehakt = alle). Termine werden mit der Farbe ihres Kalenders hinterlegt.</span></div>
          <label>Einkaufslisten (Knopf „Einkauf“)</label><div class="cals"><div id="shoplist" class="cals">${listGroup('shop', shopSel, s.shopping_names || {})}</div><span class="muted">Angehakte Listen erscheinen als Reiter hinter dem Knopf „Einkauf“ (z. B. Einkauf und Drogerie), in dieser Reihenfolge; die Zahl am Knopf zählt alle zusammen.</span></div>
          <label>Aufgabenlisten (Knopf „Aufgaben“)</label><div class="cals"><div id="tasklist" class="cals">${listGroup('task', s.tasks || [], s.task_names || {})}</div><span class="muted">Angehakte Listen (z. B. Google Tasks) erscheinen hinter dem Knopf „Aufgaben“, in dieser Reihenfolge und mit dem eingetragenen Namen (leer = Name aus Home Assistant). Keine angehakt = kein Knopf.</span></div>
          <label for="music_player">Musik-Knopf</label>${sel('music_player', 'media_player', '(kein Knopf)')}
          <label for="music_name">Name auf dem Musik-Knopf</label><input id="music_name" value="${esc(s.music_name)}">
          <label for="all_off_script">„Alles aus“-Knopf</label>${sel('all_off_script', 'script', '(kein Knopf)')}
          <label for="stay_on">Kein Schoner, solange an</label>${sel('stay_on', 'input_boolean', '(immer Schoner)')}
          <label for="dim">Nachts abdunkeln</label><input id="dim" type="checkbox"${s.dim ? ' checked' : ''}>
          <label for="start_saver">Satelliten starten auf dem Schoner</label><div><input id="start_saver" type="checkbox"${s.start_saver ? ' checked' : ''}> <span class="muted">Nach dem Laden (Neustart, „Dashboard neu laden“) zeigen Tablets und Pi-Panels zuerst den Schoner statt des Grundrisses – egal, welche Startadresse am Gerät eingetragen ist.</span></div>
        </div>
        <div class="row" style="margin-top:14px"><button class="b" id="ssave">Speichern</button></div>
      </div>`;
    main.querySelectorAll('.taskrow .mv').forEach((b) => b.addEventListener('click', () => {
      const row = b.closest('.taskrow'), list = row.parentElement;
      if (b.dataset.mv === '-1' && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
      if (b.dataset.mv === '1' && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
    }));
    main.querySelectorAll('.calrow:not(.taskrow)').forEach((r) => {
      const selEl = r.querySelector('.colsel'), pick = r.querySelector('.colpick');
      selEl.addEventListener('change', () => { pick.disabled = !selEl.value; if (selEl.value && selEl.value !== 'custom') pick.value = selEl.value; });
      pick.addEventListener('input', () => { selEl.value = PRESETS.some((p) => p[0] === pick.value.toLowerCase()) ? pick.value.toLowerCase() : 'custom'; });
    });
    main.querySelector('#ssave').addEventListener('click', async () => {
      const v = (id) => main.querySelector('#' + id).value;
      const names = (kind) => Object.fromEntries([...main.querySelectorAll(`.taskrow[data-kind="${kind}"]`)].map((r) => [r.dataset.id, r.querySelector('.tname').value.trim()]).filter(([, n]) => n));
      const changes = {
        idle_minutes: Number(v('idle_minutes')) || 5, weather: v('weather'), forecast_hours: Number(v('forecast_hours')) || 16,
        calendars: [...main.querySelectorAll('.cal:checked')].map((c) => c.value),
        calendar_colors: Object.fromEntries([...main.querySelectorAll('.calrow:not(.taskrow)')].filter((r) => r.querySelector('.colsel').value).map((r) => [r.dataset.id, r.querySelector('.colpick').value.toLowerCase()])),
        shopping: [...main.querySelectorAll('.shop:checked')].map((c) => c.value),
        shopping_names: names('shop'),
        tasks: [...main.querySelectorAll('.task:checked')].map((c) => c.value),
        task_names: names('task'), music_player: v('music_player'),
        music_name: v('music_name').trim() || 'Musik', all_off_script: v('all_off_script'), stay_on: v('stay_on'), dim: main.querySelector('#dim').checked, start_saver: main.querySelector('#start_saver').checked,
      };
      changes.todo = changes.shopping[0] || '';   // ältere Schoner-Versionen lesen nur „todo“
      try { this._settings = await saveSettings(this._hass, changes); this._note(main, 'Gespeichert. Die Schoner übernehmen es innerhalb von zwei Minuten.'); }
      catch (e) { this._note(main, 'Fehler: ' + (e.message || e), true); }
    });
  }
}

if (!customElements.get('ha-satelliten-panel')) customElements.define('ha-satelliten-panel', HaSatellitenPanel);
