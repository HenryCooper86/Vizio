"""The command-line tools of Vizio Lab's cameras and power: rpicam-hello,
rpicam-still, rpicam-vid (and their libcamera- names), v4l2-ctl, vcgencmd and
vizio-power. The scripts in lab/bin call these. Every one is a simulation: the
frames are a synthetic test scene and the volts are the catalog's figures.
"""

from __future__ import annotations

import argparse
import functools
import json
import os
import sys
import time

from . import camera, power, scene

SIM_NOTE = "Simulated by Vizio Lab: the frames are a synthetic test scene, not a real sensor's image."


def _tool(fn):
    """Run a tool, turning a bridge failure into a one-line error and exit 1."""
    @functools.wraps(fn)
    def run(argv=None):
        try:
            return fn(sys.argv[1:] if argv is None else argv) or 0
        except RuntimeError as e:
            print(f"ERROR: {e}", file=sys.stderr)
            return 1
        except OSError as e:
            print(f"ERROR: {e}", file=sys.stderr)
            return 1
    return run


def _prog() -> str:
    return os.path.basename(sys.argv[0]) or "rpicam"


def _parser(desc: str) -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog=_prog(), description=desc + " " + SIM_NOTE, allow_abbrev=False)
    return p


def _pick(index: int) -> camera.Camera:
    cams = camera.cameras()
    if not cams:
        raise RuntimeError("no cameras available (wire a camera to the board in the diagram)")
    if not 0 <= index < len(cams):
        raise RuntimeError(f"camera {index} is not available")
    return camera.Camera(cams[index])


def _common(p):
    p.add_argument("-t", "--timeout", type=int, default=None, help="milliseconds to run")
    p.add_argument("--camera", type=int, default=0, help="camera number (default 0)")
    p.add_argument("-n", "--nopreview", action="store_true", help="accepted; there is never a preview")
    p.add_argument("--width", type=int, default=None)
    p.add_argument("--height", type=int, default=None)


def _parse(p, argv):
    ns, rest = p.parse_known_args(argv)
    if rest:
        print(f"{_prog()}: ignoring options Vizio Lab does not emulate: {' '.join(rest)}", file=sys.stderr)
    return ns


def mode_line(c: camera.CameraInfo) -> str:
    return f"{c.camera} : {c.model} [{c.width}x{c.height}] (simulated camera {c.camera}, part {c.part_id})"


@_tool
def rpicam_hello(argv) -> int:
    p = _parser("Lists the cameras wired to the board, or runs a preview (not available here).")
    p.add_argument("--list-cameras", action="store_true")
    _common(p)
    ns = _parse(p, argv)
    if ns.list_cameras:
        cams = camera.cameras()
        if not cams:
            print("No cameras available!")
            return 0
        print("Available cameras\n-----------------")
        for c in cams:
            print(mode_line(c))
            print(f"    Modes: {c.width}x{c.height} [{c.fps:g} fps]")
        return 0
    print("Preview is not available in Vizio Lab (no display); nothing was shown. "
          "Use rpicam-still -o frame.png to save a frame.")
    return 0


@_tool
def rpicam_still(argv) -> int:
    p = _parser("Saves one frame of the test scene.")
    p.add_argument("-o", "--output", required=True, help="file to write (.png, .jpg, .bmp by extension)")
    _common(p)
    ns = _parse(p, argv)
    cam = _pick(ns.camera)
    f = cam.save(ns.output, width=ns.width, height=ns.height)
    print(f"Saved {ns.output}: {f.width}x{f.height}, frame {f.counter} (simulated)")
    return 0


@_tool
def rpicam_vid(argv) -> int:
    p = _parser("Writes frames of the test scene to a file as MJPEG: one JPEG after another, "
                "with no container. Runs in real time, at most 300 frames.")
    p.add_argument("-o", "--output", required=True)
    p.add_argument("--framerate", type=float, default=None)
    _common(p)
    ns = _parse(p, argv)
    cam = _pick(ns.camera)
    fps = ns.framerate or cam.info.fps or 30
    ms = 5000 if ns.timeout is None else ns.timeout
    frames = max(1, min(300, int(round(ms / 1000 * fps))))
    w = ns.width or min(cam.info.width, 1280)
    h = ns.height or min(cam.info.height, 720)
    from io import BytesIO
    from PIL import Image
    start = time.monotonic()
    with open(ns.output, "wb") as out:
        for i in range(frames):
            buf = BytesIO()
            Image.fromarray(cam.rgb(width=w, height=h), "RGB").save(buf, format="JPEG", quality=85)
            out.write(buf.getvalue())
            wait = start + (i + 1) / fps - time.monotonic()
            if wait > 0 and i + 1 < frames:
                time.sleep(wait)
    print(f"Wrote {frames} JPEG frames of {w}x{h} to {ns.output} (MJPEG, simulated)")
    return 0


