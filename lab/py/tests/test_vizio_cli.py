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
fqbn=""
while [ $# -gt 0 ]; do
  [ "$1" = "--output-dir" ] && out="$2"
  [ "$1" = "--build-path" ] && out="$2"
  [ "$1" = "--fqbn" ] && fqbn="$2"
  shift
done
mkdir -p "$out"
name="$(basename "$(dirname "$out")")"
case "$fqbn" in
  esp32:esp32:*) printf 'flash' > "$out/$name.ino.merged.bin" ;;
  *)
    elf="$out/$name.ino.elf"
    printf '#!/bin/sh\\necho ran\\n' > "$elf"
    chmod +x "$elf" ;;
esac
"""

# A stand-in for Espressif's QEMU: records its arguments.
FAKE_QEMU = """#!/bin/bash
printf '%s\\n' "$@" > "$FAKE_LOG.qemu"
echo "qemu ran"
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


def with_qemu(env, tmp_path):
    q = tmp_path / "fakebin" / "qemu-system-xtensa"
    q.write_text(FAKE_QEMU)
    q.chmod(0o755)
    return env


def sketch(tmp_path, name="blink"):
    d = tmp_path / name
    d.mkdir()
    (d / f"{name}.ino").write_text("void setup() {}\nvoid loop() {}\n")
    return d


def test_firmware_without_qemu_names_the_image_that_has_it(tmp_path, env):
    # Only the system's own tools beside the fake: a QEMU on this computer doesn't count.
    env["PATH"] = f"{tmp_path / 'fakebin'}:/usr/bin:/bin"
    d = sketch(tmp_path)
    r = vizio(env, "firmware", "build", str(d))
    assert r.returncode == 2
    assert "ghcr.io/henrycooper86/vizio-lab-esp32-qemu" in r.stderr
    assert calls(env) == []
    assert "vizio firmware" not in vizio(env, "help").stdout


def test_help_lists_firmware_when_qemu_is_there(tmp_path, env):
    with_qemu(env, tmp_path)
    out = vizio(env, "help").stdout
    assert "vizio firmware build [SKETCH]" in out and "vizio firmware run [SKETCH]" in out
    assert "serial only" in out


def test_firmware_build_uses_the_real_core_in_its_own_folder(tmp_path, env):
    with_qemu(env, tmp_path)
    d = sketch(tmp_path, "my [robot] sketch")
    r = vizio(env, "firmware", "build", str(d))
    assert r.returncode == 0, r.stderr
    (line,) = calls(env)
    assert line.startswith("compile --fqbn esp32:esp32:esp32 --board-options FlashMode=dio ")
    assert f"--build-path {d}/firmware {d}" in line
    assert (d / "firmware" / "my [robot] sketch.ino.merged.bin").is_file()
    assert "experimental" not in r.stderr


def test_firmware_on_the_s3_is_marked_experimental(tmp_path, env):
    with_qemu(env, tmp_path)
    env["VIZIO_BOARD"] = "esp32-s3-devkitc-1"
    d = sketch(tmp_path)
    r = vizio(env, "firmware", "run", str(d))
    assert r.returncode == 0, r.stderr
    assert "experimental" in r.stderr
    assert "--fqbn esp32:esp32:esp32s3" in calls(env)[0]
    args = Path(env["FAKE_LOG"] + ".qemu").read_text().splitlines()
    assert args[args.index("-machine") + 1] == "esp32s3"
    assert "driver=timer.esp32s3.timg,property=wdt_disable,value=true" in args


def test_firmware_run_builds_when_stale_and_boots_the_merged_image(tmp_path, env):
    with_qemu(env, tmp_path)
    d = sketch(tmp_path)
    r = vizio(env, "firmware", "run", str(d))
    assert r.returncode == 0 and "qemu ran" in r.stdout, r.stderr
    args = Path(env["FAKE_LOG"] + ".qemu").read_text().splitlines()
    assert args[args.index("-machine") + 1] == "esp32"
    assert args[args.index("-drive") + 1] == f"file={d}/firmware/blink.ino.merged.bin,if=mtd,format=raw"
    assert args[args.index("-chardev") + 1] == "stdio,id=c0,signal=on"
    assert args[args.index("-serial") + 1] == "chardev:c0"
    assert len(calls(env)) == 1
    # Up to date: booted again without a build.
    assert vizio(env, "firmware", "run", str(d)).returncode == 0
    assert len(calls(env)) == 1
    # Another board in the same folder: rebuilt for it.
    env["VIZIO_BOARD"] = "esp32-s3-devkitc-1"
    assert vizio(env, "firmware", "run", str(d)).returncode == 0
    assert len(calls(env)) == 2


def test_a_firmware_build_is_not_a_source_of_the_native_program(tmp_path, env):
    with_qemu(env, tmp_path)
    d = sketch(tmp_path)
    assert vizio(env, "run", str(d)).returncode == 0
    assert len(calls(env)) == 1
    later = time.time() + 10
    assert vizio(env, "firmware", "build", str(d)).returncode == 0
    os.utime(d / "firmware" / "blink.ino.merged.bin", (later, later))
    assert vizio(env, "run", str(d)).returncode == 0
    assert len(calls(env)) == 2  # the firmware build only
