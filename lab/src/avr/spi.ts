// The SPI master (R209). avr8js reports each byte the sketch writes to SPDR;
// this handler hands it to the simulated devices on the board's SCK and MOSI
// pins and completes the transfer with what a device clocked back.
//
// Only mode 0, MSB first, as the console in the browser (the bridge's
// `spi.transfer`): a sketch that sets SPCR to another mode (CPOL, CPHA) or to
// LSB first reaches no device; its byte is lost and reads 0, as a MISO line
// pulled low would. A screen listens while its own CS is low and reads its DC
// pin from the board's GPIO state; both are written by the sketch before it
// writes SPDR, and the runner applies a pin write to the board the moment the
// port register changes, so they are always in place before the byte.
//
// The byte takes the cycles it takes on the wire (8 clocks at SPCR's divider).

import type { AVRSPI } from "avr8js";
import type { SimBoard } from "../../../src/sim/types";

export type SpiPort = Pick<
  AVRSPI,
  "completeTransfer" | "transferCycles" | "spiMode" | "dataOrder" | "isMaster"
> & { onByte: (value: number) => void };

export type SpiPins = { sck: string; mosi: string };

export function attachSpi(
  spi: SpiPort,
  cpu: { addClockEvent(fn: () => void, cycles: number): unknown },
  board: () => SimBoard,
  pins: SpiPins,
  /** Called after a transfer, which may change what a device holds on its pins. */
  touched: () => void = () => {},
): void {
  spi.onByte = (value) => {
    let back = 0;
    if (spi.isMaster && spi.spiMode === 0 && spi.dataOrder === "msbFirst") {
      const b = board();
      const byte = [value & 0xff];
      let answer: number[] | null = null;
      for (const d of b.spiOn(pins.sck, pins.mosi)) {
        if (d.spiExchange) answer ??= d.spiExchange(byte, b.now());
        else d.spiWrite?.(byte, b.now());
      }
      back = (answer?.[0] ?? 0) & 0xff;
      touched();
    }
    cpu.addClockEvent(() => spi.completeTransfer(back), spi.transferCycles);
  };
}
