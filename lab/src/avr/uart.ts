// USART0, the Uno's and Nano's `Serial` (D0 RX, D1 TX), which reaches the
// computer through the board's USB-serial chip. Bytes the sketch sends go to
// `onBytes` (the session's terminal); bytes typed in are queued and delivered
// one character time apart at the baud rate the sketch set, as the wire
// would, so a sketch reading `Serial` sees them arrive at that pace.
//
// TODO(software serial): `SoftwareSerial` on other pins is bit-banged by the
// sketch; it would hook into the port listener in ./runner.ts (the TX pin's
// edges decoded at the device's baud on the cycle clock) and drive the RX
// pin with `port.setPin` on clock events. Not implemented here.
// TODO(serial devices): a `serial` device wired to D0/D1 (the HC-05, the bus
// servo adapter) would take the same bytes; the SimBoard has no byte-level
// UART device yet.

import type { AVRUSART } from "avr8js";

/** Bytes typed ahead of the sketch reading them are kept up to this many; more are dropped. */
export const RX_QUEUE_MAX = 4096;

export type Uart = {
  /** Queue bytes for the sketch's RX. */
  write(bytes: Uint8Array): void;
  /** Point at a new USART (the CPU was rebuilt); the queue is kept. */
  attach(usart: AVRUSART): void;
  /** Deliver the next queued byte when the receiver is free (call as time passes). */
  pump(): void;
  queued(): number;
};

export function createUart(onByte: (byte: number) => void): Uart {
  const queue: number[] = [];
  let usart: AVRUSART | null = null;

  const pump = () => {
    const u = usart;
    // Until the sketch turns the receiver on (Serial.begin) the bytes wait.
    if (!u || !queue.length || u.rxBusy || !u.rxEnable) return;
    // Not immediate: avr8js lands the byte one character time later and is busy meanwhile.
    if (u.writeByte(queue[0])) queue.shift();
  };

  return {
    write(bytes) {
      for (const b of bytes)
        if (queue.length < RX_QUEUE_MAX) queue.push(b & 0xff);
      pump();
    },
    attach(u) {
      usart = u;
      u.onByteTransmit = (value) => onByte(value & 0xff);
      // The next byte starts as soon as the last one lands.
      u.onRxComplete = () => pump();
    },
    pump,
    queued: () => queue.length,
  };
}
