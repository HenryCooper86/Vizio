// Warning copy (the backlog's Task 6): fixes name parts and sockets that
// exist, a supply that plugs into a part's own socket, cables as cables,
// every victim, and the supply actually on a rail.

import { describe, expect, it } from "vitest";
import { CATALOG, getPart, setTestParts } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { PORT_TYPE_LABEL, cableTypeFor, type PortType } from "../parts/ports";
import { runChecks } from "./index";
import { article } from "./rules/shared";
import {
  TEST_BENCH_SUPPLY,
  TEST_BOARD,
  TEST_BRIDGE,
  TEST_CAMERA,
  TEST_OTHER_BOARD,
  builder,
} from "./testing";

type Design = ReturnType<typeof builder>["design"];
const ofRule = (d: Design, rule: string) =>
  runChecks(d).filter((w) => w.rule === rule);
const todoOf = (d: Design, part: string) =>
  runChecks(d).find((w) => w.rule === "unfinished" && w.parts[0] === part);

const D457 = "realsense-d457";
const S100_BOARD = "rdk-s100-camera-board";
const GMSL_FIX =
  "Plug it into a GMSL mini-Fakra connector instead, like RDK S100 Camera Expansion Board's GMSL 1.";

describe("a plug that fits nothing names a socket the catalog has (dead ends, D)", () => {
  it("a D457 on a Raspberry Pi 5's CAM/DISP 0 is pointed to a GMSL socket, either way round", () => {
    for (const camFirst of [true, false]) {
      const b = builder();
      const pi = b.add("raspberry-pi-5");
      const cam = b.add(D457);
      if (camFirst) b.cable([cam, "gmsl"], [pi, "cam0"]);
      else b.cable([pi, "cam0"], [cam, "gmsl"]);
      const [w] = ofRule(b.design, "plug-fit");
      expect(w.fix, `camera first: ${camFirst}`).toBe(GMSL_FIX);
      // "Has no power" matches sockets through the cables that join them.
      expect(todoOf(b.design, cam)).toMatchObject({
        what: "Intel RealSense Depth Camera D457 has no power.",
        fix: "Plug GMSL (FAKRA) into an RDK S100 Camera Expansion Board.",
      });
    }
  });

  it("two D457s cabled together: no cable joins two FAKRA connectors", () => {
    const b = builder();
    const one = b.add(D457);
    const two = b.add(D457);
    b.cable([one, "gmsl"], [two, "gmsl"]);
    const [w] = ofRule(b.design, "plug-fit");
    expect(w).toMatchObject({
      what: "Intel RealSense Depth Camera D457 GMSL (FAKRA) and Intel RealSense Depth Camera D457 2 GMSL (FAKRA) don't take the same plug.",
      why: "No cable joins two FAKRA connectors (C-code, blue).",
      fix: GMSL_FIX,
    });
    for (const cam of [one, two])
      expect(todoOf(b.design, cam)?.fix).toBe(
        "Plug GMSL (FAKRA) into an RDK S100 Camera Expansion Board.",
      );
  });

  it("two camera boards' GMSL sockets cabled together: no cable joins two GMSL sockets", () => {
    const b = builder();
    const one = b.add(S100_BOARD);
    const two = b.add(S100_BOARD);
    b.cable([one, "gmsl1"], [two, "gmsl1"]);
    const [w] = ofRule(b.design, "plug-fit");
    expect(w.why).toBe("No cable joins two GMSL mini-Fakra connectors.");
    expect(w.fix).toBe(
      "Plug it into a FAKRA connector (C-code, blue) instead, like Intel RealSense Depth Camera D457's GMSL (FAKRA).",
    );
  });

  it("a camera made for one board is pointed to that board's socket, through the cable that joins them", () => {
    const cases: [string, string, string, string, string][] = [
      [
        "rdk-x3",
        "rdk-stereo-camera",
        "j1",
        "cam",
        "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1.",
      ],
      [
        "rdk-x3",
        "rdk-x5-camera-rs800w",
        "cam",
        "cam",
        "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1.",
      ],
      [
        "rdk-x3",
        "yahboom-imx219-camera",
        "cam",
        "cam",
        "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1.",
      ],
      [
        "rdk-x5",
        "rdk-x3-camera-rs400w",
        "cam",
        "cam1",
        "Plug it into a 24-pin CSI camera connector instead, like RDK X3's MIPI CSI.",
      ],
    ];
    for (const [board, camera, camPort, boardPort, fix] of cases) {
      const b = builder();
      const brd = b.add(board);
      const cam = b.add(camera);
      b.cable([cam, camPort], [brd, boardPort]);
      expect(ofRule(b.design, "plug-fit")[0].fix, `${camera} on ${board}`).toBe(
        fix,
      );
    }
  });

  // Ruling R2: every catalog port type, cabled to a board port of a type no
  // cable joins it to, either way round. The fix may name only a socket that
  // some other catalog part has and that a cable joins to the plug.
  it("sweep: no plug-fit fix names a socket nothing in the catalog offers the plug", () => {
    const types = Object.keys(PORT_TYPE_LABEL) as PortType[];
    // Longest label first, so "FAKRA connector" isn't found inside "GMSL mini-Fakra connector".
    const byLength = [...types].sort(
      (x, y) => PORT_TYPE_LABEL[y].length - PORT_TYPE_LABEL[x].length,
    );
    const named = (fix: string) => {
      let rest = fix;
      const found: PortType[] = [];
      for (const t of byLength)
        if (rest.includes(PORT_TYPE_LABEL[t])) {
          found.push(t);
          rest = rest.split(PORT_TYPE_LABEL[t]).join("");
        }
      return found;
    };
    let checked = 0;
    for (const t of types) {
      const plugs = CATALOG.flatMap((def) =>
        (def.ports ?? [])
          .filter((p) => p.type === t)
          .map((p) => ({ def, port: p })),
      );
      expect(plugs.length, t).toBeGreaterThan(0);
      const target = CATALOG.filter((d) => d.category === "Boards")
        .flatMap((def) => (def.ports ?? []).map((p) => ({ def, port: p })))
        .find((x) => x.port.type !== t && !cableTypeFor(t, x.port.type))!;
      for (const plug of plugs) {
        if (plug.def.id === target.def.id) continue;
        for (const plugFirst of [true, false]) {
          const b = builder();
          const x = b.add(plug.def.id);
          const y = b.add(target.def.id);
          if (plugFirst) b.cable([x, plug.port.id], [y, target.port.id]);
          else b.cable([y, target.port.id], [x, plug.port.id]);
          const [w] = ofRule(b.design, "plug-fit");
          const label = `${plug.def.id}:${plug.port.id} → ${target.def.id}:${target.port.id} (${plugFirst ? "plug first" : "board first"})`;
          expect(w, label).toBeDefined();
          if (/between them/.test(w.fix)) continue;
          // A catalog power supply whose plug fits names no socket (T6).
          const supply = /^Plug a power supply, such as the (.+?), into /.exec(
            w.fix,
          );
          if (supply) {
            const def = CATALOG.find((d) => d.name === supply[1]);
            expect(def?.category, `${label}: ${w.fix}`).toBe("Power");
            expect(
              (def?.ports ?? []).some((p) =>
                [plug, target].some((end) => cableTypeFor(end.port.type, p.type)),
              ),
              `${label}: ${w.fix}`,
            ).toBe(true);
            checked++;
            continue;
          }
          const types = named(w.fix);
          expect(types.length, `${label}: ${w.fix}`).toBe(1);
          const [u] = types;
          // One end's plug can be cabled to that socket, and another catalog
          // part has one.
          expect(
            [plug, target].some(
              (end) =>
                cableTypeFor(end.port.type, u) &&
                CATALOG.some(
                  (d) =>
                    d.id !== end.def.id &&
                    (d.ports ?? []).some((p) => p.type === u),
                ),
            ),
            `${label}: ${w.fix}`,
          ).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("a bridge already on the diagram is named (B12)", () => {
  it("names a placed adapter with both sides free, else the catalog part", () => {
    const b = builder();
    const x3 = b.add("rdk-x3");
    const cam = b.add("pi-camera-module-3");
    const id = b.cable([cam, "cam"], [x3, "cam"]);
    const fix = () =>
      ofRule(b.design, "plug-fit").find((w) => w.wires.includes(id))?.fix;
    expect(fix()).toBe("Put the RDK X3 Camera Adapter between them.");
    // A first adapter already in use (its 24PIN on another X3): another one.
    const used = b.add("rdk-x3-camera-adapter");
    const other = b.add("rdk-x3");
    b.cable([used, "csi24"], [other, "cam"]);
    expect(fix()).toBe("Put another RDK X3 Camera Adapter between them.");
    // Then a free one, by its name.
    b.add("rdk-x3-camera-adapter");
    expect(fix()).toBe("Put RDK X3 Camera Adapter 2 between them.");
  });

  it("a placed adapter that kept its catalog name takes “the”", () => {
    const b = builder();
    const x3 = b.add("rdk-x3");
    const cam = b.add("pi-camera-module-3");
    const adapter = b.add("rdk-x3-camera-adapter");
    b.cable([cam, "cam"], [x3, "cam"]);
    const [w] = ofRule(b.design, "plug-fit");
    expect(w.fix).toBe("Put the RDK X3 Camera Adapter between them.");
    b.rename(adapter, "Left adapter");
    expect(ofRule(b.design, "plug-fit")[0].fix).toBe(
      "Put Left adapter between them.",
    );
  });
});

describe("plug-fit's example socket (T6)", () => {
  it("a jack is never shown a plug as its example: a supply goes into it", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const pi = b.add("raspberry-pi-5");
    b.cable([s100, "jack"], [pi, "usb"]);
    expect(ofRule(b.design, "plug-fit")[0].fix).toBe(
      "Plug a power supply, such as the 12 V Power Supply, into RDK S100's DC jack instead.",
    );
  });

  it("a camera's connector is “the one on” the camera", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const s100 = b.add("rdk-s100");
    b.cable([pi, "cam0"], [s100, "jack"]);
    expect(ofRule(b.design, "plug-fit")[0].fix).toBe(
      "Plug it into a 15-pin CSI camera connector instead, like the one on the Raspberry Pi Camera Module 3.",
    );
  });
});

describe("an empty required port names where it goes (B14)", () => {
  const todos = (type: string) => {
    const b = builder();
    const part = b.add(type);
    return Object.fromEntries(
      runChecks(b.design)
        .filter((w) => w.rule === "unfinished" && w.parts[0] === part)
        .map((w) => [w.what, w.fix]),
    );
  };

  it("a part made for certain boards names the first one with a socket that fits", () => {
    expect(todos("rdk-x5-poe-module")).toEqual({
      "RDK X5 PoE Module PoE isn't connected yet.":
        "Plug PoE into an RDK X5's PoE header.",
    });
    expect(todos(S100_BOARD)).toEqual({
      "RDK S100 Camera Expansion Board S100 connector (J2000) isn't connected yet.":
        "Plug S100 connector (J2000) into an RDK S100's 100-pin camera expansion connector.",
    });
    expect(todos("rdk-stereo-camera")).toEqual({
      "RDK Stereo Camera Module J1 isn't connected yet.":
        "Plug J1 into an RDK X5's 22-pin CSI camera connector.",
      "RDK Stereo Camera Module J2 isn't connected yet.":
        "Plug J2 into an RDK X5's 22-pin CSI camera connector.",
    });
    // The Yahboom camera's list starts with the RDK X5; its RDK S100 has no
    // camera socket of its own (the camera board has).
    for (const [camera, fix] of [
      [
        "rdk-x5-camera-rs800w",
        "Plug Camera connector into an RDK X5's 22-pin CSI camera connector.",
      ],
      [
        "yahboom-imx219-camera",
        "Plug Camera connector into an RDK X5's 22-pin CSI camera connector.",
      ],
      [
        "rdk-x3-camera-rs400w",
        "Plug Camera connector into an RDK X3's 24-pin CSI camera connector.",
      ],
      [
        "rdk-x3-camera-rs800w",
        "Plug Camera connector into an RDK X3's 24-pin CSI camera connector.",
      ],
    ])
      expect(Object.values(todos(camera)), camera).toEqual([fix]);
  });

  it("with no list, it names the catalog parts whose socket fits: boards first, and a camera for an adapter's camera side", () => {
    // Backlog ruling R16: boards come before a socket of the camera's own
    // type, so the Raspberry Pi 5 leads (catalog order) rather than the X3
    // Module's 15-pin socket: no vendor source says the X3 Module takes the
    // IMX708.
    expect(todos("pi-camera-module-3")).toEqual({
      "Raspberry Pi Camera Module 3 Camera connector isn't connected yet.":
        "Plug Camera connector into a Raspberry Pi 5, an RDK X5, an RDK X3 Module or a Raspberry Pi 4 Model B.",
    });
    expect(todos(D457)).toEqual({
      "Intel RealSense Depth Camera D457 GMSL (FAKRA) isn't connected yet.":
        "Plug GMSL (FAKRA) into an RDK S100 Camera Expansion Board.",
    });
    expect(todos("rdk-x3-camera-adapter")).toEqual({
      "RDK X3 Camera Adapter 24PIN isn't connected yet.":
        "Plug 24PIN into an RDK X3's 24-pin CSI camera connector.",
      "RDK X3 Camera Adapter 15PIN isn't connected yet.":
        "Plug a Raspberry Pi Camera Module 3 into 15PIN.",
    });
  });

  it("with nothing that fits, it names the socket type", () => {
    // Test camera is made for Test board only, and Test board isn't here.
    setTestParts([TEST_CAMERA]);
    try {
      expect(todos("test-camera")).toEqual({
        "Test camera Camera ribbon isn't connected yet.":
          "Plug Camera ribbon into a 15-pin CSI camera connector.",
      });
    } finally {
      setTestParts(null);
    }
  });
});

describe("an unpowered part's fix (S100 jack, B39, B57)", () => {
  const fixAlone = (type: string, settings: Record<string, boolean>) => {
    const b = builder();
    const part = b.add(type, settings);
    return todoOf(b.design, part)?.fix;
  };

  it("an unpowered S100 is told to plug a 12 V Power Supply into its DC jack first", () => {
    expect(fixAlone("rdk-s100", { supply: false })).toBe(
      "Plug a 12 V Power Supply into its DC jack, turn on “Powered by its own supply” in its settings, or wire DC+ to a supply of 12–20 V.",
    );
  });

  // Ruling R8′: a supply made for the board (`madeFor`) is named; for any
  // other board it is "a USB-C power supply such as" it.
  // Backlog ruling R14: the wire clause gives the feed's range whenever no
  // catalog battery or regulator meets the draw (X5 4,500 mA, X3 2,500 mA,
  // over the LM2596's 1,500 mA), whatever the socket. The Pi 5's 800 mA
  // fits it.
  it("the RDK X5 is told to plug in its own power adapter", () => {
    expect(fixAlone("rdk-x5", { usb: false })).toBe(
      "Plug an RDK X5 Power Adapter into its USB-C power, turn on “Powered by USB” in its settings, or wire 5V (pin 2) to a supply of about 4.8–5.2 V.",
    );
  });

  it("other USB-C boards are told to plug in a USB-C power supply such as it", () => {
    expect(fixAlone("raspberry-pi-5", { usb: false })).toBe(
      "Plug a USB-C power supply such as the RDK X5 Power Adapter into its USB-C power, turn on “Powered by USB”, or wire 5V (pin 2) to a battery or regulator.",
    );
    expect(fixAlone("rdk-x3", { usb: false })).toBe(
      "Plug a USB-C power supply such as the RDK X5 Power Adapter into its USB-C power, turn on “Powered by USB”, or wire 5V (pin 2) to a supply of about 4.8–5.3 V.",
    );
  });

  it("a supply that can't give the board's draw isn't suggested for its socket (T6)", () => {
    // An RDK X5 that draws 6,000 mA: the X5 Power Adapter gives 5,000 mA.
    const x5 = getPart("rdk-x5")!;
    const hungry = {
      ...x5,
      id: "test-hungry-x5",
      name: "Test hungry X5",
      pins: (v: Record<string, string | number | boolean>) =>
        resolvePins(x5, v).map((p) =>
          p.drawMa ? { ...p, drawMa: { ...p.drawMa, value: 6000 } } : p,
        ),
    };
    setTestParts([hungry]);
    try {
      expect(fixAlone(hungry.id, { usb: false })).toBe(
        "Turn on “Powered by USB” in its settings, or wire 5V (pin 2) to a supply of about 4.8–5.2 V.",
      );
    } finally {
      setTestParts(null);
    }
  });

  it("a DC jack's generic supply is a supply with that plug (T6)", () => {
    // A twin of the S100 that the 12 V Power Supply isn't made for.
    const twin = { ...getPart("rdk-s100")!, id: "test-s100-twin", name: "Test S100 twin" };
    setTestParts([twin]);
    try {
      expect(fixAlone(twin.id, { supply: false })).toBe(
        "Plug a 12 V supply with a 6.0 × 2.5 mm plug into its DC jack, turn on “Powered by its own supply”, or wire DC+ to a supply of 12–20 V.",
      );
    } finally {
      setTestParts(null);
    }
  });

  it("a plugged power socket isn't suggested again", () => {
    // A USB-C lead between two boards' power sockets fills the socket. Then
    // nothing in the catalog can give the X5's 4,500 mA by wire (no battery,
    // and the LM2596 gives 1,500 mA), so the fix gives the range it needs.
    const b = builder();
    const x5 = b.add("rdk-x5", { usb: false });
    const pi = b.add("raspberry-pi-5", { usb: false });
    b.cable([x5, "usb"], [pi, "usb"]);
    expect(todoOf(b.design, x5)?.fix).toBe(
      "Turn on “Powered by USB” in its settings, or wire 5V (pin 2) to a supply of about 4.8–5.2 V.",
    );
    expect(todoOf(b.design, pi)?.fix).toBe(
      "Turn on “Powered by USB” in its settings, or wire 5V (pin 2) to a battery or regulator.",
    );
  });

  // B39: no catalog supply plugs in, no catalog battery fits 12 V, and a
  // buck converter can't make 12 V from any catalog battery.
  it("an unpowered X3 Module is told the supply it needs", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module", { supply: false });
    expect(todoOf(b.design, mod)).toMatchObject({
      fix: "Turn on “Powered by its own supply” in its settings, or wire DC+ to a supply of about 11.4–12.6 V.",
      estimate: true,
    });
  });

  it("boards a battery or a buck converter can feed keep “battery or regulator”", () => {
    for (const [board, fix] of [
      [
        "arduino-uno-r3",
        "Turn on “Powered by USB” in its settings, or wire 5V or VIN to a battery or regulator.",
      ],
      [
        "esp32-devkitc",
        "Turn on “Powered by USB” in its settings, or wire 3V3 or 5V to a battery or regulator.",
      ],
      [
        "pi-pico-2",
        "Turn on “Powered by USB” in its settings, or wire VSYS (pin 39) or VBUS (pin 40) to a battery or regulator.",
      ],
    ])
      expect(fixAlone(board, { usb: false }), board).toBe(fix);
  });

  it("an unpowered X5 with its PoE module mounted names the module's 5V (B57)", () => {
    const b = builder();
    const x5 = b.add("rdk-x5", { usb: false });
    const poe = b.add("rdk-x5-poe-module");
    b.cable([poe, "poe"], [x5, "poe"]);
    expect(todoOf(b.design, x5)?.fix).toBe(
      "Plug an RDK X5 Power Adapter into its USB-C power, turn on “Powered by USB” in its settings, or wire RDK X5 PoE Module's 5V to 5V (pin 2).",
    );
  });

  // Backlog ruling R13: only Power parts, and parts with a port made for the
  // board, are suggested; a maker wouldn't power a Pi 5 from another Pi's
  // header.
  it("a second Pi 5 is never told to wire to the first Pi 5's 5V (R13)", () => {
    const b = builder();
    b.add("raspberry-pi-5", { usb: true });
    const second = b.add("raspberry-pi-5", { usb: false });
    expect(todoOf(b.design, second)?.fix).toBe(
      "Plug a USB-C power supply such as the RDK X5 Power Adapter into its USB-C power, turn on “Powered by USB”, or wire 5V (pin 2) to a battery or regulator.",
    );
  });

  it("a PoE module that isn't mounted is never suggested as a supply (B56/B57)", () => {
    const b = builder();
    const x5 = b.add("rdk-x5", { usb: false });
    b.add("rdk-x5-poe-module");
    expect(todoOf(b.design, x5)?.fix).toBe(
      "Plug an RDK X5 Power Adapter into its USB-C power, turn on “Powered by USB” in its settings, or wire 5V (pin 2) to a supply of about 4.8–5.2 V.",
    );
  });
});

describe("power-wrong-place copy", () => {
  // A105: the source's own pin is never where to move the wire.
  it("a board's 3V3 on its own EN isn't told to move the wire to 3V3", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    b.wire([esp, "3v3"], [esp, "en"]);
    expect(ofRule(b.design, "power-wrong-place").map((w) => w.fix)).toEqual([
      "Take this wire off EN, since a supply only goes to power pins, never to signal pins.",
    ]);
  });

  it("a supply on a pin a switch leaves unconnected is on a signal pin (B48)", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [s100, "pin8"]);
    expect(ofRule(b.design, "power-wrong-place")).toEqual([
      expect.objectContaining({
        what: "4×AA battery pack's + is a power supply wired to RDK S100's UART2_TX (pin 8, off), a signal pin that “40PIN switch (SW6)” leaves unconnected.",
        why: "Signal pins aren't made to carry power, and a supply here can damage RDK S100.",
        fix: "Take this wire off UART2_TX (pin 8, off), since a supply only goes to power pins, never to signal pins.",
      }),
    ]);
  });

  it("a part with an unplugged required port is never a supply to move to (B56)", () => {
    const b = builder();
    b.add("rdk-x5-poe-module");
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [uno, "3v3"]);
    expect(ofRule(b.design, "power-wrong-place").map((w) => w.fix)).toEqual([
      "Move this wire to Arduino Uno R3's 5V, which gives 5 V.",
    ]);
  });

  it("two sources joined through a cable: take the cable out (C)", () => {
    const b = builder();
    const x5 = b.add("rdk-x5", { usb: false });
    const psu = b.add("rdk-x5-power-adapter");
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    b.cable([psu, "usb"], [x5, "usb"]);
    b.wire([pack, "plus"], [x5, "pin2"]);
    b.wire([pack, "minus"], [x5, "pin6"]);
    expect(ofRule(b.design, "power-wrong-place")).toEqual([
      expect.objectContaining({
        what: "Two power sources are tied together: RDK X5 Power Adapter's USB-C VBUS at 5 V and 4×AA battery pack's + at 4.8 V.",
        fix: "Power these parts from one source only: take the cable out of RDK X5's USB-C power or the wire off 4×AA battery pack's +.",
      }),
    ]);
  });

  // D-Robotics' schematic: "When reverting to using 12VDC power, please
  // disconnect the jumper cap from U112" (rdk-x3-module.ts).
  it("an X3 Module with U112 fitted that runs from its own supply is told to take the jumper off", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module", { u112: true });
    expect(ofRule(b.design, "power-wrong-place")).toEqual([
      {
        id: `power-wrong-place:${mod}:u112`,
        rule: "power-wrong-place",
        severity: "problem",
        what: "RDK X3 Module has its U112 jumper fitted while it runs from its own supply.",
        why: "Its maker says to take the U112 jumper off while “Powered by its own supply” is in use.",
        fix: "Take the U112 jumper off and turn off “U112 jumper fitted” in its settings, or turn off “Powered by its own supply”.",
        parts: [mod],
        wires: [],
        estimate: false,
      },
    ]);
    // Either setting off: nothing to say.
    const quiet: Record<string, boolean>[] = [
      { u112: false },
      { u112: true, supply: false },
    ];
    for (const settings of quiet) {
      const c = builder();
      c.add("rdk-x3-module", settings);
      expect(ofRule(c.design, "power-wrong-place"), JSON.stringify(settings)).toEqual([]);
    }
  });

  // The same rule with the 12 V wired to DC+ instead of the setting.
  it("an X3 Module with U112 fitted and a supply on DC+ is told to take the jumper off", () => {
    setTestParts([TEST_BENCH_SUPPLY]);
    try {
      const wired = (u112: boolean) => {
        const b = builder();
        const mod = b.add("rdk-x3-module", { supply: false, u112 });
        const bench = b.add("test-bench-supply");
        const plus = b.wire([bench, "plus"], [mod, "dc-12v"]);
        b.wire([bench, "minus"], [mod, "dc-gnd"]);
        return { b, mod, plus };
      };
      const { b, mod, plus } = wired(true);
      expect(ofRule(b.design, "power-wrong-place")).toEqual([
        {
          id: `power-wrong-place:${mod}:u112`,
          rule: "power-wrong-place",
          severity: "problem",
          what: "RDK X3 Module has its U112 jumper fitted while it runs from DC+.",
          why: "Its maker says to take the U112 jumper off while DC+ is in use.",
          fix: "Take the U112 jumper off and turn off “U112 jumper fitted” in its settings, or take the wire off RDK X3 Module's DC+.",
          parts: [mod],
          wires: [plus],
          estimate: false,
        },
      ]);
      expect(ofRule(wired(false).b.design, "power-wrong-place")).toEqual([]);
    } finally {
      setTestParts(null);
    }
  });

  it("an X3 Module on DC+ with U112 fitted and a supply on its 5V gets the maker's own reason", () => {
    setTestParts([TEST_BENCH_SUPPLY]);
    try {
      const b = builder();
      const mod = b.add("rdk-x3-module", { supply: false, u112: true });
      const bench = b.add("test-bench-supply");
      const pack = b.add("aa-pack-6");
      const buck = b.add("lm2596", { outVolts: 5 });
      b.wire([bench, "plus"], [mod, "dc-12v"]);
      b.wire([bench, "minus"], [mod, "dc-gnd"]);
      b.wire([pack, "plus"], [buck, "in_plus"]);
      b.wire([pack, "minus"], [buck, "in_minus"]);
      b.wire([buck, "out_plus"], [mod, "pin2"]);
      b.wire([buck, "out_minus"], [mod, "pin6"]);
      expect(ofRule(b.design, "power-wrong-place")).toEqual([
        expect.objectContaining({
          what: "RDK X3 Module's 5V (pin 2) gets power from LM2596 buck converter's OUT+, while RDK X3 Module also runs from DC+.",
          why: "RDK X3 Module already makes 5V (pin 2) from DC+, and its maker says to take the U112 jumper off while DC+ is in use.",
          fix: "Power RDK X3 Module one way only: take the wire off RDK X3 Module's DC+ or LM2596 buck converter's OUT+.",
          parts: [mod, buck],
        }),
      ]);
    } finally {
      setTestParts(null);
    }
  });
});

