// An Uno, Nano or Mega 2560 running a real sketch: avr8js's CPU with the
// board's chip around it (./chips.ts: the ATmega328P, or the ATmega2560 with
// its eleven ports, six timers and four USARTs; ports, timers, USART, TWI,
// ADC, SPI, EEPROM, watchdog) against the session's SimBoard. The device models are JavaScript, so the emulator calls them on
// the AVR's own cycle clock: a sonar echo, an I²C read and an ADC conversion
// land at the cycle they would on the chip, even when the emulator runs
// slower than real time.
//
// Time runs in slices of 160 000 cycles (10 ms at 16 MHz), each followed by
// `board.tick(10)`. Started, the runner paces slices to the wall clock: it
// sleeps when the AVR is ahead, catches up when it is behind (at most
// CATCHUP_MS of lag is kept; more is dropped, so a stall doesn't make it
// sprint) and reports its speed against real time once a second.
//
// Serial devices (an HC-05, the bus servo adapter): on D0/D1 they share
// USART0 with the terminal (bytes pass when the USART's baud is the device's);
// on the pins of the Mega's Serial1–Serial3 they are on that USART (R177); on
// any other pin they are SoftwareSerial, decoded from the TX pin's edges and
// encoded onto the RX pin as bits on the cycle clock (./softSerial.ts), up to
// 115 200 baud; a faster device gets a note instead (ruling R136).
//
// Spec: docs/superpowers/specs/2026-11-10-vizio-lab-2-design.md, "Uno R3 and
// Nano"; the Mega is ruling R177. Not emulated: the bootloader and SPM, fuses, ICP1 input capture,
// clock stretching, SLEEP (a no-op), voltages and currents.

import {
  AVRADC,
  AVRClock,
  AVREEPROM,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  AVRWatchdog,
  CPU,
  EEPROMMemoryBackend,
  PinState,
  avrInstruction,
} from "avr8js";
import type { Drive, Level, SimBoard } from "../../../src/sim/types";
import { SCREEN_SPECS, isScreenType } from "../../../src/sim/devices/screenMath";
import { attachAdc } from "./adc";
import { ATMEGA328P, chipOf, type ChipUsart } from "./chips";
import { parseHex } from "./hex";
import { portPins, type AvrVariant, type PortName, type PortPin } from "./pins";
import { EDGE_PINS, PwmMeter } from "./pwm";
import {
  SOFT_SERIAL_MAX_BAUD,
  SerialDecoder,
  SerialEncoder,
  sameBaud,
} from "./softSerial";
import { ECHO_DELAY_US, sonarOn } from "./sonar";
import { attachSpi } from "./spi";
import { createTwiHandler } from "./twi";
import { createUart, type Uart } from "./uart";

/** The Uno's, Nano's and Mega's crystal: 16 MHz. */
export const CPU_HZ = 16_000_000;
/** The ATmega328P's SRAM (datasheet §1: "2KBytes Internal SRAM"). */
export const SRAM_BYTES = ATMEGA328P.sramBytes;
/** The ATmega328P's EEPROM (datasheet §1: "1KBytes EEPROM"). */
export const EEPROM_BYTES = ATMEGA328P.eepromBytes;
/** One slice: 10 ms of AVR time. */
export const SLICE_CYCLES = 160_000;
export const SLICE_MS = 10;
/** The most the AVR may lag the wall clock and still catch up. */
export const CATCHUP_MS = 200;
/** Speed is reported this often (wall time). */
export const SPEED_WINDOW_MS = 1000;
/**
 * USART0's pins: a serial device here shares `Serial` with the terminal (./uart.ts). On the Mega's other
 * hardware ports (Serial1–Serial3, ./chips.ts) it has the port to itself; elsewhere it is SoftwareSerial
 * (./softSerial.ts).
 */
export const UART0_RX = "d0";
export const UART0_TX = "d1";
/** A started runner gives the event loop a turn at least this often (wall time). */
const YIELD_MS = 20;

export type PinChange = { pin: string; drive: Drive; cycle: number };

