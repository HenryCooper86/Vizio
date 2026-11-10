"""A fake bridge server: a thread on a Unix socket in a temp dir.

Each test gets `fake` with the requests it saw (`fake.requests`, ids removed),
scripted replies (`fake.on(op, fn)`), and a few useful defaults (levels, pulls,
i2c devices). A handler returns the reply fields, or raises BridgeError.
"""

from __future__ import annotations

import json
import os
import shutil
import socket
import tempfile
import threading

import pytest

from vizio_lab import bridge, gpio


class BridgeError(Exception):
    def __init__(self, type_, message, errno=None):
        self.type, self.message, self.errno = type_, message, errno


class FakeBridge:
    def __init__(self):
        # Short path: macOS limits a Unix socket path to about 100 bytes.
        self.dir = tempfile.mkdtemp(prefix="vz", dir="/tmp")
        self.path = os.path.join(self.dir, "b.sock")
        self.requests: list[dict] = []
        self.handlers: dict = {}
        self.levels: dict[tuple, int] = {}   # (numbering, pin) -> level to read
        self.pulls: dict[int, str | None] = {}
        self.i2c_addresses = [0x3C, 0x68]
        self.i2c_mem: dict[tuple, list[int]] = {}
        self.echo_us = 0
        self.lock = threading.Lock()
        self.conns: list[socket.socket] = []
        self.connections = 0
        self._srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self._srv.bind(self.path)
        self._srv.listen(8)
        self._alive = True
        threading.Thread(target=self._accept, daemon=True).start()

    def on(self, op, fn):
        self.handlers[op] = fn

    def of(self, op):
        with self.lock:
            return [r for r in self.requests if r["op"] == op]

    def drop_connections(self):
        for c in self.conns:
            try:
                c.shutdown(socket.SHUT_RDWR)
                c.close()
            except OSError:
                pass
        self.conns.clear()

    # -- server
    def _accept(self):
        while self._alive:
            try:
                c, _ = self._srv.accept()
            except OSError:
                return
            self.connections += 1
            self.conns.append(c)
            threading.Thread(target=self._serve, args=(c,), daemon=True).start()

    def _serve(self, c):
        f = c.makefile("rwb")
        try:
            for line in f:
                req = json.loads(line)
                rid = req.pop("id")
                with self.lock:
                    self.requests.append(req)
                try:
                    fields = self._handle(req)
                    reply = {"id": rid, "ok": True, **fields}
                except BridgeError as e:
                    reply = {"id": rid, "ok": False,
                             "error": {"type": e.type, "errno": e.errno, "message": e.message}}
                f.write((json.dumps(reply) + "\n").encode())
                f.flush()
        except (OSError, ValueError):
            pass

    def _handle(self, req):
        op = req["op"]
        if op in self.handlers:
            return self.handlers[op](req) or {}
        if op == "hello":
            return {"board": "raspberry-pi-5", "language": "gpiozero",
                    "pins": [], "i2c": [{"bus": 1}]}
        if op == "gpio.setup":
            self.pulls[req["pin"]] = req["pull"]
            return {}
        if op == "gpio.read":
            key = (req["numbering"], req["pin"])
            if key in self.levels:
                return {"level": self.levels[key]}
            return {"level": 1 if self.pulls.get(req["pin"]) == "up" else 0}
        if op == "i2c.scan":
            if req["bus"] != 1:
                raise BridgeError("FileNotFoundError",
                                  f"[Errno 2] No such file or directory: '/dev/i2c-{req['bus']}'", 2)
            return {"addresses": self.i2c_addresses}
        if op in ("i2c.write", "i2c.read"):
            if req["addr"] not in self.i2c_addresses:
                raise BridgeError("OSError", "[Errno 121] Remote I/O error", 121)
            if op == "i2c.read":
                mem = self.i2c_mem.get((req["addr"], req["reg"]), [0] * req["n"])
                return {"bytes": mem[: req["n"]]}
            return {}
        return {}  # gpio.write, pwm.set


@pytest.fixture
def fake(monkeypatch):
    f = FakeBridge()
    monkeypatch.setenv("VIZIO_BOARD_SOCK", f.path)
    bridge.close()
    yield f
    f._alive = False
    f.drop_connections()
    f._srv.close()
    bridge.close()
    shutil.rmtree(f.dir, ignore_errors=True)


@pytest.fixture(autouse=True)
def _fresh_gpio_state():
    # gpio keeps module state (mode, channels), as RPi.GPIO does per process.
    gpio._mode = None
    gpio._channels.clear()
    gpio._pwms.clear()
    gpio._echo.clear()
    gpio._detectors.clear()  # ends the poll thread on its next tick
    yield
    gpio._mode = None
    gpio._channels.clear()
    gpio._pwms.clear()
    gpio._echo.clear()
    gpio._detectors.clear()
