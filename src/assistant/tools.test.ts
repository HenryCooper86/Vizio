// The assistant's tools (R154, R213): every one over Vizio's own data, none
// reaching the network; the ones that edit change only the draft.

import { afterEach, describe, expect, it } from "vitest";
import { addPart, addWire, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { resetCustomParts } from "../parts/customRegistry";
import { SKILLS } from "./skills";
import { TOOLS, createExecutor, designText } from "./tools";

afterEach(() => resetCustomParts());

function bench() {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 });
  const sonar = addPart(uno.design, "hc-sr04", { x: 400, y: 0 });
  return { d: sonar.design, uno: uno.partId!, sonar: sonar.partId! };
}

const exec = (d: Design, canEdit = true) => {
  let draft = d;
  const run = createExecutor({ getDraft: () => draft, setDraft: (n) => (draft = n), lang: "en", canEdit });
  return { run, draft: () => draft };
};

describe("tools", () => {
  it("every tool has a name, a description and a closed object schema", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(["search_parts", "get_part", "get_design", "run_checks", "apply_edits", "connect_for_me", "pin_setup_code", "starter_program", "read_skill"]);
    for (const t of TOOLS) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.input_schema).toMatchObject({ type: "object", additionalProperties: false });
    }
    const ops = (TOOLS.find((t) => t.name === "apply_edits")!.input_schema as { properties: { ops: { items: { properties: { op: { enum: string[] } } } } } }).properties.ops.items.properties.op.enum;
    expect(ops).toEqual(expect.arrayContaining(["replace_part", "set_color", "make_part"]));
    expect(TOOLS.find((t) => t.name === "apply_edits")!.description).toMatch(/replace_part[\s\S]*set_color[\s\S]*make_part/);
  });

  it("search finds parts by what they are, with the id to use", () => {
    const { run } = exec(bench().d);
    expect(run("search_parts", { query: "servo" }).text).toMatch(/^- sg90: SG90 micro servo \[Motors\]/m);
    expect(run("search_parts", { query: "ultrasonic distance" }).text).toContain("hc-sr04");
    expect(run("search_parts", { query: "zzzz" }).text).toMatch(/No part matches/);
  });

  it("search also finds an own part made earlier in this request", () => {
    const { run } = exec(bench().d);
    run("apply_edits", { ops: [{ op: "make_part", spec: { name: "Zorbtron probe", category: "Sensors", pins: [{ label: "GND", kind: "ground" }] } }] });
    expect(run("search_parts", { query: "zorbtron" }).text).toMatch(/^- custom-[0-9a-f-]+: Zorbtron probe \[Sensors\] \(the maker's own part\)/m);
  });

  it("a part's sheet gives every pin with its catalog figures, and the pins for asked settings", () => {
    const { run } = exec(bench().d);
    const sheet = run("get_part", { type: "hc-sr04" }).text;
    expect(sheet).toMatch(/^HC-SR04 ultrasonic sensor \(type hc-sr04, Sensors\)/);
    expect(sheet).toMatch(/- vcc = "VCC": power-in; accepts [\d.]+–[\d.]+ V; draws up to [\d.]+ mA/);
    expect(sheet).toMatch(/- trig = "Trig": input/);
    expect(run("get_part", { type: "nope" })).toMatchObject({ isError: true });
    // A part whose pins follow a setting: the ws2812b strip's or any part with a settings list.
    const withSettings = run("get_part", { type: "l298n" }).text;
    expect(withSettings).toMatch(/Pins below are for the default settings/);
    expect(run("get_part", { type: "hc-sr04", settings: { nope: 1 } })).toMatchObject({ isError: true, text: expect.stringMatching(/has no setting "nope"/) });
    expect(run("get_part", { type: "hc-sr04", settings: [] })).toMatchObject({ isError: true });
  });

  it("apply_edits changes the draft only, and answers with the checks after and the operations' notes", () => {
    const { d, uno, sonar } = bench();
    const { run, draft } = exec(d);
    const r = run("apply_edits", { ops: [{ op: "connect", from: { part: "HC-SR04 ultrasonic sensor", pin: "VCC" }, to: { part: "Arduino Uno R3", pin: "5V" } }] });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/Applied 1 operation\(s\) to the draft[\s\S]*Checks now: /);
    expect(draft().wires).toHaveLength(1);
    expect(d.wires).toHaveLength(0);
    expect(run("get_design", {}).text).toContain('HC-SR04 ultrasonic sensor [vcc "VCC"] — Arduino Uno R3 [5v "5V"]');
    const bad = run("apply_edits", { ops: [{ op: "remove_part", part: "nobody" }] });
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toMatch(/Batch rejected, nothing applied/);
    expect(draft().parts).toHaveLength(2);
    const swap = run("apply_edits", { ops: [{ op: "replace_part", part: uno, type: "arduino-nano" }] });
    expect(swap.text).toContain("- kept: Arduino Uno R3 5V → Arduino Nano +5V (by pin id; the wire goes to HC-SR04 ultrasonic sensor VCC)");
    expect(draft().parts.find((p) => p.id === uno)!.type).toBe("arduino-nano");
    expect(draft().parts.find((p) => p.id === sonar)!.type).toBe("hc-sr04");
  });

  it("a read-only design refuses edits and still answers reads", () => {
    const { run, draft } = exec(bench().d, false);
    expect(run("apply_edits", { ops: [{ op: "add_part", type: "sg90" }] })).toMatchObject({ isError: true });
    expect(run("connect_for_me", { part: "HC-SR04 ultrasonic sensor" })).toMatchObject({ isError: true });
    expect(draft().parts).toHaveLength(2);
    expect(draft().wires).toHaveLength(0);
    expect(run("run_checks", {}).isError).toBe(false);
  });

  it("refuses a board name two boards share, listing them by id, but takes an id", () => {
    const { d, uno } = bench();
    const two = addPart(d, "arduino-uno-r3", { x: 0, y: 300 });
    const same = renamePart(two.design, two.partId!, "Arduino Uno R3");
    const r = exec(same).run("pin_setup_code", { board: "arduino uno r3" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(`id ${uno}`);
    expect(r.text).toContain(`id ${two.partId}`);
    expect(r.text).toMatch(/More than one board/);
    expect(exec(same).run("pin_setup_code", { board: uno }).text).toMatch(/for Arduino Uno R3/);
  });

  it("gives the board's pin setup code, and says when there is no board", () => {
    const { d, uno, sonar } = bench();
    const wired = addWire(d, { part: sonar, pin: "trig" }, { part: uno, pin: "d9" }).design;
    expect(exec(wired).run("pin_setup_code", {}).text).toMatch(/for Arduino Uno R3:[\s\S]*9/);
    expect(exec(newDesign("Empty")).run("pin_setup_code", {})).toMatchObject({ isError: true });
    expect(exec(wired).run("pin_setup_code", { board: "Nope" })).toMatchObject({ isError: true, text: expect.stringMatching(/The boards are: Arduino Uno R3/) });
  });

  it("the design text names every id an operation takes", () => {
    const { d, uno } = bench();
    expect(designText(d, "en")).toContain(`"Arduino Uno R3" id ${uno}, type arduino-uno-r3`);
  });
});

describe("connect_for_me", () => {
  it("wires a part on the draft as Connect it for me does, and lists each wire as part pin — part pin", () => {
    const { d } = bench();
    const { run, draft } = exec(d);
    const r = run("connect_for_me", { part: "HC-SR04 ultrasonic sensor" });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/^Connect it for me, HC-SR04 ultrasonic sensor to Arduino Uno R3:/);
    expect(r.text).toMatch(/^- HC-SR04 ultrasonic sensor VCC — Arduino Uno R3 5V$/m);
    expect(r.text).toMatch(/^- HC-SR04 ultrasonic sensor Trig — Arduino Uno R3 D\d+$/m);
    expect(r.text).toMatch(/^- HC-SR04 ultrasonic sensor GND — Arduino Uno R3 GND$/m);
    expect(r.text).toContain("The part is finished");
    expect(draft().wires.length).toBeGreaterThanOrEqual(4);
    expect(d.wires).toHaveLength(0); // the design handed in is untouched
    // Again: nothing is missing, so it says so and changes nothing.
    const again = run("connect_for_me", { part: "HC-SR04 ultrasonic sensor" });
    expect(again).toMatchObject({ isError: false, text: expect.stringMatching(/did nothing for HC-SR04 ultrasonic sensor: nothing is missing/) });
  });

  it("adds the part a part needs, and says it; a pin it can't finish is left with its reason", () => {
    const esp = addPart(newDesign("Eyes"), "esp32-devkitc", { x: 0, y: 0 });
    const sonar = addPart(esp.design, "hc-sr04", { x: 400, y: 0 });
    const { run, draft } = exec(sonar.design);
    const r = run("connect_for_me", { part: sonar.partId! });
    expect(r.isError).toBe(false);
    // A 5 V Echo before a 3.3 V board: a level shifter comes in, and the wire runs through it.
    expect(r.text).toMatch(/^Parts added: Logic level shifter \(4-channel\)$/m);
    expect(r.text).toMatch(/^- HC-SR04 ultrasonic sensor Echo — Logic level shifter \(4-channel\) HV\d$/m);
    expect(draft().parts).toHaveLength(3);

    const uno = addPart(newDesign("Arm"), "arduino-uno-r3", { x: 0, y: 0 });
    const servo = addPart(uno.design, "mg996r", { x: 400, y: 0 });
    const left = exec(servo.design).run("connect_for_me", { part: servo.partId! }).text;
    expect(left).toMatch(/^- left MG996R servo V\+ \[check\]: every place for it would raise a warning \(it would raise: .+\)$/m);
  });

  it("refuses with the reason: a board, an unknown part, two boards", () => {
    const { d, uno } = bench();
    expect(exec(d).run("connect_for_me", { part: uno })).toMatchObject({ isError: true, text: expect.stringMatching(/it is a board/) });
    expect(exec(d).run("connect_for_me", { part: "Flux" })).toMatchObject({ isError: true, text: expect.stringMatching(/no part "Flux"/) });
    const two = addPart(d, "arduino-nano", { x: 0, y: 400 }).design;
    expect(exec(two).run("connect_for_me", { part: "HC-SR04 ultrasonic sensor" })).toMatchObject({ isError: true, text: expect.stringMatching(/more than one board[\s\S]*The boards are: Arduino Uno R3, Arduino Nano/) });
    const named = exec(two).run("connect_for_me", { part: "HC-SR04 ultrasonic sensor", board: "Arduino Nano" });
    expect(named.text).toMatch(/to Arduino Nano:/);
  });
});

