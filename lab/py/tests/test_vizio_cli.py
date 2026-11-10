"""lab/bin/vizio's build and stale check, with a fake arduino-cli that records its arguments."""

from __future__ import annotations

import os
import subprocess
import time
import shutil
from pathlib import Path

import pytest

# The script from the repository when the tests run there; inside an image, the installed one.
_REPO_BIN = Path(__file__).resolve().parents[2] / "bin" / "vizio"
BIN = _REPO_BIN if _REPO_BIN.exists() else Path(shutil.which("vizio") or "")
pytestmark = pytest.mark.skipif(not BIN.name, reason="lab/bin/vizio is neither in the tree nor on PATH")

FAKE = """#!/bin/bash
printf '%s\\n' "$*" >> "$FAKE_LOG"
out=""
while [ $# -gt 0 ]; do [ "$1" = "--output-dir" ] && out="$2"; shift; done
mkdir -p "$out"
elf="$out/$(basename "$(dirname "$out")").ino.elf"
printf '#!/bin/sh\\necho ran\\n' > "$elf"
chmod +x "$elf"
"""


@pytest.fixture
def env(tmp_path):
    bindir = tmp_path / "fakebin"
    bindir.mkdir()
    cli = bindir / "arduino-cli"
    cli.write_text(FAKE)
    cli.chmod(0o755)
    e = {**os.environ, "PATH": f"{bindir}:{os.environ['PATH']}", "VIZIO_LAB_FAMILY": "esp32",
         "VIZIO_BOARD": "esp32-devkitc", "FAKE_LOG": str(tmp_path / "log"), "HOME": str(tmp_path / "home")}
    return e


def vizio(env, *args):
    return subprocess.run(["bash", str(BIN), *args], env=env, capture_output=True, text=True, timeout=30)


def calls(env):
    p = Path(env["FAKE_LOG"])
    return p.read_text().splitlines() if p.exists() else []


def test_build_takes_a_folder_with_a_bracket_and_a_space(tmp_path, env):
    d = tmp_path / "my [robot] sketch"
    d.mkdir()
    (d / "my [robot] sketch.ino").write_text("void setup() {}\nvoid loop() {}\n")
    r = vizio(env, "build", str(d))
    assert r.returncode == 0, r.stderr
    (line,) = calls(env)
    assert f"--output-dir {d}/out {d}" in line
    assert (d / "out").is_dir()


def test_run_rebuilds_only_when_a_source_is_newer_than_the_output(tmp_path, env):
    d = tmp_path / "odd [1] name"
    d.mkdir()
    ino = d / "odd [1] name.ino"
    ino.write_text("void setup() {}\n")
    r = vizio(env, "run", str(d))
    assert r.returncode == 0 and "ran" in r.stdout, r.stderr
    assert len(calls(env)) == 1  # no program yet: built
    r = vizio(env, "run", str(d))
    assert r.returncode == 0 and "ran" in r.stdout, r.stderr
    assert len(calls(env)) == 1  # up to date: not built again
    later = time.time() + 5
    os.utime(ino, (later, later))
    assert vizio(env, "run", str(d)).returncode == 0
    assert len(calls(env)) == 2  # the source is newer: rebuilt
    # The rebuilt program is newer again; a file in out/ never counts as a source.
    elf = d / "out" / "odd [1] name.ino.elf"
    os.utime(elf, (later + 5, later + 5))
    (d / "out" / "junk.txt").write_text("x")
    later += 20
    os.utime(d / "out" / "junk.txt", (later, later))
    assert vizio(env, "run", str(d)).returncode == 0
    assert len(calls(env)) == 2
