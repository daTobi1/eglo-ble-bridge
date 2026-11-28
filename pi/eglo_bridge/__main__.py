"""Entry point: ``eglo-bridge [run|setup|import|devices|scan]`` (replaces BridgeService + MainActivity)."""

from __future__ import annotations

import argparse
import asyncio
import getpass
import signal
import sys
from pathlib import Path

from . import __version__, log
from .config import DEFAULT_PATH, Config
from .sched import Scheduler


class Bridge:
    """Owns mesh, light controller and MQTT; restartable from Home Assistant."""

    def __init__(self, config_path: Path):
        self.config_path = config_path
        self.loop = asyncio.get_running_loop()
        self.sched = Scheduler(self.loop)
        self.mesh = None
        self.lights = None
        self.mqtt = None
        self.screen = None
        self.local_light = None
        self.stopped = asyncio.Event()
        #: process exit code; non-zero lets systemd (Restart=on-failure) start us again
        self.exit_code = 0
        self._log_listener = lambda line: self.sched.post_threadsafe(self._forward_log, line)
        #: newest version on GitHub, kept across restarts of the bridge
        self.latest_version: str | None = None

    def _forward_log(self, line: str) -> None:
        if self.mqtt is not None:
            self.mqtt.on_log(line)

    def start(self) -> bool:
        from . import music
        from .lights import LightController
        from .mesh import MeshManager
        from .mqtt import MqttBridge, slug
        from .screen import Screen

        cfg = Config.load(self.config_path)
        if not cfg.is_complete:
            log.e(f"Konfiguration unvollständig ({self.config_path}) – bitte „eglo-bridge setup“ ausführen")
            return False
        log.i(f"EGLO Bridge {__version__} (Linux) gestartet")
        log.verbose = cfg.debugLog
        from . import connection
        connection.BACKEND = "bluez" if cfg.bleBackend == "bluez" else "att"
        self.mesh = MeshManager(self.sched, self, adapter=cfg.adapter)
        self.lights = LightController(self.sched, self.mesh, cfg.devices)
        self.lights.music_sensitivity = cfg.musicSensitivity
        has_mic = music.available()
        if not cfg.bridgeId:
            # fixed from now on: a later rename keeps the MQTT id and so the Home Assistant device
            cfg.bridgeId = slug(cfg.bridgeName)
            try:
                cfg.save()
            except OSError as err:
                log.w(f"Bridge-ID konnte nicht gespeichert werden: {err}")
        self.mqtt = MqttBridge(self.sched, self.mesh, self.lights, __version__, cfg.bridgeId,
                               cfg.bridgeName, has_mic)
        self.mqtt.on_service_command = self._on_service_command
        self.mqtt.latest_version = self.latest_version
        self.mqtt.on_config_set = self._on_config_set
        self.mqtt.on_assignment_changed = self._save_assignment
        self.screen = Screen.detect(self.sched)
        self.screen.configure_auto(cfg.screenAutoBrightness, cfg.autoBrightnessMin, cfg.autoBrightnessMax,
                                   cfg.autoBrightnessFullLux, cfg.lightSource)
        self.screen.start(cfg.screenTimeout, cfg.screenBrightness)
        if self.screen.available:
            self.mqtt.screen = self.screen
            self.screen.on_change = self.mqtt.publish_screen
            self.screen.on_settings_changed = self._save_screen
        self.mqtt.start(cfg)
        # a light sensor wired to this computer is reported like the one of a tablet
        from .light import LocalLight
        self.local_light = LocalLight.detect(self.sched)
        self.local_light.on_value = self.mqtt.publish_illuminance
        self.local_light.start()
        log.listeners.append(self._log_listener)
        self.mesh.start(cfg)
        # look for updates a minute after the start, then every 6 hours
        self.sched.remove("update-check")
        self.sched.post_delayed(60.0, self._update_tick, key="update-check")
        return True

    async def stop(self) -> None:
        if self._log_listener in log.listeners:
            log.listeners.remove(self._log_listener)
        if self.local_light is not None:
            self.local_light.stop()
        if self.screen is not None:
            self.screen.stop()
        if self.lights is not None:
            self.lights.shutdown()
        if self.mesh is not None:
            await self.mesh.stop()
        if self.lights is not None:
            self.lights.mark_all_offline()
        if self.mqtt is not None:
            await self.mqtt.stop()
        self.mesh = self.lights = self.mqtt = self.screen = self.local_light = None

    # ---------------------------------------------------------------- MeshListener

    def on_mesh_state(self, state: str) -> None:
        if self.mqtt is not None:
            self.mqtt.on_bridge_state(state)
        if not state.startswith("verbunden") and self.lights is not None:
            self.lights.mark_all_offline()

    def on_status(self, status) -> None:
        if self.lights is not None:
            self.lights.on_status(status)

    def on_device_offline(self, mesh_id: int) -> None:
        if self.lights is not None:
            self.lights.set_available(mesh_id, False)

    # ---------------------------------------------------------------- commands from HA

    def _save_assignment(self, assigned: list[int] | None) -> None:
        cfg = Config.load(self.config_path)
        if cfg.assignedLamps == assigned:
            return
        cfg.assignedLamps = assigned
        try:
            cfg.save()
        except OSError as err:
            log.e("Zuordnung der Lampen konnte nicht gespeichert werden", err)

    def _save_screen(self) -> None:
        sc = self.screen
        if sc is None:
            return
        # debounce: a slider in HA sends many values
        self.sched.remove("save-screen")
        self.sched.post_delayed(2.0, lambda: self._write_screen(sc), key="save-screen")

    @staticmethod
    def _screen_settings(sc) -> dict:
        return {"screenTimeout": sc.timeout_min, "screenBrightness": sc.brightness_pct,
                "screenAutoBrightness": sc.auto_enabled, "autoBrightnessMin": sc.auto_min,
                "autoBrightnessMax": sc.auto_max, "autoBrightnessFullLux": sc.auto_full_lux,
                "lightSource": sc.light_source}

    def _write_screen(self, sc) -> None:
        cfg = Config.load(self.config_path)
        new = self._screen_settings(sc)
        if all(getattr(cfg, k) == v for k, v in new.items()):
            return
        for k, v in new.items():
            setattr(cfg, k, v)
        try:
            cfg.save()
        except OSError as err:
            log.e("Bildschirm-Einstellungen konnten nicht gespeichert werden", err)

    def _on_config_set(self, o: dict) -> None:
        """Settings sent over MQTT (``<bridge>/config/set``). Unknown keys are ignored.

        MQTT changes are only saved after a test connection with the new values worked.
        """
        cfg = Config.load(self.config_path)
        changed: list[str] = []
        restart = bool(o.get("restart"))
        name = str(o.get("name") or "").strip()
        if name and name != cfg.bridgeName:
            cfg.bridgeName = name
            changed.append(f"Name „{name}“")
            restart = True
        if "debug_log" in o:
            cfg.debugLog = bool(o["debug_log"])
            log.verbose = cfg.debugLog
            changed.append("Debug-Log")
        if o.get("awox_user"):
            cfg.awoxUser = str(o["awox_user"]).strip()
            changed.append("AwoX-Konto")
        if o.get("awox_password"):
            cfg.awoxPassword = str(o["awox_password"])
            if "AwoX-Konto" not in changed:
                changed.append("AwoX-Konto")
        sc = self.screen
        if sc is not None and sc.available:
            if "screen_timeout" in o:
                sc.set_timeout(int(o["screen_timeout"]))
                cfg.screenTimeout = sc.timeout_min
                changed.append("Bildschirm-Timeout")
            if "screen_brightness" in o:
                sc.set_brightness(int(o["screen_brightness"]))
                cfg.screenBrightness = sc.brightness_pct
                changed.append("Helligkeit")
            auto = {k: o[k] for k in ("screen_auto_brightness", "auto_brightness_min", "auto_brightness_max",
                                      "auto_brightness_full_lux") if k in o}
            if auto:
                sc.set_auto(
                    enabled=bool(auto["screen_auto_brightness"]) if "screen_auto_brightness" in auto else None,
                    min_pct=int(auto["auto_brightness_min"]) if "auto_brightness_min" in auto else None,
                    max_pct=int(auto["auto_brightness_max"]) if "auto_brightness_max" in auto else None,
                    full_lux=int(auto["auto_brightness_full_lux"]) if "auto_brightness_full_lux" in auto else None)
                changed.append("Helligkeit automatisch")
            if "light_source" in o and self.mqtt is not None:
                self.mqtt.select_light_source(str(o["light_source"] or ""))
                changed.append("Lichtsensor")
            for k, v in self._screen_settings(sc).items():
                setattr(cfg, k, v)
        if changed:
            try:
                cfg.save()
            except OSError as err:
                log.e("Einstellungen konnten nicht gespeichert werden", err)
                return
            log.i("Einstellungen geändert: " + ", ".join(changed))
        if any(k in o for k in ("mqtt_host", "mqtt_port", "mqtt_user", "mqtt_password")):
            self.sched.spawn(self._change_mqtt(o))
            return
        if o.get("reimport"):
            self.sched.spawn(self._reimport())
        elif restart:
            self.sched.spawn(self._restart())
        elif self.mqtt is not None:
            self.mqtt.publish_config()

    async def _change_mqtt(self, o: dict) -> None:
        from .mqtt import test_connection
        cfg = Config.load(self.config_path)
        host = str(o.get("mqtt_host") or cfg.mqttHost).strip()
        port = int(o.get("mqtt_port") or cfg.mqttPort)
        user = str(o["mqtt_user"]).strip() if "mqtt_user" in o else cfg.mqttUser
        pw = str(o["mqtt_password"]) if "mqtt_password" in o else cfg.mqttPassword
        ok = await self.loop.run_in_executor(None, test_connection, host, port, user, pw)
        if not ok:
            log.e(f"MQTT-Änderung verworfen: Testverbindung zu {host}:{port} fehlgeschlagen")
            return
        cfg.mqttHost, cfg.mqttPort, cfg.mqttUser, cfg.mqttPassword = host, port, user, pw
        cfg.save()
        log.i(f"MQTT-Zugang geändert ({host}:{port}) – Bridge startet neu")
        await self._restart()

    def _on_service_command(self, cmd: str) -> None:
        if cmd == "restart":
            self.sched.spawn(self._restart())
        elif cmd == "reimport":
            self.sched.spawn(self._reimport())
        elif cmd == "check_update":
            self.sched.spawn(self._check_update(manual=True))
        elif cmd == "install_update":
            self.sched.spawn(self._install_update())
        else:
            log.w(f"Unbekannter Befehl „{cmd}“ (auf dem Pi nicht verfügbar)")

    # ---------------------------------------------------------------- updates (see updater.py)

    def _update_tick(self) -> None:
        self.sched.spawn(self._check_update(manual=False))
        self.sched.post_delayed(6 * 3600.0, self._update_tick, key="update-check")

    async def _check_update(self, manual: bool) -> None:
        from . import updater
        try:
            latest = await self.loop.run_in_executor(None, updater.fetch_latest)
        except Exception as err:  # noqa: BLE001 - offline, GitHub down, ...
            if manual:
                log.w(f"Update-Prüfung fehlgeschlagen: {err}")
            return
        if not latest:
            if manual:
                log.w("Update-Prüfung: Version auf GitHub nicht lesbar")
            return
        self.latest_version = latest
        if self.mqtt is not None:
            self.mqtt.latest_version = latest
            self.mqtt.publish_update()
        if updater.is_newer(latest, __version__):
            log.i(f"Update verfügbar: {latest} (installiert: {__version__})")
        elif manual:
            log.i(f"Kein Update: {__version__} ist aktuell")

    async def _install_update(self) -> None:
        from . import updater
        if not updater.updater_installed():
            log.e("Update aus Home Assistant ist auf diesem Pi noch nicht eingerichtet – einmal per SSH "
                  "„sudo ./install.sh update“ im Ordner eglo-ble-bridge/pi ausführen")
            return
        try:
            updater.request_update(self.config_path.parent)
        except OSError as err:
            log.e("Update konnte nicht angestoßen werden", err)
            return
        log.i("Update angestoßen – die Bridge installiert die neue Version und startet gleich neu")
        if self.mqtt is not None:
            self.mqtt.update_in_progress = True
            self.mqtt.publish_update()

    async def _restart(self) -> None:
        log.i("Neustart der Bridge (aus Home Assistant)")
        await self.stop()
        # give the old MQTT session time to say goodbye before the new one says hello
        await asyncio.sleep(4)
        if not self.start():
            self.exit_code = 1
            self.stopped.set()

    async def _reimport(self) -> None:
        cfg = Config.load(self.config_path)
        try:
            log.i("Lampen werden neu aus der AwoX-Cloud importiert …")
            n = await self.loop.run_in_executor(None, _import_into, cfg)
            log.i(f"Import: {n} Geräte – Bridge startet neu")
        except Exception as err:  # noqa: BLE001
            log.e("Import fehlgeschlagen", err)
            return
        await self._restart()


