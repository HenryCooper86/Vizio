// The two AVR chips the lab runs: the ATmega328P (Uno R3, Nano), whose
// peripheral descriptions avr8js ships, and the ATmega2560 (Mega 2560 R3,
// R177), whose descriptions are written here, since avr8js ships none.
//
// The ATmega2560's register addresses and interrupt vector numbers are
// avr-libc's (avr/iomxx0_1.h, the header the Arduino core compiles against)
// and agree with the datasheet's Register Summary and its "Reset and
// Interrupt Vectors" table:
// https://ww1.microchip.com/downloads/en/devicedoc/atmel-2549-8-bit-avr-microcontroller-atmega640-1280-1281-2560-2561_datasheet.pdf
// A data address is the I/O address + 0x20. avr8js names an interrupt by its
// address in program memory in words: the vector number × 2, as each vector
// is one two-word JMP on both chips.
//
// Which timer output and which port bit a board pin is comes from the Arduino
// core's variants/mega/pins_arduino.h (./pins.ts has the port bits). A wrong
// address or vector here is a wrong pin or a dead interrupt on the maker's
// board: `chips.test.ts` runs real compiled behaviour against each.

import {
  ADCMuxInputType,
  ADCReference,
  adcConfig,
  clockConfig,
  eepromConfig,
  portAConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  portEConfig,
  portFConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portKConfig,
  portLConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  watchdogConfig,
  type ADCConfig,
  type AVRExternalInterrupt,
  type AVRPinChangeInterrupt,
  type AVRPortConfig,
  type AVRTimerConfig,
} from "avr8js";
import type { AvrVariant, PortName } from "./pins";

type USARTConfig = typeof usart0Config;

/** A hardware serial port: its USART, the board pins it is on, and the sketch's name for it. */
export type ChipUsart = {
  config: USARTConfig;
  rx: string;
  tx: string;
  name: string;
};

export type Chip = {
  name: string;
  /** How the maker says the board in a sentence ("an Uno"). */
  board: string;
  flashBytes: number;
  /** What avr8js's CPU is given: the SRAM, plus any extended I/O past its own 0x100 of register space. */
  cpuRamBytes: number;
  sramBytes: number;
  eepromBytes: number;
  ports: Partial<Record<PortName, AVRPortConfig>>;
  timers: AVRTimerConfig[];
  /** The first is `Serial`, the terminal's. */
  usarts: ChipUsart[];
  twi: typeof twiConfig;
  /** The board pins of the TWI bus. */
  sda: string;
  scl: string;
  spi: typeof spiConfig;
  /** The board pins of the SPI port's SCK and MOSI. */
  sck: string;
  mosi: string;
  adc: ADCConfig;
  eeprom: typeof eepromConfig;
  clock: typeof clockConfig;
  watchdog: typeof watchdogConfig;
};

// ---- ATmega328P: avr8js's own descriptions.

export const ATMEGA328P: Chip = {
  name: "ATmega328P",
  board: "an Uno",
  /** Datasheet §1: "32KBytes of In-System Self-Programmable Flash", "2KBytes Internal SRAM", "1KBytes EEPROM". */
  flashBytes: 32 * 1024,
  cpuRamBytes: 2048,
  sramBytes: 2048,
  eepromBytes: 1024,
  ports: { B: portBConfig, C: portCConfig, D: portDConfig },
  timers: [timer0Config, timer1Config, timer2Config],
  usarts: [{ config: usart0Config, rx: "d0", tx: "d1", name: "Serial" }],
  twi: twiConfig,
  sda: "a4",
  scl: "a5",
  spi: spiConfig,
  // D13 is PB5 (SCK) and D11 is PB3 (MOSI): the Uno's and Nano's part defs and the core's pins_arduino.h.
  sck: "d13",
  mosi: "d11",
  adc: adcConfig,
  eeprom: eepromConfig,
  clock: clockConfig,
  watchdog: watchdogConfig,
};

// ---- ATmega2560.

/** A vector number as avr8js's interrupt address. */
const vec = (n: number) => n * 2;

const EIMSK = 0x3d;
const EIFR = 0x3c;
const EICRA = 0x69;
const EICRB = 0x6a;
/** INT0–INT3 are sensed by EICRA and INT4–INT7 by EICRB, two bits each; vectors 1–8. */
const ext = (n: number): AVRExternalInterrupt => ({
  EICR: n < 4 ? EICRA : EICRB,
  EIMSK,
  EIFR,
  index: n,
  iscOffset: (n % 4) * 2,
  interrupt: vec(1 + n),
});

