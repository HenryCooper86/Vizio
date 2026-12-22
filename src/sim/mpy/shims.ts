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

import { nmeaPython } from "../devices/nmeaMath";
import { alphaPython, digits8Python, epaperPython, lcdPython, matrixPython, tm1637Python } from "../devices/displayPython";
import { servoDriverPython } from "../devices/pca9685Math";
import { VL53L0X_ADDRESS, rangePython } from "../devices/vl53l0xMath";
import { OLED_ADDRESS } from "../sketchText";
import { luxPython } from "../devices/bh1750Math";
import { arducamPython } from "../devices/arducamCode";
import { ARDUCAM_NOTES } from "../../i18n/arducam";
import { orientationPython } from "../devices/bno085Math";
import { rtcSetPython, rtcTimePython } from "../devices/ds3231Math";

/** `servo_driver(i2c, channel, angle)` in vizio.py: the scripted helpers' body (one copy, pca9685Math.ts), taking the I2C as the other I2C helpers do. */
export const SERVO_DRIVER_PY = [
  "def servo_driver(i2c, channel, angle, addr=0x40):",
  "    # a servo on output `channel` of the PCA9685 at `addr` to `angle` degrees: 50 Hz, then the channel's ON/OFF counts",
  ...servoDriverPython("machine", "    ", true, "addr"),
].join("\n");

/** `lcd_text(i2c, *lines)` in vizio.py: real bytes to the backpack, so it runs on a Pico 2 as it is (one copy, displayPython.ts). */
export const LCD_TEXT_PY = [
  "def lcd_text(i2c, *lines, addr=0x27):",
  "    # 16x2 character LCD on an I2C backpack (PCF8574, at 0x27 as shipped): up to 2 lines of 16 characters",
  "    lines = [str(t) for t in lines[:2]]",
  ...lcdPython("machine", "    ", "addr"),
].join("\n");

/** `matrix_rows(din, cs, clk, rows)` in vizio.py: the MAX7219's packets shifted out of three pins. */
export const MATRIX_ROWS_PY = [
  "def matrix_rows(din, cs, clk, rows):",
  "    # MAX7219 8x8 matrix on three Pins: rows is 8 numbers from 0 to 255, top row first, the left LED is the highest bit",
  "    for pin in (din, cs, clk):",
  "        pin.init(Pin.OUT)",
  ...matrixPython("    "),
].join("\n");

/** `tm1637_text(clk, dio, text)` in vizio.py: the TM1637's frames clocked out of two pins (one copy, displayPython.ts). */
export const TM1637_TEXT_PY = [
  "def tm1637_text(clk, dio, text):",
  "    # TM1637 4-digit display on two Pins: up to 4 characters, a . lights the point of the one before it",
  "    for pin in (clk, dio):",
  "        pin.init(Pin.OUT)",
  ...tm1637Python("    "),
].join("\n");

/** `digits_text(din, cs, clk, text)` in vizio.py: the MAX7219 8-digit module in Code B, three Pins. */
export const DIGITS_TEXT_PY = [
  "def digits_text(din, cs, clk, text):",
  "    # MAX7219 8-digit module on three Pins: up to 8 characters from 0-9 - E H L P and a space, a . lights the point of the one before it",
  "    for pin in (din, cs, clk):",
  "        pin.init(Pin.OUT)",
  ...digits8Python("    "),
].join("\n");

/** `alpha_text(i2c, text)` in vizio.py: Adafruit's quad alphanumeric backpack (HT16K33 at 0x70) over the I2C. */
export const ALPHA_TEXT_PY = [
  "def alpha_text(i2c, text, addr=0x70):",
  "    # Adafruit's quad alphanumeric backpack (HT16K33, at 0x70 as shipped): up to 4 characters, a . lights the point of the one before it",
  ...alphaPython("machine", "    ", "addr"),
].join("\n");

