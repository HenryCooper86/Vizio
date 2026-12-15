// Helpers the warning rules share: naming parts and pins in copy, finding a
// board's free pins, and building stable ids. Names follow the context's
// language; the English grammar helpers and number formats live in
// src/i18n/checks/shared.ts and are re-exported here.

import { pick } from "../../i18n/lang";
import { partText, pinLabelText } from "../../i18n/partText";
import { sharedMessages, type SharedMessages } from "../../i18n/checks/shared";
import { CATALOG, allParts, getPart } from "../../parts/catalog";
import { cableTypeFor, sameVideoWay, takesPower } from "../../parts/ports";
import { usbSerialPins } from "../../parts/serialPorts";
import { defaultSettings, resolvePins } from "../../parts/types";
import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  PortDef,
} from "../../parts/types";
import type { Net, NetPin, NetVolts } from "../nets";
import { pinKey } from "../nets";
import type { RuleContext, RuleId } from "../types";

export { article, ma, range, volts } from "../../i18n/checks/shared";

/** The shared words in the context's language. */
export const words = (ctx: RuleContext): SharedMessages =>
  pick(sharedMessages, ctx.lang);

export function partName(ctx: RuleContext, partId: string): string {
  return (
    ctx.design.parts.find((p) => p.id === partId)?.name ?? words(ctx).aPart
  );
}

/**
 * A pin label as the maker reads it: Vizio's own notes ("(pin 5)") in the
 * context's language, the printed label untouched. Display only: anything
 * that sorts or compares labels uses the raw label.
 */
export function pinLabel(ctx: RuleContext, label: string): string {
  return pinLabelText(ctx.lang, label);
}

/** "Arduino Uno R3's GND": a placed part's name and a pin label (or a port's or tie group's name). */
export function labelOn(ctx: RuleContext, partId: string, label: string) {
  return words(ctx).possessive(partName(ctx, partId), pinLabel(ctx, label));
}

/** A placed part's descriptive text (port labels, socket nouns, settings) in the context's language. */
export function textOf(ctx: RuleContext, partId: string) {
  return partText(
    ctx.lang,
    ctx.design.parts.find((p) => p.id === partId)?.type ?? "",
  );
}

/** "Arduino Uno R3's D5": the placed part's name and the pin's label. */
export function pinName(ctx: RuleContext, np: NetPin): string {
  return labelOn(ctx, np.ref.part, np.def.label);
}

// The top of the 3.3 V logic range: "VIH High-level input voltage … max
// VDD + 0.3" = 3.6 V (ESP32 datasheet, Table 5-3,
// https://documentation.espressif.com/esp32_datasheet_en.pdf). A level above
// it is a 5 V-class level for rule 2.
export const HIGH = 3.6;
// R8: a pin below the 3.3 V class (a 1.8 V pin) takes up to its own level plus
// the same 0.3 V margin, a generic figure (2.1 V for a 1.8 V pin), so warnings
// there say "may". A pin above LOW_CLASS keeps the firm 3.6 V limit, as in
// version 1. R24: only a pin with a fixed board level gets the estimate; a pin
// whose level follows a supply (a TB6612 input on its VCC) keeps the firm
// limit whatever that supply gives, as in version 1.
const MARGIN = 0.3;
const LOW_CLASS = 2.5;

export type Limit = { volts: number; estimate: boolean };

/** The highest level a victim pin can take, and whether that's an estimate. */
export function limitOf(ctx: Pick<RuleContext, "power">, victim: NetPin): Limit {
  const own = ctx.power.levels.get(pinKey(victim.ref));
  const fixed = victim.def.logic !== undefined && "value" in victim.def.logic;
  if (!fixed || own === undefined || own > LOW_CLASS)
    return { volts: HIGH, estimate: false };
  return { volts: own + MARGIN, estimate: true };
}

/**
 * The most a switch may put on a board io pin: `limitOf` for a pin that isn't
 * 5 V tolerant, the pin's own `maxSignalVolts` for one that is. Undefined
 * when the limit isn't known (a tolerant pin without the figure, or a pin
 * whose level isn't known): never guessed.
 */
export function switchLimit(
  ctx: Pick<RuleContext, "power">,
  io: NetPin,
): Limit | undefined {
  if (ctx.power.levels.get(pinKey(io.ref)) === undefined) return undefined;
  if (io.def.tolerant5V !== true) return limitOf(ctx, io);
  const max = io.def.maxSignalVolts;
  return max ? { volts: max.value, estimate: Boolean(max.estimate) } : undefined;
}

