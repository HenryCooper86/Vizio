"""The RPi.GPIO API over the board bridge.

RPi/GPIO.py and Hobot/GPIO.py both re-export this module: Hobot.GPIO keeps
RPi.GPIO's API and constant values. Error texts match what Vizio's scripted
shell raises (src/sim/py/hobot.ts), so a maker sees the same message either way.

Pin numbers go to the bridge as they are, tagged with the numbering the maker
chose: "board" (physical header pin) or "bcm". The companion does the mapping.
"""

from __future__ import annotations

import os
import sys
import threading
import time
import traceback

from . import bridge

BOARD = 10
BCM = 11
OUT = 0
IN = 1
HIGH = 1
LOW = 0
PUD_OFF = 20
PUD_DOWN = 21
PUD_UP = 22
UNKNOWN = -1
RISING = 31
FALLING = 32
BOTH = 33

# Some code prints these; the values are plausible for the board the lab
# imitates (VIZIO_BOARD, which the session sets): a 4GB Pi 5, or a 4GB Pi 4
# Model B rev 1.2 (revision code c03112, BCM2711).
VERSION = "0.7.1"
_PI_INFO = {
    "raspberry-pi-4": {
        "P1_REVISION": 3,
        "REVISION": "c03112",
        "TYPE": "Pi 4 Model B",
        "MANUFACTURER": "Sony UK",
        "PROCESSOR": "BCM2711",
        "RAM": "4GB",
    },
}
_PI5_INFO = {
    "P1_REVISION": 3,
    "REVISION": "d04170",
    "TYPE": "Pi 5 Model B",
    "MANUFACTURER": "Sony UK",
    "PROCESSOR": "BCM2712",
    "RAM": "4GB",
}


def _pi_info(board: str) -> dict:
    return dict(_PI_INFO.get(board, _PI5_INFO))


RPI_INFO = _pi_info(os.environ.get("VIZIO_BOARD", ""))

__all__ = [
    "BOARD", "BCM", "OUT", "IN", "HIGH", "LOW", "PUD_OFF", "PUD_DOWN", "PUD_UP",
    "UNKNOWN", "VERSION", "RPI_INFO", "setmode", "getmode", "setwarnings",
    "setup", "output", "input", "cleanup", "gpio_function", "PWM",
    "RISING", "FALLING", "BOTH", "add_event_detect", "add_event_callback",
    "remove_event_detect", "event_detected", "wait_for_edge",
]

_mode: int | None = None
# channel -> {"dir": IN/OUT}; what this process has set up
_channels: dict[int, dict] = {}
_pwms: dict[int, "PWM"] = {}
# channel -> (start, end) perf_counter times of the Echo pulse an HC-SR04
# answered a Trig pulse with. The model's own read of Echo is always 0, so
# input() and edge detection answer from this window instead of the bridge.
_echo: dict[int, tuple[float, float]] = {}
# Echo starts a little after the Trig write returns, as a real sensor's does.
ECHO_DELAY = 0.0002
_detectors: dict[int, "_Detector"] = {}
_det_lock = threading.Lock()
_poller: threading.Thread | None = None
POLL_SECONDS = 0.001


def _need_mode() -> str:
    if _mode is None:
        raise RuntimeError(
            "Please set pin numbering mode using GPIO.setmode(GPIO.BOARD) or GPIO.setmode(GPIO.BCM)"
        )
    return "board" if _mode == BOARD else "bcm"


def _chan_list(channel) -> list[int]:
    if isinstance(channel, (list, tuple)):
        return [int(c) for c in channel]
    return [int(channel)]


def _values(value, n: int) -> list[int]:
    if isinstance(value, (list, tuple)):
        return [1 if v else 0 for v in value]
    return [1 if value else 0] * n


def setmode(mode) -> None:
    global _mode
    if mode not in (BOARD, BCM):
        raise ValueError("An invalid mode was passed to setmode()")
    _mode = mode


def getmode():
    return _mode


def setwarnings(flag) -> None:  # warnings are not modelled
    return None


