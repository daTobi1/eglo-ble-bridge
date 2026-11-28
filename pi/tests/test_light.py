"""Ambient light: curve, smoothing, local IIO sensor and the automatic display brightness."""

from __future__ import annotations

import asyncio

from eglo_bridge import light
from eglo_bridge.sched import Scheduler
from eglo_bridge.screen import Screen


def test_curve_matches_the_android_app():
    assert light.brightness_for(0, 5, 100, 600) == 5
    assert light.brightness_for(10, 5, 100, 600) == 25
    assert light.brightness_for(50, 5, 100, 600) == 49
    assert light.brightness_for(252, 5, 100, 600) == 80
    assert light.brightness_for(600, 5, 100, 600) == 100
    assert light.brightness_for(5000, 5, 100, 600) == 100
    # odd settings: the minimum wins, NaN and negative count as dark
    assert light.brightness_for(600, 50, 30, 600) == 50
    assert light.brightness_for(float("nan"), 5, 100, 600) == 5
    assert light.brightness_for(-4, 5, 100, 600) == 5
    last = 0
    for lux in range(0, 2000, 5):
        b = light.brightness_for(lux, 10, 80, 1000)
        assert last <= b <= 80
        last = b


def test_filter_ignores_a_short_shadow_and_follows_a_real_change():
    f = light.Filter()
    assert f.add(300, 0) == 300
    assert [f.add(20, 10.0), f.add(20, 10.2), f.add(300, 10.4), f.add(300, 15.4)] == [None] * 4
    f = light.Filter()
    f.add(200, 0)
    reported, t = None, 60.0
    while t <= 90:
        reported = f.add(1, t) or reported
        t += 5
    assert reported is not None and reported < 5
    assert light.format_lux(0.44) == "0.4" and light.format_lux(312.4) == "312"


def test_local_iio_sensor(tmp_path):
    assert light.find_light_sensor(tmp_path / "missing") is None
    dev = tmp_path / "iio:device0"
    dev.mkdir()
    (dev / "in_illuminance_raw").write_text("120\n")
    (dev / "in_illuminance_scale").write_text("0.5\n")
    assert light.find_light_sensor(tmp_path) == dev
    assert light.read_lux(dev) == 60.0
    (dev / "in_illuminance_input").write_text("42.5\n")
    assert light.read_lux(dev) == 42.5

    async def run():
        sched = Scheduler(asyncio.get_running_loop())
        got = []
        ll = light.LocalLight(sched, dev, clock=lambda: 0.0)
        ll.on_value = got.append
        ll.start()
        assert got == [43.0]   # whole lux from 10 lx on
        ll.stop()
        none = light.LocalLight(sched, None)
        none.start()
        assert not none.available

    asyncio.run(run())


def test_screen_follows_the_light(tmp_path):
    bl = tmp_path / "backlight" / "10-0045"
    bl.mkdir(parents=True)
    (bl / "max_brightness").write_text("100\n")
    (bl / "brightness").write_text("100\n")

    async def run():
        sc = Screen(Scheduler(asyncio.get_running_loop()), bl, [])
        saved = []
        sc.on_settings_changed = lambda: saved.append(1)
        sc.configure_auto(True, 5, 100, 600, "tablet")
        sc.start(0, 40)
        # no light level yet: the fixed brightness applies
        assert sc.effective_pct == 40 and (bl / "brightness").read_text() == "40"
        sc.set_lux(0.0)
        assert (bl / "brightness").read_text() == "5"
        sc.set_lux(600.0)
        assert (bl / "brightness").read_text() == "100"
        assert not saved   # light levels are not settings
        # a manual value is kept for later but does not override the automatic one
        sc.set_brightness(70)
        assert (bl / "brightness").read_text() == "100" and sc.brightness_pct == 70
        sc.set_auto(max_pct=60)
        assert (bl / "brightness").read_text() == "60" and saved
        # the sensor went away -> back to the fixed value
        sc.set_lux(None)
        assert (bl / "brightness").read_text() == "70"
        sc.set_lux(600.0)
        sc.set_auto(enabled=False)
        assert (bl / "brightness").read_text() == "70"
        # switched off and on again: the automatic value is restored
        sc.set_auto(enabled=True)
        sc.set_screen(False)
        sc.set_screen(True)
        assert (bl / "brightness").read_text() == "60"
        sc.stop()

    asyncio.run(run())