/** A source pin's nominal volts and its highest volts (a full LiPo). */
export function sourceVolts(def: PinDef): { nominal?: Figure; top?: Figure } {
  return {
    nominal: def.volts ?? def.maxVolts,
    top: def.maxVolts ?? def.volts,
  };
}

/** True when a source's voltage fits a pin's accepted range. */
export function fits(def: PinDef, min?: Figure, max?: Figure): boolean {
  const { nominal, top } = sourceVolts(def);
  if (!nominal || !top) return false;
  return (
    (!min || nominal.value >= min.value) && (!max || top.value <= max.value)
  );
}

/**
 * Catalog batteries (at their default settings) whose voltage fits
 * `min`–`max` and that can give `needMa`, leaving out `exceptType`. A supply
 * whose output is a port's line (a power adapter's USB-C plug) takes a cable,
 * not a wire, and one with a required port (the PoE module on its board's
 * header) can't work alone, so neither is a battery to wire up.
 */
export function batteryNames(
  min: Figure | undefined,
  max: Figure | undefined,
  needMa: number,
  exceptType?: string,
): string[] {
  const out: string[] = [];
  for (const def of CATALOG) {
    if (!def.alwaysPowered || def.mains || def.id === exceptType) continue;
    if (def.ports?.some((p) => p.required)) continue;
    const pins = resolvePins(def, defaultSettings(def));
    const plus = pins.find((p) => p.kind === "power-out");
    if (!plus || plus.port || !fits(plus, min, max)) continue;
    if ((plus.maxCurrentMa?.value ?? 0) < needMa) continue;
    out.push(def.name);
  }
  return out;
}

/**
 * Unwired supply pins on placed parts that are sure to be live: a battery, or
 * a part powered by its own supply (USB on). A port's line takes a cable, not
 * a wire, so it is never one. A part with a required port that has no cable
 * (a PoE module not yet on its board) can't work, so it gives nothing (B56).
 */
export function placedSupplies(
  ctx: RuleContext,
): { part: string; def: PinDef }[] {
  const out: { part: string; def: PinDef }[] = [];
  const wired = new Set<string>();
  for (const n of ctx.nets) for (const p of n.pins) wired.add(pinKey(p.ref));
  for (const placed of ctx.design.parts) {
    const def = getPart(placed.type);
    if (!def) continue;
    const settings = { ...defaultSettings(def), ...placed.settings };
    const selfPowered =
      def.alwaysPowered ||
      (def.poweredBySetting && settings[def.poweredBySetting] === true);
    if (!selfPowered) continue;
    if (emptyRequiredPort(ctx, placed.id)) continue;
    for (const p of pinsOfPart(ctx, placed.id))
      if (
        !p.port &&
        (p.kind === "power-out" || p.kind === "power-rail") &&
        !wired.has(pinKey({ part: placed.id, pin: p.id }))
      )
        out.push({ part: placed.id, def: p });
  }
  return out;
}

/** A required port of a placed part with no cable in it. */
export function emptyRequiredPort(
  ctx: RuleContext,
  partId: string,
): PortDef | undefined {
  const placed = ctx.design.parts.find((x) => x.id === partId);
  return (getPart(placed?.type ?? "")?.ports ?? []).find(
    (q) =>
      q.required &&
      !ctx.design.cables.some((c) =>
        [c.a, c.b].some((e) => e.part === partId && e.port === q.id),
      ),
  );
}

/**
 * A reserved pin that another position of one of the board's choice settings
 * connects (the RDK S100's SW6 levers): that setting, its current option's
 * label, the option that connects the pin, and the pin as it is there.
 *
 * Limit (B49): it changes one setting at a time, so a pin that only two
 * settings changed together would connect is reported as reserved. No
 * catalog part has one: the S100's two SW6 levers switch disjoint pins
 * (3/5/8/10 and 12/35/38/40), and a signal test checks every part for it.
 */
export function switchedOff(
  ctx: RuleContext,
  reserved: NetPin,
):
  | {
      setting: string;
      current: string;
      enable: string;
      label: string;
      /** The setting's id and the two option values, for copy in other languages. */
      settingId: string;
      currentValue: string;
      enableValue: string;
    }
  | undefined {
  const placed = ctx.design.parts.find((p) => p.id === reserved.ref.part);
  const def = placed && getPart(placed.type);
  if (!placed || !def) return undefined;
  const values = { ...defaultSettings(def), ...placed.settings };
  for (const s of def.settings ?? []) {
    if (s.type !== "choice") continue;
    const current = s.options.find((o) => o.value === values[s.id]);
    for (const o of s.options) {
      if (o.value === values[s.id]) continue;
      const pin = resolvePins(def, { ...values, [s.id]: o.value }).find(
        (p) => p.id === reserved.ref.pin,
      );
      if (pin && pin.kind !== "reserved")
        return {
          setting: s.label,
          current: current?.label ?? String(values[s.id]),
          enable: o.label,
          label: pin.label,
          settingId: s.id,
          currentValue: String(values[s.id]),
          enableValue: o.value,
        };
    }
  }
  return undefined;
}

