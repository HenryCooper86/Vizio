"""Client of the Vizio Lab board bridge, for MicroPython's unix port (and CPython).

The unix port's socket has no AF_UNIX, so the companion also listens on
127.0.0.1:<port> inside the container; VIZIO_BOARD_TCP is "host:port". The
framing is the one lab/py/vizio_lab/bridge.py speaks: one JSON object per
line, {"id", "op", ...} out, {"id", "ok": true, ...} or
{"id", "ok": false, "error": {"type", "errno", "message"}} back. One
connection is shared by every thread; a call holds a lock from send to reply.
The connection is opened on first use and reopened once if it was dropped.

Pin numbers are GP numbers: every request carries numbering "gp".
"""

import socket
import select
import os
import _thread

try:
    import json
except ImportError:  # pragma: no cover
    import ujson as json

NUMBERING = "gp"

_lock = _thread.allocate_lock()
_sock = None
_buf = b""
_next_id = 0


def _address():
    spec = os.getenv("VIZIO_BOARD_TCP")
    if not spec:
        raise RuntimeError(
            "Vizio Lab's board is not connected (VIZIO_BOARD_TCP is not set). "
            "Run this from a Vizio Lab Pico 2 session."
        )
    host, _, port = spec.rpartition(":")
    return host or "127.0.0.1", int(port)


def _connect():
    host, port = _address()
    addr = socket.getaddrinfo(host, port)[0][-1]
    s = socket.socket()
    try:
        s.connect(addr)
    except OSError:
        s.close()
        raise RuntimeError("Vizio Lab's board is not running (no answer on %s:%d)" % (host, port))
    return s


def _drop():
    global _sock, _buf
    if _sock is not None:
        try:
            _sock.close()
        except OSError:
            pass
    _sock = None
    _buf = b""


def close():
    """Close the shared connection (the next call reconnects)."""
    _lock.acquire()
    try:
        _drop()
    finally:
        _lock.release()


def _send_all(s, data):
    while data:
        n = s.send(data)
        data = data[n:]


# Ops that only read: safe to send again if the connection drops mid-call.
# A write that may have been delivered is never re-sent.
_READ_OPS = ("hello", "gpio.read", "adc.read", "i2c.scan", "power.list", "avr.status")


def _is_read(op):
    return op in _READ_OPS or op.startswith("camera.")


def _stale():
    """True when the peer closed the connection while it sat idle: no reply is
    pending between calls, so a readable socket is a closed one."""
    p = select.poll()
    p.register(_sock, select.POLLIN)
    return bool(p.poll(0))


def _exchange(line):
    global _sock, _buf
    if _sock is not None and _stale():
        # Dropped while idle (a design update): nothing was sent on it, so
        # reconnecting before the send is safe for any op.
        _drop()
    if _sock is None:
        _sock = _connect()
    _send_all(_sock, line)
    while True:
        i = _buf.find(b"\n")
        if i >= 0:
            break
        chunk = _sock.recv(4096)
        if not chunk:
            raise OSError(104, "bridge closed the connection")
        _buf += chunk
    reply = _buf[:i]
    _buf = _buf[i + 1:]
    return reply


def _error(err):
    """Rebuild the exception the bridge reported."""
    kind = err.get("type")
    msg = str(err.get("message", ""))
    num = err.get("errno")
    if kind == "ValueError":
        return ValueError(msg)
    if kind in ("OSError", "FileNotFoundError"):
        return OSError(num if isinstance(num, int) else (2 if kind == "FileNotFoundError" else 5), msg)
    return RuntimeError(msg)


