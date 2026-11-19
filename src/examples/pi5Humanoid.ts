// A Raspberry Pi 5 drives twenty bus servos, the first twenty of the Menlo
// Asimov 1's twenty-five joints (rulings R171; its right arm has none),
// in four groups: each group has its own bus servo adapter on one of the Pi's
// serial ports and its own 12 V 5 A supply (rulings R163).

import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";
import { pi5BusGroups } from "./pi5BusGroups";
import { SIM3D } from "../i18n/sim3d";

// The joints by bus ID, 1 to 20, in the order the Asimov 1's package lists them (the 3D view's own names):
// 1–6 the left leg, 7–12 the right leg, 13 the waist, 14–18 the left arm, 19–20 the neck.
const JOINTS: Record<Lang, string[]> = { en: SIM3D.en.asimovJoints.slice(0, 20), zh: SIM3D.zh.asimovJoints.slice(0, 20) };

const GROUPS: Record<Lang, string[]> = {
  en: ["Left leg", "Right leg", "Waist and left arm", "Neck"],
  zh: ["左腿", "右腿", "腰部和左臂", "颈部"],
};

// Where the Pi sits beside the four groups: a height at which every wire has a run of its own (routing.examples.test.ts).
const PI_Y = 768;

export function pi5Humanoid(lang: Lang = "en"): Design {
  return pi5BusGroups(EXAMPLE_TEXT[lang]["pi5-humanoid"].title, lang, JOINTS[lang], GROUPS[lang], PI_Y);
}
