"""Ambient light: smoothing, the curve of the automatic display brightness and a local sensor.

Port of ``AmbientLight.kt`` of the Android app, so a Pi panel dims exactly like a tablet.

The Pi's touch display has no light sensor of its own. The light level therefore comes from
any bridge that reports one over MQTT (``ha_satelliten/bridge/<id>/illuminance``, e.g. a tablet
in the next room) - chosen in Home Assistant with the select "Lichtsensor". If a sensor is
wired to the Pi itself (IIO driver, e.g. BH1750, TSL2561, VEML7700), the bridge reports it the
same way and it shows up in that list like any other.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from pathlib import Path

from . import log
from .sched import Scheduler

#: time constant of the smoothing: after this long about 2/3 of a jump has been followed
SMOOTH_S = 3.0
#: shortest time between two reported values
MIN_INTERVAL_S = 5.0
#: without a change the current value is repeated this often
REPEAT_S = 300.0
#: a change counts when it is at least this share of the last reported value ...
MIN_CHANGE_RATIO = 0.15
#: ... and at least this many lux (matters in the dark)
MIN_CHANGE_LUX = 2.0
#: a local sensor is read this often
POLL_S = 2.0

#: limits of the settings of the automatic display brightness
MIN_PCT_LOW, MIN_PCT_HIGH = 1, 50
MAX_PCT_LOW, MAX_PCT_HIGH = 30, 100
FULL_LUX_LOW, FULL_LUX_HIGH = 100, 2000
#: bend of the curve: above 1 keeps the display darker in dim rooms than a plain logarithm
CURVE_EXPONENT = 1.6

IIO_ROOT = Path("/sys/bus/iio/devices")


def clamp(v: float, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(v)))


def brightness_for(lux: float, min_pct: int, max_pct: int, full_lux: int) -> int:
    """Display brightness (percent) for an ambient light level.

    ``min_pct`` at 0 lx, ``max_pct`` from ``full_lux`` on; in between it rises with the
    logarithm of the light, the way the eye perceives brightness.
    """
    lo = clamp(min_pct, MIN_PCT_LOW, MIN_PCT_HIGH)
    hi = max(lo, clamp(max_pct, MAX_PCT_LOW, MAX_PCT_HIGH))
    full = clamp(full_lux, FULL_LUX_LOW, FULL_LUX_HIGH)
    level = 0.0 if lux != lux else max(0.0, lux)  # NaN -> dark
    share = min(1.0, math.log1p(level) / math.log1p(full)) ** CURVE_EXPONENT
    return max(lo, min(hi, int(math.floor(lo + (hi - lo) * share + 0.5))))


def round_lux(lux: float) -> float:
    """One decimal below 10 lx, whole lux above."""
    v = max(0.0, lux)
    return math.floor(v * 10 + 0.5) / 10 if v < 10 else float(math.floor(v + 0.5))


def format_lux(lux: float) -> str:
    r = round_lux(lux)
    return str(r) if r < 10 else str(int(r))


def is_significant(lux: float, reported: float) -> bool:
    diff = abs(lux - reported)
    return diff >= MIN_CHANGE_LUX and diff >= reported * MIN_CHANGE_RATIO


class Filter:
    """Follows the raw sensor with a short delay and reports only real changes."""

    def __init__(self) -> None:
        self.value: float | None = None
        self._raw = 0.0
        self._at = 0.0
        self._reported: float | None = None
        self._reported_at = 0.0

    def add(self, lux: float, now: float) -> float | None:
        """Feed one raw value; returns the value to report now, or None."""
        if lux != lux or lux < 0:
            return None
        if self.value is None:
            self.value = lux
        else:
            # sample and hold: the previous raw value lasted until now
            alpha = 1.0 - math.exp(-max(0.0, now - self._at) / SMOOTH_S)
            self.value += alpha * (self._raw - self.value)
        self._raw = lux
        self._at = now
        since = now - self._reported_at
        if (self._reported is None
                or (since >= MIN_INTERVAL_S and is_significant(self.value, self._reported))
                or since >= REPEAT_S):
            self._reported = round_lux(self.value)
            self._reported_at = now
            return self._reported
        return None


def find_light_sensor(root: Path = IIO_ROOT) -> Path | None:
    """IIO device directory of an ambient light sensor wired to this computer."""
    try:
        entries = sorted(root.iterdir())
    except OSError:
        return None
    for p in entries:
        if (p / "in_illuminance_input").exists() or (p / "in_illuminance_raw").exists():
            return p
    return None


def read_lux(dev: Path) -> float | None:
    """Current light level of an IIO sensor in lux, None if it cannot be read."""
    try:
        if (dev / "in_illuminance_input").exists():
            return float((dev / "in_illuminance_input").read_text().strip())
        raw = float((dev / "in_illuminance_raw").read_text().strip())
        scale = 1.0
        if (dev / "in_illuminance_scale").exists():
            scale = float((dev / "in_illuminance_scale").read_text().strip())
        return raw * scale
    except (OSError, ValueError):
        return None


class LocalLight:
    """Polls a light sensor wired to the Pi and reports its smoothed value."""

    def __init__(self, sched: Scheduler, device: Path | None,
                 clock: Callable[[], float] | None = None):
        self.sched = sched
        self.device = device
        self.clock = clock or sched.loop.time
        self.filter = Filter()
        #: called with the lux value to report (MQTT publishes it)
        self.on_value: Callable[[float], None] | None = None
        self._running = False
        self._failed = False

    @classmethod
    def detect(cls, sched: Scheduler) -> LocalLight:
        return cls(sched, find_light_sensor())

    @property
    def available(self) -> bool:
        return self.device is not None

    def start(self) -> None:
        if not self.available:
            return
        log.i(f"Lichtsensor: {self.device.name}")
        self._running = True
        self.poll()

    def stop(self) -> None:
        self._running = False
        self.sched.remove("light-poll")

    def poll(self) -> None:
        if not self._running:
            return
        lux = read_lux(self.device)
        if lux is None:
            if not self._failed:
                log.w(f"Lichtsensor {self.device.name} nicht lesbar")
            self._failed = True
        else:
            self._failed = False
            out = self.filter.add(lux, self.clock())
            if out is not None and self.on_value:
                self.on_value(out)
        self.sched.post_delayed(POLL_S, self.poll, key="light-poll")
