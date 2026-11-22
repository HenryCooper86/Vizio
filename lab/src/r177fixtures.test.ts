// @vitest-environment node
// The fixtures of the four boards the lab took in with R177: each is a clean
// design (no warning), every part simulated, on the lab family its image runs.
import { describe, expect, it } from "vitest";
import { runChecks } from "../../src/checks";
import { built, c3Bench, megaBench, picoWBench, piSonar } from "./fixtures";
import { motd } from "./session";

describe("the R177 boards' lab fixtures", () => {
  const cases = [
    ["raspberry-pi-4", piSonar("raspberry-pi-4"), "linux"],
    ["pi-pico-w", picoWBench(), "pico"],
    ["esp32-c3-devkitm-1", c3Bench(), "esp32"],
    ["arduino-mega-2560-r3", megaBench(), "avr"],
  ] as const;
  for (const [type, design, family] of cases) {
    it(`${type}: clean, every part simulated, family ${family}`, () => {
      expect(runChecks(design).map((w) => `${w.severity} ${w.rule}`)).toEqual([]);
      const b = built(design, type);
      expect(b.lab.family).toBe(family);
      for (const sd of b.sim.devices) expect(sd.device, sd.part.type).not.toBeNull();
      // The welcome text names the board and what runs the code.
      const text = motd({ ...b, lang: "en" }, null, [], {});
      expect(text).toContain(b.lab.name);
      if (type === "pi-pico-w") {
        expect(text).toContain("a Raspberry Pi Pico W for the design");
        expect(text).toContain("Not an RP2040");
        expect(text).toContain('No Wi-Fi or Bluetooth either: there is no network or bluetooth module to import. Pin("LED") is the on-board LED.');
        expect(text).not.toContain("RP2350");
      }
      if (type === "arduino-mega-2560-r3") expect(text).toContain("runs on avr8js, an ATmega2560 emulator");
      if (type === "esp32-c3-devkitm-1") expect(text).toContain("an ESP32-C3-DevKitM-1 for the design");
    });
  }
});
