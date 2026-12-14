// Rule 8's words (a board pin that can't do what a part needs, a jumper
// still fitted, a pin the board keeps for itself), per language. English is
// moved verbatim from src/checks/rules/pinCapability.ts. Setting and option
// labels arrive already in the language; whether a setting is a jumper is
// decided by the rule from the part data.

import type { Capability } from "../../parts/types";
import type { Lang } from "../lang";
import { partText } from "../partText";
import { pullMessages, type PullAdvice } from "./pull";
import { cn, joinList, sharedMessages } from "./shared";

const zhs = sharedMessages.zh;

/**
 * The kind of pin a wire should move to: one with a capability ("a PWM
 * pin"), several ("a pin that can do PWM and serial TX"), any that can send
 * signals, a free signal pin, or a digital pin. `many`: the wires and pins
 * are several.
 */
export type PinWant =
  | { kind: "cap"; cap: Capability; many?: boolean }
  | { kind: "caps"; caps: Capability[]; many?: boolean }
  | { kind: "send"; many?: boolean }
  | { kind: "free"; many?: boolean }
  | { kind: "digital"; many?: boolean };

export type SerialSide = { pin: string; io: string; port: string };

export interface PinCapabilityMessages {
  /** "Move the wire to a PWM pin: D3, D5 or D6." `more`: others were left out. */
  move(want: PinWant, labels: string[], more: boolean): string;
  /** No free pin of that kind on the board. */
  moveNone(want: PinWant, board: string): string;
  /** A supply or feed pin on the same board. */
  moveTo(label: string): string;
  removeWire: string;
  /** "Wire SDA → A4 and SCL → A5, the I²C pins on Arduino Uno R3." */
  i2cFix(steps: string[], board: string): string;
  noI2c(board: string): string;

  // The L298N's enable jumper.
  jumperWhat(input: string, driver: string, en: string): string;
  jumperWhy(en: string, driver: string): string;
  /** `setting`: the jumper setting's label, when the part has it. */
  jumperFix(en: string, setting: string | undefined, driver: string): string;

  // A pin a setting leaves unconnected (a switch lever, a jumper).
  switchedWhat(label: string, board: string, setting: string, current: string): string;
  switchedWhy(board: string, other: string | undefined): string;
  switchedFix(setting: string, enable: string, jumper: boolean): string;

  // A pin the board keeps for itself.
  reservedWhat(label: string, board: string): string;
  reservedWhy(other: string | undefined, board: string): string;

  // A part's pin on a board pin that lacks what it needs.
  /** "…, which isn't a serial RX pin." */
  notCapPin(pin: string, io: string, cap: Capability): string;
  /** "…, which has no serial TX." */
  noCap(pin: string, io: string, cap: Capability): string;
  notI2c(pin: string, io: string): string;
  i2cWhy(part: string): string;
  /** A part's SPI line (MOSI, MISO, SCK) on a board pin without it. */
  spiWhy(part: string): string;
  pwmWhy(part: string, pin: string, label: string): string;

  // A bus line and another signal on one board pin (R185).
  busSharedWhat(bus: string, other: string, io: string): string;
  busSharedWhy(line: Capability, other: string): string;
  /** `move`: "Move the wire to a free signal pin: D2 or D4." */
  busSharedFix(other: string, move: string): string;

  needsWhy(part: string, cap: Capability, pin: string, label: string): string;
  serialWhy(part: string, pin: string, label: string): string;

  // A part's serial pins on two different serial ports of one board (R163).
  /** `a`, `b`: the part's pin, the board pin it is on, and that pin's port ("UART2"). */
  serialSplitWhat(part: string, board: string, a: SerialSide, b: SerialSide): string;
  serialSplitWhy(part: string, board: string): string;
  /** Move one wire to the other pin of the port the other wire is on. */
  serialSplitFix(from: string, to: string, port: string): string;
  /** Neither port has its other pin free: name one port's pair. */
  serialSplitFixBoth(port: string, tx: string, rx: string): string;

  // A board pin a sketch can't receive serial data on (the Mega 2560, R177).
  /** `pin`: the part's sending pin, named with its part; `io`: the board pin it is on. */
  noReceiveWhat(pin: string, io: string, board: string): string;
  /** `usb`: the pin is the USB port's own RX. `hardware`: the hardware RX pins; `soft`: the pins SoftwareSerial can listen on, as ranges. */
  noReceiveWhy(board: string, io: string, usb: boolean, hardware: string[], soft: string[]): string;
  noReceiveFix(io: string, labels: string[]): string;
  noReceiveFixNone(io: string, board: string): string;
  /** A part that sends to a hardware port's RX while its own RX is not on that port's TX. */
  serialPairWhat(part: string, a: SerialSide, b: SerialSide, tx: string): string;
  serialPairWhy(part: string, io: string, port: string): string;

