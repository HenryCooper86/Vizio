// Which pull-up or pull-down advice fits a board pin (rulings R94): the
// board's language names the mode (Arduino INPUT_PULLUP, MicroPython
// Pin.PULL_UP, gpiozero's Button), and a board whose internal pulls are not
// documented (the RDK boards, R74) gets a resistor to the pin's own level
// rail instead. A pull-down is offered only where the board's pins have one
// that works: never on MicroPython (RP2350 erratum E9, so the Pico 2's pins
// carry `noInternalPullDown`) or Hobot.GPIO. The words live in
// src/i18n/checks/pull.ts.

import { boardLanguage, pullDownMaxKohm } from "../export/pinSetupModel";
import type { PullAdvice } from "../i18n/checks/pull";
import { volts } from "../i18n/checks/shared";
import type { PinDef } from "../parts/types";
import { pinKey, type NetPin } from "./nets";
import { pinLabel, pinsOfPart, sourceVolts } from "./rules/shared";
import type { RuleContext } from "./types";

/** An io pin with an internal pull-up and pull-down the code can turn on. */
const bothPulls = (p: PinDef) =>
  p.kind === "io" && !p.analogOnly && !p.noInternalPull && !p.noInternalPullDown;

/** The pull advice for an io pin on a board: the words for its board's language and its own level. */
export function pullAdvice(ctx: RuleContext, io: NetPin): PullAdvice {
  const board = io.ref.part;
  const type = ctx.design.parts.find((p) => p.id === board)?.type ?? "";
  const language = boardLanguage(type);
  const pins = pinsOfPart(ctx, board);

  const up: PullAdvice["up"] =
    language === "arduino"
      ? "INPUT_PULLUP"
      : language === "micropython"
        ? "Pin.PULL_UP"
        : language === "gpiozero"
          ? "gpiozero"
          : null;
  // A pull-down only on a board whose pins have one (the ESP32s and the Pi
  // 5; the Uno and Nano have none, the Pico 2's is unreliable).
  const hasPullDown = pins.some(bothPulls);
  const down: PullAdvice["down"] = !hasPullDown
    ? null
    : language === "arduino"
      ? "INPUT_PULLDOWN"
      : language === "gpiozero"
        ? "gpiozero"
        : null;

  // The rail at the pin's own level: a board supply pin at those volts
  // (live whenever the board runs), one on the pin's own connector first
  // (the S100's MCU header has its own 3V3), else the level itself ("1.8 V").
  const level =
    ctx.power.levels.get(pinKey(io.ref)) ??
    (io.def.logic && "value" in io.def.logic ? io.def.logic.value : undefined);
  const rails =
    level === undefined
      ? []
      : pins.filter(
          (p) =>
            !p.port &&
            (p.kind === "power-out" || p.kind === "power-rail") &&
            sourceVolts(p).nominal?.value === level,
        );
  const rail = rails.find((p) => p.group === io.def.group) ?? rails[0];
  return {
    up,
    down,
    rail: rail
      ? pinLabel(ctx, rail.label)
      : level === undefined
        ? null
        : `${volts(level)} V`,
    downMax: pullDownMaxKohm(type),
  };
}