const PCICR = 0x68;
const PCIFR = 0x3b;
/** Pin change group `n` (PCMSKn, vector 9 + n): the port bits in `mask`, bit b being PCMSK bit b + offset. */
const pcint = (n: number, mask: number, offset: number): AVRPinChangeInterrupt => ({
  PCIE: n,
  PCICR,
  PCIFR,
  PCMSK: 0x6b + n,
  pinChangeInterrupt: vec(9 + n),
  mask,
  offset,
});

/** The 2560's 16-bit timers have a third compare channel: OCFnC and OCIEnC are bit 3. */
const timer16 = (c: {
  base: number;
  TIFR: number;
  TIMSK: number;
  capt: number;
  port: AVRPortConfig;
  pins: [number, number, number];
  clockPort: AVRPortConfig;
  clockPin: number;
}): AVRTimerConfig => ({
  ...timer1Config,
  captureInterrupt: vec(c.capt),
  compAInterrupt: vec(c.capt + 1),
  compBInterrupt: vec(c.capt + 2),
  compCInterrupt: vec(c.capt + 3),
  ovfInterrupt: vec(c.capt + 4),
  TIFR: c.TIFR,
  TIMSK: c.TIMSK,
  TCCRA: c.base,
  TCCRB: c.base + 1,
  TCCRC: c.base + 2,
  TCNT: c.base + 4,
  ICR: c.base + 6,
  OCRA: c.base + 8,
  OCRB: c.base + 0xa,
  OCRC: c.base + 0xc,
  OCFC: 8,
  OCIEC: 8,
  compPortA: c.port.PORT,
  compPinA: c.pins[0],
  compPortB: c.port.PORT,
  compPinB: c.pins[1],
  compPortC: c.port.PORT,
  compPinC: c.pins[2],
  externalClockPort: c.clockPort.PORT,
  externalClockPin: c.clockPin,
});

const usart = (base: number, rxVector: number): USARTConfig => ({
  rxCompleteInterrupt: vec(rxVector),
  dataRegisterEmptyInterrupt: vec(rxVector + 1),
  txCompleteInterrupt: vec(rxVector + 2),
  UCSRA: base,
  UCSRB: base + 1,
  UCSRC: base + 2,
  UBRRL: base + 4,
  UBRRH: base + 5,
  UDR: base + 6,
});

/**
 * The ADC's inputs by MUX5:0 (datasheet Table 26-4): 0–7 are ADC0–ADC7,
 * 0x20–0x27 are ADC8–ADC15, 0x1E is the 1.1 V bandgap and 0x1F is GND. The
 * differential inputs between them are not emulated and read 0, as avr8js's
 * fallback does. The chip has no temperature channel.
 */
const mega2560Channels: ADCConfig["muxChannels"] = {
  0x1e: { type: ADCMuxInputType.Constant, voltage: 1.1 },
  0x1f: { type: ADCMuxInputType.Constant, voltage: 0 },
};
for (let n = 0; n < 8; n++) {
  mega2560Channels[n] = { type: ADCMuxInputType.SingleEnded, channel: n };
  mega2560Channels[0x20 + n] = { type: ADCMuxInputType.SingleEnded, channel: 8 + n };
}

