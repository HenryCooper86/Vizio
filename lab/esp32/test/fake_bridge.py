"""Runs one sketch built by the native ESP32 core against a fake board bridge.

    python3 fake_bridge.py <scenario> <program.elf> --board <board id> [--led N]

The fake is lab/py/tests/conftest.py's FakeBridge (the one the Python shims'
tests use), with handlers for what each scenario's parts answer. The program
runs for a few seconds with VIZIO_BOARD_SOCK pointing at the fake, then gets
Ctrl-C (SIGINT). The scenario's checks run on what the program printed and the
bridge requests it made; any failure exits non-zero with the evidence.

Scenarios:
  blink        GPIO<led> toggles at about 1 Hz; Ctrl-C releases the pin.
  sonar        HC-SR04 on Trig 5 / Echo 18: the Trig write's reply carries
               the Echo window (1160 us); an SSD1306 answers at 0x3C on bus 0.
  sonar-pulse  the same, but with no window: pulseIn() asks gpio.pulse.
  wifi         WiFi.status() is WL_NO_SHIELD (255).
  spi-yield    five SPI bytes queued, then `for (;;) yield();` (and spi-spin,
               `for (;;) {}`): all five reach the bridge, once.
  spi          chip select and DC as GPIO, then SPI writes (batched), a read
               that answers the complement of each byte, and mode 3 (nothing sent).
  spi-quiet    a screen filled with SPI.transfer() one byte at a time: the
               first reply says `quiet` (the camera's CS, GPIO6, is high), so
               the other 999 bytes go as one write marked `quiet`; with GPIO6
               low the camera answers the complement, byte by byte (R210).
  api          a button on GPIO4 falling 5 times a second (attachInterrupt),
               LEDC and analogWrite, the ADC at 1.65 V, a FreeRTOS task,
               Preferences, Serial2 (Serial1 on the C3) on a part that answers
               "OK", and one error: pinMode(34, OUTPUT)'s on the ESP32, a
               UART the chip doesn't have on the C3.
"""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
import types

HERE = os.path.dirname(os.path.abspath(__file__))
LAB_PY = os.path.normpath(os.path.join(HERE, "..", "..", "py"))
sys.path.insert(0, os.path.join(LAB_PY, "tests"))
sys.path.insert(0, LAB_PY)

try:
    import pytest  # noqa: F401  (conftest imports it for its fixtures)
except ImportError:
    # Only FakeBridge is used here; the fixtures conftest declares are not.
    stub = types.ModuleType("pytest")

    def fixture(*args, **kwargs):
        if args and callable(args[0]):
            return args[0]
        return lambda f: f

    stub.fixture = fixture
    sys.modules["pytest"] = stub

from conftest import BridgeError, FakeBridge  # noqa: E402

ECHO_US = 1160  # 20.0 cm at 58 us/cm
TRIG, ECHO = 5, 18
OLED = 0x3C


def fail(msg: str, out: str, err: str, fake: FakeBridge) -> None:
    print(f"FAIL: {msg}")
    print("--- stdout\n" + out)
    print("--- stderr\n" + err)
    print("--- bridge requests (last 30)")
    for r in fake.requests[-30:]:
        print("  ", r)
    sys.exit(1)


