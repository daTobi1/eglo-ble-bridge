// Nachgebildetes Home Assistant für Browser-Tests der Satelliten-Module.
export function makeHass({ admin = true, lux = 3 } = {}) {
  const now = new Date();
  const states = {};
  const add = (id, state, attributes = {}) => { states[id] = { entity_id: id, state: String(state), attributes, last_changed: now.toISOString() }; };
  add('sun.sun', 'above_horizon', { elevation: 18, rising: false, next_rising: new Date(now.getTime() + 15 * 3600e3).toISOString(), next_setting: new Date(now.getTime() + 3 * 3600e3).toISOString() });
  add('weather.forecast_home', 'partlycloudy', { temperature: 4.2, friendly_name: 'Zuhause' });
  add('light.kueche', 'on', { friendly_name: 'Küche', rgb_color: [255, 180, 90], brightness: 200 });
  add('light.wohnzimmer', 'off', { friendly_name: 'Wohnzimmer' });
  add('light.flur', 'off', { friendly_name: 'Flur' });
  add('switch.kaffee', 'off', { friendly_name: 'Kaffeemaschine' });
  add('sensor.temp_wz', '21.4', { friendly_name: 'Temperatur Wohnzimmer', unit_of_measurement: '°C', device_class: 'temperature' });
  add('todo.einkaufsliste', '3', { friendly_name: 'Einkaufsliste' });
  add('todo.drogerie', '2', { friendly_name: 'Drogerie' });
  add('todo.my_tasks', '4', { friendly_name: 'My tasks' });
  add('todo.liste2', '1', { friendly_name: 'Csfirestorm' });
  add('calendar.familie', 'off', { friendly_name: 'Familie' });
  add('calendar.tobi', 'off', { friendly_name: 'Tobi' });
  add('calendar.feiertage', 'off', { friendly_name: 'Feiertage' });
  add('media_player.kueche', 'paused', { friendly_name: 'Küche' });
  add('script.alles_aus', 'off', { friendly_name: 'Alles aus' });
  // Satellit Tablet Küche
  add('switch.tk_bildschirm', 'on', { friendly_name: 'Tablet Küche Bildschirm' });
  add('number.tk_helligkeit', '62', { friendly_name: 'Tablet Küche Bildschirmhelligkeit', min: 1, max: 100 });
  add('switch.tk_auto', 'on', { friendly_name: 'Tablet Küche Helligkeit automatisch' });
  add('number.tk_min', '5', {}); add('number.tk_max', '100', {}); add('number.tk_lux', '600', {});
  add('sensor.tk_licht', String(lux), { device_class: 'illuminance', unit_of_measurement: 'lx', friendly_name: 'Tablet Küche Umgebungslicht' });
  // Pi im Flur
  add('switch.pi_bildschirm', 'on', {}); add('number.pi_helligkeit', '13', {}); add('switch.pi_auto', 'off', {});
  add('number.pi_min', '5', {}); add('number.pi_max', '100', {}); add('number.pi_lux', '600', {});
  add('select.pi_licht', 'Tablet Küche', { options: ['Kein Sensor', 'Tablet Küche'] });

  const sats = [
    { id: 'tablet_k', name: 'Tablet Küche', entities: { screen: 'switch.tk_bildschirm', brightness: 'number.tk_helligkeit', auto: 'switch.tk_auto', auto_min: 'number.tk_min', auto_max: 'number.tk_max', auto_full_lux: 'number.tk_lux', illuminance: 'sensor.tk_licht' } },
    { id: 'pi_flur', name: 'Display Gang', entities: { screen: 'switch.pi_bildschirm', brightness: 'number.pi_helligkeit', auto: 'switch.pi_auto', auto_min: 'number.pi_min', auto_max: 'number.pi_max', auto_full_lux: 'number.pi_lux', light_source: 'select.pi_licht' } },
  ];
  let settings = { idle_minutes: 5, weather: 'weather.forecast_home', calendars: [], calendar_colors: { 'calendar.familie': '#4caf50', 'calendar.tobi': '#1e66d8' }, todo: 'todo.einkaufsliste', tasks: ['todo.my_tasks', 'todo.liste2'], shopping: window.FAKE_SHOPPING || [], music_player: 'media_player.kueche', music_name: 'Küche', all_off_script: 'script.alles_aus', forecast_hours: 16, dim: true, dashboards: [{ dashboard: 'grundriss-test', home: 'grundriss', saver: 'schoner' }], stay_on: '', start_saver: !!window.FAKE_START_SAVER, editor_dashboards: [], reload_token: '', version: 'test', loaded: true };
  const lovelace = { 'grundriss-test': { views: [{ path: 'grundriss', cards: [{ type: 'custom:satelliten-grundriss-card', id: 'g-test', image: 'plan.svg', elements: [{ entity: 'light.kueche', x: 30, y: 40 }, { entity: 'sensor.temp_wz', x: 65, y: 55 }] }] }] } };
  const calls = [];
  const hass = {
    states, user: { is_admin: admin, name: 'Test' }, language: 'de', calls, lovelace,
    callService: async (d, s, data) => {
      calls.push(['service', d, s, data]);
      const id = data && data.entity_id;
      if (d === 'number' && s === 'set_value') states[id].state = String(data.value);
      if (d === 'switch') states[id].state = s === 'turn_on' ? 'on' : 'off';
      if (d === 'homeassistant' && s === 'toggle') states[id].state = states[id].state === 'on' ? 'off' : 'on';
    },
    callWS: async (msg) => {
      calls.push(['ws', msg]);
      if (msg.type === 'ha_satelliten/config') return settings;
      if (msg.type === 'ha_satelliten/config/update') { settings = { ...settings, ...msg.settings }; return settings; }
      if (msg.type === 'ha_satelliten/satellites') return sats;
      if (msg.type === 'lovelace/config') return JSON.parse(JSON.stringify(lovelace[msg.url_path] || { views: [] }));
      if (msg.type === 'lovelace/config/save') { lovelace[msg.url_path] = msg.config; return null; }
      if (msg.type === 'lovelace/dashboards/list') return Object.keys(lovelace).map((k) => ({ url_path: k, title: k, mode: 'storage' }));
      if (msg.type === 'lovelace/dashboards/create') { lovelace[msg.url_path] = { views: [] }; return {}; }
      if (msg.type === 'todo/item/list') {
        if (msg.entity_id === 'todo.my_tasks') return { items: [{ uid: 't1', summary: 'Wäsche waschen', status: 'needs_action' }, { uid: 't2', summary: 'Wäsche aufhängen', status: 'needs_action', due: '2026-11-26' }, { uid: 't3', summary: 'Abspülen', status: 'needs_action', due: '2099-01-02' }, { uid: 't4', summary: 'den Müll rausbringen', status: 'needs_action', due: '2022-08-05' }] };
        if (msg.entity_id === 'todo.liste2') return { items: [{ uid: 'u1', summary: 'Klaus B-Day', status: 'needs_action', due: '2026-11-23' }] };
        return { items: [{ uid: '1', summary: 'Milch', status: 'needs_action' }] };
      }
      return null;
    },
    callApi: async (method, path) => {
      calls.push(['api', path]);
      const m = /^calendars\/([^?]+)\?start=([^&]+)&end=(.+)$/.exec(path);
      if (!m) return [];
      const from = new Date(decodeURIComponent(m[2])), to = new Date(decodeURIComponent(m[3]));
      const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const at = (d, h, min = 0) => new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + d, h, min).toISOString();
      const iso = (d) => { const x = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
      const all = {
        'calendar.familie': [
          { summary: 'Frühstück bei Oma', start: { dateTime: at(0, 0, 5) }, end: { dateTime: at(0, 0, 10) } },
          { summary: 'Volleyballtraining', start: { dateTime: at(0, 23, 50) }, end: { dateTime: at(0, 23, 59) }, location: 'Turnhalle' },
          { summary: 'Schwimmkurs', start: { dateTime: at(1, 16) }, end: { dateTime: at(1, 17) } },
          { summary: 'Bäcker', start: { dateTime: at(1, 7) }, end: { dateTime: at(1, 7, 30) } },
          { summary: 'Elternabend', start: { dateTime: at(1, 19) }, end: { dateTime: at(1, 20) }, location: 'Schule' },
          { summary: 'Müll raus', start: { dateTime: at(1, 6) }, end: { dateTime: at(1, 6, 15) } },
          { summary: 'Paket abholen', start: { dateTime: at(1, 12) }, end: { dateTime: at(1, 12, 30) } },
          { summary: 'Volleyball', start: { dateTime: at(1, 20, 30) }, end: { dateTime: at(1, 22) } },
          { summary: 'Kinderarzt', start: { dateTime: at(3, 9, 30) }, end: { dateTime: at(3, 10) } },
        ],
        'calendar.tobi': [
          { summary: 'Zahnarzt', start: { dateTime: at(0, 23, 55) }, end: { dateTime: at(0, 23, 58) } },
          { summary: 'Urlaub', start: { date: iso(2) }, end: { date: iso(5) } },
        ],
        'calendar.feiertage': [{ summary: 'Feiertag', start: { date: iso(0) }, end: { date: iso(1) } }],
      }[m[1]] || [];
      return all.filter((e) => new Date(e.start.dateTime || e.start.date + 'T00:00:00') < to && new Date(e.end.dateTime || e.end.date + 'T00:00:00') > from);
    },
    fetchWithAuth: async () => ({ ok: true, json: async () => ({ id: 'img1' }) }),
    formatEntityState: (st) => st.state + (st.attributes.unit_of_measurement ? ' ' + st.attributes.unit_of_measurement : ''),
    connection: { subscribeMessage: (cb, msg) => { setTimeout(() => cb({ forecast: Array.from({ length: 20 }, (_, i) => ({ datetime: new Date(Math.ceil(now / 3600e3) * 3600e3 + i * 3600e3).toISOString(), condition: 'partlycloudy', temperature: 4 - i * 0.3, precipitation: 0 })) }), 10); return Promise.resolve(() => {}); } },
  };
  return hass;
}
