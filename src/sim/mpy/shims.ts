// The Python side of the real MicroPython's simulated board: `machine` and
// `vizio` as .py sources written into /lib (on sys.path), plus the startup
// snippet that makes `time.sleep` advance the board's clock. MicroPython has
// no `types.ModuleType`, so shim modules are files, not objects.
//
// API shapes follow the rp2 port's quick reference,
// https://docs.micropython.org/en/latest/rp2/quickref.html, and the machine
// module's docs, https://docs.micropython.org/en/latest/library/machine.html:
// Pin(id, mode, pull, *, value) with IN/OUT/OPEN_DRAIN and PULL_UP/PULL_DOWN;
// PWM(dest, *, freq, duty_u16, duty_ns); I2C(id, *, scl, sda, freq);
// time_pulse_us(pin, pulse_level, timeout_us=1000000) answering -2 when no
// pulse starts in time; ADC(pin).read_u16(). The rp2 port's default I2C pins
// are GP4/GP5 for I2C(0) and GP6/GP7 for I2C(1) (its mpconfigport.h). Only
// what the wired devices answer to is here; anything else raises the error a
// missing name raises.

/** /lib/machine.py */
export const MACHINE_PY = `# machine for Vizio's simulated Pico 2: Pin, PWM, I2C, ADC and time_pulse_us
# over the board model (the vizio_board module). API shapes follow
# https://docs.micropython.org/en/latest/rp2/quickref.html
import vizio_board as _b

_IN = 0
_OUT = 1
_OPEN_DRAIN = 2
_PULL_UP = 1
_PULL_DOWN = 2
_UNSET = -1

# One state per GP, shared by every Pin object on it: [mode, pull, latch]
_pins = {}


def _state(n):
    s = _pins.get(n)
    if s is None:
        s = [_IN, None, 0]
        _pins[n] = s
    return s


def _pull_name(pull):
    if pull == _PULL_UP:
        return "up"
    if pull == _PULL_DOWN:
        return "down"
    return None


def _gp_of(pin):
    if isinstance(pin, Pin):
        return pin._id
    return Pin(pin)._id


class Pin:
    IN = _IN
    OUT = _OUT
    OPEN_DRAIN = _OPEN_DRAIN
    PULL_UP = _PULL_UP
    PULL_DOWN = _PULL_DOWN

    def __init__(self, id, mode=_UNSET, pull=_UNSET, *, value=None):
        if isinstance(id, str):
            name = id.upper()
            if name == "LED":
                id = 25  # the Pico 2's on-board LED is on GP25
            elif name.startswith("GPIO") and name[4:].isdigit():
                id = int(name[4:])
            elif name.startswith("GP") and name[2:].isdigit():
                id = int(name[2:])
            else:
                raise ValueError("unknown named pin")
        if not isinstance(id, int) or id < 0 or id > 29:
            raise ValueError("invalid pin")
        self._id = id
        self.init(mode, pull, value=value)

    def init(self, mode=_UNSET, pull=_UNSET, *, value=None):
        s = _state(self._id)
        if value is not None:
            s[2] = 1 if value else 0
        if mode != _UNSET and mode is not None:
            s[0] = mode
            s[1] = None if pull == _UNSET else pull
            if mode == _OUT:
                _b.write_level(self._id, s[2])
            elif mode == _OPEN_DRAIN:
                if s[2]:
                    _b.write_float(self._id)
                else:
                    _b.write_level(self._id, 0)
            else:
                _b.write_float(self._id)
        elif pull != _UNSET:
            s[1] = pull
        elif value is not None and s[0] == _OUT:
            _b.write_level(self._id, s[2])

    def value(self, x=None):
        s = _state(self._id)
        if x is None:
            if s[0] == _OUT:
                return s[2]
            return _b.read(self._id, _pull_name(s[1]))
        s[2] = 1 if x else 0
        if s[0] == _OUT:
            _b.write_level(self._id, s[2])
        elif s[0] == _OPEN_DRAIN:
            if s[2]:
                _b.write_float(self._id)
            else:
                _b.write_level(self._id, 0)

    def __call__(self, x=None):
        return self.value(x)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)

    def high(self):
        self.value(1)

    def low(self):
        self.value(0)

    def toggle(self):
        self.value(0 if self.value() else 1)

    def __repr__(self):
        s = _state(self._id)
        mode = {_IN: "IN", _OUT: "OUT", _OPEN_DRAIN: "OPEN_DRAIN"}.get(s[0], "ALT")
        pull = {_PULL_UP: ", pull=PULL_UP", _PULL_DOWN: ", pull=PULL_DOWN"}.get(s[1], "")
        return "Pin(GPIO%d, mode=%s%s)" % (self._id, mode, pull)


class PWM:
    def __init__(self, dest, *, freq=None, duty_u16=None, duty_ns=None, invert=False):
        self._gp = _gp_of(dest)
        self._freq = 0
        self._duty = 0.0
        self.init(freq=freq, duty_u16=duty_u16, duty_ns=duty_ns)

    def init(self, *, freq=None, duty_u16=None, duty_ns=None, invert=False):
        if freq is not None:
            self.freq(freq)
        if duty_u16 is not None:
            self.duty_u16(duty_u16)
        if duty_ns is not None:
            self.duty_ns(duty_ns)

    def _push(self):
        if self._freq > 0:
            _b.write_pwm(self._gp, self._freq, self._duty)

    def freq(self, value=None):
        if value is None:
            return self._freq
        if value <= 0:
            raise ValueError("freq too small")
        self._freq = int(value)
        self._push()

    def duty_u16(self, value=None):
        if value is None:
            return int(self._duty * 65535 + 0.5)
        self._duty = min(max(int(value), 0), 65535) / 65535
        self._push()

    def duty_ns(self, value=None):
        if value is None:
            return int(self._duty * 1000000000 / self._freq + 0.5) if self._freq else 0
        self._duty = min(max(value * self._freq / 1000000000, 0), 1)
        self._push()

    def deinit(self):
        self._freq = 0
        self._duty = 0.0
        _b.write_float(self._gp)

    def __repr__(self):
        return "<PWM GPIO%d freq=%d duty_u16=%d>" % (self._gp, self._freq, self.duty_u16())


def _nack():
    # rp2: a device that doesn't acknowledge raises OSError(EIO)
    return OSError(5)


class I2C:
    def __init__(self, id=0, *, scl=None, sda=None, freq=400000, timeout=50000):
        if id not in (0, 1):
            raise ValueError("I2C(%s) doesn't exist" % (id,))
        # default pins (rp2 port): I2C(0) SDA GP4, SCL GP5; I2C(1) SDA GP6, SCL GP7
        self._sda = (4 if id == 0 else 6) if sda is None else _gp_of(sda)
        self._scl = (5 if id == 0 else 7) if scl is None else _gp_of(scl)
        # each controller has its own pins: I2C0 SDA on GP0, 4, 8, ... and SCL one above
        if self._sda % 4 != id * 2:
            raise ValueError("bad SDA pin")
        if self._scl % 4 != id * 2 + 1:
            raise ValueError("bad SCL pin")
        self._id = id
        self._freq = freq

    def __repr__(self):
        return "I2C(%d, freq=%d, scl=%d, sda=%d)" % (self._id, self._freq, self._scl, self._sda)

    def scan(self):
        return [int(a) for a in _b.i2c_scan(self._sda, self._scl)]

    def _read(self, addr, reg, n):
        r = _b.i2c_read(self._sda, self._scl, addr, reg, n)
        if r is None:
            raise _nack()
        return bytes([int(x) for x in r])

    def _write(self, addr, reg, buf):
        if _b.i2c_write(self._sda, self._scl, addr, reg, [int(x) for x in bytes(buf)]) is None:
            raise _nack()

    def readfrom(self, addr, nbytes, stop=True):
        return self._read(addr, None, nbytes)

    def readfrom_into(self, addr, buf, stop=True):
        data = self._read(addr, None, len(buf))
        for i in range(len(buf)):
            buf[i] = data[i]

    def readfrom_mem(self, addr, memaddr, nbytes, *, addrsize=8):
        return self._read(addr, memaddr, nbytes)

    def readfrom_mem_into(self, addr, memaddr, buf, *, addrsize=8):
        data = self._read(addr, memaddr, len(buf))
        for i in range(len(buf)):
            buf[i] = data[i]

    def writeto(self, addr, buf, stop=True):
        self._write(addr, None, buf)
        return len(buf)

    def writeto_mem(self, addr, memaddr, buf, *, addrsize=8):
        self._write(addr, memaddr, buf)


class ADC:
    CORE_TEMP = 4

    def __init__(self, pin):
        gp = pin._id if isinstance(pin, Pin) else pin
        if isinstance(gp, int) and 0 <= gp <= 3 and not isinstance(pin, Pin):
            gp += 26  # an ADC channel number: channel 0 is GP26
        if not isinstance(gp, int) or gp < 26 or gp > 29:
            raise ValueError("Pin doesn't have ADC capabilities")
        self._gp = gp

    def read_u16(self):
        # 0..3.3 V (the ADC's reference) scaled to 0..65535
        v = _b.read_analog(self._gp)
        return int(min(max(v, 0), 3.3) / 3.3 * 65535 + 0.5)


def time_pulse_us(pin, pulse_level, timeout_us=1000000):
    us = _b.pulse_in(_gp_of(pin), pulse_level, timeout_us)
    return int(us) if us > 0 else -2
`;

