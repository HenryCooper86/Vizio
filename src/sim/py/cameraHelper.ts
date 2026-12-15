// The Arducam Mini 2MP Plus's helper in the scripted Python shells (R203):
// `camera_capture()` gives the picture as JPEG bytes. The native runs the
// steps of arducamCapture (arducamMath.ts) against the wired device; the
// printed source is arducamCode.ts's Python over each shell's own way of
// reaching SPI, I2C and the chip select: MicroPython's machine.SPI, Pin and
// I2C, the Linux boards' spidev and smbus2 with gpiozero's OutputDevice or
// Hobot.GPIO. Only the first fully wired camera gets it.

import type { SimBoard } from "../types";
import { ARDUCAM_NOTES } from "../../i18n/arducam";
import { ARDUCAM_ERRORS, ARDUCAM_SENSOR_ADDRESS, arducamCapture } from "../devices/arducamMath";
import { arducamLinuxHead, arducamMachineHead, arducamPython } from "../devices/arducamCode";
import { linuxChipSelect } from "../devices/screenCode";
import { PyError, bytes, fn, parseArgs, type PyValue } from "./eval";
import { setupPinOf, wiredOfType } from "./common";

export type CameraFlavour =
  | { kind: "machine" }
  /** gpiozero: `own` is the setup code's output object on a board pin, if it made one; `bus1` says whether SMBus(1) reaches the board's I2C. */
  | { kind: "gpiozero"; own(boardPin: string): string | null; bus1(): boolean }
  /** Hobot.GPIO: `ready` says whether the setup code already made a board pin an output; `i2c` whether the camera's SDA and SCL are on the board's I2C header. */
  | { kind: "hobot"; ready(boardPin: string): boolean; i2c(): boolean };

/** Adds `camera_capture()` when an Arducam camera's SPI, CS and I2C lines are all wired: the native, import lines and source lines. */
export function addCameraHelper(board: SimBoard, natives: Record<string, PyValue>, src: string[], imports: Set<string>, flavour: CameraFlavour): void {
  const sd = wiredOfType(board, "arducam-mini-2mp-plus")[0];
  if (!sd) return;
  const [sck, mosi, miso, cs, sda, scl] = (["sck", "mosi", "miso", "cs", "sda", "scl"] as const).map((id) => setupPinOf(sd, id));
  if (!sck || !mosi || !miso || !cs || !sda || !scl) return;
  const notes = ARDUCAM_NOTES.en;
  const type = board.board.type;
  const head: string[] = [];
  if (flavour.kind === "machine") {
    if (sda.bus !== "i2c-sda" || scl.bus !== "i2c-scl") return;
    const spiId = ["10", "14", "26"].includes(sck.number) ? 1 : 0;
    imports.delete("from machine import Pin, SPI");
    imports.add("from machine import Pin, SPI, I2C").add("import time");
    head.push(...arducamMachineHead({ id: spiId, sck: sck.name, mosi: mosi.name, miso: miso.name }, cs.name, { id: (Number(sda.number) % 4) / 2, scl: scl.name, sda: sda.name }, notes));
  } else if (flavour.kind === "gpiozero") {
    if (!flavour.bus1()) return;
    imports.add("import time").add("import spidev").add("from smbus2 import SMBus, i2c_msg");
    // A CS on CE0 or CE1 is the SPI driver's: the port is opened on it and the code leaves it alone.
    const ce = linuxChipSelect(type, cs.number);
    const own = ce === null ? flavour.own(cs.boardPin) : null;
    if (ce === null && !own) imports.add("from gpiozero import OutputDevice");
    const obj = own ?? "camera_cs";
    head.push(
      ...(ce === null && !own ? [`${obj} = OutputDevice(${cs.name}, initial_value=True)`] : []),
      ...arducamLinuxHead({ spi: 0, ce, i2c: 1 }, notes, ce === null ? { low: `${obj}.value = 0`, high: `${obj}.value = 1` } : null),
    );
  } else {
    if (!flavour.i2c()) return;
    imports.add("import time").add("import spidev").add("from smbus2 import SMBus, i2c_msg");
    const ready = flavour.ready(cs.boardPin);
    head.push(
      "CAMERA_SPI_BUS = 0  # the N of /dev/spidevN.0 for header pins 19, 21, 23 and 24: run ls /dev/spidev* to see it",
      ...(ready ? [] : [`GPIO.setup(${cs.name}, GPIO.OUT, initial=GPIO.HIGH)`]),
      ...arducamLinuxHead({ spi: "CAMERA_SPI_BUS", ce: null, i2c: "I2C_BUS" }, notes, { low: `GPIO.output(${cs.name}, GPIO.LOW)`, high: `GPIO.output(${cs.name}, GPIO.HIGH)` }),
    );
  }
  natives.camera_capture = fn("camera_capture", (a, k) => {
    parseArgs("camera_capture", a, k, [], 0);
    const chip = sd.device;
    const level = (v: 0 | 1) => board.write(cs.boardPin, { kind: "level", level: v });
    const i2c = board.i2cDevice(ARDUCAM_SENSOR_ADDRESS)?.i2c;
    const r = arducamCapture({
      spi(out) {
        level(0);
        const back = chip?.spiExchange?.(out, board.now()) ?? out.map(() => 0);
        level(1);
        return back;
      },
      i2cWrite: (data) => (i2c ? (i2c.write(data, board.now()), true) : false),
      i2cRead: (count) => i2c?.read(count, undefined, board.now()) ?? [],
      wait: (ms) => board.tick(ms),
    });
    if (!r.ok) throw new PyError("OSError", ARDUCAM_ERRORS[r.why]);
    return bytes(r.bytes);
  });
  src.push(
    "CAMERA_I2C = 0x30  # the OV2640's address (0x60 to write, 0x61 to read)",
    ...head,
    "",
    ...arducamPython(notes).slice(1),
    "",
  );
}
