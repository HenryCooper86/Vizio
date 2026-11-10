import os
import subprocess
import sys

SCRIPT = os.path.join(os.path.dirname(__file__), "..", "bin", "i2cdetect")


def run(fake, *args):
    env = dict(os.environ, VIZIO_BOARD_SOCK=fake.path)
    return subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True, env=env, timeout=20)


def test_grid_layout(fake):
    r = run(fake, "-y", "1")
    assert r.returncode == 0
    lines = r.stdout.split("\n")
    assert lines[0] == "     0  1  2  3  4  5  6  7  8  9  a  b  c  d  e  f"
    assert lines[1] == "00:" + " " * 10 + "-- -- -- -- -- -- -- -- -- -- -- -- -- "
    assert lines[4] == "30: -- -- -- -- -- -- -- -- -- -- -- -- 3c -- -- -- "
    assert lines[7] == "60: -- -- -- -- -- -- -- -- 68 -- -- -- -- -- -- -- "
    assert lines[8] == "70: -- -- -- -- -- -- -- --                         "
    assert len([l for l in lines if l]) == 9
    assert "UU" not in r.stdout
    assert fake.requests == [{"op": "i2c.scan", "bus": 1}]


def test_missing_bus(fake):
    r = run(fake, "-y", "3")
    assert r.returncode == 1
    assert "/dev/i2c-3" in r.stderr and r.stdout == ""


def test_list_buses(fake):
    r = run(fake, "-l")
    assert r.returncode == 0
    assert r.stdout.startswith("i2c-1\t")


def test_no_board(tmp_path):
    env = dict(os.environ, VIZIO_BOARD_SOCK="/tmp/vizio-none.sock")
    r = subprocess.run([sys.executable, SCRIPT, "-y", "1"], capture_output=True, text=True, env=env, timeout=20)
    assert r.returncode == 1 and "not running" in r.stderr