  // More serial parts than the board has serial ports for (the ESP32 boards, R177).
  /** `ports`: how many serial ports the board has for parts; `parts`: every part that needs one. */
  serialCrowdWhat(board: string, ports: number, parts: string[]): string;
  serialCrowdWhy(board: string, ports: number): string;
  /** `extra`: the parts past the count, in the order they were placed. */
  serialCrowdFix(extra: string[]): string;

  // An input-only pin, and an analog-only pin.
  inputOnlyWhat(io: string, inputs: string[]): string;
  inputOnlyWhy(label: string, parts: string[]): string;
  analogWhat(label: string): string;
  analogWhy(board: string, label: string, pins: string[]): string;

  // A pin with no internal pull-up or pull-down, read through a button.
  floatWhat(io: string, buttons: string[]): string;
  /** `button` when every switch read is a button's, else a relay contact is among them. */
  floatWhy(label: string, button: boolean): string;
  /**
   * `toGround`: the button's far side goes to ground (else a supply);
   * `labels`: free pins with a pull-up and pull-down; `pull`: the board's
   * pulls, which decide whether moving to another pin is offered.
   */
  floatFix(toGround: boolean, label: string, labels: string[], more: boolean, pull: PullAdvice): string;

  // A pin with a pull-up but no pull-down, read through a switch to a supply (a to-finish note).
  /** `button` when every switch read is a button's, else a relay contact is among them. */
  noPullDownWhat(io: string, button: boolean): string;
  /**
   * `supply`: the far side's supply label; `label`: the board pin's; `weak`:
   * the board has a pull-down that can't hold the pin low (RP2350 erratum
   * E9), rather than none.
   */
  noPullDownWhy(board: string, supply: string, label: string, button: boolean, weak: boolean): string;
  /**
   * `pull`: how the board turns on its pull-up, and the pull-down resistor's
   * limit; `resistor`: a pull-down resistor is offered too (not when the
   * supply is above the pin's level, which pressing would still put on it).
   */
  noPullDownFix(supply: string, label: string, pull: PullAdvice, button: boolean, resistor: boolean): string;
}

const CAP_NAME: Record<Capability, string> = {
  out: "output",
  pwm: "PWM",
  analog: "analog input",
  "i2c-sda": "I²C SDA",
  "i2c-scl": "I²C SCL",
  "uart-tx": "serial TX",
  "uart-rx": "serial RX",
  "spi-mosi": "SPI MOSI",
  "spi-miso": "SPI MISO",
  "spi-sck": "SPI SCK",
};

/** "a PWM pin", "an SPI MOSI pin": SPI is said "ess-pee-eye". */
const a = (cap: Capability) => (cap.startsWith("spi-") ? "an" : "a");

function kindText(w: PinWant): string {
  const many = Boolean(w.many);
  switch (w.kind) {
    case "cap":
      return many ? `${CAP_NAME[w.cap]} pins` : `${a(w.cap)} ${CAP_NAME[w.cap]} pin`;
    case "caps":
      return `${many ? "pins that" : "a pin that"} can do ${joinList(w.caps.map((c) => CAP_NAME[c]))}`;
    case "send":
      return many ? "pins that can send signals" : "a pin that can send signals";
    case "free":
      return "a free signal pin";
    case "digital":
      return many ? "digital pins" : "a digital pin";
  }
}

const wires = (w: PinWant) => (w.many ? "the wires" : "the wire");

