// The JS side of the real MicroPython's board: the object registered as the
// Python module `vizio_board`, which the `machine` shim (./shims.ts) calls.
// Pin numbers are GP numbers; `board.setup.pins` maps them to the board's own
// pins (SetupPin.number is the GP number as text). A GP nothing is wired to
// still works: it reads its pull and writes nothing, as on a bare board.
// Plain TypeScript over a `SimBoard`: no DOM, so it runs in the worker and
// in node tests.

import { PICO_LED_GP, ledPinNumber, onboardPin } from "../py/common";
import { dhtDecode } from "../devices/dht22Math";
import { objectRadius } from "../scene";
import type { SimBoard } from "../types";

export type BridgeOptions = {
  /** Converts a Python list or bytes proxy to a JS value (the runtime passes `PyProxy.toJs`). */
  toJs?: (value: unknown) => unknown;
  /** Called after anything that may change what devices show (a write, a tick), so the worker can post visuals. */
  onActivity?: () => void;
  /** Waits `ms` of wall time. The default busy-waits: the program's thread has no way to yield. */
  wait?: (ms: number) => void;
};

/** The longest slice a sleep waits before the board's clock and the visuals catch up. */
const SLEEP_SLICE_MS = 50;

function busyWait(ms: number) {
  if (!(ms > 0)) return;
  const clock = typeof performance === "object" ? () => performance.now() : () => Date.now();
  const end = clock() + ms;
  while (clock() < end) {
    /* the MicroPython port's own time.sleep waits the same way */
  }
}

const asNumber = (v: unknown): number => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : NaN);

