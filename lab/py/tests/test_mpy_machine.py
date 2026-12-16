"""Vizio Lab's `machine` (lab/mpy/machine.py) on the real MicroPython unix port,
against the fake bridge over TCP. Skipped when the binary isn't on PATH."""

from __future__ import annotations

from conftest import BridgeError
from mpy_helpers import needs_micropython, run_mpy

pytestmark = needs_micropython


def ok(p):
    assert p.returncode == 0, f"stdout={p.stdout!r} stderr={p.stderr!r}"
    return p.stdout


def test_importing_machine_does_not_touch_the_bridge(fake_tcp):
    out = ok(run_mpy("import machine; print(machine.Pin)", fake_tcp))
    assert "Pin" in out
    assert fake_tcp.requests == []


def test_a_bridge_call_without_an_address_says_how_to_fix_it():
    p = run_mpy("import machine\nmachine.Pin(2, machine.Pin.IN).value()")
    assert p.returncode != 0
    assert "VIZIO_BOARD_TCP" in p.stdout + p.stderr


def test_pin_out_sets_up_then_writes(fake_tcp):
    ok(run_mpy("""
        from machine import Pin
        p = Pin(15, Pin.OUT)
        p.value(1)
        p.toggle()
        print(p.value())
    """, fake_tcp))
    reqs = [r for r in fake_tcp.requests if r["op"].startswith("gpio.")]
    assert reqs[0] == {"op": "gpio.setup", "pin": 15, "numbering": "gp", "mode": "out", "pull": None, "initial": 0}
    assert [(r["op"], r["level"]) for r in reqs[1:]] == [("gpio.write", 1), ("gpio.write", 0)]
    assert all(r["numbering"] == "gp" for r in reqs)


def test_pin_in_with_pull_reads_the_bridge(fake_tcp):
    fake_tcp.levels[("gp", 14)] = 1
    out = ok(run_mpy("""
        from machine import Pin
        b = Pin(14, Pin.IN, Pin.PULL_UP)
        print(b.value(), b())
    """, fake_tcp))
    assert out.split() == ["1", "1"]
    setup = fake_tcp.of("gpio.setup")[0]
    assert (setup["mode"], setup["pull"]) == ("in", "up")


def test_the_led_is_gp25(fake_tcp):
    ok(run_mpy("""
        from machine import Pin
        led = Pin("LED", Pin.OUT)
        led.on()
    """, fake_tcp))
    assert fake_tcp.of("gpio.write")[0]["pin"] == 25


def test_bad_pins_raise_like_the_pico(fake_tcp):
    out = ok(run_mpy("""
        from machine import Pin
        for bad in (30, "X"):
            try:
                Pin(bad)
            except ValueError as e:
                print("ValueError", e)
    """, fake_tcp))
    assert out.count("ValueError") == 2


def test_pin_irq_polls_the_bridge(fake_tcp):
    reads = {"n": 0}

    def read(req):
        reads["n"] += 1
        return {"level": 1 if reads["n"] > 3 else 0}

    fake_tcp.on("gpio.read", read)
    out = ok(run_mpy("""
        import time
        from machine import Pin
        hits = []
        p = Pin(9, Pin.IN, Pin.PULL_DOWN)
        p.irq(lambda pin: hits.append(pin), Pin.IRQ_RISING)
        for _ in range(100):
            if hits:
                break
            time.sleep_ms(10)
        print(len(hits), hits[0] is p)
    """, fake_tcp))
    assert out.split() == ["1", "True"]


def test_pwm_sends_hz_and_duty(fake_tcp):
    out = ok(run_mpy("""
        from machine import Pin, PWM
        pwm = PWM(Pin(16), freq=1000, duty_u16=32768)
        print(pwm.freq(), pwm.duty_u16())
        pwm.duty_ns(250000)
        pwm.deinit()
    """, fake_tcp))
    assert out.split() == ["1000", "32768"]
    sets = fake_tcp.of("pwm.set")
    assert sets[1]["pin"] == 16 and sets[1]["hz"] == 1000 and abs(sets[1]["duty"] - 0.5) < 1e-3
    assert abs(sets[-2]["duty"] - 0.25) < 1e-3
    assert sets[-1]["duty"] is None


