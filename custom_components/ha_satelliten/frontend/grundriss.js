/* HA Satelliten – Grundriss-Karte mit eingebautem Editor.
 *
 * Ein Bild des Grundrisses (hochladen oder /local/…) mit Geräten darauf. Antippen schaltet
 * (Lampen, Schalter …) oder öffnet die Details, langes Drücken öffnet immer die Details.
 * Admins öffnen den Editor mit dem Stift oben rechts (oder ?bearbeiten in der Adresse):
 * Geräte hinzufügen, verschieben (rastet an anderen ein), Anzeige wählen, löschen, Bild ändern.
 *
 * type: custom:satelliten-grundriss-card
 * id: g-…                 (zum Wiederfinden beim Speichern; legt der Editor selbst an)
 * image: /api/image/serve/…/original
 * elements: [{ entity, x, y, show: icon|state|both, name, icon, size: s|m|l, tap: auto|more-info|toggle|navigate, navigation_path }]
 */
import { currentDashboard, editLovelace, esc, moreInfo, navigate, uploadImage } from './shared.js';

const TOGGLE = ['light', 'switch', 'fan', 'input_boolean', 'media_player', 'cover', 'humidifier', 'siren'];
const PRESS = { script: 'turn_on', scene: 'turn_on', button: 'press', input_button: 'press', automation: 'trigger' };
const ACTIVE = ['on', 'open', 'opening', 'closing', 'playing', 'home', 'unlocked', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only', 'cleaning', 'detected', 'buffering'];
const SIZES = { s: 34, m: 44, l: 58 };
const FALLBACK_ICON = { light: 'mdi:lightbulb', switch: 'mdi:toggle-switch', fan: 'mdi:fan', sensor: 'mdi:eye', binary_sensor: 'mdi:checkbox-blank-circle-outline', media_player: 'mdi:speaker', cover: 'mdi:window-shutter', climate: 'mdi:thermostat', camera: 'mdi:cctv', lock: 'mdi:lock', vacuum: 'mdi:robot-vacuum', person: 'mdi:account', script: 'mdi:script-text', scene: 'mdi:palette', input_boolean: 'mdi:toggle-switch-outline', weather: 'mdi:weather-partly-cloudy', button: 'mdi:gesture-tap-button' };
const SNAP = 0.7;

const domainOf = (id) => String(id || '').split('.')[0];
const newId = () => 'g-' + Math.random().toString(36).slice(2, 10);
const r2 = (v) => Math.round(v * 100) / 100;

const CSS = `
:host{display:block}
ha-card{overflow:hidden;position:relative}
.wrap{position:relative;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.plan{position:relative;width:100%;line-height:0}
.plan img{width:100%;height:auto;display:block;pointer-events:none}
.empty{padding:40px 24px;text-align:center;color:var(--secondary-text-color);line-height:1.5}
.el{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;touch-action:none}
.dot{display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(20,24,36,.72);color:#e9edf6;box-shadow:0 1px 4px rgba(0,0,0,.35);transition:background .2s,color .2s,box-shadow .2s}
.el.on .dot{background:rgba(255,198,92,.95);color:#2b1d00;box-shadow:0 0 18px 4px rgba(255,198,92,.45)}
.el.off .dot{opacity:.9}
.el.unav .dot{opacity:.4}
.val{font:600 13px/1.1 var(--paper-font-body1_-_font-family,Roboto,sans-serif);color:#fff;background:rgba(20,24,36,.78);padding:3px 7px;border-radius:9px;white-space:nowrap}
.el.valonly .val{font-size:15px;padding:5px 9px}
.nm{font:500 11px/1.1 Roboto,sans-serif;color:#fff;text-shadow:0 1px 3px #000;white-space:nowrap}
.pen{position:absolute;right:10px;top:10px;z-index:4;width:40px;height:40px;border-radius:50%;border:0;background:rgba(20,24,36,.72);color:#fff;cursor:pointer;display:none;align-items:center;justify-content:center}
.pen.show{display:flex}
.edit .el{outline:2px dashed rgba(79,140,255,.55);outline-offset:3px;border-radius:12px}
.edit .el.sel{outline:2px solid #4f8cff}
.bar{display:none;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;background:#1c1f2b;color:#e6e9f5;font:13px Roboto,sans-serif;line-height:1.3}
.edit .bar{display:flex}
.bar button,.side button,.side select,.side input{font:inherit;border:0;border-radius:8px;padding:7px 11px;background:#2b3042;color:#fff;cursor:pointer}
.bar button.ok{background:#2e7d32}.bar button.no{background:#7a2e2e}
.bar .info{flex:1 1 100%;order:10;height:34px;overflow:hidden;opacity:.85}
.side{display:none;position:absolute;right:10px;top:60px;z-index:5;width:270px;padding:14px;border-radius:12px;background:#1c1f2b;color:#e6e9f5;font:13px Roboto,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);flex-direction:column;gap:10px}
.side.open{display:flex}
.side label{display:flex;flex-direction:column;gap:4px}
.side input,.side select{background:#2b3042;cursor:text}
.side .row{display:flex;gap:8px}
.side .row>*{flex:1}
.side h4{margin:0;font-size:15px}
.picker{display:none;position:absolute;left:10px;top:60px;z-index:6;width:340px;max-height:70%;padding:12px;border-radius:12px;background:#1c1f2b;color:#e6e9f5;font:13px Roboto,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);flex-direction:column;gap:8px}
.picker.open{display:flex}
.picker input{font:inherit;padding:8px 10px;border:0;border-radius:8px;background:#2b3042;color:#fff}
.picker .list{overflow:auto;display:flex;flex-direction:column;gap:2px;min-height:0}
.picker .it{text-align:left;font:inherit;border:0;border-radius:6px;padding:7px 9px;background:transparent;color:#fff;cursor:pointer}
.picker .it:hover{background:#2b3042}
.picker .it small{display:block;opacity:.6}
.guide{position:absolute;background:#ff2d95;pointer-events:none;display:none;z-index:3}
`;

class SatellitenGrundrissCard extends HTMLElement {
  static getStubConfig() { return { id: newId(), image: '', elements: [] }; }

  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    if (!Array.isArray(this._config.elements)) this._config.elements = [];
    if (!this._editing) { this._elements = this._config.elements.map((e) => ({ ...e })); this._image = this._config.image || ''; }
    if (this._built) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this.$.pen.classList.toggle('show', !!(hass.user && hass.user.is_admin));
    this._updateStates();
    if (!this._autoEdit && /[?&]bearbeiten\b/.test(location.search) && hass.user && hass.user.is_admin) { this._autoEdit = true; this._startEdit(); }
  }

  getCardSize() { return 8; }

  _build() {
    this._built = true;
    const sr = this.attachShadow({ mode: 'open' });
    sr.innerHTML = `<style>${CSS}</style>
<ha-card>
 <div class="wrap" id="wrap">
  <div class="bar" id="bar">
   <b>✥ Grundriss bearbeiten</b>
   <button id="badd" type="button">+ Gerät</button>
   <button id="blights" type="button">+ alle Lampen</button>
   <button id="bimg" type="button">Bild …</button>
   <button id="bundo" type="button">Rückgängig</button>
   <span class="info" id="info"></span>
   <button class="ok" id="bsave" type="button">Speichern</button>
   <button class="no" id="bcancel" type="button">Abbrechen</button>
   <input type="file" id="file" accept="image/*" hidden>
  </div>
  <div class="plan" id="plan"></div>
  <div class="guide" id="gx"></div><div class="guide" id="gy"></div>
  <button class="pen" id="pen" type="button" title="Grundriss bearbeiten"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zm17.7-10.2a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg></button>
  <div class="side" id="side"></div>
  <div class="picker" id="picker"><input id="q" placeholder="Gerät suchen (Name oder Entität) …"><div class="list" id="plist"></div><button id="pclose" type="button" style="font:inherit;border:0;border-radius:8px;padding:7px;background:#2b3042;color:#fff">Schließen</button></div>
 </div>
</ha-card>`;
    this.$ = {};
    sr.querySelectorAll('[id]').forEach((el) => { this.$[el.id] = el; });
    this.$.pen.addEventListener('click', (e) => { e.stopPropagation(); this._editing ? this._cancel() : this._startEdit(); });
    this.$.badd.addEventListener('click', () => this._openPicker());
    this.$.blights.addEventListener('click', () => this._addAllLights());
    this.$.bimg.addEventListener('click', () => this.$.file.click());
    this.$.file.addEventListener('change', () => this._upload());
    this.$.bundo.addEventListener('click', () => this._undo());
    this.$.bsave.addEventListener('click', () => this._save());
    this.$.bcancel.addEventListener('click', () => this._cancel());
    this.$.pclose.addEventListener('click', () => this.$.picker.classList.remove('open'));
    this.$.q.addEventListener('input', () => this._fillPicker());
    this.$.plan.addEventListener('pointerdown', (e) => this._down(e));
    this.$.plan.addEventListener('pointermove', (e) => this._move(e));
    ['pointerup', 'pointercancel'].forEach((t) => this.$.plan.addEventListener(t, (e) => this._up(e)));
    this.addEventListener('keydown', (e) => this._key(e));
    this._render();
  }

  /* ---------- Anzeige ---------- */

  _render() {
    if (!this.$) return;
    const els = this._elements || [];
    const img = this._image;
    let h = img ? `<img src="${esc(img)}" alt="">` : `<div class="empty">${this._hass && this._hass.user && this._hass.user.is_admin
      ? 'Noch kein Grundriss. Stift oben rechts antippen, dann „Bild …“ wählen und ein Bild des Grundrisses hochladen.'
      : 'Noch kein Grundriss eingerichtet.'}</div>`;
    els.forEach((e, i) => {
      const size = SIZES[e.size] || SIZES.m;
      h += `<div class="el" data-i="${i}" style="left:${e.x}%;top:${e.y}%"><div class="dot" style="width:${size}px;height:${size}px"></div><div class="val"></div><div class="nm"></div></div>`;
    });
    this.$.plan.innerHTML = h;
    this.$.plan.classList.toggle('noimg', !img);
    this._last = [];
    this._updateStates(true);
    this._markSel();
  }

  _iconFor(e, st) {
    if (e.icon) return { icon: e.icon };
    if (st && customElements.get('ha-state-icon')) return { state: true };
    return { icon: (st && st.attributes.icon) || FALLBACK_ICON[domainOf(e.entity)] || 'mdi:help-circle-outline' };
  }

  _updateStates(force = false) {
    if (!this.$ || !this._hass) return;
    const nodes = this.$.plan.querySelectorAll('.el');
    nodes.forEach((node) => {
      const i = Number(node.dataset.i);
      const e = this._elements[i];
      if (!e) return;
      const st = this._hass.states[e.entity];
      const key = st ? st.state + '|' + st.last_changed + '|' + JSON.stringify(st.attributes.rgb_color || '') + '|' + (st.attributes.brightness || '') : 'x';
      const sig = key + '|' + JSON.stringify(e);
      if (!force && this._last[i] === sig) return;
      this._last[i] = sig;
      const show = e.show || (['sensor', 'weather'].includes(domainOf(e.entity)) ? 'state' : 'icon');
      const unav = !st || st.state === 'unavailable' || st.state === 'unknown';
      const active = !!st && ACTIVE.includes(st.state);
      node.classList.toggle('on', active);
      node.classList.toggle('off', !!st && !active);
      node.classList.toggle('unav', unav);
      node.classList.toggle('valonly', show === 'state');
      const size = SIZES[e.size] || SIZES.m;
      const dot = node.querySelector('.dot');
      dot.style.display = show === 'state' ? 'none' : '';
      dot.style.width = dot.style.height = size + 'px';
      const ic = this._iconFor(e, st);
      let iconEl = dot.firstElementChild;
      if (ic.state) {
        if (!iconEl || iconEl.tagName !== 'HA-STATE-ICON') { iconEl = document.createElement('ha-state-icon'); dot.replaceChildren(iconEl); }
        iconEl.hass = this._hass; iconEl.stateObj = st;
      } else {
        if (!iconEl || iconEl.tagName !== 'HA-ICON') { iconEl = document.createElement('ha-icon'); dot.replaceChildren(iconEl); }
        iconEl.icon = ic.icon;
      }
      iconEl.style.setProperty('--mdc-icon-size', Math.round(size * 0.58) + 'px');
      if (active && domainOf(e.entity) === 'light' && Array.isArray(st.attributes.rgb_color)) {
        const [r, g, b] = st.attributes.rgb_color;
        dot.style.background = `rgba(${r},${g},${b},.95)`;
        dot.style.boxShadow = `0 0 18px 4px rgba(${r},${g},${b},.45)`;
      } else { dot.style.background = ''; dot.style.boxShadow = ''; }
      const val = node.querySelector('.val');
      if (show === 'state' || show === 'both') {
        val.style.display = '';
        val.textContent = st ? this._fmtState(st) : '–';
      } else val.style.display = 'none';
      const nm = node.querySelector('.nm');
      nm.textContent = e.name || '';
      nm.style.display = e.name ? '' : 'none';
      node.title = (e.name || (st && st.attributes.friendly_name) || e.entity) + (st ? ': ' + this._fmtState(st) : '');
    });
  }

  _fmtState(st) {
    try { if (this._hass.formatEntityState) return this._hass.formatEntityState(st); } catch (e) { /* ignore */ }
    const u = st.attributes.unit_of_measurement;
    return st.state + (u ? ' ' + u : '');
  }

  /* ---------- Bedienung ---------- */

  _act(e) {
    const st = this._hass.states[e.entity];
    const d = domainOf(e.entity);
    const tap = e.tap || 'auto';
    if (tap === 'navigate' && e.navigation_path) { navigate(e.navigation_path); return; }
    if (tap === 'more-info' || !st) { moreInfo(this, e.entity); return; }
    if (tap === 'toggle' || (tap === 'auto' && TOGGLE.includes(d))) {
      this._hass.callService(d === 'cover' ? 'cover' : 'homeassistant', 'toggle', { entity_id: e.entity });
      return;
    }
    if (tap === 'auto' && PRESS[d]) { this._hass.callService(d, PRESS[d], { entity_id: e.entity }); return; }
    moreInfo(this, e.entity);
  }

  _rel(ev) {
    const r = this.$.plan.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * 100, y: (ev.clientY - r.top) / r.height * 100, r };
  }

  _down(ev) {
    const node = ev.target.closest && ev.target.closest('.el');
    if (!node) { if (this._editing) { this._sel = null; this._markSel(); this.$.side.classList.remove('open'); } return; }
    const i = Number(node.dataset.i);
    const e = this._elements[i];
    if (this._editing) {
      ev.preventDefault();
      try { this.$.plan.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      const p = this._rel(ev);
      this._drag = { i, node, dx: e.x - p.x, dy: e.y - p.y, from: { x: e.x, y: e.y }, moved: false };
      this._sel = i; this._markSel(); this._openSide();
      return;
    }
    this._press = { i, at: Date.now(), x: ev.clientX, y: ev.clientY, long: false };
    clearTimeout(this._holdTimer);
    this._holdTimer = setTimeout(() => { if (this._press) { this._press.long = true; moreInfo(this, e.entity); } }, 550);
  }

  _move(ev) {
    if (this._press && Math.hypot(ev.clientX - this._press.x, ev.clientY - this._press.y) > 12) { clearTimeout(this._holdTimer); this._press = null; }
    if (!this._drag) return;
    ev.preventDefault();
    const p = this._rel(ev);
    let x = Math.max(0, Math.min(100, p.x + this._drag.dx)), y = Math.max(0, Math.min(100, p.y + this._drag.dy));
    ({ x, y } = this._snap(this._drag.i, x, y, ev.altKey, p.r));
    const e = this._elements[this._drag.i];
    e.x = r2(x); e.y = r2(y);
    this._drag.node.style.left = e.x + '%'; this._drag.node.style.top = e.y + '%';
    this._drag.moved = true;
    this._info(`${this._label(e)} → links ${e.x} % · oben ${e.y} %`);
  }

  _up() {
    this.$.gx.style.display = this.$.gy.style.display = 'none';
    if (this._drag) {
      if (this._drag.moved) this._hist.push({ type: 'move', i: this._drag.i, from: this._drag.from });
      this._drag = null;
      return;
    }
    clearTimeout(this._holdTimer);
    const p = this._press; this._press = null;
    if (p && !p.long) this._act(this._elements[p.i]);
  }

  _snap(i, x, y, free, r) {
    this.$.gx.style.display = this.$.gy.style.display = 'none';
    if (free) return { x, y };
    let bx = null, by = null;
    this._elements.forEach((o, j) => {
      if (j === i) return;
      const dx = Math.abs(o.x - x), dy = Math.abs(o.y - y);
      if (dx < SNAP && (!bx || dx < bx.d)) bx = { v: o.x, d: dx };
      if (dy < SNAP * (r.width / r.height) && (!by || dy < by.d)) by = { v: o.y, d: dy };
    });
    const top = this.$.plan.offsetTop;
    if (bx) { x = bx.v; Object.assign(this.$.gx.style, { display: 'block', left: (bx.v / 100 * r.width) + 'px', top: top + 'px', width: '1px', height: r.height + 'px' }); }
    if (by) { y = by.v; Object.assign(this.$.gy.style, { display: 'block', top: (top + by.v / 100 * r.height) + 'px', left: '0px', height: '1px', width: r.width + 'px' }); }
    return { x, y };
  }

  _key(e) {
    if (!this._editing || this._sel == null) return;
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      const el = this._elements[this._sel];
      this._hist.push({ type: 'move', i: this._sel, from: { x: el.x, y: el.y } });
      const step = e.shiftKey ? 1 : 0.1;
      el.x = r2(el.x + d[0] * step); el.y = r2(el.y + d[1] * step);
      this._render();
    } else if (e.key === 'Delete') { this._remove(this._sel); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this._undo(); }
  }

  /* ---------- Editor ---------- */

  _label(e) { const st = this._hass && this._hass.states[e.entity]; return e.name || (st && st.attributes.friendly_name) || e.entity; }
  _info(t) { this.$.info.textContent = t || 'Ziehen = verschieben (rastet an anderen ein, Alt = frei) · antippen = Einstellungen · Pfeiltasten feinjustieren'; }

  _startEdit() {
    if (!this._hass || !this._hass.user || !this._hass.user.is_admin) return;
    this._editing = true;
    this._hist = [];
    this._elements = (this._config.elements || []).map((e) => ({ ...e }));
    this._image = this._config.image || '';
    this.$.wrap.classList.add('edit');
    this.setAttribute('tabindex', '0');
    this._info();
    this._render();
  }

  _cancel() {
    this._editing = false;
    this._sel = null;
    this.$.wrap.classList.remove('edit');
    this.$.side.classList.remove('open');
    this.$.picker.classList.remove('open');
    this._elements = (this._config.elements || []).map((e) => ({ ...e }));
    this._image = this._config.image || '';
    this._render();
  }

  _markSel() {
    if (!this.$) return;
    this.$.plan.querySelectorAll('.el').forEach((n) => n.classList.toggle('sel', this._editing && Number(n.dataset.i) === this._sel));
  }

  _openSide() {
    const i = this._sel;
    const e = this._elements[i];
    if (!e) { this.$.side.classList.remove('open'); return; }
    const st = this._hass.states[e.entity];
    const opt = (v, cur, t) => `<option value="${v}"${(cur || '') === v ? ' selected' : ''}>${t}</option>`;
    this.$.side.innerHTML = `
      <h4>${esc(this._label(e))}</h4>
      <div style="opacity:.6;margin-top:-6px">${esc(e.entity)}${st ? '' : ' · nicht gefunden'}</div>
      <label>Name auf dem Plan<input id="sname" value="${esc(e.name || '')}" placeholder="(kein Name)"></label>
      <div class="row">
        <label>Anzeige<select id="sshow">${opt('', e.show, 'automatisch')}${opt('icon', e.show, 'Symbol')}${opt('state', e.show, 'Wert')}${opt('both', e.show, 'Symbol + Wert')}</select></label>
        <label>Größe<select id="ssize">${opt('s', e.size, 'klein')}${opt('', e.size === 'm' ? '' : e.size, 'mittel')}${opt('l', e.size, 'groß')}</select></label>
      </div>
      <label>Antippen<select id="stap">${opt('', e.tap === 'auto' ? '' : e.tap, 'automatisch')}${opt('toggle', e.tap, 'ein/aus')}${opt('more-info', e.tap, 'Details öffnen')}${opt('navigate', e.tap, 'Seite öffnen')}</select></label>
      <label id="snavl" style="${e.tap === 'navigate' ? '' : 'display:none'}">Seite (Pfad)<input id="snav" value="${esc(e.navigation_path || '')}" placeholder="/dashboard/ansicht"></label>
      <label>Symbol (optional)<input id="sicon" value="${esc(e.icon || '')}" placeholder="z. B. mdi:lamp"></label>
      <div class="row"><button id="sdel" type="button" style="background:#7a2e2e">Entfernen</button><button id="sclose" type="button">Fertig</button></div>`;
    this.$.side.classList.add('open');
    const q = (id) => this.$.side.querySelector('#' + id);
    const set = (k, v) => { if (v) e[k] = v; else delete e[k]; this._render(); };
    q('sname').addEventListener('input', (ev) => { set('name', ev.target.value.trim()); });
    q('sshow').addEventListener('change', (ev) => set('show', ev.target.value));
    q('ssize').addEventListener('change', (ev) => set('size', ev.target.value));
    q('stap').addEventListener('change', (ev) => { set('tap', ev.target.value); q('snavl').style.display = ev.target.value === 'navigate' ? '' : 'none'; });
    q('snav').addEventListener('input', (ev) => set('navigation_path', ev.target.value.trim()));
    q('sicon').addEventListener('change', (ev) => set('icon', ev.target.value.trim()));
    q('sdel').addEventListener('click', () => this._remove(i));
    q('sclose').addEventListener('click', () => { this.$.side.classList.remove('open'); this._sel = null; this._markSel(); });
  }

  _remove(i) {
    const e = this._elements[i];
    if (!e) return;
    this._hist.push({ type: 'remove', i, el: { ...e } });
    this._elements.splice(i, 1);
    this._sel = null;
    this.$.side.classList.remove('open');
    this._render();
    this._info(`${this._label(e)} entfernt (Rückgängig möglich).`);
  }

  _undo() {
    const h = (this._hist || []).pop();
    if (!h) { this._info('Nichts rückgängig zu machen.'); return; }
    if (h.type === 'move' && this._elements[h.i]) Object.assign(this._elements[h.i], h.from);
    else if (h.type === 'remove') this._elements.splice(h.i, 0, h.el);
    else if (h.type === 'add') this._elements.splice(h.i, h.n || 1);
    else if (h.type === 'image') this._image = h.from;
    this._render();
    this._info();
  }

  _freeSpot() {
    // Raster in der Mitte: erster Platz, auf dem noch nichts liegt
    for (let row = 0; row < 12; row++) for (let col = 0; col < 12; col++) {
      const x = 8 + col * 7.5, y = 8 + row * 7.5;
      if (!this._elements.some((e) => Math.abs(e.x - x) < 3 && Math.abs(e.y - y) < 3)) return { x, y };
    }
    return { x: 50, y: 50 };
  }

  _add(entity) {
    const spot = this._freeSpot();
    this._elements.push({ entity, x: spot.x, y: spot.y });
    this._hist.push({ type: 'add', i: this._elements.length - 1, n: 1 });
    this._sel = this._elements.length - 1;
    this._render();
    this._openSide();
    this._info(`${this._label({ entity })} hinzugefügt – jetzt an die richtige Stelle ziehen.`);
  }

  _addAllLights() {
    const have = new Set(this._elements.map((e) => e.entity));
    const lights = Object.keys(this._hass.states).filter((id) => id.startsWith('light.') && !have.has(id)).sort();
    if (!lights.length) { this._info('Alle Lampen sind schon auf dem Plan.'); return; }
    const start = this._elements.length;
    lights.forEach((id) => { const s = this._freeSpot(); this._elements.push({ entity: id, x: s.x, y: s.y }); });
    this._hist.push({ type: 'add', i: start, n: lights.length });
    this._render();
    this._info(`${lights.length} Lampen oben links abgelegt – jetzt an die richtigen Stellen ziehen.`);
  }

  _openPicker() {
    this.$.picker.classList.add('open');
    this.$.q.value = '';
    this._fillPicker();
    setTimeout(() => this.$.q.focus(), 50);
  }

  _fillPicker() {
    const q = this.$.q.value.trim().toLowerCase();
    const have = new Set(this._elements.map((e) => e.entity));
    const rows = Object.values(this._hass.states)
      .filter((s) => !have.has(s.entity_id))
      .map((s) => ({ id: s.entity_id, name: s.attributes.friendly_name || s.entity_id }))
      .filter((s) => !q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .slice(0, 80);
    this.$.plist.innerHTML = rows.map((r) => `<button class="it" type="button" data-id="${esc(r.id)}">${esc(r.name)}<small>${esc(r.id)}</small></button>`).join('') || '<div style="opacity:.6;padding:6px">Nichts gefunden.</div>';
    this.$.plist.querySelectorAll('.it').forEach((b) => b.addEventListener('click', () => { this.$.picker.classList.remove('open'); this._add(b.dataset.id); }));
  }

  async _upload() {
    const f = this.$.file.files && this.$.file.files[0];
    this.$.file.value = '';
    if (!f) return;
    this._info('Lade Bild hoch …');
    try {
      const url = await uploadImage(this._hass, f);
      this._hist.push({ type: 'image', from: this._image });
      this._image = url;
      this._render();
      this._info('Bild übernommen – Speichern nicht vergessen.');
    } catch (err) { this._info('Fehler: ' + (err && err.message || err)); }
  }

  async _save() {
    this._info('Speichere …');
    const id = this._config.id;
    const dash = currentDashboard();
    const elements = this._elements.map((e) => ({ ...e }));
    const image = this._image;
    try {
      let found = false;
      await editLovelace(this._hass, dash === 'lovelace' ? null : dash, (cfg) => {
        (function walk(o) {
          if (found) return;
          if (Array.isArray(o)) { o.forEach(walk); return; }
          if (!o || typeof o !== 'object') return;
          if (o.type === 'custom:satelliten-grundriss-card' && (id ? o.id === id : true)) {
            o.elements = elements; o.image = image; if (!o.id) o.id = id || newId(); found = true; return;
          }
          Object.values(o).forEach(walk);
        })(cfg);
        if (!found) throw new Error('Karte im Dashboard nicht gefunden');
        return cfg;
      });
      this._config = { ...this._config, elements, image };
      this._editing = false;
      this.$.wrap.classList.remove('edit');
      this.$.side.classList.remove('open');
      this._render();
    } catch (err) { this._info('Fehler beim Speichern: ' + (err && err.message || err)); }
  }
}

if (!customElements.get('satelliten-grundriss-card')) {
  customElements.define('satelliten-grundriss-card', SatellitenGrundrissCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'satelliten-grundriss-card', name: 'HA Satelliten: Grundriss', description: 'Grundriss-Bild mit Geräten und eingebautem Editor' });
}
