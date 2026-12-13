// "Pin setup code": the wired pins of one board as constants and modes in the
// language people use on that board. The facts (numbers, names, modes) come
// from pinSetupModel; this file only spells them. Code and identifiers are
// ASCII; comments follow the interface language.

import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { pinSetupMessages } from "../i18n/export";
import type { BusKind, PinSetupMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { pinLabelText } from "../i18n/partText";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { linuxSerialPortOf } from "../parts/serialPorts";
import { boardLanguage, i2cBus, pinSetupModel, pullDownMaxKohm } from "./pinSetupModel";
import type { CodeLanguage, I2cLine, SetupPin } from "./pinSetupModel";
import { slugOf } from "./slug";

export type PinSetupResult = { code: string; filename: string; language: CodeLanguage };

const BUS_KIND: Record<string, BusKind> = {
  "arduino-uno-r3": "avr",
  "arduino-nano": "avr",
  "arduino-mega-2560-r3": "mega",
  "esp32-c3-devkitm-1": "esp32-c3",
  "pi-pico-w": "pico",
  "esp32-devkitc": "esp32",
  "esp32-s3-devkitc-1": "esp32",
  "pi-pico-2": "pico",
};

/**
 * One line of text for a comment. A line break (any kind: \r, U+2028, NEL) or
 * another control character could end the comment or upset a compiler, and a
 * trailing backslash (or its trigraph ??/) would join the next line to a C++
 * `//` comment, so those go.
 */
const oneLine = (s: string): string =>
  s
    .replace(/[\s\x00-\x1f\x7f-\x9f]+/g, " ")
    .trim()
    .replace(/(?:\\|\?\?\/|\s)+$/, "");

/**
 * The board's part of the filename: the placed board's name ("arduino-uno-r3",
 * "arduino-uno-r3-2" for the app's second copy), or its type when the name has
 * no ASCII to use. Two boards that would still share one get -2, -3 in design
 * order, so each board's file has its own name.
 */
function boardStem(d: Design, boardPartId: string): string {
  const own = (p: Design["parts"][number]) =>
    /[A-Za-z0-9]/.test(p.name.normalize("NFKD")) ? slugOf(p.name) : slugOf(p.type);
  const boards = d.parts.filter((p) => boardLanguage(p.type) !== null);
  const seen = new Map<string, number>();
  for (const p of boards) {
    const stem = own(p);
    const n = (seen.get(stem) ?? 0) + 1;
    seen.set(stem, n);
    if (p.id === boardPartId) return n === 1 ? stem : `${stem}-${n}`;
  }
  return slugOf(d.parts.find((p) => p.id === boardPartId)?.type ?? "");
}

/** `hideWarnings`: a challenge is running, so the header leaves out the count of warnings. */
export function pinSetup(d: Design, boardPartId: string, lang: Lang, hideWarnings = false): PinSetupResult | null {
  const model = pinSetupModel(d, boardPartId);
  const placed = d.parts.find((p) => p.id === boardPartId);
  if (!model || !placed) return null;
  const t = pinSetupMessages[lang];
  const language = model.language;
  const busKind = BUS_KIND[placed.type] ?? "linux";
  const c = language === "arduino" ? "//" : "#";

  const partName = (id: string) => d.parts.find((p) => p.id === id)?.name ?? "";
  const pinDef = (partId: string, pinId: string) => {
    const part = d.parts.find((p) => p.id === partId);
    const def = part && getPart(part.type);
    return part && def
      ? resolvePins(def, { ...defaultSettings(def), ...part.settings }).find((x) => x.id === pinId)
      : undefined;
  };
  const pinLabel = (partId: string, pinId: string): string => {
    const pin = pinDef(partId, pinId);
    return pin ? pinLabelText(lang, pin.label) : pinId;
  };
  const connectsText = (r: { part: string; pin: string }) =>
    oneLine(t.connects(partName(r.part), pinLabel(r.part, r.pin)));
  // Tied pins of one part (a button's two legs) read as one part: "Button · 1/2".
  const partnersText = (partners: { part: string; pin: string }[]): string => {
    const byPart = new Map<string, string[]>();
    for (const r of partners) byPart.set(r.part, [...(byPart.get(r.part) ?? []), pinLabel(r.part, r.pin)]);
    return t.list([...byPart].map(([part, labels]) => oneLine(t.connects(partName(part), labels.join("/")))));
  };

  // Header.
  const out: string[] = [];
  const comment = (text: string) => out.push(`${c} ${oneLine(text)}`);
  comment(t.designLine(d.name));
  comment(t.boardLine(placed.name));
  comment(t.madeBy);
  const warnings = hideWarnings ? [] : runChecks(d, lang);
  if (warnings.length) {
    const problems = warnings.filter((w) => w.severity === "problem").length;
    comment(t.countLine(problems, warnings.length - problems));
  }
  out.push("");

  // Constants.
  const trailing = (p: SetupPin): string => {
    const text = oneLine(partnersText(p.partners));
    return text ? `  ${c} ${text}` : "";
  };
  const noteText = (p: SetupPin): string | null =>
    p.note
      ? oneLine(
          t.note(p.note, {
            number: p.number,
            board: p.otherBoard ? connectsText(p.otherBoard) : undefined,
            about: p.noteAbout ? connectsText(p.noteAbout) : undefined,
            pullDownMax: pullDownMaxKohm(placed.type),
          }),
        )
      : null;

  const constants: string[] = [];
  const setupLines: string[] = [];
  const imports = new Set<string>();

  // Name order, numbers counted as numbers (IN2 before IN10).
  const sorted = [...model.pins].sort((x, y) => x.name.localeCompare(y.name, "en", { numeric: true }));
  for (const p of sorted) {
    let line: string;
    let init: string | null = null;
    if (language === "arduino") {
      line = `const int ${p.name} = ${p.number};`;
      if (p.mode)
        init = `pinMode(${p.name}, ${p.mode === "output" ? "OUTPUT" : p.mode === "input" ? "INPUT" : "INPUT_PULLUP"});`;
    } else {
      // Python: the number is the constant; a mode adds a lowercase pin object.
      line = `${p.name} = ${p.number}`;
      const obj = p.name.toLowerCase();
      if (language === "micropython") {
        imports.add("Pin");
        if (p.mode)
          init = `${obj} = Pin(${p.name}, ${
            p.mode === "output" ? "Pin.OUT" : p.mode === "input" ? "Pin.IN" : "Pin.IN, Pin.PULL_UP"
          })`;
      } else if (language === "gpiozero") {
        if (p.mode) {
          const cls = p.mode === "output" ? "DigitalOutputDevice" : p.mode === "input" ? "DigitalInputDevice" : "Button";
          imports.add(cls);
          init = `${obj} = ${cls}(${p.name})`;
        }
      } else if (p.mode === "output") init = `GPIO.setup(${p.name}, GPIO.OUT)`;
      else if (p.mode === "input") init = `GPIO.setup(${p.name}, GPIO.IN)`;
    }
    constants.push(line + trailing(p));
    const note = noteText(p);
    if (note) constants.push(`${c} ${note}`);
    if (init) setupLines.push(init);
  }

  const boardDef = getPart(placed.type);
  const boardPins = boardDef ? resolvePins(boardDef, { ...defaultSettings(boardDef), ...placed.settings }) : [];
  if (model.unnumbered.length) {
    const labels = model.unnumbered.map((id) => {
      const pin = boardPins.find((x) => x.id === id);
      return pin ? pinLabelText(lang, pin.label) : id;
    });
    constants.push(`${c} ${oneLine(t.unnumbered(labels))}`);
  }
  if (!model.pins.length && !model.unnumbered.length) constants.push(`${c} ${t.nothingWired}`);

  // One comment per bus.
  const ofBus = (bus: SetupPin["bus"]) => model.pins.filter((p) => p.bus === bus);
  const names = (bus: SetupPin["bus"]) => ofBus(bus).map((p) => p.name);
  const sda = names("i2c-sda");
  const scl = names("i2c-scl");
  const busLines: string[] = [];
  if (sda.length || scl.length) {
    // The pin's I²C line from the board map (ruling R76), only when the board
    // pin carries that line in the catalog too and it is the line wired there.
    const lineOf = (p: SetupPin, want: I2cLine["line"]): I2cLine | null => {
      const l = i2cBus(placed.type, p.number);
      const caps = boardPins.find((x) => x.id === p.boardPin)?.caps ?? [];
      return l && l.line === want && caps.includes(`i2c-${want}`) ? l : null;
    };
    const sdaLine = sda.length === 1 ? lineOf(ofBus("i2c-sda")[0], "sda") : null;
    const sclLine = scl.length === 1 ? lineOf(ofBus("i2c-scl")[0], "scl") : null;
    const lookup = () =>
      t.i2c(busKind, sda.length === 1 ? sda[0] : null, scl.length === 1 ? scl[0] : null);
    if (busKind === "avr" || busKind === "mega" || busKind === "esp32" || busKind === "esp32-c3") busLines.push(lookup());
    else if (!sda.length || !scl.length) busLines.push(t.i2cMissing(sda.length ? "SCL" : "SDA"));
    else if (!sdaLine || !sclLine) busLines.push(lookup());
    else if (sdaLine.controller !== sclLine.controller)
      busLines.push(t.i2cSplit(sdaLine.controller, sclLine.controller));
    else if (language === "micropython" && sdaLine.bus !== undefined) {
      imports.add("I2C");
      setupLines.push(`i2c = I2C(${sdaLine.bus}, sda=Pin(${sda[0]}), scl=Pin(${scl[0]}))`);
    } else if (language === "gpiozero" && sdaLine.bus !== undefined) busLines.push(t.i2cPi(sdaLine.bus));
    else busLines.push(t.i2cController(sdaLine.controller));
  }
  if (names("uart").length) {
    // A board with several serial ports (the Pi 5, R163): one line per port
    // in use, and one for a part whose serial pins sit on two ports.
    const ported = ofBus("uart").flatMap((p) => {
      const line = linuxSerialPortOf(placed.type, p.boardPin);
      return line ? [{ p, line }] : [];
    });
    if (!ported.length) busLines.push(t.uart(busKind));
    else {
      const ports = [...new Map(ported.map((x) => [x.line.port, x.line])).values()].sort((a, b) => a.port - b.port);
      for (const line of ports)
        busLines.push(t.uartPort(ported.filter((x) => x.line.port === line.port).map((x) => x.p.name), line.overlay, line.device));
      const byPart = new Map<string, Set<number>>();
      for (const { p, line } of ported)
        for (const r of p.partners) byPart.set(r.part, (byPart.get(r.part) ?? new Set()).add(line.port));
      for (const [part, on] of byPart)
        if (on.size > 1) busLines.push(t.uartSplit(d.parts.find((x) => x.id === part)?.name ?? part, [...on].sort((a, b) => a - b).map((n) => `UART${n}`)));
    }
  }
  if (names("spi").length) {
    // The wired SPI constants by line, for the ESP32's SPI.begin and the
    // Pico's machine.SPI; null when a line isn't wired once.
    const line = (cap: "spi-mosi" | "spi-miso" | "spi-sck"): string | null => {
      const on = ofBus("spi").filter((p) =>
        p.partners.some((r) => pinDef(r.part, r.pin)?.needs?.includes(cap)),
      );
      return on.length === 1 ? on[0].name : null;
    };
    busLines.push(
      placed.type === "raspberry-pi-5" || placed.type === "raspberry-pi-4"
        ? t.spiPi
        : t.spi(busKind, { sck: line("spi-sck"), mosi: line("spi-mosi"), miso: line("spi-miso") }),
    );
  }

  // Assemble.
  if (language === "micropython") out.push(`from machine import ${[...new Set(["Pin", ...imports])].sort().join(", ")}`, "");
  else if (language === "gpiozero") {
    if (imports.size) out.push(`from gpiozero import ${[...imports].sort().join(", ")}`, "");
  } else if (language === "hobot") out.push("import Hobot.GPIO as GPIO", "");

  out.push(...constants);
  for (const b of busLines) out.push(`${c} ${oneLine(b)}`);
  out.push("");

  if (language === "arduino") {
    out.push("void setup() {", ...setupLines.map((l) => `  ${l}`), "}", "");
    out.push("void loop() {", `  // ${t.yourCode}`, "}");
  } else {
    if (language === "hobot") out.push("GPIO.setmode(GPIO.BOARD)", ...setupLines, "");
    else if (setupLines.length) out.push(...setupLines, "");
    out.push(`# ${t.yourCode}`);
  }

  const ext = language === "arduino" ? "ino" : "py";
  return {
    code: out.join("\n") + "\n",
    filename: `${slugOf(d.name)}-${boardStem(d, boardPartId)}.${ext}`,
    language,
  };
}