def test_i2c_scan_and_register_reads(fake_tcp):
    fake_tcp.on("i2c.scan", lambda r: {"addresses": [60, 104]})
    fake_tcp.on("i2c.read", lambda r: {"bytes": [1, 2, 3][: r["n"]]})
    out = ok(run_mpy("""
        from machine import Pin, I2C
        i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
        print(i2c.scan())
        print(i2c.readfrom_mem(0x68, 0x75, 3))
        buf = bytearray(2)
        i2c.readfrom_into(0x3C, buf)
        print(list(buf))
        i2c.writeto_mem(0x68, 0x6B, b"\\x00")
        print(i2c.writeto(0x3C, b"\\x00\\xaf"))
    """, fake_tcp))
    lines = out.splitlines()
    assert lines[0] == "[60, 104]"
    assert lines[1] == "b'\\x01\\x02\\x03'"
    assert lines[2] == "[1, 2]"
    assert lines[3] == "2"
    scan = fake_tcp.of("i2c.scan")[0]
    assert scan["bus"] == 0 and scan["sda"] == 4 and scan["scl"] == 5
    read = fake_tcp.of("i2c.read")[0]
    assert (read["addr"], read["reg"], read["n"]) == (0x68, 0x75, 3)
    assert fake_tcp.of("i2c.read")[1]["reg"] is None
    w = fake_tcp.of("i2c.write")
    assert w[0]["bytes"] == [0x6B, 0] and w[1]["bytes"] == [0, 0xAF]


def test_i2c_no_device_is_eio_and_bad_pins_are_rejected(fake_tcp):
    def nack(req):
        raise BridgeError("OSError", "[Errno 121] Remote I/O error", 121)

    fake_tcp.on("i2c.write", nack)
    out = ok(run_mpy("""
        from machine import Pin, I2C
        i2c = I2C(1, sda=Pin(6), scl=Pin(7))
        try:
            i2c.writeto(0x10, b"x")
        except OSError as e:
            print("OSError", e.args[0])
        try:
            I2C(0, sda=Pin(6), scl=Pin(7))
        except ValueError as e:
            print("ValueError", e)
        print(I2C(1))
    """, fake_tcp))
    lines = out.splitlines()
    assert lines[0] == "OSError 5"
    assert lines[1].startswith("ValueError")
    assert "scl=7, sda=6" in lines[2]


def test_adc_scales_volts_to_u16(fake_tcp):
    fake_tcp.on("adc.read", lambda r: {"volts": 1.65 if r["pin"] == 26 else 3.3})
    out = ok(run_mpy("""
        from machine import Pin, ADC
        print(ADC(Pin(26)).read_u16(), ADC(1).read_u16(), ADC(0).read_u16())
        print(ADC(ADC.CORE_TEMP).read_u16() > 0)
        try:
            ADC(Pin(2))
        except ValueError as e:
            print("ValueError")
    """, fake_tcp))
    a, b, c = out.splitlines()[0].split()
    assert int(a) == 32768 and int(c) == 32768 and int(b) == 65535
    assert "True" in out and "ValueError" in out
    assert [r["pin"] for r in fake_tcp.of("adc.read")] == [26, 27, 26]


def test_time_pulse_us(fake_tcp):
    fake_tcp.on("gpio.pulse", lambda r: {"us": 1160 if r["pin"] == 3 else 0})
    out = ok(run_mpy("""
        from machine import Pin, time_pulse_us
        print(time_pulse_us(Pin(3, Pin.IN), 1, 30000))
        print(time_pulse_us(Pin(8, Pin.IN), 1))
    """, fake_tcp))
    assert out.split() == ["1160", "-2"]
    req = fake_tcp.of("gpio.pulse")[0]
    assert (req["level"], req["timeoutUs"], req["numbering"]) == (1, 30000, "gp")