export type AvrRunnerOptions = {
  board: SimBoard;
  variant: AvrVariant;
  /** Bytes the sketch sent on Serial, gathered over a slice. */
  onSerial(bytes: Uint8Array): void;
  /** The speed against real time (1 = real time) and how fast it could run (AVR time per wall time spent running), once a second while started. */
  onSpeed?(x: number, capacity: number): void;
  /** What the AVR wrote to the board's pins over a slice, in order. */
  onPins?(changes: PinChange[]): void;
  /** Something the maker should know, said once (a serial device too fast for SoftwareSerial). */
  onNote?(text: string): void;
  /** Wall time in ms (tests may replace it). */
  now?(): number;
};

export type AvrRunner = {
  /** Load an Intel HEX program and reset; its size in bytes. Throws HexError on a bad file. */
  load(hex: string): number;
  loaded(): boolean;
  start(): void;
  stop(): void;
  running(): boolean;
  /** Restart the program (the reset button): pins float, RAM and peripherals start over, the EEPROM keeps. */
  reset(): void;
  /** Bytes typed into Serial. */
  serialWrite(bytes: Uint8Array): void;
  /** A rebuilt board (a design edit): the CPU keeps running, its outputs are driven onto the new board. */
  setBoard(board: SimBoard): void;
  /** The speed last measured against real time. */
  speed(): number;
  /** How fast the emulator could run (AVR time per wall time spent running), last measured. */
  capacity(): number;
  cycles(): number;
  /** Run `n` cycles now, without pacing (tests, and the paced loop). */
  stepCycles(n: number): void;
  /** The CPU, for tests that look at registers. */
  cpu(): CPU;
};

type PinMode = "low" | "high" | "in" | "pullup";

const modeOf = (s: PinState): PinMode =>
  s === PinState.High
    ? "high"
    : s === PinState.Low
      ? "low"
      : s === PinState.InputPullUp
        ? "pullup"
        : "in";

type Machine = {
  cpu: CPU;
  ports: Partial<Record<PortName, AVRIOPort>>;
  /** One per hardware port of the chip, in its order: the first is `Serial`. */
  usarts: AVRUSART[];
};

/** A hardware serial port across CPU rebuilds: its queue into the sketch and what the sketch sent a device on it. */
type HwPort = ChipUsart & { uart: Uart; out: number[] };

