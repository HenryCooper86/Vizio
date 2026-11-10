"""Run MicroPython's unix port against lab/mpy, for the test_mpy_*.py files."""

from __future__ import annotations

import os
import shutil
import subprocess
import textwrap
from pathlib import Path

import pytest

MPY_DIR = Path(os.environ.get("VIZIO_MPY_DIR") or Path(__file__).resolve().parents[2] / "mpy")
BIN_DIR = Path(os.environ.get("VIZIO_BIN_DIR") or Path(__file__).resolve().parents[2] / "bin")
MICROPYTHON = shutil.which("micropython")

needs_micropython = pytest.mark.skipif(
    MICROPYTHON is None, reason="micropython (the unix port) is not on PATH; the Pico image's pytest runs these"
)


def mpy_env(fake=None, **extra) -> dict:
    env = {k: v for k, v in os.environ.items() if not k.startswith("VIZIO_")}
    env["MICROPYPATH"] = f"{MPY_DIR}:.frozen:/usr/local/lib/micropython"
    env["VIZIO_PICO_PINS"] = str(extra.pop("pins_file", "/dev/null"))
    if fake is not None:
        env["VIZIO_BOARD_TCP"] = f"127.0.0.1:{fake.tcp_port}"
    env.update({k: str(v) for k, v in extra.items()})
    return env


def run_mpy(code: str, fake=None, cwd=None, timeout=20, **extra) -> subprocess.CompletedProcess:
    """micropython -c CODE with the lab's modules; returns the completed process (text)."""
    return subprocess.run(
        [MICROPYTHON, "-c", textwrap.dedent(code)],
        env=mpy_env(fake, **extra), cwd=cwd, capture_output=True, text=True, timeout=timeout,
        stdin=subprocess.DEVNULL,
    )
