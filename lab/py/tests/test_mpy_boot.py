"""_boot.py, the vizio-pico supervisor and the vizio command, on the real
MicroPython unix port. Skipped when the binary isn't on PATH."""

from __future__ import annotations

import os
import subprocess

from mpy_helpers import BIN_DIR, MICROPYTHON, MPY_DIR, mpy_env, needs_micropython

pytestmark = needs_micropython

BOOT = "import _boot; _boot.run(globals()); del _boot"


def boot(cwd, fake=None, stdin="", timeout=20, **extra):
    """micropython -i with _boot, stdin given (EOF ends the REPL, like Ctrl-D)."""
    return subprocess.run(
        [MICROPYTHON, "-i", "-c", BOOT], cwd=cwd, env=mpy_env(fake, **extra),
        input=stdin, capture_output=True, text=True, timeout=timeout,
    )


def test_boot_runs_boot_then_main_and_leaves_the_names_for_the_repl(tmp_path, fake_tcp):
    (tmp_path / "boot.py").write_text("order = ['boot']\n")
    (tmp_path / "main.py").write_text("order.append('main')\nprint('main ran', __name__)\n")
    p = boot(tmp_path, fake_tcp, stdin="print(order)\n")
    assert "main ran __main__" in p.stdout
    assert "['boot', 'main']" in p.stdout
    assert p.returncode == 0


def test_boot_without_files_goes_straight_to_the_repl(tmp_path, fake_tcp):
    p = boot(tmp_path, fake_tcp, stdin="print(1 + 1)\n")
    assert "2" in p.stdout and p.returncode == 0


def test_an_error_prints_a_traceback_with_the_file_name_and_the_repl_follows(tmp_path, fake_tcp):
    (tmp_path / "main.py").write_text("x = 1\nraise ValueError('boom')\n")
    p = boot(tmp_path, fake_tcp, stdin="print(x)\n")
    assert "Traceback (most recent call last):" in p.stderr + p.stdout
    assert 'File "main.py", line 2' in p.stderr + p.stdout
    assert "ValueError: boom" in p.stderr + p.stdout
    assert "1" in p.stdout


def test_a_failed_boot_py_stops_the_chain(tmp_path, fake_tcp):
    (tmp_path / "boot.py").write_text("1/0\n")
    (tmp_path / "main.py").write_text("print('should not run')\n")
    p = boot(tmp_path, fake_tcp)
    assert "ZeroDivisionError" in p.stderr + p.stdout
    assert "should not run" not in p.stdout


def test_no_autorun_skips_main(tmp_path, fake_tcp):
    (tmp_path / "main.py").write_text("print('should not run')\n")
    p = boot(tmp_path, fake_tcp, VIZIO_PICO_AUTORUN="0")
    assert "should not run" not in p.stdout


def test_a_file_named_by_vizio_pico_main_runs_instead_of_main(tmp_path, fake_tcp):
    (tmp_path / "main.py").write_text("print('main')\n")
    (tmp_path / "blink.py").write_text("print('blink')\n")
    p = boot(tmp_path, fake_tcp, VIZIO_PICO_MAIN="blink.py")
    assert "blink" in p.stdout and "main" not in p.stdout


def test_soft_reset_in_main_exits_70(tmp_path, fake_tcp):
    (tmp_path / "main.py").write_text("import machine\nmachine.soft_reset()\n")
    assert boot(tmp_path, fake_tcp).returncode == 70


def supervise(tmp_path, fake, *args, timeout=30, **extra):
    env = mpy_env(fake, VIZIO_PICO_HOME=tmp_path, VIZIO_PICO_QUIT_ON_EOF=0, **extra)
    env["PATH"] = f"{os.path.dirname(MICROPYTHON)}:{BIN_DIR}:{env['PATH']}"
    return env, args


