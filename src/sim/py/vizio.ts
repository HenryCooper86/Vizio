// The `vizio` module of the scripted Python consoles: shortcuts for the parts
// that speak serial or describe a scene. They are what the real code does,
// shortened (the STS packets, the HC-05's UART text, a camera frame, a
// battery's volts), worded as simulated by the console's banner. Every figure
// printed or returned is read from the model: the servo's registers, the
// camera's `frame()` (the object's width is the scene's own formula, scene.ts),
// the power device's visual. Nothing here makes up a number, except that the battery follows the
// model's illustrative discharge curve (R129).
//
//   vizio.bus_servo(id)       .position() 0-4095   .degrees()   .move(pos, speed=0, acc=0)   .ping()
//   vizio.bluetooth           .send(text)   .lines()   .at("AT+NAME?")
//   vizio.gps                 .sentence() the next NMEA line   .position() (latitude, longitude) in degrees, None without a fix
//   vizio.camera.capture()    prints "640x480 frame 12: object 38 px wide at 100 cm, light 80 %"
//   vizio.battery()           (volts, charge %)        vizio.rail(name=None)  volts
//   vizio.hdmi.show(text)     lines on the HDMI display's test picture (R201)   .clear()

import type { PyReplMessages } from "../../i18n/pyRepl";
import { INSTR, STEPS, packet } from "../devices/sts3215";
import { nmeaPosition } from "../devices/nmeaMath";
import { objectRadius } from "../scene";
import { HDMI_DISPLAYS, HDMI_ROWS } from "../devices/hdmiDisplay";
import type { Device, SimBoard, SimDevice } from "../types";
import { roundTo } from "./common";
import { NONE, PyError, asInt, asStr, float, fn, instance, int, list, module, parseArgs, str, type PyValue } from "./eval";
import { Rx, linkOf, openPort, type SerialLink } from "./serialPort";

const BUS_TYPE = "bus-servo-adapter";
const BLUETOOTH_TYPE = "hc05-bluetooth";
const GPS_TYPE = "gps-neo6m";
/** The most steps a second the STS3215 turns at (its spec sheet: 3400). */
const MAX_SPEED = 3400;

export const VIZIO_NAMES = [
  "vizio.bus_servo()",
  "vizio.bluetooth.send()",
  "vizio.bluetooth.lines()",
  "vizio.bluetooth.at()",
  "vizio.gps.sentence()",
  "vizio.gps.position()",
  "vizio.camera.capture()",
  "vizio.hdmi.show()",
  "vizio.hdmi.clear()",
  "vizio.battery()",
  "vizio.rail()",
];

/** What the shortcuts say they understand, for the refusal line and `help()`. */
export const VIZIO_UNDERSTOOD =
  "vizio.bus_servo(id) .position() .degrees() .move() .ping(); vizio.bluetooth .send() .lines() .at(); vizio.gps .sentence() .position(); " +
  "vizio.camera.capture(); vizio.hdmi .show() .clear(); vizio.battery(); vizio.rail()";

const oserror = (msg: string) => new PyError("OSError", msg);