/** `epaper_show(din, clk, cs, dc, rst, busy, pattern)` in vizio.py: the 2.13 inch e-paper's whole update clocked out of six Pins, waiting on BUSY. */
export const EPAPER_SHOW_PY = [
  "def epaper_show(din, clk, cs, dc, rst, busy, pattern='stripes'):",
  "    # 2.13 inch e-paper: pattern is 'white', 'black', 'stripes' or 'box'; the picture changes only when the refresh ends, about 2 seconds",
  "    for pin in (din, clk, cs, dc, rst):",
  "        pin.init(Pin.OUT)",
  "    busy.init(Pin.IN)",
  ...epaperPython("    "),
].join("\n");

/**
 * `camera_capture(spi, cs, i2c)` in vizio.py: the Arducam Mini 2MP Plus's picture as JPEG bytes over the SPI, its CS Pin and the I2C
 * (one copy, arducamCode.ts, the same functions the starter program prints, nested so they take the three objects).
 */
export const CAMERA_CAPTURE_PY = [
  "def camera_capture(spi, cs, i2c):",
  "    # Arducam Mini 2MP Plus: the picture as JPEG bytes; raises OSError when the wiring does not answer",
  "    cs.init(Pin.OUT, value=1)",
  "    def camera_xfer(out):",
  "        back = bytearray(len(out))",
  "        cs.value(0)",
  "        spi.write_readinto(bytes(out), back)",
  "        cs.value(1)",
  "        return back",
  "    def camera_i2c_write(data):",
  "        i2c.writeto(CAMERA_I2C, bytes(data))",
  "    def camera_i2c_read(n):",
  "        return i2c.readfrom(CAMERA_I2C, n)",
  ...arducamPython(ARDUCAM_NOTES.en, "picture")
    .filter((l) => !l.startsWith("CAMERA_I2C"))
    .map((l) => (l ? "    " + l : l)),
  "    return picture()",
].join("\n");

/** `range_mm(i2c)` in vizio.py: the VL53L0X's single-shot range (one copy, vl53l0xMath.ts), taking the I2C as the other I2C helpers do. */
export const RANGE_MM_PY = [
  "def range_mm(i2c):",
  "    # VL53L0X at 0x29: start one measurement, wait for it, read the distance in mm (a real sensor needs its library's start-up first)",
  ...rangePython("machine", "    "),
].join("\n");

/** `lux(i2c)` in vizio.py: the BH1750's continuous H-resolution reading in lux (one copy, bh1750Math.ts), taking the I2C as the other I2C helpers do. */
export const LUX_PY = [
  "def lux(i2c):",
  "    # BH1750 at 0x23 (0x5C with ADDR at 0.7 x VCC or more): start a continuous measurement, wait for the first result, read it in lux",
  ...luxPython("machine", "    "),
].join("\n");

/** `orientation(i2c)` in vizio.py: the BNO085's (yaw, pitch, roll) in degrees from its rotation vector (one copy, bno085Math.ts), taking the I2C as the other I2C helpers do. */
export const ORIENTATION_PY = [
  "def orientation(i2c):",
  "    # BNO085 at 0x4A (0x4B with DI high): switch the rotation vector on, read its packet, turn the quaternion into (yaw, pitch, roll) in degrees",
  ...orientationPython("machine", "    "),
].join("\n");

/** `rtc_time(i2c)` and `rtc_set(i2c, ...)` in vizio.py: the DS3231's clock (one copy, ds3231Math.ts), taking the I2C as the other I2C helpers do. */
export const RTC_PY = [
  "def rtc_time(i2c):",
  "    # DS3231 at 0x68: read registers 00h-06h (all BCD) and make 'YYYY-MM-DD HH:MM:SS' of them",
  ...rtcTimePython("machine", "    "),
  "",
  "",
  "def rtc_set(i2c, year, month, day, hour, minute, second):",
  "    # DS3231 at 0x68: write registers 00h-06h in one go, 24-hour mode; the weekday is worked out from the date",
  ...rtcSetPython("machine", "    "),
].join("\n");