def _import_into(cfg: Config) -> int:
    from .cloud import AwoxCloud

    r = AwoxCloud(cfg.awoxUser, cfg.awoxPassword).load()
    cfg.meshName = r.mesh_name
    cfg.meshPassword = r.mesh_password
    cfg.devices = r.devices
    cfg.save()
    return len(r.devices)


async def _run(config_path: Path) -> int:
    bridge = Bridge(config_path)
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, bridge.stopped.set)
        except NotImplementedError:
            pass
    if not bridge.start():
        return 2
    from .mcp import McpServer
    mcp = McpServer(lambda: bridge.mqtt, __version__)
    if Config.load(config_path).mcp_enabled:
        await mcp.start()
    await bridge.stopped.wait()
    log.i("Bridge wird beendet")
    await mcp.stop()
    await bridge.stop()
    return bridge.exit_code


# -------------------------------------------------------------------- CLI helpers

def _ask(prompt: str, default: str = "", secret: bool = False) -> str:
    shown = f" [{'***' if secret and default else default}]" if default else ""
    try:
        value = getpass.getpass(f"{prompt}{shown}: ") if secret else input(f"{prompt}{shown}: ")
    except EOFError:  # no terminal (e.g. install.sh without input): keep the default
        print()
        raise SystemExit("Keine Eingabe möglich – „eglo-bridge setup“ bitte in einem Terminal ausführen")
    return value.strip() or default