/**
 * How a port takes part in power: it takes power (a board's power socket, a
 * camera's 3.3 V), gives it (a supply's plug, a board's camera socket, an
 * adapter's side that passes the other side's power on), both (a board's
 * USB-C, which is its 5 V rail) or neither.
 */
export function portRole(def: PartDef, portId: string) {
  const pins = resolvePins(def, defaultSettings(def));
  const lines = pins.filter((p) => p.port?.id === portId);
  // A line tied to another port's line passes power through the part.
  const passedOn = (line: PinDef) =>
    (def.ties ?? []).some(
      (g) =>
        g.includes(line.id) &&
        pins.some((q) => g.includes(q.id) && q.port && q.port.id !== portId),
    );
  return {
    takes:
      takesPower(pins, def.ties, portId) ||
      // A line the part needs (a servo's Vcc), even when it passes it on too.
      lines.some(
        (l) =>
          (l.kind === "power-in" || l.kind === "power-rail") &&
          (l.powersPart || l.required),
      ),
    gives: lines.some(
      (l) =>
        l.kind === "power-out" ||
        l.kind === "power-rail" ||
        (l.kind === "power-in" && passedOn(l)),
    ),
  };
}

/**
 * Catalog ports a cable from `port` (on a part of type `own`) can go to, best
 * first, on parts other than `own`:
 * - when the port names the boards it's made for (`worksWith`), only theirs,
 *   in that order;
 * - a port whose own list leaves `own` out is skipped (a camera made for the
 *   RDK X5 isn't offered to an adapter);
 * - otherwise by power: a port that takes power goes to one that gives it,
 *   and the other way round (a camera to a board's socket, an adapter's
 *   camera side, which passes the board's power on, to a camera);
 * - then boards, in catalog order whatever their socket type (backlog
 *   ruling R16: a Pi camera's 15-pin plug leads to the Raspberry Pi 5, not
 *   to the RDK X3 Module just because its socket is also 15-pin), then
 *   other parts' sockets of the port's own type, then catalog order.
 */
export function socketsFor(
  own: string,
  port: PortDef,
): { def: PartDef; port: PortDef }[] {
  const ownDef = getPart(own);
  const role = ownDef ? portRole(ownDef, port.id) : undefined;
  const list = port.worksWith;
  const all = allParts();
  const found: { def: PartDef; port: PortDef; rank: number[] }[] = [];
  all.forEach((def, i) => {
    if (def.id === own) return;
    if (list && !list.includes(def.id)) return;
    for (const q of def.ports ?? []) {
      if (!cableTypeFor(port.type, q.type)) continue;
      if (sameVideoWay(port, q)) continue;
      if (q.worksWith && !q.worksWith.includes(own)) continue;
      // A list already says where it goes; without one, power decides.
      const far = portRole(def, q.id);
      if (!list && role?.takes && !role.gives && !far.gives) continue;
      if (!list && role?.gives && !role.takes && !far.takes) continue;
      found.push({
        def,
        port: q,
        rank: [
          list ? list.indexOf(def.id) : 0,
          def.category === "Boards" ? 0 : 1,
          def.category === "Boards" || q.type === port.type ? 0 : 1,
          i,
        ],
      });
    }
  });
  const order = (a: number[], b: number[]) =>
    a.reduce((r, x, k) => r || x - b[k], 0);
  return found
    .sort((a, b) => order(a.rank, b.rank))
    .map(({ def, port: q }) => ({ def, port: q }));
}

export function warningId(rule: RuleId, keys: string[]): string {
  return `${rule}:${[...keys].sort().join(",")}`;
}

/** Placed-part ids in first-seen order. */
export function partsOf(pins: NetPin[]): string[] {
  return [...new Set(pins.map((p) => p.ref.part))];
}

export function catalogName(type: string): string {
  return getPart(type)?.name ?? type;
}

export function pinsOfPart(ctx: RuleContext, partId: string): PinDef[] {
  const p = ctx.design.parts.find((x) => x.id === partId);
  const def = p && getPart(p.type);
  if (!p || !def) return [];
  return resolvePins(def, { ...defaultSettings(def), ...p.settings });
}