/** /lib/vizio.py: Vizio's helper functions, real MicroPython over `machine`. */
export const VIZIO_PY = `# Vizio's helper functions for the wired devices. Real MicroPython over the
# machine module: on a real Pico 2 they talk to the parts themselves. In
# Vizio's console, the simulated display and LiDAR take their text and
# records through vizio_board.
import time
import struct
from machine import Pin, I2C, time_pulse_us

try:
    import vizio_board as _sim
except ImportError:
    _sim = None


def distance_cm(trig, echo):
    # HC-SR04: a 10 us pulse on Trig, then the Echo pulse's width / 58 is the distance in cm
    if not isinstance(trig, Pin):
        trig = Pin(trig)
    if not isinstance(echo, Pin):
        echo = Pin(echo)
    trig.init(Pin.OUT)
    echo.init(Pin.IN)
    trig.low()
    time.sleep_us(2)
    trig.high()
    time.sleep_us(10)
    trig.low()
    us = time_pulse_us(echo, 1, 30000)
    if us <= 0:
        return None
    return round(us / 58, 1)


def _imu_read(i2c, reg, scale, digits):
    # MPU-6050 at 0x68: wake it (PWR_MGMT_1 = 0), then read three big-endian 16-bit values
    i2c.writeto_mem(0x68, 0x6B, b"\\x00")
    x, y, z = struct.unpack(">hhh", i2c.readfrom_mem(0x68, reg, 6))
    return [round(x / scale, digits), round(y / scale, digits), round(z / scale, digits)]


def imu_accel(i2c):
    # ACCEL_XOUT_H.. (0x3B); at +/-2 g, 16384 counts is 1 g
    return _imu_read(i2c, 0x3B, 16384, 3)


def imu_gyro(i2c):
    # GYRO_XOUT_H.. (0x43); at +/-250 deg/s, 131 counts is 1 deg/s
    return _imu_read(i2c, 0x43, 131, 2)


def lidar_points(uart_rx_gp, n=12):
    # LD19: [angle in degrees, distance in mm] for the next n points it sends
    if _sim is not None:
        return [[round(float(r[0]), 1), int(r[1])] for r in _sim.uart_records(uart_rx_gp, n)]
    from machine import UART
    # Pico UART RX pins: UART0 on GP1, 13, 17; UART1 on GP5, 9
    uart_id = 0 if uart_rx_gp in (1, 13, 17) else 1
    uart = UART(uart_id, baudrate=230400, rx=Pin(uart_rx_gp))
    points = []
    skipped = 0
    while len(points) < n and skipped < 2000:
        # 47-byte frames: 0x54 header, 0x2C length, then 12 points
        b = uart.read(1)
        if not b or b[0] != 0x54:
            skipped += 1
            continue
        b = uart.read(1)
        if not b or b[0] != 0x2C:
            skipped += 1
            continue
        rest = uart.read(45)
        if rest is None or len(rest) < 45:
            skipped += 1
            continue
        frame = b"\\x54\\x2c" + rest
        start = (frame[4] | frame[5] << 8) / 100
        end = (frame[42] | frame[43] << 8) / 100
        if end < start:
            end += 360
        step = (end - start) / 11
        for i in range(12):
            mm = frame[6 + i * 3] | frame[7 + i * 3] << 8
            points.append([round((start + step * i) % 360, 1), mm])
    return points[:n]


def oled_text(i2c, *lines):
    # SSD1306 at 0x3C: up to 4 lines of 16 characters
    lines = [str(t) for t in lines[:4]]
    if _sim is not None:
        i2c.writeto(0x3C, b"\\x00\\xaf")  # display on; a missing display raises OSError
        _sim.oled_text(0x3C, lines)
        return
    import ssd1306  # from the MicroPython drivers: copy ssd1306.py to the board
    oled = ssd1306.SSD1306_I2C(128, 64, i2c)
    oled.fill(0)
    for row, text in enumerate(lines):
        oled.text(text, 0, row * 16)
    oled.show()
`;

/**
 * /lib/_vizio_time.py, imported once after load: time.sleep, sleep_ms and
 * sleep_us wait through vizio_board.sleep, which advances the board's clock
 * in step with the wall clock (and lets the worker post visuals during a
 * long sleep). A module of its own, so its names stay out of __main__.
 */
export const VIZIO_TIME_PY = `import time
import vizio_board


def _sleeper(scale):
    def sleep(n):
        vizio_board.sleep(n * scale)
    return sleep


time.sleep = _sleeper(1000)
time.sleep_ms = _sleeper(1)
time.sleep_us = _sleeper(0.001)
`;

/** Run in __main__ once after load. */
export const STARTUP_PY = "import _vizio_time\ndel _vizio_time\n";

export const SHIM_FILES: Readonly<Record<string, string>> = Object.freeze({
  "/lib/machine.py": MACHINE_PY,
  "/lib/vizio.py": VIZIO_PY,
  "/lib/_vizio_time.py": VIZIO_TIME_PY,
});
