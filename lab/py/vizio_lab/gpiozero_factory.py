"""The gpiozero pin factory "vizio": MockFactory pins that forward to the board bridge.

gpiozero's mock pins already model everything gpiozero needs (state, function,
pull, edges, PWM). This subclass keeps that model and mirrors changes to the
bridge:

* outputs and PWM: every state, function, pull or frequency change is sent;
* inputs: a daemon thread polls gpio.read at ~1 kHz and calls drive_high /
  drive_low, so gpiozero sees real edges and fires when_changed callbacks;
* HC-SR04: a gpio.write that ends a Trig pulse is answered with the Echo pulse
  width. The Echo pin's rising edge is raised at once and its falling edge
  `us` microseconds later, timed with perf_counter, so DistanceSensor measures
  the same width the model computed. Polling skips that pin from then on, or it
  would fight the scheduled edges.

gpiozero is imported here, and this module is only imported when gpiozero asks
for the factory, so the RPi/Hobot/smbus modules never need gpiozero installed.
"""

from __future__ import annotations

import sys
import threading
import time

import warnings

from gpiozero.exc import PWMSoftwareFallback
from gpiozero.pins.mock import MockFactory, MockPWMPin

from . import bridge

# DistanceSensor suggests the pigpio factory, which does not exist here and
# would only mislead: the Echo edges are timed by this module.
warnings.filterwarnings("ignore", category=PWMSoftwareFallback)

POLL_SECONDS = 0.001
# Sleep until this close to a deadline, then spin: time.sleep alone is only
# good to about a millisecond on a Linux desktop and overshoots by 2-3 ms in a
# Docker VM on a Mac (measured), hence the generous margin. The spin is pure: releasing the GIL on each
# turn (sleep(0)) lets another thread take it, and getting it back can wait
# for the whole 5 ms switch interval, which made the falling edge late.
_SPIN_SECONDS = 0.005


def _bcm(pin) -> int:
    name = pin.info.name  # "GPIO17"
    return int(name[4:]) if name.startswith("GPIO") else int(pin.info.number)


def _wait_until(deadline: float) -> None:
    left = deadline - time.perf_counter()
    if left > _SPIN_SECONDS:
        time.sleep(left - _SPIN_SECONDS)
    while time.perf_counter() < deadline:
        pass


class VizioPin(MockPWMPin):
    # PWM-capable for every pin: gpiozero asks a pin for PWM only when a PWM device uses it.

    @property
    def _bcm_number(self) -> int:
        return _bcm(self)

    def _call(self, op: str, **fields):
        return bridge.call(op, pin=self._bcm_number, numbering="bcm", **fields)

    def _push_setup(self) -> None:
        if self._function == "output":
            self._call("gpio.setup", mode="out", pull=None)
        else:
            pull = self._pull if self._pull in ("up", "down") else None
            self._call("gpio.setup", mode="in", pull=pull)

    def close(self):
        # Closing resets the pin to an input; with the board gone there is
        # nobody to tell, and close() must not raise (gpiozero calls it from __del__).
        try:
            super().close()
        except RuntimeError:
            pass

    # -- configuration
    def _set_function(self, value):
        # The mock validates and, for an input, re-applies the pull through
        # _set_pull (which pushes the setup). Only an output needs its own push.
        super()._set_function(value)
        if value == "output":
            self._push_setup()

    def _set_pull(self, value):
        super()._set_pull(value)  # validates; may drive the level
        self._push_setup()

    def _set_frequency(self, value):
        was = self._frequency
        super()._set_frequency(value)
        if value is None:
            # close() clears the frequency on every pin; only a pin that was
            # running PWM has anything to stop.
            if was is not None:
                self._call("pwm.set", hz=1, duty=None)
                self._call("gpio.write", level=0)
        else:
            self._call("pwm.set", hz=float(value), duty=float(self._state))

    # -- output
    def _set_state(self, value):
        super()._set_state(value)  # validates and records the state
        if self._frequency is not None:
            self._call("pwm.set", hz=float(self._frequency), duty=float(value))
            return
        reply = self._call("gpio.write", level=1 if value else 0)
        echo = reply.get("echo")
        if echo:
            self.factory._schedule_echo(echo)


class VizioFactory(MockFactory):
    """Pin factory for GPIOZERO_PIN_FACTORY=vizio (pins are BCM numbers)."""

    def __init__(self, revision=None, pin_class=None):
        super().__init__(revision=revision, pin_class=pin_class or VizioPin)
        self._quiet_until = 0.0  # perf_counter time before which the poller stays idle
        self._echo_pins: set[int] = set()  # bcm numbers fed by echo schedules
        self._stop = threading.Event()
        self._poller = threading.Thread(target=self._poll, name="vizio-poll", daemon=True)
        self._poller.start()

    def close(self):
        self._stop.set()
        super().close()

    # -- input polling
    def _poll(self) -> None:
        while not self._stop.is_set():
            try:
                self._poll_once()
                delay = POLL_SECONDS
            except Exception:
                # Bridge down or restarting: try again later, never kill the thread.
                delay = 0.1
            time.sleep(delay)

    def _poll_once(self) -> None:
        if time.perf_counter() < self._quiet_until:
            return  # an Echo pulse is being timed: keep the GIL for it
        for pin in list(self.pins.values()):
            if not isinstance(pin, VizioPin) or pin._function != "input":
                continue
            n = pin._bcm_number
            if n in self._echo_pins:
                continue
            level = bridge.call("gpio.read", pin=n, numbering="bcm")["level"]
            # Re-check: gpiozero may have flipped the pin to an output meanwhile.
            if pin._function != "input":
                continue
            if level:
                pin.drive_high()
            else:
                pin.drive_low()

    # -- HC-SR04 echo
    def _schedule_echo(self, echo: dict) -> None:
        us = float(echo.get("us") or 0)
        bcm = echo.get("bcm")
        if us <= 0 or bcm is None:
            return  # no echo came back (or the pin has no BCM number)
        pin = next((p for p in list(self.pins.values())
                    if isinstance(p, VizioPin) and p._bcm_number == bcm), None)
        if pin is None or pin._function != "input":
            return
        self._echo_pins.add(bcm)
        # The poller sits out the pulse (plus a little): it would otherwise
        # compete for the GIL exactly when the falling edge is due.
        self._quiet_until = time.perf_counter() + us / 1e6 + 0.002
        threading.Thread(target=self._echo_pulse, args=(pin, us / 1e6),
                         name="vizio-echo", daemon=True).start()

    @staticmethod
    def _echo_pulse(pin: VizioPin, width: float) -> None:
        # Rising edge now (the reply just arrived), falling edge `width` later.
        # The clock starts here, in the thread, so its start-up delay shifts
        # both edges together instead of shortening the pulse.
        # A short switch interval keeps another thread's turn with the GIL short
        # while this one spins.
        old = sys.getswitchinterval()
        sys.setswitchinterval(0.0002)
        try:
            start = time.perf_counter()
            pin.drive_high()
            _wait_until(start + width)
            pin.drive_low()
        finally:
            sys.setswitchinterval(old)