/** The pin ids tied to this pin on its part (itself included). */
export function tieGroup(
  ctx: RuleContext,
  partId: string,
  pinId: string,
): string[] {
  const type = ctx.design.parts.find((p) => p.id === partId)?.type ?? "";
  return getPart(type)?.ties?.find((g) => g.includes(pinId)) ?? [pinId];
}

/**
 * The name of the tie group this pin is in (`PartDef.tieNames`, keyed by the
 * group's first pin), or undefined when the group has none.
 */
export function tieName(
  ctx: RuleContext,
  partId: string,
  pinId: string,
): string | undefined {
  return textOf(ctx, partId).tieName(tieGroup(ctx, partId, pinId)[0]);
}

/**
 * pinName for a pin that stands for its whole tie group (a tie's sources or
 * loads counted once): the group's name when it has one ("RDK S100 Camera
 * Expansion Board's GMSL 12 V feed"), else the pin's own label.
 */
export function tiePinName(ctx: RuleContext, np: NetPin): string {
  const name = tieName(ctx, np.ref.part, np.def.id);
  return name ? labelOn(ctx, np.ref.part, name) : pinName(ctx, np);
}

/**
 * A wire ends on this pin or on a pin tied to it (R7). A tie to a port line
 * doesn't count: the bus servo adapter's DC+ isn't wired just because a servo
 * is cabled to the socket it feeds.
 */
export function tieWired(
  ctx: RuleContext,
  partId: string,
  pinId: string,
): boolean {
  const group = tieGroup(ctx, partId, pinId);
  return ctx.design.wires.some((w) =>
    [w.a, w.b].some((e) => e.part === partId && group.includes(e.pin)),
  );
}

const naturalLabel = (a: PinDef, b: PinDef) =>
  a.label.localeCompare(b.label, "en", { numeric: true });

// Bus pins are kept for their bus: suggesting the Uno's D0/D1 or A4/A5 for a
// plain signal would break serial or I²C.
const BUS: Capability[] = ["uart-tx", "uart-rx", "i2c-sda", "i2c-scl"];

// Pins that work but are poor first suggestions for a beginner, listed last.
// ESP32 strapping pins 0, 2, 5, 12 and 15 set the boot mode: "GPIO12 pulled
// high at boot selects 1.8 V flash and stops the board booting" (the part
// file's note, from https://documentation.espressif.com/esp32_datasheet_en.pdf).
// ESP32-S3 strapping pins 0, 3, 45 and 46 "need to be at certain logic levels
// at startup" (https://documentation.espressif.com/esp32-s3_datasheet_en.pdf).
// The Nano's A6 and A7 reach only the ADC: the official pinout gives them
// "ADC[6]" and "ADC[7]" with no port pin and no digital number
// (https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf), so they
// can't read a digital signal.
// This only orders suggestions; it never makes a warning fire.
const LAST: Record<string, Set<string>> = {
  "esp32-devkitc": new Set(["gpio0", "gpio2", "gpio5", "gpio12", "gpio15"]),
  "esp32-s3-devkitc-1": new Set(["gpio0", "gpio3", "gpio45", "gpio46"]),
  "arduino-nano": new Set(["a6", "a7"]),
  // ESP32-C3: "Strapping pins: GPIO2, GPIO8, and GPIO9"
  // (https://www.espressif.com/sites/default/files/documentation/esp32-c3_datasheet_en.pdf, §3);
  // on the DevKitM-1, GPIO8 also drives the RGB LED and GPIO9 is the Boot button.
  "esp32-c3-devkitm-1": new Set(["gpio2", "gpio8", "gpio9"]),
};

const UART: Capability[] = ["uart-tx", "uart-rx"];
// SPI lines, routed like serial on the ESP32s (rulings R150). They are not
// counted as a pin's extra capabilities, so a plain suggestion ("a PWM pin")
// lists the same pins it did before boards had SPI marked.
const SPI: Capability[] = ["spi-mosi", "spi-miso", "spi-sck"];

/**
 * A board's unwired io pins that have every capability in `caps`, best first:
 * ordinary pins before boot-sensitive ones, then the fewest extra
 * capabilities (so dedicated pins stay free),
 * at most `limit`, listed in label order. `more` says whether others were left out.
 *
 * Only a pin's fixed `caps` count, except for serial and SPI: when `caps`
 * asks for a UART or SPI capability, pins the chip can route it to
 * (`routable`, the ESP32's GPIO matrix) fit too. They rank after the pins
 * that have it fixed, and are listed after them, so the board's default
 * serial or SPI pins come first. The serial pins the board's own USB chip
 * holds are the exception: they come last (`usbSerialPins`, R185).
 */
