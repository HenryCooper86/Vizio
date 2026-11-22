// The ADC: a conversion reads the board pin's voltage from the SimBoard (the
// device on it, through `readAnalog`) and completes after the conversion
// time avr8js works out from the prescaler, as its own default does.

import { ADCMuxInputType, type AVRADC, type ADCMuxInput } from "avr8js";
import type { SimBoard } from "../../../src/sim/types";
import { adcPin, type AvrVariant } from "./pins";

/** The 10-bit result for `volts` against the reference: 0 V reads 0 and the reference reads 1023. */
export function adcCode(volts: number, reference: number): number {
  if (!(reference > 0) || !Number.isFinite(volts)) return 0;
  return Math.min(1023, Math.max(0, Math.round((volts / reference) * 1023)));
}

export function attachAdc(
  adc: AVRADC,
  cpu: { addClockEvent(fn: () => void, cycles: number): unknown },
  variant: AvrVariant,
  board: () => SimBoard,
): void {
  const volts = (input: ADCMuxInput): number => {
    switch (input.type) {
      case ADCMuxInputType.SingleEnded: {
        const pin = adcPin(variant, input.channel);
        return pin ? board().readAnalog(pin) : 0;
      }
      case ADCMuxInputType.Constant:
        return input.voltage; // the 1.1 V bandgap, or GND
      case ADCMuxInputType.Temperature:
        return 0.378125; // avr8js's own 25 °C reading
      default:
        return 0; // the ATmega328P has no differential inputs; the ATmega2560's aren't emulated
    }
  };
  adc.onADCRead = (input) => {
    // Sampled when the conversion starts, as the chip's sample-and-hold does.
    const code = adcCode(volts(input), adc.referenceVoltage);
    cpu.addClockEvent(() => adc.completeADCRead(code), adc.sampleCycles);
  };
}
