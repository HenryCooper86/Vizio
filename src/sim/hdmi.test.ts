// R201: the HDMI micro OLED HUD kit on a board's HDMI port, through the
// checks (plug fit, unfinished, ready), the simulation and its shells, and
// the starter program.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { programPlan } from "../program/plan";
import { starterProgram } from "../program/starterProgram";
import { planConnection } from "../connect/plan";
import { workOut } from "../wiring/pairs";
import { getPart } from "../parts/catalog";
import { HDMI_DISPLAYS } from "./devices/hdmiDisplay";
import { simModel } from "./model";
import { pythonRepl } from "./pyRepl";

const KIT = "micro-oled-hdmi-kit";

/** A supply on the kit's two leads: a 1S LiPo, whose 3.7 V is inside the sheet's 3.6–5 V. */
function powerKit(b: ReturnType<typeof builder>, kit: string) {
  const cell = b.add("lipo-1s");
  b.wire([cell, "plus"], [kit, "vin"]);
  b.wire([cell, "minus"], [kit, "gnd"]);
}

/** A board with the kit on `port`, the kit powered on its leads. */
function hud(boardType: string, port: string, powered = true) {
  const b = builder();
  const board = b.add(boardType);
  const kit = b.add(KIT);
  b.cable([board, port], [kit, "hdmi"]);
  if (powered) powerKit(b, kit);
  return { d: b.design, board, kit, b };
}

const shell = (d: Design, boardId: string, lang: Lang = "en") => {
  const board = simModel(d, runChecks(d), boardId);
  return { sh: pythonRepl(board, d, lang)!, board };
};

describe("the HUD kit on a board's HDMI port", () => {
  it("is ready with no warning on every board with an HDMI port, through the cable that fits", () => {
    for (const [type, port] of [
      ["raspberry-pi-5", "hdmi0"],
      ["raspberry-pi-5", "hdmi1"],
      ["raspberry-pi-4", "hdmi0"],
      ["rdk-x5", "hdmi"],
      ["rdk-x3", "hdmi"],
      ["rdk-x3-module", "hdmi"],
      ["rdk-s100", "hdmi"],
    ]) {
      const { d, kit } = hud(type, port);
      const w = runChecks(d);
      expect(w.filter((x) => x.parts.includes(kit)), `${type} ${port}`).toEqual([]);
      expect(readyParts(d, w).has(kit), `${type} ${port}`).toBe(true);
    }
  });

  it("is unfinished without its picture or without power, and isn't ready", () => {
    const b = builder();
    const kit = b.add(KIT);
    powerKit(b, kit);
    const w = runChecks(b.design);
    expect(w.some((x) => x.rule === "unfinished" && x.parts.includes(kit))).toBe(true);
    expect(readyParts(b.design, w).has(kit)).toBe(false);

    const { d, kit: k2 } = hud("raspberry-pi-5", "hdmi0", false);
    const w2 = runChecks(d);
    expect(w2.some((x) => x.rule === "unfinished" && x.parts.includes(k2))).toBe(true);
    expect(readyParts(d, w2).has(k2)).toBe(false);
  });

  it("is simulated with a test picture at the panel's size, and its status says it isn't the desktop", () => {
    const { d, board, kit } = hud("raspberry-pi-5", "hdmi0");
    const m = simModel(d, runChecks(d), board);
    const sd = m.devices.find((x) => x.part.id === kit)!;
    expect(sd.why).toBeNull();
    expect(sd.pins).toEqual([]);
    expect(sd.device!.scene).toEqual([]);
    expect(sd.device!.visual(0)).toEqual({ kind: "hdmi", width: 1920, height: 1080, lines: [] });
    expect(HDMI_DISPLAYS.has(KIT)).toBe(true);
  });

  it("isn't simulated while it has no power", () => {
    const { d, board, kit } = hud("raspberry-pi-5", "hdmi0", false);
    const sd = simModel(d, runChecks(d), board).devices.find((x) => x.part.id === kit)!;
    expect(sd.device).toBeNull();
    expect(sd.why?.status).toBe("not-ready");
  });
});