export const ATMEGA2560: Chip = {
  name: "ATmega2560",
  board: "a Mega 2560",
  /** Datasheet: 256K bytes of flash, 8K bytes of internal SRAM (0x0200–0x21FF), 4K bytes of EEPROM. */
  flashBytes: 256 * 1024,
  // Its I/O and extended I/O run to 0x1FF, a second 0x100 past avr8js's register space.
  cpuRamBytes: 8192 + 0x100,
  sramBytes: 8192,
  eepromBytes: 4096,
  ports: {
    A: portAConfig,
    // PB0–PB7 are PCINT0–7.
    B: { ...portBConfig, pinChange: pcint(0, 0xff, 0), externalInterrupts: [] },
    // Ports C and D have no pin change interrupts on this chip (avr8js's own configs are the ATmega328P's, which do).
    C: { ...portCConfig, pinChange: undefined, externalInterrupts: [] },
    // PD0–PD3 are INT0–INT3.
    D: { ...portDConfig, pinChange: undefined, externalInterrupts: [ext(0), ext(1), ext(2), ext(3)] },
    // PE0 is PCINT8; PE4–PE7 are INT4–INT7.
    E: { ...portEConfig, pinChange: pcint(1, 0x01, 0), externalInterrupts: [null, null, null, null, ext(4), ext(5), ext(6), ext(7)] },
    F: portFConfig,
    G: portGConfig,
    H: portHConfig,
    // PJ0–PJ6 are PCINT9–15.
    J: { ...portJConfig, pinChange: pcint(1, 0x7f, 1), externalInterrupts: [] },
    // PK0–PK7 are PCINT16–23.
    K: { ...portKConfig, pinChange: pcint(2, 0xff, 0), externalInterrupts: [] },
    L: portLConfig,
  },
  timers: [
    // Timer0: OC0A is PB7, OC0B is PG5, T0 is PD7; vectors 21–23.
    {
      ...timer0Config,
      compAInterrupt: vec(21),
      compBInterrupt: vec(22),
      ovfInterrupt: vec(23),
      compPortA: portBConfig.PORT,
      compPinA: 7,
      compPortB: portGConfig.PORT,
      compPinB: 5,
      externalClockPort: portDConfig.PORT,
      externalClockPin: 7,
    },
    // Timer1: OC1A/B/C are PB5/PB6/PB7, T1 is PD6; vectors 16–20.
    timer16({ base: 0x80, TIFR: 0x36, TIMSK: 0x6f, capt: 16, port: portBConfig, pins: [5, 6, 7], clockPort: portDConfig, clockPin: 6 }),
    // Timer2: OC2A is PB4, OC2B is PH6; vectors 13–15. No external clock pin.
    {
      ...timer2Config,
      compAInterrupt: vec(13),
      compBInterrupt: vec(14),
      ovfInterrupt: vec(15),
      compPortA: portBConfig.PORT,
      compPinA: 4,
      compPortB: portHConfig.PORT,
      compPinB: 6,
    },
    // Timer3: OC3A/B/C are PE3/PE4/PE5, T3 is PE6; vectors 31–35.
    timer16({ base: 0x90, TIFR: 0x38, TIMSK: 0x71, capt: 31, port: portEConfig, pins: [3, 4, 5], clockPort: portEConfig, clockPin: 6 }),
    // Timer4: OC4A/B/C are PH3/PH4/PH5, T4 is PH7; vectors 41–45.
    timer16({ base: 0xa0, TIFR: 0x39, TIMSK: 0x72, capt: 41, port: portHConfig, pins: [3, 4, 5], clockPort: portHConfig, clockPin: 7 }),
    // Timer5: OC5A/B/C are PL3/PL4/PL5, T5 is PL2; vectors 46–50.
    timer16({ base: 0x120, TIFR: 0x3a, TIMSK: 0x73, capt: 46, port: portLConfig, pins: [3, 4, 5], clockPort: portLConfig, clockPin: 2 }),
  ],
  // The board's own labels: RX0/TX0 on D0/D1, RX1/TX1 on D19/D18, RX2/TX2 on D17/D16, RX3/TX3 on D15/D14.
  usarts: [
    { config: usart(0xc0, 25), rx: "d0", tx: "d1", name: "Serial" },
    { config: usart(0xc8, 36), rx: "d19", tx: "d18", name: "Serial1" },
    { config: usart(0xd0, 51), rx: "d17", tx: "d16", name: "Serial2" },
    { config: usart(0x130, 54), rx: "d15", tx: "d14", name: "Serial3" },
  ],
  twi: { ...twiConfig, twiInterrupt: vec(39) },
  sda: "d20",
  scl: "d21",
  spi: { ...spiConfig, spiInterrupt: vec(24) },
  // D52 is PB1 (SCK) and D51 is PB2 (MOSI), in MEGA_PORT_BITS and the Mega's part def.
  sck: "d52",
  mosi: "d51",
  adc: {
    ...adcConfig,
    adcInterrupt: vec(29),
    numChannels: 16,
    muxInputMask: 0x3f,
    muxChannels: mega2560Channels,
    // REFS1:0 (datasheet Table 26-3): AREF, AVCC, internal 1.1 V, internal 2.56 V.
    adcReferences: [ADCReference.AREF, ADCReference.AVCC, ADCReference.Internal1V1, ADCReference.Internal2V56],
  },
  eeprom: { ...eepromConfig, eepromReadyInterrupt: vec(30) },
  clock: clockConfig,
  watchdog: { ...watchdogConfig, watchdogInterrupt: vec(12) },
};

export function chipOf(variant: AvrVariant): Chip {
  if (variant === "mega") return ATMEGA2560;
  return variant === "nano" ? { ...ATMEGA328P, board: "a Nano" } : ATMEGA328P;
}
