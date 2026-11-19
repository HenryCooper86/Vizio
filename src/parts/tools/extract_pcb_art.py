"""Makes src/parts/shapeData/pcbArt.ts (rulings R170): the top-side artwork of the
boards whose makers publish an Eagle board file, for the bench's PCB texture.

  python3 -I extract_pcb_art.py <dir with the .brd files> <out .ts>

Read from each file, nothing drawn by hand: the top copper's traces (signal
wires on layer 1), the top pads (each placed package's SMD pads and
through-hole pads, and the vias), and the top silkscreen (layer 21 wires,
circles and texts of the board and of each placed package). Coordinates are
millimetres from the lower-left corner of the board's outline (layer 20),
which is the frame the part's shape uses. Copper pours (polygons) and the
bottom side are left out.

The board files are their makers' and are licensed CC BY-SA (see LICENCES
below and THIRD_PARTY_NOTICES.md); the artwork taken from them is a
derivative and carries the same licence, which the generated file says.
Not a dependency of the site: it is run by hand when a board is added.
"""

import math
import os
import sys
import xml.etree.ElementTree as ET

BOARDS = {  # part id: (file, the work's name, its maker, its licence, where it is published)
    "arduino-uno-r3": ("UNO-TH_Rev3e.brd", "Arduino UNO R3", "Arduino", "CC BY-SA 4.0", "https://docs.arduino.cc/static/6bb7a3ca51ebee82a252f60c0b418787/A000066-cad-files.zip"),
    "arduino-nano": ("NanoV3.3.brd", "Arduino Nano", "Arduino", "CC BY-SA 4.0", "https://docs.arduino.cc/static/e3c4fe1f9bee7ec63df398422b3257f4/A000005-cad-files.zip"),
    "pca9685": ("pca.brd", "Adafruit 16-Channel PWM/Servo Driver PCB", "Adafruit Industries", "CC BY-SA 3.0", "https://github.com/adafruit/Adafruit-16-Channel-PWM-Servo-Driver-PCB"),
    "bme280": ("bme.brd", "Adafruit BME280 Breakout PCB", "Adafruit Industries", "CC BY-SA 3.0", "https://github.com/adafruit/Adafruit-BME280-Breakout-PCB"),
    "level-shifter-bss138": ("lls.brd", "Logic Level Converter", "SparkFun Electronics", "CC BY-SA 3.0", "https://github.com/sparkfun/Logic_Level_Converter"),
    "tb6612fng": ("SparkFun_Motor_Driver-TB6612FNG_v11c.brd", "SparkFun Motor Driver TB6612FNG", "SparkFun Electronics", "CC BY-SA 4.0", "https://cdn.sparkfun.com/assets/4/0/c/e/4/SparkFun_Motor_Driver-TB6612FNG_v11c.zip"),
}

SRC, OUT = sys.argv[1], sys.argv[2]
TOP, SILK, OUTLINE = "1", "21", "20"


def find(name):
    for root, _, files in os.walk(SRC):
        if name in files and "__MACOSX" not in root:
            return os.path.join(root, name)
    raise SystemExit(f"{name} not found under {SRC}")


def rot_of(s):
    """Eagle's rot attribute: (degrees, mirrored). "MR90" is mirrored (the bottom side)."""
    s = s or "R0"
    mirrored = "M" in s.split("R")[0]
    return float(s.split("R")[-1] or 0), mirrored


def turn(x, y, deg):
    a = math.radians(deg)
    return x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)


def arc(x1, y1, x2, y2, curve):
    """An Eagle arc (the angle swept from end 1 to end 2, counter-clockwise positive) as short segments."""
    a = math.radians(curve)
    chord = math.hypot(x2 - x1, y2 - y1)
    if chord < 1e-9 or abs(a) < 1e-6:
        return [(x1, y1, x2, y2)]
    r = chord / (2 * math.sin(abs(a) / 2))
    mx, my = (x1 + x2) / 2, (y1 + y2) / 2
    h = math.sqrt(max(r * r - (chord / 2) ** 2, 0))
    nx, ny = -(y2 - y1) / chord, (x2 - x1) / chord
    side = 1 if (a > 0) == (abs(a) < math.pi) else -1
    cx, cy = mx + side * h * nx, my + side * h * ny
    a0 = math.atan2(y1 - cy, x1 - cx)
    steps = max(2, int(abs(a) / math.radians(15)))
    pts = [(cx + r * math.cos(a0 + a * i / steps), cy + r * math.sin(a0 + a * i / steps)) for i in range(steps + 1)]
    return [(*pts[i], *pts[i + 1]) for i in range(steps)]


