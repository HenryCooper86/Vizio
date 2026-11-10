// HC-05 Bluetooth serial module (ZS-040 breakout): the module's UART
// behaviour, not a radio. Pins as the part's def has them: RXD takes the
// board's TX, TXD gives the board's RX, STATE is high while paired, EN high
// puts it in AT command mode.
//
//   data mode  9600 baud (or what AT+UART set): while a phone is paired, bytes
//              from the board are the phone's text and a line the phone sends
//              (the `message` knob) arrives at the board followed by CR LF.
//              Unpaired, bytes from the board go nowhere, as on the real module.
//   AT mode    38400 baud, entered while EN is high (the real module reads EN at
//              power-up; here it follows the pin live, so a board that raises
//              EN is in AT mode at once). Commands end in CR LF (a bare LF
//              also ends one) and are upper case, as the firmware wants them.
//
// AT answers follow the HC-05 firmware 2.0 manual: "OK", "+NAME:HC-05",
// "+VERSION:2.0-20100601", "+UART:9600,0,0", "+ROLE:0", "+ADDR:98d3:31:fc1234",
// "+PSWD:1234" (each followed by "OK"), and "ERROR:(0)" for anything unknown.
// NAME, UART, ROLE and PSWD are kept for the session; AT+ORGL puts them back.

import type { DeviceFactory, Drive, Level, SceneKnob } from "../types";

export const HC05_DATA_BAUD = 9600;
export const HC05_AT_BAUD = 38400;
const BAUDS = [4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600, 1382400];

const bytesOf = (s: string) => Array.from(s, (c) => c.charCodeAt(0) & 0xff);
const levelOf = (d: Drive): Level => (d.kind === "level" ? d.level : 0);

export const hc05: DeviceFactory = (ctx) => {
  const defaults = () => ({ name: "HC-05", baud: HC05_DATA_BAUD, stop: 0, parity: 0, role: 0, pswd: "1234" });
  let cfg = defaults();
  let paired = false;
  let enWritten: Level = 0;
  let line = ""; // the AT command being typed
  let phone = ""; // the text the board has sent since the last newline
  let toPhone = "";
  let fromPhone = "";
  const out: number[] = [];
  const OUT_MAX = 4096; // a few KB; the oldest bytes go first
  const queue = (bytes: number[]) => {
    out.push(...bytes);
    if (out.length > OUT_MAX) out.splice(0, out.length - OUT_MAX);
  };

  const atMode = () => enWritten === 1 || ctx.fixedLevel("en") === 1;
  const say = (...lines: string[]) => queue(bytesOf(lines.map((l) => `${l}\r\n`).join("")));

  function command(cmd: string) {
    if (cmd === "AT") return say("OK");
    if (cmd === "AT+NAME?") return say(`+NAME:${cfg.name}`, "OK");
    if (cmd.startsWith("AT+NAME=")) {
      const name = cmd.slice(8);
      if (!name || name.length > 32) return say("ERROR:(0)");
      cfg.name = name;
      return say("OK");
    }
    if (cmd === "AT+VERSION?") return say("+VERSION:2.0-20100601", "OK");
    if (cmd === "AT+UART?") return say(`+UART:${cfg.baud},${cfg.stop},${cfg.parity}`, "OK");
    if (cmd.startsWith("AT+UART=")) {
      const [b, s, p] = cmd.slice(8).split(",").map(Number);
      if (!BAUDS.includes(b) || ![0, 1].includes(s ?? 0) || ![0, 1, 2].includes(p ?? 0)) return say("ERROR:(0)");
      cfg = { ...cfg, baud: b, stop: s ?? 0, parity: p ?? 0 };
      return say("OK");
    }
    if (cmd === "AT+ROLE?") return say(`+ROLE:${cfg.role}`, "OK");
    if (cmd.startsWith("AT+ROLE=")) {
      const r = Number(cmd.slice(8));
      if (![0, 1, 2].includes(r) || cmd.slice(8) === "") return say("ERROR:(0)");
      cfg.role = r;
      return say("OK");
    }
    if (cmd === "AT+ADDR?") return say("+ADDR:98d3:31:fc1234", "OK");
    if (cmd === "AT+PSWD?") return say(`+PSWD:${cfg.pswd}`, "OK");
    if (cmd.startsWith("AT+PSWD=")) {
      const p = cmd.slice(8);
      if (!p || p.length > 16) return say("ERROR:(0)");
      cfg.pswd = p;
      return say("OK");
    }
    if (cmd === "AT+STATE?") return say(`+STATE:${paired ? "PAIRED" : "INITIALIZED"}`, "OK");
    if (cmd === "AT+ORGL") {
      cfg = defaults();
      return say("OK");
    }
    if (cmd === "AT+RESET") {
      line = "";
      return say("OK");
    }
    say("ERROR:(0)");
  }

  return {
    type: "hc05-bluetooth",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [
        { id: "paired", kind: "toggle", value: paired },
        { id: "message", kind: "text", value: "" },
      ];
    },
    setScene(id, value) {
      if (id === "paired" && typeof value === "boolean") paired = value;
      else if (id === "message" && typeof value === "string" && paired && !atMode()) {
        fromPhone = value;
        queue(bytesOf(`${value}\r\n`));
      }
    },
    write(pin, drive) {
      if (pin === "en") enWritten = levelOf(drive);
    },
    read: (pin) => (pin === "state" ? (paired ? 1 : 0) : null),
    serial: {
      get baud() {
        return atMode() ? HC05_AT_BAUD : cfg.baud;
      },
      rxPin: "rxd",
      txPin: "txd",
      receive(bytes) {
        for (const b of bytes) {
          const c = String.fromCharCode(b);
          if (atMode()) {
            if (c === "\n") {
              const cmd = line.replace(/\r$/, "");
              line = "";
              command(cmd);
            } else line += c;
          } else if (paired) {
            if (c === "\n") {
              toPhone = phone.replace(/\r$/, "");
              phone = "";
            } else phone += c;
          }
        }
      },
      transmit(max) {
        return out.splice(0, max);
      },
    },
    tick() {},
    visual: () => ({ kind: "bluetooth", paired, toPhone: toPhone || phone, fromPhone }),
  };
};
