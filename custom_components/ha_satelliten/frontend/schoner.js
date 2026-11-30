/* HA Satelliten – Bildschirmschoner (Design B · Tagesplan)
 * Uhr, Wetter mit Stundenvorhersage, Termine heute/morgen, Einkauf, Aufgaben, Musik, Alles aus, Helligkeit.
 * Termine tragen die Farbe ihres Kalenders; das Kalendersymbol öffnet die Monatsübersicht.
 * Hintergrund folgt Wetter (weather.*) und Tageszeit (sun.sun), nachts mit der echten Mondphase.
 * Grundeinstellungen kommen aus der Integration (Seitenleiste „HA Satelliten“); Werte in der
 * Kartenkonfiguration haben Vorrang.
 */
import { brightnessFor, currentDashboard, dashboardEntry, loadSatellites, loadSettings, onSettings, thisSatellite } from './shared.js';

  const W = 1280, H = 800;
  const DEF = {
    weather: 'weather.forecast_home',
    hours: 16,
    sun: 'sun.sun',
    calendars: null,
    calendar_colors: null,
    todo: 'todo.einkaufsliste',
    tasks: [],
    task_names: {},
    shopping: [],
    shopping_names: {},
    music_player: '',
    music_name: 'Musik',
    all_off_script: '',
    home_path: '',
    weather_path: '',
    dim: true,
  };
  /* Einstellungen der Integration -> Kartenoptionen */
  const fromSettings = (s) => {
    if (!s) return {};
    const o = {};
    for (const k of ['weather', 'todo', 'music_player', 'music_name', 'all_off_script', 'dim']) if (s[k] !== undefined) o[k] = s[k];
    if (Array.isArray(s.calendars) && s.calendars.length) o.calendars = s.calendars;
    if (Array.isArray(s.tasks)) o.tasks = s.tasks;
    if (s.task_names && typeof s.task_names === 'object') o.task_names = s.task_names;
    if (Array.isArray(s.shopping)) o.shopping = s.shopping;
    if (s.shopping_names && typeof s.shopping_names === 'object') o.shopping_names = s.shopping_names;
    if (s.calendar_colors && Object.keys(s.calendar_colors).length) o.calendar_colors = s.calendar_colors;
    if (s.forecast_hours) o.hours = s.forecast_hours;
    const d = dashboardEntry(s, currentDashboard());
    if (d) o.home_path = `/${d.dashboard}${d.home ? '/' + d.home : ''}`;
    return o;
  };

  const KIND = { sunny: 'clear', 'clear-night': 'clear', partlycloudy: 'partly', cloudy: 'cloud', rainy: 'rain', pouring: 'rain', lightning: 'storm', 'lightning-rainy': 'storm', snowy: 'snow', 'snowy-rainy': 'snow', hail: 'rain', fog: 'fog', windy: 'partly', 'windy-variant': 'cloud', exceptional: 'cloud' };
  const LABEL = { sunny: 'Sonnig', 'clear-night': 'Klar', partlycloudy: 'Teils bewölkt', cloudy: 'Bewölkt', rainy: 'Regen', pouring: 'Starkregen', lightning: 'Gewitter', 'lightning-rainy': 'Gewitter mit Regen', snowy: 'Schnee', 'snowy-rainy': 'Schneeregen', hail: 'Hagel', fog: 'Nebel', windy: 'Windig', 'windy-variant': 'Windig, bewölkt', exceptional: 'Unwetter' };
  const SKY = {
    Morgen: 'linear-gradient(180deg,#232c63 0%,#7a4c7c 45%,#d98277 78%,#f6c58c 100%)',
    Tag: 'linear-gradient(180deg,#4f93cf 0%,#8fc0e6 55%,#d9edf9 100%)',
    Abend: 'linear-gradient(180deg,#151a44 0%,#5a3a78 45%,#c4627a 78%,#f2a25e 100%)',
    Nacht: 'linear-gradient(180deg,#03050f 0%,#0a122c 55%,#1a2850 100%)',
  };

  const FRONT = 'M6 18a4 4 0 0 1-.5-7.970A5.5 5.5 0 0 1 16.200 9.600 4.200 4.200 0 0 1 16 18H6z';
  const FRONT_UP = 'M6 16a4 4 0 0 1-.5-7.970A5.5 5.5 0 0 1 16.200 7.600 4.200 4.200 0 0 1 16 16H6z';
  const BACK = 'M10 15a3.500 3.500 0 0 1-.4-6.980A4.800 4.800 0 0 1 18.900 7.700 3.650 3.650 0 0 1 18.700 15H10z';
  const BACK_UP = 'M10 13a3.500 3.500 0 0 1-.4-6.980A4.800 4.800 0 0 1 18.900 5.700 3.650 3.650 0 0 1 18.700 13H10z';
  const SUN = '#fdd93c', MOON = '#fcf497';

  function iconSvg(kind, dark, size) {
    let a = '', aFill = 'none', b = '', c = '', p = '', pCol = 'none';
    if (kind === 'clear') { if (dark) { a = 'M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z'; aFill = MOON; } else { a = 'M12 5.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13z'; aFill = SUN; } }
    else if (kind === 'partly') { if (dark) { a = 'M20.500 9.300a5 5 0 1 1-5.800-5.800 4 4 0 0 0 5.800 5.800z'; aFill = MOON; } else { a = 'M16 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'; aFill = SUN; } c = FRONT; }
    else if (kind === 'cloud') { b = BACK; c = FRONT; }
    else if (kind === 'rain') { b = BACK_UP; c = FRONT_UP; p = 'M7.500 18.500l-1 3M11.500 18.500l-1 3M15.500 18.500l-1 3'; pCol = '#30b3ff'; }
    else if (kind === 'storm') { b = BACK_UP; c = FRONT_UP; p = 'M12 17l-2.500 3h3L11 22.800'; pCol = '#f9e231'; }
    else if (kind === 'snow') { b = BACK_UP; c = FRONT_UP; p = 'M7.500 19.500h.01M11.500 19.500h.01M15.500 19.500h.01M9.500 22h.01M13.500 22h.01'; pCol = '#ffffff'; }
    else { c = FRONT_UP; p = 'M4 19.500h14M6 22.200h10'; pCol = '#c9ced6'; }
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${a}" fill="${aFill}"/><path d="${b}" fill="#c9ced6"/><path d="${c}" fill="#f9f9f9"/><path d="${p}" fill="none" stroke="${pCol}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  const rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const p2 = (n) => String(n).padStart(2, '0');
  const hm = (d) => p2(d.getHours()) + ':' + p2(d.getMinutes());
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  /* Mondphase: Alter seit dem Neumond am 6.1.2000, 18:14 UTC; synodischer Monat 29,53 Tage.
   * p = 0 Neumond, 0,25 erstes Viertel, 0,5 Vollmond, 0,75 letztes Viertel. Genauigkeit etwa ±1 Tag. */
  const SYNODIC = 29.530588853;
  function moonInfo(date) {
    const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    const p = (((days / SYNODIC) % 1) + 1) % 1;
    const lit = (1 - Math.cos(2 * Math.PI * p)) / 2;
    const waxing = p < 0.5;
    const name = p < 0.034 || p >= 0.966 ? 'Neumond'
      : p < 0.216 ? 'Zunehmende Sichel'
      : p < 0.284 ? 'Zunehmender Halbmond'
      : p < 0.466 ? 'Zunehmender Mond'
      : p < 0.534 ? 'Vollmond'
      : p < 0.716 ? 'Abnehmender Mond'
      : p < 0.784 ? 'Abnehmender Halbmond'
      : 'Abnehmende Sichel';
    return { p, lit, waxing, name };
  }
  /* Mond wie am Himmel in Mitteleuropa: zunehmend rechts beleuchtet, abnehmend links. */
  function moonSvg(p, size) {
    const r = 48, cx = 50, cy = 50;
    const rx = Math.abs(Math.cos(2 * Math.PI * p)) * r;
    const waxing = p < 0.5;
    const litSweep = waxing ? 1 : 0;
    const termSweep = waxing ? (p < 0.25 ? 0 : 1) : (p < 0.75 ? 0 : 1);
    const lit = `M${cx} ${cy - r}A${r} ${r} 0 0 ${litSweep} ${cx} ${cy + r}A${rx.toFixed(2)} ${r} 0 0 ${termSweep} ${cx} ${cy - r}Z`;
    const full = p >= 0.49 && p <= 0.51;
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 100 100"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#3a4258" fill-opacity=".55"/><clipPath id="ml${Math.round(p * 1000)}">${full ? `<circle cx="${cx}" cy="${cy}" r="${r}"/>` : `<path d="${lit}"/>`}</clipPath><g clip-path="url(#ml${Math.round(p * 1000)})"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#eef1f7"/><circle cx="38" cy="36" r="7" fill="#b4bccd" fill-opacity=".45"/><circle cx="60" cy="60" r="10" fill="#b4bccd" fill-opacity=".4"/><circle cx="62" cy="30" r="4" fill="#b4bccd" fill-opacity=".4"/></g></svg>`;
  }
  window.__haSatellitenMoon = { moonInfo, moonSvg };

  /* Kalenderfarben: nur #rrggbb; die Schrift nimmt die Farbe mit dem besseren Kontrast. */
  const okColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : '');
  const INK_DARK = '#0b1020', INK_LIGHT = '#ffffff';
  function lum(hex) {
    const ch = (i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
  }
  function inkFor(hex) {
    const l = lum(hex);
    return (l + 0.05) / (lum(INK_DARK) + 0.05) >= 1.05 / (l + 0.05) ? INK_DARK : INK_LIGHT;
  }
  const tint = (color) => (color ? ` style="background:${color};color:${inkFor(color)}"` : '');
  window.__haSatellitenFarbe = { okColor, inkFor };
  const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const dayAt = (d, n = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  /* Liegt der Termin an diesem Tag? Ganztägige enden am Folgetag um 0 Uhr. */
  const onDay = (e, d) => { const next = dayAt(d, 1); return e.allDay ? e.start < next && e.end > d : (e.start >= d && e.start < next) || (e.start < d && e.end > d); };

  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  function navigate(path) {
    if (!path || location.pathname === path) return;
    history.pushState(null, '', path);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
  }
  /* ohne Ziel: zur Startansicht des aktuellen Dashboards */
  const homeOf = (cfg) => cfg.home_path || `/${currentDashboard()}`;

  const CSS = `
:host{display:block}
*{box-sizing:border-box}
.root{position:fixed;left:0;top:0;right:0;bottom:0;z-index:8;overflow:hidden;background:#0a122c;font-family:'Space Grotesk',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.stage{position:absolute;left:50%;top:50%;width:${W}px;height:${H}px;margin:${-H / 2}px 0 0 ${-W / 2}px;transform-origin:50% 50%}
.sky,.content{position:absolute;left:0;top:0;right:0;bottom:0}
.dim{position:absolute;left:-2000px;top:-2000px;right:-2000px;bottom:-2000px}
.sky{pointer-events:none}
.dim{background:#000;pointer-events:none;opacity:0;transition:opacity 4s}
.content{animation:shift 180s ease-in-out infinite}
@keyframes fall{to{transform:translate3d(-70px,900px,0)}}
@keyframes snow{to{transform:translate3d(50px,880px,0)}}
@keyframes drift{from{transform:translate3d(-560px,0,0)}to{transform:translate3d(1400px,0,0)}}
@keyframes tw{50%{opacity:.2}}
@keyframes glow{50%{transform:scale(1.07)}}
@keyframes shift{50%{transform:translate3d(8px,6px,0)}}
@keyframes fog{50%{transform:translate3d(90px,0,0)}}
@keyframes flash{0%,91%,100%{opacity:0}92%{opacity:.34}93%{opacity:.06}94.5%{opacity:.26}96%{opacity:0}}
.paused *{animation-play-state:paused!important}
.dr{position:absolute;top:-50px;width:1.5px;height:34px;background:#cfd8ea;animation:fall linear infinite;will-change:transform}
.sn{position:absolute;top:-20px;border-radius:50%;background:#fff;animation:snow linear infinite;will-change:transform}
.st{position:absolute;width:2px;height:2px;border-radius:50%;background:#fff;animation:tw ease-in-out infinite}
.cw{position:absolute;left:0;animation:drift linear infinite;will-change:transform}
.cl{width:300px;height:80px;border-radius:999px;background:currentColor;box-shadow:80px -36px 0 6px currentColor,170px -20px 0 -6px currentColor;transform-origin:left top}
.fg{position:absolute;left:-120px;right:-120px;height:120px;border-radius:999px;background:rgba(255,255,255,.26);animation:fog 40s ease-in-out infinite}
.veil,.flash{position:absolute;left:-2000px;top:-2000px;right:-2000px;bottom:-2000px}
.flash{background:#dfe8ff;opacity:0;animation:flash 11s linear infinite}
.glowbg{position:absolute;left:-140px;top:180px;width:1100px;height:760px;border-radius:50%}
.sun{position:absolute;left:392px;width:130px;height:130px;border-radius:50%;box-shadow:0 0 0 36px rgba(255,217,122,.16),0 0 0 82px rgba(255,217,122,.08);animation:glow 9s ease-in-out infinite}
.moon{position:absolute;left:500px;top:372px;width:58px;height:58px;border-radius:50%;box-shadow:0 0 0 9px rgba(233,237,245,.05),0 0 28px 4px rgba(233,237,245,.08)}
.moon svg{display:block}
.moonlbl{position:absolute;left:300px;top:384px;width:186px;line-height:18px;text-align:right;font-size:13px;line-height:1.35;color:#c6cfe0}
button{appearance:none;-webkit-appearance:none;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;margin:0;padding:0}
button:focus-visible{outline:2px solid #ffcf70;outline-offset:3px}
.left{position:absolute;left:56px;top:52px;width:520px;display:flex;flex-direction:column;gap:6px;pointer-events:none}
.date{font-size:22px;font-weight:500}
.clock{font-family:Manrope,system-ui,sans-serif;font-size:176px;font-weight:300;line-height:1;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
.wrow{display:flex;align-items:center;gap:16px;margin-top:10px}
.wrow svg{flex-shrink:0}
.temp{font-size:56px;font-weight:300;line-height:1}
.wtext{font-size:22px;font-weight:500}
.hint{font-size:15px;font-weight:500}
.bright{position:absolute;left:556px;top:38px;width:52px;height:52px;border-radius:50%;display:none;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.4);background:rgba(9,12,22,.78);color:#ffcf70}
.bright.on{display:flex}
.bpop{position:absolute;left:40px;top:104px;width:520px;padding:20px 24px;border-radius:24px;background:rgba(9,12,22,.94);color:#fff;display:none;flex-direction:column;gap:14px;z-index:3}
.bpop.open{display:flex}
.bpop .row{display:flex;align-items:center;gap:14px;font-size:18px}
.bpop .row .g{flex-grow:1}
.bpop input[type=range]{flex-grow:1;height:36px;accent-color:#ffcf70}
.bpop .val{min-width:56px;text-align:right;font-variant-numeric:tabular-nums}
.bpop .sub{font-size:14px;color:#aeb9cf}
.tg{position:relative;width:58px;height:32px;border-radius:999px;background:#2c3550;flex-shrink:0}
.tg::after{content:'';position:absolute;left:4px;top:4px;width:24px;height:24px;border-radius:50%;background:#c6cfe0;transition:left .2s}
.tg.on{background:#ffcf70}.tg.on::after{left:30px;background:#14192b}
.act.hide{display:none}
.plan{position:absolute;left:386px;top:38px;height:52px;padding:0 20px;border-radius:999px;display:flex;align-items:center;gap:10px;font-size:18px;font-weight:500;border:1px solid rgba(255,255,255,.4);background:rgba(9,12,22,.78);color:#fff}
.hours{position:absolute;left:40px;bottom:40px;width:520px;padding:22px 24px;border-radius:24px;background:rgba(9,12,22,.78);color:#fff;display:flex;flex-direction:column;gap:16px}
.lbl{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#aeb9cf}
.hgrid{display:grid;grid-template-columns:repeat(var(--hcols,5),minmax(0,1fr));gap:12px;text-align:center}
.hgrid.dense{gap:14px 6px}
.hgrid.dense .hcol{gap:3px}
.hgrid.dense .hcol .h{font-size:14px}
.hgrid.dense .hcol .t{font-size:19px}
.hgrid.dense .hcol .mm{font-size:13px;white-space:nowrap}
.hcol .h.day{color:#ffcf70}
.hcol{display:flex;flex-direction:column;gap:6px;align-items:center}
.hcol .h{font-size:15px;color:#c6cfe0}
.hcol .t{font-size:22px;font-weight:500}
.hcol .mm{font-size:15px;font-weight:500;color:#aeb9cf}
.hcol .mm.wet{color:#9cc4ff}
.note{font-size:15px;color:#c6cfe0}
.panel{position:absolute;left:620px;right:40px;top:40px;bottom:40px;padding:32px 36px;border-radius:28px;background:rgba(9,12,22,.82);color:#fff;display:flex;flex-direction:column;gap:22px;overflow:hidden}
.phead{display:flex;align-items:center;gap:16px;min-height:52px}
.phead .ti{font-size:30px;font-weight:600}
.phead .su{font-size:16px;color:#aeb9cf;margin-left:auto;text-align:right}
.kbtn{width:52px;height:52px;flex-shrink:0;border-radius:50%;background:#1a2238;border:1px solid #2c3550;display:flex;align-items:center;justify-content:center;color:#ffcf70}
.list{display:flex;flex-direction:column;gap:14px}
.ev{display:grid;grid-template-columns:96px 14px 1fr;gap:16px;align-items:start;min-height:30px}
.ev .tm{font-size:22px;font-variant-numeric:tabular-nums;white-space:nowrap}
.ev .dot{width:10px;height:10px;margin-top:9px;border-radius:50%;border:2px solid currentColor}
.ev .tt{font-size:22px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ev .sb{font-size:17px;color:#c6cfe0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ev .tx{display:flex;flex-direction:column;gap:4px;min-width:0}
.ev.done{color:#98a4bb}
.ev.done .dot{background:currentColor}
.ev.done .tt{text-decoration:line-through}
.ev.next{padding:14px 0;border-top:1px solid #2c3550;border-bottom:1px solid #2c3550}
.ev.next .tm{font-size:26px;font-weight:600;color:#ffcf70}
.ev.next .dot{width:14px;height:14px;margin-top:10px;border:0;background:#ffcf70}
.ev.next .tt{font-size:26px;font-weight:600}
.ev.tom .dot{border-color:#7fb2ff}
.list.tint{gap:8px}
.ev.col{margin:0 -14px;padding:8px 14px;border-radius:14px}
.ev.col .dot{visibility:hidden}
.ev.col .sb{color:inherit;opacity:.85}
.ev.col.done{opacity:.5}
.ev.col.next{border:0;padding:10px 14px;box-shadow:inset 0 0 0 3px #ffcf70}
.ev.col.next .tm{color:inherit}
.msg{font-size:20px;color:#c6cfe0;line-height:1.4}
.tomo{margin-top:auto;padding-top:18px;border-top:1px solid #2c3550;display:flex;flex-direction:column;gap:12px}
.tomo .th{display:flex;justify-content:space-between;align-items:baseline;gap:16px}
.tomo .tt1{font-size:26px;font-weight:600}
.tomo .ts{font-size:16px;color:#aeb9cf;text-align:right}
.tomo .line{font-size:19px}
.tomo.can{cursor:pointer}
.tomo .chev{flex:none;display:inline-flex;align-items:center;gap:6px;font-size:15px;color:#ffcf70;white-space:nowrap}
.tomo .chev svg{width:22px;height:22px}
.tomo.open{border-top-color:#ffcf70}
.tomo .lblrow{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.acts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.act{min-height:64px;padding:10px 16px;border-radius:18px;background:#1a2238;border:1px solid #2c3550;display:flex;align-items:center;gap:10px;font-size:17px;font-weight:500;color:#fff}
.act span.g{flex-grow:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.act .badge{min-width:28px;padding:2px 8px;border-radius:999px;background:#ffcf70;color:#14192b;font-weight:600;text-align:center}
.act .badge.red{background:#ff6b5e;color:#fff}
.tabs{display:flex;gap:10px;flex-wrap:wrap}
.tab{height:48px;padding:0 18px;border-radius:999px;background:#1a2238;border:1px solid #2c3550;color:#fff;font-size:17px;font-weight:500;display:flex;align-items:center;gap:8px}
.tab.on{background:#ffcf70;border-color:#ffcf70;color:#14192b}
.items.scroll{flex-grow:1;min-height:0;overflow-y:auto;align-content:start;grid-template-columns:minmax(0,1fr);gap:10px}
.items.scroll .item{min-height:58px}
.acts.four{gap:10px}
.acts.four .act{position:relative;flex-direction:column;justify-content:center;gap:4px;min-height:78px;padding:8px 6px;font-size:16px;text-align:center}
.acts.four .act span.g{flex-grow:0;max-width:100%}
.acts.four .act .badge{position:absolute;top:6px;right:8px;min-width:24px;padding:1px 6px;font-size:14px}
.item .due{margin-left:auto;flex-shrink:0;font-size:15px;color:#aeb9cf}
.item .due.late{color:#ff8a80}
.item .due.today{color:#ffcf70}
.act.hot{background:#ffcf70;border-color:#ffcf70;color:#14192b}
.act.off{color:#98a4bb}
.sheet{position:absolute;left:0;top:0;right:0;bottom:0;padding:32px 36px;border-radius:28px;background:#0b0f1c;display:none;flex-direction:column;gap:22px}
.sheet.open{display:flex}
.sheet .sh{display:flex;justify-content:space-between;align-items:center}
.sheet .x{width:52px;height:52px;border-radius:50%;background:#1a2238;border:1px solid #2c3550;display:flex;align-items:center;justify-content:center}
.items{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.item{min-height:64px;padding:10px 18px;border-radius:18px;background:#1a2238;border:1px solid #2c3550;display:flex;align-items:center;gap:14px;font-size:21px;color:#fff}
.item .mk{width:22px;height:22px;flex-shrink:0;border-radius:50%;border:2px solid #c6cfe0}
.item .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.item.bought{color:#98a4bb}
.item.bought .mk{border-color:#ffcf70;background:#ffcf70}
.item.bought .nm{text-decoration:line-through}
.kal{position:absolute;left:0;top:0;right:0;bottom:0;padding:26px 32px 28px;background:#0b0f1c;color:#fff;display:none;flex-direction:column;gap:16px}
.kal.open{display:flex}
.kh{display:flex;align-items:center;gap:12px;height:56px;flex-shrink:0}
.kh .kt{font-size:32px;font-weight:600;flex-grow:1}
.kh .kn{font-size:15px;color:#aeb9cf;margin-right:8px}
.kb{height:52px;min-width:52px;padding:0 18px;border-radius:999px;background:#1a2238;border:1px solid #2c3550;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:500;color:#fff}
.kbody{display:flex;gap:20px;flex-grow:1;min-height:0}
.kmonth{flex-grow:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.kwd{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#aeb9cf;text-align:center;flex-shrink:0}
.kgrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;flex-grow:1;min-height:0}
.kd{min-width:0;min-height:0;padding:6px 6px 4px;border-radius:12px;background:#141a2c;border:1px solid transparent;display:flex;flex-direction:column;gap:3px;overflow:hidden;color:#fff}
.kd.out{background:#0f1423;color:#7c879d}
.kd.out .kc{opacity:.5}
.kd.sel{border-color:#ffcf70}
.kd .n{font-size:16px;font-weight:500;line-height:22px;width:26px;text-align:center;border-radius:999px;flex-shrink:0}
.kd.today .n{background:#ffcf70;color:#14192b;font-weight:600}
.kc{font-size:13px;line-height:18px;padding:0 6px;border-radius:6px;background:#2c3550;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0}
.kmore{font-size:12px;line-height:14px;color:#aeb9cf;padding:0 6px}
.kday{width:340px;flex-shrink:0;padding:18px 18px 16px;border-radius:20px;background:#141a2c;display:flex;flex-direction:column;gap:12px;min-height:0}
.kday .dt{font-size:22px;font-weight:600}
.kday .kl{display:flex;flex-direction:column;gap:8px;overflow-y:auto;flex-grow:1;min-height:0}
.ke{padding:9px 12px;border-radius:12px;background:#1f2740;color:#fff;display:flex;flex-direction:column;gap:2px}
.ke .t1{font-size:15px;opacity:.9;font-variant-numeric:tabular-nums}
.ke .t2{font-size:19px;font-weight:500;line-height:1.25}
.ke .t3{font-size:14px;opacity:.85}
.kleg{display:flex;flex-wrap:wrap;gap:6px 12px;padding-top:10px;border-top:1px solid #2c3550;font-size:14px;color:#c6cfe0;flex-shrink:0}
.kleg span{display:flex;align-items:center;gap:6px}
.kleg i{width:12px;height:12px;border-radius:50%;background:#2c3550}
`;

  class TabletSchonerCard extends HTMLElement {
    setConfig(config) {
      this._raw = config || {};
      this._cfg = Object.assign({}, DEF, fromSettings(this._settings), this._raw);
    }
    _applySettings(s) {
      this._settings = s;
      const before = JSON.stringify(this._cfg);
      this._cfg = Object.assign({}, DEF, fromSettings(s), this._raw || {});
      if (JSON.stringify(this._cfg) === before) return;
      // alles neu zeichnen und Abos mit den neuen Entitäten aufbauen
      this._hSig = this._wSig = this._pSig = this._bSig = this._kSig = this._sceneKey = null;
      if (this._subKey && this._subKey !== this._cfg.weather) { this._dropSubs(); }
      if (this._hass) { this._subscribe(); this._loadCalendar(); this._renderLive(); this._renderHours(); }
    }
    _dropSubs() {
      for (const k of ['_unsubH', '_unsubD']) {
        const u = this[k]; this[k] = null;
        if (u) Promise.resolve(u).then((f) => { try { f && f(); } catch (e) { /* ignore */ } }).catch(() => {});
      }
      this._subKey = null;
    }
    getCardSize() { return 12; }

    set hass(hass) {
      const first = !this._hass;
      this._hass = hass;
      if (first) {
        loadSettings(hass).then((s) => s && this._applySettings(s));
        this._findSatellite();
      }
      if (!this._built) this._build();
      this._subscribe();
      this._renderLive();
    }

    connectedCallback() {
      this._ensureFont();
      if (!this._cfg) this.setConfig({});
      this._offSettings = onSettings((s) => this._applySettings(s));
      loadSettings(this._hass).then((s) => s && this._applySettings(s));
      if (!this._built) this._build();
      this._onResize = () => this._fit();
      window.addEventListener('resize', this._onResize);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this._placeMoon());
      this._onVis = () => this.$.root.classList.toggle('paused', document.hidden);
      document.addEventListener('visibilitychange', this._onVis);
      this._fit();
      this._tickId = setInterval(() => this._tick(), 5000);
      this._calId = setInterval(() => this._loadCalendar(), 5 * 60 * 1000);
      this._taskId = setInterval(() => this._loadTaskCounts(), 5 * 60 * 1000);
      this._tick();
      if (this._hass) { this._subscribe(); this._loadCalendar(); }
    }

    disconnectedCallback() {
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('visibilitychange', this._onVis);
      clearInterval(this._tickId); clearInterval(this._calId); clearInterval(this._taskId);
      clearTimeout(this._sheetTimer); clearTimeout(this._offTimer); clearTimeout(this._kalTimer);
      if (this._offSettings) this._offSettings();
      this._dropSubs();
    }

    _ensureFont() {
      if (document.getElementById('tablet-schoner-font')) return;
      const l = document.createElement('link');
      l.id = 'tablet-schoner-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600&family=Manrope:wght@300&display=swap';
      document.head.appendChild(l);
    }

    _build() {
      this._built = true;
      const sr = this.attachShadow({ mode: 'open' });
      sr.innerHTML = `<style>${CSS}</style>
<div class="root" id="root">
 <div class="stage" id="stage">
  <div class="sky" id="sky"></div>
  <div class="content" id="content">
   <div class="left" id="left">
    <div class="date" id="date"></div>
    <div class="clock" id="clock"></div>
    <div class="wrow"><span id="wicon"></span><div class="temp" id="temp"></div><div class="wtext" id="wtext"></div></div>
    <div class="hint" id="hint">Tippen auf den Himmel: Grundriss</div>
   </div>
   <button class="bright" id="bright" type="button" aria-label="Helligkeit">
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>
   </button>
   <div class="bpop" id="bpop">
    <div class="row"><span class="g">Helligkeit automatisch</span><button class="tg" id="bauto" type="button" aria-label="Helligkeit automatisch"></button></div>
    <div class="row"><span>Hell</span><input type="range" id="bslider" min="1" max="100" step="1"><span class="val" id="bval"></span></div>
    <div class="sub" id="bsub"></div>
   </div>
   <button class="plan" id="plan" type="button">
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h18v16H3zM3 11h7M10 4v9M14 20v-6h7"/></svg>
    <span>Grundriss</span>
   </button>
   <button class="hours" id="hours" type="button" aria-label="Wetter öffnen">
    <div class="lbl" id="hlbl">Die nächsten Stunden</div>
    <div class="hgrid" id="hgrid"></div>
    <div class="note" id="hnote"></div>
   </button>
   <div class="panel" id="panel">
    <div class="phead"><div class="ti" id="ptitle">Heute</div><div class="su" id="psub"></div>
     <button class="kbtn" id="bkal" type="button" aria-label="Kalender öffnen"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.200h.01M12 17.200h.01"/></svg></button>
    </div>
    <div class="list" id="today"></div>
    <div class="tomo" id="tomo"></div>
    <div class="acts">
     <button class="act" id="bshop" type="button">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffcf70" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2.5l2 11h10l2-8H7"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>
      <span class="g">Einkauf</span><span class="badge" id="shopn">0</span>
     </button>
     <button class="act hide" id="btask" type="button">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffcf70" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11M3.5 6l1.200 1.200L7 5M3.5 12l1.200 1.200L7 11M3.5 18l1.200 1.200L7 17"/></svg>
      <span class="g">Aufgaben</span><span class="badge" id="taskn">0</span>
     </button>
     <button class="act" id="bmusic" type="button"><span id="micon"></span><span class="g" id="mlabel"></span></button>
     <button class="act" id="boff" type="button">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.7-1 1.300-1 2H9c0-.7-.3-1.300-1-2z"/></svg>
      <span class="g" id="offlabel">Alles aus</span>
     </button>
    </div>
    <div class="sheet" id="sheet">
     <div class="sh">
      <div style="display:flex;align-items:baseline;gap:14px"><div style="font-size:30px;font-weight:600" id="sheett">Einkaufsliste</div><div style="font-size:16px;color:#aeb9cf" id="sheetn"></div></div>
      <button class="x" id="sheetx" type="button" aria-label="Liste schließen"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
     </div>
     <div class="tabs" id="tabs"></div>
     <div class="items" id="items"></div>
     <div style="margin-top:auto;font-size:16px;color:#aeb9cf" id="sheetnote">Antippen hakt einen Eintrag ab. Schließt sich nach 30 Sekunden von selbst.</div>
    </div>
   </div>
  </div>
  <div class="dim" id="dim"></div>
  <div class="kal" id="kal">
   <div class="kh">
    <div class="kt" id="ktitle"></div><div class="kn" id="knote"></div>
    <button class="kb" id="kprev" type="button" aria-label="Voriger Monat"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="kb" id="ktoday" type="button">Heute</button>
    <button class="kb" id="knext" type="button" aria-label="Nächster Monat"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
    <button class="kb" id="kx" type="button" aria-label="Kalender schließen"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
   </div>
   <div class="kbody">
    <div class="kmonth"><div class="kwd">${WD.map((d) => `<div>${d}</div>`).join('')}</div><div class="kgrid" id="kgrid"></div></div>
    <div class="kday"><div class="dt" id="kdt"></div><div class="kl" id="klist"></div><div class="kleg" id="kleg"></div></div>
   </div>
  </div>
 </div>
</div>`;
      this.$ = {};
      sr.querySelectorAll('[id]').forEach((el) => { this.$[el.id] = el; });
      const stop = (fn) => (e) => { e.stopPropagation(); fn(e); };
      this.$.root.addEventListener('click', () => navigate(homeOf(this._cfg)));
      this.$.panel.addEventListener('click', (e) => e.stopPropagation());
      this.$.plan.addEventListener('click', stop(() => navigate(homeOf(this._cfg))));
      this.$.hours.addEventListener('click', stop(() => { if (this._cfg.weather_path) navigate(this._cfg.weather_path); else this._moreInfo(this._cfg.weather); }));
      this.$.bshop.addEventListener('click', stop(() => this._openSheet()));
      this.$.btask.addEventListener('click', stop(() => this._openTasks()));
      this.$.tomo.addEventListener('click', stop(() => this._toggleTomo()));
      this.$.tabs.addEventListener('click', stop((e) => {
        const b = e.target.closest ? e.target.closest('.tab') : null;
        if (b) { if (this._sheetMode === 'tasks') this._taskList = b.dataset.id; else this._shopList = b.dataset.id; this._armSheet(); this._loadSheet(); }
      }));
      this.$.sheetx.addEventListener('click', stop(() => this._closeSheet()));
      this.$.bmusic.addEventListener('click', stop(() => this._toggleMusic()));
      this.$.bright.addEventListener('click', stop(() => this._toggleBright()));
      this.$.bpop.addEventListener('click', (e) => e.stopPropagation());
      this.$.bauto.addEventListener('click', stop(() => this._setAuto()));
      this.$.bslider.addEventListener('input', () => { this.$.bval.textContent = this.$.bslider.value + ' %'; this._armBright(); });
      this.$.bslider.addEventListener('change', () => this._setBrightness(Number(this.$.bslider.value)));
      this.$.boff.addEventListener('click', stop(() => this._allOff()));
      this.$.bkal.addEventListener('click', stop(() => this._openKal()));
      this.$.kal.addEventListener('click', (e) => { e.stopPropagation(); this._armKal(); });
      this.$.klist.addEventListener('scroll', () => this._armKal(), { passive: true });
      this.$.kx.addEventListener('click', stop(() => this._closeKal()));
      this.$.kprev.addEventListener('click', stop(() => this._kalMove(-1)));
      this.$.knext.addEventListener('click', stop(() => this._kalMove(1)));
      this.$.ktoday.addEventListener('click', stop(() => this._kalMove(0)));
      this.$.kgrid.addEventListener('click', stop((e) => {
        const b = e.target.closest ? e.target.closest('.kd') : null;
        if (b) { this._kalSel = new Date(Number(b.dataset.t)); this._armKal(); this._renderKal(); }
      }));
      this.$.items.addEventListener('click', stop((e) => {
        const b = e.target.closest ? e.target.closest('.item') : null;
        if (b) this._buy(b.dataset.uid);
      }));
    }

    _fit() {
      if (!this.$) return;
      const s = Math.min(window.innerWidth / W, window.innerHeight / H);
      this.$.stage.style.transform = `scale(${s})`;
      this._placeMoon();
    }

    /*
     * The moon goes where the sky is free: between the weather hint and the forecast box (their
     * heights depend on fonts, forecast and text), else beside the weather row, else next to the
     * clock. Measured in stage pixels, with room for the gentle drift of the content.
     */
    _placeMoon() {
      if (!this.$) return;
      const m = this.$.sky.querySelector('.moon');
      if (!m) return;
      const lbl = this.$.sky.querySelector('.moonlbl');
      const st = this.$.stage.getBoundingClientRect();
      const k = st.width / W;
      if (!k) return;
      const R = (el) => { const r = el.getBoundingClientRect(); return { l: (r.left - st.left) / k, t: (r.top - st.top) / k, r: (r.right - st.left) / k, b: (r.bottom - st.top) / k }; };
      const RIGHT = 560, PAD = 8;
      const hint = R(this.$.hint), hours = R(this.$.hours), wt = R(this.$.wtext), clock = R(this.$.clock);
      const put = (size, top, left, label) => {
        m.style.width = m.style.height = size + 'px';
        m.style.top = Math.round(top) + 'px';
        m.style.left = Math.round(left) + 'px';
        const svg = m.querySelector('svg');
        if (svg) { svg.setAttribute('width', size); svg.setAttribute('height', size); }
        if (!lbl) return;
        lbl.style.display = label ? '' : 'none';
        if (label) { lbl.style.left = Math.round(left - 14 - 186) + 'px'; lbl.style.top = Math.round(top + size / 2 - 18) + 'px'; }
      };
      const gap = hours.t - hint.b - 2 * PAD;
      if (gap >= 40) {
        const size = Math.min(58, gap);
        const top = hint.b + PAD + (gap - size) / 2;
        // label left of the moon, only if it stays clear of the hint text and the box
        const labelOk = top + size / 2 - 18 > hint.b + 2 && top + size / 2 + 18 < hours.t - 4;
        put(size, top, RIGHT - size, labelOk);
        return;
      }
      if (RIGHT - wt.r >= 64) {
        const size = Math.min(58, RIGHT - wt.r - 20);
        put(size, (wt.t + wt.b) / 2 - size / 2, RIGHT - size, false);
        return;
      }
      const size = Math.max(36, Math.min(58, 606 - clock.r - 16));
      put(size, clock.t + 20, Math.min(606 - size, clock.r + 8), false);
    }

    /* ---------- Daten ---------- */

    _subscribe() {
      const hass = this._hass;
      if (!hass || !hass.connection || !this.isConnected) return;
      const key = this._cfg.weather;
      if (this._subKey === key) return;
      this._subKey = key;
      this._subAt = Date.now();
      this._hourlyAt = 0;
      const sub = (type, cb) => {
        try {
          const p = hass.connection.subscribeMessage(cb, { type: 'weather/subscribe_forecast', forecast_type: type, entity_id: key });
          // abgelehnt (z. B. Wetter-Entität beim Start von Home Assistant noch nicht da): der Wächter in _tick() abonniert neu
          Promise.resolve(p).catch(() => { this._subFailed = true; });
          return p;
        } catch (e) { this._subFailed = true; return null; }
      };
      this._subFailed = false;
      this._unsubH = sub('hourly', (m) => { this._hourlyAt = Date.now(); this._hourly = (m && m.forecast) || []; this._renderHours(); this._renderWeather(); });
      this._unsubD = sub('daily', (m) => { this._daily = (m && m.forecast) || []; this._renderPlan(); });
      this._loadCalendar();
    }

    _calendarIds() {
      const c = this._cfg.calendars;
      if (Array.isArray(c) && c.length) return c;
      return Object.keys(this._hass.states).filter((id) => id.startsWith('calendar.')).sort();
    }

    /* Termine aller gewählten Kalender im Zeitraum, mit Kalender und dessen Farbe. */
    async _fetchEvents(start, end) {
      const hass = this._hass;
      const colors = this._cfg.calendar_colors || {};
      const out = [];
      await Promise.all(this._calendarIds().map(async (id) => {
        try {
          const list = await hass.callApi('GET', `calendars/${id}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
          for (const ev of list || []) {
            const allDay = !!(ev.start && ev.start.date && !ev.start.dateTime);
            const s = allDay ? new Date(ev.start.date + 'T00:00:00') : new Date(ev.start.dateTime || ev.start);
            const e = allDay ? new Date(ev.end.date + 'T00:00:00') : new Date(ev.end.dateTime || ev.end);
            if (isNaN(s)) continue;
            out.push({ title: ev.summary || '(ohne Titel)', start: s, end: isNaN(e) ? s : e, allDay, where: ev.location || '', cal: id, color: okColor(colors[id]) });
          }
        } catch (e) { this._calError = true; }
      }));
      out.sort((a, b) => (a.allDay === b.allDay ? a.start - b.start : a.allDay ? -1 : 1));
      return out;
    }

    async _loadCalendar() {
      const hass = this._hass;
      if (!hass || !this.isConnected) return;
      this._hasCal = this._calendarIds().length > 0;
      if (!this._hasCal) { this._events = []; this._renderPlan(); return; }
      const start = new Date(); start.setHours(0, 0, 0, 0);
      this._events = await this._fetchEvents(start, new Date(start.getTime() + 2 * 86400000));
      this._renderPlan();
      if (this.$ && this.$.kal.classList.contains('open')) this._loadKal();
    }

    /* ---------- Darstellung ---------- */

    _phase() {
      const sun = this._hass && this._hass.states[this._cfg.sun];
      if (!sun) { const h = new Date().getHours(); return h < 6 || h >= 21 ? 'Nacht' : h < 9 ? 'Morgen' : h < 17 ? 'Tag' : 'Abend'; }
      const e = Number(sun.attributes.elevation);
      if (isNaN(e)) return sun.state === 'below_horizon' ? 'Nacht' : 'Tag';
      if (e < -6) return 'Nacht';
      if (e < 8) return sun.attributes.rising ? 'Morgen' : 'Abend';
      return 'Tag';
    }

    _sunHours() {
      const sun = this._hass && this._hass.states[this._cfg.sun];
      const dec = (iso) => { const d = new Date(iso); return isNaN(d) ? null : d.getHours() + d.getMinutes() / 60; };
      const r = sun ? dec(sun.attributes.next_rising) : null, s = sun ? dec(sun.attributes.next_setting) : null;
      return { rise: r == null ? 7 : r, set: s == null ? 18 : s };
    }
    _isDark(hour) { const h = this._sunHours(); return hour < h.rise || hour >= h.set; }

    _tick() {
      if (!this.$) return;
      const now = new Date();
      const c = hm(now);
      if (c !== this._clock) {
        this._clock = c;
        this.$.clock.textContent = c;
        this.$.date.textContent = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
        this._renderPlan();
        this._renderHours();
      }
      this._liveAt = 0;
      this._renderLive();
      this._checkForecast();
    }

    /*
     * Forecast watchdog. After a Home Assistant restart the websocket reconnects and re-sends the
     * subscription while the weather entity may not exist yet; Core rejects it and nothing retries,
     * so the card would show "Vorhersage wird geladen …" until the page is reloaded. Resubscribe if
     * the subscription failed, delivered nothing within a minute, or went silent for three hours
     * (met.no pushes about every hour). At most once a minute.
     */
    _checkForecast() {
      if (!this._subKey || !this._hass || !this.isConnected) return;
      const ts = Date.now();
      const since = ts - (this._subAt || ts);
      const stale = this._subFailed
        || (!this._hourlyAt && since > 60 * 1000)
        || (this._hourlyAt && ts - this._hourlyAt > 3 * 3600 * 1000);
      if (!stale || since < 60 * 1000) return;
      this._dropSubs();
      this._subscribe();
    }

    _renderLive() {
      if (!this.$ || !this._hass) return;
      const ts = Date.now();
      if (this._liveAt && ts - this._liveAt < 1000) return;
      this._liveAt = ts;
      this._renderScene();
      this._renderWeather();
      this._renderButtons();
      const n = Object.keys(this._hass.states).filter((id) => id.startsWith('calendar.')).length;
      if (n !== this._calCount) { this._calCount = n; this._loadCalendar(); }
    }

    _renderScene() {
      if (!this._hass) return;
      const w = this._hass.states[this._cfg.weather];
      const cond = w ? w.state : 'cloudy';
      const kind = KIND[cond] || 'cloud';
      const t = this._phase();
      const moon = moonInfo(new Date());
      const key = t + '|' + cond + '|' + Math.round(moon.p * 120);
      if (key === this._sceneKey) return;
      this._sceneKey = key;
      const night = t === 'Nacht';
      const storm = kind === 'storm', rain = kind === 'rain' || storm, heavy = cond === 'pouring' || storm;
      const wet = rain || kind === 'snow' || kind === 'fog';
      const clear = !wet;
      const overcast = kind === 'cloud';
      let h = '';
      if (clear && !overcast && (t === 'Morgen' || t === 'Abend')) h += `<div class="glowbg" style="background:radial-gradient(closest-side,${t === 'Morgen' ? 'rgba(255,214,150,.5)' : 'rgba(255,150,90,.48)'},rgba(255,255,255,0))"></div>`;
      if (!night && clear && !overcast) h += `<div class="sun" style="top:${{ Morgen: 410, Tag: 340, Abend: 430 }[t]}px;background:${t === 'Tag' ? '#ffe08a' : '#ffc070'}"></div>`;
      if (night && clear && !overcast) {
        h += `<div class="moon">${moonSvg(moon.p, 58)}</div>`;
        h += `<div class="moonlbl">${moon.name}${moon.name === 'Neumond' ? '' : '<br>' + Math.round(moon.lit * 100) + ' % beleuchtet'}</div>`;
      }
      if (night && clear) { const n = overcast ? 14 : 44; for (let i = 0; i < n; i++) h += `<div class="st" style="left:${(rnd(i, 1) * 100).toFixed(1)}%;top:${(rnd(i, 2) * 70).toFixed(1)}%;animation-duration:${(3 + rnd(i, 3) * 5).toFixed(1)}s;animation-delay:-${(rnd(i, 4) * 6).toFixed(1)}s"></div>`; }
      if (kind !== 'clear') {
        const n = kind === 'partly' ? 4 : 7;
        const col = night || wet || overcast ? 'rgba(140,150,172,.36)' : t === 'Tag' ? 'rgba(255,255,255,.84)' : 'rgba(255,224,214,.5)';
        for (let i = 0; i < n; i++) { const far = i % 2 === 1; h += `<div class="cw" style="top:${40 + i * 54}px;animation-duration:${far ? 190 + i * 20 : 95 + i * 18}s;animation-delay:-${(rnd(i, 5) * 150).toFixed(0)}s"><div class="cl" style="color:${col};transform:scale(${far ? 0.6 : 1});opacity:${far ? 0.6 : 1}"></div></div>`; }
      }
      if (wet || overcast) h += `<div class="veil" style="background:${storm ? 'rgba(28,32,48,.74)' : overcast ? 'rgba(54,62,80,.42)' : 'rgba(54,62,80,.6)'}"></div>`;
      if (kind === 'fog') h += '<div class="fg" style="top:240px"></div><div class="fg" style="top:390px;animation-duration:55s"></div><div class="fg" style="top:540px;animation-duration:70s"></div>';
      if (rain) { const n = heavy ? 60 : 40; for (let i = 0; i < n; i++) h += `<div class="dr" style="left:${(rnd(i, 7) * 108).toFixed(1)}%;animation-duration:${((heavy ? 0.5 : 0.7) + rnd(i, 8) * 0.5).toFixed(2)}s;animation-delay:-${(rnd(i, 9) * 1.2).toFixed(2)}s;opacity:${(0.2 + rnd(i, 10) * 0.35).toFixed(2)}"></div>`; }
      if (kind === 'snow') { for (let i = 0; i < 36; i++) { const s = (3 + rnd(i, 11) * 5).toFixed(1); h += `<div class="sn" style="left:${(rnd(i, 12) * 100).toFixed(1)}%;width:${s}px;height:${s}px;animation-duration:${(7 + rnd(i, 13) * 8).toFixed(1)}s;animation-delay:-${(rnd(i, 14) * 14).toFixed(1)}s;opacity:${(0.5 + rnd(i, 15) * 0.5).toFixed(2)}"></div>`; } }
      if (storm && !night) h += '<div class="flash"></div>';
      this.$.sky.innerHTML = h;
      this._placeMoon();
      this.$.root.style.background = SKY[t];
      const darkInk = t === 'Tag' && clear && !overcast;
      this.$.left.style.color = darkInk ? '#0c2238' : '#ffffff';
      this.$.dim.style.opacity = this._cfg.dim ? { Morgen: 0.05, Tag: 0, Abend: 0.12, Nacht: 0.3 }[t] : 0;
      this._renderWeather();
      this._renderHours();
    }

    _renderWeather() {
      if (!this._hass || !this.$) return;
      const w = this._hass.states[this._cfg.weather];
      if (!w || w.state === 'unavailable' || w.state === 'unknown') { this.$.wicon.innerHTML = ''; this.$.temp.textContent = '–'; this.$.wtext.textContent = 'Wetter nicht verfügbar'; return; }
      const kind = KIND[w.state] || 'cloud';
      const dark = this._phase() === 'Nacht' || this._isDark(new Date().getHours());
      const t = Number(w.attributes.temperature);
      let text = LABEL[w.state] || w.state;
      const next = this._nextHours();
      if (next.length) {
        const wetNow = ['rain', 'storm', 'snow'].includes(kind);
        if (wetNow) { const dry = next.find((x) => !(x.mm > 0)); if (dry) text += ` · lässt gegen ${dry.hour} Uhr nach`; }
        else { const wet = next.find((x) => x.mm > 0); text += wet ? ` · ${wet.kind === 'snow' ? 'Schnee' : 'Regen'} ab ${wet.hour} Uhr` : ' · trocken'; }
      }
      const sig = w.state + dark + t + text;
      if (sig === this._wSig) return;
      this._wSig = sig;
      this.$.wicon.innerHTML = iconSvg(kind, dark, 68);
      this.$.temp.textContent = isNaN(t) ? '–' : Math.round(t) + '°';
      this.$.wtext.textContent = text;
      this._placeMoon();
    }

    _nextHours() {
      const now = Date.now();
      return (this._hourly || []).map((f) => ({ d: new Date(f.datetime), f })).filter((x) => !isNaN(x.d) && x.d.getTime() > now).slice(0, Math.max(1, Math.min(24, Number(this._cfg.hours) || 16)))
        .map((x) => ({ hour: x.d.getHours(), temp: x.f.temperature, mm: Number(x.f.precipitation) || 0, kind: KIND[x.f.condition] || 'cloud', cond: LABEL[x.f.condition] || '' }));
    }

    _renderHours() {
      if (!this.$) return;
      const next = this._nextHours();
      const sig = JSON.stringify(next);
      if (sig === this._hSig) return;
      this._hSig = sig;
      if (!next.length) { this.$.hgrid.innerHTML = ''; this.$.hnote.textContent = 'Vorhersage wird geladen …'; return; }
      // more than 8 hours: two rows, smaller cells; midnight is marked so the next day stands out
      const dense = next.length > 8;
      const cols = dense ? Math.ceil(next.length / 2) : next.length;
      this.$.hgrid.classList.toggle('dense', dense);
      this.$.hgrid.style.setProperty('--hcols', String(cols));
      this.$.hlbl.textContent = `Die nächsten ${next.length} Stunden`;
      this.$.hgrid.innerHTML = next.map((x, i) => `<div class="hcol"><div class="h${x.hour === 0 && i > 0 ? ' day' : ''}">${x.hour} Uhr</div>${iconSvg(x.kind, this._isDark(x.hour), dense ? 32 : 44)}<div class="t">${isNaN(Number(x.temp)) ? '–' : Math.round(x.temp) + '°'}</div><div class="mm${x.mm > 0 ? ' wet' : ''}">${num(x.mm)} mm</div></div>`).join('');
      const total = next.reduce((a, b) => a + b.mm, 0);
      requestAnimationFrame(() => this._placeMoon());
      this.$.hnote.textContent = total > 0 ? `Zusammen ${num(total)} mm Niederschlag bis ${next[next.length - 1].hour} Uhr` : `Kein Niederschlag bis ${next[next.length - 1].hour} Uhr`;
    }

    _renderPlan() {
      if (!this.$ || !this._hass) return;
      const now = new Date();
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const all = this._events || [];
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const today = all.filter((e) => e.start < tomorrow && e.end > dayStart && (e.allDay ? e.start <= dayStart : sameDay(e.start, now) || e.end > now));
      const tomo = all.filter((e) => (e.allDay ? e.start <= tomorrow && e.end > tomorrow : sameDay(e.start, tomorrow)));
      const isPast = (e) => !e.allDay && e.end <= now;
      const open = today.filter((e) => !e.allDay && !isPast(e));
      const evening = now.getHours() >= 17 || (now.getHours() >= 12 && this._hasCal && open.length === 0);
      const nextEv = open[0];
      const row = (e, cls, sub) => `<div class="ev ${cls}${e.color ? ' col' : ''}"${tint(e.color)}><div class="tm">${e.allDay ? 'ganztg.' : hm(e.start)}</div><div class="dot"></div><div class="tx"><div class="tt">${esc(e.title)}</div>${sub ? `<div class="sb">${esc(sub)}</div>` : ''}</div></div>`;
      const inTxt = (e) => {
        if (e.start <= now) return 'läuft bis ' + hm(e.end);
        const diff = Math.round((e.start - now) / 60000);
        return diff < 60 ? `in ${diff} Min.` : `in ${Math.floor(diff / 60)} Std. ${diff % 60} Min.`;
      };
      let list = today;
      if (evening) list = today.filter((e) => !isPast(e));
      const max = evening ? 3 : 6;
      const shown = list.slice(0, max);
      let html = shown.map((e) => {
        if (e === nextEv) return row(e, 'next', inTxt(e) + (e.where ? ' · ' + e.where : ''));
        return row(e, isPast(e) ? 'done' : '', '');
      }).join('');
      if (list.length > max) html += `<div class="note">+ ${list.length - max} weitere</div>`;
      if (this._hasCal === undefined) html = '';
      else if (!this._hasCal) html = '<div class="msg">Noch kein Kalender verbunden. Sobald in Home Assistant ein Kalender eingerichtet ist, erscheinen hier die Termine.</div>';
      else if (!list.length) html = `<div class="msg">${evening && today.length ? 'Für heute steht nichts mehr an.' : 'Heute keine Termine.'}</div>`;
      const ph = this._phase();
      this.$.ptitle.textContent = evening ? (ph === 'Nacht' ? 'Heute Nacht' : 'Heute Abend') : 'Heute';
      const pastN = today.filter(isPast).length;
      this.$.psub.textContent = !this._hasCal ? '' : evening ? (open.length === 0 ? (today.length ? 'alles erledigt' : '') : open.length === 1 ? 'noch 1 Termin' : `noch ${open.length} Termine`) : today.length ? `${pastN} von ${today.length} vorbei` : '';
      const dly = (this._daily || []).find((f) => { const d = new Date(f.datetime); return !isNaN(d) && sameDay(d, tomorrow); });
      const wTom = dly ? `${isNaN(Number(dly.temperature)) ? '' : Math.round(dly.temperature) + '°, '}${LABEL[dly.condition] || ''}` : '';
      const wd = tomorrow.toLocaleDateString('de-DE', { weekday: 'long' });
      let th = '';
      const canOpen = !!this._hasCal && tomo.length > 0;
      if (!canOpen) this._tomoOpen = false;
      const chev = (up) => `<span class="chev">${up ? 'alle anzeigen' : 'zuklappen'}<svg viewBox="0 0 24 24" fill="none" stroke="#ffcf70" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/></svg></span>`;
      if (this._tomoOpen) {
        // aufgeklappt: „Morgen“ nimmt den Platz von „Heute“ ein und zeigt alle Termine
        const maxT = 7;
        th = `<div class="th"><div class="tt1">Morgen</div><div class="ts">${esc(wd)}${wTom ? ' · ' + esc(wTom) : ''}</div>${chev(false)}</div>`
          + `<div class="list" style="gap:10px">${tomo.slice(0, maxT).map((e) => row(e, 'tom', e.where || '')).join('')}</div>`
          + (tomo.length > maxT ? `<div class="note">+ ${tomo.length - maxT} weitere</div>` : '');
      } else if (evening) {
        th = `<div class="th"><div class="tt1">Morgen</div><div class="ts">${esc(wd)}${wTom ? ' · ' + esc(wTom) : ''}</div>${tomo.length > 4 ? chev(true) : ''}</div>`;
        if (this._hasCal) th += tomo.length ? `<div class="list" style="gap:10px">${tomo.slice(0, 4).map((e) => row(e, 'tom', '')).join('')}</div>${tomo.length > 4 ? `<div class="note">+ ${tomo.length - 4} weitere</div>` : ''}` : '<div class="line">Keine Termine.</div>';
      } else {
        const first = tomo.find((e) => !e.allDay) || tomo[0];
        const parts = [];
        if (this._hasCal) parts.push(tomo.length ? `${tomo.length} ${tomo.length === 1 ? 'Termin' : 'Termine'}` : 'keine Termine');
        if (first) parts.push(first.allDay ? first.title : `erster um ${hm(first.start)} ${first.title}`);
        if (wTom) parts.push(wTom);
        th = `<div class="lblrow"><div class="lbl">Morgen · ${esc(wd)}</div>${canOpen ? chev(true) : ''}</div><div class="line">${esc(parts.join(' · '))}</div>`;
      }
      // „Morgen“ lässt sich antippen, wenn mehr zu sehen ist (Abends ab 5 Terminen, tagsüber ab einem)
      const tappable = this._tomoOpen || (canOpen && (!evening || tomo.length > 4));
      const sig = html + '|' + th + '|' + (this._tomoOpen ? 1 : 0) + tappable;
      if (sig !== this._pSig) {
        this._pSig = sig; this.$.today.innerHTML = html; this.$.tomo.innerHTML = th;
        this.$.today.classList.toggle('tint', all.some((e) => e.color));
        this.$.today.style.display = this._tomoOpen ? 'none' : '';
        this.$.tomo.classList.toggle('open', !!this._tomoOpen);
        this.$.tomo.classList.toggle('can', tappable);
        this.$.tomo.setAttribute('role', tappable ? 'button' : 'group');
        this.$.tomo.setAttribute('aria-expanded', this._tomoOpen ? 'true' : 'false');
        this._tomoTappable = tappable;
      }
    }

    _toggleTomo() {
      if (!this._tomoTappable) return;
      this._tomoOpen = !this._tomoOpen;
      clearTimeout(this._tomoTimer);
      if (this._tomoOpen) this._tomoTimer = setTimeout(() => { this._tomoOpen = false; this._renderPlan(); }, 60000);
      this._renderPlan();
    }

    _renderButtons() {
      const st = this._hass.states;
      const shops = this._shopLists();
      const counts = shops.map((id) => Number(st[id].state)).filter((n) => !isNaN(n));
      this.$.shopn.textContent = counts.length ? counts.reduce((a, n) => a + n, 0) : '–';
      const mp = st[this._cfg.music_player];
      const s = mp ? mp.state : 'unavailable';
      const playing = s === 'playing';
      const usable = ['playing', 'paused', 'idle', 'on', 'buffering'].includes(s);
      const hasMusic = !!this._cfg.music_player, hasOff = !!this._cfg.all_off_script;
      const tasks = (this._cfg.tasks || []).filter((id) => st[id]);
      const hasTasks = tasks.length > 0;
      this._renderTaskBadge(tasks);
      const sig = s + (this._offStage || 0) + hasMusic + hasOff + hasTasks;
      this._renderBright();
      if (sig !== this._bSig) {
        this._bSig = sig;
        this.$.bmusic.classList.toggle('hide', !hasMusic);
        this.$.boff.classList.toggle('hide', !hasOff);
        this.$.btask.classList.toggle('hide', !hasTasks);
        this.$.bshop.parentElement.style.gridTemplateColumns = `repeat(${1 + hasTasks + hasMusic + hasOff},minmax(0,1fr))`;
        this.$.bshop.parentElement.classList.toggle('four', 1 + hasTasks + hasMusic + hasOff > 3);
        this.$.micon.innerHTML = playing ? '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="#ffcf70"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>' : `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="${usable ? '#ffcf70' : '#98a4bb'}"><path d="M8 5l11 7-11 7z"/></svg>`;
        this.$.mlabel.textContent = this._cfg.music_name + (playing ? ' läuft' : s === 'paused' ? ' pausiert' : usable ? ' starten' : ' aus');
        this.$.bmusic.classList.toggle('off', !usable);
        this.$.bmusic.setAttribute('aria-pressed', String(playing));
        const stage = this._offStage || 0;
        this.$.offlabel.textContent = stage === 1 ? 'Wirklich? Nochmal tippen' : stage === 2 ? 'Ausgeschaltet' : 'Alles aus';
        this.$.boff.classList.toggle('hot', stage > 0);
      }
    }

    /* ---------- Helligkeit dieses Satelliten ---------- */

    async _findSatellite() {
      const id = this._cfg && this._cfg.satellite || thisSatellite();
      if (!id || !this._hass) return;
      const list = await loadSatellites(this._hass);
      this._sat = (list || []).find((s) => s.id === id) || null;
      this._brSig = null;
      if (this.$) this._renderBright();
    }
    _ent(key) { const s = this._sat; return s && s.entities[key] ? this._hass.states[s.entities[key]] : null; }
    _renderBright() {
      if (!this.$) return;
      const br = this._ent('brightness');
      this.$.bright.classList.toggle('on', !!br);
      if (!br) { this.$.bpop.classList.remove('open'); return; }
      const auto = this._ent('auto'), lux = this._ent('illuminance');
      const autoOn = !!auto && auto.state === 'on';
      const sig = [br.state, auto && auto.state, lux && lux.state].join('|');
      if (sig === this._brSig) return;
      this._brSig = sig;
      this.$.bauto.parentElement.style.display = auto ? '' : 'none';
      this.$.bauto.classList.toggle('on', autoOn);
      this.$.bauto.setAttribute('aria-pressed', String(autoOn));
      if (document.activeElement !== this.$.bslider && this.shadowRoot.activeElement !== this.$.bslider) this.$.bslider.value = br.state;
      this.$.bval.textContent = Math.round(Number(br.state)) + ' %';
      this.$.bslider.disabled = autoOn;
      this.$.bsub.textContent = autoOn
        ? `Folgt dem Umgebungslicht${lux && !isNaN(Number(lux.state)) ? ` (${Math.round(Number(lux.state))} lx)` : ''}. Zum Einstellen von Hand die Automatik ausschalten.`
        : 'Fester Wert. Die Kurve der Automatik stellst du unter „HA Satelliten“ ein.';
    }
    _toggleBright() { this.$.bpop.classList.toggle('open'); this._brSig = null; this._renderBright(); this._armBright(); }
    _armBright() { clearTimeout(this._brTimer); this._brTimer = setTimeout(() => this.$.bpop.classList.remove('open'), 20000); }
    _setAuto() {
      const auto = this._ent('auto'); if (!auto) return;
      this._hass.callService('switch', auto.state === 'on' ? 'turn_off' : 'turn_on', { entity_id: auto.entity_id });
      this._armBright();
    }
    _setBrightness(v) {
      const br = this._ent('brightness'); if (!br) return;
      this._hass.callService('number', 'set_value', { entity_id: br.entity_id, value: v });
      this._armBright();
    }
    _moreInfo(entityId) {
      if (!entityId) return;
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
    }

    /* ---------- Monatsübersicht ---------- */

    _openKal() {
      const now = new Date();
      this._kalMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      this._kalSel = dayAt(now);
      this.$.bpop.classList.remove('open');
      this.$.kal.classList.add('open');
      this._armKal();
      this._renderKal();
      this._loadKal();
    }
    _closeKal() { clearTimeout(this._kalTimer); this.$.kal.classList.remove('open'); }
    /* schließt sich von selbst, damit der Schoner wieder zu sehen ist */
    _armKal() { clearTimeout(this._kalTimer); this._kalTimer = setTimeout(() => this._closeKal(), 90000); }
    _kalMove(step) {
      const now = new Date();
      const m = step ? new Date(this._kalMonth.getFullYear(), this._kalMonth.getMonth() + step, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
      this._kalMonth = m;
      this._kalSel = m.getFullYear() === now.getFullYear() && m.getMonth() === now.getMonth() ? dayAt(now) : m;
      this._armKal();
      this._renderKal();
      this._loadKal();
    }
    /* erster Montag im Raster und Zahl der Wochen des gezeigten Monats */
    _kalRange() {
      const m = this._kalMonth;
      const first = dayAt(m, -((m.getDay() + 6) % 7));
      const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      const weeks = Math.ceil(((m.getDay() + 6) % 7 + days) / 7);
      return { first, weeks };
    }
    async _loadKal() {
      if (!this._hass) return;
      const { first, weeks } = this._kalRange();
      const key = first.getTime() + '|' + weeks;
      this._kalKey = key;
      if (this._kalData && this._kalData.key !== key) this._kalData = null;
      if (!this._kalData) this._renderKal();
      const events = this._calendarIds().length ? await this._fetchEvents(first, dayAt(first, weeks * 7)) : [];
      if (this._kalKey !== key) return;   // inzwischen weitergeblättert
      this._kalData = { key, events };
      this._renderKal();
    }
    _renderKal() {
      if (!this.$ || !this._kalMonth) return;
      const m = this._kalMonth, today = dayAt(new Date());
      const { first, weeks } = this._kalRange();
      const data = this._kalData && this._kalData.key === first.getTime() + '|' + weeks ? this._kalData.events : null;
      const events = data || [];
      const max = weeks > 5 ? 3 : 4;
      this.$.ktitle.textContent = m.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
      this.$.knote.textContent = data ? '' : 'lädt …';
      this.$.kgrid.style.gridTemplateRows = `repeat(${weeks},minmax(0,1fr))`;
      let h = '';
      for (let i = 0; i < weeks * 7; i++) {
        const d = dayAt(first, i);
        const list = events.filter((e) => onDay(e, d));
        const cls = (d.getMonth() !== m.getMonth() ? ' out' : '') + (sameDay(d, today) ? ' today' : '') + (sameDay(d, this._kalSel) ? ' sel' : '');
        const shown = list.length > max ? list.slice(0, max - 1) : list;
        h += `<button class="kd${cls}" type="button" data-t="${d.getTime()}" aria-label="${esc(d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }))}, ${list.length} Termine"><span class="n">${d.getDate()}</span>${shown.map((e) => `<span class="kc"${tint(e.color)}>${e.allDay || e.start < d ? '' : hm(e.start) + ' '}${esc(e.title)}</span>`).join('')}${list.length > shown.length ? `<span class="kmore">+ ${list.length - shown.length} weitere</span>` : ''}</button>`;
      }
      const sel = this._kalSel;
      const dayList = events.filter((e) => onDay(e, sel));
      const when = (e) => (e.allDay ? 'ganztägig' : e.start < sel ? 'bis ' + hm(e.end) : hm(e.start) + (e.end > e.start ? ' – ' + hm(e.end) : ''));
      const dl = dayList.length ? dayList.map((e) => `<div class="ke"${tint(e.color)}><div class="t1">${when(e)}</div><div class="t2">${esc(e.title)}</div>${e.where ? `<div class="t3">${esc(e.where)}</div>` : ''}</div>`).join('') : `<div class="msg">${data ? 'Keine Termine.' : ''}</div>`;
      const colors = this._cfg.calendar_colors || {};
      const leg = this._calendarIds().filter((id) => okColor(colors[id])).map((id) => { const st = this._hass && this._hass.states[id]; return `<span><i style="background:${okColor(colors[id])}"></i>${esc((st && st.attributes.friendly_name) || id)}</span>`; }).join('');
      const sig = h + '|' + dl + '|' + leg;
      if (sig === this._kSig) return;
      this._kSig = sig;
      this.$.kgrid.innerHTML = h;
      this.$.kdt.textContent = sel.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
      this.$.klist.innerHTML = dl;
      this.$.kleg.innerHTML = leg;
      this.$.kleg.style.display = leg ? '' : 'none';
    }

    /* ---------- Aktionen ---------- */

    _toggleMusic() {
      const mp = this._hass.states[this._cfg.music_player];
      if (!mp || ['unavailable', 'unknown', 'off'].includes(mp.state)) return;
      this._hass.callService('media_player', mp.state === 'playing' ? 'media_pause' : 'media_play', { entity_id: this._cfg.music_player });
    }

    _allOff() {
      clearTimeout(this._offTimer);
      if (this._offStage === 1) {
        const [d, s] = this._cfg.all_off_script.split('.');
        this._hass.callService(d === 'script' ? 'script' : d, d === 'script' ? 'turn_on' : s, d === 'script' ? { entity_id: this._cfg.all_off_script } : {});
        this._offStage = 2;
        this._offTimer = setTimeout(() => { this._offStage = 0; this._renderButtons(); }, 3000);
      } else {
        this._offStage = 1;
        this._offTimer = setTimeout(() => { this._offStage = 0; this._renderButtons(); }, 4000);
      }
      this._renderButtons();
    }

    /* Die Klappliste zeigt entweder die Einkaufsliste oder eine der Aufgabenlisten (Google Tasks u. a.). */
    _sheetEntity() { return this._sheetMode === 'tasks' ? this._taskList : this._shopList; }
    /* Einkaufslisten in Reiter-Reihenfolge: Einstellung „shopping“, sonst die eine Liste „todo“. */
    _shopLists() {
      const want = (this._cfg.shopping && this._cfg.shopping.length) ? this._cfg.shopping : [this._cfg.todo];
      return want.filter((id) => id && this._hass && this._hass.states[id]);
    }
    _openSheet() {
      const lists = this._shopLists();
      if (!lists.includes(this._shopList)) this._shopList = lists[0];
      this._sheetMode = 'shop';
      this._loadSheet();
    }
    _openTasks() {
      const lists = (this._cfg.tasks || []).filter((id) => this._hass.states[id]);
      if (!lists.length) return;
      if (!lists.includes(this._taskList)) this._taskList = lists[0];
      this._sheetMode = 'tasks';
      this._loadSheet();
    }
    async _loadSheet() {
      const tasks = this._sheetMode === 'tasks';
      this.$.sheet.classList.add('open');
      this._armSheet();
      this.$.sheett.textContent = tasks ? 'Aufgaben' : (this._shopLists().length > 1 ? 'Einkauf' : 'Einkaufsliste');
      this.$.items.classList.toggle('scroll', tasks);
      this._renderTabs();
      this.$.items.innerHTML = '';
      this.$.sheetn.textContent = 'lädt …';
      const id = this._sheetEntity();
      try {
        const r = await this._hass.callWS({ type: 'todo/item/list', entity_id: id });
        if (id !== this._sheetEntity()) return;
        this._items = ((r && r.items) || []).filter((i) => i.status === 'needs_action');
        if (tasks) this._items = sortTasks(this._items);
      } catch (e) { this._items = null; }
      this._renderItems();
    }
    _renderTabs() {
      const tasks = this._sheetMode === 'tasks';
      const lists = tasks ? (this._cfg.tasks || []).filter((id) => this._hass.states[id]) : this._shopLists();
      const cur = tasks ? this._taskList : this._shopList, names = (tasks ? this._cfg.task_names : this._cfg.shopping_names) || {};
      this.$.tabs.style.display = lists.length > 1 ? '' : 'none';
      this.$.tabs.innerHTML = lists.length > 1 ? lists.map((id) => {
        const st = this._hass.states[id];
        const n = st && !isNaN(Number(st.state)) ? ` ${st.state}` : '';
        return `<button class="tab${id === cur ? ' on' : ''}" type="button" data-id="${esc(id)}">${esc(names[id] || listName(st))}${n}</button>`;
      }).join('') : '';
    }
    _armSheet() { clearTimeout(this._sheetTimer); this._sheetTimer = setTimeout(() => this._closeSheet(), this._sheetMode === 'tasks' ? 60000 : 30000); }
    _closeSheet() { clearTimeout(this._sheetTimer); this.$.sheet.classList.remove('open'); this._loadTaskCounts(); }
    _renderItems() {
      const tasks = this._sheetMode === 'tasks';
      if (!this._items) { this.$.sheetn.textContent = ''; this.$.items.innerHTML = '<div class="msg">Die Liste konnte nicht geladen werden.</div>'; return; }
      const open = this._items.filter((i) => !i._bought).length;
      this.$.sheetn.textContent = open + ' offen';
      const max = tasks ? 40 : 12;
      const shown = this._items.slice(0, max);
      const today = dayKey(new Date());
      const due = (i) => {
        if (!tasks || !i.due) return '';
        const k = String(i.due).slice(0, 10);
        const [y, m, d] = k.split('-').map(Number);
        const txt = `${d}.${m}.${y === new Date().getFullYear() ? '' : String(y).slice(2)}`;
        if (k < today) return `<span class="due late">seit ${txt}</span>`;
        if (k === today) return '<span class="due today">heute</span>';
        return `<span class="due">${txt}</span>`;
      };
      this.$.items.innerHTML = shown.length ? shown.map((i) => `<button class="item${i._bought ? ' bought' : ''}" type="button" data-uid="${esc(i.uid)}" aria-pressed="${!!i._bought}"><span class="mk"></span><span class="nm">${esc(i.summary)}</span>${due(i)}</button>`).join('') : `<div class="msg">${tasks ? 'Keine offenen Aufgaben.' : 'Die Einkaufsliste ist leer.'}</div>`;
      this.$.sheetnote.textContent = this._items.length > max ? `Es werden die ersten ${max} von ${this._items.length} Einträgen gezeigt. Antippen hakt ab.`
        : tasks ? 'Antippen hakt eine Aufgabe ab. Überfällige stehen oben. Schließt sich nach einer Minute von selbst.'
        : 'Antippen hakt einen Eintrag ab. Schließt sich nach 30 Sekunden von selbst.';
    }
    _buy(uid) {
      this._armSheet();
      const it = (this._items || []).find((i) => String(i.uid) === String(uid));
      if (!it) return;
      it._bought = !it._bought;
      this._hass.callService('todo', 'update_item', { item: it.uid, status: it._bought ? 'completed' : 'needs_action' }, { entity_id: this._sheetEntity() });
      this._renderItems();
    }

    /* Zahl am Knopf „Aufgaben“: fällige und überfällige Aufgaben (rot), sonst alle offenen. */
    _renderTaskBadge(lists) {
      if (!lists.length) return;
      const sig = lists.map((id) => id + '=' + this._hass.states[id].state).join(',');
      if (sig !== this._taskSig) { this._taskSig = sig; this._loadTaskCounts(); }
      const total = lists.reduce((a, id) => a + (Number(this._hass.states[id].state) || 0), 0);
      const dueN = this._taskDue;
      const red = dueN > 0;
      this.$.taskn.textContent = red ? dueN : total;
      this.$.taskn.classList.toggle('red', red);
      this.$.btask.setAttribute('aria-label', `Aufgaben: ${total} offen${red ? `, ${dueN} fällig` : ''}`);
    }
    async _loadTaskCounts() {
      if (!this._hass || !this._cfg) return;
      const lists = (this._cfg.tasks || []).filter((id) => this._hass.states[id]);
      if (!lists.length) return;
      const today = dayKey(new Date());
      let n = 0;
      for (const id of lists) {
        try {
          const r = await this._hass.callWS({ type: 'todo/item/list', entity_id: id });
          n += ((r && r.items) || []).filter((i) => i.status === 'needs_action' && i.due && String(i.due).slice(0, 10) <= today).length;
        } catch (e) { /* Liste nicht erreichbar: zählt nicht */ }
      }
      if (n !== this._taskDue) { this._taskDue = n; this._bSig = null; this._renderButtons(); }
    }
  }

  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const listName = (st) => (st && st.attributes && st.attributes.friendly_name) || (st && st.entity_id) || '';
  /* Überfällige und fällige zuerst (ältestes Datum oben), dann mit späterem Datum, dann ohne Datum. */
  const sortTasks = (items) => items.map((i, n) => [i, n]).sort(([a, x], [b, y]) => {
    const da = a.due ? String(a.due).slice(0, 10) : '9999', db = b.due ? String(b.due).slice(0, 10) : '9999';
    return da < db ? -1 : da > db ? 1 : x - y;
  }).map(([i]) => i);

  /* Alter Name bleibt nutzbar, damit bestehende Dashboards weiterlaufen. */
  for (const name of ['satelliten-schoner-card', 'tablet-schoner-card']) {
    if (!customElements.get(name)) customElements.define(name, class extends TabletSchonerCard {});
  }
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'satelliten-schoner-card', name: 'HA Satelliten: Bildschirmschoner', description: 'Uhr, Wetter, Termine, Einkauf, Musik und Helligkeit für Wand-Tablets' });