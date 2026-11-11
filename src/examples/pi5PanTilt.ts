// A Raspberry Pi 5 points its Camera Module 3 with two SG90 servos, a pan and a tilt, on their own pack of four rechargeable AAs.

import { addCable, addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

const NAMES: Record<Lang, { pan: string; tilt: string }> = {
  en: { pan: "Pan servo", tilt: "Tilt servo" },
  zh: { pan: "水平舵机", tilt: "俯仰舵机" },
};

export function pi5PanTilt(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["pi5-pan-tilt"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // The camera is left of the Pi, where its cable comes in; the servos and their pack are right of it.
  const camera = add("pi-camera-module-3", 0, 380);
  const pi = add("raspberry-pi-5", 400, 0);
  const pan = add("sg90", 960, 60);
  const tilt = add("sg90", 960, 300);
  const pack = add("aa-pack-4", 660, 560);
  // Rechargeable NiMH cells: two servos stalling together can draw about 1.65 A, more than
  // alkaline AAs give, and four NiMH cells' 4.8 V is the SG90's own rated voltage.
  d = setSetting(d, pack, "cells", "nimh");
  d = renamePart(d, pan, NAMES[lang].pan);
  d = renamePart(d, tilt, NAMES[lang].tilt);

  // The Pi runs from its USB-C power supply (the default setting). The servos do not run from
  // the Pi's 5V pins: two of them stalling draw more than the header should give, so they
  // have the pack, and the pack's − joins the Pi's ground so the signals share a reference.
  wire([pack, "plus"], [pan, "vplus"]);
  wire([pack, "plus"], [tilt, "vplus"]);
  wire([pack, "minus"], [pan, "gnd"]);
  wire([pack, "minus"], [tilt, "gnd"]);
  wire([pack, "minus"], [pi, "pin34"]);

  // Signals: GPIO18 (pin 12) and GPIO12 (pin 32), two of the Pi's hardware PWM pins, both on
  // the header's right-hand row, the side the servos are on.
  wire([pi, "pin12"], [pan, "signal"]);
  wire([pi, "pin32"], [tilt, "signal"]);

  // The camera's ribbon runs to the Pi's CAM/DISP 0 socket, which also powers it.
  d = addCable(d, { part: camera, port: "cam" }, { part: pi, port: "cam0" }).design;

  return d;
}