def _setup(path: Path) -> int:
    cfg = Config.load(path)
    print(f"EGLO Bridge {__version__} – Einrichtung ({path})\n")
    cfg.bridgeName = _ask("Name dieser Bridge in Home Assistant (eindeutig!)", cfg.bridgeName)
    cfg.mqttHost = _ask("MQTT-Broker (IP von Home Assistant)", cfg.mqttHost)
    cfg.mqttPort = int(_ask("MQTT-Port", str(cfg.mqttPort)))
    cfg.mqttUser = _ask("MQTT-Benutzer", cfg.mqttUser)
    cfg.mqttPassword = _ask("MQTT-Passwort", cfg.mqttPassword, secret=True)
    cfg.awoxUser = _ask("AwoX/EGLO-Connect-Konto (E-Mail)", cfg.awoxUser)
    cfg.awoxPassword = _ask("AwoX/EGLO-Connect-Passwort", cfg.awoxPassword, secret=True)
    while True:
        a = _ask("Einrichtung durch Assistent: ha = zentral über Home Assistant, mcp = dezentral "
                 "(MCP-Zugang auf Port 8765, ohne Passwort), both = beides", cfg.assistantAccess)
        if a in ("ha", "mcp", "both"):
            cfg.assistantAccess = a
            break
    cfg.save()
    print("\nImportiere Lampen aus der AwoX-Cloud …")
    try:
        n = _import_into(cfg)
    except Exception as err:  # noqa: BLE001
        print(f"Import fehlgeschlagen: {err}\nDie übrigen Einstellungen sind gespeichert; "
              "mit „eglo-bridge import“ erneut versuchen.")
        return 1
    print(f"{n} Geräte importiert:")
    _print_devices(cfg)
    return 0