def test_uart_write_read_readline(fake_tcp):
    queue = [[0x54, 0x2C, 1], [10, 0x68, 0x69, 10, 0x6F]]
    fake_tcp.on("uart.open", lambda r: {"uart": 7})
    fake_tcp.on("uart.read", lambda r: {"bytes": queue.pop(0) if queue else []})
    out = ok(run_mpy("""
        from machine import Pin, UART
        u = UART(1, baudrate=115200, tx=Pin(4), rx=Pin(5), timeout=200)
        print(u.write(b"hi"))
        print(u.read(3))
        print(u.readline())
        print(u.any())
        print(u.read(10))
        u.deinit()
    """, fake_tcp))
    lines = out.splitlines()
    assert lines[0] == "2"
    assert lines[1] == "b'T,\\x01'"
    assert lines[2] == "b'\\n'"
    assert lines[3] == "4"
    opened = fake_tcp.of("uart.open")[0]
    assert opened == {"op": "uart.open", "port": 1, "baud": 115200, "tx": 4, "rx": 5, "numbering": "gp"}
    assert fake_tcp.of("uart.write")[0] == {"op": "uart.write", "uart": 7, "bytes": [104, 105]}
    assert fake_tcp.of("uart.close")[0]["uart"] == 7


def test_timer_periodic_and_one_shot(fake_tcp):
    out = ok(run_mpy("""
        import time
        from machine import Timer
        n = []
        t = Timer(-1)
        t.init(period=20, mode=Timer.PERIODIC, callback=lambda t: n.append(1))
        time.sleep_ms(250)
        t.deinit()
        count = len(n)
        time.sleep_ms(80)
        print(count >= 5, len(n) == count)
        shots = []
        Timer(mode=Timer.ONE_SHOT, period=30, callback=lambda t: shots.append(1))
        time.sleep_ms(200)
        print(len(shots))
    """, fake_tcp))
    assert out.split() == ["True", "True", "1"]


def test_resets_exit_with_the_supervisors_codes(fake_tcp):
    assert run_mpy("import machine; machine.soft_reset()", fake_tcp).returncode == 70
    assert run_mpy("import machine; machine.reset()", fake_tcp).returncode == 71


def test_small_functions(fake_tcp):
    out = ok(run_mpy("""
        import machine
        print(machine.freq(), len(machine.unique_id()))
        machine.idle()
        machine.lightsleep(5)
    """, fake_tcp))
    assert out.split() == ["150000000", "8"]


def test_a_new_run_floats_what_the_last_one_left_driven(fake_tcp, tmp_path):
    state = tmp_path / "pins"
    ok(run_mpy("""
        from machine import Pin, PWM
        Pin(15, Pin.OUT).value(1)
        PWM(Pin(16), freq=50, duty_u16=100)
    """, fake_tcp, pins_file=state))
    assert sorted(state.read_text().split()) == ["15", "16"]
    before = len(fake_tcp.requests)
    ok(run_mpy("import machine; machine._release_all()", fake_tcp, pins_file=state))
    after = fake_tcp.requests[before:]
    assert {"op": "gpio.setup", "pin": 15, "numbering": "gp", "mode": "in", "pull": None} in after
    assert {"op": "pwm.set", "pin": 16, "numbering": "gp", "hz": 1, "duty": None} in after
    assert state.read_text() == ""


def test_rp2_pio_says_it_is_not_emulated(fake_tcp):
    out = ok(run_mpy("""
        import rp2
        try:
            rp2.StateMachine(0)
        except NotImplementedError as e:
            print(e)
    """, fake_tcp))
    assert "PIO is not emulated by Vizio Lab" in out


