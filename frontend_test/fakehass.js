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
  add('calendar.familie', 'off', { friendly_name: 'Familie' });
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
  let settings = { idle_minutes: 5, weather: 'weather.forecast_home', calendars: [], todo: 'todo.einkaufsliste', music_player: 'media_player.kueche', music_name: 'Küche', all_off_script: 'script.alles_aus', forecast_hours: 16, dim: true, dashboards: [{ dashboard: 'grundriss-test', home: 'grundriss', saver: 'schoner' }], stay_on: '', editor_dashboards: [], version: 'test', loaded: true };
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
      if (msg.type === 'todo/item/list') return { items: [{ uid: '1', summary: 'Milch', status: 'needs_action' }] };
      return null;
    },
    callApi: async () => [],
    fetchWithAuth: async () => ({ ok: true, json: async () => ({ id: 'img1' }) }),
    formatEntityState: (st) => st.state + (st.attributes.unit_of_measurement ? ' ' + st.attributes.unit_of_measurement : ''),
    connection: { subscribeMessage: (cb, msg) => { setTimeout(() => cb({ forecast: Array.from({ length: 20 }, (_, i) => ({ datetime: new Date(Math.ceil(now / 3600e3) * 3600e3 + i * 3600e3).toISOString(), condition: 'partlycloudy', temperature: 4 - i * 0.3, precipitation: 0 })) }), 10); return Promise.resolve(() => {}); } },
  };
  return hass;
}
