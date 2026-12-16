# machine for Vizio Lab's Pico 2: Pin, PWM, I2C, SPI, ADC, UART, Timer and
# time_pulse_us over the board bridge (the vizio_board module), in MicroPython's
# unix port. It follows the rp2 port's quick reference,
# https://docs.micropython.org/en/latest/rp2/quickref.html, and keeps the
# pin validation the page's console applies (src/sim/mpy/shims.ts).
#
# What differs from a Pico 2: the unix port runs on the container's CPU
# (floats are doubles, _thread differs), there is no machine.WDT, no PIO
# (rp2.py says so) and no USB.
#
# The same module serves the Pico W (VIZIO_BOARD is "pi-pico-w"): its LED is
# on the wireless chip, so only Pin("LED") reaches it, and its clock is the
# RP2040's. There is no Wi-Fi or Bluetooth: the unix port has no network or
# bluetooth module to import.
import os
import sys
import time
import _thread
import vizio_board as _b

_PICO_W = os.getenv("VIZIO_BOARD") == "pi-pico-w"
# Pin("LED"): GP25 on a Pico 2. On a Pico W the LED is the wireless chip's
# WL_GPIO0, which MicroPython prints as EXT_GPIO0 and no GP number names; 64
# is the lab's own number for it (the bridge's, lab/src/boards.ts).
_LED = 64 if _PICO_W else 25

_IN = 0
_OUT = 1
_OPEN_DRAIN = 2
_PULL_UP = 1
_PULL_DOWN = 2
_UNSET = -1

PWRON_RESET = 1
WDT_RESET = 3
SOFT_RESET = 4
HARD_RESET = 6

# Exit codes the supervisor (lab/bin/vizio-pico) reads.
EXIT_SOFT_RESET = 70
EXIT_HARD_RESET = 71

# One state per GP, shared by every Pin object on it: [mode, pull, latch]
_pins = {}
# GPs this process has driven (outputs, PWM): the next process floats them
_touched = set()


def _state_file():
    import os
    # The session sets VIZIO_PICO_PINS; on its own the file sits in the home.
    return os.getenv("VIZIO_PICO_PINS") or ((os.getenv("HOME") or "/tmp") + "/.vizio/pins")


def _open_state(mode):
    import os
    path = _state_file()
    try:
        return open(path, mode)
    except OSError:
        d = path.rsplit("/", 1)[0]
        if not d:
            raise
        os.mkdir(d)  # the folder is missing (once); a second failure is the caller's
        return open(path, mode)


def _touch(gp):
    if gp in _touched:
        return
    _touched.add(gp)
    try:
        with _open_state("a") as f:
            f.write("%d\n" % gp)
    except OSError:
        pass


def _release_all():
    """Float the pins an earlier process left driven (a soft reboot resets them)."""
    path = _state_file()
    try:
        with open(path) as f:
            gps = {int(x) for x in f.read().split()}
        with open(path, "w") as f:
            pass
    except (OSError, ValueError):
        return
    for gp in gps:
        try:
            _b.pwm_set(gp, 1, None)
            _b.gpio_setup(gp, "in", None)
        except Exception:
            pass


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


# gp -> (start tick, microseconds): the Echo pulse an HC-SR04 answered a Trig
# pulse with. The model's own read of Echo is always 0, so reads answer from
# this window (as lab/py/vizio_lab/gpio.py does) and a spin on value() does
# not hammer the bridge.
_echo = {}
# Echo starts a little after the Trig write returns, as a real sensor's does.
_ECHO_DELAY_US = 200


def _write(gp, level):
    reply = _b.gpio_write(gp, level)
    echo = reply.get("echo") if reply else None
    if echo and (echo.get("us") or 0) > 0 and echo.get("gp") is not None:
        _echo[int(echo["gp"])] = (time.ticks_add(time.ticks_us(), _ECHO_DELAY_US), int(echo["us"]))


def _read(gp):
    win = _echo.get(gp)
    if win is not None:
        d = time.ticks_diff(time.ticks_us(), win[0])
        if d < 0:
            return 0
        if d < win[1]:
            return 1
        del _echo[gp]
    return _b.gpio_read(gp)


def _gp_of(pin):
    if isinstance(pin, Pin):
        return pin._id
    return Pin(pin)._id


# -- Pin

_irqs = {}  # gp -> [pin, handler, trigger, last level]
_irq_lock = _thread.allocate_lock()
_irq_running = False


def _irq_loop():
    global _irq_running
    while True:
        _irq_lock.acquire()
        items = list(_irqs.values())
        if not items:
            _irq_running = False
            _irq_lock.release()
            return
        _irq_lock.release()
        for it in items:
            try:
                lvl = _read(it[0]._id)
            except Exception:
                continue
            last = it[3]
            it[3] = lvl
            if last is None or lvl == last:
                continue
            edge = Pin.IRQ_RISING if lvl else Pin.IRQ_FALLING
            if it[2] & edge:
                try:
                    it[1](it[0])
                except Exception as e:
                    sys.print_exception(e)
        time.sleep_ms(1)