export function vizioModule(board: SimBoard, m: PyReplMessages, print: (line: string) => void): PyValue {
  const first = (type: string): SimDevice | undefined => board.devices.find((d) => d.part.type === type && d.device) ?? board.devices.find((d) => d.part.type === type);

  /** The wired, live serial part of `type`, or the reason it can't be used. */
  const linkFor = (type: string, none: string): SerialLink => {
    const sd = first(type);
    if (!sd) throw oserror(none);
    if (sd.why?.status === "usb-only") throw oserror(m.busUsbOnly);
    if (sd.why || !sd.device) throw oserror(m.notLive(sd.part.name));
    const link = linkOf(sd);
    if (!link) throw oserror(m.serialNotWired(sd.part.name));
    return link;
  };

  // ---- the bus servo: real STS packets through the adapter's serial device
  const exchange = (link: SerialLink, bytes: number[]): number[] => {
    const port = openPort(board, link.tx, link.rx, () => link.dev.serial!.baud);
    port.write(bytes);
    return port.pull(64);
  };
  const busServo = (idv: PyValue | undefined): PyValue => {
    const id = asInt(idv, "id");
    if (id < 0 || id > 253) throw new PyError("ValueError", "servo id out of range");
    // Several adapters (one per serial port, R163): the packet goes out on
    // each port in turn until the servo with this ID answers, as a program
    // that tries each port would find it.
    const adapters = (): SerialLink[] =>
      board.devices.flatMap((sd) => {
        const l = sd.part.type === BUS_TYPE && sd.device && !sd.why ? linkOf(sd) : null;
        return l ? [l] : [];
      });
    const ask = (instr: number, params: number[]): number[] => {
      const links = adapters();
      let r: number[] = [];
      if (links.length > 1) {
        for (const link of links) {
          r = exchange(link, packet(id, instr, params));
          if (r.length >= 6 && r[2] === id) break;
        }
      } else r = exchange(linkFor(BUS_TYPE, m.noAdapter), packet(id, instr, params));
      // FF FF id len error params... checksum
      if (r.length < 6 || r[0] !== 0xff || r[1] !== 0xff || r[2] !== id) throw oserror(m.busNoAnswer(String(id)));
      return r;
    };
    const position = (): number => {
      const r = ask(INSTR.READ, [56, 2]);
      return r[5] | (r[6] << 8);
    };
    return instance("BusServo", {
      ping: () => {
        try {
          ask(INSTR.PING, []);
          return { k: "bool", v: true };
        } catch (e) {
          if (e instanceof PyError && e.pyType === "OSError" && e.message === m.busNoAnswer(String(id))) return { k: "bool", v: false };
          throw e;
        }
      },
      position: () => int(position()),
      degrees: () => float(roundTo((position() * 360) / STEPS, 1)),
      move: (a, k) => {
        const [posv, speedv, accv] = parseArgs("move", a, k, ["pos", "speed", "acc"], 1);
        const pos = asInt(posv, "pos");
        const speed = speedv ? asInt(speedv, "speed") : 0;
        const acc = accv ? asInt(accv, "acc") : 0;
        if (pos < 0 || pos >= STEPS) throw new PyError("ValueError", m.busBadPosition);
        if (speed < 0 || speed > MAX_SPEED) throw new PyError("ValueError", m.busBadSpeed);
        if (acc < 0 || acc > 254) throw new PyError("ValueError", "acc out of range");
        // WritePosEx: acceleration (41), goal position (42-43), goal time (44-45), goal speed (46-47)
        ask(INSTR.WRITE, [41, acc, pos & 0xff, pos >> 8, 0, 0, speed & 0xff, speed >> 8]);
        return NONE;
      },
    });
  };

  // ---- the HC-05: data mode by default, AT commands while EN is high
  let btRx: Rx | null = null;
  let btQueue: string[] = [];
  let btPartial = "";
  const text = (bytes: number[]) => String.fromCharCode(...bytes);
  const btPull = (link: SerialLink) => {
    // One receive buffer for the module's life; the baud is the module's own right now.
    btRx ??= new Rx(openPort(board, link.tx, link.rx, () => link.dev.serial!.baud));
    const got = text(btRx.take(4096));
    if (!got) return;
    const parts = (btPartial + got).split("\n");
    btPartial = parts.pop() ?? "";
    btQueue.push(...parts.map((l) => l.replace(/\r$/, "")));
  };
  const btWrite = (link: SerialLink, s: string) => {
    openPort(board, link.tx, link.rx, () => link.dev.serial!.baud).write(Array.from(s, (c) => c.charCodeAt(0) & 0xff));
  };
  const bluetooth = instance("Bluetooth", {
    send: (a) => {
      const link = linkFor(BLUETOOTH_TYPE, m.noBluetooth);
      btWrite(link, asStr(a[0], "text") + "\n");
      return NONE;
    },
    lines: () => {
      const link = linkFor(BLUETOOTH_TYPE, m.noBluetooth);
      btPull(link);
      const out = btQueue;
      btQueue = [];
      return list(out.map(str));
    },
    at: (a) => {
      const link = linkFor(BLUETOOTH_TYPE, m.noBluetooth);
      btPull(link);
      const mark = btQueue.length;
      btWrite(link, asStr(a[0], "cmd") + "\r\n");
      btPull(link);
      const reply = btQueue.splice(mark);
      if (!reply.length) throw oserror(m.btNoAt);
      return list(reply.map(str));
    },
  });

  // ---- the GPS: NMEA text lines from the module's TxD, once a second of the board's clock
  let gpsRx: Rx | null = null;
  let gpsQueue: string[] = [];
  let gpsPartial = "";
  const gpsPull = (link: SerialLink) => {
    gpsRx ??= new Rx(openPort(board, link.tx, link.rx, () => link.dev.serial!.baud));
    const got = text(gpsRx.take(4096));
    if (!got) return;
    const parts = (gpsPartial + got).split("\n");
    gpsPartial = parts.pop() ?? "";
    gpsQueue.push(...parts.map((l) => l.replace(/\r$/, "")).filter((l) => l !== ""));
  };
  /** The next sentence; the board's clock runs on (like the real wait for the module's next second) for up to 2.5 s. */
  const gpsSentence = (): string => {
    const link = linkFor(GPS_TYPE, m.noGps);
    for (let waited = 0; ; waited += 250) {
      gpsPull(link);
      const line = gpsQueue.shift();
      if (line !== undefined) return line;
      if (waited >= 2500) throw oserror(m.gpsSilent);
      board.tick(250);
    }
  };
  const gps = instance("Gps", {
    sentence: () => str(gpsSentence()),
    position: () => {
      // The first GGA or RMC decides: its position, or None when it says no fix.
      for (let i = 0; i < 6; i++) {
        const line = gpsSentence();
        if (line.slice(3, 6) !== "GGA" && line.slice(3, 6) !== "RMC") continue;
        const p = nmeaPosition(line);
        return p ? list([float(roundTo(p.lat, 6)), float(roundTo(p.lon, 6))], true) : NONE;
      }
      return NONE;
    },
  });

  // ---- the camera: one line about the frame the model describes
  const camera = instance("Camera", {
    capture: () => {
      const cam: Device | undefined = board.devices.find((d) => d.device?.frame)?.device ?? undefined;
      if (!cam?.frame) throw oserror(m.cameraNone);
      const f = cam.frame(board.now());
      const px = Math.round(2 * objectRadius(f) * f.height);
      print(m.cameraFrame(String(f.width), String(f.height), String(f.counter), String(px), f.distanceCm === null ? null : String(f.distanceCm), String(f.light)));
      return NONE;
    },
  });

  // ---- an HDMI display (R201): text over its test picture, the stand-in for what the board would draw
  const hdmiScreen = (): Device => {
    const sd = board.devices.find((d) => HDMI_DISPLAYS.has(d.part.type) && d.device) ?? board.devices.find((d) => HDMI_DISPLAYS.has(d.part.type));
    if (!sd) throw oserror(m.hdmiNone);
    if (sd.why || !sd.device) throw oserror(m.notLive(sd.part.name));
    return sd.device;
  };
  const hdmi = instance("Hdmi", {
    show: (a, k) => {
      const [textv] = parseArgs("show", a, k, ["text"], 1);
      const screen = hdmiScreen();
      const lines = asStr(textv, "text").split("\n").slice(0, HDMI_ROWS);
      screen.showText?.(lines);
      const v = screen.visual(board.now());
      if (v.kind === "hdmi") print(m.hdmiShown(String(v.width), String(v.height), v.lines.length));
      return NONE;
    },
    clear: () => {
      hdmiScreen().showText?.([]);
      return NONE;
    },
  });

  // ---- power: a battery's (volts, charge) and any rail's volts, from the power devices' visuals
  const powers = () =>
    board.devices.flatMap((sd) => {
      const v = sd.device?.visual(board.now());
      return v && v.kind === "power" ? [{ sd, volts: v.volts, charge: v.charge }] : [];
    });

  return module("vizio", {
    bus_servo: fn("bus_servo", (a, k) => busServo(parseArgs("bus_servo", a, k, ["id"], 1)[0])),
    bluetooth,
    gps,
    camera,
    hdmi,
    battery: fn("battery", () => {
      const b = powers().find((p) => p.charge !== null);
      if (!b) throw oserror(m.batteryNone);
      return list([float(b.volts), int(b.charge!)], true);
    }),
    rail: fn("rail", (a, k) => {
      const [namev] = parseArgs("rail", a, k, ["name"]);
      const name = namev && namev.k !== "none" ? asStr(namev, "name") : "";
      const all = powers();
      const want = name.toLowerCase();
      const hit = name
        ? all.find((p) => p.sd.part.name.toLowerCase().includes(want) || p.sd.part.type.toLowerCase().includes(want))
        : (all.find((p) => p.charge === null) ?? all[0]);
      if (!hit) throw oserror(m.railNone(name));
      return float(hit.volts);
    }),
  });
}
