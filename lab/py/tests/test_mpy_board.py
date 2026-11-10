"""lab/mpy/vizio_board.py under CPython (it stays compatible with both):
framing, ids, error mapping, reconnect. No micropython binary needed."""

from __future__ import annotations

import importlib.util
import sys

import pytest

from conftest import BridgeError
from mpy_helpers import MPY_DIR


@pytest.fixture
def vb(monkeypatch):
    spec = importlib.util.spec_from_file_location("vizio_board_under_test", MPY_DIR / "vizio_board.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    yield mod
    mod.close()


def test_no_address_is_a_helpful_runtime_error(vb, monkeypatch):
    monkeypatch.delenv("VIZIO_BOARD_TCP", raising=False)
    with pytest.raises(RuntimeError, match="VIZIO_BOARD_TCP"):
        vb.gpio_read(3)


def test_nothing_listening_says_the_board_is_not_running(vb, monkeypatch):
    monkeypatch.setenv("VIZIO_BOARD_TCP", "127.0.0.1:1")
    with pytest.raises(RuntimeError, match="not running"):
        vb.gpio_read(3)


def test_requests_are_gp_numbered_and_ids_count_up(vb, fake_tcp):
    vb.gpio_setup(4, "out", None, 1)
    vb.gpio_write(4, 1)
    assert vb.gpio_read(4) in (0, 1)
    assert fake_tcp.requests[0] == {"op": "gpio.setup", "pin": 4, "numbering": "gp", "mode": "out", "pull": None, "initial": 1}
    assert fake_tcp.requests[1] == {"op": "gpio.write", "pin": 4, "numbering": "gp", "level": 1}
    assert fake_tcp.requests[2]["op"] == "gpio.read"


def test_every_new_op_has_the_agreed_shape(vb, fake_tcp):
    fake_tcp.on("adc.read", lambda r: {"volts": 2.5})
    fake_tcp.on("gpio.pulse", lambda r: {"us": 580})
    fake_tcp.on("uart.open", lambda r: {"uart": 3})
    fake_tcp.on("uart.read", lambda r: {"bytes": [1, 2]})
    fake_tcp.on("i2c.scan", lambda r: {"addresses": [60]})
    fake_tcp.on("i2c.read", lambda r: {"bytes": [9]})
    assert vb.adc_read(26) == 2.5
    assert vb.pulse(3, 1, 30000) == 580
    uid = vb.uart_open(0, 9600, 0, 1)
    vb.uart_write(uid, b"ab")
    assert vb.uart_read(uid, 16) == b"\x01\x02"
    vb.uart_close(uid)
    assert vb.i2c_scan(0, 4, 5) == [60]
    vb.i2c_write(0, 4, 5, 0x3C, b"\x00\xaf")
    assert vb.i2c_read(0, 4, 5, 0x3C, None, 1) == b"\x09"
    vb.pwm_set(16, 50, 0.1)
    vb.pwm_set(16, 1, None)
    got = {r["op"]: r for r in fake_tcp.requests}
    assert got["adc.read"] == {"op": "adc.read", "pin": 26, "numbering": "gp"}
    assert got["gpio.pulse"] == {"op": "gpio.pulse", "pin": 3, "numbering": "gp", "level": 1, "timeoutUs": 30000}
    assert got["uart.open"] == {"op": "uart.open", "port": 0, "baud": 9600, "tx": 0, "rx": 1, "numbering": "gp"}
    assert got["uart.write"] == {"op": "uart.write", "uart": 3, "bytes": [97, 98]}
    assert got["uart.read"] == {"op": "uart.read", "uart": 3, "max": 16}
    assert got["uart.close"] == {"op": "uart.close", "uart": 3}
    assert got["i2c.scan"] == {"op": "i2c.scan", "bus": 0, "sda": 4, "scl": 5}
    assert got["i2c.read"]["reg"] is None and got["i2c.write"]["bytes"] == [0, 175]
    assert fake_tcp.of("pwm.set")[1] == {"op": "pwm.set", "pin": 16, "numbering": "gp", "hz": 1, "duty": None}


def test_errors_map_to_python_exceptions(vb, fake_tcp):
    def boom(kind, msg, num=None):
        def h(r):
            raise BridgeError(kind, msg, num)
        return h

    fake_tcp.on("gpio.read", boom("ValueError", "GP99 is not a pin"))
    with pytest.raises(ValueError, match="GP99"):
        vb.gpio_read(99)
    fake_tcp.on("gpio.read", boom("OSError", "[Errno 121] Remote I/O error", 121))
    with pytest.raises(OSError) as ei:
        vb.gpio_read(1)
    assert ei.value.args[0] == 121
    fake_tcp.on("gpio.read", boom("Whatever", "odd"))
    with pytest.raises(RuntimeError, match="odd"):
        vb.gpio_read(1)


def test_a_dropped_connection_reconnects_once(vb, fake_tcp):
    vb.gpio_write(1, 1)
    assert fake_tcp.connections == 1
    fake_tcp.drop_connections()
    vb.gpio_write(1, 0)
    assert fake_tcp.connections == 2
    assert [r["level"] for r in fake_tcp.of("gpio.write")] == [1, 0]


def test_a_connection_dropped_while_idle_is_reopened_before_a_write(vb, fake_tcp):
    # Covered by test_a_dropped_connection_reconnects_once: no request is sent twice.
    vb.gpio_write(1, 1)
    fake_tcp.drop_connections()
    vb.gpio_write(1, 0)
    assert [r["level"] for r in fake_tcp.of("gpio.write")] == [1, 0]


def test_a_write_cut_off_mid_call_is_not_sent_again(vb, fake_tcp):
    import socket

    def cut(req):
        for c in list(fake_tcp.conns):
            try:
                c.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass  # already shut by an earlier cut
        return {}

    fake_tcp.on("gpio.write", cut)
    with pytest.raises(OSError):
        vb.gpio_write(1, 1)
    assert len(fake_tcp.of("gpio.write")) == 1
    # A read goes again once: cut the first time, answered the second.
    seen = []

    def read(req):
        seen.append(1)
        if len(seen) == 1:
            cut(req)
        return {"level": 1}

    fake_tcp.on("gpio.read", read)
    assert vb.gpio_read(1) == 1
    assert len(seen) == 2


def test_an_os_error_keeps_the_bridge_message(vb):
    e = vb._error({"type": "OSError", "errno": 121, "message": "[Errno 121] Remote I/O error"})
    assert e.args[0] == 121 and "Remote I/O" in str(e.args[1])
