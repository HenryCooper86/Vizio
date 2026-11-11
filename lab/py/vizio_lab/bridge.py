"""Client of the board bridge: a Unix socket served by the Vizio Lab companion.

Wire format: one JSON object per line. A request is {"id", "op", ...fields};
the reply is {"id", "ok": true, ...fields} or
{"id", "ok": false, "error": {"type", "errno", "message"}}.

One connection is shared by every thread in the process. A call holds a lock
from send to reply, so replies never interleave. The connection is opened on
first use and reopened when the companion drops it (a design update or restart
does not kill a maker's Python): before the send when it went while idle, and
once more for a read cut off mid-call. A write cut off mid-call may have been
delivered, so it fails instead of going twice. A call interrupted between send
and reply (Ctrl-C) closes the connection, so its late reply can never answer
the next call.
"""

from __future__ import annotations

import errno as _errno
import json
import os
import re
import select
import socket
import threading

DEFAULT_SOCK = "/run/vizio/board.sock"

_lock = threading.Lock()
_sock: socket.socket | None = None
_buf = b""
_next_id = 0


def socket_path() -> str:
    # Read at call time so tests (and a maker) can point at another socket.
    return os.environ.get("VIZIO_BOARD_SOCK") or DEFAULT_SOCK


def _not_running(path: str) -> RuntimeError:
    return RuntimeError(f"Vizio Lab's board is not running (no {path})")


def _connect() -> socket.socket:
    path = socket_path()
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        s.connect(path)
    except (FileNotFoundError, ConnectionRefusedError):
        s.close()
        raise _not_running(path) from None
    return s


def _drop() -> None:
    global _sock, _buf
    if _sock is not None:
        try:
            _sock.close()
        except OSError:
            pass
    _sock = None
    _buf = b""


def close() -> None:
    """Close the shared connection (the next call reconnects)."""
    with _lock:
        _drop()


# Ops that only read: safe to send again if the connection drops mid-call.
# A write that may have been delivered is never re-sent. (lab/mpy/vizio_board.py
# keeps the same list.)
_READ_OPS = ("hello", "gpio.read", "adc.read", "i2c.scan", "power.list", "avr.status")


def _is_read(op: str) -> bool:
    return op in _READ_OPS or op.startswith("camera.")


def _stale() -> bool:
    """True when the peer closed the connection while it sat idle: no reply is
    pending between calls, so a readable socket is a closed one."""
    try:
        return bool(select.select([_sock], [], [], 0)[0])
    except (OSError, ValueError):
        return True


def _exchange(line: bytes) -> bytes:
    global _sock, _buf
    if _sock is not None and _stale():
        # Nothing was sent on it, so reconnecting before the send is safe for any op.
        _drop()
    if _sock is None:
        _sock = _connect()
    _sock.sendall(line)
    while b"\n" not in _buf:
        chunk = _sock.recv(65536)
        if not chunk:
            raise ConnectionResetError("bridge closed the connection")
        _buf += chunk
    reply, _, _buf = _buf.partition(b"\n")
    return reply


def _error(err: dict) -> Exception:
    """Rebuild the Python exception the real library would have raised."""
    kind = err.get("type")
    msg = str(err.get("message", ""))
    num = err.get("errno")
    # The companion sends the full text ("[Errno 121] Remote I/O error").
    # OSError(errno, text) prints its own "[Errno N]" prefix, so strip ours,
    # or the maker would see it twice.
    text = re.sub(r"^\[Errno \d+\] ", "", msg)
    if kind == "FileNotFoundError":
        # "No such file or directory: '/dev/i2c-5'": the file name is a
        # separate argument in a real FileNotFoundError.
        m = re.match(r"^(.*?): '(.*)'$", text)
        if m:
            return FileNotFoundError(_errno.ENOENT, m.group(1), m.group(2))
        return FileNotFoundError(_errno.ENOENT, text)
    if kind == "OSError":
        return OSError(num if isinstance(num, int) else _errno.EIO, text)
    if kind == "ValueError":
        return ValueError(msg)
    return RuntimeError(msg)


def call(op: str, **fields) -> dict:
    """Send one request, return the reply's fields (without id/ok)."""
    global _next_id
    with _lock:
        _next_id += 1
        rid = _next_id
        line = (json.dumps({"id": rid, "op": op, **fields}) + "\n").encode()
        try:
            raw = _exchange(line)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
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
    if not reply.get("ok"):
        raise _error(reply.get("error") or {})
    return {k: v for k, v in reply.items() if k not in ("id", "ok")}