export function createAvrRunner(opts: AvrRunnerOptions): AvrRunner {
  const now = opts.now ?? (() => performance.now());
  let board = opts.board;
  const chip = chipOf(opts.variant);
  const pins = portPins(opts.variant);
  const pinById = new Map(pins.map((p) => [p.id, p]));
  const portNames = Object.keys(chip.ports) as PortName[];
  const eeprom = new EEPROMMemoryBackend(chip.eepromBytes);
  eeprom.memory.fill(0xff); // erased

  // Board-facing state, kept across CPU rebuilds (load, reset).
  const mode = new Map<string, PinMode>(); // what the AVR does with each pin
  const driven = new Map<string, Drive>(); // what the board last got
  const meters = new Map<string, PwmMeter>();
  const held = new Map<string, Level>(); // pins a scheduled edge holds (a sonar's Echo)
  let withDevice: PortPin[] = []; // pins whose net holds a simulated device
  let edgePins = new Set<string>();
  let trigPins = new Set<string>(); // pins an HC-SR04's Trig reaches
  // SoftwareSerial: pins (not a hardware port's) where a serial device listens (the sketch's TX) or talks (its RX).
  let softTx = new Set<string>();
  let softRx = new Set<string>();
  const decoders = new Map<string, SerialDecoder>();
  const encoders = new Map<string, SerialEncoder>();
  const noted = new Set<string>();

  let program: Uint16Array | null = null;
  let m: Machine | null = null;
  let nextTick = SLICE_CYCLES; // the cycle the next board tick is due at
  let changes: PinChange[] = [];
  let serialOut: number[] = [];

  // The hardware ports. What the sketch sends on one reaches the device on its TX pin when the device listens
  // at the USART's baud (else it gets garbage: dropped); `Serial`'s bytes go to the terminal as well.
  const hw: HwPort[] = chip.usarts.map((u, i) => {
    const port: HwPort = {
      ...u,
      out: [],
      uart: createUart((b) => {
        if (i === 0) serialOut.push(b);
        const dev = board.serialFrom(u.tx)?.serial;
        if (dev && m && sameBaud(m.usarts[i].baudRate, dev.baud)) port.out.push(b);
      }),
    };
    return port;
  });
  const uart = hw[0].uart;
  const hwPins = new Set(hw.flatMap((h) => [h.rx, h.tx]));

  const survey = () => {
    withDevice = pins.filter((p) => board.deviceOn(p.id) !== null);
    edgePins = new Set();
    trigPins = new Set();
    for (const sd of board.devices) {
      if (!sd.device) continue;
      for (const p of sd.pins) {
        if (EDGE_PINS.has(`${sd.device.type}:${p.devicePin}`))
          edgePins.add(p.boardPin.boardPin);
        if (sd.device.type === "hc-sr04" && p.devicePin === "trig")
          trigPins.add(p.boardPin.boardPin);
      }
    }
    softTx = new Set();
    softRx = new Set();
    for (const p of pins) {
      if (hwPins.has(p.id)) continue;
      if (board.serialFrom(p.id)) {
        softTx.add(p.id);
        edgePins.add(p.id); // bits, never a pwm
      }
      if (board.serialInto(p.id)) softRx.add(p.id);
    }
    for (const id of [...decoders.keys()])
      if (!softTx.has(id)) decoders.delete(id);
    for (const [id, e] of encoders)
      if (!softRx.has(id)) {
        e.stop();
        encoders.delete(id);
      }
    // A device on the SPI port takes CS and DC as levels, however evenly the sketch toggles them.
    for (const sd of board.devices)
      if (sd.device?.spiWrite || sd.device?.spiExchange) {
        // ...except a screen's backlight, which a sketch dims with analogWrite and the meter must still read as PWM.
        const lit = isScreenType(sd.part.type) ? SCREEN_SPECS[sd.part.type].backlight?.pin : undefined;
        for (const p of sd.pins) if (p.devicePin !== lit) edgePins.add(p.boardPin.boardPin);
      }
    for (const [id, mt] of meters) mt.allowed = !edgePins.has(id);
  };
  survey();

  /** Say once that a device on a SoftwareSerial pin is faster than SoftwareSerial goes. */
  const tooFast = (id: string, baud: number, side: "tx" | "rx") => {
    const sd = board.devices.find((d) =>
      d.pins.some(
        (p) =>
          p.boardPin.boardPin === id &&
          p.devicePin ===
            (side === "tx" ? d.device?.serial?.rxPin : d.device?.serial?.txPin),
      ),
    );
    const name = sd ? sd.part.name || sd.def.name : "the serial device";
    const key = `${sd?.part.id ?? id}:${baud}`;
    if (noted.has(key)) return;
    noted.add(key);
    const ports =
      hw.length > 1
        ? `a hardware port: ${hw
            .slice(1)
            .map((h) => `${h.name} (RX ${h.rx.toUpperCase()}, TX ${h.tx.toUpperCase()})`)
            .join(", ")}`
        : "the hardware UART, D0 (RX) and D1 (TX)";
    opts.onNote?.(
      `SoftwareSerial can't run at ${baud} baud on ${chip.board} (${SOFT_SERIAL_MAX_BAUD} at most); ${name} on ${id.toUpperCase()} needs ${ports}`,
    );
  };

  /** A SoftwareSerial TX pin moved: its edge goes to the decoder, at the device's baud. */
  const txEdge = (id: string, level: Level, cycle: number) => {
    const dev = board.serialFrom(id)?.serial;
    if (!dev) return;
    let baud = dev.baud;
    if (baud > SOFT_SERIAL_MAX_BAUD) {
      tooFast(id, baud, "tx");
      baud = 0; // the line is followed, but no frame starts
    }
    let d = decoders.get(id);
    if (!d) {
      d = new SerialDecoder(CPU_HZ);
      decoders.set(id, d);
    }
    d.edge(level, cycle, baud);
  };

  const meterOf = (id: string) => {
    let mt = meters.get(id);
    if (!mt) {
      mt = new PwmMeter(CPU_HZ, !edgePins.has(id));
      meters.set(id, mt);
    }
    return mt;
  };

  const write = (id: string, drive: Drive) => {
    driven.set(id, drive);
    const cycle = m?.cpu.cycles ?? 0;
    changes.push({ pin: id, drive, cycle });
    board.write(id, drive);
  };

  /** What the AVR reads on an input pin: a held edge, else the board (the device, else the pull). */
  const inputLevel = (p: PortPin, md: PinMode): boolean => {
    const h = held.get(p.id);
    if (h !== undefined) return h === 1;
    // A serial device's TX idles high and sends bits.
    if (softRx.has(p.id)) return (encoders.get(p.id)?.level ?? 1) === 1;
    return board.read(p.id, md === "pullup" ? "up" : null) === 1;
  };

  /** Load every input pin with what the board holds on it. */
  const refreshInputs = (only?: PortPin[]) => {
    if (!m) return;
    for (const p of only ?? pins) {
      const md = mode.get(p.id) ?? "in";
      if (md === "low" || md === "high") continue;
      m.ports[p.port]!.setPin(p.bit, inputLevel(p, md));
    }
  };

  /** A falling Trig: the sonar ranged; raise its Echo after the burst and drop it after the pulse. */
  const trigFell = (id: string) => {
    const s = sonarOn(board, id);
    if (!s || !m) return;
    const us = board.pulseIn(s.echo);
    if (!(us > 0)) return; // nothing in range: no echo, as the model says
    const echo = pinById.get(s.echo);
    if (!echo) return;
    const cpu = m.cpu;
    const rise = Math.round((ECHO_DELAY_US * CPU_HZ) / 1e6);
    const width = Math.round((us * CPU_HZ) / 1e6);
    cpu.addClockEvent(() => {
      held.set(echo.id, 1);
      refreshInputs([echo]);
      cpu.addClockEvent(() => {
        held.delete(echo.id);
        refreshInputs([echo]);
      }, width);
    }, rise);
  };

  const pinChanged = (p: PortPin, md: PinMode) => {
    const was = mode.get(p.id) ?? "in";
    if (was === md) return;
    mode.set(p.id, md);
    const cycle = m?.cpu.cycles ?? 0;
    let drive: Drive | null;
    if (md === "low" || md === "high") {
      drive = meterOf(p.id).edge(md === "high" ? 1 : 0, cycle);
      // A pin turned to an output from an input always drives its level at once.
      if (!drive && (was === "in" || was === "pullup"))
        drive = { kind: "level", level: md === "high" ? 1 : 0 };
    } else {
      meterOf(p.id).clear();
      const d = driven.get(p.id);
      drive = d && d.kind === "float" ? null : { kind: "float" };
    }
    if (drive) write(p.id, drive);
    if (was === "high" && md === "low" && trigPins.has(p.id)) trigFell(p.id);
    if (softTx.has(p.id)) txEdge(p.id, md === "low" ? 0 : 1, cycle);
    if (md === "pullup" && softRx.has(p.id)) {
      // SoftwareSerial.begin() pulls its RX up: is the device too fast for it?
      const baud = board.serialInto(p.id)?.serial?.baud ?? 0;
      if (baud > SOFT_SERIAL_MAX_BAUD) tooFast(p.id, baud, "rx");
    }
    // A write can change what a device holds on other pins.
    if (drive && withDevice.length) refreshInputs(withDevice);
    else if (md === "in" || md === "pullup") refreshInputs([p]);
  };

  const portListener = (port: PortName) => () => {
    const mm = m;
    if (!mm) return;
    const gpio = mm.ports[port]!;
    for (const p of pins)
      if (p.port === port) pinChanged(p, modeOf(gpio.pinState(p.bit)));
  };

  const build = () => {
    if (!program) return;
    const cpu = new CPU(program, chip.cpuRamBytes);
    const ports: Partial<Record<PortName, AVRIOPort>> = {};
    for (const name of portNames) ports[name] = new AVRIOPort(cpu, chip.ports[name]!);
    for (const t of chip.timers) new AVRTimer(cpu, t);
    const clock = new AVRClock(cpu, CPU_HZ, chip.clock);
    new AVRWatchdog(cpu, chip.watchdog, clock);
    new AVREEPROM(cpu, eeprom, chip.eeprom);
    // Mode 0 MSB first reaches the devices on SCK and MOSI (R209); another mode, or nothing wired, reads 0.
    attachSpi(
      new AVRSPI(cpu, chip.spi, CPU_HZ),
      cpu,
      () => board,
      { sck: chip.sck, mosi: chip.mosi },
      () => refreshInputs(withDevice),
    );
    const usarts = hw.map((h) => {
      const u = new AVRUSART(cpu, h.config, CPU_HZ);
      h.uart.attach(u);
      return u;
    });
    const adc = new AVRADC(cpu, chip.adc);
    attachAdc(adc, cpu, opts.variant, () => board);
    const twi = new AVRTWI(cpu, chip.twi, CPU_HZ);
    twi.eventHandler = createTwiHandler(
      twi,
      cpu,
      CPU_HZ,
      () => board,
      () => refreshInputs(withDevice),
      chip,
    );
    m = { cpu, ports, usarts };
    for (const name of portNames) ports[name]!.addListener(portListener(name));
    nextTick = SLICE_CYCLES;
    held.clear();
    // Bits in flight die with the old CPU.
    for (const e of encoders.values()) e.stop();
    encoders.clear();
    decoders.clear();
    for (const h of hw) h.out = [];
    // Every pin starts as an input: what the old program drove lets go.
    for (const p of pins) {
      meterOf(p.id).clear();
      pinChanged(p, "in");
    }
    refreshInputs();
    flush();
  };

  /** Bytes the sketch sent to serial devices, to them. */
  const deliverSerial = () => {
    const cycle = m?.cpu.cycles ?? 0;
    for (const [id, d] of decoders) {
      d.advance(cycle);
      const bytes = d.take();
      if (bytes.length)
        board.serialFrom(id)?.serial?.receive(bytes, board.now());
    }
    for (const h of hw) {
      if (!h.out.length) continue;
      const bytes = h.out;
      h.out = [];
      board.serialFrom(h.tx)?.serial?.receive(bytes, board.now());
    }
  };

  /** Once a slice: what the serial devices have to say, onto the sketch's RX pins. */
  const pollSerial = () => {
    const mm = m;
    if (!mm) return;
    for (const id of softRx) {
      const dev = board.serialInto(id)?.serial;
      if (!dev || !(dev.baud > 0) || dev.baud > SOFT_SERIAL_MAX_BAUD) continue;
      let e = encoders.get(id);
      if (!e) {
        const p = pinById.get(id)!;
        e = new SerialEncoder(mm.cpu, CPU_HZ, () => refreshInputs([p]));
        encoders.set(id, e);
      }
      const n = e.room(SLICE_CYCLES, dev.baud);
      if (n > 0) e.send(dev.transmit(n, board.now()), dev.baud);
    }
    // A hardware port's RX pin (D0, and the Mega's D19, D17, D15): the device's bytes reach the port when its
    // receiver is on at the device's baud; else the line is lost on them.
    hw.forEach((h, i) => {
      const dev = board.serialInto(h.rx)?.serial;
      if (!dev || !(dev.baud > 0)) return;
      const u = mm.usarts[i];
      const deliver = u.rxEnable && sameBaud(u.baudRate, dev.baud);
      const perSlice = Math.ceil((SLICE_CYCLES * dev.baud) / (10 * CPU_HZ));
      const n = perSlice + 1 - (deliver ? h.uart.queued() : 0);
      const bytes = n > 0 ? dev.transmit(n, board.now()) : [];
      if (deliver && bytes.length) h.uart.write(Uint8Array.from(bytes));
    });
  };

  const flush = () => {
    deliverSerial();
    if (serialOut.length) {
      const bytes = Uint8Array.from(serialOut);
      serialOut = [];
      opts.onSerial(bytes);
    }
    if (changes.length) {
      const c = changes;
      changes = [];
      opts.onPins?.(c);
    }
  };

  /** Run to `end` cycles, ticking the board at each slice boundary. */
  const runTo = (end: number) => {
    const mm = m;
    if (!mm) return;
    const cpu = mm.cpu;
    while (cpu.cycles < end) {
      const stop = Math.min(end, nextTick);
      while (cpu.cycles < stop) {
        avrInstruction(cpu);
        cpu.tick();
      }
      if (cpu.cycles >= nextTick) {
        nextTick += SLICE_CYCLES;
        board.tick(SLICE_MS);
        for (const [id, mt] of meters) {
          const d = mt.idle(cpu.cycles);
          if (d) write(id, d);
        }
        deliverSerial(); // first, so a device's answer can start this slice
        pollSerial();
        for (const h of hw) h.uart.pump();
        // Before the next slice: the inputs as the devices hold them now.
        refreshInputs();
        flush();
      }
    }
    flush();
  };

  // ---- pacing ----
  let started = false;
  let cancel: (() => void) | null = null;
  let wall0 = 0;
  let cyc0 = 0;
  let lastSpeed = 0;
  let lastCapacity = 0;
  let window = { wall: 0, cycles: 0, busy: 0 };

  const schedule = (ms: number) => {
    if (ms > 0) {
      const h = setTimeout(loop, ms);
      cancel = () => clearTimeout(h);
    } else {
      const h = setImmediate(loop);
      cancel = () => clearImmediate(h);
    }
  };

  function loop() {
    cancel = null;
    if (!started || !m) return;
    const cpu = m.cpu;
    const began = now();
    for (;;) {
      const t = now();
      const ahead = (cpu.cycles - cyc0) / (CPU_HZ / 1000) - (t - wall0); // ms
      if (ahead >= 1) return schedule(Math.floor(ahead));
      if (-ahead > CATCHUP_MS) wall0 += -ahead - CATCHUP_MS; // drop lag past the cap
      runTo(nextTick);
      window.busy += now() - t;
      const t2 = now();
      if (t2 - window.wall >= SPEED_WINDOW_MS) {
        const avrMs = (cpu.cycles - window.cycles) / (CPU_HZ / 1000);
        lastSpeed = avrMs / (t2 - window.wall);
        lastCapacity = window.busy > 0 ? avrMs / window.busy : 0;
        window = { wall: t2, cycles: cpu.cycles, busy: 0 };
        opts.onSpeed?.(lastSpeed, lastCapacity);
      }
      if (!started || !m) return;
      if (t2 - began >= YIELD_MS) return schedule(0);
    }
  }

  const halt = () => {
    cancel?.();
    cancel = null;
  };
  const go = () => {
    halt();
    if (!started || !m) return;
    const t = now();
    wall0 = t;
    cyc0 = m.cpu.cycles;
    window = { wall: t, cycles: cyc0, busy: 0 };
    schedule(0);
  };

  return {
    load(hex) {
      const { flash, size } = parseHex(hex, chip.flashBytes);
      const words = new Uint16Array(chip.flashBytes / 2);
      for (let i = 0; i < words.length; i++)
        words[i] = flash[2 * i] | (flash[2 * i + 1] << 8);
      program = words;
      build();
      go();
      return size;
    },
    loaded: () => program !== null,
    start() {
      started = true;
      if (!cancel) go();
    },
    stop() {
      started = false;
      halt();
      flush();
    },
    running: () => started && m !== null,
    reset() {
      build();
      go();
    },
    serialWrite(bytes) {
      uart.write(bytes);
    },
    setBoard(b) {
      board = b;
      survey();
      // What the AVR drives now (a pwm stays a pwm), onto the new board.
      for (const p of pins) {
        const d = driven.get(p.id);
        if (d) write(p.id, d);
      }
      refreshInputs();
      flush();
    },
    speed: () => lastSpeed,
    capacity: () => lastCapacity,
    cycles: () => m?.cpu.cycles ?? 0,
    stepCycles(n) {
      if (!m) throw new Error("No program is loaded");
      runTo(m.cpu.cycles + n);
    },
    cpu() {
      if (!m) throw new Error("No program is loaded");
      return m.cpu;
    },
  };
}