describe("motor on a board rail fed from outside (A106)", () => {
  it("names the supply actually on the rail", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const buck = b.add("lm2596");
    const pack = b.add("aa-pack-6");
    const motor = b.add("tt-gear-motor");
    b.wire([pack, "plus"], [buck, "in_plus"]);
    b.wire([pack, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [uno, "5v"]);
    b.wire([buck, "out_minus"], [uno, "gnd1"]);
    b.wire([motor, "m1"], [uno, "5v"]);
    expect(ofRule(b.design, "motor-on-pin")).toEqual([
      expect.objectContaining({
        what: "TT gear motor's M+ is wired straight to Arduino Uno R3's 5V.",
        why: "A motor can draw up to about 1,500 mA when it stalls, all from LM2596 buck converter's OUT+, and its noise can reset the board.",
        fix: "Drive it through a motor driver (L298N) powered from a battery.",
      }),
    ]);
  });
});

describe("voltage-mismatch names every victim (A107, B43)", () => {
  it("board to board: every board the level is too high for", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const pi = b.add("raspberry-pi-5");
    b.wire([uno, "d1"], [esp, "gpio3"]);
    b.wire([uno, "d1"], [pi, "pin10"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([
      expect.objectContaining({
        what: "If Arduino Uno R3's D1 sends signals to ESP32 DevKitC's RX (GPIO3) and Raspberry Pi 5's GPIO15 (pin 10), its 5 V level may damage both boards.",
        why: "Any of these pins may be set as an output in code, and ESP32 DevKitC's and Raspberry Pi 5's pins can't take 5 V.",
        fix: "Put the Logic level shifter (4-channel) between them: D1 → HV1 and HV2, LV1 → RX (GPIO3) and LV2 → GPIO15 (pin 10), with HV on 5 V and LV on 3.3 V.",
        parts: [uno, esp, pi],
        estimate: false,
      }),
    ]);
  });

  it("an output into a firm and an estimated victim: two clauses", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    const esp = b.add("esp32-devkitc");
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    b.wire([hc, "echo"], [esp, "gpio23"]);
    b.wire([hc, "echo"], [mod, "pin11"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([
      expect.objectContaining({
        what: "HC-SR04 ultrasonic sensor's Echo sends 5 V into ESP32 DevKitC's IO23, which can't take 5 V, and RDK X3 Module's GPIO17 (pin 11), which may not.",
        why: "Too much voltage can permanently damage these pins, or the whole ESP32 DevKitC and RDK X3 Module.",
        // One LV rail can't suit both levels: 3.3 V is too much for 1.8 V.
        fix: "Put one Logic level shifter (4-channel) per level, each with HV on 5 V: LV on 3.3 V for IO23, LV on 1.8 V for GPIO17 (pin 11); Echo → HV, each pin → LV.",
        parts: [hc, esp, mod],
        estimate: true,
      }),
    ]);
  });

  it("board to board with victims at two levels: one shifter per level", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    b.wire([uno, "d1"], [esp, "gpio3"]);
    b.wire([uno, "d1"], [mod, "pin11"]);
    const ws = ofRule(b.design, "voltage-mismatch");
    expect(ws).toEqual([
      expect.objectContaining({
        fix: "Put one Logic level shifter (4-channel) per level, each with HV on 5 V: LV on 3.3 V for RX (GPIO3), LV on 1.8 V for GPIO17 (pin 11); D1 → HV, each pin → LV.",
      }),
    ]);
  });

  it("victims at two levels with long pin names: the short form", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const esp2 = b.add("esp32-devkitc");
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    b.wire([uno, "d1"], [esp, "gpio36"]);
    b.wire([uno, "d1"], [esp2, "gpio39"]);
    b.wire([uno, "d1"], [mod, "pin3"]);
    const [w] = ofRule(b.design, "voltage-mismatch");
    expect(w.fix).toBe(
      "Put one Logic level shifter (4-channel) per level, each with HV on 5 V and LV on that level (3.3 V or 1.8 V), one channel per pin: D1 → HV and the pin → LV.",
    );
    expect(w.fix.length).toBeLessThanOrEqual(160);
  });
});

