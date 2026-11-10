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
        self._requests: list[dict] = []
        self.handlers: dict = {}
        self.levels: dict[tuple, int] = {}   # (numbering, pin) -> level to read
        self.pulls: dict[int, str | None] = {}
        self.i2c_addresses = [0x3C, 0x68]
        self.i2c_mem: dict[tuple, list[int]] = {}
        self.echo_us = 0
        # cameras and power (Task 2.6)
        self.cameras = [
            {"camera": 0, "partId": "cam1", "name": "Pi Camera 3", "model": "imx708",
             "width": 640, "height": 480, "fps": 30, "depth": False},
            {"camera": 1, "partId": "cam2", "name": "RealSense D457", "model": "Intel RealSense D457",
             "width": 640, "height": 400, "fps": 30, "depth": True},
        ]
        self.light = 80
        self.distance_cm = 100
        self.counter = 12
        self.rails = [
            {"partId": "psu", "name": "12 V Power Supply", "volts": 12, "amps": 0.8, "charge": None, "board": False},
            {"partId": "buck", "name": "LM2596", "volts": 5, "amps": 0.6, "charge": None, "board": True},
            {"partId": "bat", "name": "2S LiPo", "volts": 7.4, "amps": 0.2, "charge": 50, "board": False},
        ]
        self.lock = threading.Lock()
        self.conns: list[socket.socket] = []
        self.connections = 0
        self._srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self._srv.bind(self.path)
        self._srv.listen(8)
        self._alive = True
        self._thread = threading.Thread(target=self._accept, daemon=True)
        self._thread.start()

    def on(self, op, fn):
        self.handlers[op] = fn

    def serve_tcp(self) -> int:
        """Also serve on 127.0.0.1 (a free port), for clients without AF_UNIX
        (MicroPython's unix port). Same handlers, same request log."""
        self._tcp = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._tcp.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._tcp.bind(("127.0.0.1", 0))
        self._tcp.listen(8)
        self._tcp_thread = threading.Thread(target=self._accept, args=(self._tcp,), daemon=True)
        self._tcp_thread.start()
        return self._tcp.getsockname()[1]

    @property
    def requests(self) -> list[dict]:
        # Read under the server thread's lock: the lock is the memory barrier
        # that makes its appends visible here. Without it the list can read
        # empty right after a reply arrived, seen under QEMU user emulation
        # (the amd64 half of the published image, built on an arm64 Mac).
        with self.lock:
            return list(self._requests)

    def of(self, op):
        return [r for r in self.requests if r["op"] == op]

    def close(self):
        """Stop serving: wake the accept thread and wait for it.

        Closing the listening socket alone leaves the thread blocked in
        accept() on the old file. Under QEMU user emulation (the amd64 half
        of the published image, built on an arm64 Mac) the next fork
        interrupts that accept and QEMU restarts it by fd number, which the
        next test's server has reused, so the stale thread stole the
        subprocess's connection and answered it from the wrong fixture.
        """
        self._alive = False
        try:
            self._srv.shutdown(socket.SHUT_RDWR)  # makes accept() return
        except OSError:
            pass
        self._srv.close()
        self._thread.join(5)
        tcp = getattr(self, "_tcp", None)
        if tcp is not None:
            try:
                tcp.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            tcp.close()
            self._tcp_thread.join(5)
        self.drop_connections()

    def drop_connections(self):
        for c in self.conns:
            try:
                c.shutdown(socket.SHUT_RDWR)
                c.close()
            except OSError:
                pass
        self.conns.clear()

    # -- server
    def _accept(self, srv=None):
        srv = srv or self._srv
        while self._alive:
            try:
                c, _ = srv.accept()
            except OSError:
                return
            if not self._alive:
                c.close()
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
                    self._requests.append(req)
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
        if op == "camera.list":
            return {"cameras": self.cameras}
        if op == "camera.frame":
            cams = [c for c in self.cameras if c["camera"] == req["camera"]]
            if not cams:
                raise BridgeError("ValueError", f"no camera {req['camera']}")
            c = cams[0]
            return {"width": c["width"], "height": c["height"], "light": self.light,
                    "distanceCm": self.distance_cm if c["depth"] else None, "counter": self.counter}
        if op == "power.list":
            return {"rails": self.rails}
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
    f.close()
    bridge.close()
    shutil.rmtree(f.dir, ignore_errors=True)


@pytest.fixture
def fake_tcp(monkeypatch):
    """The fake bridge also on 127.0.0.1: VIZIO_BOARD_TCP points at it."""
    f = FakeBridge()
    port = f.serve_tcp()
    monkeypatch.setenv("VIZIO_BOARD_TCP", f"127.0.0.1:{port}")
    f.tcp_port = port
    yield f
    f.close()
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
