/* HA Satelliten – Helligkeit eines Satelliten (Tablet, Pi-Panel) bedienen.
 * Bildschirm an/aus, Helligkeit, Automatik nach Umgebungslicht mit Kurve und Lichtsensor.
 *
 * type: custom:satelliten-helligkeit-card
 * satellite: tablet_sm_p600_16ab   (leer = dieser Satellit; gibt es keinen, alle)
 */
import { CURVE, brightnessFor, esc, loadSatellites, moreInfo, thisSatellite } from './shared.js';

const CSS = `
:host{display:block}
ha-card{padding:16px;display:flex;flex-direction:column;gap:18px}
.sat{display:flex;flex-direction:column;gap:12px}
.sat+.sat{border-top:1px solid var(--divider-color,#3334);padding-top:16px}
.hd{display:flex;align-items:baseline;gap:10px}
.hd .n{font-size:18px;font-weight:500;flex-grow:1}
.hd .s{color:var(--secondary-text-color);font-size:13px}
.row{display:flex;align-items:center;gap:12px;min-height:36px}
.row .l{flex:0 0 170px;color:var(--primary-text-color)}
.row input[type=range]{flex-grow:1;accent-color:var(--primary-color,#03a9f4)}
.row .v{flex:0 0 62px;text-align:right;font-variant-numeric:tabular-nums;color:var(--secondary-text-color)}
.row select{flex-grow:1;font:inherit;padding:6px 8px;border-radius:8px;border:1px solid var(--divider-color,#555);background:var(--card-background-color);color:var(--primary-text-color)}
.tg{position:relative;width:46px;height:26px;border-radius:999px;border:0;background:var(--disabled-color,#8a8f99);cursor:pointer;flex-shrink:0;padding:0}
.tg::after{content:'';position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .2s}
.tg.on{background:var(--primary-color,#03a9f4)}.tg.on::after{left:23px}
.curve{display:flex;gap:14px;align-items:center}
.curve svg{flex:0 0 220px;height:110px;background:rgba(127,127,127,.08);border-radius:10px}
.hint{font-size:13px;color:var(--secondary-text-color);line-height:1.4}
.auto-only{transition:opacity .2s}
.dis{opacity:.45;pointer-events:none}
.empty{color:var(--secondary-text-color)}
a{color:var(--primary-color,#03a9f4);cursor:pointer}
`;