def test_the_supervisor_reboots_on_soft_reset_and_leaves_on_another_code(tmp_path, fake_tcp):
    marker = tmp_path / "ran-once"
    (tmp_path / "main.py").write_text(
        "import os, sys, machine\n"
        f"m = {str(marker)!r}\n"
        "try:\n"
        "    open(m)\n"
        "except OSError:\n"
        "    open(m, 'w').close()\n"
        "    print('first run')\n"
        "    machine.soft_reset()\n"
        "print('second run')\n"
        "machine._exit(5)\n"
    )
    env, _ = supervise(tmp_path, fake_tcp)
    p = subprocess.run(["bash", str(BIN_DIR / "vizio-pico")], env=env, capture_output=True, text=True,
                       stdin=subprocess.DEVNULL, timeout=30)
    out = p.stdout
    assert out.index("first run") < out.index("MPY: soft reboot") < out.index("second run")
    assert "MPY: exited with code 5" in out
    assert p.returncode == 5


def test_ctrl_d_reboots_then_a_quick_second_one_leaves(tmp_path, fake_tcp):
    (tmp_path / "main.py").write_text("print('hello from main')\n")
    env, _ = supervise(tmp_path, fake_tcp)
    # stdin at EOF is Ctrl-D every time: the first exit is a soft reboot, the second (within 2 s) leaves.
    p = subprocess.run(["bash", str(BIN_DIR / "vizio-pico")], env=env, capture_output=True, text=True,
                       stdin=subprocess.DEVNULL, timeout=30)
    assert p.stdout.count("hello from main") == 2
    assert p.stdout.count("MPY: soft reboot") == 1
    assert p.returncode == 0


def test_vizio_build_checks_every_py_file(tmp_path, fake_tcp):
    mpycross = subprocess.run(["which", "mpy-cross"], capture_output=True, text=True).stdout.strip()
    if not mpycross:
        import pytest
        pytest.skip("mpy-cross is not on PATH")
    (tmp_path / "good.py").write_text("print(1)\n")
    env, _ = supervise(tmp_path, fake_tcp, VIZIO_LAB_FAMILY="pico")
    run = lambda *a: subprocess.run(["bash", str(BIN_DIR / "vizio"), *a], env=env, capture_output=True, text=True, timeout=30)
    p = run("build")
    assert p.returncode == 0 and "1 files OK" in p.stdout
    (tmp_path / "bad.py").write_text("def (:\n")
    p = run("build")
    assert p.returncode == 1
    assert "bad.py" in p.stderr and "1 of 2 files have errors" in p.stderr


def test_vizio_for_another_family_says_not_in_this_image(tmp_path):
    env = mpy_env(VIZIO_LAB_FAMILY="avr")
    p = subprocess.run(["bash", str(BIN_DIR / "vizio"), "build"], env=env, capture_output=True, text=True)
    assert p.returncode == 2 and "not in this image" in p.stderr


def test_vizio_help_for_pico(tmp_path):
    env = mpy_env(VIZIO_LAB_FAMILY="pico")
    p = subprocess.run(["bash", str(BIN_DIR / "vizio"), "help"], env=env, capture_output=True, text=True)
    assert p.returncode == 0
    for word in ("build", "run", "repl"):
        assert f"vizio {word}" in p.stdout


def test_the_mpy_directory_has_the_modules():
    for name in ("machine.py", "vizio_board.py", "vizio.py", "rp2.py", "neopixel.py", "dht.py", "_boot.py"):
        assert (MPY_DIR / name).is_file(), name


def test_the_driven_pins_file_defaults_to_the_homes_dot_vizio(tmp_path, fake_tcp):
    env = mpy_env(fake_tcp)
    del env["VIZIO_PICO_PINS"]
    env["HOME"] = str(tmp_path)
    code = "from machine import Pin; Pin(15, Pin.OUT).value(1)"
    for _ in range(2):  # the folder is made once, then used
        subprocess.run([MICROPYTHON, "-c", code], env=env, cwd=tmp_path, capture_output=True, text=True, timeout=20, check=True)
    assert (tmp_path / ".vizio" / "pins").read_text().split() == ["15"] * 2
