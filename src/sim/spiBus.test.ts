import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { simModel } from "./model";
import { spiBusExchange, spiBusTransfer } from "./spiBus";

// Two Arducams on one SCK/MOSI, each with its own CS: each is spoken to only while its CS is low,
// and the answer is the selected one's.
// The design raises warnings of its own (two cameras on one 3.3 V pin), so the model is built with none: the bus is what is tested.
describe("two answering devices on one SPI bus (R209)", () => {
  const b = builder();
  const esp = b.add("esp32-s3-devkitc-1");
  const c1 = b.add("arducam-mini-2mp-plus");
  const c2 = b.add("arducam-mini-2mp-plus");
  // The S3 routes SPI to any pin: both cameras on GPIO15 (SCK) and GPIO16 (MOSI), each with its own CS and MISO.
  for (const [c, cs, miso, gnd, v] of [[c1, "gpio7", "gpio17", "gnd1", "3v3_1"], [c2, "gpio10", "gpio18", "gnd2", "3v3_1"]] as const) {
    b.wire([esp, "gpio15"], [c, "sck"]);
    b.wire([esp, "gpio16"], [c, "mosi"]);
    b.wire([esp, cs], [c, "cs"]);
    b.wire([esp, miso], [c, "miso"]);
    b.wire([esp, v], [c, "vcc"]);
    b.wire([esp, gnd], [c, "gnd"]);
    b.wire([esp, "gpio8"], [c, "sda"]);
    b.wire([esp, "gpio9"], [c, "scl"]);
  }
  const d = b.design;
  const sim = simModel(d, [], d.parts.find((p) => p.type === "esp32-s3-devkitc-1")!.id);
  const [x, y] = sim.devices.filter((sd) => sd.device?.type === "arducam-mini-2mp-plus");
  const high = { kind: "level", level: 1 } as const;
  const low = { kind: "level", level: 0 } as const;
  const cs = (dev: typeof x, v: typeof high | typeof low) => dev.device!.write("cs", v, 0);
  const t = [0x80, 0x55];
  const rd = [0x00, 0x00];

  it("the second camera is heard when its CS is low, though the first is on the bus too", () => {
    const targets = sim.spiOn("gpio15", "gpio16");
    expect(targets.length).toBe(2);
    cs(x, high);
    cs(y, low);
    spiBusTransfer(targets, t, 0);
    cs(y, high);
    cs(y, low);
    expect(spiBusTransfer(targets, rd, 0)).toEqual([0x00, 0x55]);
    // the first camera never took that write
    cs(y, high);
    cs(x, low);
    expect(spiBusTransfer(targets, rd, 0)).not.toEqual([0x00, 0x55]);
  });

  it("with both deselected the bus reads zeros", () => {
    cs(x, high);
    cs(y, high);
    expect(spiBusTransfer(sim.spiOn("gpio15", "gpio16"), rd, 0)).toEqual([0, 0]);
  });

  it("says whether a device answered: only while one's CS is low (R210)", () => {
    const targets = sim.spiOn("gpio15", "gpio16");
    cs(x, high);
    cs(y, high);
    expect(spiBusExchange(targets, rd, 0)).toEqual({ bytes: [0, 0], answered: false });
    cs(y, low);
    expect(spiBusExchange(targets, rd, 0).answered).toBe(true);
    cs(y, high);
  });
});
