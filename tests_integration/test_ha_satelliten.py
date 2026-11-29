"""HA Satelliten integration: setup, settings and the list of satellites."""

from __future__ import annotations

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.ha_satelliten.const import DOMAIN
from custom_components.ha_satelliten.websocket import split_unique_id


def test_split_unique_id():
    assert split_unique_id("eglo_bridge_tablet_sm_p600_16ab_auto_brightness_min") == ("tablet_sm_p600_16ab", "auto_min")
    assert split_unique_id("eglo_bridge_tablet_sm_p600_16ab_brightness") == ("tablet_sm_p600_16ab", "brightness")
    assert split_unique_id("ha_satelliten_pi_kueche_light_source") == ("pi_kueche", "light_source")
    assert split_unique_id("eglo_bridge_pi_kueche_screen_timeout") == ("pi_kueche", "screen_timeout")
    # lamps (mesh id only) and foreign entities are not satellites
    assert split_unique_id("eglo_bridge_3") is None
    assert split_unique_id("something_else_brightness") is None


async def test_config_flow_single_entry(hass: HomeAssistant):
    await async_setup_component(hass, "http", {})
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert result["type"] == "form"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] == "create_entry" and result["title"] == "HA Satelliten"
    await hass.async_block_till_done()
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert result["type"] == "abort"


async def _setup(hass: HomeAssistant) -> MockConfigEntry:
    await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain=DOMAIN, title="HA Satelliten", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def test_setup_panel_and_settings(hass: HomeAssistant, hass_ws_client, hass_admin_user):
    entry = await _setup(hass)
    assert "ha-satelliten" in hass.data["frontend_panels"]
    client = await hass_ws_client(hass)

    await client.send_json_auto_id({"type": "ha_satelliten/config"})
    res = await client.receive_json()
    assert res["success"] and res["result"]["idle_minutes"] == 5 and res["result"]["loaded"]

    await client.send_json_auto_id({"type": "ha_satelliten/config/update", "settings": {
        "idle_minutes": 7, "dashboards": [{"dashboard": "grundriss-2d", "home": "tablet"}]}})
    res = await client.receive_json()
    assert res["success"]
    assert res["result"]["idle_minutes"] == 7
    assert res["result"]["dashboards"] == [{"dashboard": "grundriss-2d", "home": "tablet", "saver": "schoner"}]
    assert entry.options["idle_minutes"] == 7

    await client.send_json_auto_id({"type": "ha_satelliten/config/update", "settings": {"idle_minutes": 0}})
    res = await client.receive_json()
    assert not res["success"] and res["error"]["code"] == "invalid_format"

    # calendar colours: {entity: "#rrggbb"}, anything else is refused
    await client.send_json_auto_id({"type": "ha_satelliten/config/update", "settings": {
        "calendar_colors": {"calendar.tobi": "#1e66d8"}}})
    res = await client.receive_json()
    assert res["success"] and res["result"]["calendar_colors"] == {"calendar.tobi": "#1e66d8"}
    await client.send_json_auto_id({"type": "ha_satelliten/config/update", "settings": {
        "calendar_colors": {"calendar.tobi": "red;position:fixed"}}})
    res = await client.receive_json()
    assert not res["success"] and res["error"]["code"] == "invalid_format"

    # "reload all satellites": the token reaches every satellite with the settings
    await client.send_json_auto_id({"type": "ha_satelliten/config"})
    assert (await client.receive_json())["result"]["reload_token"] == ""
    await client.send_json_auto_id({"type": "ha_satelliten/config/update", "settings": {"reload_token": "1795960000000"}})
    res = await client.receive_json()
    assert res["success"] and res["result"]["reload_token"] == "1795960000000"

    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "ha-satelliten" not in hass.data["frontend_panels"]


async def test_settings_need_admin(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token):
    await _setup(hass)
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id({"type": "ha_satelliten/config"})
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({"type": "ha_satelliten/config/update", "settings": {"idle_minutes": 9}})
    res = await client.receive_json()
    assert not res["success"] and res["error"]["code"] == "unauthorized"


async def test_satellites(hass: HomeAssistant, hass_ws_client):
    await _setup(hass)
    mqtt_entry = MockConfigEntry(domain="mqtt", data={})
    mqtt_entry.add_to_hass(hass)
    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)
    dev = dev_reg.async_get_or_create(config_entry_id=mqtt_entry.entry_id,
                                      identifiers={("mqtt", "eglo_bridge_dev_tablet_k")}, name="Tablet Küche")
    for domain, suffix in (("switch", "screen"), ("number", "brightness"), ("switch", "auto_brightness"),
                           ("number", "auto_brightness_min"), ("sensor", "illuminance")):
        ent_reg.async_get_or_create(domain, "mqtt", f"eglo_bridge_tablet_k_{suffix}", device_id=dev.id,
                                    suggested_object_id=f"tablet_kuche_{suffix}")
    # a lamp and a bridge without screen are not listed
    ent_reg.async_get_or_create("light", "mqtt", "eglo_bridge_3")
    ent_reg.async_get_or_create("sensor", "mqtt", "eglo_bridge_server_status")
    # a lamp effect with a "brightness" number is no satellite either
    ent_reg.async_get_or_create("number", "mqtt", "eglo_bridge_31581_fire_brightness")

    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "ha_satelliten/satellites"})
    res = await client.receive_json()
    assert res["success"]
    sats = res["result"]
    assert [s["id"] for s in sats] == ["tablet_k"]
    s = sats[0]
    assert s["name"] == "Tablet Küche"
    assert s["entities"]["auto_min"] == "number.tablet_kuche_auto_brightness_min"
    assert s["entities"]["illuminance"] == "sensor.tablet_kuche_illuminance"
    assert set(s["entities"]) == {"screen", "brightness", "auto", "auto_min", "illuminance"}


async def test_frontend_files_are_served(hass: HomeAssistant, hass_client):
    await _setup(hass)
    client = await hass_client()
    version = hass.data[DOMAIN]["version"]
    for name in ("ha-satelliten.js", "panel.js", "shared.js", "schoner.js", "grundriss.js", "helligkeit.js",
                 "layout-editor.js", "watcher.js", "pinch-zoom.js"):
        resp = await client.get(f"/ha_satelliten_static/{version}/{name}")
        assert resp.status == 200, name
