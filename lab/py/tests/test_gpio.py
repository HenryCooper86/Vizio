import importlib

import pytest

from vizio_lab import gpio as core

MODS = ["RPi.GPIO", "Hobot.GPIO"]


@pytest.fixture(params=MODS)
def GPIO(request, fake):
    return importlib.import_module(request.param)


def test_constants(GPIO):
    assert (GPIO.BOARD, GPIO.BCM, GPIO.OUT, GPIO.IN) == (10, 11, 0, 1)
    assert (GPIO.HIGH, GPIO.LOW) == (1, 0)
    assert (GPIO.PUD_OFF, GPIO.PUD_DOWN, GPIO.PUD_UP, GPIO.UNKNOWN) == (20, 21, 22, -1)
    assert (GPIO.RISING, GPIO.FALLING, GPIO.BOTH) == (31, 32, 33)
    assert GPIO.RPI_INFO["TYPE"] and GPIO.VERSION


def test_rpi_info_follows_the_board():
    from vizio_lab.gpio import _pi_info

    assert _pi_info("raspberry-pi-5")["TYPE"] == "Pi 5 Model B"
    assert _pi_info("rdk-x5")["TYPE"] == "Pi 5 Model B"  # Hobot.GPIO keeps RPi.GPIO's table
    pi4 = _pi_info("raspberry-pi-4")
    assert (pi4["TYPE"], pi4["PROCESSOR"], pi4["REVISION"]) == ("Pi 4 Model B", "BCM2711", "c03112")


def test_both_modules_share_one_implementation():
    import Hobot.GPIO as H
    import RPi.GPIO as R
    assert H.setup is R.setup is core.setup


def test_needs_a_mode_first(GPIO):
    msg = r"Please set pin numbering mode using GPIO.setmode\(GPIO.BOARD\) or GPIO.setmode\(GPIO.BCM\)"
    for call in (lambda: GPIO.setup(8, GPIO.OUT), lambda: GPIO.output(8, 1),
                 lambda: GPIO.input(8), lambda: GPIO.PWM(8, 50), lambda: GPIO.gpio_function(8)):
        with pytest.raises(RuntimeError, match=msg):
            call()


def test_bad_mode_and_arguments(GPIO):
    with pytest.raises(ValueError, match="invalid mode"):
        GPIO.setmode(3)
    GPIO.setmode(GPIO.BOARD)
    with pytest.raises(ValueError, match="invalid direction"):
        GPIO.setup(8, 5)
    with pytest.raises(ValueError, match="pull_up_down"):
        GPIO.setup(8, GPIO.IN, pull_up_down=99)