export function freePins(
  ctx: RuleContext,
  partId: string,
  caps: Capability[],
  limit = 6,
): { labels: string[]; more: boolean } {
  const { ranked, routed } = rankFreePins(ctx, partId, caps);
  const best = ranked
    .slice(0, limit)
    .sort((a, b) => routed(a) - routed(b) || naturalLabel(a, b));
  return { labels: best.map((p) => pinLabel(ctx, p.label)), more: ranked.length > limit };
}

/**
 * The pins `freePins` chooses from, best first: what "Connect it for me"
 * tries in turn (R180), so its choices are the ones a to-finish note names.
 */
export function rankedFreePins(ctx: RuleContext, partId: string, caps: Capability[]): PinDef[] {
  return rankFreePins(ctx, partId, caps).ranked;
}

function rankFreePins(
  ctx: RuleContext,
  partId: string,
  caps: Capability[],
): { ranked: PinDef[]; routed: (pin: PinDef) => number } {
  const wired = new Set<string>();
  for (const n of ctx.nets) for (const p of n.pins) wired.add(pinKey(p.ref));
  const serial = caps.some((c) => UART.includes(c) || SPI.includes(c));
  const fixed = (pin: PinDef) => caps.every((c) => pin.caps?.includes(c));
  const has = (pin: PinDef, c: Capability) =>
    Boolean(pin.caps?.includes(c) || (serial && pin.routable?.includes(c)));
  const fits = pinsOfPart(ctx, partId).filter(
    (pin) =>
      pin.kind === "io" &&
      !wired.has(pinKey({ part: partId, pin: pin.id })) &&
      caps.every((c) => has(pin, c)) &&
      !(pin.caps ?? []).some((c) => BUS.includes(c) && !caps.includes(c)),
  );
  const type = ctx.design.parts.find((p) => p.id === partId)?.type ?? "";
  const usb = usbSerialPins(type);
  const last = (pin: PinDef) => Number((LAST[type]?.has(pin.id) ?? false) || (serial && usb.includes(pin.id)));
  // 0 for every pin unless serial or SPI was asked for, so other suggestions
  // are unchanged.
  const routed = (pin: PinDef) => Number(!fixed(pin));
  const extra = (pin: PinDef) =>
    (pin.caps ?? []).filter((c) => !caps.includes(c) && !SPI.includes(c))
      .length;
  const ranked = [...fits].sort(
    (a, b) =>
      last(a) - last(b) ||
      routed(a) - routed(b) ||
      extra(a) - extra(b) ||
      naturalLabel(a, b),
  );
  return { ranked, routed };
}

// The level shifter's two rails (part data: "HV to the 5 V side, LV to the
// 3.3 V side").
const SHIFTER = "level-shifter-bss138";

export type ShifterRails = {
  lv: { net: Net; volts: NetVolts };
  hv: { net: Net; volts: NetVolts };
};

/** A level shifter whose LV rail is at a higher voltage than its HV rail. */
export function swappedShifter(
  ctx: RuleContext,
  partId: string,
): ShifterRails | undefined {
  const placed = ctx.design.parts.find((p) => p.id === partId);
  if (placed?.type !== SHIFTER) return undefined;
  const side = (pin: string) => {
    const key = pinKey({ part: partId, pin });
    const net = ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
    const volts = net && ctx.power.netVolts.get(net.id);
    return net && volts ? { net, volts } : undefined;
  };
  const lv = side("lv");
  const hv = side("hv");
  if (!lv || !hv || lv.volts.volts <= hv.volts.volts) return undefined;
  return { lv, hv };
}

/**
 * A power input on a net whose live voltage is below what it needs: power-wrong-place's
 * "too low" victim. A live rail makes its own voltage, so only sinks qualify. Rules that
 * count current (too-much-current) leave these loads out: the wrong rail is the one mistake.
 */
export function underFed(ctx: RuleContext, net: Net, np: NetPin): boolean {
  if (np.def.kind !== "power-in" && np.def.kind !== "power-rail") return false;
  const nv = ctx.power.netVolts.get(net.id);
  if (!nv || !np.def.minInVolts) return false;
  const live = nv.sources.some((s) => pinKey(s.ref) === pinKey(np.ref));
  return !live && nv.volts < np.def.minInVolts.value;
}
