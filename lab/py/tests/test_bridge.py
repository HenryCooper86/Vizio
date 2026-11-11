import errno
import json
import socket

import pytest

from conftest import BridgeError
from vizio_lab import bridge


def test_request_and_reply_shape(fake):
    fake.on("gpio.read", lambda r: {"level": 1})
    assert bridge.call("gpio.read", pin=7, numbering="board") == {"level": 1}
    assert fake.requests == [{"op": "gpio.read", "pin": 7, "numbering": "board"}]


def test_one_connection_shared(fake):
    for _ in range(5):
        bridge.call("hello")
    assert fake.connections == 1


def test_reconnects_once_after_a_drop(fake):
    bridge.call("hello")
    fake.drop_connections()
    assert bridge.call("hello")["board"] == "raspberry-pi-5"
    assert fake.connections == 2


def test_a_write_cut_off_mid_call_is_not_sent_again(fake):
    def cut(req):
        for c in list(fake.conns):
            try:
                c.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        return {}

    fake.on("gpio.write", cut)
    with pytest.raises(OSError):
        bridge.call("gpio.write", pin=7, level=1)
    assert len(fake.of("gpio.write")) == 1


def test_an_interrupted_call_never_leaves_its_reply_for_the_next(fake, monkeypatch):
    # Ctrl-C lands while the call waits for its reply.
    fake.on("gpio.read", lambda r: {"level": 1})
    fake.on("gpio.setup", lambda r: {})
    real = bridge._exchange
    state = {"first": True}

    def interrupted(line):
        if state["first"]:
            state["first"] = False
            bridge._sock = bridge._connect()
            bridge._sock.sendall(line)  # the request went; its reply is on the way
            raise KeyboardInterrupt
        return real(line)

    monkeypatch.setattr(bridge, "_exchange", interrupted)
    with pytest.raises(KeyboardInterrupt):
        bridge.call("gpio.read", pin=7)
    assert bridge.call("gpio.setup", pin=7, direction="out") == {}


def test_oserror_has_errno_and_no_doubled_prefix(fake):
    fake.on("i2c.write", lambda r: (_ for _ in ()).throw(
        BridgeError("OSError", "[Errno 121] Remote I/O error", 121)))
    with pytest.raises(OSError) as e:
        bridge.call("i2c.write", bus=1, addr=9, bytes=[0])
    assert e.value.errno == 121
    assert str(e.value) == "[Errno 121] Remote I/O error"


def test_file_not_found_keeps_filename(fake):
    with pytest.raises(FileNotFoundError) as e:
        bridge.call("i2c.scan", bus=7)
    assert e.value.errno == errno.ENOENT
    assert e.value.filename == "/dev/i2c-7"
    assert str(e.value) == "[Errno 2] No such file or directory: '/dev/i2c-7'"


@pytest.mark.parametrize("kind,exc", [("ValueError", ValueError), ("RuntimeError", RuntimeError)])
def test_value_and_runtime_errors(fake, kind, exc):
    fake.on("gpio.read", lambda r: (_ for _ in ()).throw(BridgeError(kind, "no such pin")))
    with pytest.raises(exc, match="no such pin"):
        bridge.call("gpio.read", pin=99, numbering="board")


def test_missing_socket_is_a_clear_runtime_error(monkeypatch, tmp_path):
    monkeypatch.setenv("VIZIO_BOARD_SOCK", "/tmp/vizio-no-such.sock")
    bridge.close()
    with pytest.raises(RuntimeError, match=r"Vizio Lab's board is not running \(no /tmp/vizio-no-such.sock\)"):
        bridge.call("hello")


def test_default_socket_path(monkeypatch):
    monkeypatch.delenv("VIZIO_BOARD_SOCK", raising=False)
    assert bridge.socket_path() == "/run/vizio/board.sock"


def test_threads_do_not_interleave(fake):
    import threading
    fake.on("gpio.read", lambda r: {"level": r["pin"] % 2})
    bad = []

    def work(n):
        for i in range(50):
            if bridge.call("gpio.read", pin=n, numbering="bcm")["level"] != n % 2:
                bad.append(n)

    ts = [threading.Thread(target=work, args=(n,)) for n in range(1, 5)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert not bad