class Pin:
    IN = _IN
    OUT = _OUT
    OPEN_DRAIN = _OPEN_DRAIN
    PULL_UP = _PULL_UP
    PULL_DOWN = _PULL_DOWN
    IRQ_FALLING = 4
    IRQ_RISING = 8

    def __init__(self, id, mode=_UNSET, pull=_UNSET, *, value=None, alt=_UNSET):
        named = False  # reached by a name or through a Pin: only so is the Pico W's LED
        if isinstance(id, str):
            name = id.upper()
            if name == "LED":
                id = _LED
                named = True
            elif name.startswith("GPIO") and name[4:].isdigit():
                id = int(name[4:])
            elif name.startswith("GP") and name[2:].isdigit():
                id = int(name[2:])
            else:
                raise ValueError("unknown named pin")
        elif isinstance(id, Pin):
            id = id._id
            named = True
        if not isinstance(id, int) or id < 0 or (id > 29 and not (named and id == _LED)):
            raise ValueError("invalid pin")
        self._id = id
        self.init(mode, pull, value=value)

    def init(self, mode=_UNSET, pull=_UNSET, *, value=None, alt=_UNSET):
        s = _state(self._id)
        gp = self._id
        if value is not None:
            s[2] = 1 if value else 0
        if mode != _UNSET and mode is not None:
            s[0] = mode
            s[1] = None if pull == _UNSET else pull
            if mode == _OUT:
                _touch(gp)
                _b.gpio_setup(gp, "out", None, s[2])
            elif mode == _OPEN_DRAIN:
                _touch(gp)
                if s[2]:
                    _b.gpio_setup(gp, "in", None)
                else:
                    _b.gpio_setup(gp, "out", None, 0)
            else:
                _b.gpio_setup(gp, "in", _pull_name(s[1]))
        elif pull != _UNSET:
            s[1] = pull
            if s[0] == _IN:
                _b.gpio_setup(gp, "in", _pull_name(pull))
        elif value is not None and s[0] == _OUT:
            _write(gp, s[2])

    def value(self, x=None):
        s = _state(self._id)
        gp = self._id
        if x is None:
            if s[0] == _OUT:
                return s[2]
            return _read(gp)
        s[2] = 1 if x else 0
        if s[0] == _OUT:
            _write(gp, s[2])
        elif s[0] == _OPEN_DRAIN:
            if s[2]:
                _b.gpio_setup(gp, "in", None)
            else:
                _b.gpio_setup(gp, "out", None, 0)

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

    def mode(self, mode=_UNSET):
        if mode == _UNSET:
            return _state(self._id)[0]
        self.init(mode)

    def pull(self, pull=_UNSET):
        if pull == _UNSET:
            return _state(self._id)[1]
        self.init(pull=pull)

    def irq(self, handler=None, trigger=8 | 4, *, priority=1, wake=None, hard=False):
        global _irq_running
        _irq_lock.acquire()
        try:
            if handler is None:
                _irqs.pop(self._id, None)
                return None
            _irqs[self._id] = [self, handler, trigger, None]
            if not _irq_running:
                _irq_running = True
                _thread.start_new_thread(_irq_loop, ())
        finally:
            _irq_lock.release()
        return None

    def __repr__(self):
        s = _state(self._id)
        mode = {_IN: "IN", _OUT: "OUT", _OPEN_DRAIN: "OPEN_DRAIN"}.get(s[0], "ALT")
        pull = {_PULL_UP: ", pull=PULL_UP", _PULL_DOWN: ", pull=PULL_DOWN"}.get(s[1], "")
        name = "GPIO%d" % self._id if self._id <= 29 else "EXT_GPIO0"
        return "Pin(%s, mode=%s%s)" % (name, mode, pull)


# -- PWM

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
            _touch(self._gp)
            _b.pwm_set(self._gp, self._freq, self._duty)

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
        _b.pwm_set(self._gp, 1, None)

    def __repr__(self):
        return "<PWM GPIO%d freq=%d duty_u16=%d>" % (self._gp, self._freq, self.duty_u16())


