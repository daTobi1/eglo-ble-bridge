"""HA Satelliten: wall tablets and panels as satellites of Home Assistant.

The integration brings everything the satellites show into Home Assistant: the screensaver,
the floor plan card with its editor, the brightness controls and the settings panel. The
satellites themselves (Android app, Raspberry Pi bridge) talk to Home Assistant over MQTT.
"""

from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import DOMAIN, NAME, PANEL_ELEMENT, PANEL_URL, STATIC_URL

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

FRONTEND_DIR = Path(__file__).parent / "frontend"


def _version() -> str:
    import json

    return json.loads((Path(__file__).parent / "manifest.json").read_text(encoding="utf-8"))["version"]


def static_base(version: str) -> str:
    """Frontend files are served below the version, so a new version is never served from cache."""
    return f"{STATIC_URL}/{version}"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Static files and the websocket API (once, independent of the config entry)."""
    version = await hass.async_add_executor_job(_version)
    hass.data.setdefault(f"{DOMAIN}_version", version)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(static_base(version), str(FRONTEND_DIR), cache_headers=True)]
    )
    websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    version = hass.data[f"{DOMAIN}_version"]
    hass.data[DOMAIN] = {"entry": entry, "version": version}
    # loaded on every page: registers the cards, the screensaver watcher and the layout editor
    url = f"{static_base(version)}/ha-satelliten.js"
    frontend.add_extra_js_url(hass, url)
    hass.data[DOMAIN]["js_url"] = url
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_ELEMENT,
        module_url=f"{static_base(version)}/panel.js",
        sidebar_title=NAME,
        sidebar_icon="mdi:tablet-dashboard",
        require_admin=True,
        config={"version": version},
    )
    entry.async_on_unload(entry.add_update_listener(_options_updated))
    return True


async def _options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    websocket.async_notify_config(hass)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    data = hass.data.pop(DOMAIN, {})
    if data.get("js_url"):
        frontend.remove_extra_js_url(hass, data["js_url"])
    frontend.async_remove_panel(hass, PANEL_URL)
    return True