describe("too-much-current highlights the part its fix names (B65)", () => {
  it("the bus servo adapter whose DC+ the fix names is highlighted", () => {
    const b = builder();
    const bat = b.add("lipo-2s");
    const adapter = b.add("bus-servo-adapter");
    b.wire([bat, "plus"], [adapter, "dc-plus"]);
    b.wire([bat, "minus"], [adapter, "dc-minus"]);
    let prev: [string, string] = [adapter, "servo1"];
    const servos = [1, 2, 3].map(() => {
      const s = b.add("sts3215");
      b.cable(prev, [s, "bus1"]);
      prev = [s, "bus2"];
      return s;
    });
    const [w] = ofRule(b.design, "too-much-current");
    expect(w.fix).toMatch(/^Wire Bus Servo Adapter \(A\)'s DC\+/);
    expect(w.parts).toEqual([bat, ...servos, adapter]);
  });
});

describe("plug-fit for an accessory on a board it isn't made for", () => {
  // B54: the RDK X3 Module has 15-pin sockets of its own.
  it("an adapter on the X3 Module points its camera straight to the free 15-pin socket", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module");
    const cam = b.add("pi-camera-module-3");
    const adapter = b.add("rdk-x3-camera-adapter");
    b.cable([cam, "cam"], [adapter, "csi15"]);
    b.cable([adapter, "csi24"], [mod, "cam1"]);
    expect(ofRule(b.design, "plug-fit")).toEqual([
      expect.objectContaining({
        what: "RDK X3 Camera Adapter isn't made for RDK X3 Module.",
        fix: "Use it with RDK X3, or plug Raspberry Pi Camera Module 3 straight into RDK X3 Module's CAM0.",
      }),
    ]);
  });

  // B53: the noun follows the accessory's category, then its socket. The
  // S100 camera board is a helper too, but only the S100 has its socket, so
  // it never reaches this warning.
  it("a helper is an adapter, a camera socket a camera, anything else an accessory", () => {
    const usbAccessory = {
      ...TEST_CAMERA,
      id: "test-usb-accessory",
      name: "Test USB accessory",
      category: "Sensors" as const,
      ports: [
        {
          id: "usb",
          label: "USB-C",
          type: "usb-c" as const,
          worksWith: ["test-board"],
        },
      ],
    };
    const helper = {
      ...TEST_BRIDGE,
      ports: [{ ...TEST_BRIDGE.ports![0], worksWith: ["test-board"] }],
    };
    const otherWithUsb = {
      ...TEST_OTHER_BOARD,
      ports: [
        ...TEST_OTHER_BOARD.ports!,
        { id: "usb", label: "USB-C", type: "usb-c" as const },
      ],
    };
    setTestParts([TEST_BOARD, TEST_CAMERA, otherWithUsb, helper, usbAccessory]);
    try {
      const fixFor = (type: string, port: string, boardPort: string) => {
        const b = builder();
        const other = b.add("test-other-board");
        const acc = b.add(type);
        b.cable([acc, port], [other, boardPort]);
        return ofRule(b.design, "plug-fit")[0]?.fix;
      };
      expect(fixFor("test-bridge", "small", "cam")).toBe(
        "Use it with Test board, or pick an adapter made for Other board.",
      );
      expect(fixFor("test-camera", "cam", "cam")).toBe(
        "Use it with Test board, or pick a camera made for Other board.",
      );
      expect(fixFor("test-usb-accessory", "usb", "usb")).toBe(
        "Use it with Test board, or pick an accessory made for Other board.",
      );
    } finally {
      setTestParts(null);
    }
    expect(getPart(S100_BOARD)?.category).toBe("Helpers");
  });
});