# -- I2C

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

    def init(self, *, scl=None, sda=None, freq=400000, timeout=50000):
        self.__init__(self._id, scl=scl, sda=sda, freq=freq, timeout=timeout)

    def deinit(self):
        pass

    def scan(self):
        try:
            return _b.i2c_scan(self._id, self._sda, self._scl)
        except OSError:
            return []

    def _read(self, addr, reg, n):
        try:
            return _b.i2c_read(self._id, self._sda, self._scl, addr, reg, n)
        except OSError:
            raise OSError(5)  # rp2: a device that doesn't acknowledge raises EIO

    @staticmethod
    def _mem(memaddr, addrsize):
        # the memory address goes out big-endian, one or two bytes (addrsize 8 or 16)
        if addrsize == 16:
            return bytes([(memaddr >> 8) & 0xFF, memaddr & 0xFF])
        if addrsize != 8:
            raise ValueError("addrsize must be 8 or 16")
        return bytes([memaddr & 0xFF])

    def _read_mem(self, addr, memaddr, n, addrsize):
        if addrsize == 8:
            return self._read(addr, memaddr, n)
        # two address bytes, then the read
        self._write(addr, None, self._mem(memaddr, addrsize))
        return self._read(addr, None, n)

    def _write(self, addr, reg, buf):
        data = bytes(buf)
        if reg is not None:
            data = bytes(reg) + data
        try:
            _b.i2c_write(self._id, self._sda, self._scl, addr, data)
        except OSError:
            raise OSError(5)

    def readfrom(self, addr, nbytes, stop=True):
        return self._read(addr, None, nbytes)

    def readfrom_into(self, addr, buf, stop=True):
        data = self._read(addr, None, len(buf))
        for i in range(len(buf)):
            buf[i] = data[i]

    def readfrom_mem(self, addr, memaddr, nbytes, *, addrsize=8):
        return self._read_mem(addr, memaddr, nbytes, addrsize)

    def readfrom_mem_into(self, addr, memaddr, buf, *, addrsize=8):
        data = self._read_mem(addr, memaddr, len(buf), addrsize)
        for i in range(len(buf)):
            buf[i] = data[i]

    def writeto(self, addr, buf, stop=True):
        self._write(addr, None, buf)
        return len(buf)

    def writevto(self, addr, vector, stop=True):
        total = 0
        for b in vector:
            total += len(b)
        self._write(addr, None, b"".join(vector))
        return total

    def writeto_mem(self, addr, memaddr, buf, *, addrsize=8):
        self._write(addr, self._mem(memaddr, addrsize), buf)


# -- SPI (R209): the bytes reach the simulated device whose SCK and MOSI are wired to these pins, while its CS (a plain
# GPIO the program drives) is low. rp2's SPI(0) defaults are SCK GP18, MOSI GP19, MISO GP16, the Pico's "SPI (default)" pins.
# Only mode 0, MSB first reaches a device (as in the browser's shim); another mode sends nothing and reads zeros.

class SPI:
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
        if self._mode == (0, 0, 0):
            _b.spi_write(self._sck, self._mosi, bytes(buf))
        return None

    def _xfer(self, out):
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


# -- ADC

class ADC:
    CORE_TEMP = 4

    def __init__(self, pin):
        self._temp = False
        if isinstance(pin, Pin):
            gp = pin._id
        else:
            gp = pin
        if gp == ADC.CORE_TEMP and not isinstance(pin, Pin):
            self._temp = True
            gp = None
        elif isinstance(gp, int) and 0 <= gp <= 3 and not isinstance(pin, Pin):
            gp += 26  # an ADC channel number: channel 0 is GP26
        if not self._temp and (not isinstance(gp, int) or gp < 26 or gp > 29):
            raise ValueError("Pin doesn't have ADC capabilities")
        self._gp = gp

    def read_u16(self):
        if self._temp:
            # the on-chip sensor reads 0.706 V at 27 C
            volts = 0.706
        else:
            volts = _b.adc_read(self._gp)
        # 0..3.3 V (the ADC's reference) scaled to 0..65535
        return int(min(max(volts, 0), 3.3) / 3.3 * 65535 + 0.5)


# -- time_pulse_us

def time_pulse_us(pin, pulse_level, timeout_us=1000000):
    us = _b.pulse(_gp_of(pin), pulse_level, timeout_us)
    return us if us > 0 else -2


# -- UART