def test_neopixel_keeps_the_buffer_and_says_once(fake_tcp):
    out = ok(run_mpy("""
        import neopixel
        from machine import Pin
        np = neopixel.NeoPixel(Pin(2), 4)
        np[1] = (255, 0, 0)
        np.fill((1, 2, 3))
        np[0] = (9, 8, 7)
        np.write()
        np.write()
        print(len(np), np[0], np[3])
    """, fake_tcp))
    assert out.count("does not drive WS2812") == 1
    assert "4 (9, 8, 7) (1, 2, 3)" in out
    assert fake_tcp.requests == []


def test_dht_says_the_lab_has_no_one_wire_timing(fake_tcp):
    out = ok(run_mpy("""
        import dht
        from machine import Pin
        d = dht.DHT22(Pin(2))
        try:
            d.measure()
        except OSError as e:
            print(e)
        print(d.temperature(), d.humidity())
    """, fake_tcp))
    assert "does not drive the DHT22's one-wire timing" in out
    assert "0.0 0.0" in out
    assert fake_tcp.requests == []


def test_vizio_distance_cm(fake_tcp):
    fake_tcp.on("gpio.pulse", lambda r: {"us": 1160})
    out = ok(run_mpy("""
        import vizio
        print(vizio.distance_cm(3, 2))
    """, fake_tcp))
    assert out.split() == ["20.0"]


def test_vizio_imu_accel(fake_tcp):
    fake_tcp.on("i2c.read", lambda r: {"bytes": [0x40, 0x00, 0, 0, 0xC0, 0x00]})
    out = ok(run_mpy("""
        import vizio
        from machine import Pin, I2C
        print(vizio.imu_accel(I2C(0, sda=Pin(4), scl=Pin(5))))
    """, fake_tcp))
    assert out.strip() == "[1.0, 0.0, -1.0]"


def test_polling_measures_an_echo_pulse(fake_tcp):
    # The write that ends Trig answers with the Echo window; reads of that
    # Echo GP then see 1 for `us` microseconds, so a poll loop can time it.
    def write(req):
        if req["pin"] == 16 and req["level"] == 0:
            return {"echo": {"pin": 22, "bcm": None, "gp": 17, "gpio": None, "us": 3000}}

    fake_tcp.on("gpio.write", write)
    fake_tcp.on("gpio.read", lambda r: {"level": 0})
    out = ok(run_mpy("""
        import time
        from machine import Pin
        trig = Pin(16, Pin.OUT)
        echo = Pin(17, Pin.IN)
        trig.value(1)
        trig.value(0)
        while echo.value() == 0:
            pass
        t0 = time.ticks_us()
        while echo.value() == 1:
            pass
        dt = time.ticks_diff(time.ticks_us(), t0)
        print(dt)
    """, fake_tcp))
    dt = int(out.split()[-1])
    assert 2000 <= dt <= 5000
    # Spinning on the window does not hit the bridge once per read.
    assert len(fake_tcp.of("gpio.read")) < 50


def test_vizio_rail_and_battery_prefer_the_boards_rails(fake_tcp):
    fake_tcp.on("power.list", lambda r: {"rails": [
        {"name": "Motor 5 V", "volts": 5.0, "charge": None, "board": False},
        {"name": "Spare", "volts": 7.9, "charge": 80, "board": False},
        {"name": "Buck", "volts": 5.1, "charge": None, "board": True},
        {"name": "Main", "volts": 7.2, "charge": 60, "board": True},
    ]})
    out = ok(run_mpy("""
        import vizio
        print(vizio.rail(), vizio.battery(), vizio.rail("motor"))
    """, fake_tcp))
    assert out.split() == ["5.1", "(7.2,", "60)", "5.0"]


# -- SPI (R209): machine.SPI over the bridge's spi.transfer