describe("vizio.hdmi in the scripted Python consoles", () => {
  it("shows text over the test picture on a Pi 5 (gpiozero), and clears it", () => {
    const { d, board, kit } = hud("raspberry-pi-5", "hdmi0");
    const { sh, board: m } = shell(d, board);
    const out = sh.run('vizio.hdmi.show("Speed 12 km/h\\nBattery 80 %")');
    expect(out).toEqual([
      "HDMI display 1920×1080: 2 lines over a test picture. Simulated: a real one shows what the board draws, its desktop or console.",
    ]);
    const v = m.devices.find((x) => x.part.id === kit)!.device!.visual(m.now());
    expect(v).toEqual({ kind: "hdmi", width: 1920, height: 1080, lines: ["Speed 12 km/h", "Battery 80 %"] });
    expect(sh.run("vizio.hdmi.clear()")).toEqual([]);
    expect(m.devices.find((x) => x.part.id === kit)!.device!.visual(m.now())).toMatchObject({ lines: [] });
    expect(sh.run("help()").join("\n")).toContain("vizio.hdmi.show()");
  });

  it("keeps six lines of forty characters", () => {
    const { d, board, kit } = hud("rdk-x5", "hdmi");
    const { sh, board: m } = shell(d, board);
    sh.run(`vizio.hdmi.show("${"x".repeat(50)}\\n2\\n3\\n4\\n5\\n6\\n7\\n8")`);
    const v = m.devices.find((x) => x.part.id === kit)!.device!.visual(m.now());
    if (v.kind !== "hdmi") throw new Error(v.kind);
    expect(v.lines).toEqual(["x".repeat(40), "2", "3", "4", "5", "6"]);
  });

  it("says so when no display is cabled, or when it isn't live, in English and in Chinese", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    expect(shell(b.design, pi).sh.run('vizio.hdmi.show("hi")')).toEqual(["OSError: No HDMI display is cabled to this board's HDMI port."]);
    const zh = shell(b.design, pi, "zh").sh.run('vizio.hdmi.show("hi")')[0];
    expect(zh).toBe("OSError: 这块板子的 HDMI 接口上没有用线缆接 HDMI 显示屏。");
    const { d, board } = hud("raspberry-pi-5", "hdmi0", false);
    expect(shell(d, board).sh.run('vizio.hdmi.show("hi")')[0]).toMatch(/^OSError: Micro OLED HDMI Kit \(0\.71-inch\) is not live/);
    const live = hud("raspberry-pi-5", "hdmi0");
    const line = shell(live.d, live.board, "zh").sh.run('vizio.hdmi.show("你好")')[0];
    expect(line).toMatch(/^HDMI 显示屏 1920×1080：在测试画面上显示 1 行文字。/);
    expect(strayEnglish(line)).toEqual([]);
  });
});

describe("rule 9 on HDMI cables", () => {
  it("two boards' HDMI outputs: both send a picture, and the fix names the HUD kit's input", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const x5 = b.add("rdk-x5");
    b.cable([pi, "hdmi0"], [x5, "hdmi"]);
    const w = runChecks(b.design).filter((x) => x.rule === "plug-fit");
    expect(w).toHaveLength(1);
    expect(w[0].what).toBe("Raspberry Pi 5 HDMI0 and RDK X5 HDMI both send a picture.");
    expect(w[0].fix).toBe("Plug one end into a display's HDMI input instead, such as Micro OLED HDMI Kit (0.71-inch)'s Micro-HDMI in.");
    expect(w[0].severity).toBe("problem");
  });

  it("two displays' inputs: both take a picture, and the fix names a board's HDMI port", () => {
    const b = builder();
    const a = b.add(KIT);
    const c = b.add(KIT);
    b.cable([a, "hdmi"], [c, "hdmi"]);
    const w = runChecks(b.design).filter((x) => x.rule === "plug-fit");
    expect(w).toHaveLength(1);
    expect(w[0].what).toMatch(/both take a picture\.$/);
    expect(w[0].fix).toMatch(/^Plug one end into a board's HDMI port instead, such as Raspberry Pi 5's HDMI0\.$/);
  });

  it("a camera ribbon in an HDMI port doesn't fit, and the fix moves the plug to a socket that takes it", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    b.cable([pi, "hdmi0"], [cam, "cam"]);
    const w = runChecks(b.design).filter((x) => x.rule === "plug-fit");
    expect(w).toHaveLength(1);
    expect(w[0].what).toBe("Raspberry Pi 5 HDMI0 and Raspberry Pi Camera Module 3 Camera connector don't take the same plug.");
    expect(w[0].why).toBe("A micro-HDMI port can't connect to a 15-pin CSI camera connector.");
    expect(w[0].fix).toMatch(/CAM\/DISP 0/);
  });

  it("the kit's HDMI input on a board's USB-C power port: the fix names the board's free micro-HDMI port, never another output", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const kit = b.add(KIT);
    b.cable([pi, "usb"], [kit, "hdmi"]);
    const w = runChecks(b.design).filter((x) => x.rule === "plug-fit");
    expect(w).toHaveLength(1);
    expect(w[0].fix).toBe("Plug it into a micro-HDMI port instead, like Raspberry Pi 5's HDMI0.");
  });

  it("speaks Chinese with no stray English", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const x5 = b.add("rdk-x5");
    b.cable([pi, "hdmi0"], [x5, "hdmi"]);
    const [w] = runChecks(b.design, "zh").filter((x) => x.rule === "plug-fit");
    for (const t of [w.what, w.why, w.fix]) expect(strayEnglish(t, PART_TEXT_NAMES), t).toEqual([]);
  });
});

describe("the starter program, Connect it for me and the wiring guides", () => {
  it("the program leaves the kit out with its reason", () => {
    const { d, board, kit } = hud("raspberry-pi-5", "hdmi0");
    const plan = programPlan(d, board, "en")!;
    expect(plan.left).toContainEqual({ id: kit, reason: { why: "hdmi" } });
    const text = starterProgram(d, board, "en");
    if (text) expect(text.code).toContain("an HDMI display shows the board's desktop or console");
  });

  it("Connect it for me wires its power leads, and no wiring guide is made for it, since a page can't give its cable", () => {
    const { d, kit, board } = hud("raspberry-pi-5", "hdmi0", false);
    const plan = planConnection(d, kit);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.wires.map((w) => [w.from.pin, w.to.part === board ? w.to.pin : "?"]).sort()).toEqual([
      ["gnd", "pin6"],
      ["vin", "pin2"],
    ]);
    expect(runChecks(plan.design)).toEqual([]);
    for (const board of ["raspberry-pi-5", "arduino-uno-r3", "pi-pico-2"]) expect(workOut(getPart(KIT)!, getPart(board)!)).toBeNull();
  });
});