class UART:
    INV_TX = 1
    INV_RX = 2
    RTS = 1
    CTS = 2

    def __init__(self, id, baudrate=9600, bits=8, parity=None, stop=1, **kw):
        if id not in (0, 1):
            raise ValueError("UART(%s) doesn't exist" % (id,))
        self._id = id
        self._uid = None
        self._buf = b""
        self.init(baudrate, bits, parity, stop, **kw)

    def init(self, baudrate=9600, bits=8, parity=None, stop=1, *, tx=None, rx=None,
             timeout=0, timeout_char=0, **kw):
        # default pins (rp2 port): UART0 TX GP0, RX GP1; UART1 TX GP4, RX GP5
        i = self._id
        self._tx = (0 if i == 0 else 4) if tx is None else _gp_of(tx)
        self._rx = (1 if i == 0 else 5) if rx is None else _gp_of(rx)
        self._baud = baudrate
        self._timeout = timeout
        self.deinit()
        self._uid = _b.uart_open(i, baudrate, self._tx, self._rx)

    def deinit(self):
        if self._uid is not None:
            try:
                _b.uart_close(self._uid)
            except Exception:
                pass
        self._uid = None
        self._buf = b""

    def __repr__(self):
        return "UART(%d, baudrate=%d, tx=%d, rx=%d)" % (self._id, self._baud, self._tx, self._rx)

    def _fill(self):
        if self._uid is None:
            raise OSError(9)
        got = _b.uart_read(self._uid, 256)
        if got:
            self._buf += got

    def any(self):
        self._fill()
        return len(self._buf)

    def _wait(self, enough):
        end = time.ticks_add(time.ticks_ms(), self._timeout)
        self._fill()
        while not enough() and time.ticks_diff(end, time.ticks_ms()) > 0:
            time.sleep_ms(2)
            self._fill()

    def read(self, nbytes=-1):
        if nbytes is not None and nbytes >= 0:
            self._wait(lambda: len(self._buf) >= nbytes)
            out = self._buf[:nbytes]
        else:
            self._wait(lambda: len(self._buf) > 0)
            out = self._buf
        self._buf = self._buf[len(out):]
        return out if out else None

    def readinto(self, buf, nbytes=None):
        n = len(buf) if nbytes is None else nbytes
        data = self.read(n)
        if not data:
            return None
        for i in range(len(data)):
            buf[i] = data[i]
        return len(data)

    def readline(self):
        self._wait(lambda: b"\n" in self._buf)
        i = self._buf.find(b"\n")
        if i < 0:
            return None
        out = self._buf[:i + 1]
        self._buf = self._buf[i + 1:]
        return out

    def write(self, buf):
        if self._uid is None:
            raise OSError(9)
        data = buf.encode() if isinstance(buf, str) else bytes(buf)
        # the bridge takes 4096 bytes a call; a real UART takes any length
        for i in range(0, len(data), 4096):
            _b.uart_write(self._uid, data[i:i + 4096])
        return len(data)

    def flush(self):
        pass

    def txdone(self):
        return True

    def sendbreak(self):
        pass


# -- Timer

class Timer:
    ONE_SHOT = 0
    PERIODIC = 1

    def __init__(self, id=-1, **kw):
        self._gen = 0
        if kw:
            self.init(**kw)

    def init(self, *, mode=1, freq=-1, period=-1, callback=None):
        self.deinit()
        if freq != -1 and freq > 0:
            ms = 1000 / freq
        elif period != -1:
            ms = period
        else:
            raise ValueError("must give freq or period")
        self._gen += 1
        _thread.start_new_thread(self._run, (self._gen, mode, ms, callback))

    def _run(self, gen, mode, ms, callback):
        due = time.ticks_ms()
        while gen == self._gen:
            time.sleep_ms(1)
            now = time.ticks_ms()
            if time.ticks_diff(now, due) < ms:
                continue
            due = time.ticks_add(due, int(ms)) if ms >= 1 else now
            if gen != self._gen:
                return
            try:
                callback(self)
            except Exception as e:
                sys.print_exception(e)
            if mode == Timer.ONE_SHOT:
                if gen == self._gen:
                    self._gen += 1
                return

    def deinit(self):
        self._gen += 1


# -- the rest of the module

def unique_id():
    return b"\xe6\x64\xa4\x13\x17\x2b\x5c\x21"


def freq(hz=None, *args):
    if hz is None:
        return 125000000 if _PICO_W else 150000000  # the default system clock: the Pico W's RP2040, the Pico 2's RP2350


def _exit(code):
    """End the process now with `code`.

    sys.exit() is not enough: with `micropython -i` (how a session runs
    boot.py and main.py before the REPL) the interpreter swallows a
    SystemExit raised by the script and drops to the REPL with status 0. So
    the C library's _exit is called through ffi; sys.exit is the fallback.
    """
    try:
        sys.stdout.flush()
    except Exception:
        pass
    try:
        import ffi
        ffi.open("libc.so.6").func("v", "_exit", "i")(code)
    except Exception:
        pass
    sys.exit(code)


def reset():
    """A hard reset: the process exits with 71 and the supervisor restarts it."""
    _exit(EXIT_HARD_RESET)


def soft_reset():
    """A soft reset: the process exits with 70, the supervisor prints the banner and restarts."""
    _exit(EXIT_SOFT_RESET)


def reset_cause():
    return PWRON_RESET


def idle():
    time.sleep_ms(1)


def lightsleep(time_ms=None):
    if time_ms is not None:
        time.sleep_ms(time_ms)


def deepsleep(time_ms=None):
    if time_ms is not None:
        time.sleep_ms(time_ms)


def disable_irq():
    return 0


def enable_irq(state=0):
    pass
