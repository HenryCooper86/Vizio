// Rule 12's words (a push button or relay contact that would join a live
// supply to ground, or two different supplies, when it switches), per
// language. `other` is the second supply's name; without it the far side is
// ground.

import type { Lang } from "../lang";
import { pullMessages, type PullAdvice } from "./pull";
import { cn } from "./shared";

export interface SwitchShortMessages {
  /** A button: pressing it joins the two sides. */
  pressed(part: string, supply: string, other?: string): string;
  /** A relay's contacts `a` and `b`, joined when it switches on. */
  on(part: string, a: string, b: string, supply: string, other?: string): string;
  /** A relay's contacts `a` and `b`, joined while it is off (at rest). */
  off(part: string, a: string, b: string, supply: string, other?: string): string;
  /** A hand-worked change-over switch's contacts `a` and `b`, joined while it is released (at rest). */
  released(part: string, a: string, b: string, supply: string, other?: string): string;
  /** A supply joined to ground. */
  shortWhy: string;
  /** Two supplies at different voltages joined. */
  tiedWhy: string;
  /**
   * A button whose ground side also holds a board pin: `ground` the leg the
   * ground wire is on, `leg` the leg the supply wire is on, `supply` that
   * supply's label, `io` the board pin's label, `pull` how the board turns
   * on a pull-up. `to` a free pin to move the wire to, when `io` has no
   * pull-up of its own.
   */
  pullupFix(ground: string, leg: string, supply: string, io: string, pull: PullAdvice, to?: string): string;
  /** Any other button: `supply` and `other` are the labels of what it joins (GND when `other` is missing). */
  buttonFix(supply: string, other?: string): string;
  /** A relay: `a` and `b` its contacts, `ground` the one on the ground side (missing for two supplies). */
  relayFix(a: string, b: string, ground?: string): string;
  /** A limit switch: `supply` and `other` are the labels of what it joins (GND when `other` is missing). */
  switchFix(supply: string, other?: string): string;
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
  released: (part, a, b, supply, other) =>
    other
      ? `While ${part} isn't pressed, ${a} is joined to ${b}, tying ${supply} to ${other}.`
      : `While ${part} isn't pressed, ${a} is joined to ${b}, so ${supply} is shorted to GND until something presses it.`,
  shortWhy:
    "A short pulls the supply down: the board can reset, the wires can heat up, a regulator or USB port can be damaged, and a LiPo can catch fire.",
  tiedWhy:
    "The higher supply pushes current back into the lower one, which can damage the board or its regulator.",
  pullupFix: (ground, leg, supply, io, pull, to) =>
    `Take GND off leg ${ground}, and wire leg ${leg} to GND instead of ${supply}. Then ${to ? `move the wire from ${io} to ${to} and ${pullMessages.en.setUp(to, pull)}` : pullMessages.en.setUp(io, pull)}.`,
  buttonFix: (supply, other) =>
    `Wire one side of the button to a board pin, not straight to ${supply} or ${other ?? "GND"}.`,
  relayFix: (a, b, ground) =>
    ground
      ? `A relay's ${a} and ${b} switch a load: put the load (motor, lamp) between ${ground} and GND, not a bare wire.`
      : `A relay's ${a} and ${b} switch a load: wire them to one supply and the load (motor, lamp), not to two supplies.`,
  switchFix: (supply, other) =>
    `Wire one side of the switch to a board pin, not straight to ${supply} or ${other ?? "GND"}.`,
};

/** A relay contact's term before its printed label (GLOSSARY.md: 公共端 COM). */
const RELAY_TERM: Record<string, string> = { COM: "公共端", NO: "常开端", NC: "常闭端" };
const term = (label: string) => cn`${RELAY_TERM[label] ?? ""}${label}`;

const zh: SwitchShortMessages = {
  pressed: (part, supply, other) =>
    other
      ? cn`按下${part}会把${supply}和${other}这两个电源连在一起。`
      : cn`按下${part}会把${supply}直接接到 GND（地）：这是短路。`,
  on: (part, a, b, supply, other) =>
    other
      ? cn`${part}吸合时，公共端${a}会与常开端${b}接通，把${supply}和${other}连在一起。`
      : cn`${part}吸合时，公共端${a}会与常开端${b}接通，把${supply}直接接到 GND（地）。`,
  off: (part, a, b, supply, other) =>
    other
      ? cn`${part}未吸合时，公共端${a}与常闭端${b}相通，把${supply}和${other}连在了一起。`
      : cn`${part}未吸合时，公共端${a}与常闭端${b}相通，所以只要继电器未吸合，${supply}就与 GND（地）短路。`,
  released: (part, a, b, supply, other) =>
    other
      ? cn`${part}没被压下时，${term(a)}与${term(b)}相通，把${supply}和${other}连在了一起。`
      : cn`${part}没被压下时，${term(a)}与${term(b)}相通，所以在它被压下之前，${supply}一直与 GND（地）短路。`,
  shortWhy: "短路会把电源电压拉低：主板可能复位，导线可能发热，稳压器或 USB 接口可能损坏，LiPo 电池甚至可能起火。",
  tiedWhy: "电压较高的电源会把电流倒灌进电压较低的电源，可能损坏主板或它的稳压器。",
  pullupFix: (ground, leg, supply, io, pull, to) =>
    to
      ? cn`把 GND 从引脚${ground}上取下，并把引脚${leg}改接到 GND（地），不要接${supply}。然后把导线从${io}改接到${to}，并${pullMessages.zh.setUp(to, pull)}。`
      : cn`把 GND 从引脚${ground}上取下，并把引脚${leg}改接到 GND（地），不要接${supply}。然后${pullMessages.zh.setUp(io, pull)}。`,
  buttonFix: (supply, other) =>
    cn`把按键的一侧接到主板引脚，不要直接接到${supply}或${other ?? "GND"}。`,
  relayFix: (a, b, ground) =>
    ground
      ? cn`继电器的${term(a)}和${term(b)}用来切换负载：把负载（电机、灯）接在${term(ground)}和 GND（地）之间，而不是只接一条导线。`
      : cn`继电器的${term(a)}和${term(b)}用来切换负载：把它们接到一个电源和负载（电机、灯）上，不要接到两个电源上。`,
  switchFix: (supply, other) =>
    cn`把开关的一侧接到主板引脚，不要直接接到${supply}或${other ?? "GND"}。`,
};

export const switchShortMessages: Record<Lang, SwitchShortMessages> = { en, zh };