/** `nmea_position(line)` and the `gps` object in vizio.py (the NMEA arithmetic is nmeaMath.ts's `nmeaPython`). */
export const GPS_PY = [
  ...nmeaPython(""),
  "",
  "",
  "class _Gps:",
  "    # A NEO-6M: NMEA sentences, one line each, on its TxD at 9600 baud, once a second.",
  "    def __init__(self):",
  "        self._uart = None",
  "        self._pending = b''",
  "",
  "    def use(self, uart):",
  "        self._uart = uart",
  "",
  "    def _port(self):",
  "        if self._uart is None:",
  "            self._uart = UART(0, 9600)",
  "        return self._uart",
  "",
  "    def sentence(self, timeout_ms=2500):",
  "        # the next complete line the module sent, as text; OSError when nothing arrives in time",
  "        u = self._port()",
  "        waited = 0",
  "        while True:",
  "            got = u.read()",
  "            if got:",
  "                self._pending += got",
  "            i = self._pending.find(b'\\n')",
  "            if i >= 0:",
  "                line = self._pending[:i].decode().strip()",
  "                self._pending = self._pending[i + 1:]",
  "                if line:",
  "                    return line",
  "                continue",
  "            if waited >= timeout_ms:",
  "                raise OSError('The GPS sent nothing. Check its TxD wire.')",
  "            time.sleep_ms(50)",
  "            waited += 50",
  "",
  "    def position(self):",
  "        # (latitude, longitude) in degrees from the first GGA or RMC sentence, or None when it says there is no fix",
  "        for _ in range(6):",
  "            line = self.sentence()",
  "            if line[3:6] in ('GGA', 'RMC'):",
  "                return nmea_position(line)",
  "        return None",
  "",
  "",
  "gps = _Gps()",
].join("\n");

/** /lib/dht.py: MicroPython's dht module over the board model; measure() asks the DHT22 wired to the pin. */
export const DHT_PY = `# dht for Vizio's simulated Pico 2: DHT22(pin) .measure() .temperature() .humidity(),
# as MicroPython's own dht module. The sensor's microsecond timing cannot be
# modelled, so measure() asks the DHT22 wired to the pin through the
# vizio_board module; a read sooner than 2 s after the last gets the last values.
import vizio_board as _b
from machine import _gp_of


class DHT22:
    def __init__(self, pin):
        self._gp = _gp_of(pin)
        self._t = 0.0
        self._h = 0.0

    def measure(self):
        r = _b.dht_read(self._gp)
        if r is None:
            raise OSError(110)  # ETIMEDOUT: nothing answered
        if len(r) != 2:
            raise Exception("checksum error")
        self._t = float(r[0])
        self._h = float(r[1])

    def temperature(self):
        return self._t

    def humidity(self):
        return self._h
`;

/**
 * /lib/ssd1306.py and /lib/sh1106.py: the calls of MicroPython's ssd1306 driver
 * and of Robert Hammelrath's sh1106 driver that the starter program makes
 * (R192, R197), so it runs here as the maker would run it with the driver
 * copied to the board. The panel's pixels can't be modelled, so show() hands
 * the text to the display through the vizio_board module, a line for each 16
 * pixels down and a character for each 8 across, as the console's oled_text
 * does; a screen holds width / 8 characters on height / 16 rows.
 */
const oledShim = (module: string, header: string, cls: string, init: string) => `# ${module} for Vizio's simulated Pico 2: ${header}
# with fill(), text(), show() and poweroff()/poweron(), as the maker's driver.
import vizio_board as _b


class ${cls}:
    def __init__(self, ${init}):
        self.width = width
        self.height = height
        self.i2c = i2c
        self.addr = addr
        if addr not in i2c.scan():
            raise OSError(19)  # ENODEV: nothing answered
        self._rows = {}

    def fill(self, c):
        self._rows = {}

    def text(self, s, x, y, c=1):
        row = y // 16
        line = self._rows.get(row, "")
        col = x // 8
        line = (line + " " * col)[:col] + str(s)
        self._rows[row] = line[: self.width // 8]

    def show(self):
        rows = [self._rows.get(r, "") for r in range(self.height // 16)]
        while rows and rows[-1] == "":
            rows.pop()
        _b.oled_text(self.addr, rows)

    def poweroff(self):
        _b.oled_text(self.addr, [])

    def poweron(self):
        self.show()
`;