def setup(channel, direction, pull_up_down=PUD_OFF, initial=None) -> None:
    numbering = _need_mode()
    if direction not in (OUT, IN):
        raise ValueError("An invalid direction was passed to setup()")
    if pull_up_down not in (PUD_OFF, PUD_UP, PUD_DOWN):
        raise ValueError(
            "Invalid value for pull_up_down - should be either PUD_OFF, PUD_UP or PUD_DOWN"
        )
    chans = _chan_list(channel)
    inits = _values(initial, len(chans)) if initial is not None else None
    pull = None
    if direction == IN:
        pull = "up" if pull_up_down == PUD_UP else "down" if pull_up_down == PUD_DOWN else None
    for i, ch in enumerate(chans):
        fields = {"pin": ch, "numbering": numbering,
                  "mode": "out" if direction == OUT else "in", "pull": pull}
        if direction == OUT and inits is not None:
            fields["initial"] = inits[i]
        bridge.call("gpio.setup", **fields)
        _channels[ch] = {"dir": direction}
        _echo.pop(ch, None)


def output(channel, value) -> None:
    numbering = _need_mode()
    chans = _chan_list(channel)
    vals = _values(value, len(chans))
    if len(vals) != len(chans):
        raise RuntimeError("Number of channel != number of value")
    for ch, v in zip(chans, vals):
        if _channels.get(ch, {}).get("dir") != OUT:
            raise RuntimeError("The GPIO channel has not been set up as an OUTPUT")
        reply = bridge.call("gpio.write", pin=ch, numbering=numbering, level=v)
        echo = reply.get("echo")
        if echo and (echo.get("us") or 0) > 0:
            # The Echo pin number in the numbering the maker is using.
            key = echo.get("pin") if numbering == "board" else echo.get("bcm")
            if key is not None:
                start = time.perf_counter() + ECHO_DELAY
                _echo[int(key)] = (start, start + float(echo["us"]) / 1e6)


def input(channel) -> int:  # noqa: A001 (RPi.GPIO's own name)
    numbering = _need_mode()
    ch = _chan_list(channel)[0]
    if ch not in _channels:
        raise RuntimeError("You must setup() the GPIO channel first")
    return _level(ch, numbering)


def _level(ch: int, numbering: str) -> int:
    win = _echo.get(ch)
    if win is not None:
        # Answered locally: a spin on input() must not hammer the bridge.
        return 1 if win[0] <= time.perf_counter() < win[1] else 0
    return 1 if bridge.call("gpio.read", pin=ch, numbering=numbering)["level"] else 0


def cleanup(channel=None) -> None:
    global _mode
    # The bridge has no "float" op: setting a pin up as a plain input releases it.
    chans = _chan_list(channel) if channel is not None else list(_channels)
    numbering = "board" if _mode == BOARD else "bcm"
    for ch in chans:
        _echo.pop(ch, None)
        _detectors.pop(ch, None)
        p = _pwms.pop(ch, None)
        if p is not None:
            p.stop()
        if _channels.pop(ch, {}).get("dir") == OUT and _mode is not None:
            bridge.call("gpio.setup", pin=ch, numbering=numbering, mode="in", pull=None)
    if channel is None:
        _mode = None


def gpio_function(channel) -> int:
    _need_mode()
    return _channels.get(int(channel), {}).get("dir", UNKNOWN)


class PWM:
    """Software PWM on an output channel; duty is a percentage like RPi.GPIO's."""

    def __init__(self, channel, frequency_hz):
        self._numbering = _need_mode()
        self._channel = int(channel)
        if frequency_hz <= 0:
            raise ValueError("frequency must be greater than 0")
        self._hz = float(frequency_hz)
        self._duty = 0.0
        self._running = False
        _pwms[self._channel] = self

    @staticmethod
    def _check_duty(duty) -> float:
        if duty < 0 or duty > 100:
            raise ValueError("dutycycle must have a value from 0 to 100")
        return float(duty)

    def _send(self, duty) -> None:
        bridge.call("pwm.set", pin=self._channel, numbering=self._numbering,
                    hz=self._hz, duty=duty)

    def start(self, duty_cycle) -> None:
        self._duty = self._check_duty(duty_cycle)
        self._running = True
        self._send(self._duty / 100)

    def ChangeDutyCycle(self, dc) -> None:  # noqa: N802 (RPi.GPIO's name)
        self._duty = self._check_duty(dc)
        if self._running:
            self._send(self._duty / 100)

    def ChangeFrequency(self, frequency_hz) -> None:  # noqa: N802
        if frequency_hz <= 0:
            raise ValueError("frequency must be greater than 0")
        self._hz = float(frequency_hz)
        if self._running:
            self._send(self._duty / 100)

    def stop(self) -> None:
        if self._running:
            self._running = False
            self._send(None)


# ---- edge detection
#
# One daemon thread polls the bridge at ~1 kHz for every channel with detection
# on. A channel carrying an Echo window is not polled: its two edges come from
# the window's own times, so a pulse shorter than a poll still gives both.

