// Rule 1's words (a motor wired straight to a board, or a driver's motor
// output on a signal pin), per language. English is moved verbatim from
// src/checks/rules/motorOnPin.ts. Names, pin labels and figures come in as
// parameters.

import type { Lang } from "../lang";
import { about, cn, joinList, ma, sharedMessages, type Amount } from "./shared";

const zhs = sharedMessages.zh;

export interface MotorOnPinMessages {
  /** Motor terminals (or a driver's outputs) wired straight to board pins. */
  wiredStraight(motors: string[], to: string[]): string;
  /** A board io pin's current limit, if known, is far too little for a motor. */
  ioWhy(pin: string, limit?: Amount): string;
  /** Put the driver between the board pin and the motor terminal. */
  ioFix(driver: string, io: string, channel: number, motor: string): string;
  /** A motor on a board's rail fed from outside: it all comes from that supply. */
  supplyWhyFrom(from: string, draw?: Amount): string;
  /** A motor on a board's own supply pin. */
  supplyWhy(draw?: Amount): string;
  supplyFix(driver: string): string;
  /** A driver's motor output wired to signal pins. */
  outputWhat(output: string, signals: string[]): string;
  outputWhy(output: string, signal: string, part: string): string;
  /** The board pin goes to the driver's input instead. */
  outputFixInput(signal: string, input: string, output: string): string;
  outputFix(output: string, signal: string): string;
  /** A driver's output joined to ground, a supply, or its channel's other output. */
  shortWhat(output: string, other: string): string;
  shortWhy(output: string, driver: string): string;
  shortFix(output: string): string;
}

const en: MotorOnPinMessages = {
  wiredStraight: (motors, to) =>
    `${joinList(motors)} ${motors.length > 1 ? "are" : "is"} wired straight to ${joinList(to)}.`,
  ioWhy: (pin, limit) =>
    limit
      ? `${pin} can supply ${limit.estimate ? "about " : "only "}${limit.value} mA, far too little for a motor, and the board may be damaged.`
      : "A board pin can't supply enough current for a motor, and the board may be damaged.",
  ioFix: (driver, io, ch, motor) =>
    `Put an ${driver} between them: wire ${io} → IN${ch} and OUT${ch} → ${motor}, and power the driver from a battery.`,
  supplyWhyFrom: (from, draw) =>
    `A motor can draw ${draw ? `up to ${about(Boolean(draw.estimate))}${ma(draw.value)} mA` : "a lot of current"} when it stalls, all from ${from}, and its noise can reset the board.`,
  supplyWhy: (draw) =>
    draw
      ? `A motor can draw up to ${about(Boolean(draw.estimate))}${ma(draw.value)} mA when it stalls — far more than the board can supply — and its electrical noise can reset the board.`
      : "A motor can draw far more current than the board can supply, and its electrical noise can reset the board.",
  supplyFix: (driver) =>
    `Drive it through a motor driver (${driver}) powered from a battery.`,
  outputWhat: (output, signals) =>
    `${output}, a motor output, is wired to ${joinList(signals)}.`,
  outputWhy: (output, signal, part) =>
    `${output} carries motor power from the driver's supply, which may damage ${signal} or the whole ${part}.`,
  outputFixInput: (signal, input, output) =>
    `Wire ${signal} → ${input} to control the motor, and ${output} only to a motor terminal.`,
  outputFix: (output, signal) =>
    `Wire ${output} only to a motor terminal, and drive ${signal} from a board pin.`,
  shortWhat: (output, other) => `${output}, a motor output, is wired straight to ${other}.`,
  shortWhy: (output, driver) => `When the driver switches ${output} the other way, that is a short circuit, and it can destroy the ${driver}.`,
  shortFix: (output) => `Take that wire off, and wire ${output} only to a motor terminal.`,
};

const zh: MotorOnPinMessages = {
  wiredStraight: (motors, to) => cn`${zhs.list(motors)}直接连接到了${zhs.list(to)}。`,
  ioWhy: (pin, limit) =>
    limit
      ? cn`${pin}${limit.estimate ? "约能提供" : "只能提供"}${limit.value} mA 电流，远远不够驱动电机，主板还可能因此损坏。`
      : "主板引脚无法为电机提供足够的电流，主板还可能因此损坏。",
  ioFix: (driver, io, ch, motor) =>
    cn`在它们之间加一块${driver}：连接 ${io} → IN${ch}，OUT${ch} → ${motor}，并用电池给驱动板供电。`,
  supplyWhyFrom: (from, draw) =>
    cn`电机堵转时可能吸取${draw ? cn`高达${zhs.mA(draw)}的电流` : "很大的电流"}，全部来自${from}，它的噪声还可能让主板复位。`,
  supplyWhy: (draw) =>
    draw
      ? cn`电机堵转时可能吸取高达${zhs.mA(draw)}的电流，远远超过主板能提供的电流，它的电气噪声还可能让主板复位。`
      : "电机吸取的电流远远超过主板能提供的，它的电气噪声还可能让主板复位。",
  supplyFix: (driver) => cn`通过电机驱动板（${driver}）来驱动它，驱动板用电池供电。`,
  outputWhat: (output, signals) => cn`${output}（电机输出）连接到了${zhs.list(signals)}。`,
  outputWhy: (output, signal, part) =>
    cn`${output}上是来自驱动板电源的电机供电，可能损坏${signal}，甚至整个${part}。`,
  outputFixInput: (signal, input, output) =>
    cn`连接 ${signal} → ${input} 来控制电机，${output}只连接电机的接线端。`,
  outputFix: (output, signal) =>
    cn`${output}只连接电机的接线端，${signal}改由主板引脚来驱动。`,
  shortWhat: (output, other) => cn`${output}（电机输出）直接连接到了${other}。`,
  shortWhy: (output, driver) => cn`当驱动板把${output}切换到另一个方向时，就会短路，可能烧毁${driver}。`,
  shortFix: (output) => cn`拆掉这条导线，${output}只连接电机的接线端。`,
};

export const motorOnPinMessages: Record<Lang, MotorOnPinMessages> = { en, zh };
