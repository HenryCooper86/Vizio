// The HC-SR04's Echo on the AVR's cycle clock. The device model ranges when
// its Trig falls and answers `pulse("echo")` with the echo's high time in µs;
// the runner raises the Echo pin after the burst and lowers it that many µs
// later, so `pulseIn()` and NewPing time a real edge pair.

import type { SimBoard, SimDevice } from "../../../src/sim/types";

/**
 * The time from Trig falling to Echo rising, in µs. The datasheet (the
 * model's source, https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf):
 * "the Module automatically sends eight 40 kHz and detect whether there is a
 * pulse signal back", so Echo rises after the burst: 8 / 40 kHz = 200 µs.
 * Code that waits for the rising edge needs it to come after `pulseIn` has
 * started looking, as on the real module.
 */
export const ECHO_DELAY_US = (8 / 40_000) * 1e6;

/** The HC-SR04 whose Trig this board pin reaches, with the board pin its Echo reaches. */
export function sonarOn(
  board: SimBoard,
  boardPin: string,
): { sd: SimDevice; echo: string } | null {
  for (const sd of board.devices) {
    if (!sd.device || sd.device.type !== "hc-sr04") continue;
    if (
      !sd.pins.some(
        (p) => p.devicePin === "trig" && p.boardPin.boardPin === boardPin,
      )
    )
      continue;
    const echo = sd.pins.find((p) => p.devicePin === "echo")?.boardPin.boardPin;
    return echo ? { sd, echo } : null;
  }
  return null;
}