def install(fake: FakeBridge, scenario: str, board: str, stamps: list) -> None:
    def hello(req):
        return {"board": board, "language": "arduino", "pins": [], "i2c": [{"bus": 0}]}

    def write(req):
        stamps.append((time.monotonic(), req["pin"], req["level"]))
        if scenario == "sonar" and req["pin"] == TRIG and req["level"] == 0:
            return {"echo": {"pin": None, "bcm": None, "gp": None, "gpio": ECHO, "us": ECHO_US}}
        return {}

    def pulse(req):
        if req["pin"] == ECHO and req["level"] == 1:
            return {"us": ECHO_US}
        return {"us": 0}

    def scan(req):
        if req["bus"] != 0:
            raise BridgeError("FileNotFoundError", f"[Errno 2] No such file or directory: '/dev/i2c-{req['bus']}'", 2)
        return {"addresses": [OLED]}

    def i2c(req):
        if req["bus"] != 0:
            raise BridgeError("FileNotFoundError", f"[Errno 2] No such file or directory: '/dev/i2c-{req['bus']}'", 2)
        if req["addr"] != OLED:
            raise BridgeError("OSError", "[Errno 121] Remote I/O error", 121)
        if req["op"] == "i2c.read":
            return {"bytes": [0] * req["n"]}
        return {}

    fake.on("hello", hello)
    fake.on("gpio.write", write)
    fake.on("gpio.pulse", pulse)
    fake.on("i2c.scan", scan)
    fake.on("i2c.write", i2c)
    fake.on("i2c.read", i2c)

    if scenario == "spi-quiet":
        def spi(req):
            levels = {pin: level for _, pin, level in stamps}
            camera = levels.get(6, 1) == 0
            if req.get("quiet") is True and camera:
                raise BridgeError("RuntimeError", "an SPI device answered bytes the code had already read as 0")
            if req.get("read") is False:
                return {}
            if camera:
                return {"bytes": [b ^ 0xFF for b in req["bytes"]], "quiet": False}
            return {"bytes": [0] * len(req["bytes"]), "quiet": True}

        fake.on("spi.transfer", spi)
    elif scenario.startswith("spi"):
        def spi(req):
            if req.get("read") is False:
                return {}
            return {"bytes": [b ^ 0xFF for b in req["bytes"]]}

        fake.on("spi.transfer", spi)

    if scenario == "api":
        t0 = time.monotonic()
        sent = {"ok": False}

        def read(req):
            if req["pin"] == 4:
                # Pressed (low) for the first 50 ms of every 200 ms.
                return {"level": 0 if (time.monotonic() - t0) % 0.2 < 0.05 else 1}
            return {"level": 0}

        def uart_read(req):
            if req["uart"] == 7 and not sent["ok"]:
                sent["ok"] = True
                return {"bytes": [ord("O"), ord("K")]}
            return {"bytes": []}

        fake.on("gpio.read", read)
        fake.on("adc.read", lambda req: {"volts": 1.65})
        fake.on("uart.open", lambda req: {"uart": 7})
        fake.on("uart.read", uart_read)