class _Detector:
    def __init__(self, ch, numbering, edge, bouncetime=None):
        self.ch, self.numbering, self.edge = ch, numbering, edge
        self.bounce = (bouncetime or 0) / 1000
        self.callbacks: list = []
        self.detected = False
        self.last = 0 if ch in _echo else _level(ch, numbering)
        self.win = _echo.get(ch)
        self.stage = 0 if self.win else 2
        self.last_event = -1e9
        self.event = threading.Event()

    def _levels(self) -> list[int]:
        win = _echo.get(self.ch)
        if win is None:
            return [_level(self.ch, self.numbering)]
        if win is not self.win:
            self.win, self.stage = win, 0
        now = time.perf_counter()
        out = []
        if self.stage == 0 and now >= win[0]:
            out.append(1)
            self.stage = 1
        if self.stage == 1 and now >= win[1]:
            out.append(0)
            self.stage = 2
        return out

    def step(self) -> int:
        """Look once; how many edges this detector wants happened (a short Echo gives two)."""
        hit = 0
        for lv in self._levels():
            if lv == self.last:
                continue
            self.last = lv
            wanted = self.edge == BOTH or (self.edge == RISING) == bool(lv)
            now = time.perf_counter()
            if wanted and now - self.last_event >= self.bounce:
                self.last_event = now
                hit += 1
        return hit


def _fire(det: _Detector) -> None:
    det.detected = True
    det.event.set()
    for cb in list(det.callbacks):
        try:
            cb(det.ch)
        except Exception:
            traceback.print_exc(file=sys.stderr)


def _poll_loop() -> None:
    global _poller
    while True:
        with _det_lock:
            dets = list(_detectors.values())
            if not dets:
                _poller = None
                return
        delay = POLL_SECONDS
        for det in dets:
            if _detectors.get(det.ch) is not det:
                continue  # removed since the snapshot: no more callbacks for it
            try:
                hits = det.step()
                # The read may have been slow: re-check that it is still wanted.
                for _ in range(hits if _detectors.get(det.ch) is det else 0):
                    _fire(det)
            except Exception:
                delay = 0.1  # bridge down or restarting: keep the thread alive
        time.sleep(delay)


def _check_edge(edge) -> None:
    if edge not in (RISING, FALLING, BOTH):
        raise ValueError("The edge must be set to RISING, FALLING or BOTH")


def add_event_detect(channel, edge, callback=None, bouncetime=None) -> None:
    global _poller
    numbering = _need_mode()
    ch = int(channel)
    if ch not in _channels:
        raise RuntimeError("You must setup() the GPIO channel first")
    if _channels[ch]["dir"] != IN:
        raise RuntimeError("You must setup() the GPIO channel as an input first")
    _check_edge(edge)
    if bouncetime is not None and bouncetime <= 0:
        raise ValueError("Bouncetime must be greater than 0")
    if ch in _detectors:
        raise RuntimeError("Conflicting edge detection already enabled for this GPIO channel")
    det = _Detector(ch, numbering, edge, bouncetime)
    if callback is not None:
        det.callbacks.append(callback)
    with _det_lock:
        _detectors[ch] = det
        if _poller is None:
            _poller = threading.Thread(target=_poll_loop, name="vizio-gpio-poll", daemon=True)
            _poller.start()


def add_event_callback(channel, callback) -> None:
    _need_mode()
    det = _detectors.get(int(channel))
    if det is None:
        raise RuntimeError("Add event detection using add_event_detect first before adding a callback")
    det.callbacks.append(callback)


def remove_event_detect(channel) -> None:
    _detectors.pop(int(channel), None)


def event_detected(channel) -> bool:
    """True once per edge seen since the last call (RPi.GPIO semantics)."""
    det = _detectors.get(int(channel))
    if det is None:
        return False
    was, det.detected = det.detected, False
    return was


def wait_for_edge(channel, edge, timeout=None, bouncetime=None):
    """Block until the edge; the channel on success, None on timeout (ms)."""
    numbering = _need_mode()
    ch = int(channel)
    if ch not in _channels:
        raise RuntimeError("You must setup() the GPIO channel first")
    _check_edge(edge)
    if ch in _detectors:
        raise RuntimeError("Conflicting edge detection already enabled for this GPIO channel")
    det = _Detector(ch, numbering, edge, bouncetime)
    deadline = None if timeout is None or timeout < 0 else time.perf_counter() + timeout / 1000
    while True:
        if det.step():
            return ch
        if deadline is not None and time.perf_counter() >= deadline:
            return None
        time.sleep(POLL_SECONDS)