describe("names in copy", () => {
  // A31: users' names stay whole; the 160-character limit is for catalog copy.
  it("a part renamed to 60 characters appears whole in what", () => {
    const b = builder();
    const hc = b.add("hc-sr04");
    const name = "Front bumper ultrasonic distance sensor, left side, mount 12";
    expect(name).toHaveLength(60);
    b.rename(hc, name);
    expect(todoOf(b.design, hc)?.what).toBe(
      `${name} still needs: VCC, GND, Trig, Echo.`,
    );
  });

  it("“a” or “an” follows the sound (B66)", () => {
    expect(article("USB hub")).toBe("a USB hub");
    expect(article("Universal joint")).toBe("a Universal joint");
    expect(article("User button")).toBe("a User button");
    expect(article("Umbrella")).toBe("an Umbrella");
    expect(article("STS3215 bus servo")).toBe("an STS3215 bus servo");
    expect(article("RDK X5")).toBe("an RDK X5");
    expect(article("Raspberry Pi 5")).toBe("a Raspberry Pi 5");
    expect(article("12 V Power Supply")).toBe("a 12 V Power Supply");
  });
});

// Fix round 1: catalog names only, every field stays within 160 characters.
describe("copy length over catalog combinations", () => {
  const within = (ws: ReturnType<typeof runChecks>, label: string) => {
    for (const w of ws)
      for (const field of [w.what, w.why, w.fix])
        expect(field.length, `${label}: ${field}`).toBeLessThanOrEqual(160);
  };
  const boards = CATALOG.filter((d) => d.category === "Boards");

  it("every board with its power setting off, alone (the plug-in fix)", () => {
    let checked = 0;
    for (const board of boards) {
      const setting = board.settings?.find(
        (x) => x.id === board.poweredBySetting,
      );
      if (!setting || setting.type !== "boolean") continue;
      const b = builder();
      b.add(board.id, { [setting.id]: !setting.default });
      const ws = runChecks(b.design);
      expect(ws.length, board.id).toBeGreaterThan(0);
      within(ws, board.id);
      checked++;
    }
    // The Raspberry Pi 5 and the RDK X3 among them.
    expect(checked).toBeGreaterThanOrEqual(10);
  });

  it("a motor on each board's supply pin fed by an LM2596 (A106)", () => {
    let checked = 0;
    for (const board of boards) {
      const pins = resolvePins(board, defaultSettings(board)).filter(
        (p) =>
          !p.port &&
          (p.kind === "power-rail" || p.kind === "power-out") &&
          p.volts,
      );
      for (const pin of pins) {
        const b = builder();
        const off = board.poweredBySetting
          ? { [board.poweredBySetting]: false }
          : {};
        const brd = b.add(board.id, off);
        const buck = b.add("lm2596", { outVolts: pin.volts!.value });
        const pack = b.add("aa-pack-6");
        const motor = b.add("tt-gear-motor");
        b.wire([pack, "plus"], [buck, "in_plus"]);
        b.wire([pack, "minus"], [buck, "in_minus"]);
        b.wire([buck, "out_plus"], [brd, pin.id]);
        b.wire([motor, "m1"], [brd, pin.id]);
        const ws = ofRule(b.design, "motor-on-pin");
        const label = `${board.id}:${pin.id}`;
        expect(ws, label).toHaveLength(1);
        expect(ws[0].why, label).toContain("LM2596 buck converter's OUT+");
        within(ws, label);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(15);
  });

  it("a 5 V board pin into one to four other boards' 3.3 V pins (A107)", () => {
    const firstIo = (type: string) => {
      const def = getPart(type)!;
      return resolvePins(def, defaultSettings(def)).find(
        (p) => p.kind === "io" && p.tolerant5V === false,
      )!.id;
    };
    const victims = boards.filter(
      (d) =>
        !["arduino-uno-r3", "arduino-nano"].includes(d.id) &&
        resolvePins(d, defaultSettings(d)).some(
          (p) => p.kind === "io" && p.tolerant5V === false,
        ),
    );
    expect(victims.length).toBeGreaterThanOrEqual(4);
    const combos = (n: number, from = 0): (typeof victims)[] =>
      n === 0
        ? [[]]
        : victims
            .slice(from)
            .flatMap((d, i) =>
              combos(n - 1, from + i + 1).map((rest) => [d, ...rest]),
            );
    let checked = 0;
    for (const src of ["arduino-uno-r3", "arduino-nano"])
      for (const set of [...combos(1), ...combos(2), ...combos(3), ...combos(4)]) {
        const b = builder();
        const s = b.add(src);
        const srcDef = getPart(src)!;
        const srcPin = resolvePins(srcDef, defaultSettings(srcDef)).find(
          (p) => p.kind === "io",
        )!.id;
        const ids = set.map((d) => {
          const id = b.add(d.id);
          b.wire([s, srcPin], [id, firstIo(d.id)]);
          return id;
        });
        const ws = ofRule(b.design, "voltage-mismatch");
        const label = `${src} → ${set.map((d) => d.id).join(", ")}`;
        expect(ws, label).toHaveLength(1);
        expect(ws[0].parts, label).toEqual([s, ...ids]);
        within(ws, label);
        checked++;
      }
    expect(checked).toBeGreaterThan(50);
  });

  // Backlog ruling R17: tied power sources are capped like A107's victims.
  // Every live supply pin of the parts whose names are longest, one per
  // part, tied together three to six at a time.
  it("three or more tied power sources stay within 160 characters (R17)", () => {
    const cands: { type: string; pin: string; on: Record<string, boolean>; n: number }[] = [];
    for (const def of CATALOG) {
      // Only parts that are live on their own: a breakout's regulator output (a sensor's 3Vo)
      // gives nothing until the breakout is fed, so it is no source here.
      if (!def.poweredBySetting && !def.alwaysPowered) continue;
      const on = def.poweredBySetting ? { [def.poweredBySetting]: true } : {};
      for (const p of resolvePins(def, { ...defaultSettings(def), ...on }))
        if (
          !p.port &&
          (p.kind === "power-out" || p.kind === "power-rail") &&
          p.volts
        )
          cands.push({ type: def.id, pin: p.id, on, n: def.name.length + p.label.length });
    }
    const seen = new Set<string>();
    const top = cands
      .sort((a, b) => b.n - a.n)
      .filter((c) => !seen.has(c.type) && Boolean(seen.add(c.type)))
      .slice(0, 11);
    const combos = (k: number, from = 0): (typeof top)[] =>
      k === 0
        ? [[]]
        : top
            .slice(from)
            .flatMap((c, i) => combos(k - 1, from + i + 1).map((r) => [c, ...r]));
    let checked = 0;
    for (const k of [3, 4, 5, 6])
      for (const set of combos(k)) {
        const b = builder();
        const ids = set.map((c) => b.add(c.type, c.on));
        for (let i = 1; i < ids.length; i++)
          b.wire([ids[0], set[0].pin], [ids[i], set[i].pin]);
        const ws = ofRule(b.design, "power-wrong-place").filter((w) =>
          w.what.includes("tied together"),
        );
        within(ws, set.map((c) => `${c.type}:${c.pin}`).join(", "));
        checked += ws.length;
      }
    expect(checked).toBeGreaterThan(100);
  });

  it("four tied sources name two and a count (R17)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    const pico = b.add("pi-pico-2");
    const uno2 = b.add("arduino-uno-r3");
    b.wire([pack, "plus"], [uno, "5v"]);
    b.wire([pico, "pin36"], [uno, "5v"]);
    b.wire([uno2, "3v3"], [uno, "5v"]);
    const found = ofRule(b.design, "power-wrong-place");
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "Several power sources are tied together: Arduino Uno R3's 5V at 5 V, 4×AA battery pack's + at 4.8 V and 2 others.",
    );
    expect(found[0].parts).toHaveLength(4);
  });

  it("each victim gets a shifter channel, named while the fix fits (T6)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const ids = ["esp32-devkitc", "raspberry-pi-5", "rdk-x5"].map((t) =>
      b.add(t),
    );
    b.wire([uno, "d1"], [ids[0], "gpio3"]);
    b.wire([uno, "d1"], [ids[1], "pin10"]);
    b.wire([uno, "d1"], [ids[2], "pin10"]);
    expect(ofRule(b.design, "voltage-mismatch")[0].fix).toBe(
      // Named, it would be 166 characters.
      "Put the Logic level shifter (4-channel) between them, one channel per pin: D1 → HV and the pin → LV, with HV on 5 V and LV on 3.3 V.",
    );
  });

  it("three victims name their boards; more than three name two and a count", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const ids = ["esp32-devkitc", "raspberry-pi-5", "rdk-x5"].map((t) =>
      b.add(t),
    );
    b.wire([uno, "d1"], [ids[0], "gpio3"]);
    b.wire([uno, "d1"], [ids[1], "pin10"]);
    b.wire([uno, "d1"], [ids[2], "pin10"]);
    expect(ofRule(b.design, "voltage-mismatch")[0]).toMatchObject({
      what: "If Arduino Uno R3's D1 sends signals to pins on ESP32 DevKitC, Raspberry Pi 5 and RDK X5, its 5 V level may damage these boards.",
      why: "Any of these pins may be set as an output in code, and these boards' pins can't take 5 V.",
    });
    const x3 = b.add("rdk-x3");
    b.wire([uno, "d1"], [x3, "pin10"]);
    expect(ofRule(b.design, "voltage-mismatch")[0].what).toBe(
      "If Arduino Uno R3's D1 sends signals to pins on ESP32 DevKitC, Raspberry Pi 5 and 2 other boards, its 5 V level may damage these boards.",
    );
  });
});
