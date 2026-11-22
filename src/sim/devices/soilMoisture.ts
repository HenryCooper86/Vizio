// DFRobot's capacitive soil moisture sensor (SEN0193). Its wiki's calibration
// page (https://wiki.dfrobot.com/sen0193/docs/18037): "Record the sensor value
// when the probe is exposed to the air as \"Value 1\". This is the boundary
// value of dry soil", the value in a cup of water is "Value 2", and "For
// example: Value_1 = 520; Value_2 = 260", read with analogRead on an Uno. So
// the output falls as the probe gets wetter.
//
// One knob, the moisture from 0 % (in air) to 100 % (in water), moves AOUT in
// a straight line between DFRobot's two example readings, as volts on the
// Uno's 10-bit, 5 V scale they were read on:
//   520 × 5 / 1023 = 2.54 V dry,  260 × 5 / 1023 = 1.27 V in water.
// Both are inside the part's "Output Voltage 0 ~ 3.0VDC". A real probe's two
// ends differ from one to the next, which is why DFRobot has you calibrate;
// these are its example's, not a measurement. The output does not follow the
// supply (the board has its own 3.0 V regulator), so AOUT needs only power.

import type { DeviceFactory, SceneKnob } from "../types";

/** DFRobot's example readings (10-bit counts on a 5 V Uno): in air, and in water. */
export const SOIL_DRY_COUNT = 520;
export const SOIL_WET_COUNT = 260;
const UNO_VOLTS_PER_COUNT = 5 / 1023;

/** AOUT in volts at `moisture` (0–100 %). */
export function soilVolts(moisture: number): number {
  const m = Math.min(100, Math.max(0, moisture));
  return (SOIL_DRY_COUNT + ((SOIL_WET_COUNT - SOIL_DRY_COUNT) * m) / 100) * UNO_VOLTS_PER_COUNT;
}

export const soilMoisture: DeviceFactory = (ctx) => {
  let moisture = 30;
  return {
    type: "soil-moisture-capacitive",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "moisture", kind: "range", min: 0, max: 100, step: 1, value: moisture, unit: "%" }];
    },
    setScene(id, value) {
      if (id === "moisture" && typeof value === "number" && Number.isFinite(value)) moisture = Math.min(100, Math.max(0, value));
    },
    write() {},
    read: () => null,
    readAnalog(pin) {
      if (pin !== "aout") return null;
      const supply = ctx.netVolts?.("vcc");
      return supply === null || supply === undefined ? null : soilVolts(moisture);
    },
    tick() {},
    visual: () => ({ kind: "gauge", what: "moisture", percent: moisture }),
  };
};
