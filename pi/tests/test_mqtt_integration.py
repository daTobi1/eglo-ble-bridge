"""Full bridge (fake BLE) against a real MQTT broker (amqtt), as Home Assistant sees it.

Skipped when amqtt is not installed.
"""

from __future__ import annotations

import asyncio
import json
import socket
import subprocess
import sys
import time

import paho.mqtt.client as paho
import pytest

import fake_ble
from eglo_bridge import __main__ as entry
from eglo_bridge import connection, mesh
from eglo_bridge.config import Config, MeshDevice

pytest.importorskip("amqtt")

BROKER = """
import asyncio, sys
from amqtt.broker import Broker
cfg = {"listeners": {"default": {"type": "tcp", "bind": "127.0.0.1:%d"}},
       "plugins": {"amqtt.plugins.authentication.AnonymousAuthPlugin": {"allow_anonymous": True}}}
async def main():
    b = Broker(cfg); await b.start(); await asyncio.Event().wait()
asyncio.run(main())
"""


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


@pytest.fixture()
def broker():
    port = _free_port()
    proc = subprocess.Popen([sys.executable, "-c", BROKER % port], stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            socket.create_connection(("127.0.0.1", port), 0.2).close()
            break
        except OSError:
            time.sleep(0.1)
    yield port
    proc.terminate()
    proc.wait(5)


class HA:
    """Plays Home Assistant (and an Android tablet bridge) on the broker."""

    def __init__(self, port: int):
        self.msgs: dict[str, str] = {}
        self.c = paho.Client(paho.CallbackAPIVersion.VERSION2, client_id="ha-test")
        self.c.on_message = lambda _c, _u, m: self.msgs.__setitem__(m.topic, m.payload.decode())
        self.c.connect("127.0.0.1", port)
        self.c.subscribe([("homeassistant/#", 0), ("ha_satelliten/#", 0)])
        self.c.loop_start()

    def pub(self, topic: str, payload: str, retain: bool = False) -> None:
        self.c.publish(topic, payload, 1, retain)

    def close(self) -> None:
        self.c.loop_stop()
        self.c.disconnect()


async def _wait(cond, timeout=8.0):
    end = time.monotonic() + timeout
    while not cond():
        if time.monotonic() > end:
            raise AssertionError("timeout")
        await asyncio.sleep(0.05)


def test_bridge_end_to_end(broker, tmp_path, monkeypatch):
    monkeypatch.setattr(connection, "GattClient", fake_ble.FakeClient)
    monkeypatch.setattr(mesh, "BleakScanner", fake_ble.FakeScanner)
    monkeypatch.setattr(mesh, "SCAN_S", 0.2)
    fake_ble.LAMPS.clear()
    lamp = fake_ble.FakeLamp("AA:00:00:00:00:03", 3, rssi=-55)
    fake_ble.LAMPS[lamp.mac] = lamp
    from eglo_bridge import screen as screen_mod
    bl = tmp_path / "backlight"
    bl.mkdir()
    (bl / "max_brightness").write_text("255")
    (bl / "brightness").write_text("255")
    (bl / "bl_power").write_text("0")
    monkeypatch.setattr(screen_mod, "find_backlight", lambda: bl)
    monkeypatch.setattr(screen_mod, "find_touch_devices", lambda: [])

    cfg = Config(path=tmp_path / "config.json", meshName=fake_ble.MESH_NAME.decode(),
                 meshPassword=fake_ble.MESH_PASS.decode(), mqttHost="127.0.0.1", mqttPort=broker,
                 bridgeName="Pi Küche")
    cfg.devices = [MeshDevice(meshId=3, name="EGLOPanel Küche", mac=lamp.mac, model="EGLO_panel",
                              type=".ble.tlmesh.light.dimming.temperature.color")]
    cfg.save()

    async def run():
        ha = HA(broker)
        bridge = entry.Bridge(cfg.path)
        assert bridge.start()
        try:
            # discovery + availability as Home Assistant expects them
            await _wait(lambda: "homeassistant/light/eglo_bridge_3/config" in ha.msgs)
            disc = json.loads(ha.msgs["homeassistant/light/eglo_bridge_3/config"])
            assert disc["command_topic"] == "ha_satelliten/light/3/set"
            assert "rgb" in disc["supported_color_modes"]
            assert ha.msgs["ha_satelliten/bridge/pi_kueche/status"] == "online"
            info = json.loads(ha.msgs["ha_satelliten/bridge/pi_kueche/info"])
            assert info["name"] == "Pi Küche" and info["platform"] == "linux"
            assert "homeassistant/sensor/eglo_bridge_pi_kueche_state/config" in ha.msgs

            # lamp connected via BLE -> owned by the Pi -> online with state
            await _wait(lambda: ha.msgs.get("ha_satelliten/light/3/availability") == "online")
            assert int(ha.msgs["ha_satelliten/light/3/link/pi_kueche"]) >= 200
            await _wait(lambda: "ha_satelliten/light/3/state" in ha.msgs)

            # HA switches the light on with colour
            ha.pub("ha_satelliten/light/3/set", json.dumps({"state": "ON", "color": {"r": 255, "g": 0, "b": 0}}))
            await _wait(lambda: any(c == 0xE2 for _d, c, _ in lamp.received))
            # a status request queued at connect time may answer with the old (white) state
            # first; the lamp's own report then confirms the colour
            bridge.mesh.request_status(3)
            await _wait(lambda: json.loads(ha.msgs["ha_satelliten/light/3/state"]).get("color_mode") == "rgb")
            st = json.loads(ha.msgs["ha_satelliten/light/3/state"])
            assert st["state"] == "ON" and st["color"] == {"r": 255, "g": 0, "b": 0}

            # a second bridge (Android tablet) reaches the lamp better -> it takes over
            ha.pub("ha_satelliten/bridge/tablet_x/status", "online", retain=True)
            ha.pub("ha_satelliten/bridge/tablet_x/info", json.dumps({"name": "Tablet X"}), retain=True)
            ha.pub("ha_satelliten/light/3/link/tablet_x", "299", retain=True)
            await _wait(lambda: bridge.mqtt.owner_of(3) == "tablet_x")
            before = len(lamp.received)
            ha.pub("ha_satelliten/light/3/set", json.dumps({"state": "OFF"}))
            await asyncio.sleep(0.6)
            assert len(lamp.received) == before  # the tablet executes it, not the Pi

            # tablet goes offline -> Pi owns the lamp again and executes commands
            ha.pub("ha_satelliten/bridge/tablet_x/status", "offline", retain=True)
            await _wait(lambda: bridge.mqtt.owner_of(3) == "pi_kueche")
            ha.pub("ha_satelliten/light/3/set", json.dumps({"state": "OFF"}))
            await _wait(lambda: any(c == 0xD0 and data[0] == 0 for _d, c, data in lamp.received))

            # a stale retained "offline" (old session overlapping a restart) heals itself
            ha.pub("ha_satelliten/bridge/pi_kueche/status", "offline", retain=True)
            await asyncio.sleep(0.3)
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/status") == "online")

            # lamp assignment switches in HA: all lamps by default
            await _wait(lambda: "homeassistant/switch/eglo_bridge_pi_kueche_lamp_3/config" in ha.msgs)
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/lamps_all") == "ON")
            assert ha.msgs.get("ha_satelliten/bridge/pi_kueche/lamp/3") == "ON"
            # untick the lamp: the Pi gives it up, saves that and the lamp becomes unavailable
            ha.pub("ha_satelliten/bridge/pi_kueche/lamp/3/set", "OFF")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/lamp/3") == "OFF")
            assert ha.msgs["ha_satelliten/bridge/pi_kueche/lamps_all"] == "OFF"
            await _wait(lambda: ha.msgs.get("ha_satelliten/light/3/link/pi_kueche") == "0")
            await _wait(lambda: ha.msgs.get("ha_satelliten/light/3/availability") == "offline")
            assert Config.load(cfg.path).assignedLamps == []
            # "all lamps" on again
            ha.pub("ha_satelliten/bridge/pi_kueche/lamps_all/set", "ON")
            await _wait(lambda: ha.msgs.get("ha_satelliten/light/3/availability") == "online", timeout=15)
            assert Config.load(cfg.path).assignedLamps is None

            # display entities (same as the Android kiosk)
            await _wait(lambda: "homeassistant/switch/eglo_bridge_pi_kueche_screen/config" in ha.msgs)
            assert "homeassistant/number/eglo_bridge_pi_kueche_brightness/config" in ha.msgs
            disc = json.loads(ha.msgs["homeassistant/number/eglo_bridge_pi_kueche_screen_timeout/config"])
            assert disc["command_topic"] == "ha_satelliten/bridge/pi_kueche/screen_timeout/set"
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/screen") == "ON")
            ha.pub("ha_satelliten/bridge/pi_kueche/screen/set", "OFF")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/screen") == "OFF")
            assert (bl / "bl_power").read_text() == "4"
            ha.pub("ha_satelliten/bridge/pi_kueche/screen/set", "ON")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/screen") == "ON")
            ha.pub("ha_satelliten/bridge/pi_kueche/screen_timeout/set", "5")
            ha.pub("ha_satelliten/bridge/pi_kueche/brightness/set", "40")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "40")
            assert (bl / "brightness").read_text() == "102"
            await _wait(lambda: Config.load(cfg.path).screenTimeout == 5, timeout=5)
            assert Config.load(cfg.path).screenBrightness == 40

            # automatic brightness from the light sensor of another bridge (a tablet)
            sel = "homeassistant/select/eglo_bridge_pi_kueche_light_source/config"
            await _wait(lambda: sel in ha.msgs)
            assert json.loads(ha.msgs[sel])["options"] == ["Kein Sensor"]
            ha.pub("ha_satelliten/bridge/tablet_wz/info", json.dumps({"name": "Tablet Wohnzimmer"}), retain=True)
            ha.pub("ha_satelliten/bridge/tablet_wz/status", "online", retain=True)
            ha.pub("ha_satelliten/bridge/tablet_wz/illuminance", "600", retain=True)
            await _wait(lambda: json.loads(ha.msgs[sel])["options"] == ["Kein Sensor", "Tablet Wohnzimmer"])
            ha.pub("ha_satelliten/bridge/pi_kueche/light_source/set", "Tablet Wohnzimmer")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/light_source") == "Tablet Wohnzimmer")
            # chosen, but the automatic is still off: the fixed 40 % stay
            assert (bl / "brightness").read_text() == "102"
            ha.pub("ha_satelliten/bridge/pi_kueche/auto_brightness/set", "ON")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "100")
            assert (bl / "brightness").read_text() == "255"
            ha.pub("ha_satelliten/bridge/tablet_wz/illuminance", "0", retain=True)
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "5")
            ha.pub("ha_satelliten/bridge/pi_kueche/auto_brightness/min/set", "20")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "20")
            # the tablet goes offline -> back to the fixed brightness
            ha.pub("ha_satelliten/bridge/tablet_wz/status", "offline", retain=True)
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "40")
            ha.pub("ha_satelliten/bridge/tablet_wz/status", "online", retain=True)
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "20")
            await _wait(lambda: Config.load(cfg.path).lightSource == "tablet_wz", timeout=5)
            saved = Config.load(cfg.path)
            assert saved.screenAutoBrightness and saved.autoBrightnessMin == 20 and saved.screenBrightness == 40
            ha.pub("ha_satelliten/bridge/pi_kueche/auto_brightness/set", "OFF")
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/brightness") == "40")

            # HA button "reconnect"
            ha.pub("ha_satelliten/bridge/pi_kueche/cmd", "reconnect")
            await _wait(lambda: "Neuverbindung" in " ".join(entry.log.snapshot()[-20:]))

            # settings snapshot (retained, without passwords) + name entity
            await _wait(lambda: "ha_satelliten/bridge/pi_kueche/config" in ha.msgs)
            conf = json.loads(ha.msgs["ha_satelliten/bridge/pi_kueche/config"])
            assert conf["bridge_id"] == "pi_kueche" and conf["name"] == "Pi Küche"
            assert conf["settings"]["mqtt_port"] == broker and "mqtt_password" not in conf["settings"]
            assert "screen_brightness" in conf["settings"] and "hostname" in conf["device"]
            assert "homeassistant/text/eglo_bridge_pi_kueche_name/config" in ha.msgs
            # broken MQTT credentials are rejected (test connection), nothing is saved
            ha.pub("ha_satelliten/bridge/pi_kueche/config/set", json.dumps({"mqtt_port": _free_port()}))
            await _wait(lambda: "MQTT-Änderung verworfen" in " ".join(entry.log.snapshot()[-20:]), timeout=15)
            assert Config.load(cfg.path).mqttPort == broker
            # rename: same MQTT id (HA device stays), new display name after the restart
            ha.pub("ha_satelliten/bridge/pi_kueche/config/set", json.dumps({"name": "Pi Wohnzimmer"}))
            await _wait(lambda: json.loads(ha.msgs.get("ha_satelliten/bridge/pi_kueche/info", "{}"))
                        .get("name") == "Pi Wohnzimmer", timeout=20)
            saved = Config.load(cfg.path)
            assert saved.bridgeName == "Pi Wohnzimmer" and saved.bridgeId == "pi_kueche"
            await _wait(lambda: json.loads(ha.msgs["ha_satelliten/bridge/pi_kueche/config"])["name"] == "Pi Wohnzimmer")
            assert not any(t.startswith("ha_satelliten/bridge/pi_wohnzimmer") for t in ha.msgs)

            # MCP endpoint: lamps and bridges through the bridge's own MQTT login
            from eglo_bridge.mcp import McpServer
            mport = _free_port()
            mcp = McpServer(lambda: bridge.mqtt, "test", port=mport)
            await mcp.start()

            def rpc(method, params=None, rid=1):
                import urllib.request
                req = urllib.request.Request(f"http://127.0.0.1:{mport}/mcp", method="POST",
                                             data=json.dumps({"jsonrpc": "2.0", "id": rid, "method": method,
                                                              "params": params or {}}).encode(),
                                             headers={"content-type": "application/json"})
                with urllib.request.urlopen(req, timeout=30) as r:
                    return json.loads(r.read())["result"]

            async def call(name, args):
                res = await asyncio.get_running_loop().run_in_executor(
                    None, rpc, "tools/call", {"name": name, "arguments": args})
                assert not res.get("isError"), res
                return json.loads(res["content"][0]["text"])
            try:
                init = await asyncio.get_running_loop().run_in_executor(None, rpc, "initialize", {})
                assert init["serverInfo"]["name"] == "ha-satellit"
                tl = await asyncio.get_running_loop().run_in_executor(None, rpc, "tools/list")
                assert {"eglo_overview", "eglo_set_light", "eglo_configure_bridge"} <= {x["name"] for x in tl["tools"]}
                await _wait(lambda: bridge.mqtt is not None and bridge.mqtt.connected, timeout=15)
                await asyncio.sleep(1.0)
                ov = await call("eglo_overview", {})
                assert ov["this_bridge"] == "Pi Wohnzimmer"
                assert ov["lamps"][0]["name"] == "EGLOPanel Küche"
                n = len(lamp.received)
                res = await call("eglo_set_light", {"lamps": ["kueche"], "on": True, "brightness_pct": 50})
                assert res["sent"]["state"] == "ON"
                await _wait(lambda: len(lamp.received) > n)
                st = await call("eglo_bridge_settings", {})
                assert st["name"] == "Pi Wohnzimmer" and "mqtt_password" not in st["settings"]
                res = await call("eglo_configure_bridge", {"settings": {"debug_log": True}})
                assert res["confirmed"] and res["settings"]["debug_log"] is True
                # decentral only: setup via MQTT is ignored, via the MCP endpoint it still works
                bridge.mqtt.cfg.assistantAccess = "mcp"
                ha.pub("ha_satelliten/bridge/pi_kueche/config/set", json.dumps({"debug_log": False}))
                await _wait(lambda: "nur dezentral" in " ".join(entry.log.snapshot()[-10:]))
                res = await call("eglo_configure_bridge", {"settings": {"debug_log": False}})
                assert res["confirmed"] and res["settings"]["debug_log"] is False
            finally:
                await mcp.stop()
        finally:
            await bridge.stop()
            await _wait(lambda: ha.msgs.get("ha_satelliten/bridge/pi_kueche/status") == "offline")
            assert ha.msgs["ha_satelliten/light/3/link/pi_kueche"] == "0"
            assert ha.msgs["ha_satelliten/light/3/availability"] == "offline"
            ha.close()

    asyncio.run(run())


def test_music_source_skips_bridges_without_microphone():
    from eglo_bridge.mqtt import BridgeInfo, MqttBridge

    b = MqttBridge.__new__(MqttBridge)
    b.bridge_id = "pi_kueche"
    b.music_source_id = None
    b.bridges = {"pi_kueche": BridgeInfo("Pi Küche", True, mic=False),
                 "tablet_x": BridgeInfo("Tablet X", True, mic=True)}
    # "pi_kueche" < "tablet_x" alphabetically, but it cannot listen
    assert b.effective_source() == "tablet_x"


def test_chosen_music_source_without_microphone_is_skipped():
    from eglo_bridge.mqtt import BridgeInfo, MqttBridge

    b = MqttBridge.__new__(MqttBridge)
    b.bridge_id = "tablet_x"
    b.music_source_id = "pi_kueche"   # e.g. stale retained choice
    b.bridges = {"pi_kueche": BridgeInfo("Pi Küche", True, mic=False),
                 "tablet_x": BridgeInfo("Tablet X", True, mic=True)}
    assert b.effective_source() == "tablet_x"