def _print_devices(cfg: Config) -> None:
    for d in cfg.devices:
        kind = ", ".join(k for k, on in (("Farbe", d.has_color), ("Weißton", d.has_temperature),
                                         ("dimmbar", d.has_dimming)) if on) or "-"
        mark = "x" if not d.is_light or cfg.is_assigned(d.meshId) else " "
        print(f"  [{mark}] #{d.meshId:<4} {d.name.strip():<28} {d.mac}  {d.model}  ({kind})")
    if cfg.assignedLamps is not None:
        print("  [x] = diese Bridge ist zuständig (in Home Assistant unter der Bridge änderbar)")


async def _scan(path: Path, seconds: float) -> int:
    from bleak import BleakScanner

    from .mesh import AWOX_MANUFACTURER_ID

    cfg = Config.load(path)
    names = {d.mac: d.name.strip() for d in cfg.devices}
    seen: dict[str, int] = {}

    def cb(device, adv) -> None:
        mac = device.address.upper()
        if mac in names or AWOX_MANUFACTURER_ID in (adv.manufacturer_data or {}):
            seen[mac] = adv.rssi

    kwargs = {"detection_callback": cb}
    if cfg.adapter:
        kwargs["bluez"] = {"adapter": cfg.adapter}
    print(f"Suche {seconds:.0f} s nach EGLO/AwoX-Lampen …")
    async with BleakScanner(**kwargs):
        await asyncio.sleep(seconds)
    if not seen:
        print("Keine Lampe gefunden.")
        return 1
    for mac, rssi in sorted(seen.items(), key=lambda kv: -kv[1]):
        quality = "gut" if rssi >= -75 else "mittel" if rssi >= -88 else "schwach"
        print(f"  {names.get(mac, 'unbekannt'):<28} {mac}  RSSI {rssi:>4}  ({quality})")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="eglo-bridge", description="EGLO/AwoX BLE-Mesh ↔ MQTT-Bridge")
    p.add_argument("--config", type=Path, default=DEFAULT_PATH, help=f"Konfigurationsdatei ({DEFAULT_PATH})")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("run", help="Bridge starten (Standard)")
    sub.add_parser("setup", help="MQTT/AwoX einrichten und Lampen importieren")
    sub.add_parser("import", help="Lampen neu aus der AwoX-Cloud importieren")
    sub.add_parser("devices", help="konfigurierte Lampen anzeigen")
    sp = sub.add_parser("scan", help="Empfang der Lampen an diesem Standort prüfen")
    sp.add_argument("--seconds", type=float, default=10.0)
    args = p.parse_args(argv)

    if args.cmd == "setup":
        return _setup(args.config)
    if args.cmd == "import":
        cfg = Config.load(args.config)
        if not cfg.awoxUser:
            cfg.awoxUser = _ask("AwoX/EGLO-Connect-Konto (E-Mail)")
            cfg.awoxPassword = _ask("AwoX/EGLO-Connect-Passwort", secret=True)
        n = _import_into(cfg)
        print(f"{n} Geräte importiert.")
        _print_devices(cfg)
        return 0
    if args.cmd == "devices":
        _print_devices(Config.load(args.config))
        return 0
    if args.cmd == "scan":
        return asyncio.run(_scan(args.config, args.seconds))
    return asyncio.run(_run(args.config))


if __name__ == "__main__":
    sys.exit(main())