describe("starter_program", () => {
  it("gives the program for a wired board, and says why there is none", () => {
    const { d, uno, sonar } = bench();
    let wired = d;
    for (const [a, b] of [["vcc", "5v"], ["gnd", "gnd1"], ["trig", "d9"], ["echo", "d8"]] as const) wired = addWire(wired, { part: sonar, pin: a }, { part: uno, pin: b }).design;
    const r = exec(wired).run("starter_program", {});
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/^\S+\.ino \(arduino\) for Arduino Uno R3:/);
    expect(r.text).toContain("HC_SR04_TRIG = 9;");
    expect(exec(d).run("starter_program", {})).toMatchObject({ isError: true, text: expect.stringMatching(/Nothing wired to Arduino Uno R3/) });
    expect(exec(newDesign("Empty")).run("starter_program", {})).toMatchObject({ isError: true, text: expect.stringMatching(/no board/) });
  });
});

describe("read_skill", () => {
  it("returns a skill's guidance, and names the skills for an unknown one", () => {
    const { run } = exec(bench().d);
    for (const s of SKILLS) expect(run("read_skill", { skill: s.id })).toEqual({ isError: false, text: `${s.name}\n${s.instructions}` });
    expect(run("read_skill", { skill: "dance" })).toMatchObject({ isError: true, text: expect.stringMatching(/build \(Build from a description\)/) });
  });
});
