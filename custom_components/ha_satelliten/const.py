"""Constants of HA Satelliten."""

from __future__ import annotations

DOMAIN = "ha_satelliten"
NAME = "HA Satelliten"

#: URL under which the frontend files are served
STATIC_URL = "/ha_satelliten_static"
#: sidebar panel
PANEL_URL = "ha-satelliten"
PANEL_ELEMENT = "ha-satelliten-panel"

#: unique_id prefixes of satellite entities announced over MQTT: the current one and the one
#: of the EGLO Bridge versions before the rename (still found, so nothing breaks on the way)
UNIQUE_ID_PREFIXES = ("ha_satelliten_", "eglo_bridge_")

#: entity keys a satellite can announce, by unique_id suffix -> key used by the frontend
ENTITY_KEYS = {
    "screen": "screen",
    "brightness": "brightness",
    "screen_timeout": "screen_timeout",
    "auto_brightness": "auto",
    "auto_brightness_min": "auto_min",
    "auto_brightness_max": "auto_max",
    "auto_brightness_full_lux": "auto_full_lux",
    "illuminance": "illuminance",
    "light_source": "light_source",
    "battery": "battery",
    "charging": "charging",
    "kiosk": "visible",
    "kiosk_mode": "kiosk_mode",
    "reload": "reload",
    "url": "url",
    "state": "status",
    "app_update": "update",
    "bridge_update": "update",
}

#: default settings (stored in the config entry's options, edited in the panel)
DEFAULTS: dict = {
    # screensaver
    "idle_minutes": 5,
    "weather": "weather.forecast_home",
    "calendars": [],
    # background colour of a calendar's events: {"calendar.family": "#22d3ee"}
    "calendar_colors": {},
    "todo": "todo.einkaufsliste",
    # task lists behind the "Aufgaben" button (e.g. Google Tasks); empty = no button
    "tasks": [],
    # shopping lists behind the "Einkauf" button, in tab order; empty = only "todo"
    "shopping": [],
    "shopping_names": {},
    # display name per task list on the tabs: {"todo.my_tasks": "Cindy"}; empty = name from Home Assistant
    "task_names": {},
    "music_player": "",
    "music_name": "Musik",
    "all_off_script": "",
    "forecast_hours": 16,
    "dim": True,
    # satellites switch to the saver right after loading the dashboard (start page = saver)
    "start_saver": False,
    # dashboards with a screensaver: {"dashboard": "grundriss-2d", "home": "tablet", "saver": "schoner"}
    "dashboards": [],
    # while this entity is "on", the screensaver does not start (e.g. a baby monitor camera)
    "stay_on": "",
    # further dashboards where the layout editor for picture-elements floor plans is offered
    "editor_dashboards": [],
    # changed by "reload all satellites" in the panel; a satellite that sees a new value reloads its page
    "reload_token": "",
}
