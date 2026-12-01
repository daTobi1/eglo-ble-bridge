/* HA Satelliten – Layout-Editor für Grundrisse aus „picture-elements“-Karten.
 * Elemente mit der Maus oder dem Finger verschieben, mit Einrasten an anderen Elementen,
 * und wie in Word formatieren: Schriftart, Größe, fett/kursiv/unterstrichen, Ausrichtung,
 * Kästchen (Hintergrund, Abstand, Breite, Ecken, Rahmen, Schatten), Symbol wählen,
 * Symbolgröße/-farbe, Format übertragen, mehrere Elemente ausrichten und verteilen.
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
  const isIcon = el => /ICON/.test(el.tagName) || !!(el._config && el._config.type === 'state-icon');
  const domainOf = el => String((el._config || {}).entity || '').split('.')[0];
  let st = null;

  // Formatierungen, die der Editor setzt (Schlüssel im style des Elements)
  const ICON_COLOR_KEYS = ['--state-icon-color', '--state-active-color', '--state-inactive-color'];
  const FMT_KEYS = ['font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-align', 'color',
    'background', 'padding', 'border-radius', 'border', 'box-shadow', 'width', 'box-sizing', 'opacity', '--mdc-icon-size', ...ICON_COLOR_KEYS];
  // Symbolfarbe: reine Symbole (type: icon) nehmen die Schriftfarbe, Zustandssymbole die Zustandsfarben von HA
  // (--state-<domain>[-<device_class>]-<zustand>-color, dann -active/-inactive, dann allgemein)
  const iconColorKeys = el => {
    const c = el._config || {};
    if (c.type === 'icon') return ['color'];
    const d = domainOf(el);
    if (!d) return ICON_COLOR_KEYS;
    const h = hass();
    const so = h && h.states[c.entity];
    const dc = so && so.attributes.device_class;
    const states = [...new Set(['on', 'off', so && so.state].filter(Boolean))];
    const keys = [...ICON_COLOR_KEYS, `--state-${d}-active-color`, `--state-${d}-inactive-color`];
    states.forEach(x => { keys.push(`--state-${d}-${x}-color`); if (dc) keys.push(`--state-${d}-${dc}-${x}-color`); });
    return keys;
  };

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

  // ---------- Farben ----------
  const probe = document.createElement('span');
  const rgba = v => {
    if (!v) return null;
    probe.style.color = '';
    probe.style.color = v;
    if (!probe.style.color) return null;
    if (!probe.isConnected) { probe.style.display = 'none'; document.body.append(probe); }
    const m = getComputedStyle(probe).color.match(/[\d.]+/g) || [];
    return { r: +m[0] || 0, g: +m[1] || 0, b: +m[2] || 0, a: m[3] === undefined ? 1 : +m[3] };
  };
  const hex = c => '#' + [c.r, c.g, c.b].map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
  const fromHex = h => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
  const rgbaStr = (c, a) => `rgba(${c.r},${c.g},${c.b},${Math.round(a * 100) / 100})`;

  // ---------- UI ----------
  const CSS = `
    .gl-bar{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:100000;background:#1c1f2b;color:#e6e9f5;border:1px solid #4f8cff;border-radius:10px;padding:8px 12px;font:13px Roboto,Segoe UI,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);display:none;flex-direction:column;gap:6px;width:max-content;max-width:96vw;max-height:80vh;overflow:auto;box-sizing:border-box}
    .gl-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    .gl-row[hidden]{display:none}
    .gl-bar button{background:#2b3042;color:#fff;border:0;border-radius:6px;padding:5px 9px;cursor:pointer;font:inherit;min-width:28px}
    .gl-bar button:hover{background:#3a4160}
    .gl-bar button.on{background:#4f8cff}
    .gl-bar button:disabled{opacity:.4;cursor:default}
    .gl-bar select,.gl-bar input{background:#11131a;color:#e6e9f5;border:1px solid #3a4160;border-radius:6px;padding:4px 5px;font:inherit}
    .gl-bar input[type=number]{width:52px}
    .gl-bar input[type=color]{width:30px;height:26px;padding:1px;cursor:pointer}
    .gl-bar input[type=range]{width:70px;padding:0}
    .gl-grp{display:inline-flex;gap:3px;align-items:center;padding:2px 6px;border-radius:8px;background:rgba(255,255,255,.04)}
    .gl-grp>span{opacity:.7;font-size:12px;margin-right:2px}
    .gl-sep{width:1px;align-self:stretch;background:#3a4160}
    .gl-ico{position:fixed;z-index:100001;background:#1c1f2b;border:1px solid #4f8cff;border-radius:10px;padding:8px;width:340px;box-shadow:0 6px 24px rgba(0,0,0,.6);display:none;font:13px Roboto,Segoe UI,sans-serif;color:#e6e9f5}
    .gl-ico input{width:100%;box-sizing:border-box;background:#11131a;color:#e6e9f5;border:1px solid #3a4160;border-radius:6px;padding:6px;font:inherit}
    .gl-ico .g{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;max-height:260px;overflow:auto;margin-top:6px}
    .gl-ico .g button{background:#2b3042;border:0;border-radius:6px;color:#fff;height:36px;cursor:pointer;display:flex;align-items:center;justify-content:center}
    .gl-ico .g button:hover{background:#4f8cff}
    .gl-ico .f{display:flex;gap:6px;margin-top:6px;justify-content:space-between;align-items:center}
    .gl-ico .f button{background:#2b3042;color:#fff;border:0;border-radius:6px;padding:5px 9px;cursor:pointer;font:inherit}`;
  const styleEl = document.createElement('style');
  styleEl.textContent = CSS;

  const mk = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); kids.forEach(k => e.append(k)); return e; };
  const btn = (t, f, tip, bg) => {
    const b = mk('button', { textContent: t, title: tip || '' });
    if (bg) b.style.background = bg;
    b.onclick = e => { e.stopPropagation(); f(e); };
    return b;
  };
  const grp = (name, ...kids) => mk('span', { className: 'gl-grp' }, ...(name ? [mk('span', { textContent: name })] : []), ...kids);

  const bar = mk('div', { className: 'gl-bar' });
  const row1 = mk('div', { className: 'gl-row' });
  const rowF = mk('div', { className: 'gl-row' });
  const rowB = mk('div', { className: 'gl-row' });
  const rowA = mk('div', { className: 'gl-row' });
  bar.append(row1, rowF, rowB, rowA);

  const info = mk('span');
  info.style.cssText = 'min-width:260px;opacity:.9';
  const title = mk('b', { textContent: '✥ Layout-Editor', title: 'Leiste verschieben: hier ziehen' });
  title.style.cssText = 'cursor:move;user-select:none';
  title.addEventListener('pointerdown', ev => {
    ev.stopPropagation(); ev.preventDefault();
    const r = bar.getBoundingClientRect();
    const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
    const mv = m => { const bw = bar.offsetWidth, bh = bar.offsetHeight; bar.style.left = Math.max(0, Math.min(innerWidth - bw, m.clientX - ox)) + 'px'; bar.style.top = Math.max(0, Math.min(innerHeight - bh, m.clientY - oy)) + 'px'; bar.style.bottom = 'auto'; bar.style.transform = 'none'; };
    const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
  });
  row1.append(title, info,
    btn('Versteckte zeigen', () => showHidden()),
    btn('Rückgängig', () => undo(), 'Strg+Z'),
    btn('Speichern', () => save(), '', '#2e7d32'),
    btn('Verwerfen', () => location.reload(), '', '#7a2e2e'),
    btn('Beenden', () => stop()));

  // --- Zeile „Schrift“
  const FONTS = [['', 'Standard'], ['Roboto, sans-serif', 'Roboto'], ['"Roboto Condensed", Roboto, sans-serif', 'Roboto Condensed'],
    ['Arial, Helvetica, sans-serif', 'Arial'], ['Verdana, sans-serif', 'Verdana'], ['"Segoe UI", sans-serif', 'Segoe UI'],
    ['Georgia, serif', 'Georgia'], ['"Times New Roman", serif', 'Times New Roman'], ['"Courier New", monospace', 'Courier New'],
    ['monospace', 'Monospace'], ['cursive', 'Schreibschrift']];
  const fFont = mk('select', { title: 'Schriftart' });
  FONTS.forEach(([v, n]) => fFont.append(mk('option', { value: v, textContent: n, style: v ? `font-family:${v}` : '' })));
  fFont.onchange = () => applyFmt({ 'font-family': fFont.value });
  const sizes = mk('datalist', { id: 'gl-sizes' });
  [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36].forEach(s => sizes.append(mk('option', { value: s })));
  const fSize = mk('input', { type: 'number', min: 6, max: 72, step: 1, title: 'Schriftgröße (px)' });
  fSize.setAttribute('list', 'gl-sizes');
  fSize.onchange = () => { const v = parseFloat(fSize.value); if (v > 0) applyFmt({ 'font-size': v + 'px' }); };
  const bump = d => applyEach(el => ({ 'font-size': Math.max(6, Math.round(parseFloat(getComputedStyle(el).fontSize) + d)) + 'px' }));
  const fB = btn('F', () => toggle('font-weight', 'bold', 'normal', v => /bold|[6-9]00/.test(v)), 'Fett (Strg+B)');
  fB.style.fontWeight = '700';
  const fI = btn('K', () => toggle('font-style', 'italic', 'normal', v => v === 'italic'), 'Kursiv (Strg+I)');
  fI.style.fontStyle = 'italic';
  const fU = btn('U', () => toggle('text-decoration', 'underline', 'none', v => /underline/.test(v)), 'Unterstrichen (Strg+U)');
  fU.style.textDecoration = 'underline';
  const fAl = { left: btn('⯇≡', () => align('left'), 'Linksbündig (Strg+L)'), center: btn('≡', () => align('center'), 'Zentriert (Strg+E)'), right: btn('≡⯈', () => align('right'), 'Rechtsbündig (Strg+R)') };
  const fColor = mk('input', { type: 'color', title: 'Schriftfarbe' });
  fColor.oninput = () => applyFmt({ color: fColor.value }, 'color');
  rowF.append(sizes,
    grp('Schrift', fFont, btn('A−', () => bump(-1), 'Kleiner (Strg+Ü/Strg+[)'), fSize, btn('A+', () => bump(1), 'Größer (Strg++/Strg+])')),
    grp('', fB, fI, fU),
    grp('', fAl.left, fAl.center, fAl.right),
    grp('Farbe', fColor, btn('⟲', () => applyFmt({ color: '' }), 'Schriftfarbe zurück auf Standard')));

  // --- Zeile „Kästchen / Symbol“
  const bgColor = mk('input', { type: 'color', title: 'Hintergrundfarbe (Kästchen bzw. Symbol)' });
  const bgAlpha = mk('input', { type: 'range', min: 0, max: 100, step: 5, title: 'Deckkraft des Hintergrunds' });
  const setBg = () => applyFmt({ background: rgbaStr(fromHex(bgColor.value), bgAlpha.value / 100) }, 'bg');
  // Farbe gewählt, aber bisher kein Hintergrund: sonst bliebe die neue Farbe unsichtbar
  bgColor.oninput = () => { if (+bgAlpha.value === 0) bgAlpha.value = 100; setBg(); };
  bgAlpha.oninput = setBg;
  const padV = mk('input', { type: 'number', min: 0, max: 40, step: 1, title: 'Abstand innen oben/unten (px)' });
  const padH = mk('input', { type: 'number', min: 0, max: 60, step: 1, title: 'Abstand innen links/rechts (px)' });
  const setPad = () => applyFmt({ padding: `${+padV.value || 0}px ${+padH.value || 0}px` }, 'pad');
  padV.oninput = setPad; padH.oninput = setPad;
  const wIn = mk('input', { type: 'number', min: 0, max: 600, step: 1, placeholder: 'auto', title: 'Breite des Kästchens (px, leer = automatisch)' });
  wIn.oninput = () => { const v = parseFloat(wIn.value); applyFmt(v > 0 ? { width: v + 'px', 'box-sizing': 'border-box' } : { width: '', 'box-sizing': '' }, 'w'); };
  const radius = mk('input', { type: 'number', min: 0, max: 60, step: 1, title: 'Ecken abrunden (px)' });
  radius.oninput = () => applyFmt({ 'border-radius': (+radius.value || 0) + 'px' }, 'rad');
  const bdW = mk('input', { type: 'number', min: 0, max: 10, step: 1, title: 'Rahmenstärke (px, 0 = kein Rahmen)' });
  const bdC = mk('input', { type: 'color', title: 'Rahmenfarbe' });
  const setBd = () => applyFmt({ border: (+bdW.value > 0) ? `${+bdW.value}px solid ${bdC.value}` : '' }, 'bd');
  bdW.oninput = setBd; bdC.oninput = setBd;
  const shadow = btn('Schatten', () => toggle('box-shadow', '0 2px 8px rgba(0,0,0,.6)', '', v => !!v && v !== 'none'), 'Schatten an/aus');
  const opac = mk('input', { type: 'range', min: 10, max: 100, step: 5, title: 'Deckkraft des ganzen Elements' });
  opac.oninput = () => applyFmt({ opacity: +opac.value >= 100 ? '' : String(opac.value / 100) }, 'op');
  rowB.append(
    grp('Hintergrund', bgColor, bgAlpha, btn('kein', () => applyFmt({ background: 'transparent' }), 'Kein Hintergrund')),
    grp('Abstand ↕', padV, mk('span', { textContent: '↔' }), padH),
    grp('Breite', wIn),
    grp('Ecken', radius),
    grp('Rahmen', bdW, bdC),
    shadow,
    grp('Deckkraft', opac));

  const icoGrp = grp('Symbol');
  const icoBtn = btn('', () => openIconPicker(), 'Symbol wählen');
  const icoPrev = mk('ha-icon');
  icoPrev.style.cssText = '--mdc-icon-size:18px;display:inline-flex';
  icoBtn.append(icoPrev, mk('span', { textContent: ' wählen' }));
  const icoSize = mk('input', { type: 'number', min: 10, max: 96, step: 1, title: 'Symbolgröße (px)' });
  icoSize.oninput = () => { const v = parseFloat(icoSize.value); applyFmt({ '--mdc-icon-size': v > 0 ? v + 'px' : '' }, 'isz'); };
  const icoColor = mk('input', { type: 'color', title: 'Symbolfarbe (fest, unabhängig vom Zustand)' });
  icoColor.oninput = () => applyEach(el => Object.fromEntries(iconColorKeys(el).map(k => [k, icoColor.value])), 'icol');
  icoGrp.append(icoBtn, icoSize, icoColor, btn('⟲', () => applyEach(el => Object.fromEntries(iconColorKeys(el).map(k => [k, '']))), 'Symbolfarbe wieder nach Zustand'));
  rowB.append(icoGrp);

  const painter = btn('🖌 Format übertragen', e => togglePainter(e), 'Format übertragen: einmal klicken = ein Ziel, doppelt = mehrere (Esc beendet) · Strg+Umschalt+C / Strg+Umschalt+V');
  rowB.append(mk('span', { className: 'gl-sep' }), painter,
    btn('Auf alle gleichartigen', () => applyToAllSameType(), 'Format des gewählten Elements auf alle Elemente derselben Art übertragen'),
    btn('Format zurücksetzen', () => resetFmt(), 'Formatierung des gewählten Elements auf den gespeicherten Stand zurück'));

  // --- Zeile „Ausrichten“ (ab zwei gewählten Elementen)
  rowA.append(mk('span', { textContent: 'Ausrichten:' }),
    btn('⇤ Links', () => arrange('left'), 'Linke Kanten bündig'),
    btn('⇹ Mitte', () => arrange('hcenter'), 'Waagerecht mittig'),
    btn('⇥ Rechts', () => arrange('right'), 'Rechte Kanten bündig'),
    btn('⤒ Oben', () => arrange('top'), 'Obere Kanten bündig'),
    btn('⇳ Mitte', () => arrange('vcenter'), 'Senkrecht mittig'),
    btn('⤓ Unten', () => arrange('bottom'), 'Untere Kanten bündig'),
    mk('span', { className: 'gl-sep' }),
    btn('↔ Verteilen', () => arrange('hdist'), 'Waagerecht gleiche Abstände (ab 3)'),
    btn('↕ Verteilen', () => arrange('vdist'), 'Senkrecht gleiche Abstände (ab 3)'),
    btn('Gleiche Breite', () => arrange('width'), 'Alle Kästchen so breit wie das breiteste'));

  const fmtButtons = [fB, fI, fU, fAl.left, fAl.center, fAl.right, shadow];

  // Symbolauswahl
  const ico = mk('div', { className: 'gl-ico' });
  const icoStd = btn('Standard', () => { pickIcon(''); }, 'Symbol des Geräts verwenden');
  const icoQ = mk('input', { placeholder: 'Symbol suchen, z. B. thermometer, lampe, water …' });
  const icoGrid = mk('div', { className: 'g' });
  const icoCur = mk('span');
  icoCur.style.opacity = '.75';
  ico.append(icoQ, icoGrid, mk('div', { className: 'f' }, icoCur,
    mk('span', {}, icoStd, ' ', btn('Schließen', () => { ico.style.display = 'none'; }))));
  let iconList = null;
  const loadIcons = async () => {
    if (iconList) return iconList;
    try { iconList = await (await fetch('/static/mdi/iconList.json')).json(); } catch (e) { iconList = []; }
    return iconList;
  };
  const DE = { lampe: 'lightbulb', licht: 'lightbulb', temperatur: 'thermometer', thermometer: 'thermometer', wasser: 'water', feuchte: 'water-percent', tür: 'door', tuer: 'door', fenster: 'window', heizung: 'radiator', steckdose: 'power-socket', fernseher: 'television', tv: 'television', musik: 'music', lautsprecher: 'speaker', kamera: 'cctv', rauch: 'smoke-detector', sauger: 'robot-vacuum', staubsauger: 'vacuum', waschmaschine: 'washing-machine', kaffee: 'coffee', kühlschrank: 'fridge', kuehlschrank: 'fridge', drucker: 'printer-3d', server: 'server', router: 'router-wireless', baby: 'baby', bett: 'bed', sofa: 'sofa', küche: 'stove', kueche: 'stove', bad: 'shower', dusche: 'shower', lüfter: 'fan', luefter: 'fan', ventilator: 'fan', strom: 'flash', akku: 'battery', batterie: 'battery', schloss: 'lock', alarm: 'alarm-light', wetter: 'weather-partly-cloudy', sonne: 'white-balance-sunny', mond: 'weather-night', pflanze: 'flower', haus: 'home', auto: 'car', fahrrad: 'bicycle', handy: 'cellphone', tablet: 'tablet', luft: 'air-filter' };
  const renderIcons = async () => {
    const list = await loadIcons();
    const raw = icoQ.value.trim().toLowerCase().replace(/^mdi:/, '');
    const q = DE[raw] || raw;
    const hits = [];
    for (const it of list) {
      if (!q || it.name.includes(q) || (it.keywords || []).some(k => k.includes(q))) hits.push(it.name);
      if (hits.length >= 120) break;
    }
    icoGrid.replaceChildren(...hits.map(n => {
      const b = mk('button', { title: 'mdi:' + n });
      const i = mk('ha-icon'); i.icon = 'mdi:' + n;
      b.append(i);
      b.onclick = e => { e.stopPropagation(); pickIcon('mdi:' + n); };
      return b;
    }));
    if (!list.length) icoGrid.replaceChildren(mk('span', { textContent: 'Symbolliste nicht erreichbar – Namen eintippen (z. B. mdi:lamp) und Enter drücken.' }));
  };
  icoQ.oninput = () => renderIcons();
  icoQ.onkeydown = e => { if (e.key === 'Enter' && /^mdi:[a-z0-9-]+$/.test(icoQ.value.trim())) pickIcon(icoQ.value.trim()); };
  const openIconPicker = () => {
    const icons = st && st.sel.filter(isIcon);
    icoStd.disabled = !!icons && icons.every(e => (e._config || {}).type === 'icon');
    if (!icons || !icons.length) { setInfo('Erst ein Symbol im Plan anklicken.'); return; }
    const r = icoBtn.getBoundingClientRect();
    Object.assign(ico.style, { display: 'block', left: Math.min(innerWidth - 350, r.left) + 'px', top: Math.min(innerHeight - 340, r.bottom + 6) + 'px' });
    icoCur.textContent = 'aktuell: ' + (curIcon(icons[0]) || 'Standard');
    icoQ.value = ''; renderIcons(); icoQ.focus();
  };

  const guideX = mk('div');
  const guideY = mk('div');
  [guideX, guideY].forEach(g => { g.style.cssText = 'position:fixed;z-index:99999;background:#ff2d95;pointer-events:none;display:none'; });
  const hl = mk('div');
  hl.style.cssText = 'position:fixed;z-index:99998;border:2px dashed #4f8cff;border-radius:8px;pointer-events:none;display:none';
  const selLayer = mk('div');
  selLayer.style.cssText = 'position:fixed;inset:0;z-index:99997;pointer-events:none';
  const help = 'Klick = wählen (Umschalt/Strg = mehrere) · Ziehen = verschieben, rastet ein (Alt = frei) · Pfeile 0,1 % (Umschalt 1 %) · Strg+Z';
  const setInfo = t => { info.textContent = t || help; };

  const mount = () => { if (!bar.isConnected) document.body.append(styleEl, bar, ico, guideX, guideY, hl, selLayer); };

  // Editor-Knopf in der Kopfzeile direkt hinter dem Titel (nur Admins, nur auf den eingetragenen Dashboards)
  const fab = mk('button', { textContent: '✥ Layout', title: 'Layout-Editor öffnen/schließen (Alt+Shift+L)' });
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
  const cfgStyle = el => (el._config || {}).style || {};
  const posOf = el => {
    const m = st.moves.get(el);
    if (m) return m.cur;
    const s = cfgStyle(el);
    return { l: pct(s.left), t: pct(s.top) };
  };
  const track = el => {
    if (!st.moves.has(el)) {
      const c = el._config;
      st.moves.set(el, {
        key: { type: c.type, entity: c.entity || '', title: c.title || '', icon: c.icon || '' },
        orig: { ls: c.style.left, ts: c.style.top, style: { ...c.style }, icon: c.icon || '' },
        cur: { l: pct(c.style.left), t: pct(c.style.top) },
        style: {},
        icon: undefined,
      });
    }
    return st.moves.get(el);
  };
  const getS = (el, k) => {
    const m = st.moves.get(el);
    if (m && k in m.style) return m.style[k] || '';
    return cfgStyle(el)[k] || '';
  };
  const curIcon = el => { const m = st.moves.get(el); return m && m.icon !== undefined ? m.icon : (el._config || {}).icon || ''; };
  const applyStyle = (el, k, v) => { if (v) el.style.setProperty(k, v); else el.style.removeProperty(k); };
  const setS = (el, k, v, ops) => {
    const m = track(el);
    const old = getS(el, k);
    if (old === (v || '')) return;
    ops.push({ t: 'style', el, k, old });
    m.style[k] = v || null;
    applyStyle(el, k, v);
  };
  const setIcon = (el, v, ops) => {
    const m = track(el);
    const old = curIcon(el);
    if (old === v) return;
    if (ops) ops.push({ t: 'icon', el, old });
    m.icon = v;
    const cfg = { ...el._config };
    if (v) cfg.icon = v; else delete cfg.icon;
    try { if (el.setConfig) el.setConfig(cfg); else el._config = cfg; } catch (e) { el._config = cfg; }
    const h = hass(); if (h) el.hass = h;
  };
  const place = (el, l, t) => {
    const m = track(el);
    m.cur = { l, t };
    el.style.left = fmt(l);
    el.style.top = fmt(t);
  };
  // Verlauf: jeder Eintrag ist eine Liste von Änderungen; tag fasst schnelle Folgen (Farbregler) zusammen
  const pushHist = (ops, tag) => {
    if (!ops.length) return;
    const last = st.hist[st.hist.length - 1];
    if (tag && last && last.tag === tag && Date.now() - last.at < 1500 && sameSel(last.els)) {
      // ältere Werte behalten, nur neue Schlüssel ergänzen
      ops.forEach(o => { if (!last.ops.some(p => p.t === o.t && p.el === o.el && p.k === o.k)) last.ops.push(o); });
      last.at = Date.now();
      return;
    }
    st.hist.push({ ops, tag, at: Date.now(), els: [...st.sel] });
  };
  const sameSel = els => els.length === st.sel.length && els.every(e => st.sel.includes(e));

  const highlight = el => {
    if (!el) { hl.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { display: 'block', left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' });
  };
  const drawSel = () => {
    if (!st) { selLayer.replaceChildren(); return; }
    selLayer.replaceChildren(...st.sel.map((el, i) => {
      const r = el.getBoundingClientRect();
      const d = mk('div');
      d.style.cssText = `position:fixed;left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px;border:2px solid ${i ? '#20d0ff' : '#4f8cff'};border-radius:8px;box-sizing:border-box`;
      return d;
    }));
  };
  const describe = el => {
    const p = posOf(el);
    const n = st.sel.length > 1 ? `${st.sel.length} gewählt · ` : '';
    setInfo(`${n}${label(el._config)}  →  links ${fmt(p.l)} · oben ${fmt(p.t)}` + (st.align ? `  ·  ${st.align}` : '') + (st.painter ? '  ·  🖌 Ziel anklicken' : ''));
  };

  // Steuerelemente auf das erste gewählte Element einstellen
  const syncUI = () => {
    const has = !!(st && st.sel.length);
    rowF.hidden = rowB.hidden = !has;
    rowA.hidden = !(st && st.sel.length > 1);
    if (!has) { ico.style.display = 'none'; return; }
    const el = st.sel[0];
    const cs = getComputedStyle(el);
    const ff = getS(el, 'font-family');
    if (![...fFont.options].some(o => o.value === ff)) fFont.append(mk('option', { value: ff, textContent: ff.split(',')[0].replace(/"/g, '') }));
    fFont.value = ff;
    fSize.value = Math.round(parseFloat(cs.fontSize));
    fB.classList.toggle('on', /bold|[6-9]00/.test(cs.fontWeight));
    fI.classList.toggle('on', cs.fontStyle === 'italic');
    fU.classList.toggle('on', /underline/.test(getS(el, 'text-decoration')));
    const ta = getS(el, 'text-align');
    Object.entries(fAl).forEach(([k, b]) => b.classList.toggle('on', ta === k));
    const fc = rgba(getS(el, 'color') || cs.color);
    if (fc) fColor.value = hex(fc);
    const bg = rgba(getS(el, 'background') || cs.backgroundColor);
    if (bg) { bgColor.value = hex(bg); bgAlpha.value = Math.round(bg.a * 100); }
    padV.value = Math.round(parseFloat(cs.paddingTop) || 0);
    padH.value = Math.round(parseFloat(cs.paddingLeft) || 0);
    wIn.value = getS(el, 'width') ? Math.round(parseFloat(getS(el, 'width'))) : '';
    radius.value = Math.round(parseFloat(cs.borderTopLeftRadius) || 0);
    bdW.value = Math.round(parseFloat(cs.borderTopWidth) || 0);
    const bc = rgba(cs.borderTopColor); if (bc) bdC.value = hex(bc);
    shadow.classList.toggle('on', !!getS(el, 'box-shadow'));
    opac.value = Math.round((parseFloat(getS(el, 'opacity')) || 1) * 100);
    const icon = st.sel.find(isIcon);
    icoGrp.style.display = icon ? '' : 'none';
    if (icon) {
      icoPrev.icon = curIcon(icon) || 'mdi:shape-outline';
      icoSize.value = parseFloat(getS(icon, '--mdc-icon-size')) || parseFloat(getComputedStyle(icon).getPropertyValue('--mdc-icon-size')) || 24;
      const ic = rgba(getS(icon, iconColorKeys(icon)[0]) || (icon._config.type === 'icon' ? getComputedStyle(icon).color : ''));
      if (ic) icoColor.value = hex(ic);
    }
    painter.classList.toggle('on', !!st.painter);
  };

  // ---------- Formatieren ----------
  const refresh = () => { drawSel(); if (st.sel[0]) describe(st.sel[0]); syncUI(); };
  const applyEach = (fn, tag) => {
    if (!st || !st.sel.length) { setInfo('Erst ein Element im Plan anklicken.'); return; }
    const ops = [];
    st.sel.forEach(el => Object.entries(fn(el)).forEach(([k, v]) => setS(el, k, v, ops)));
    pushHist(ops, tag);
    requestAnimationFrame(refresh);
  };
  const applyFmt = (obj, tag) => applyEach(() => obj, tag);
  const toggle = (k, onV, offV, isOn) => {
    if (!st || !st.sel.length) return;
    const el = st.sel[0];
    const cur = getS(el, k) || getComputedStyle(el).getPropertyValue(k);
    applyFmt({ [k]: isOn(cur) ? offV : onV });
  };
  // Ausrichtung des Texts im Kästchen; ohne feste Breite bekommt das Kästchen seine jetzige Breite,
  // damit links-/rechtsbündig sichtbar wird und wechselnde Werte bündig stehen
  const align = a => applyEach(el => {
    const o = { 'text-align': getS(el, 'text-align') === a && a !== 'center' ? '' : a };
    if (!getS(el, 'width') && o['text-align']) { o.width = Math.ceil(el.offsetWidth) + 'px'; o['box-sizing'] = 'border-box'; }
    return o;
  });
  const snapshot = el => {
    const o = {};
    FMT_KEYS.forEach(k => { o[k] = getS(el, k); });
    iconColorKeys(el).forEach(k => { o[k] = getS(el, k); });
    return o;
  };
  const paste = (targets, src, ops) => {
    targets.forEach(el => {
      const keys = new Set([...Object.keys(src.fmt), ...iconColorKeys(el)]);
      keys.forEach(k => {
        let v = src.fmt[k] || '';
        if (k.startsWith('--state-') && !(k in src.fmt)) v = src.fmt['--state-icon-color'] || '';
        setS(el, k, v, ops);
      });
      if (src.icon !== null && isIcon(el)) setIcon(el, src.icon, ops);
    });
  };
  const copyFmt = () => {
    if (!st || !st.sel.length) return null;
    const el = st.sel[0];
    return { fmt: snapshot(el), icon: null };
  };
  const togglePainter = e => {
    if (!st) return;
    if (st.painter) { st.painter = null; setInfo('Format übertragen beendet.'); syncUI(); return; }
    const src = copyFmt();
    if (!src) { setInfo('Erst das Element mit dem gewünschten Format anklicken.'); return; }
    st.painter = { ...src, sticky: e && e.detail >= 2 };
    setInfo('🖌 Jetzt das Ziel-Element anklicken' + (st.painter.sticky ? ' (mehrere möglich, Esc beendet)' : '') + '.');
    syncUI();
  };
  painter.addEventListener('dblclick', e => { e.stopPropagation(); if (st && st.painter) { st.painter.sticky = true; setInfo('🖌 Mehrere Ziele anklicken, Esc beendet.'); } });
  const applyToAllSameType = () => {
    if (!st || !st.sel.length) return;
    const src = st.sel[0];
    const type = src.tagName;
    const targets = st.els.filter(el => el !== src && el.tagName === type);
    const ops = [];
    paste(targets, { fmt: snapshot(src), icon: null }, ops);
    pushHist(ops);
    setInfo(`Format auf ${targets.length} weitere Elemente übertragen (Rückgängig mit Strg+Z).`);
    syncUI();
  };
  const resetFmt = () => applyEach(el => {
    const m = st.moves.get(el);
    const orig = m ? m.orig.style : cfgStyle(el);
    const o = {};
    new Set([...FMT_KEYS, ...iconColorKeys(el)]).forEach(k => { o[k] = orig[k] || ''; });
    return o;
  });
  const pickIcon = v => {
    const ops = [];
    st.sel.filter(isIcon).forEach(el => { if (v || el._config.type !== 'icon') setIcon(el, v, ops); });
    pushHist(ops);
    ico.style.display = 'none';
    requestAnimationFrame(refresh);
  };

  // Mehrere Elemente ausrichten / verteilen (wie in Word/PowerPoint)
  const arrange = how => {
    if (!st || st.sel.length < 2) return;
    const rr = refRect(st.card);
    const items = st.sel.map(el => ({ el, b: box(el, rr), p: { ...posOf(el) } }));
    const x1 = Math.min(...items.map(i => i.b.x1)), x2 = Math.max(...items.map(i => i.b.x2));
    const y1 = Math.min(...items.map(i => i.b.y1)), y2 = Math.max(...items.map(i => i.b.y2));
    const ops = [];
    const mv = (i, dl, dt) => { ops.push({ t: 'pos', el: i.el, from: { ...i.p } }); place(i.el, i.p.l + dl, i.p.t + dt); };
    if (how === 'width') {
      const w = Math.max(...st.sel.map(el => el.offsetWidth));
      st.sel.forEach(el => { setS(el, 'width', Math.ceil(w) + 'px', ops); setS(el, 'box-sizing', 'border-box', ops); });
    } else if (how === 'hdist' || how === 'vdist') {
      if (items.length < 3) { setInfo('Zum Verteilen mindestens drei Elemente wählen.'); return; }
      const h = how === 'hdist';
      const s = [...items].sort((a, b) => (h ? a.b.x1 - b.b.x1 : a.b.y1 - b.b.y1));
      const size = i => (h ? i.b.x2 - i.b.x1 : i.b.y2 - i.b.y1);
      const gap = ((h ? x2 - x1 : y2 - y1) - s.reduce((a, i) => a + size(i), 0)) / (s.length - 1);
      let pos = h ? x1 : y1;
      s.forEach(i => { const d = pos - (h ? i.b.x1 : i.b.y1); if (h) mv(i, d, 0); else mv(i, 0, d); pos += size(i) + gap; });
    } else {
      items.forEach(i => {
        const cx = (i.b.x1 + i.b.x2) / 2, cy = (i.b.y1 + i.b.y2) / 2;
        const d = {
          left: [x1 - i.b.x1, 0], right: [x2 - i.b.x2, 0], hcenter: [(x1 + x2) / 2 - cx, 0],
          top: [0, y1 - i.b.y1], bottom: [0, y2 - i.b.y2], vcenter: [0, (y1 + y2) / 2 - cy],
        }[how];
        mv(i, d[0], d[1]);
      });
    }
    pushHist(ops);
    requestAnimationFrame(refresh);
  };

  const start = async () => {
    const h = hass();
    if (!h || !h.user || !h.user.is_admin) return;
    if (!PATHS.includes(urlPath())) await refreshPaths();
    if (!PATHS.includes(urlPath())) return;
    let card = null;
    for (let i = 0; i < 60 && !card; i++) { card = planCard(); if (!card) await new Promise(r => setTimeout(r, 250)); }
    if (!card) return;
    st = { card, els: collect(card), moves: new Map(), hist: [], sel: [], drag: null, painter: null, image: (card._config || {}).image };
    mount();
    bar.style.display = 'flex';
    setInfo();
    syncUI();
  };
  const stop = () => {
    st = null;
    bar.style.display = 'none';
    ico.style.display = 'none';
    guideX.style.display = guideY.style.display = 'none';
    highlight(null);
    drawSel();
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
    st.sel = [];
    syncUI(); drawSel();
    setInfo('Alle Zustände eingeblendet. Nur zum Bearbeiten – gespeichert werden Position, Format und Symbol.');
  };
  const undo = () => {
    if (!st || !st.hist.length) return;
    const { ops } = st.hist.pop();
    [...ops].reverse().forEach(o => {
      if (o.t === 'pos') place(o.el, o.from.l, o.from.t);
      else if (o.t === 'style') { track(o.el).style[o.k] = o.old || null; applyStyle(o.el, o.k, o.old); }
      else if (o.t === 'icon') setIcon(o.el, o.old, null);
    });
    const els = [...new Set(ops.map(o => o.el))];
    st.sel = els.filter(e => st.els.includes(e));
    requestAnimationFrame(refresh);
  };

  // Einrasten: mittig, linksbündig, rechtsbündig (bzw. oben/unten bündig)
  const box = (o, rr) => {
    const r = o.getBoundingClientRect();
    return { x1: (r.left - rr.left) / rr.width * 100, x2: (r.right - rr.left) / rr.width * 100, y1: (r.top - rr.top) / rr.height * 100, y2: (r.bottom - rr.top) / rr.height * 100 };
  };
  const snap = (el, l, t, free, skip) => {
    guideX.style.display = guideY.style.display = 'none';
    st.align = '';
    if (free) return { l, t };
    const rr = refRect(st.card);
    const me = box(el, rr);
    const hw = (me.x2 - me.x1) / 2, hh = (me.y2 - me.y1) / 2;
    let bx = null, by = null;
    for (const o of st.els) {
      if (o === el || (skip && skip.includes(o))) continue;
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
  const inUI = e => { const p = e.composedPath(); return p.includes(bar) || p.includes(ico); };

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
    if (!st) return;
    if (ico.style.display === 'block' && !inUI(e)) ico.style.display = 'none';
    if (!inPlan(e)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const el = hitEl(e);
    if (!el) {
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) { st.sel = []; drawSel(); syncUI(); setInfo(); }
      return;
    }
    // Format übertragen
    if (st.painter) {
      const ops = [];
      paste([el], st.painter, ops);
      pushHist(ops);
      if (!st.painter.sticky) st.painter = null;
      st.sel = [el];
      requestAnimationFrame(refresh);
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      st.sel = st.sel.includes(el) ? st.sel.filter(x => x !== el) : [...st.sel, el];
      drawSel(); syncUI(); if (st.sel[0]) describe(st.sel[0]);
      return;
    }
    if (!st.sel.includes(el)) st.sel = [el];
    else st.sel = [el, ...st.sel.filter(x => x !== el)];
    const rr = refRect(st.card);
    const p = posOf(el);
    const px = (e.clientX - rr.left) / rr.width * 100;
    const py = (e.clientY - rr.top) / rr.height * 100;
    st.align = '';
    const group = st.sel.map(x => ({ el: x, from: { ...posOf(x) } }));
    st.drag = { el, dx: p.l - px, dy: p.t - py, from: { ...p }, group, moved: false };
    highlight(el); drawSel(); describe(el); syncUI();
  }, true);

  window.addEventListener('pointermove', e => {
    if (!st) return;
    if (!st.drag) {
      if (inPlan(e)) { const el = hitEl(e); highlight(el || null); }
      return;
    }
    e.preventDefault();
    const rr = refRect(st.card);
    let l = (e.clientX - rr.left) / rr.width * 100 + st.drag.dx;
    let t = (e.clientY - rr.top) / rr.height * 100 + st.drag.dy;
    ({ l, t } = snap(st.drag.el, l, t, e.altKey, st.drag.group.map(g => g.el)));
    const dl = l - st.drag.from.l, dt = t - st.drag.from.t;
    st.drag.group.forEach(g => place(g.el, g.from.l + dl, g.from.t + dt));
    st.drag.moved = true;
    highlight(st.drag.el); drawSel(); describe(st.drag.el);
  }, true);

  const endDrag = () => {
    if (!st || !st.drag) return;
    if (st.drag.moved) pushHist(st.drag.group.map(g => ({ t: 'pos', el: g.el, from: g.from })));
    st.drag = null;
    guideX.style.display = guideY.style.display = 'none';
  };
  window.addEventListener('pointercancel', endDrag, true);
  // Loslassen außerhalb des Plans (über der Leiste, neben der Karte) beendet das Ziehen ebenfalls
  window.addEventListener('pointerup', endDrag, true);
  window.addEventListener('scroll', () => { if (st) { drawSel(); highlight(null); } }, true);
  window.addEventListener('resize', () => { if (st) drawSel(); });

  let clip = null; // Strg+Umschalt+C / V
  window.addEventListener('keydown', e => {
    if (e.altKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); st ? stop() : start(); return; }
    if (!st) return;
    if (e.key === 'Escape') {
      if (ico.style.display === 'block') { ico.style.display = 'none'; return; }
      if (st.painter) { st.painter = null; setInfo(); syncUI(); return; }
      stop(); return;
    }
    if (inUI(e)) return; // Eingaben in der Leiste nicht abfangen
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && k === 'z') { e.preventDefault(); undo(); return; }
    if (ctrl && e.shiftKey && k === 'c') { e.preventDefault(); clip = copyFmt(); if (clip) setInfo('Format kopiert – Ziel wählen und Strg+Umschalt+V.'); return; }
    if (ctrl && e.shiftKey && k === 'v') { e.preventDefault(); if (clip && st.sel.length) { const ops = []; paste(st.sel, clip, ops); pushHist(ops); requestAnimationFrame(refresh); } return; }
    if (ctrl && !e.shiftKey && st.sel.length) {
      const act = { b: () => fB.click(), i: () => fI.click(), u: () => fU.click(), l: () => align('left'), e: () => align('center'), r: () => align('right'), ']': () => bump(1), '[': () => bump(-1), '+': () => bump(1), '-': () => bump(-1) }[k];
      if (act) { e.preventDefault(); act(); return; }
    }
    if (ctrl && k === 'a') { e.preventDefault(); st.sel = [...st.els]; drawSel(); syncUI(); describe(st.sel[0]); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d && st.sel.length) {
      e.preventDefault();
      const step = e.shiftKey ? 1 : 0.1;
      st.align = '';
      const ops = st.sel.map(el => ({ t: 'pos', el, from: { ...posOf(el) } }));
      ops.forEach(o => place(o.el, o.from.l + d[0] * step, o.from.t + d[1] * step));
      pushHist(ops, 'arrow');
      highlight(null); drawSel(); describe(st.sel[0]);
    }
  }, true);

  const save = async () => {
    if (!st) return;
    const styleDiff = m => Object.entries(m.style).filter(([k, v]) => (v || '') !== (m.orig.style[k] || ''));
    const changed = [...st.moves.values()].filter(m => fmt(m.cur.l) !== m.orig.ls || fmt(m.cur.t) !== m.orig.ts
      || styleDiff(m).length || (m.icon !== undefined && m.icon !== m.orig.icon));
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
        const moved = fmt(m.cur.l) !== m.orig.ls || fmt(m.cur.t) !== m.orig.ts;
        const diff = styleDiff(m);
        const setStyle = (e, onlyLayout) => diff.forEach(([key, v]) => {
          if (onlyLayout && key.startsWith('--state-')) return; // Zustandsfarben der anderen Zustände behalten
          if (v) e.style[key] = v; else delete e.style[key];
        });
        hits.forEach(e => { setStyle(e, false); });
        alts.forEach(e => { setStyle(e, true); });
        if (m.icon !== undefined && m.icon !== m.orig.icon) {
          [...hits, ...alts].forEach(e => { if ((e.icon || '') === m.orig.icon) { if (m.icon) e.icon = m.icon; else delete e.icon; } });
        }
        [...hits, ...alts, ...glows].forEach(e => { if (moved) { e.style.left = fmt(m.cur.l); e.style.top = fmt(m.cur.t); } n++; });
      }
      await h.callWS({ type: 'lovelace/config/save', url_path, config: cfg });
      setInfo(`Gespeichert ✓ (${n} Einträge)` + (miss.length ? ` · nicht gefunden: ${miss.join(', ')}` : '') + ' – lade neu …');
      setTimeout(() => location.reload(), 1500);
    } catch (err) {
      setInfo('Fehler beim Speichern: ' + (err && err.message || err));
    }
  };

  window.__glEditor = { start, stop }; // für Tests und Fehlersuche

  // auto-start with ?layout
  const maybeStart = () => { if (!st && /[?&]layout\b/.test(location.search)) start(); };
  window.addEventListener('location-changed', () => setTimeout(maybeStart, 500));
  setTimeout(maybeStart, 1500);
})();