export function boardBridge(board: SimBoard, opts: BridgeOptions = {}) {
  const toJs = opts.toJs ?? ((v: unknown) => v);
  const activity = opts.onActivity ?? (() => {});
  const wait = opts.wait ?? busyWait;

  const setupPin = (gp: unknown) => {
    const n = asNumber(gp);
    return Number.isInteger(n) ? (board.setup.pins.find((p) => p.number === String(n)) ?? null) : null;
  };
  const boardPin = (gp: unknown) => setupPin(gp)?.boardPin ?? onboardPin(board.board.type, asNumber(gp));
  const onBus = (sda: unknown, scl: unknown) => setupPin(sda)?.bus === "i2c-sda" && setupPin(scl)?.bus === "i2c-scl";
  const byteList = (v: unknown): number[] => {
    const js = toJs(v);
    if (js === null || js === undefined) return [];
    const arr = js instanceof Uint8Array ? [...js] : Array.isArray(js) ? js : [];
    return arr.map((x) => asNumber(x) & 0xff);
  };
  const device = (sda: unknown, scl: unknown, addr: unknown) => {
    if (!onBus(sda, scl)) return null;
    const d = board.i2cDevice(asNumber(addr));
    return d?.i2c ? d : null;
  };

  return {
    /** The pin number `Pin("LED")` stands for on this board (GP25 on a Pico 2; the Pico W's own key for its wireless chip's LED pin). */
    led_pin(): number {
      return ledPinNumber(board.board.type) ?? PICO_LED_GP;
    },
    /** The level a GP reads as an input with this pull ("up", "down" or null). */
    read(gp: number, pull: string | null): 0 | 1 {
      const p = pull === "up" || pull === "down" ? pull : null;
      const bp = boardPin(gp);
      return bp ? board.read(bp, p) : p === "up" ? 1 : 0;
    },
    write_level(gp: number, level: number) {
      const bp = boardPin(gp);
      if (bp) board.write(bp, { kind: "level", level: asNumber(level) ? 1 : 0 });
      activity();
    },
    write_pwm(gp: number, freqHz: number, duty: number) {
      const bp = boardPin(gp);
      const f = asNumber(freqHz);
      if (bp && f > 0) board.write(bp, { kind: "pwm", freqHz: f, duty: Math.min(1, Math.max(0, asNumber(duty) || 0)) });
      activity();
    },
    write_float(gp: number) {
      const bp = boardPin(gp);
      if (bp) board.write(bp, { kind: "float" });
      activity();
    },
    /** Volts on a GP (0 when nothing drives it). */
    read_analog(gp: number): number {
      const bp = boardPin(gp);
      return bp ? board.readAnalog(bp) : 0;
    },
    /** The pulse's high time in µs, or 0 when none came within the timeout. Only high pulses are modelled. */
    pulse_in(gp: number, level: number, timeoutUs: number): number {
      const bp = boardPin(gp);
      if (!bp || !asNumber(level)) return 0;
      const t = asNumber(timeoutUs);
      return board.pulseIn(bp, t > 0 ? t : undefined);
    },
    /** The addresses that answer on the bus, only when `sda`/`scl` are the design's wired I²C pins. */
    i2c_scan(sda: number, scl: number): number[] {
      return onBus(sda, scl) ? [...board.i2cScan()].sort((a, b) => a - b) : [];
    },
    /** `n` bytes, from `reg` when given; null for a NACK (the bus isn't wired there, or no device at `addr`). */
    i2c_read(sda: number, scl: number, addr: number, reg: number | null, n: number): number[] | null {
      const d = device(sda, scl, addr);
      if (!d) return null;
      const r = reg === null || reg === undefined ? undefined : asNumber(reg) & 0xff;
      const bytes = d.i2c!.read(Math.max(0, asNumber(n) | 0), r, board.now()).map((x) => x & 0xff);
      activity();
      return bytes;
    },
    /** Writes `bytes`, after `reg` when given; true when acknowledged, null for a NACK. */
    i2c_write(sda: number, scl: number, addr: number, reg: number | null, bytes: unknown): true | null {
      const d = device(sda, scl, addr);
      if (!d) return null;
      const data = byteList(bytes);
      d.i2c!.write(reg === null || reg === undefined ? data : [asNumber(reg) & 0xff, ...data], board.now());
      activity();
      return true;
    },
    /** The next `n` records the device on this RX pin sent: [angle °, distance mm, intensity]. */
    uart_records(rx: number, n: number): [number, number, number][] {
      const bp = boardPin(rx);
      const dev = bp ? board.uartInto(bp) : null;
      const recs = dev?.uart?.records(Math.max(0, asNumber(n) | 0), board.now()) ?? [];
      activity();
      return recs.map((r) => [r.angle, r.distanceMm, r.intensity]);
    },
    /**
     * Bytes the board's TX (`tx` GP) sends to the serial device wired there, when the device listens at `baud`
     * (the bus servo adapter at 1 000 000, the HC-05 at its data or AT baud). Bytes at another baud are lost.
     */
    serial_write(tx: number, baud: number, bytes: unknown) {
      const bp = boardPin(tx);
      const dev = bp ? board.serialFrom(bp) : null;
      if (dev?.serial && dev.serial.baud === asNumber(baud)) dev.serial.receive(byteList(bytes), board.now());
      activity();
    },
    /** Up to `max` bytes the serial device wired to the board's RX (`rx` GP) has sent, when `baud` is the one it talks at. */
    serial_read(rx: number, baud: number, max: number): number[] {
      const bp = boardPin(rx);
      const dev = bp ? board.serialInto(bp) : null;
      const bytes = dev?.serial && dev.serial.baud === asNumber(baud) ? dev.serial.transmit(Math.max(0, asNumber(max) | 0), board.now()) : [];
      activity();
      return bytes;
    },
    /** The first camera's frame as [width, height, light %, distance cm or -1, counter, object width in pixels], or null. */
    frame(): number[] | null {
      const f = board.devices.find((d) => d.device?.frame)?.device?.frame?.(board.now());
      if (!f) return null;
      return [f.width, f.height, f.light, f.distanceCm ?? -1, f.counter, Math.round(2 * objectRadius(f) * f.height)];
    },
    /** The listed power parts as [name, part type, volts, charge % or -1 when it is not a battery]. */
    power(): (string | number)[][] {
      return board.devices.flatMap((sd) => {
        const v = sd.device?.visual(board.now());
        return v && v.kind === "power" ? [[sd.part.name, sd.part.type, v.volts, v.charge ?? -1]] : [];
      });
    },
    /**
     * machine.SPI's write(): the bytes reach the simulated device whose MOSI is wired to the `mosi` GP and whose SCK
     * to the `sck` GP (a colour screen, R198), which takes them while its CS is low. Anywhere else they are lost, as
     * on a bare pin.
     */
    spi_write(sck: number, mosi: number, bytes: unknown) {
      const onMosi = boardPin(mosi);
      const onSck = boardPin(sck);
      const targets = onMosi && onSck ? board.spiOn(onSck, onMosi) : [];
      if (targets.length) {
        const js = toJs(bytes);
        const data = js instanceof Uint8Array ? js : byteList(bytes);
        for (const d of targets) {
          if (d.spiWrite) d.spiWrite(data, board.now());
          else d.spiExchange?.(data, board.now());
        }
      }
      activity();
    },
    /**
     * machine.SPI's read(), readinto() and write_readinto(): the bytes go as in `spi_write`, and what the wired device
     * clocks back (the Arducam camera's ArduChip, R203) comes back as a list the same length. A device that only listens,
     * or no device, gives zeros.
     */
    spi_transfer(sck: number, mosi: number, bytes: unknown): number[] {
      const onMosi = boardPin(mosi);
      const onSck = boardPin(sck);
      const targets = onMosi && onSck ? board.spiOn(onSck, onMosi) : [];
      const js = toJs(bytes);
      const data = js instanceof Uint8Array ? js : byteList(bytes);
      let back: number[] | null = null;
      for (const d of targets) {
        if (d.spiExchange) back ??= d.spiExchange(data, board.now());
        else d.spiWrite?.(data, board.now());
      }
      activity();
      return back ?? Array.from({ length: data.length }, () => 0);
    },
    /** Text on the display at `addr` (the SSD1306): Vizio's text path, as the scripted shells use. */
    oled_text(addr: number, lines: unknown) {
      const d = board.i2cDevice(asNumber(addr));
      const js = toJs(lines);
      const list = (Array.isArray(js) ? js : [js]).map((x) => (x === null || x === undefined ? "" : String(x)));
      d?.showText?.(list);
      activity();
    },
    /**
     * neopixel's write(): the strip wired to this GP takes the colours, `bpp` bytes (3 or 4) to an LED, red
     * green blue first. A GP with no strip wired to it takes them and shows nothing, as on a bare board.
     */
    neopixel_write(gp: number, bytes: unknown, bpp: number) {
      const bp = boardPin(gp);
      const step = asNumber(bpp) === 4 ? 4 : 3;
      const flat = byteList(bytes);
      const strip = bp ? board.devices.find((d) => d.device?.setPixels && d.pins.some((p) => p.boardPin.boardPin === bp))?.device : undefined;
      const colours: number[][] = [];
      for (let i = 0; i + step <= flat.length; i += step) colours.push(flat.slice(i, i + 3));
      strip?.setPixels?.(colours);
      activity();
    },
    /**
     * dht.DHT22(pin).measure(): the reading [°C, % RH] of the DHT22 wired to this GP, null when nothing answers there,
     * and [] for a frame whose checksum is wrong. The one-wire timing is not modelled, so the sensor hands over its
     * five bytes (a read sooner than its 2 s after the last gets the last values).
     */
    dht_read(gp: number): number[] | null {
      const bp = boardPin(gp);
      const frame = bp ? board.deviceOn(bp)?.device.dhtFrame?.(board.now()) : undefined;
      activity();
      if (!frame) return null;
      const r = dhtDecode(frame);
      return r ? [r.celsius, r.humidity] : [];
    },
    /** Advances the board's clock by `ms` without waiting. */
    tick(ms: number) {
      const dt = asNumber(ms);
      if (dt > 0) board.tick(dt);
      activity();
    },
    /** Waits `ms` of wall time in slices, advancing the board's clock with it. */
    sleep(ms: number) {
      let left = asNumber(ms);
      if (!(left > 0)) return;
      while (left > 0) {
        const step = Math.min(SLEEP_SLICE_MS, left);
        wait(step);
        board.tick(step);
        left -= step;
        activity();
      }
    },
    /** The board's clock, in ms. */
    now(): number {
      return board.now();
    },
  };
}

export type BoardBridge = ReturnType<typeof boardBridge>;
