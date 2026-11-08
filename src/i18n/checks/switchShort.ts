// Rule 12's words (a push button or relay contact that would join a live
// supply to ground, or two different supplies, when it switches), per
// language. `other` is the second supply's name; without it the far side is
// ground.

import type { Lang } from "../lang";
import { cn } from "./shared";

export interface SwitchShortMessages {
  /** A button: pressing it joins the two sides. */
  pressed(part: string, supply: string, other?: string): string;
  /** A relay's contacts `a` and `b`, joined when it switches on. */
  on(part: string, a: string, b: string, supply: string, other?: string): string;
  /** A relay's contacts `a` and `b`, joined while it is off (at rest). */
  off(part: string, a: string, b: string, supply: string, other?: string): string;
  /** A supply joined to ground. */
  shortWhy: string;
  /** Two supplies at different voltages joined. */
  tiedWhy: string;
  /**
   * A button whose ground side also holds a board pin: `ground` the leg the
   * ground wire is on, `leg` the leg the supply wire is on, `supply` that
   * supply's label, `io` the board pin's label.
   */
  pullupFix(ground: string, leg: string, supply: string, io: string): string;
  /** Any other button: `supply` and `other` are the labels of what it joins (GND when `other` is missing). */
  buttonFix(supply: string, other?: string): string;
  /** A relay: `a` and `b` its contacts, `ground` the one on the ground side (missing for two supplies). */
  relayFix(a: string, b: string, ground?: string): string;
}

const en: SwitchShortMessages = {
  pressed: (part, supply, other) =>
    other
      ? `Pressing ${part} joins ${supply} to ${other}: two supplies tied together.`
      : `Pressing ${part} joins ${supply} to GND: a short.`,
  on: (part, a, b, supply, other) =>
    other
      ? `When ${part} switches on, its ${a} joins ${b} and ties ${supply} to ${other}.`
      : `When ${part} switches on, its ${a} joins ${b} and wires ${supply} straight to GND.`,
  off: (part, a, b, supply, other) =>
    other
      ? `While ${part} is off, ${a} is joined to ${b}, tying ${supply} to ${other}.`
      : `While ${part} is off, ${a} is joined to ${b}, so ${supply} is shorted to GND for as long as the relay stays off.`,
  shortWhy:
    "A short pulls the supply down: the board can reset, the wires can heat up, a regulator or USB port can be damaged, and a LiPo can catch fire.",
  tiedWhy:
    "The higher supply pushes current back into the lower one, which can damage the board or its regulator.",
  pullupFix: (ground, leg, supply, io) =>
    `Take GND off leg ${ground}, and wire leg ${leg} to GND instead of ${supply}. Then set ${io} to INPUT_PULLUP.`,
  buttonFix: (supply, other) =>
    `Wire one side of the button to a board pin, not straight to ${supply} or ${other ?? "GND"}.`,
  relayFix: (a, b, ground) =>
    ground
      ? `A relay's ${a} and ${b} switch a load: put the load (motor, lamp) between ${ground} and GND, not a bare wire.`
      : `A relay's ${a} and ${b} switch a load: wire them to one supply and the load (motor, lamp), not to two supplies.`,
};

const zh: SwitchShortMessages = {
  pressed: (part, supply, other) =>
    other
      ? cn`按下${part}会把${supply}和${other}这两个电源连在一起。`
      : cn`按下${part}会把${supply}直接接到 GND（地）：这是短路。`,
  on: (part, a, b, supply, other) =>
    other
      ? cn`${part}吸合时，公共端${a}会接通常开端${b}，把${supply}和${other}连在一起。`
      : cn`${part}吸合时，公共端${a}会接通常开端${b}，把${supply}直接接到 GND（地）。`,
  off: (part, a, b, supply, other) =>
    other
      ? cn`${part}未吸合时，公共端${a}与常闭端${b}相通，把${supply}和${other}连在了一起。`
      : cn`${part}未吸合时，公共端${a}与常闭端${b}相通，所以只要继电器未吸合，${supply}就与 GND（地）短路。`,
  shortWhy: "短路会把电源电压拉低：主板可能复位，导线可能发热，稳压器或 USB 接口可能损坏，LiPo 电池甚至可能起火。",
  tiedWhy: "电压较高的电源会把电流倒灌进电压较低的电源，可能损坏主板或它的稳压器。",
  pullupFix: (ground, leg, supply, io) =>
    cn`把 GND 从引脚${ground}上取下，并把引脚${leg}改接到 GND（地），不要接${supply}。然后在代码里把${io}设为 INPUT_PULLUP。`,
  buttonFix: (supply, other) =>
    cn`把按键的一侧接到主板引脚，不要直接接到${supply}或${other ?? "GND"}。`,
  relayFix: (a, b, ground) =>
    ground
      ? cn`继电器的${a}和${b}用来切换负载：把负载（电机、灯）接在${ground}和 GND（地）之间，而不是只接一条导线。`
      : cn`继电器的${a}和${b}用来切换负载：把它们接到一个电源和负载（电机、灯）上，不要接到两个电源上。`,
};

export const switchShortMessages: Record<Lang, SwitchShortMessages> = { en, zh };