/** "add …" → "Add …": a phrase that starts a sentence. */
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const en: PinCapabilityMessages = {
  move: (want, labels, more) =>
    `Move ${wires(want)} to ${kindText(want)}${more ? ", such as" : ":"} ${joinList(labels, "or")}.`,
  moveNone: (want, board) =>
    `Move ${wires(want)} to ${kindText(want)}. Every one on ${board} is in use, so free one up first.`,
  moveTo: (label) => `Move the wire to ${label}.`,
  removeWire: "Remove this wire.",
  i2cFix: (steps, board) => `Wire ${joinList(steps)}, the I²C pins on ${board}.`,
  noI2c: (board) => `${board} has no fixed I²C pins, so use a board that does.`,

  jumperWhat: (input, driver, en) =>
    `${input} is wired to ${driver}, but the ${en} jumper is still fitted.`,
  jumperWhy: (en, driver) => `The jumper ties ${en} to 5V, so ${driver} fights it when it goes LOW.`,
  jumperFix: (en, setting, driver) =>
    `Remove the ${en} jumper (turn off “${setting ?? "ENA/ENB jumpers fitted"}” in the part's settings) to control speed from ${driver}, or remove this wire.`,

  switchedWhat: (label, board, setting, current) =>
    `${label} on ${board} isn't connected while “${setting}” is set to “${current}”.`,
  switchedWhy: (board, other) =>
    `Signals on this pin never reach ${board}, so ${other ?? "a part wired to it"} can't talk to it.`,
  switchedFix: (setting, enable, jumper) =>
    `Set “${setting}” to “${enable}” in the part's settings and ${jumper ? "move the jumper caps" : "slide the switch"} to match, or remove this wire.`,

  reservedWhat: (label, board) =>
    `${label} on ${board} is used by the board itself (for example flash memory or reset) — don't connect parts to it.`,
  reservedWhy: (other, board) =>
    `Wiring ${other ?? "anything"} to it may stop ${board} working properly, or damage it.`,

  notCapPin: (pin, io, cap) => `${pin} is on ${io}, which isn't ${a(cap)} ${CAP_NAME[cap]} pin.`,
  noCap: (pin, io, cap) => `${pin} is on ${io}, which has no ${CAP_NAME[cap]}.`,
  notI2c: (pin, io) => `${pin} is on ${io}, which isn't an I²C pin.`,
  i2cWhy: (part) =>
    `I²C only works on the board's fixed SDA and SCL pins, so ${part} won't respond.`,
  spiWhy: (part) =>
    `SPI only works on the board's SPI pins (MOSI, MISO and SCK), so ${part} won't respond.`,
  busSharedWhat: (bus, other, io) => `${bus} and ${other} are both on ${io}.`,
  busSharedWhy: (line, other) =>
    `That pin carries ${CAP_NAME[line]}, which switches all the time while the board talks on the bus. ${other} would switch with it, so the part won't work.`,
  busSharedFix: (other, move) => `For ${other}: ${move.charAt(0).toLowerCase()}${move.slice(1)}`,
  pwmWhy: (part, pin, label) =>
    `${part} needs a pulse signal (PWM) on ${pin}, and ${label} can't make one.`,
  needsWhy: (part, cap, pin, label) =>
    `${part} needs ${CAP_NAME[cap]} on ${pin}, and ${label} can't provide it.`,
  serialWhy: (part, pin, label) =>
    `${part} sends serial data on ${pin}, and ${label} can't receive it.`,
  serialSplitWhat: (part, board, a, b) =>
    `${part} has its serial pins on two different serial ports of ${board}: ${a.pin} is on ${a.io} (${a.port}) and ${b.pin} is on ${b.io} (${b.port}).`,
  serialSplitWhy: (part, board) =>
    `A serial port sends and receives on its own pair of pins. A program on ${board} that opens one port reaches only one of these wires, so it could send to ${part} or hear it, never both.`,
  serialSplitFix: (from, to, port) => `Move the wire on ${from} to ${to}, the other pin of ${port}.`,
  serialSplitFixBoth: (port, tx, rx) => `Put both wires on one port's pair of pins, for example ${port}: ${tx} and ${rx}.`,

  noReceiveWhat: (pin, io, board) => `${pin} is on ${io}, where a sketch on ${board} can't receive serial data.`,
  noReceiveWhy: (board, io, usb, hardware, soft) =>
    usb
      ? `${io} is the USB port's own serial line: the Serial Monitor and every upload use it, so a part wired there collides with them.`
      : `${board} receives serial data on the RX pins of its hardware serial ports (${joinList(hardware)}) or, with SoftwareSerial, only on ${joinList(soft)}. ${io} is none of these, so the sketch would never hear the part.`,
  noReceiveFix: (io, labels) => `Move the wire on ${io} to ${joinList(labels, "or")}.`,
  noReceiveFixNone: (io, board) => `Move the wire on ${io} to a pin that can receive. Every one on ${board} is in use, so free one up first.`,
  serialPairWhat: (part, a, b, tx) =>
    `${part} has ${a.pin} on ${a.io}, the RX pin of ${a.port}, but ${b.pin} on ${b.io}, which is not ${a.port}'s TX pin (${tx}).`,
  serialPairWhy: (part, io, port) =>
    `${io} receives only as ${port}, and a hardware serial port sends on its own TX pin, so a sketch could hear ${part} or talk to it, never both.`,

  serialCrowdWhat: (board, ports, parts) =>
    `${board} has ${ports === 1 ? "one serial port" : `${ports} serial ports`} for parts, and ${parts.length} parts need one each: ${joinList(parts)}.`,
  serialCrowdWhy: (board, ports) =>
    `One serial port talks to one part. The other serial port of ${board} is its USB port's, which the Serial Monitor uses, so ${ports === 1 ? "only one is" : `only ${ports} are`} left.`,
  serialCrowdFix: (extra) => `Leave ${joinList(extra, "or")} out, or use a board with more serial ports.`,

  inputOnlyWhat: (io, inputs) =>
    `${io} is input-only, so it can't drive ${joinList(inputs)}.`,
  inputOnlyWhy: (label, parts) =>
    `${label} can read signals but never send them, so ${joinList(parts)} won't respond.`,
  analogWhat: (label) =>
    `${label} is an analog input only, so it can't read or drive a digital signal.`,
  analogWhy: (board, label, pins) =>
    `${board} can only measure a voltage on ${label}, so ${joinList(pins)} won't work there.`,

  floatWhat: (io, buttons) => `${io} reads ${joinList(buttons)} with nothing to hold its level.`,
  floatWhy: (label, button) =>
    `${label} has no internal pull-up or pull-down, so while the ${button ? "button isn't pressed" : "switch is open"} it reads random values.`,
  floatFix: (toGround, label, labels, more, pull) => {
    const p = pullMessages.en;
    const list = labels.length ? ` (${more ? "such as " : ""}${joinList(labels, "or")})` : "";
    if (toGround)
      return pull.up
        ? `Move the wire to a pin with a pull-up${list} and ${p.useUp(pull.up)}, or add a 10 kΩ resistor from ${label} to ${p.rail(pull.rail)}.`
        : `${capital(p.setUp(label, pull))}.`;
    return pull.down
      ? `Move the wire to a pin with a pull-down${list} and ${p.useDown(pull.down)}, or ${p.downResistor(label, pull.downMax)}.`
      : `${capital(p.downResistor(label, pull.downMax))}.`;
  },

  noPullDownWhat: (io, button) =>
    `${io} floats while the ${button ? "button is up" : "switch is open"}.`,
  noPullDownWhy: (board, supply, label, button, weak) =>
    weak
      ? `${board}'s pins have a pull-up, but on some chips the pull-down can't hold them low, so ${label} reads random values while the ${button ? "button is up" : "switch is open"}.`
      : `${board}'s pins have a pull-up but no pull-down, so with the ${button ? "button" : "switch"} to ${supply}, ${label} reads random values until it's ${button ? "pressed" : "closed"}.`,
  noPullDownFix: (supply, label, pull, button, resistor) =>
    `Wire the ${button ? "button" : "switch"} to GND instead of ${supply} and ${pullMessages.en.setUp(label, pull)}${resistor ? `, or ${pullMessages.en.downResistor(label, pull.downMax)}` : ""}.`,
};