export const SSD1306_PY = oledShim(
  "ssd1306",
  "SSD1306_I2C(width, height, i2c, addr=0x3C)",
  "SSD1306_I2C",
  `width, height, i2c, addr=0x${OLED_ADDRESS.toString(16).toUpperCase()}, external_vcc=False`,
);

/** SH1106_I2C(width, height, i2c, res=None, addr=0x3c, rotate=0, external_vcc=False, delay=0), robert-hh's driver. */
export const SH1106_PY = oledShim(
  "sh1106",
  "SH1106_I2C(width, height, i2c, res=None, addr=0x3C)",
  "SH1106_I2C",
  `width, height, i2c, res=None, addr=0x${OLED_ADDRESS.toString(16).toUpperCase()}, rotate=0, external_vcc=False, delay=0`,
);

/**
 * /lib/vl53l0x.py: the one call of the VL53L0X driver the starter program
 * makes, ping() in millimetres, over the console's single-shot range (R192).
 */
export const VL53L0X_PY = `# vl53l0x for Vizio's simulated Pico 2: VL53L0X(i2c).ping(), the range in mm,
# as the driver the starter program names; one single-shot measurement each time.
import vizio


class VL53L0X:
    def __init__(self, i2c, address=0x${VL53L0X_ADDRESS.toString(16)}):
        if address not in i2c.scan():
            raise OSError(19)  # ENODEV: nothing answered
        self.i2c = i2c

    def ping(self):
        return vizio.range_mm(self.i2c)
`;

