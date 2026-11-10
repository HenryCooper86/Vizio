// An Uno or Nano running a real sketch: avr8js's ATmega328P core (CPU,
// timers, ports, USART, TWI, ADC, SPI, EEPROM, watchdog) against the session's
// SimBoard. The device models are JavaScript, so the emulator calls them on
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
// Spec: docs/superpowers/specs/2026-11-10-vizio-lab-2-design.md, "Uno R3 and
// Nano". Not emulated: the bootloader and SPM, fuses, ICP1 input capture,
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
  adcConfig,
  avrInstruction,
  clockConfig,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  watchdogConfig,
} from "avr8js";
import type { Drive, Level, SimBoard } from "../../../src/sim/types";
import { attachAdc } from "./adc";
import { FLASH_BYTES, parseHex } from "./hex";
import { portPins, type AvrVariant, type PortName, type PortPin } from "./pins";
import { EDGE_PINS, PwmMeter } from "./pwm";
import { ECHO_DELAY_US, sonarOn } from "./sonar";
import { createTwiHandler } from "./twi";
import { createUart } from "./uart";

/** The Uno's and Nano's crystal: 16 MHz. */
export const CPU_HZ = 16_000_000;
/** The ATmega328P's SRAM (datasheet §1: "2KBytes Internal SRAM"). */
export const SRAM_BYTES = 2048;
/** The ATmega328P's EEPROM (datasheet §1: "1KBytes EEPROM"). */
export const EEPROM_BYTES = 1024;
/** One slice: 10 ms of AVR time. */
export const SLICE_CYCLES = 160_000;
export const SLICE_MS = 10;
/** The most the AVR may lag the wall clock and still catch up. */
export const CATCHUP_MS = 200;
/** Speed is reported this often (wall time). */
export const SPEED_WINDOW_MS = 1000;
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

const PORT_CONFIG = { B: portBConfig, C: portCConfig, D: portDConfig } as const;

type Machine = {
  cpu: CPU;
  ports: Record<PortName, AVRIOPort>;
  usart: AVRUSART;
};

export function createAvrRunner(opts: AvrRunnerOptions): AvrRunner {
  const now = opts.now ?? (() => performance.now());
  let board = opts.board;
  const pins = portPins();
  const pinById = new Map(pins.map((p) => [p.id, p]));
  const eeprom = new EEPROMMemoryBackend(EEPROM_BYTES);
  eeprom.memory.fill(0xff); // erased

  // Board-facing state, kept across CPU rebuilds (load, reset).
  const mode = new Map<string, PinMode>(); // what the AVR does with each pin
  const driven = new Map<string, Drive>(); // what the board last got
  const meters = new Map<string, PwmMeter>();
  const held = new Map<string, Level>(); // pins a scheduled edge holds (a sonar's Echo)
  let withDevice: PortPin[] = []; // pins whose net holds a simulated device
  let edgePins = new Set<string>();
  let trigPins = new Set<string>(); // pins an HC-SR04's Trig reaches

  let program: Uint16Array | null = null;
  let m: Machine | null = null;
  let nextTick = SLICE_CYCLES; // the cycle the next board tick is due at
  let changes: PinChange[] = [];
  let serialOut: number[] = [];

  const uart = createUart((b) => serialOut.push(b));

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
    for (const [id, mt] of meters) mt.allowed = !edgePins.has(id);
  };
  survey();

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
    return board.read(p.id, md === "pullup" ? "up" : null) === 1;
  };

  /** Load every input pin with what the board holds on it. */
  const refreshInputs = (only?: PortPin[]) => {
    if (!m) return;
    for (const p of only ?? pins) {
      const md = mode.get(p.id) ?? "in";
      if (md === "low" || md === "high") continue;
      m.ports[p.port].setPin(p.bit, inputLevel(p, md));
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
    // A write can change what a device holds on other pins.
    if (drive && withDevice.length) refreshInputs(withDevice);
    else if (md === "in" || md === "pullup") refreshInputs([p]);
  };

  const portListener = (port: PortName) => () => {
    const mm = m;
    if (!mm) return;
    const gpio = mm.ports[port];
    for (const p of pins)
      if (p.port === port) pinChanged(p, modeOf(gpio.pinState(p.bit)));
  };

  const build = () => {
    if (!program) return;
    const cpu = new CPU(program, SRAM_BYTES);
    const ports = {
      B: new AVRIOPort(cpu, PORT_CONFIG.B),
      C: new AVRIOPort(cpu, PORT_CONFIG.C),
      D: new AVRIOPort(cpu, PORT_CONFIG.D),
    };
    new AVRTimer(cpu, timer0Config);
    new AVRTimer(cpu, timer1Config);
    new AVRTimer(cpu, timer2Config);
    const clock = new AVRClock(cpu, CPU_HZ, clockConfig);
    new AVRWatchdog(cpu, watchdogConfig, clock);
    new AVREEPROM(cpu, eeprom, eepromConfig);
    new AVRSPI(cpu, spiConfig, CPU_HZ); // nothing on the bus: transfers read 0
    const usart = new AVRUSART(cpu, usart0Config, CPU_HZ);
    uart.attach(usart);
    const adc = new AVRADC(cpu, adcConfig);
    attachAdc(adc, cpu, opts.variant, () => board);
    const twi = new AVRTWI(cpu, twiConfig, CPU_HZ);
    twi.eventHandler = createTwiHandler(
      twi,
      cpu,
      CPU_HZ,
      () => board,
      () => refreshInputs(withDevice),
    );
    m = { cpu, ports, usart };
    for (const name of ["B", "C", "D"] as const)
      ports[name].addListener(portListener(name));
    nextTick = SLICE_CYCLES;
    held.clear();
    // Every pin starts as an input: what the old program drove lets go.
    for (const p of pins) {
      meterOf(p.id).clear();
      pinChanged(p, "in");
    }
    refreshInputs();
    flush();
  };

  const flush = () => {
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
        uart.pump();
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
      const { flash, size } = parseHex(hex, FLASH_BYTES);
      const words = new Uint16Array(FLASH_BYTES / 2);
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
