import os
import threading
import time
import warnings

import pytest

gpiozero = pytest.importorskip("gpiozero")
from gpiozero import Device  # noqa: E402

from vizio_lab.gpiozero_factory import VizioFactory  # noqa: E402


@pytest.fixture
def factory(fake):
    old = Device.pin_factory
    f = VizioFactory()
    Device.pin_factory = f
    yield f
    Device.pin_factory = old
    f.close()


def ops(fake, *names):
    return [r for r in fake.requests if r["op"] in names]


def test_entry_point_names_the_factory():
    from importlib.metadata import entry_points
    eps = {e.name: e.value for e in entry_points(group="gpiozero_pin_factories")}
    assert eps["vizio"] == "vizio_lab.gpiozero_factory:VizioFactory"


def test_led(factory, fake):
    led = gpiozero.LED(17)
    led.on()
    led.off()
    led.close()
    sent = [(r["op"], r["pin"], r["numbering"], r.get("mode"), r.get("level")) for r in ops(fake, "gpio.setup", "gpio.write")]
    assert sent[:4] == [("gpio.setup", 17, "bcm", "out", None), ("gpio.write", 17, "bcm", None, 0),
                        ("gpio.write", 17, "bcm", None, 1), ("gpio.write", 17, "bcm", None, 0)]
    assert sent[-1][:4] == ("gpio.setup", 17, "bcm", "in")  # close releases the pin


def test_button_pull_and_edge_callbacks(factory, fake):
    btn = gpiozero.Button(2)  # pull-up by default
    assert fake.of("gpio.setup")[0] == {"op": "gpio.setup", "pin": 2, "numbering": "bcm", "mode": "in", "pull": "up"}
    pressed, released = threading.Event(), threading.Event()
    btn.when_pressed = pressed.set
    btn.when_released = released.set
    time.sleep(0.05)
    assert not btn.is_pressed
    fake.levels[("bcm", 2)] = 0
    assert pressed.wait(5)
    assert btn.is_pressed
    fake.levels[("bcm", 2)] = 1
    assert released.wait(5)
    btn.close()


def test_button_pull_down(factory, fake):
    btn = gpiozero.Button(4, pull_up=False)
    assert fake.of("gpio.setup")[-1]["pull"] == "down"  # floating first, then down
    fired = threading.Event()
    btn.when_pressed = fired.set
    fake.levels[("bcm", 4)] = 1
    assert fired.wait(5)
    btn.close()


def test_pwm_output_device(factory, fake):
    p = gpiozero.PWMOutputDevice(18, frequency=200)
    p.value = 0.25
    p.value = 0.75
    sent = [(r["hz"], r["duty"]) for r in fake.of("pwm.set")]
    assert (200.0, 0.0) in sent
    assert sent[-2:] == [(200.0, 0.25), (200.0, 0.75)]
    p.close()
    assert fake.of("pwm.set")[-1]["duty"] is None
    assert fake.of("gpio.write")[-1]["level"] == 0


def test_angular_servo(factory, fake):
    s = gpiozero.AngularServo(12, min_angle=-90, max_angle=90)
    s.angle = 90  # max pulse: 2 ms of a 20 ms frame
    pwm = fake.of("pwm.set")
    assert pwm[-1]["pin"] == 12 and pwm[-1]["hz"] == pytest.approx(50)
    assert pwm[-1]["duty"] == pytest.approx(0.1, abs=0.002)
    s.angle = -90
    assert fake.of("pwm.set")[-1]["duty"] == pytest.approx(0.05, abs=0.002)
    s.close()


def test_motor(factory, fake):
    m = gpiozero.Motor(forward=5, backward=6)
    m.forward(0.5)
    m.backward()
    by_pin = {}
    for r in fake.of("pwm.set"):
        by_pin.setdefault(r["pin"], []).append(r["duty"])
    assert 0.5 in by_pin[5]
    assert by_pin[6][-1] == 1.0
    m.close()


def test_echo_edges_land_on_time(factory, fake):
    trig = factory.pin(23)
    echo = factory.pin(24)
    trig.function = "output"
    seen = []
    # gpiozero keeps only a weak reference to a callback: hold it here.
    def on_edge(ticks, state):
        seen.append((ticks, state))
    echo.when_changed = on_edge
    for us in (500, 2436, 12000):
        for attempt in range(3):
            if attempt:
                time.sleep(0.01)
            width = _one_pulse(fake, trig, seen, us)
            # A loaded machine (a 2-core CI runner, an image build) can delay a
            # wake-up by milliseconds, so the fatal bound is loose: within 1 ms
            # in one of three tries.
            if abs(width - us) < 1000:
                break
        assert abs(width - us) < 1000, (us, width)
        # The design target is about 200 us. Only a note, never a failure.
        if abs(width - us) >= 300:
            load = os.getloadavg()[0] if hasattr(os, "getloadavg") else 0
            warnings.warn(f"echo width {width:.0f} us for {us} us "
                          f"(load {load:.1f}, {os.cpu_count()} cpus)")


def _one_pulse(fake, trig, seen, us):
    seen.clear()
    fake.on("gpio.write", lambda r, us=us: {"echo": {"pin": 18, "bcm": 24, "us": us}} if r["pin"] == 23 and r["level"] == 0 else {})
    trig.state = True
    trig.state = False
    deadline = time.time() + 5
    while len(seen) < 2 and time.time() < deadline:
        time.sleep(0.001)
    assert [s for _, s in seen] == [True, False]
    return (seen[1][0] - seen[0][0]) * 1e6

def test_zero_echo_raises_no_edges(factory, fake):
    trig, echo = factory.pin(23), factory.pin(24)
    trig.function = "output"
    seen = []
    def on_edge(ticks, state):
        seen.append(state)
    echo.when_changed = on_edge
    fake.on("gpio.write", lambda r: {"echo": {"pin": 18, "bcm": 24, "us": 0}})
    trig.state = True
    trig.state = False
    time.sleep(0.05)
    assert seen == []


def test_distance_sensor(factory, fake):
    fake.on("gpio.write", lambda r: {"echo": {"pin": 18, "bcm": 24, "us": 2436}}
            if r["pin"] == 23 and r["level"] == 0 else {})
    ds = gpiozero.DistanceSensor(echo=24, trigger=23, max_distance=4, queue_len=3)
    try:
        time.sleep(0.5)
        assert ds.distance * 100 == pytest.approx(41.8, abs=5.0)  # 2436 us / 58; loose for a loaded runner
    finally:
        ds.close()


def test_missing_bridge_is_a_clear_error(monkeypatch):
    monkeypatch.setenv("VIZIO_BOARD_SOCK", "/tmp/vizio-none.sock")
    from vizio_lab import bridge
    bridge.close()
    f = VizioFactory()
    try:
        with pytest.raises(RuntimeError, match="not running"):
            f.pin(17).function = "output"
    finally:
        f.close()
