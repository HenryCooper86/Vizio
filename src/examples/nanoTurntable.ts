// An Arduino Nano steps a NEMA 17 through an A4988, one button press at a time.

import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

const NAMES: Record<Lang, { motor: string; button: string }> = {
  en: { motor: "Turntable motor", button: "Step button" },
  zh: { motor: "转台电机", button: "步进按钮" },
};

export function nanoTurntable(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["nano-turntable"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // Left to right: battery, Nano, driver, motor. The button sits above the Nano.
  const pack = add("aa-pack-6", 0, 300);
  const nano = add("arduino-nano", 280, 240);
  const button = add("push-button-6mm", 280, 0);
  const driver = add("a4988", 680, 240);
  const motor = add("nema17-stepper", 1000, 240);

  d = setSetting(d, nano, "usb", false);
  d = renamePart(d, motor, NAMES[lang].motor);
  d = renamePart(d, button, NAMES[lang].button);

  // Power: the pack feeds the Nano's VIN and the driver's VMOT (the A4988
  // needs 8 V or more on VMOT). The Nano's 5V pin powers the driver's logic.
  wire([pack, "plus"], [nano, "vin"]);
  wire([pack, "plus"], [driver, "vmot"]);
  wire([pack, "minus"], [nano, "gnd1"]);
  wire([pack, "minus"], [driver, "gnd1"]);
  wire([nano, "5v"], [driver, "vdd"]);
  wire([nano, "gnd2"], [driver, "gnd2"]);

  // Control: STEP and DIR from pins. RST is tied to SLP (RST floats), and both
  // go to a pin the sketch sets HIGH so the driver stays awake; EN is left low (enabled).
  wire([nano, "d2"], [driver, "step"]);
  wire([nano, "d3"], [driver, "dir"]);
  wire([driver, "rst"], [driver, "slp"]);
  wire([driver, "slp"], [nano, "d8"]);

  // Motor: 1A/1B is one coil and 2A/2B the other.
  wire([driver, "out1a"], [motor, "a1"]);
  wire([driver, "out1b"], [motor, "a2"]);
  wire([driver, "out2a"], [motor, "b1"]);
  wire([driver, "out2b"], [motor, "b2"]);

  // Button: one side to a pin, the other to GND (the pin's pull-up in code).
  wire([button, "p1"], [nano, "d4"]);
  wire([button, "p3"], [nano, "gnd2"]);

  return d;
}
