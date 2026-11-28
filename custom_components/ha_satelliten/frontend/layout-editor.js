/* HA Satelliten – Layout-Editor für Grundrisse aus „picture-elements“-Karten.
 * Elemente mit der Maus oder dem Finger verschieben, mit Einrasten an anderen Elementen.
 * Starten: Knopf „✥ Layout“ in der Kopfzeile (nur Admins, nur auf den in „HA Satelliten“
 * eingetragenen Dashboards), Adresse mit ?layout oder Alt+Shift+L.
 * Für die Grundriss-Karte von HA Satelliten gibt es einen eigenen Editor in der Karte.
 */
import { getHass, loadSettings } from './shared.js';

(() => {
  if (window.__glEditorLoaded) return;
  window.__glEditorLoaded = true;

  let PATHS = [];
  const refreshPaths = async () => {
    const s = await loadSettings(getHass());
    if (!s) return;
    PATHS = [...new Set([...(s.editor_dashboards || []), ...((s.dashboards || []).map((d) => d.dashboard))])];
  };
  setInterval(refreshPaths, 60000);
  setTimeout(refreshPaths, 1000);

  const SNAP = 0.4; // Prozent
  const deep = (root, sel, out = []) => {
    root.querySelectorAll('*').forEach(e => {
      if (e.matches(sel)) out.push(e);
      if (e.shadowRoot) deep(e.shadowRoot, sel, out);
    });
    return out;
  };
  const hass = () => getHass();
  const pct = v => parseFloat(String(v).replace('%', ''));
  const fmt = v => (Math.round(v * 100) / 100) + '%';
  const urlPath = () => location.pathname.split('/')[1];
  const label = c => c.title || c.entity || c.icon || c.type;
  let st = null;

  const planCard = () => deep(document, 'hui-picture-elements-card')
    .filter(c => { const cf = c._config || c.config; return cf && typeof cf.image === 'string' && c.getBoundingClientRect().width > 0; })
    .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  const refRect = card => {
    const r = card.shadowRoot.querySelector('#root') ||
      deep(card.shadowRoot, 'img').find(i => i.getBoundingClientRect().width > 50);
    return r.getBoundingClientRect();
  };
  const collect = card => [...card.shadowRoot.querySelectorAll('*')]
    .filter(e => /^HUI-.*-ELEMENT$/.test(e.tagName) && e.tagName !== 'HUI-CONDITIONAL-ELEMENT')
    .filter(e => {
      const c = e._config || {};
      const s = c.style || {};
      return s['pointer-events'] !== 'none' && s.left && s.top && e.getBoundingClientRect().width > 2;
    });

  // ---------- UI ----------
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:100000;background:#1c1f2b;color:#e6e9f5;border:1px solid #4f8cff;border-radius:10px;padding:8px 12px;font:13px Roboto,Segoe UI,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);display:none;gap:8px;align-items:center;flex-wrap:wrap;max-width:96vw';
  const btn = (t, f, bg) => {
    const b = document.createElement('button');
    b.textContent = t;
    b.style.cssText = `background:${bg || '#2b3042'};color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;font:inherit`;
    b.onclick = e => { e.stopPropagation(); f(); };
    return b;
  };
  const info = document.createElement('span');
  info.style.cssText = 'min-width:260px;opacity:.9';
  const title = document.createElement('b');
  title.textContent = '✥ Layout-Editor';
  title.title = 'Leiste verschieben: hier ziehen';
  title.style.cssText = 'cursor:move;user-select:none';
  title.addEventListener('pointerdown', ev => {
    ev.stopPropagation(); ev.preventDefault();
    const r = bar.getBoundingClientRect();
    const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
    const mv = m => { const bw = bar.offsetWidth, bh = bar.offsetHeight; bar.style.left = Math.max(0, Math.min(innerWidth - bw, m.clientX - ox)) + 'px'; bar.style.top = Math.max(0, Math.min(innerHeight - bh, m.clientY - oy)) + 'px'; bar.style.transform = 'none'; };
    const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
  });
  bar.append(title, info,
    btn('Versteckte zeigen', () => showHidden()),
    btn('Rückgängig', () => undo()),
    btn('Speichern', () => save(), '#2e7d32'),
    btn('Verwerfen', () => location.reload(), '#7a2e2e'),
    btn('Beenden', () => stop()));
  const guideX = document.createElement('div');
  const guideY = document.createElement('div');
  [guideX, guideY].forEach(g => { g.style.cssText = 'position:fixed;z-index:99999;background:#ff2d95;pointer-events:none;display:none'; });
  const hl = document.createElement('div');
  hl.style.cssText = 'position:fixed;z-index:99998;border:2px solid #4f8cff;border-radius:8px;pointer-events:none;display:none';
  const help = 'Ziehen = verschieben · rastet mittig (rosa) oder links-/rechtsbündig (blau) an anderen Elementen ein (Alt = frei) · Pfeile 0,1 % (Shift 1 %) · Strg+Z';
  const setInfo = t => { info.textContent = t || help; };

  const mount = () => { if (!bar.isConnected) document.body.append(bar, guideX, guideY, hl); };

  // Editor-Knopf in der Kopfzeile direkt hinter dem Titel (nur Admins, nur auf den eingetragenen Dashboards)
  const fab = document.createElement('button');
  fab.textContent = '✥ Layout';
  fab.title = 'Layout-Editor öffnen/schließen (Alt+Shift+L)';
  fab.style.cssText = 'margin-left:14px;vertical-align:middle;height:30px;padding:0 12px;border-radius:15px;border:1px solid #4f8cff;background:transparent;color:#8fb4ff;font:500 14px Roboto,Segoe UI,sans-serif;cursor:pointer;opacity:.8;white-space:nowrap';
  fab.onmouseenter = () => { fab.style.opacity = '1'; fab.style.background = 'rgba(79,140,255,.15)'; };
  fab.onmouseleave = () => { fab.style.opacity = '.8'; fab.style.background = st ? 'rgba(79,140,255,.25)' : 'transparent'; };
  fab.onclick = e => { e.stopPropagation(); e.preventDefault(); st ? stop() : start(); };
  const titleEl = () => {
    try {
      const main = document.querySelector('home-assistant').shadowRoot.querySelector('home-assistant-main');
      const panel = main.shadowRoot.querySelector('ha-panel-lovelace');
      const root = panel.shadowRoot.querySelector('hui-root');
      return root.shadowRoot.querySelector('.main-title');
    } catch (err) { return null; }
  };
  setInterval(() => {
    const h = hass();
    const show = !!(h && h.user && h.user.is_admin && PATHS.includes(urlPath()));
    if (!show) { if (fab.isConnected) fab.remove(); return; }
    const t = titleEl();
    if (t && fab.parentElement !== t) t.append(fab);
    fab.style.background = st ? 'rgba(79,140,255,.25)' : 'transparent';
  }, 800);

  // ---------- core ----------
  const posOf = el => {
    const m = st.moves.get(el);
    if (m) return m.cur;
    const s = (el._config || {}).style || {};
    return { l: pct(s.left), t: pct(s.top) };
  };
  const track = el => {
    if (!st.moves.has(el)) {
      const c = el._config;
      st.moves.set(el, {
        key: { type: c.type, entity: c.entity || '', title: c.title || '', icon: c.icon || '' },
        orig: { ls: c.style.left, ts: c.style.top },
        cur: { l: pct(c.style.left), t: pct(c.style.top) },
      });
    }
    return st.moves.get(el);
  };
  const place = (el, l, t) => {
    const m = track(el);
    m.cur = { l, t };
    el.style.left = fmt(l);
    el.style.top = fmt(t);
  };
  const highlight = el => {
    if (!el) { hl.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { display: 'block', left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' });
  };
  const describe = el => {
    const p = posOf(el);
    setInfo(`${label(el._config)}  →  links ${fmt(p.l)} · oben ${fmt(p.t)}` + (st.align ? `  ·  ${st.align}` : ''));
  };

  const start = async () => {
    const h = hass();
    if (!h || !h.user || !h.user.is_admin) return;
    if (!PATHS.includes(urlPath())) await refreshPaths();
    if (!PATHS.includes(urlPath())) return;
    let card = null;
    for (let i = 0; i < 60 && !card; i++) { card = planCard(); if (!card) await new Promise(r => setTimeout(r, 250)); }
    if (!card) return;
    st = { card, els: collect(card), moves: new Map(), hist: [], sel: null, drag: null, image: (card._config || {}).image };
    mount();
    bar.style.display = 'flex';
    setInfo();
  };
  const stop = () => {
    st = null;
    bar.style.display = 'none';
    guideX.style.display = guideY.style.display = 'none';
    highlight(null);
  };
  const showHidden = async () => {
    if (!st) return;
    if (st.moves.size) { setInfo('Erst speichern, dann versteckte Elemente einblenden.'); return; }
    const cfg = st.card._config;
    const flat = [];
    const walk = els => els.forEach(e => e.type === 'conditional' ? walk(e.elements || []) : flat.push(e));
    walk(cfg.elements);
    st.card.setConfig({ ...cfg, elements: flat });
    await new Promise(r => setTimeout(r, 800));
    st.els = collect(st.card);
    setInfo('Alle Zustände eingeblendet. Nur zum Verschieben – Speichern ändert nur Positionen.');
  };
  const undo = () => {
    if (!st || !st.hist.length) return;
    const { el, from } = st.hist.pop();
    place(el, from.l, from.t);
    st.sel = el; highlight(el); describe(el);
  };

  // Einrasten: mittig, linksbündig, rechtsbündig (bzw. oben/unten bündig)
  const box = (o, rr) => {
    const r = o.getBoundingClientRect();
    return { x1: (r.left - rr.left) / rr.width * 100, x2: (r.right - rr.left) / rr.width * 100, y1: (r.top - rr.top) / rr.height * 100, y2: (r.bottom - rr.top) / rr.height * 100 };
  };
  const snap = (el, l, t, free) => {
    guideX.style.display = guideY.style.display = 'none';
    st.align = '';
    if (free) return { l, t };
    const rr = refRect(st.card);
    const me = box(el, rr);
    const hw = (me.x2 - me.x1) / 2, hh = (me.y2 - me.y1) / 2;
    let bx = null, by = null;
    for (const o of st.els) {
      if (o === el) continue;
      const p = posOf(o), b = box(o, rr);
      const cx = [[p.l, p.l, 'mittig'], [b.x1 + hw, b.x1, 'linksbündig'], [b.x2 - hw, b.x2, 'rechtsbündig']];
      const cy = [[p.t, p.t, 'mittig'], [b.y1 + hh, b.y1, 'oben bündig'], [b.y2 - hh, b.y2, 'unten bündig']];
      for (const [v, line, name] of cx) { const d = Math.abs(v - l); if (d < SNAP && (!bx || d < bx.d)) bx = { v, line, name, d }; }
      for (const [v, line, name] of cy) { const d = Math.abs(v - t); if (d < SNAP * 1.6 && (!by || d < by.d)) by = { v, line, name, d }; }
    }
    const parts = [];
    if (bx) {
      l = bx.v; parts.push('waagerecht ' + bx.name);
      Object.assign(guideX.style, { display: 'block', left: rr.left + rr.width * bx.line / 100 + 'px', top: rr.top + 'px', width: '1px', height: rr.height + 'px', background: bx.name === 'mittig' ? '#ff2d95' : '#20d0ff' });
    }
    if (by) {
      t = by.v; parts.push('senkrecht ' + by.name);
      Object.assign(guideY.style, { display: 'block', top: rr.top + rr.height * by.line / 100 + 'px', left: rr.left + 'px', height: '1px', width: rr.width + 'px', background: by.name === 'mittig' ? '#ff2d95' : '#20d0ff' });
    }
    st.align = parts.join(', ');
    return { l, t };
  };

  const hitEl = e => {
    const path = e.composedPath();
    return st.els.find(el => path.includes(el));
  };
  const inPlan = e => st && e.composedPath().includes(st.card) && !e.composedPath().includes(bar);

  // block HA tap/hold actions inside the plan while editing
  ['click', 'dblclick', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu', 'pointerup'].forEach(type =>
    window.addEventListener(type, e => {
      if (st && inPlan(e)) {
        if (type === 'pointerup') endDrag(e);
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }, true));

  window.addEventListener('pointerdown', e => {
    if (!st || !inPlan(e)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const el = hitEl(e);
    if (!el) return;
    const rr = refRect(st.card);
    const p = posOf(el);
    const px = (e.clientX - rr.left) / rr.width * 100;
    const py = (e.clientY - rr.top) / rr.height * 100;
    st.sel = el;
    st.align = '';
    st.drag = { el, dx: p.l - px, dy: p.t - py, from: { ...p }, moved: false };
    highlight(el); describe(el);
  }, true);

  window.addEventListener('pointermove', e => {
    if (!st) return;
    if (!st.drag) {
      if (inPlan(e)) { const el = hitEl(e); highlight(el || st.sel); }
      return;
    }
    e.preventDefault();
    const rr = refRect(st.card);
    let l = (e.clientX - rr.left) / rr.width * 100 + st.drag.dx;
    let t = (e.clientY - rr.top) / rr.height * 100 + st.drag.dy;
    ({ l, t } = snap(st.drag.el, l, t, e.altKey));
    place(st.drag.el, l, t);
    st.drag.moved = true;
    highlight(st.drag.el); describe(st.drag.el);
  }, true);

  const endDrag = () => {
    if (!st || !st.drag) return;
    if (st.drag.moved) st.hist.push({ el: st.drag.el, from: st.drag.from });
    st.drag = null;
    guideX.style.display = guideY.style.display = 'none';
  };
  window.addEventListener('pointercancel', endDrag, true);

  window.addEventListener('keydown', e => {
    if (e.altKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); st ? stop() : start(); return; }
    if (!st) return;
    if (e.key === 'Escape') { stop(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d && st.sel) {
      e.preventDefault();
      const step = e.shiftKey ? 1 : 0.1;
      st.align = '';
      const p = posOf(st.sel);
      st.hist.push({ el: st.sel, from: { ...p } });
      place(st.sel, p.l + d[0] * step, p.t + d[1] * step);
      highlight(st.sel); describe(st.sel);
    }
  }, true);

  const save = async () => {
    if (!st) return;
    const changed = [...st.moves.values()].filter(m => fmt(m.cur.l) !== m.orig.ls || fmt(m.cur.t) !== m.orig.ts);
    if (!changed.length) { setInfo('Nichts geändert.'); return; }
    const h = hass();
    const url_path = urlPath();
    setInfo('Speichere …');
    try {
      const cfg = await h.callWS({ type: 'lovelace/config', url_path });
      const cards = [];
      (function walk(o) {
        if (Array.isArray(o)) o.forEach(walk);
        else if (o && typeof o === 'object') {
          if (o.type === 'picture-elements' && typeof o.image === 'string') cards.push(o);
          Object.values(o).forEach(walk);
        }
      })(cfg);
      const target = cards.find(c => c.image === st.image) || (cards.length === 1 ? cards[0] : null);
      if (!target) throw new Error('Grundriss-Karte nicht gefunden');
      const flat = [];
      (function w(els) { els.forEach(e => e.type === 'conditional' ? w(e.elements || []) : flat.push(e)); })(target.elements);
      let n = 0;
      const miss = [];
      for (const m of changed) {
        const k = m.key;
        const same = e => e.style && e.style.left === m.orig.ls && e.style.top === m.orig.ts;
        const hits = flat.filter(e => e.type === k.type && (e.entity || '') === k.entity && (e.title || '') === k.title && (e.icon || '') === k.icon && same(e));
        if (!hits.length) { miss.push(label(k)); continue; }
        // andere Zustände an derselben Stelle (gleiche Position, anderer Zustand) mitnehmen
        const alts = flat.filter(e => !hits.includes(e) && same(e) && e.type === k.type && ((k.entity && e.entity === k.entity) || (k.title && e.title && e.title.split(' (')[1] === (k.title.split(' (')[1] || '§'))));
        const glows = k.entity ? flat.filter(e => e.type === 'image' && e.entity === k.entity && e.style && e.style['pointer-events'] === 'none' && same(e)) : [];
        [...hits, ...alts, ...glows].forEach(e => { e.style.left = fmt(m.cur.l); e.style.top = fmt(m.cur.t); n++; });
      }
      await h.callWS({ type: 'lovelace/config/save', url_path, config: cfg });
      setInfo(`Gespeichert ✓ (${n} Einträge)` + (miss.length ? ` · nicht gefunden: ${miss.join(', ')}` : '') + ' – lade neu …');
      setTimeout(() => location.reload(), 1500);
    } catch (err) {
      setInfo('Fehler beim Speichern: ' + (err && err.message || err));
    }
  };

  // auto-start with ?layout
  const maybeStart = () => { if (!st && /[?&]layout\b/.test(location.search)) start(); };
  window.addEventListener('location-changed', () => setTimeout(maybeStart, 500));
  setTimeout(maybeStart, 1500);
})();