def call(op, **fields):
    """Send one request, return the reply's fields (without id/ok)."""
    global _next_id
    _lock.acquire()
    try:
        _next_id += 1
        fields["id"] = _next_id
        fields["op"] = op
        line = (json.dumps(fields) + "\n").encode()
        try:
            raw = _exchange(line)
        except OSError:
            # The connection broke mid-call. A read goes again once; a write may
            # already have been delivered, so it fails (the next call reconnects).
            _drop()
            if not _is_read(op):
                raise
            raw = _exchange(line)
        except BaseException:
            # Interrupted (Ctrl-C) with the reply still on its way: a later call
            # must not read it as its own.
            _drop()
            raise
        reply = json.loads(raw)
    finally:
        _lock.release()
    if not reply.get("ok"):
        raise _error(reply.get("error") or {})
    out = {}
    for k in reply:
        if k != "id" and k != "ok":
            out[k] = reply[k]
    return out


def _b(values):
    return [int(x) & 0xFF for x in values]


# -- GPIO

def gpio_setup(pin, mode, pull=None, initial=None):
    f = {"pin": pin, "numbering": NUMBERING, "mode": mode, "pull": pull}
    if initial is not None:
        f["initial"] = initial
    call("gpio.setup", **f)


def gpio_write(pin, level):
    return call("gpio.write", pin=pin, numbering=NUMBERING, level=1 if level else 0)


def gpio_read(pin):
    return 1 if call("gpio.read", pin=pin, numbering=NUMBERING)["level"] else 0


def pwm_set(pin, hz, duty):
    """duty 0..1, or None to stop."""
    call("pwm.set", pin=pin, numbering=NUMBERING, hz=hz, duty=duty)


def adc_read(pin):
    return float(call("adc.read", pin=pin, numbering=NUMBERING)["volts"])


def pulse(pin, level, timeout_us):
    """The pulse width in microseconds, 0 on timeout."""
    return int(call("gpio.pulse", pin=pin, numbering=NUMBERING, level=1 if level else 0,
                    timeoutUs=int(timeout_us))["us"])


# -- I2C. `bus` is the controller (0 or 1); sda/scl are the GPs the program
# chose, sent too so the companion can check the pins are the design's.

def i2c_scan(bus, sda, scl):
    return [int(a) for a in call("i2c.scan", bus=bus, sda=sda, scl=scl)["addresses"]]


def i2c_write(bus, sda, scl, addr, data):
    call("i2c.write", bus=bus, sda=sda, scl=scl, addr=addr, bytes=_b(data))


def i2c_read(bus, sda, scl, addr, reg, n):
    return bytes(call("i2c.read", bus=bus, sda=sda, scl=scl, addr=addr, reg=reg, n=n)["bytes"])


# -- SPI (R209). The bridge takes at most SPI_CHUNK bytes a request, so a longer
# write goes in pieces; the program keeps CS low (it is a plain GPIO) between them.

SPI_CHUNK = 8192


def spi_write(sck, mosi, data):
    n = len(data)
    i = 0
    while i < n or i == 0:
        call("spi.transfer", sck=sck, mosi=mosi, numbering=NUMBERING, bytes=_b(data[i:i + SPI_CHUNK]), read=False)
        i += SPI_CHUNK


def spi_transfer(sck, mosi, data):
    """The bytes clocked back for the bytes sent, as many."""
    n = len(data)
    out = []
    i = 0
    while i < n or i == 0:
        got = call("spi.transfer", sck=sck, mosi=mosi, numbering=NUMBERING, bytes=_b(data[i:i + SPI_CHUNK]))["bytes"]
        out.extend(got)
        i += SPI_CHUNK
    return bytes(out)


# -- UART

def uart_open(port, baud, tx, rx):
    return int(call("uart.open", port=port, baud=baud, tx=tx, rx=rx, numbering=NUMBERING)["uart"])


def uart_write(uid, data):
    call("uart.write", uart=uid, bytes=_b(data))


def uart_read(uid, maxn):
    return bytes(call("uart.read", uart=uid, max=maxn)["bytes"])


def uart_close(uid):
    call("uart.close", uart=uid)


# -- cameras and power rails (the lab's Linux shims read the same ops)

def camera_list():
    return call("camera.list")["cameras"]


def camera_frame(camera=0):
    return call("camera.frame", camera=camera)


def power_list():
    return call("power.list")["rails"]