/** /lib/machine.py */
export const MACHINE_PY = `# machine for Vizio's simulated Pico 2: Pin, PWM, I2C, SPI, ADC and time_pulse_us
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
        led = False
        if isinstance(id, str):
            name = id.upper()
            if name == "LED":
                # GP25 on a Pico 2; on a Pico W the wireless chip's pin, which only this name reaches
                id = _b.led_pin()
                led = True
            elif name.startswith("GPIO") and name[4:].isdigit():
                id = int(name[4:])
            elif name.startswith("GP") and name[2:].isdigit():
                id = int(name[2:])
            else:
                raise ValueError("unknown named pin")
        if not isinstance(id, int) or id < 0 or (id > 29 and not led):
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
        name = "GPIO%d" % self._id if self._id <= 29 else "EXT_GPIO0"
        return "Pin(%s, mode=%s%s)" % (name, mode, pull)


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


class SPI:
    # The board's SPI port (R198, R203): the bytes reach the device whose MOSI and SCK are wired to these pins, while its
    # CS is low; a device that answers (the Arducam camera) sends bytes back, one for each byte sent, and a screen sends zeros.
    # rp2's SPI(0) defaults are SCK GP18, MOSI GP19, MISO GP16, the Pico's "SPI (default)" pins.
    MSB = 0
    LSB = 1

    # rp2 defaults, MicroPython v1.29.0 ports/rp2/machine_spi.c (MICROPY_HW_SPI0/1_SCK, _MOSI, _MISO), the board's
    # PICO_DEFAULT_SPI being 0 on the Pico, Pico 2, Pico W and Pico 2 W (pico-sdk 2.1.1 boards/*.h): SPI(0) is SCK GP18,
    # MOSI GP19, MISO GP16; SPI(1) is SCK GP10, MOSI GP11, MISO GP8.
    def __init__(self, id=0, baudrate=1000000, *, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None):
        if id not in (0, 1):
            raise ValueError("SPI(%s) doesn't exist" % (id,))
        self._id = id
        self._sck = (18 if id == 0 else 10) if sck is None else _gp_of(sck)
        self._mosi = (19 if id == 0 else 11) if mosi is None else _gp_of(mosi)
        self.init(baudrate, polarity=polarity, phase=phase, bits=bits, firstbit=firstbit)

    def init(self, baudrate=1000000, *, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None):
        self._baudrate = baudrate
        self._mode = (polarity, phase, firstbit)

    def deinit(self):
        pass

    def __repr__(self):
        return "SPI(%d, baudrate=%d, polarity=%d, phase=%d, bits=8, sck=%d, mosi=%d)" % (self._id, self._baudrate, self._mode[0], self._mode[1], self._sck, self._mosi)

    def write(self, buf):
        # only SPI mode 0, MSB first, reaches a device as its bytes; any other mode is noise to it
        if self._mode == (0, 0, 0):
            _b.spi_write(self._sck, self._mosi, bytes(buf))
        return None

    def _xfer(self, out):
        # what the wired device (the Arducam camera) clocks back while the bytes go out; a device that only listens gives zeros
        if self._mode == (0, 0, 0):
            return bytes(_b.spi_transfer(self._sck, self._mosi, bytes(out)))
        return bytes(len(out))

    def read(self, nbytes, write=0x00):
        return self._xfer(bytes([write]) * nbytes)

    def readinto(self, buf, write=0x00):
        data = self._xfer(bytes([write]) * len(buf))
        for i in range(len(buf)):
            buf[i] = data[i]

    def write_readinto(self, write_buf, read_buf):
        data = self._xfer(write_buf)
        for i in range(len(read_buf)):
            read_buf[i] = data[i]


class SoftSPI(SPI):
    # The same, clocked by the CPU on any pins: SoftSPI(baudrate, polarity, phase, bits, firstbit, sck=, mosi=, miso=).
    def __init__(self, baudrate=500000, *, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None):
        if sck is None or mosi is None:
            raise TypeError("SoftSPI needs sck and mosi")
        self._id = -1
        self._sck = _gp_of(sck)
        self._mosi = _gp_of(mosi)
        self.init(baudrate, polarity=polarity, phase=phase, bits=bits, firstbit=firstbit)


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


class UART:
    # rp2 quick reference: UART(0) is GP0 (TX) and GP1 (RX), UART(1) is GP4 and GP5. A port reaches the
    # serial device wired to those pins when the device listens at this baud rate (vizio_board.serial_*).
    def __init__(self, id, baudrate=9600, bits=8, parity=None, stop=1, *, tx=None, rx=None,
                 txbuf=None, rxbuf=None, timeout=0, timeout_char=0, invert=0, flow=0, cts=None, rts=None):
        if id not in (0, 1):
            raise ValueError("UART(%s) doesn't exist" % (id,))
        self._id = id
        self._tx = (0 if id == 0 else 4) if tx is None else _gp_of(tx)
        self._rx = (1 if id == 0 else 5) if rx is None else _gp_of(rx)
        self._baud = baudrate
        self._buf = b""

    def init(self, baudrate=None, *args, **kwargs):
        if baudrate:
            self._baud = baudrate

    def deinit(self):
        pass

    def __repr__(self):
        return "UART(%d, baudrate=%d, tx=%d, rx=%d)" % (self._id, self._baud, self._tx, self._rx)

    def write(self, buf):
        data = buf.encode() if isinstance(buf, str) else bytes(buf)
        _b.serial_write(self._tx, self._baud, [int(x) for x in data])
        return len(data)

    def _fill(self):
        got = _b.serial_read(self._rx, self._baud, 256)
        self._buf += bytes([int(x) for x in got])

    def any(self):
        self._fill()
        return len(self._buf)

    def read(self, nbytes=-1):
        self._fill()
        if not self._buf:
            return None
        if nbytes is None or nbytes < 0:
            nbytes = len(self._buf)
        data = self._buf[:nbytes]
        self._buf = self._buf[nbytes:]
        return data

    def readline(self):
        self._fill()
        i = self._buf.find(b"\\n")
        if i < 0:
            return None
        data = self._buf[:i + 1]
        self._buf = self._buf[i + 1:]
        return data

    def flush(self):
        pass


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
import math
from machine import Pin, I2C, UART, time_pulse_us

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


def _imu_read(i2c, reg, scale, digits, addr):
    # MPU-6050 at 0x68 (0x69 with AD0 high): wake it (PWR_MGMT_1 = 0), then read three big-endian 16-bit values
    i2c.writeto_mem(addr, 0x6B, b"\\x00")
    x, y, z = struct.unpack(">hhh", i2c.readfrom_mem(addr, reg, 6))
    return [round(x / scale, digits), round(y / scale, digits), round(z / scale, digits)]


def imu_accel(i2c, addr=0x68):
    # ACCEL_XOUT_H.. (0x3B); at +/-2 g, 16384 counts is 1 g
    return _imu_read(i2c, 0x3B, 16384, 3, addr)


def imu_gyro(i2c, addr=0x68):
    # GYRO_XOUT_H.. (0x43); at +/-250 deg/s, 131 counts is 1 deg/s
    return _imu_read(i2c, 0x43, 131, 2, addr)


def climate(i2c):
    # BME280 at 0x77 (0x76 with SDO on GND): read the trimming words, take one forced measurement, then compensate
    addr = 0x77 if 0x77 in i2c.scan() else 0x76
    lo = i2c.readfrom_mem(addr, 0x88, 26)
    hi = i2c.readfrom_mem(addr, 0xE1, 7)
    i2c.writeto_mem(addr, 0xF2, b"\\x01")  # humidity x1
    i2c.writeto_mem(addr, 0xF4, b"\\x25")  # temperature x1, pressure x1, forced mode
    time.sleep_ms(15)
    raw = i2c.readfrom_mem(addr, 0xF7, 8)
    T1, T2, T3, P1, P2, P3, P4, P5, P6, P7, P8, P9 = struct.unpack('<HhhHhhhhhhhh', lo[:24])
    H1 = lo[25]
    H2 = struct.unpack('<h', hi[0:2])[0]
    H3 = hi[2]
    H4 = (struct.unpack('b', hi[3:4])[0] << 4) | (hi[4] & 0x0F)
    H5 = (struct.unpack('b', hi[5:6])[0] << 4) | (hi[4] >> 4)
    H6 = struct.unpack('b', hi[6:7])[0]
    adc_p = (raw[0] << 12) | (raw[1] << 4) | (raw[2] >> 4)
    adc_t = (raw[3] << 12) | (raw[4] << 4) | (raw[5] >> 4)
    adc_h = (raw[6] << 8) | raw[7]
    # the data sheet's double precision formulas (section 8.1)
    v1 = (adc_t / 16384 - T1 / 1024) * T2
    v2 = (adc_t / 131072 - T1 / 8192) * (adc_t / 131072 - T1 / 8192) * T3
    t_fine = int(v1 + v2)
    celsius = (v1 + v2) / 5120
    v1 = t_fine / 2 - 64000
    v2 = v1 * v1 * P6 / 32768
    v2 = v2 + v1 * P5 * 2
    v2 = v2 / 4 + P4 * 65536
    v1 = (P3 * v1 * v1 / 524288 + P2 * v1) / 524288
    v1 = (1 + v1 / 32768) * P1
    pa = 0
    if v1:
        pa = (1048576 - adc_p - v2 / 4096) * 6250 / v1
        v1 = P9 * pa * pa / 2147483648
        v2 = pa * P8 / 32768
        pa = pa + (v1 + v2 + P7) / 16
    h = t_fine - 76800
    h = (adc_h - (H4 * 64 + H5 / 16384 * h)) * (H2 / 65536 * (1 + H6 / 67108864 * h * (1 + H3 / 67108864 * h)))
    h = h * (1 - H1 * h / 524288)
    h = max(0.0, min(100.0, h))
    return (round(celsius, 1), round(h, 1), round(pa / 100, 1))


${SERVO_DRIVER_PY}


${RANGE_MM_PY}


${LUX_PY}


${ORIENTATION_PY}


${RTC_PY}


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


def oled_text(i2c, *lines, addr=0x3C):
    # SSD1306 at 0x3C (0x3D on some): up to 4 lines of 16 characters
    lines = [str(t) for t in lines[:4]]
    if _sim is not None:
        i2c.writeto(addr, b"\\x00\\xaf")  # display on; a missing display raises OSError
        _sim.oled_text(addr, lines)
        return
    import ssd1306  # from the MicroPython drivers: copy ssd1306.py to the board
    oled = ssd1306.SSD1306_I2C(128, 64, i2c, addr=addr)
    oled.fill(0)
    for row, text in enumerate(lines):
        oled.text(text, 0, row * 16)
    oled.show()


${LCD_TEXT_PY}


${MATRIX_ROWS_PY}


${TM1637_TEXT_PY}


${DIGITS_TEXT_PY}


${ALPHA_TEXT_PY}


${EPAPER_SHOW_PY}


CAMERA_I2C = 0x30  # the Arducam camera's OV2640, 0x60 to write


${CAMERA_CAPTURE_PY}


# ---- serial parts: real code over machine.UART (it runs on a Pico 2 as it is)

def _sts_packet(id, instr, params=b""):
    # Feetech STS packet: FF FF id len instr params checksum (len = params + 2, checksum = ~sum & 0xFF)
    body = bytes([id, len(params) + 2, instr]) + bytes(params)
    return b"\\xff\\xff" + body + bytes([(~sum(body)) & 0xFF])


class _BusServo:
    def __init__(self, id, uart):
        self.id = id
        self._uart = uart

    def _ask(self, instr, params=b""):
        self._uart.write(_sts_packet(self.id, instr, params))
        time.sleep_ms(2)
        r = self._uart.read(64)
        if not r or len(r) < 6 or r[0] != 0xFF or r[1] != 0xFF or r[2] != self.id:
            raise OSError("no servo answered at ID %d" % self.id)
        return r

    def ping(self):
        try:
            self._ask(0x01)
            return True
        except OSError:
            return False

    def position(self):
        # READ 2 bytes from 56 (present position, 0-4095 for one turn)
        r = self._ask(0x02, bytes([56, 2]))
        return r[5] | (r[6] << 8)

    def degrees(self):
        return round(self.position() * 360 / 4096, 1)

    def move(self, pos, speed=0, acc=0):
        # WRITE from 41: acceleration, goal position, goal time (0), goal speed in steps/s (0 = full speed)
        if pos < 0 or pos > 4095:
            raise ValueError("a servo position is 0 to 4095")
        if speed < 0 or speed > 3400:
            raise ValueError("a servo speed is 0 to 3400 steps per second (0 is full speed)")
        self._ask(0x03, bytes([41, acc, pos & 0xFF, pos >> 8, 0, 0, speed & 0xFF, speed >> 8]))


def bus_servo(id, uart=None):
    # The Waveshare Bus Servo Adapter (A), jumper on A, talks at 1000000 baud on UART 0 unless told otherwise.
    return _BusServo(id, uart if uart is not None else UART(0, 1000000))


${GPS_PY}


class _Bluetooth:
    # An HC-05: 9600 baud in data mode; 38400 baud for AT commands while its EN pin is high.
    def __init__(self):
        self._uart = None
        self._pending = b""

    def use(self, uart):
        self._uart = uart

    def _data(self):
        if self._uart is None:
            self._uart = UART(0, 9600)
        return self._uart

    def send(self, text):
        self._data().write(text.encode() + b"\\n")

    def lines(self):
        got = self._data().read()
        if got:
            self._pending += got
        out = []
        while True:
            i = self._pending.find(b"\\n")
            if i < 0:
                break
            out.append(self._pending[:i].decode().rstrip("\\r"))
            self._pending = self._pending[i + 1:]
        return out

    def at(self, cmd, uart=None):
        u = uart if uart is not None else UART(0, 38400)
        u.write(cmd.encode() + b"\\r\\n")
        time.sleep_ms(2)
        got = u.read()
        if not got:
            raise OSError("The HC-05 did not answer. Raise its EN pin to enter AT mode.")
        return [l for l in got.decode().replace("\\r", "").split("\\n") if l]


bluetooth = _Bluetooth()


class _Camera:
    def capture(self):
        # In Vizio's console the camera's scene is described by the model (see vizio_board.frame)
        f = _sim.frame() if _sim is not None else None
        if f is None:
            raise OSError("No camera is wired to this board.")
        at = "" if f[3] < 0 else " at %s cm" % _num(f[3])
        print("%d\\u00d7%d frame %d: object %d px wide%s, light %s %%" % (f[0], f[1], f[4], f[5], at, _num(f[2])))


def _num(x):
    return str(int(x)) if x == int(x) else str(x)


camera = _Camera()


def _rails():
    if _sim is None:
        return []
    return [(str(p[0]), str(p[1]), float(p[2]), int(p[3])) for p in _sim.power()]


def battery():
    # (volts, charge %) of the battery the model lists
    for name, kind, volts, charge in _rails():
        if charge >= 0:
            return (volts, charge)
    raise OSError("No battery is listed for this board.")


def rail(name=None):
    # the volts of a power part: by (part of) its name or type, else the first that is not a battery
    rails = _rails()
    for r in rails:
        if name is None:
            if r[3] < 0:
                return r[2]
        elif name.lower() in r[0].lower() or name.lower() in r[1].lower():
            return r[2]
    if name is None and rails:
        return rails[0][2]
    raise OSError("No power part is listed for this board." if name is None else 'No power part named "%s" is listed for this board.' % name)
`;

