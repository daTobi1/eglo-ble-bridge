"""Websocket API for the frontend (cards, screensaver, panel)."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .const import DEFAULTS, DOMAIN, ENTITY_KEYS, UNIQUE_ID_PREFIXES

EVENT_CONFIG_UPDATED = f"{DOMAIN}_config_updated"

_DASHBOARD = vol.Schema({
    vol.Required("dashboard"): cv.string,
    vol.Optional("home", default=""): cv.string,
    vol.Optional("saver", default="schoner"): cv.string,
})

#: settings the panel may change, with their validation
SETTINGS_SCHEMA = vol.Schema({
    vol.Optional("idle_minutes"): vol.All(vol.Coerce(int), vol.Range(min=1, max=120)),
    vol.Optional("weather"): cv.string,
    vol.Optional("calendars"): [cv.string],
    vol.Optional("calendar_colors"): {cv.string: vol.All(cv.string, vol.Match(r"^#[0-9a-fA-F]{6}$"))},
    vol.Optional("todo"): cv.string,
    vol.Optional("tasks"): [cv.string],
    vol.Optional("shopping"): [cv.string],
    vol.Optional("shopping_names"): {cv.string: vol.All(cv.string, vol.Length(max=40))},
    vol.Optional("task_names"): {cv.string: vol.All(cv.string, vol.Length(max=40))},
    vol.Optional("music_player"): cv.string,
    vol.Optional("music_name"): cv.string,
    vol.Optional("all_off_script"): cv.string,
    vol.Optional("forecast_hours"): vol.All(vol.Coerce(int), vol.Range(min=1, max=24)),
    vol.Optional("dim"): cv.boolean,
    vol.Optional("start_saver"): cv.boolean,
    vol.Optional("dashboards"): [_DASHBOARD],
    vol.Optional("stay_on"): cv.string,
    vol.Optional("editor_dashboards"): [cv.string],
    vol.Optional("reload_token"): vol.All(cv.string, vol.Length(max=40)),
})


def current_settings(hass: HomeAssistant) -> dict[str, Any]:
    data = hass.data.get(DOMAIN) or {}
    entry = data.get("entry")
    out = dict(DEFAULTS)
    if entry is not None:
        out.update(entry.options)
    out["version"] = data.get("version", "")
    out["loaded"] = entry is not None
    return out


def split_unique_id(unique_id: str) -> tuple[str, str] | None:
    """'eglo_bridge_tablet_sm_p600_16ab_auto_brightness_min' -> ('tablet_sm_p600_16ab', 'auto_min')."""
    for prefix in UNIQUE_ID_PREFIXES:
        if not unique_id.startswith(prefix):
            continue
        rest = unique_id[len(prefix):]
        # longest suffix first: "auto_brightness_min" before "brightness"
        for suffix in sorted(ENTITY_KEYS, key=len, reverse=True):
            if rest.endswith("_" + suffix) and len(rest) > len(suffix) + 1:
                return rest[: -len(suffix) - 1], ENTITY_KEYS[suffix]
    return None


def collect_satellites(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Satellites (tablets, Pi panels) with a screen, found through their MQTT entities."""
    ent_reg = er.async_get(hass)
    dev_reg = dr.async_get(hass)
    found: dict[str, dict[str, Any]] = {}
    for entry in ent_reg.entities.values():
        if entry.platform != "mqtt" or not entry.unique_id:
            continue
        parts = split_unique_id(entry.unique_id)
        if parts is None:
            continue
        bid, key = parts
        sat = found.setdefault(bid, {"id": bid, "name": bid, "device_id": None, "entities": {}})
        sat["entities"].setdefault(key, entry.entity_id)
        if entry.device_id and not sat["device_id"]:
            sat["device_id"] = entry.device_id
            dev = dev_reg.async_get(entry.device_id)
            if dev is not None:
                sat["name"] = dev.name_by_user or dev.name or bid
                sat["area_id"] = dev.area_id
    # only devices with a screen are satellites here (a bridge without display has no "screen")
    return sorted((s for s in found.values() if "screen" in s["entities"]),
                  key=lambda s: s["name"].lower())


@callback
def async_register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_config)
    websocket_api.async_register_command(hass, ws_config_update)
    websocket_api.async_register_command(hass, ws_satellites)


@callback
def async_notify_config(hass: HomeAssistant) -> None:
    hass.bus.async_fire(EVENT_CONFIG_UPDATED, {})


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/config"})
@callback
def ws_config(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    connection.send_result(msg["id"], current_settings(hass))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/config/update",
    vol.Required("settings"): dict,
})
@callback
def ws_config_update(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    entry = (hass.data.get(DOMAIN) or {}).get("entry")
    if entry is None:
        connection.send_error(msg["id"], "not_loaded", "HA Satelliten ist nicht eingerichtet")
        return
    try:
        changes = SETTINGS_SCHEMA(msg["settings"])
    except vol.Invalid as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    options = {**entry.options, **changes}
    hass.config_entries.async_update_entry(entry, options=options)
    connection.send_result(msg["id"], current_settings(hass))


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/satellites"})
@callback
def ws_satellites(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    connection.send_result(msg["id"], collect_satellites(hass))