def extract(path):
    root = ET.parse(path).getroot()
    board = root.find(".//board")
    plain = board.find("plain")
    xs, ys = [], []
    for w in plain.findall("wire"):
        if w.get("layer") == OUTLINE:
            xs += [float(w.get("x1")), float(w.get("x2"))]
            ys += [float(w.get("y1")), float(w.get("y2"))]
    ox, oy = min(xs), min(ys)
    size = (max(xs) - ox, max(ys) - oy)
    traces, pads, rings, silk, texts = [], [], [], [], []

    def wires(node, place, into, layer):
        for w in node.findall("wire"):
            if w.get("layer") != layer:
                continue
            width = float(w.get("width") or 0.15) or 0.15
            a, b = place(float(w.get("x1")), float(w.get("y1"))), place(float(w.get("x2")), float(w.get("y2")))
            curve = float(w.get("curve") or 0)
            # A mirrored placement would turn an arc the other way; top-side packages are never mirrored.
            for x1, y1, x2, y2 in arc(*a, *b, curve):
                into.append((x1 - ox, y1 - oy, x2 - ox, y2 - oy, width))
        for c in node.findall("circle"):
            if c.get("layer") != layer:
                continue
            cx, cy = place(float(c.get("x")), float(c.get("y")))
            r, width = float(c.get("radius")), float(c.get("width") or 0.15) or 0.15
            pts = [(cx + r * math.cos(math.radians(t)), cy + r * math.sin(math.radians(t))) for t in range(0, 361, 20)]
            for i in range(len(pts) - 1):
                into.append((pts[i][0] - ox, pts[i][1] - oy, pts[i + 1][0] - ox, pts[i + 1][1] - oy, width))

    def text(node, place, deg, values):
        for t in node.findall("text"):
            if t.get("layer") != SILK or not (t.text or "").strip():
                continue
            s = t.text.strip()
            s = values.get(s.upper(), s) if s.startswith(">") else s
            if not s or s.startswith(">"):
                continue
            x, y = place(float(t.get("x")), float(t.get("y")))
            tdeg, _ = rot_of(t.get("rot"))
            texts.append((x - ox, y - oy, float(t.get("size") or 1.27), (tdeg + deg) % 360, s.replace("\n", " ")[:24]))

    ident = lambda x, y: (x, y)
    wires(plain, ident, silk, SILK)
    text(plain, ident, 0, {})

    for sig in board.findall("signals/signal"):
        wires(sig, ident, traces, TOP)
        for v in sig.findall("via"):
            drill = float(v.get("drill"))
            rings.append((float(v.get("x")) - ox, float(v.get("y")) - oy, float(v.get("diameter") or 0) or drill + 0.5, drill))

    packages = {}
    for lib in board.findall("libraries/library"):
        for p in lib.findall("packages/package"):
            packages[(lib.get("name"), p.get("name"))] = p
    for e in board.findall("elements/element"):
        pkg = packages.get((e.get("library"), e.get("package")))
        if pkg is None:
            continue
        ex, ey = float(e.get("x")), float(e.get("y"))
        deg, mirrored = rot_of(e.get("rot"))

        def place(x, y, ex=ex, ey=ey, deg=deg, mirrored=mirrored):
            if mirrored:
                x = -x
            x, y = turn(x, y, deg)
            return ex + x, ey + y

        # Through-hole pads show on both sides; everything else of a bottom-side package is left out.
        for p in pkg.findall("pad"):
            x, y = place(float(p.get("x")), float(p.get("y")))
            drill = float(p.get("drill"))
            rings.append((x - ox, y - oy, float(p.get("diameter") or 0) or drill * 1.6, drill))
        if mirrored:
            continue
        for s in pkg.findall("smd"):
            if s.get("layer") != TOP:
                continue
            x, y = place(float(s.get("x")), float(s.get("y")))
            sdeg, _ = rot_of(s.get("rot"))
            pads.append((x - ox, y - oy, float(s.get("dx")), float(s.get("dy")), (sdeg + deg) % 180))
        wires(pkg, place, silk, SILK)
        text(pkg, place, deg, {">NAME": e.get("name") or "", ">VALUE": ""})
    return size, traces, pads, rings, silk, texts


def flat(rows):
    return "[" + ",".join(f"{round(v, 2):g}" for row in rows for v in row) + "]"


out = [
    "// Generated by src/parts/tools/extract_pcb_art.py from the makers' Eagle board files; do not edit by hand.",
    "//",
    "// The top-side copper traces, pads and silkscreen of the boards whose makers publish their layout",
    "// (rulings R170). Unlike the rest of this repository, this file is NOT under the MIT licence: the",
    "// artwork is taken from the makers' board files and is licensed under the Creative Commons",
    "// Attribution-ShareAlike licence each entry names (see THIRD_PARTY_NOTICES.md). Changes made: only the",
    "// top side's traces, pads, vias and silkscreen are kept, arcs are made short segments, and the origin",
    "// is moved to the outline's lower-left corner.",
    "",
    'import type { PcbArt } from "../shapes";',
    "",
    "export const PCB_ART: Record<string, PcbArt> = {",
]
for part, (name, work, by, licence, url) in BOARDS.items():
    size, traces, pads, rings, silk, texts = extract(find(name))
    txt = "[" + ",".join(f"[{round(x, 2):g},{round(y, 2):g},{round(s, 2):g},{round(r):d},{__import__('json').dumps(t)}]" for x, y, s, r, t in texts) + "]"
    out.append(f'  "{part}": {{')
    out.append(f"    work: {__import__('json').dumps(work)},")
    out.append(f"    by: {__import__('json').dumps(by)},")
    out.append(f"    licence: {__import__('json').dumps(licence)},")
    out.append(f"    source: {__import__('json').dumps(url)},")
    out.append(f"    size: [{round(size[0], 2):g}, {round(size[1], 2):g}],")
    out.append(f"    traces: {flat(traces)},")
    out.append(f"    pads: {flat(pads)},")
    out.append(f"    rings: {flat(rings)},")
    out.append(f"    silk: {flat(silk)},")
    out.append(f"    texts: {txt},")
    out.append("  },")
    print(f"{part}: outline {size[0]:.2f} x {size[1]:.2f}, {len(traces)} trace segments, {len(pads)} pads, {len(rings)} rings, {len(silk)} silk segments, {len(texts)} texts")
out.append("};")
out.append("")
with open(OUT, "w") as f:
    f.write("\n".join(out))