/** /lib/neopixel.py: the NeoPixel strip over the board model; write() hands the colours to the strip wired to the pin. */
export const NEOPIXEL_PY = `# neopixel for Vizio's simulated Pico 2: the strip keeps its pixels in a
# buffer, as the real module does, and write() sends them to the WS2812B
# strip wired to the pin (through the vizio_board module, as the one-wire
# bit stream itself cannot be modelled). The API follows
# https://docs.micropython.org/en/latest/library/neopixel.html
import vizio_board as _b


class NeoPixel:
    ORDER = (0, 1, 2, 3)

    def __init__(self, pin, n, bpp=3, timing=1):
        pin.init(pin.OUT)
        self.pin = pin
        self.n = n
        self.bpp = bpp
        self.buf = bytearray(n * bpp)

    def __len__(self):
        return self.n

    def _at(self, i):
        if i < 0:
            i += self.n
        if i < 0 or i >= self.n:
            raise IndexError("index out of range")
        return i * self.bpp

    def __setitem__(self, i, v):
        offset = self._at(i)
        for j in range(self.bpp):
            self.buf[offset + j] = v[j]

    def __getitem__(self, i):
        offset = self._at(i)
        return tuple(self.buf[offset + j] for j in range(self.bpp))

    def fill(self, v):
        for i in range(self.n):
            self[i] = v

    def write(self):
        _b.neopixel_write(self.pin._id, bytes(self.buf), self.bpp)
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
  "/lib/neopixel.py": NEOPIXEL_PY,
  "/lib/dht.py": DHT_PY,
  "/lib/_vizio_time.py": VIZIO_TIME_PY,
  "/lib/ssd1306.py": SSD1306_PY,
  "/lib/sh1106.py": SH1106_PY,
  "/lib/vl53l0x.py": VL53L0X_PY,
});