def run(scenario: str, elf: str, board: str, led: int) -> None:
    fake = FakeBridge()
    stamps: list = []
    install(fake, scenario, board, stamps)
    env = dict(os.environ, VIZIO_BOARD_SOCK=fake.path, HOME=fake.dir)
    seconds = {"blink": 3.8, "sonar": 2.0, "sonar-pulse": 2.0, "wifi": 1.5, "api": 1.6, "spi": 1.5, "spi-quiet": 1.5, "spi-yield": 1.0, "spi-spin": 1.0}[scenario]
    proc = subprocess.Popen([elf], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    chunks = {"out": [], "err": []}

    def pump(stream, key):
        for line in iter(stream.readline, b""):
            chunks[key].append(line.decode(errors="replace"))

    threads = [threading.Thread(target=pump, args=(proc.stdout, "out"), daemon=True),
               threading.Thread(target=pump, args=(proc.stderr, "err"), daemon=True)]
    for t in threads:
        t.start()
    time.sleep(seconds)
    alive = proc.poll() is None
    proc.send_signal(signal.SIGINT)
    try:
        code = proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
        code = proc.wait()
    for t in threads:
        t.join(2)
    out, err = "".join(chunks["out"]), "".join(chunks["err"])
    try:
        if not alive:
            fail(f"the program ended by itself (exit {code}) before Ctrl-C", out, err, fake)
        if code != 130:
            fail(f"Ctrl-C should end the program with 130, got {code}", out, err, fake)
        errors = [l for l in err.splitlines() if l.startswith("E (")]
        if scenario == "api" and board == "esp32-devkitc":
            if len(errors) != 1 or "gpio: GPIO34 can only be input" not in errors[0]:
                fail("pinMode(34, OUTPUT) should log one error: GPIO34 can only be input", out, err, fake)
        elif scenario == "api" and board == "esp32-c3-devkitm-1":
            if len(errors) != 1 or "uart: UART2 doesn't exist on the ESP32-C3" not in errors[0]:
                fail("HardwareSerial(2).begin() should log one error: the C3 has no UART2", out, err, fake)
        elif errors:
            fail("the program logged an error", out, err, fake)
        warns = [l for l in err.splitlines() if l.startswith("W (")]
        if scenario == "spi":
            if len(warns) != 1 or "mode 0, MSB first only" not in warns[0]:
                fail("mode 3 should log one warning: mode 0, MSB first only", out, err, fake)
        elif warns:
            fail("the program logged a warning", out, err, fake)
        check(scenario, out, err, fake, stamps, led, board)
    finally:
        fake.close()
        shutil.rmtree(fake.dir, ignore_errors=True)
    where = os.path.relpath(os.path.dirname(elf), os.path.dirname(os.path.dirname(os.path.dirname(elf))))
    print(f"ok  {scenario:<11} {where}: {summary(scenario, out, stamps, led)}")


def summary(scenario, out, stamps, led):
    if scenario == "blink":
        writes = [s for s in stamps if s[1] == led]
        return f"{len(writes)} writes to GPIO{led}"
    lines = [l for l in out.splitlines() if l.strip()]
    if scenario == "api":
        last = [l for l in lines if l.startswith(("presses:", "ticks:"))][-2:]
        return " | ".join(lines[:3] + last)
    return " | ".join(lines[:3])


def check(scenario, out, err, fake, stamps, led, board):
    if scenario == "blink":
        setups = [r for r in fake.of("gpio.setup") if r["pin"] == led]
        if not setups or setups[0]["mode"] != "out" or setups[0]["numbering"] != "gpio":
            fail(f"expected gpio.setup of GPIO{led} as an output first", out, err, fake)
        if setups[-1]["mode"] != "in" or setups[-1]["pull"] is not None:
            fail(f"Ctrl-C should release GPIO{led} (gpio.setup in, no pull)", out, err, fake)
        writes = [s for s in stamps if s[1] == led]
        if len(writes) < 6:
            fail(f"expected at least 6 writes to GPIO{led} in 3.8 s, saw {len(writes)}", out, err, fake)
        levels = [w[2] for w in writes]
        if any(a == b for a, b in zip(levels, levels[1:])) or levels[0] != 1:
            fail(f"GPIO{led} should go 1, 0, 1, 0...: {levels}", out, err, fake)
        gaps = [b[0] - a[0] for a, b in zip(writes, writes[1:])]
        mean = sum(gaps) / len(gaps)
        # 1 Hz: a toggle every 500 ms.
        if not 0.45 <= mean <= 0.6:
            fail(f"toggles should be 500 ms apart, mean {mean * 1000:.0f} ms", out, err, fake)
        if f"LED_BUILTIN is GPIO{led}" not in out:
            fail("the sketch's banner is missing", out, err, fake)
    elif scenario in ("sonar", "sonar-pulse"):
        if "SSD1306 ready" not in out:
            fail("Adafruit_SSD1306.begin() should find the display at 0x3C", out, err, fake)
        if "distance: 20.0 cm" not in out:
            fail(f"expected 'distance: 20.0 cm' from a {ECHO_US} us echo", out, err, fake)
        if "no echo" in out:
            fail("a reading timed out", out, err, fake)
        sda, scl = (21, 22) if board == "esp32-devkitc" else (8, 9)
        i2c = [r for r in fake.requests if r["op"].startswith("i2c.")]
        if any((r.get("sda"), r.get("scl"), r.get("numbering")) != (sda, scl, "gpio") for r in i2c):
            fail(f"every i2c request should name Wire's pins (SDA {sda}, SCL {scl}, gpio numbering)", out, err, fake)
        oled = [r for r in fake.of("i2c.write") if r["addr"] == OLED and r["bus"] == 0]
        data = [r for r in oled if r["bytes"][:1] == [0x40]]
        if len(oled) < 10 or not data:
            fail("expected SSD1306 commands and a framebuffer over i2c.write", out, err, fake)
        pulses = fake.of("gpio.pulse")
        if scenario == "sonar" and pulses:
            fail("with the Echo window, pulseIn() shouldn't ask gpio.pulse", out, err, fake)
        if scenario == "sonar-pulse" and not pulses:
            fail("without a window, pulseIn() should ask gpio.pulse", out, err, fake)
        if scenario == "sonar-pulse" and pulses[0] != {"op": "gpio.pulse", "pin": ECHO, "numbering": "gpio",
                                                      "level": 1, "timeoutUs": 30000}:
            fail(f"unexpected gpio.pulse request {pulses[0]}", out, err, fake)
    elif scenario == "api":
        for want in ("adc: raw=2048 mv=1650", "task: 42", "boots: 1", "map: 127, constrain: 255, min: 3",
                     "modem: O", "modem: K"):
            if want not in out:
                fail(f"expected '{want}'", out, err, fake)
        c3 = board == "esp32-c3-devkitm-1"
        chip = "ESP32-D0WD-V3" if board == "esp32-devkitc" else "ESP32-C3" if c3 else "ESP32-S3"
        if f"chip: {chip}, {1 if c3 else 2} cores" not in out:
            fail(f"ESP.getChipModel() should be {chip}", out, err, fake)
        # The C3's pins for the sketch (api.ino): its LED and motor on GPIO3 and GPIO2, the part on Serial1.
        led_pin, motor_pin = (3, 2) if c3 else (13, 12)
        port, rx, tx = (1, 6, 7) if c3 else (2, 16, 17)
        if "hidden at the default" in err:
            fail("ESP_LOGI should print nothing at the default Core Debug Level", out, err, fake)
        ticks = [int(l.split(":")[1]) for l in out.splitlines() if l.startswith("ticks:")]
        # A 100 ms alarm for about 1.5 s, read every 300 ms.
        if not ticks or not 8 <= ticks[-1] <= 17:
            fail(f"the 100 ms timer alarm should have fired about 10-15 times: {ticks}", out, err, fake)
        counts = [int(l.split(":")[1]) for l in out.splitlines() if l.startswith("presses:")]
        if not counts or counts[-1] < 3:
            fail(f"the FALLING interrupt should have fired at least 3 times: {counts}", out, err, fake)
        setup4 = [r for r in fake.of("gpio.setup") if r["pin"] == 4]
        if not setup4 or setup4[0]["pull"] != "up" or setup4[0]["mode"] != "in":
            fail("INPUT_PULLUP should set GPIO4 up as an input with pull up", out, err, fake)
        pwm = fake.of("pwm.set")

        def has(pin, hz, duty):
            return any(r["pin"] == pin and r["hz"] == hz and r["duty"] == duty for r in pwm)

        if not has(led_pin, 5000, 0.5):
            fail(f"ledcWrite({led_pin}, 128) at 8 bits should be duty 0.5 at 5000 Hz", out, err, fake)
        if not has(motor_pin, 1000, 1):
            fail(f"analogWrite({motor_pin}, 255) should be fully on at 1000 Hz", out, err, fake)
        if not has(led_pin, 5000, None) or not has(motor_pin, 1000, None):
            fail(f"Ctrl-C should stop the PWM on GPIO{motor_pin} and GPIO{led_pin}", out, err, fake)
        opens = fake.of("uart.open")
        if opens != [{"op": "uart.open", "port": port, "baud": 9600, "tx": tx, "rx": rx, "numbering": "gpio"}]:
            fail(f"unexpected uart.open {opens}", out, err, fake)
        if [r["bytes"] for r in fake.of("uart.write")] != [[65, 84]]:
            fail("Serial2.print(\"AT\") should be one uart.write", out, err, fake)
        if [r["uart"] for r in fake.of("uart.close")] != [7]:
            fail("Ctrl-C should close the UART", out, err, fake)
        if [r["pin"] for r in fake.of("adc.read")] != [36 if board == "esp32-devkitc" else 0 if c3 else 1] * 2:
            fail("analogRead(A0) should read GPIO36 (ESP32), GPIO1 (ESP32-S3) or GPIO0 (ESP32-C3)", out, err, fake)
    elif scenario == "spi":
        sck, mosi = {"esp32-devkitc": (18, 23), "esp32-s3-devkitc-1": (12, 11), "esp32-c3-devkitm-1": (4, 6)}[board]
        seq = []
        for r in fake.requests:
            if r["op"] == "gpio.write" and r["pin"] in (4, 5):
                seq.append(("gpio", r["pin"], r["level"]))
            elif r["op"] == "spi.transfer":
                if (r["sck"], r["mosi"], r["numbering"]) != (sck, mosi, "gpio"):
                    fail(f"spi.transfer should name SCK {sck} and MOSI {mosi}: {r}", out, err, fake)
                seq.append(("spi", tuple(r["bytes"]), r.get("read", True)))
        want = [("gpio", 4, 0), ("gpio", 5, 0), ("spi", (0x15, 0x12, 0x34), False), ("gpio", 5, 1),
                ("spi", (0xF8, 0x00, 0x07, 0xE0, 1, 2, 1, 2, 1, 2), False), ("spi", (0x7F,), True),
                ("spi", (1, 2, 3), True), ("gpio", 4, 1)]
        if seq != want:
            fail(f"GPIO and SPI should reach the bridge in order, batched: {seq}", out, err, fake)
        if "spi: 128 254 253 252 0" not in out:
            fail("the answers should be 128, 254 253 252 and, in mode 3, 0", out, err, fake)
    elif scenario == "spi-quiet":
        got = [(r["bytes"], r.get("read", True), r.get("quiet", False)) for r in fake.of("spi.transfer")]
        want = [([0], True, False), ([i & 0xFF for i in range(1, 1000)], False, True), ([0x10], True, False), ([0x20], True, False)]
        if got != want:
            fail(f"one asked byte, then 999 as one quiet write, then the camera's two asked one by one: {[(len(b), r, q) for b, r, q in got]}", out, err, fake)
        if "spi-quiet: 0 239 223" not in out:
            fail("the screen's bytes should read 0 and the camera's 239 and 223", out, err, fake)
    elif scenario in ("spi-yield", "spi-spin"):
        got = [bytes(r["bytes"]) for r in fake.of("spi.transfer")]
        if got != [bytes([1, 2, 3, 4, 5])]:
            fail(f"the five queued SPI bytes should reach the bridge once while the sketch only yields or spins: {got}", out, err, fake)
    elif scenario == "wifi":
        if "WiFi.status(): 255" not in out or "WL_NO_SHIELD" not in out:
            fail("WiFi.status() should be WL_NO_SHIELD (255)", out, err, fake)
        if "localIP: 0.0.0.0" not in out:
            fail("WiFi.localIP() should be 0.0.0.0", out, err, fake)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario", choices=["blink", "sonar", "sonar-pulse", "wifi", "api", "spi", "spi-quiet", "spi-yield", "spi-spin"])
    ap.add_argument("elf")
    ap.add_argument("--board", required=True)
    ap.add_argument("--led", type=int, default=2)
    a = ap.parse_args()
    run(a.scenario, a.elf, a.board, a.led)


if __name__ == "__main__":
    main()