const CAP_ZH: Record<Capability, string> = {
  out: "输出",
  pwm: "PWM",
  analog: "模拟输入",
  "i2c-sda": "I²C SDA",
  "i2c-scl": "I²C SCL",
  "uart-tx": "串口 TX",
  "uart-rx": "串口 RX",
  "spi-mosi": "SPI MOSI",
  "spi-miso": "SPI MISO",
  "spi-sck": "SPI SCK",
};

/** The kind of pin in Chinese ("PWM 引脚", "支持 PWM 和串口 TX 的引脚"); one word for one or several. */
function zhKind(w: PinWant): string {
  switch (w.kind) {
    case "cap":
      return cn`${CAP_ZH[w.cap]}引脚`;
    case "caps":
      return cn`支持${zhs.list(w.caps.map((c) => CAP_ZH[c]))}的引脚`;
    case "send":
      return "能发送信号的引脚";
    case "free":
      return "空闲的信号引脚";
    case "digital":
      return "数字引脚";
  }
}

const zhWires = (w: PinWant) => (w.many ? "这些导线" : "这条导线");

const zh: PinCapabilityMessages = {
  move: (want, labels, more) =>
    cn`把${zhWires(want)}改接到${zhKind(want)}${more ? "，例如" : "："}${zhs.list(labels, "or")}。`,
  moveNone: (want, board) =>
    cn`把${zhWires(want)}改接到${zhKind(want)}。${board}上的这类引脚都已占用，请先空出一个。`,
  moveTo: (label) => cn`把这条导线改接到${label}。`,
  removeWire: "删除这条导线。",
  i2cFix: (steps, board) => cn`连接${zhs.list(steps)}（${board}的 I²C 引脚）。`,
  noI2c: (board) => cn`${board}没有固定的 I²C 引脚，请换一块有固定 I²C 引脚的主板。`,

  jumperWhat: (input, driver, en) => cn`${input}连接到了${driver}，但${en}的跳线帽还插着。`,
  jumperWhy: (en, driver) => cn`跳线帽把${en}接到了 5V，所以${driver}输出低电平时会和它冲突。`,
  jumperFix: (en, setting, driver) =>
    cn`拔掉${en}的跳线帽（在元件设置中关闭“${setting ?? partText("zh", "l298n").setting("enJumpers").label}”），改由${driver}控制速度；或者删除这条导线。`,

  switchedWhat: (label, board, setting, current) =>
    cn`“${setting}”设为“${current}”时，${zhs.possessive(board, label)}没有接通。`,
  switchedWhy: (board, other) =>
    cn`这个引脚上的信号到不了${board}，所以${other ?? "接在它上面的元件"}无法与它通信。`,
  switchedFix: (setting, enable, jumper) =>
    cn`在元件设置中把“${setting}”改为“${enable}”，并相应地${jumper ? "移动跳线帽" : "拨动开关"}；或者删除这条导线。`,

  reservedWhat: (label, board) =>
    cn`${zhs.possessive(board, label)}由主板自己使用（例如闪存或复位），不要把元件连接到它上面。`,
  reservedWhy: (other, board) =>
    cn`把${other ?? "任何东西"}连接到它上面，可能会让${board}无法正常工作，甚至损坏它。`,

  notCapPin: (pin, io, cap) => cn`${pin}接在${io}上，而这个主板引脚不是${CAP_ZH[cap]}引脚。`,
  noCap: (pin, io, cap) => cn`${pin}接在${io}上，而这个主板引脚没有${CAP_ZH[cap]}功能。`,
  notI2c: (pin, io) => cn`${pin}接在${io}上，而这个主板引脚不是 I²C 引脚。`,
  i2cWhy: (part) => cn`I²C 只能用主板固定的 SDA 和 SCL 引脚，所以${part}不会响应。`,
  spiWhy: (part) => cn`SPI 只能用主板的 SPI 引脚（MOSI、MISO 和 SCK），所以${part}不会响应。`,
  busSharedWhat: (bus, other, io) => cn`${bus}和${other}都接在${io}上。`,
  busSharedWhy: (line, other) =>
    cn`这个引脚是${CAP_ZH[line]}线，主板在总线上通信时它会不停变化。${other}会跟着变化，元件无法正常工作。`,
  busSharedFix: (other, move) => cn`${other}：${move}`,
  pwmWhy: (part, pin, label) =>
    cn`${part}的${pin}需要脉冲信号（PWM），而${label}产生不了。`,
  needsWhy: (part, cap, pin, label) =>
    cn`${part}的${pin}需要${CAP_ZH[cap]}，而${label}提供不了。`,
  serialWhy: (part, pin, label) =>
    cn`${part}通过${pin}发送串口数据，而${label}接收不了。`,
  serialSplitWhat: (part, board, a, b) =>
    cn`${part}的串口引脚接在了${board}的两个不同串口上：${a.pin}接在${a.io}（${a.port}），${b.pin}接在${b.io}（${b.port}）。`,
  serialSplitWhy: (part, board) =>
    cn`一个串口用它自己的一对引脚收发数据。${board}上的程序打开一个串口，只能用到这两根线中的一根，所以它要么只能向${part}发送，要么只能接收，无法两者兼顾。`,
  serialSplitFix: (from, to, port) => cn`把${from}上的线移到${to}，也就是${port}的另一个引脚。`,
  serialSplitFixBoth: (port, tx, rx) => cn`把两根线接到同一个串口的一对引脚上，例如${port}：${tx}和${rx}。`,

  noReceiveWhat: (pin, io, board) => cn`${pin}接在${io}上，而${board}上的程序在这个引脚上接收不了串口数据。`,
  noReceiveWhy: (board, io, usb, hardware, soft) =>
    usb
      ? cn`${io}是 USB 接口自己的串口线：串口监视器和每次上传都要用它，接在这里的元件会和它们冲突。`
      : cn`${board}只能在硬件串口的 RX 引脚（${zhs.list(hardware)}）上接收串口数据，或者用 SoftwareSerial 在${zhs.list(soft)}上接收。${io}不在其中，所以程序永远收不到这个元件发来的数据。`,
  noReceiveFix: (io, labels) => cn`把${io}上的线移到${zhs.list(labels, "or")}。`,
  noReceiveFixNone: (io, board) => cn`把${io}上的线移到能接收串口数据的引脚上。${board}上这样的引脚都已占用，请先腾出一个。`,
  serialPairWhat: (part, a, b, tx) =>
    cn`${part}的${a.pin}接在${a.io}（${a.port}的 RX 引脚）上，但${b.pin}接在${b.io}上，这不是${a.port}的 TX 引脚（${tx}）。`,
  serialPairWhy: (part, io, port) =>
    cn`${io}只能作为${port}来接收，而硬件串口只从它自己的 TX 引脚发送，所以程序要么只能收到${part}的数据，要么只能向它发送，无法两者兼顾。`,

  serialCrowdWhat: (board, ports, parts) =>
    cn`${board}只有${ports}个串口可以接元件，而有${parts.length}个元件各需要一个：${zhs.list(parts)}。`,
  serialCrowdWhy: (board, ports) =>
    cn`一个串口只能和一个元件通信。${board}的另一个串口是 USB 接口用的，串口监视器要用它，所以只剩${ports}个。`,
  serialCrowdFix: (extra) => cn`去掉${zhs.list(extra, "or")}，或者换一块串口更多的主板。`,

  inputOnlyWhat: (io, inputs) => cn`${io}只能输入，所以驱动不了${zhs.list(inputs)}。`,
  inputOnlyWhy: (label, parts) =>
    cn`${label}只能读取信号、不能发送信号，所以${zhs.list(parts)}不会响应。`,
  analogWhat: (label) => cn`${label}只能做模拟输入，所以无法读取或驱动数字信号。`,
  analogWhy: (board, label, pins) =>
    cn`${board}在${label}上只能测量电压，所以${zhs.list(pins)}接在那里无法工作。`,

  floatWhat: (io, buttons) => cn`${io}读取${zhs.list(buttons)}时，没有任何东西固定它的电平。`,
  floatWhy: (label, button) =>
    cn`${label}没有内部上拉或下拉，所以${button ? "按钮没按下" : "开关断开"}时读到的是随机值。`,
  floatFix: (toGround, label, labels, more, pull) => {
    const p = pullMessages.zh;
    const list = labels.length ? cn`（${more ? "例如" : ""}${zhs.list(labels, "or")}）` : "";
    if (toGround)
      return pull.up
        ? cn`把这条导线改接到带上拉的引脚${list}，并${p.useUp(pull.up)}；或者在${label}和${p.rail(pull.rail)}之间加一个 10 kΩ 电阻。`
        : cn`${p.setUp(label, pull)}。`;
    return pull.down
      ? cn`把这条导线改接到带下拉的引脚${list}，并${p.useDown(pull.down)}；或者${p.downResistor(label, pull.downMax)}。`
      : cn`${p.downResistor(label, pull.downMax)}。`;
  },

  noPullDownWhat: (io, button) => cn`${io}在${button ? "按钮没按下" : "开关断开"}时是悬空的。`,
  noPullDownWhy: (board, supply, label, button, weak) =>
    weak
      ? cn`${board}的引脚有上拉，但部分芯片的下拉无法把引脚拉低，所以${label}在${button ? "按钮没按下" : "开关断开"}时读到的是随机值。`
      : cn`${board}的引脚有上拉但没有下拉，所以${button ? "按钮" : "开关"}接到${supply}时，${label}在${button ? "按下" : "开关闭合"}之前读到的是随机值。`,
  noPullDownFix: (supply, label, pull, button, resistor) =>
    cn`把${button ? "按钮" : "开关"}改接到 GND（地），不要接${supply}，并${pullMessages.zh.setUp(label, pull)}${resistor ? cn`；或者${pullMessages.zh.downResistor(label, pull.downMax)}` : ""}。`,
};

export const pinCapabilityMessages: Record<Lang, PinCapabilityMessages> = { en, zh };
