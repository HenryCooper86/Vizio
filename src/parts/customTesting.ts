// Test helper: specs of the maker's own parts, as the form would make them.

import type { CustomPartSpec } from "./custom";
import { resetCustomParts, setDesignCustomParts, setLibraryCustomParts } from "./customRegistry";

export const SENSOR_ID = "custom-00000000-0000-4000-8000-000000000001";
export const I2C_ID = "custom-00000000-0000-4000-8000-000000000002";
export const MOTOR_ID = "custom-00000000-0000-4000-8000-000000000003";

/** A 3.3 V sensor: VCC 3.0–3.6 V, 2 mA; an output at VCC's level. */
export const sensor = (): CustomPartSpec => ({
  id: SENSOR_ID,
  name: "Soil probe",
  category: "Sensors",
  description: "A capacitive soil probe, 3.3 V only.",
  pins: [
    { id: "p1", label: "VCC", kind: "power-in", required: true, minV: 3, maxV: 3.6, peakMa: 2, typicalMa: 1 },
    { id: "p2", label: "GND", kind: "ground", required: true },
    { id: "p3", label: "OUT", kind: "signal-out", required: true, follows: "p1" },
  ],
});

/** An I²C breakout: VCC 3–5 V, SDA and SCL that follow it and take 5 V. */
export const i2c = (): CustomPartSpec => ({
  id: I2C_ID,
  name: "Light meter",
  category: "Sensors",
  pins: [
    { id: "p1", label: "VIN", kind: "power-in", required: true, minV: 3, maxV: 5.5, peakMa: 1 },
    { id: "p2", label: "GND", kind: "ground", required: true },
    { id: "p3", label: "SDA", kind: "signal-in", required: true, follows: "p1", tolerant5V: true, needs: "i2c-sda" },
    { id: "p4", label: "SCL", kind: "signal-in", required: true, follows: "p1", tolerant5V: true, needs: "i2c-scl" },
  ],
});

/** A gear motor's two terminals, 1.2 A stall. */
export const motor = (): CustomPartSpec => ({
  id: MOTOR_ID,
  name: "Big gear motor",
  category: "Motors",
  pins: [
    { id: "p1", label: "M+", kind: "motor", required: true, peakMa: 1200, typicalMa: 200 },
    { id: "p2", label: "M-", kind: "motor", required: true, peakMa: 1200, typicalMa: 200 },
  ],
});

export const DRIVER_ID = "custom-00000000-0000-4000-8000-000000000004";

/** A one-channel driver: an input, a motor supply, and two outputs fed from it (R176). */
export const driver = (): CustomPartSpec => ({
  id: DRIVER_ID,
  name: "Small driver",
  category: "Drivers",
  pins: [
    { id: "p1", label: "IN", kind: "signal-in", required: true, tolerant5V: true },
    { id: "p2", label: "VM", kind: "power-in", required: true, minV: 5, maxV: 12 },
    { id: "p3", label: "GND", kind: "ground", required: true },
    { id: "p4", label: "OUT+", kind: "motor-out", from: "p2" },
    { id: "p5", label: "OUT-", kind: "motor-out" },
  ],
});

/** Puts specs in the device library (and clears the open design's), for a test. */
export function useLibrary(...specs: CustomPartSpec[]): void {
  resetCustomParts();
  setDesignCustomParts(undefined);
  setLibraryCustomParts(specs);
}
