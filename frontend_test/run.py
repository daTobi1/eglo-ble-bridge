import asyncio, json, os, subprocess, sys, time
from playwright.async_api import async_playwright
PORT = 8768
srv = subprocess.Popen([sys.executable, 'serve.py', str(PORT)])
time.sleep(0.8)
B = f'http://127.0.0.1:{PORT}'
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        # --- Grundriss: Anzeige, Tippen, Editor
        await pg.goto(B + '/x?w=grundriss'); await pg.wait_for_function('window.ready'); await pg.wait_for_timeout(600)
        await pg.screenshot(path='shots/grundriss.png')
        card = pg.locator('satelliten-grundriss-card')
        await card.locator('.el[data-i="0"]').click()   # Küche aus
        await pg.wait_for_timeout(300)
        print('toggle', await pg.evaluate("hass.calls.filter(c=>c[0]==='service').map(c=>c.slice(1,3).join('.')+' '+c[3].entity_id)"))
        await card.locator('#pen').click(); await pg.wait_for_timeout(200)
        await card.locator('#badd').click(); await pg.wait_for_timeout(200)
        await card.locator('#q').fill('kaffee'); await pg.wait_for_timeout(200)
        await card.locator('.picker .it').first.click(); await pg.wait_for_timeout(300)
        await pg.screenshot(path='shots/grundriss-editor.png')
        # ziehen: neues Element (Index 2) auf die Höhe der Küche (y=40) -> Einrasten
        box = await card.locator('.el[data-i="2"]').bounding_box()
        plan = await card.locator('#plan').bounding_box()
        tx, ty = plan['x'] + plan['width'] * 0.50, plan['y'] + plan['height'] * 0.402
        await pg.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2); await pg.mouse.down()
        await pg.mouse.move(tx, ty, steps=8); await pg.mouse.up(); await pg.wait_for_timeout(200)
        await card.locator('#bsave').click(); await pg.wait_for_timeout(500)
        saved = await pg.evaluate("hass.lovelace['grundriss-test'].views[0].cards[0].elements")
        print('saved', json.dumps(saved))
        assert saved[2] == {'entity': 'switch.kaffee', 'x': 50, 'y': 40}, saved
        # --- Layout-Editor: Formatieren wie in Word, Symbol wählen, Ausrichten, Rückgängig, Speichern
        await pg.goto(B + '/x?w=layout&layout'); await pg.wait_for_function('window.ready')
        await pg.wait_for_function("document.querySelector('.gl-bar') && getComputedStyle(document.querySelector('.gl-bar')).display === 'flex'", timeout=8000)
        labels = pg.locator('hui-state-label-element'); icon = pg.locator('hui-state-icon-element')
        await labels.nth(0).click(); await pg.wait_for_timeout(200)
        assert await pg.locator('.gl-bar .gl-row').nth(1).is_visible()
        await pg.locator('.gl-bar input[title^="Schriftgröße"]').fill('16'); await pg.locator('.gl-bar input[title^="Schriftgröße"]').dispatch_event('change')
        await pg.locator('.gl-bar button[title^="Fett"]').click()
        await pg.locator('.gl-bar button[title^="Rechtsbündig"]').click()
        await pg.locator('.gl-bar select[title="Schriftart"]').select_option(label='Georgia')
        await pg.wait_for_timeout(200)
        cs = await labels.nth(0).evaluate("e => { const c = getComputedStyle(e); return [c.fontSize, c.fontWeight, c.textAlign, e.style.width, c.fontFamily]; }")
        print('format', cs); assert cs[0] == '16px' and cs[1] == '700' and cs[2] == 'right' and cs[3].endswith('px') and 'Georgia' in cs[4], cs
        # zweites Element dazu wählen, oben bündig ausrichten
        await labels.nth(1).click(modifiers=['Shift']); await pg.wait_for_timeout(150)
        assert await pg.locator('.gl-bar .gl-row').nth(3).is_visible()
        await pg.locator('.gl-bar button[title="Obere Kanten bündig"]').click(); await pg.wait_for_timeout(200)
        tops = await labels.evaluate_all("els => els.map(e => Math.round(e.getBoundingClientRect().top))")
        print('oben', tops); assert tops[0] == tops[1], tops
        # Rückgängig nimmt das Ausrichten zurück
        await pg.locator('.gl-bar button[title="Strg+Z"]').click(); await pg.wait_for_timeout(200)
        assert await labels.nth(1).evaluate("e => e.style.top") == '33%'
        await pg.locator('.gl-bar button[title="Obere Kanten bündig"]').click(); await pg.wait_for_timeout(200)
        # Symbol: wählen, Größe, Hintergrund
        await icon.first.click(); await pg.wait_for_timeout(150)
        await pg.locator('.gl-bar button[title="Symbol wählen"]').click(); await pg.wait_for_timeout(300)
        await pg.locator('.gl-ico input').fill('ventilator'); await pg.wait_for_timeout(300)
        await pg.locator('.gl-ico .g button[title="mdi:fan"]').click(); await pg.wait_for_timeout(200)
        assert await icon.first.evaluate("e => e._config.icon") == 'mdi:fan'
        await pg.locator('.gl-bar input[title^="Symbolgröße"]').fill('32'); await pg.locator('.gl-bar input[title^="Symbolgröße"]').dispatch_event('input')
        await pg.locator('.gl-bar input[title^="Hintergrundfarbe"]').evaluate("e => { e.value = '#336699'; e.dispatchEvent(new Event('input')); }")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path='shots/layout-editor.png')
        # Format übertragen: vom ersten Wert auf den zweiten
        await labels.nth(0).click(); await pg.wait_for_timeout(100)
        await pg.locator('.gl-bar button', has_text='Format übertragen').click()
        await labels.nth(1).click(); await pg.wait_for_timeout(200)
        assert await labels.nth(1).evaluate("e => getComputedStyle(e).fontWeight") == '700'
        # Loslassen außerhalb des Plans (über der Leiste) beendet das Ziehen
        lb = await labels.nth(1).bounding_box(); bb = await pg.locator('.gl-bar').bounding_box()
        await pg.mouse.move(lb['x'] + lb['width']/2, lb['y'] + lb['height']/2); await pg.mouse.down()
        await pg.mouse.move(lb['x'] + 40, lb['y'] + 30, steps=4)
        await pg.mouse.move(bb['x'] + 20, bb['y'] + 10, steps=4); await pg.mouse.up()
        pos = await labels.nth(1).evaluate("e => e.style.left + ' ' + e.style.top")
        await pg.mouse.move(100, 100, steps=4); await pg.wait_for_timeout(100)
        assert await labels.nth(1).evaluate("e => e.style.left + ' ' + e.style.top") == pos, 'zieht nach dem Loslassen weiter'
        await pg.keyboard.press('Control+z'); await pg.wait_for_timeout(100)
        await pg.locator('.gl-bar button', has_text='Speichern').click(); await pg.wait_for_timeout(600)
        saved = await pg.evaluate("hass.lovelace['grundriss-test'].views[1].cards[0].elements")
        print('layout gespeichert', json.dumps(saved))
        e0, e1, ic, cond = saved
        assert e0['style']['font-size'] == '16px' and e0['style']['font-weight'] == 'bold' and e0['style']['text-align'] == 'right', e0
        assert e0['style']['font-family'].startswith('Georgia') and e0['style']['width'].endswith('px') and e0['style']['padding'] == '1px 6px', e0
        assert e1['style']['font-weight'] == 'bold' and e1['style']['text-align'] == 'right' and e1['style']['top'] != '33%', e1
        assert ic['icon'] == 'mdi:fan' and ic['style']['--mdc-icon-size'] == '32px' and ic['style']['background'] == 'rgba(51,102,153,1)', ic
        c = cond['elements'][0]
        assert c['icon'] == 'mdi:fan' and c['style']['--state-switch-on-color'] == '#f00' and c['style']['--mdc-icon-size'] == '32px', c
        await pg.wait_for_timeout(1500)
        # --- Helligkeit
        await pg.goto(B + '/x?w=hell&lux=40'); await pg.wait_for_function('window.ready'); await pg.wait_for_timeout(800)
        await pg.screenshot(path='shots/helligkeit.png', full_page=True)
        # --- Schoner mit Helligkeitsknopf
        await pg.goto(B + '/x?w=schoner'); await pg.evaluate("localStorage.setItem('haSatellit','tablet_k')")
        await pg.set_viewport_size({'width': 1280, 'height': 800})
        await pg.goto(B + '/x?w=schoner'); await pg.wait_for_function('window.ready'); await pg.wait_for_timeout(1200)
        sc = pg.locator('satelliten-schoner-card')
        await sc.locator('#bright').click(force=True); await pg.wait_for_timeout(300)
        await pg.screenshot(path='shots/schoner-helligkeit.png')
        await sc.locator('#bauto').click(force=True); await pg.wait_for_timeout(300)
        auto = await pg.evaluate("hass.states['switch.tk_auto'].state")
        print('auto', auto); assert auto == 'off'
        # --- Schoner: Termine in der Farbe ihres Kalenders, Kalendersymbol öffnet die Monatsübersicht
        await sc.locator('#bright').click(force=True); await pg.wait_for_timeout(200)
        rows = await sc.locator('#today .ev').evaluate_all("els => els.map(e => [e.querySelector('.tt').textContent, e.classList.contains('col'), e.style.background])")
        print('termine', rows)
        col = {r[0]: r[2] for r in rows}
        assert col['Volleyballtraining'] == 'rgb(76, 175, 80)' and col['Zahnarzt'] == 'rgb(30, 102, 216)' and col['Feiertag'] == '', rows
        await pg.screenshot(path='shots/schoner-termine.png')
        await sc.locator('#bkal').click(force=True); await pg.wait_for_timeout(500)
        assert await sc.locator('#kal').evaluate("e => e.classList.contains('open')")
        cells = await sc.locator('#kgrid .kd').count()
        assert cells in (28, 35, 42), cells
        today = await sc.locator('#kgrid .kd.today .kc').evaluate_all("els => els.map(e => [e.textContent, e.style.background])")
        print('heute', today)
        assert ['Feiertag', ''] in today and any(t[1] == 'rgb(76, 175, 80)' for t in today), today   # mehr als Platz ist: '+ n weitere'
        assert await sc.locator('#klist .ke').count() == 4
        assert await sc.locator('#kleg span').count() == 2
        await pg.screenshot(path='shots/schoner-kalender.png')
        title = await sc.locator('#ktitle').text_content()
        await sc.locator('#knext').click(force=True); await pg.wait_for_timeout(400)
        assert await sc.locator('#ktitle').text_content() != title
        await sc.locator('#ktoday').click(force=True); await pg.wait_for_timeout(400)
        assert await sc.locator('#ktitle').text_content() == title
        await sc.locator('#kx').click(force=True); await pg.wait_for_timeout(200)
        assert not await sc.locator('#kal').evaluate("e => e.classList.contains('open')")
        assert pg.url.endswith('/grundriss-test/schoner?w=schoner'), pg.url   # Tippen im Kalender führt nicht zum Grundriss
        # --- Abgleich: ein neues reload_token lädt den Satelliten neu, sobald er nicht bedient wird
        await pg.evaluate("localStorage.setItem('tabletSchoner','1')")
        await pg.goto(B + '/x?w=schoner'); await pg.wait_for_function('window.ready'); await pg.wait_for_timeout(11000)
        await pg.evaluate("window.marke = 1")
        await pg.wait_for_timeout(11000)
        assert await pg.evaluate("window.marke") == 1   # ohne Anlass kein Neuladen
        await pg.evaluate("import('/ha/shared.js').then(m => m.saveSettings(hass, { reload_token: 'neu' })).then(() => { window.__haSatellitenWatch.last = 0; })")
        await pg.wait_for_function('window.marke === undefined', timeout=15000)
        await pg.wait_for_function('window.ready')
        print('neu geladen', await pg.evaluate("sessionStorage.getItem('haSatellitenReload')") is not None)
        # --- Startseite: mit start_saver springt ein Satellit nach dem Laden vom Grundriss auf den Schoner
        p2 = await b.new_page(viewport={'width': 1280, 'height': 800})
        await p2.add_init_script("window.FAKE_START_SAVER = true; localStorage.setItem('tabletSchoner','1')")
        await p2.goto(B + '/x?w=grundriss'); await p2.wait_for_function('window.ready'); await p2.wait_for_timeout(4000)
        assert (await p2.evaluate("location.pathname")) == '/grundriss-test/schoner', await p2.evaluate("location.pathname")
        print('start auf schoner ok'); await p2.close()
        await pg.evaluate("localStorage.removeItem('tabletSchoner')")
        # --- Panel
        await pg.set_viewport_size({'width': 1100, 'height': 900})
        await pg.goto(B + '/ha-satelliten?w=panel'); await pg.wait_for_function('window.ready'); await pg.wait_for_timeout(900)
        panel = pg.locator('ha-satelliten-panel')
        await pg.screenshot(path='shots/panel-satelliten.png', full_page=True)
        await panel.locator('#reloadall').click(); await pg.wait_for_timeout(300)
        tok = await pg.evaluate("hass.calls.filter(c=>c[0]==='ws'&&c[1].type==='ha_satelliten/config/update').pop()[1].settings.reload_token")
        assert tok and tok.isdigit(), tok
        await panel.locator('.tabs button[data-t=schoner]').click(); await pg.wait_for_timeout(500)
        await pg.screenshot(path='shots/panel-schoner.png', full_page=True)
        row = panel.locator('.calrow[data-id="calendar.feiertage"]')
        assert await row.locator('.colpick').is_disabled()
        await row.locator('.colsel').select_option('#22d3ee')
        await panel.locator('.calrow[data-id="calendar.tobi"] .colsel').select_option('')
        # Aufgabenlisten: Reihenfolge der angehakten Listen in den Einstellungen, Namen pro Liste
        await panel.locator('.taskrow[data-kind="task"][data-id="todo.liste2"] .tname').fill('Tobi')
        await panel.locator('.taskrow[data-kind="task"][data-id="todo.my_tasks"] .tname').fill('Cindy')
        await panel.locator('.taskrow[data-kind="task"][data-id="todo.liste2"] .mv[data-mv="-1"]').click()
        await panel.locator('#idle_minutes').fill('7'); await panel.locator('#ssave').click(); await pg.wait_for_timeout(300)
        saved = await pg.evaluate("hass.calls.filter(c=>c[0]==='ws'&&c[1].type==='ha_satelliten/config/update').pop()[1].settings")
        print('aufgaben', saved['tasks'], saved['task_names'], 'einkauf', saved['shopping'], saved['todo'])
        assert saved['shopping'] == ['todo.einkaufsliste'] and saved['todo'] == 'todo.einkaufsliste', saved
        assert saved['tasks'] == ['todo.liste2', 'todo.my_tasks'], saved['tasks']
        assert saved['task_names'] == {'todo.liste2': 'Tobi', 'todo.my_tasks': 'Cindy'}, saved['task_names']
        saved_colors = await pg.evaluate("hass.calls.filter(c=>c[0]==='ws'&&c[1].type==='ha_satelliten/config/update').pop()[1].settings.calendar_colors")
        print('farben', saved_colors)
        assert saved_colors == {'calendar.familie': '#4caf50', 'calendar.feiertage': '#22d3ee'}, saved_colors
        print('settings', await pg.evaluate("hass.calls.filter(c=>c[0]==='ws'&&c[1].type==='ha_satelliten/config/update').map(c=>c[1].settings.idle_minutes)"))
        await panel.locator('.tabs button[data-t=dashboards]').click(); await pg.wait_for_timeout(500)
        await pg.screenshot(path='shots/panel-dashboards.png', full_page=True)
        await panel.locator('#ntitle').fill('Unser Haus')
        await panel.locator('#nimg').set_input_files('plan.svg')
        await panel.locator('#ncreate').click(); await pg.wait_for_timeout(800)
        print('created', await pg.evaluate("Object.keys(hass.lovelace)"), pg.url.split('/',3)[3])
        print('calls', await pg.evaluate("JSON.stringify(hass.calls.filter(c=>c[0]==='ws').slice(-6).map(c=>c[1].type+' '+(c[1].url_path||'')))"))
        nd = await pg.evaluate("JSON.stringify(hass.lovelace[Object.keys(hass.lovelace).pop()].views.map(v=>[v.path, v.cards[0].type, (v.cards[0].card||{}).image, ((v.cards[0].card||{}).elements||[]).length]))")
        print('views', nd)
        assert '"schoner","custom:satelliten-schoner-card"' in nd and '/api/image/serve/img1/original' in nd
        await b.close()
    print('ERRORS', errs)
    assert not errs, errs
import os; os.makedirs('shots', exist_ok=True)
try: asyncio.run(main())
finally: srv.terminate()