def _spi_log(fake_tcp):
    log = []

    def handler(req):
        log.append(req)
        return {} if req.get("read") is False else {"bytes": [(b + 1) & 0xFF for b in req["bytes"]]}

    fake_tcp.on("spi.transfer", handler)
    return log


def test_spi_defaults_and_repr(fake_tcp):
    out = ok(run_mpy("""
        from machine import SPI, Pin
        print(SPI(0))
        print(SPI(1, 2000000, sck=Pin(10), mosi=Pin(11)))
        print(SPI(1))  # rp2's own defaults: SCK GP10, MOSI GP11 (MicroPython v1.29.0 ports/rp2/machine_spi.c)
    """, fake_tcp))
    assert out.splitlines() == [
        "SPI(0, baudrate=1000000, polarity=0, phase=0, bits=8, sck=18, mosi=19)",
        "SPI(1, baudrate=2000000, polarity=0, phase=0, bits=8, sck=10, mosi=11)",
        "SPI(1, baudrate=1000000, polarity=0, phase=0, bits=8, sck=10, mosi=11)",
    ]
    assert fake_tcp.of("spi.transfer") == []


def test_spi_write_sends_bytes_without_asking_for_a_reply(fake_tcp):
    log = _spi_log(fake_tcp)
    ok(run_mpy("""
        from machine import SPI
        SPI(0).write(b"\\x01\\xff")
    """, fake_tcp))
    assert log == [{"op": "spi.transfer", "sck": 18, "mosi": 19, "numbering": "gp", "bytes": [1, 255], "read": False}]


def test_spi_reads_clock_back_what_the_device_answers(fake_tcp):
    _spi_log(fake_tcp)
    out = ok(run_mpy("""
        from machine import SPI
        s = SPI(0)
        print(list(s.read(3, 0x10)))
        b = bytearray(2)
        s.readinto(b, 0x20)
        print(list(b))
        r = bytearray(3)
        s.write_readinto(b"\\x05\\x06\\x07", r)
        print(list(r))
    """, fake_tcp))
    assert out.splitlines() == ["[17, 17, 17]", "[33, 33]", "[6, 7, 8]"]


def test_spi_other_modes_send_nothing_and_read_zeros(fake_tcp):
    log = _spi_log(fake_tcp)
    out = ok(run_mpy("""
        from machine import SPI
        s = SPI(0, polarity=1)
        s.write(b"abc")
        print(list(s.read(2)))
        t = SPI(0, firstbit=SPI.LSB)
        t.write(b"x")
        print(list(t.read(2)))
    """, fake_tcp))
    assert out.splitlines() == ["[0, 0]", "[0, 0]"]
    assert log == []


def test_spi_splits_a_long_transfer_into_bridge_sized_pieces(fake_tcp):
    log = _spi_log(fake_tcp)
    out = ok(run_mpy("""
        from machine import SPI
        s = SPI(0)
        s.write(bytes(20000))
        back = bytearray(17000)
        s.write_readinto(bytes(17000), back)
        print(len(back), back[0], back[-1], sum(back))
    """, fake_tcp))
    writes = [len(r["bytes"]) for r in log if r.get("read") is False]
    reads = [len(r["bytes"]) for r in log if r.get("read") is not False]
    assert writes == [8192, 8192, 3616]
    assert reads == [8192, 8192, 616]
    assert out.split() == ["17000", "1", "1", "17000"]


def test_softspi_needs_both_pins_and_takes_any(fake_tcp):
    log = _spi_log(fake_tcp)
    out = ok(run_mpy("""
        from machine import SoftSPI, Pin
        try:
            SoftSPI(sck=Pin(2))
        except TypeError as e:
            print("TypeError", e)
        SoftSPI(sck=Pin(2), mosi=Pin(3), miso=Pin(4)).write(b"\\x09")
    """, fake_tcp))
    assert "TypeError SoftSPI needs sck and mosi" in out
    assert [(r["sck"], r["mosi"]) for r in log] == [(2, 3)]