def test_board_numbering_maps_to_ops(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    assert GPIO.getmode() == GPIO.BOARD
    GPIO.setup(8, GPIO.OUT, initial=GPIO.HIGH)
    GPIO.output(8, GPIO.LOW)
    GPIO.setup(10, GPIO.IN, pull_up_down=GPIO.PUD_UP)
    fake.levels[("board", 10)] = 0
    assert GPIO.input(10) == 0
    assert fake.requests == [
        {"op": "gpio.setup", "pin": 8, "numbering": "board", "mode": "out", "pull": None, "initial": 1},
        {"op": "gpio.write", "pin": 8, "numbering": "board", "level": 0},
        {"op": "gpio.setup", "pin": 10, "numbering": "board", "mode": "in", "pull": "up"},
        {"op": "gpio.read", "pin": 10, "numbering": "board"},
    ]


def test_bcm_numbering(GPIO, fake):
    GPIO.setmode(GPIO.BCM)
    GPIO.setup(17, GPIO.OUT)
    GPIO.output(17, 1)
    assert {r["numbering"] for r in fake.requests} == {"bcm"}
    assert fake.of("gpio.write")[0]["pin"] == 17


def test_pull_down_and_lists(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup([11, 12], GPIO.IN, pull_up_down=GPIO.PUD_DOWN)
    assert [(r["pin"], r["pull"]) for r in fake.of("gpio.setup")] == [(11, "down"), (12, "down")]
    GPIO.setup([13, 15], GPIO.OUT, initial=[1, 0])
    assert [r["initial"] for r in fake.of("gpio.setup")[2:]] == [1, 0]
    GPIO.output([13, 15], [0, 1])
    assert [(r["pin"], r["level"]) for r in fake.of("gpio.write")] == [(13, 0), (15, 1)]
    GPIO.output([13, 15], 1)
    assert [r["level"] for r in fake.of("gpio.write")[2:]] == [1, 1]


def test_usage_errors(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    with pytest.raises(RuntimeError, match="has not been set up as an OUTPUT"):
        GPIO.output(8, 1)
    GPIO.setup(8, GPIO.IN)
    with pytest.raises(RuntimeError, match="has not been set up as an OUTPUT"):
        GPIO.output(8, 1)
    with pytest.raises(RuntimeError, match="You must setup"):
        GPIO.input(40)
    GPIO.setup([11, 12], GPIO.OUT)
    with pytest.raises(RuntimeError, match="Number of channel != number of value"):
        GPIO.output([11, 12], [1])


def test_gpio_function(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(8, GPIO.OUT)
    GPIO.setup(10, GPIO.IN)
    assert (GPIO.gpio_function(8), GPIO.gpio_function(10), GPIO.gpio_function(12)) == (GPIO.OUT, GPIO.IN, GPIO.UNKNOWN)


def test_cleanup_releases_outputs_and_resets_mode(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(8, GPIO.OUT)
    GPIO.setup(10, GPIO.IN)
    GPIO.cleanup(8)
    assert fake.of("gpio.setup")[-1] == {"op": "gpio.setup", "pin": 8, "numbering": "board", "mode": "in", "pull": None}
    assert GPIO.gpio_function(8) == GPIO.UNKNOWN and GPIO.getmode() == GPIO.BOARD
    GPIO.cleanup()
    assert GPIO.getmode() is None


def test_pwm(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    p = GPIO.PWM(33, 50)
    p.ChangeDutyCycle(10)  # not started: nothing is sent
    assert fake.of("pwm.set") == []
    p.start(7.5)
    p.ChangeDutyCycle(12.5)
    p.ChangeFrequency(100)
    p.stop()
    sent = [(r["pin"], r["numbering"], r["hz"], r["duty"]) for r in fake.of("pwm.set")]
    assert sent == [(33, "board", 50.0, 0.075), (33, "board", 50.0, 0.125),
                    (33, "board", 100.0, 0.125), (33, "board", 100.0, None)]
    with pytest.raises(ValueError, match="dutycycle must have a value from 0 to 100"):
        p.start(101)
    with pytest.raises(ValueError, match="frequency must be greater than 0"):
        GPIO.PWM(33, 0)


def test_bridge_errors_surface(GPIO, fake):
    from conftest import BridgeError
    fake.on("gpio.setup", lambda r: (_ for _ in ()).throw(BridgeError("ValueError", "pin 99 does not exist")))
    GPIO.setmode(GPIO.BOARD)
    with pytest.raises(ValueError, match="pin 99"):
        GPIO.setup(99, GPIO.OUT)


# ---- HC-SR04 echo window and the edge API

import threading  # noqa: E402
import time  # noqa: E402


def _echo_reply(us, trig=16):
    return lambda r: ({"echo": {"pin": 18, "bcm": 24, "us": us}}
                      if r["pin"] == trig and r["level"] == 0 else {})


@pytest.mark.parametrize("us", [3000, 8000, 20000])
def test_textbook_pulse_width_loop(GPIO, fake, us):
    fake.on("gpio.write", _echo_reply(us))
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(16, GPIO.OUT)
    GPIO.setup(18, GPIO.IN)
    widths = []
    # A busy loop's measurement is only as steady as the scheduler: on a loaded
    # machine one trial can be off, so the pulse must match in some of five.
    for _ in range(5):
        GPIO.output(16, 1)
        time.sleep(0.00001)
        GPIO.output(16, 0)
        start = end = time.perf_counter()
        deadline = start + 2
        while GPIO.input(18) == 0:
            start = time.perf_counter()
            assert start < deadline, "echo never rose"
        while GPIO.input(18) == 1:
            end = time.perf_counter()
            assert end < deadline
        widths.append((end - start) * 1e6)
        if widths[-1] == pytest.approx(us, rel=0.25):
            break
    assert widths[-1] == pytest.approx(us, rel=0.25), widths
    assert fake.of("gpio.read") == []  # the loop never touched the bridge


def test_echo_window_uses_bcm_number_in_bcm_mode(GPIO, fake):
    fake.on("gpio.write", _echo_reply(200000, trig=23))
    GPIO.setmode(GPIO.BCM)
    GPIO.setup(23, GPIO.OUT)
    GPIO.setup(24, GPIO.IN)
    GPIO.output(23, 0)
    time.sleep(0.003)
    assert GPIO.input(24) == 1
    time.sleep(0.25)
    assert GPIO.input(24) == 0
    assert fake.of("gpio.read") == []


def test_no_echo_leaves_input_on_the_bridge(GPIO, fake):
    fake.on("gpio.write", _echo_reply(0))
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(16, GPIO.OUT)
    GPIO.setup(18, GPIO.IN)
    GPIO.output(16, 0)
    assert GPIO.input(18) == 0
    assert len(fake.of("gpio.read")) == 1


def test_add_event_detect_callbacks_and_flag(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(11, GPIO.IN, pull_up_down=GPIO.PUD_UP)
    got = []
    ev = threading.Event()

    def cb(ch):
        got.append(ch)
        ev.set()

    GPIO.add_event_detect(11, GPIO.FALLING, callback=cb, bouncetime=50)
    time.sleep(0.02)
    assert got == [] and not GPIO.event_detected(11)
    fake.levels[("board", 11)] = 0
    assert ev.wait(5)
    assert got == [11]
    assert GPIO.event_detected(11) is True
    assert GPIO.event_detected(11) is False  # cleared by the read
    fake.levels[("board", 11)] = 1  # rising: not wanted
    deadline = time.time() + 2
    while core._detectors[11].last != 1 and time.time() < deadline:
        time.sleep(0.002)  # let the poller see the level before judging
    assert got == [11]
    GPIO.remove_event_detect(11)
    fake.levels[("board", 11)] = 0
    time.sleep(0.05)
    assert got == [11]


def test_add_event_callback_and_both_edges(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(11, GPIO.IN)
    seen = []
    GPIO.add_event_detect(11, GPIO.BOTH)
    GPIO.add_event_callback(11, seen.append)
    for lv in (1, 0):
        fake.levels[("board", 11)] = lv
        deadline = time.time() + 5
        while len(seen) < (2 if lv == 0 else 1) and time.time() < deadline:
            time.sleep(0.002)
    assert seen == [11, 11]


def test_edge_api_errors(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    with pytest.raises(RuntimeError, match="setup"):
        GPIO.add_event_detect(11, GPIO.RISING)
    GPIO.setup(11, GPIO.IN)
    GPIO.setup(12, GPIO.OUT)
    with pytest.raises(RuntimeError, match="as an input"):
        GPIO.add_event_detect(12, GPIO.RISING)
    with pytest.raises(ValueError, match="RISING, FALLING or BOTH"):
        GPIO.add_event_detect(11, 99)
    GPIO.add_event_detect(11, GPIO.RISING)
    with pytest.raises(RuntimeError, match="Conflicting"):
        GPIO.add_event_detect(11, GPIO.RISING)
    with pytest.raises(RuntimeError, match="first before adding"):
        GPIO.add_event_callback(12, print)


def test_wait_for_edge(GPIO, fake):
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(11, GPIO.IN)
    assert GPIO.wait_for_edge(11, GPIO.RISING, timeout=30) is None
    threading.Timer(0.05, lambda: fake.levels.__setitem__(("board", 11), 1)).start()
    assert GPIO.wait_for_edge(11, GPIO.RISING, timeout=5000) == 11


def test_echo_window_raises_both_edges_even_if_shorter_than_a_poll(GPIO, fake):
    fake.on("gpio.write", _echo_reply(300))
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(16, GPIO.OUT)
    GPIO.setup(18, GPIO.IN)
    times = []
    GPIO.add_event_detect(18, GPIO.BOTH, callback=lambda ch: times.append(time.perf_counter()))
    GPIO.output(16, 0)
    deadline = time.time() + 5
    while len(times) < 2 and time.time() < deadline:
        time.sleep(0.001)
    assert len(times) == 2


def test_wait_for_edge_on_echo(GPIO, fake):
    fake.on("gpio.write", _echo_reply(2000))
    GPIO.setmode(GPIO.BOARD)
    GPIO.setup(16, GPIO.OUT)
    GPIO.setup(18, GPIO.IN)
    GPIO.output(16, 0)
    assert GPIO.wait_for_edge(18, GPIO.RISING, timeout=5000) == 18