class SatellitenHelligkeitCard extends HTMLElement {
  setConfig(config) { this._config = { ...(config || {}) }; this._sats = null; if (this._hass) this._load(); }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this.shadowRoot) { this.attachShadow({ mode: 'open' }); }
    if (first) this._load();
    else this._update();
  }
  getCardSize() { return 6; }

  async _load() {
    const all = await loadSatellites(this._hass, true);
    this._allSats = all;
    const want = this._config.satellite || thisSatellite();
    let list = all;
    if (want) { const one = all.filter((s) => s.id === want); if (one.length) list = one; }
    if (this._config.satellites) list = all.filter((s) => this._config.satellites.includes(s.id));
    this._sats = list;
    this._renderAll();
  }

  _st(s, key) { const id = s.entities[key]; return id ? this._hass.states[id] : null; }
  _num(s, key) { const st = this._st(s, key); const v = st ? Number(st.state) : NaN; return Number.isFinite(v) ? v : null; }

  _renderAll() {
    const sats = this._sats || [];
    let h = `<style>${CSS}</style><ha-card>`;
    if (this._config.title) h += `<div style="font-size:20px;font-weight:500">${esc(this._config.title)}</div>`;
    if (!sats.length) h += '<div class="empty">Kein Satellit mit Bildschirm gefunden. Tablets und Pi-Panels erscheinen hier, sobald sie über MQTT verbunden sind.</div>';
    sats.forEach((s, i) => {
      const has = (k) => !!s.entities[k];
      h += `<div class="sat" data-i="${i}">
        <div class="hd"><span class="n">${esc(s.name)}</span><span class="s" data-f="status"></span></div>
        ${has('screen') ? `<div class="row"><span class="l">Bildschirm</span><button class="tg" data-k="screen" type="button" aria-label="Bildschirm"></button></div>` : ''}
        ${has('auto') ? `<div class="row"><span class="l">Helligkeit automatisch</span><button class="tg" data-k="auto" type="button" aria-label="Helligkeit automatisch"></button><span class="hint" data-f="lux"></span></div>` : ''}
        ${has('brightness') ? `<div class="row man"><span class="l">Helligkeit</span><input type="range" min="1" max="100" step="1" data-k="brightness"><span class="v" data-v="brightness"></span></div>` : ''}
        ${has('light_source') ? `<div class="row auto-only"><span class="l">Lichtsensor</span><select data-k="light_source"></select></div>` : ''}
        ${has('auto_min') ? `
        <div class="curve auto-only"><svg viewBox="0 0 220 110" data-f="graph"></svg><div class="hint">Kurve der Automatik: links dunkler Raum, rechts heller Raum. Der Punkt zeigt das aktuelle Licht.</div></div>
        <div class="row auto-only"><span class="l">Bei Dunkelheit</span><input type="range" min="${CURVE.minLow}" max="${CURVE.minHigh}" step="1" data-k="auto_min"><span class="v" data-v="auto_min"></span></div>
        <div class="row auto-only"><span class="l">Bei hellem Raum</span><input type="range" min="${CURVE.maxLow}" max="${CURVE.maxHigh}" step="1" data-k="auto_max"><span class="v" data-v="auto_max"></span></div>
        <div class="row auto-only"><span class="l">Volle Helligkeit ab</span><input type="range" min="${CURVE.luxLow}" max="${CURVE.luxHigh}" step="50" data-k="auto_full_lux"><span class="v" data-v="auto_full_lux"></span></div>` : ''}
        <div class="hint"><a data-more="brightness">Verlauf und Details</a></div>
      </div>`;
    });
    h += '</ha-card>';
    this.shadowRoot.innerHTML = h;
    this.shadowRoot.querySelectorAll('.sat').forEach((node) => {
      const s = sats[Number(node.dataset.i)];
      node.querySelectorAll('.tg').forEach((b) => b.addEventListener('click', () => {
        const st = this._st(s, b.dataset.k); if (!st) return;
        this._hass.callService('switch', st.state === 'on' ? 'turn_off' : 'turn_on', { entity_id: st.entity_id });
      }));
      node.querySelectorAll('input[type=range]').forEach((r) => {
        r.addEventListener('input', () => { this._editing = r; this._showVal(node, s, r.dataset.k, Number(r.value)); });
        r.addEventListener('change', () => {
          this._editing = null;
          const st = this._st(s, r.dataset.k); if (!st) return;
          this._hass.callService('number', 'set_value', { entity_id: st.entity_id, value: Number(r.value) });
        });
      });
      const sel = node.querySelector('select[data-k=light_source]');
      if (sel) sel.addEventListener('change', () => {
        const st = this._st(s, 'light_source'); if (!st) return;
        this._hass.callService('select', 'select_option', { entity_id: st.entity_id, option: sel.value });
      });
      const more = node.querySelector('[data-more]');
      if (more) more.addEventListener('click', () => moreInfo(this, s.entities.brightness));
    });
    this._sig = null;
    this._update();
  }

  _showVal(node, s, k, v) {
    const el = node.querySelector(`[data-v=${k}]`);
    if (el) el.textContent = k === 'auto_full_lux' ? `${v} lx` : `${v} %`;
    if (k.startsWith('auto_')) this._graph(node, s, { [k]: v });
  }

  _update() {
    if (!this._sats || !this.shadowRoot) return;
    const sig = JSON.stringify(this._sats.map((s) => Object.values(s.entities).map((id) => { const st = this._hass.states[id]; return st ? st.state : ''; })));
    if (sig === this._sig) return;
    this._sig = sig;
    this.shadowRoot.querySelectorAll('.sat').forEach((node) => {
      const s = this._sats[Number(node.dataset.i)];
      const autoOn = (this._st(s, 'auto') || {}).state === 'on';
      node.querySelectorAll('.tg').forEach((b) => { const st = this._st(s, b.dataset.k); b.classList.toggle('on', !!st && st.state === 'on'); });
      node.querySelectorAll('input[type=range]').forEach((r) => {
        const v = this._num(s, r.dataset.k);
        if (v != null && r !== this._editing) r.value = v;
        if (v != null) this._showVal(node, s, r.dataset.k, v);
      });
      const man = node.querySelector('.row.man');
      if (man) {
        man.classList.toggle('dis', autoOn);
        man.querySelector('.l').textContent = autoOn ? 'Helligkeit (Automatik)' : 'Helligkeit';
      }
      node.querySelectorAll('.auto-only').forEach((el) => el.classList.toggle('dis', !autoOn));
      const ls = this._st(s, 'light_source');
      const sel = node.querySelector('select[data-k=light_source]');
      if (sel && ls) {
        const opts = ls.attributes.options || [];
        sel.innerHTML = opts.map((o) => `<option${o === ls.state ? ' selected' : ''}>${esc(o)}</option>`).join('');
      }
      const lux = this._luxOf(s);
      const luxEl = node.querySelector('[data-f=lux]');
      if (luxEl) luxEl.textContent = lux != null ? `Umgebungslicht ${lux < 10 ? lux.toFixed(1).replace('.', ',') : Math.round(lux)} lx` : (ls ? 'kein Lichtsensor gewählt' : '');
      const status = node.querySelector('[data-f=status]');
      const scr = this._st(s, 'screen');
      if (status) status.textContent = !scr || scr.state === 'unavailable' ? 'nicht erreichbar' : '';
      this._graph(node, s, {});
    });
  }

  /* Umgebungslicht: eigener Sensor, sonst der des gewählten Satelliten */
  _luxOf(s) {
    const own = this._num(s, 'illuminance');
    if (own != null) return own;
    const ls = this._st(s, 'light_source');
    if (!ls) return null;
    const other = (this._allSats || this._sats || []).find((o) => o.name === ls.state || o.id === ls.state);
    if (other) return this._num(other, 'illuminance');
    const any = Object.values(this._hass.states).find((st) => st.attributes.device_class === 'illuminance' && (st.attributes.friendly_name || '').startsWith(ls.state));
    return any && Number.isFinite(Number(any.state)) ? Number(any.state) : null;
  }

  _graph(node, s, over) {
    const svg = node.querySelector('[data-f=graph]');
    if (!svg) return;
    const min = over.auto_min ?? this._num(s, 'auto_min') ?? 5;
    const max = over.auto_max ?? this._num(s, 'auto_max') ?? 100;
    const full = over.auto_full_lux ?? this._num(s, 'auto_full_lux') ?? 600;
    const W = 220, H = 110, pad = 12, top = 2000;
    const xOf = (lux) => pad + (W - 2 * pad) * Math.log1p(lux) / Math.log1p(top);
    const yOf = (pct) => H - pad - (H - 2 * pad) * pct / 100;
    let d = '';
    for (let i = 0; i <= 60; i++) {
      const lux = Math.expm1(Math.log1p(top) * i / 60);
      d += (i ? 'L' : 'M') + xOf(lux).toFixed(1) + ' ' + yOf(brightnessFor(lux, min, max, full)).toFixed(1);
    }
    const lux = this._luxOf(s);
    const dot = lux != null ? `<circle cx="${xOf(lux).toFixed(1)}" cy="${yOf(brightnessFor(lux, min, max, full)).toFixed(1)}" r="5" style="fill:var(--accent-color,#ff9800)"/>` : '';
    svg.innerHTML = `<path d="M${pad} ${H - pad}H${W - pad}" stroke="currentColor" stroke-opacity=".2"/><path d="${d}" fill="none" style="stroke:var(--primary-color,#03a9f4)" stroke-width="2.5"/>${dot}
      <text x="${pad}" y="${H - 2}" font-size="9" fill="currentColor" opacity=".6">dunkel</text><text x="${W - pad}" y="${H - 2}" font-size="9" fill="currentColor" opacity=".6" text-anchor="end">hell</text>`;
  }
}

if (!customElements.get('satelliten-helligkeit-card')) {
  customElements.define('satelliten-helligkeit-card', SatellitenHelligkeitCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'satelliten-helligkeit-card', name: 'HA Satelliten: Helligkeit', description: 'Bildschirm, Helligkeit und Automatik eines Wand-Tablets einstellen' });
}