@_tool
def v4l2_ctl(argv) -> int:
    p = argparse.ArgumentParser(prog="v4l2-ctl", allow_abbrev=False,
                                description="Lists the cameras as video devices. " + SIM_NOTE +
                                " Only --list-devices is emulated.")
    p.add_argument("--list-devices", "-l", action="store_true")
    ns, rest = p.parse_known_args(argv)
    if not ns.list_devices:
        print("v4l2-ctl: only --list-devices is emulated in Vizio Lab", file=sys.stderr)
        return 1
    for c in camera.cameras():
        print(f"{c.model} (vizio:camera{c.camera}):\n\t/dev/video{c.camera}\n")
    return 0


@_tool
def vcgencmd(argv) -> int:
    if not argv or argv[0] in ("-h", "--help", "help"):
        print("usage: vcgencmd measure_volts <id> | pmic_read_adc [EXT5V_V|BATT_V] | get_throttled\n\n"
              "Simulated by Vizio Lab. pmic_read_adc EXT5V_V is the volts of the 5 V rail that feeds the\n"
              "board in your design (the catalog's figure); BATT_V is the battery's. get_throttled is\n"
              "always 0x0. Other commands, and measure_volts, are not emulated.")
        return 0
    cmd, args = argv[0], argv[1:]
    if cmd == "get_throttled":
        print("throttled=0x0")
        return 0
    if cmd == "pmic_read_adc":
        rs = power.rails()
        wanted = args[0] if args else None
        rows = []
        sup = power.supply_rail(rs)
        if sup:
            rows.append(("EXT5V_V", 24, sup.volts))
        bat = power.battery_rail(rs)
        if bat:
            rows.append(("BATT_V", 25, bat.volts))
        if wanted:
            rows = [r for r in rows if r[0] == wanted]
            if not rows:
                print(f"{wanted} is not available (simulated: only a wired 5 V rail as EXT5V_V "
                      "and a battery as BATT_V)", file=sys.stderr)
                return 1
        for name, num, volts in rows:
            print(f"{name:>10} volt({num})={volts:.8f}V")
        return 0
    if cmd == "measure_volts":
        print("vcgencmd measure_volts: not emulated (Vizio Lab has no figure for the SoC rails); "
              "try vcgencmd pmic_read_adc EXT5V_V", file=sys.stderr)
        return 1
    print(f'error=1 error_msg="Command not registered" (vcgencmd {cmd}: not emulated in Vizio Lab)')
    return 1


@_tool
def vizio_power(argv) -> int:
    p = argparse.ArgumentParser(prog="vizio-power", allow_abbrev=False,
                                description="Prints the power rails of your design. Simulated by "
                                "Vizio Lab: volts are the catalog's figures (a battery's from a made-up "
                                "discharge curve), amps the power budget's typical load.")
    p.add_argument("--json", action="store_true")
    ns = p.parse_args(argv)
    rs = power.rails()
    if ns.json:
        print(json.dumps([{"partId": r.part_id, "name": r.name, "volts": r.volts, "amps": r.amps,
                           "charge": r.charge} for r in rs], indent=2))
        return 0
    if not rs:
        print("No power parts in the design.")
        return 0
    width = max(len(r.name) for r in rs + [power.Rail("", "Rail", 0, 0, None)])
    print(f"{'Rail':<{width}}  {'Volts':>7}  {'Amps':>6}  Charge")
    for r in rs:
        ch = "-" if r.charge is None else f"{r.charge:g} %"
        print(f"{r.name:<{width}}  {r.volts:>7.2f}  {r.amps:>6.2f}  {ch}")
    return 0
