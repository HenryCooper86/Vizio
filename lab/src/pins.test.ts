// @vitest-environment node
import { pi5Humanoid } from "../../src/examples/pi5Humanoid";
import { describe, expect, it } from "vitest";
import { builder } from "../../src/checks/testing";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { rdkX5Vision } from "../../src/examples/rdkX5Vision";
import { hostFor, labBoard } from "./boards";
import { boardOf } from "./fixtures";
import { PinError, headerPin } from "./pins";

const pi = () => {
  const d = pi5Lidar();
  return labBoard(d, boardOf(d, "raspberry-pi-5"))!;
};
const x5 = () => {
  const d = rdkX5Vision();
  return labBoard(d, boardOf(d, "rdk-x5"))!;
};

describe("labBoard", () => {
  it("Pi 5: pi on the design's slug, UART0 on pins 8/10 as /dev/ttyAMA0, I2C bus 1", () => {
    const l = pi();
    expect(l).toMatchObject({ type: "raspberry-pi-5", user: "pi", host: "lidar-scanner", bcm: true });
    expect(l.uarts).toEqual([{ device: "/dev/ttyAMA0", rx: "pin10", tx: "pin8" }]);
    expect(l.i2c).toEqual([{ bus: 1, controller: "I2C1", sda: "pin3", scl: "pin5" }]);
    // 40 pins less 8 grounds, two 5V, two 3V3 and the two reserved ID pins (GPIO0/1).
    expect(l.pins).toHaveLength(26);
  });

  it("Pi 5: each of UART2–4 with a wire on it is a port of its own, in device order; unwired ones are not there (R163)", () => {
    const d = pi5Humanoid();
    expect(labBoard(d, boardOf(d, "raspberry-pi-5"))!.uarts).toEqual([
      { device: "/dev/ttyAMA0", rx: "pin10", tx: "pin8" },
      { device: "/dev/ttyAMA2", rx: "pin29", tx: "pin7" },
      { device: "/dev/ttyAMA3", rx: "pin21", tx: "pin24" },
      { device: "/dev/ttyAMA4", rx: "pin33", tx: "pin32" },
    ]);
  });

  it("RDK X5: sunrise@ubuntu, UART1 on pins 8/10 as /dev/ttyS1, I2C0 and I2C5", () => {
    const l = x5();
    expect(l).toMatchObject({ type: "rdk-x5", user: "sunrise", host: "ubuntu", bcm: false });
    expect(l.uarts).toEqual([{ device: "/dev/ttyS1", rx: "pin10", tx: "pin8" }]);
    expect(l.i2c.map((x) => [x.bus, x.controller, x.sda, x.scl])).toEqual([
      [0, "I2C0", "pin27", "pin28"],
      [5, "I2C5", "pin3", "pin5"],
    ]);
    expect(l.pins.every((p) => p.bcm === null)).toBe(true);
  });

  it("the other RDK boards: their UART names, and the S100's 40PIN lever picks I2C5 or UART2", () => {
    const names: Record<string, string> = { "rdk-x3": "/dev/ttyS3", "rdk-x3-module": "/dev/ttyS3", "rdk-s100": "/dev/ttyS2" };
    for (const [type, dev] of Object.entries(names)) {
      const b = builder();
      const id = b.add(type, type === "rdk-s100" ? { sw: "uart" } : {});
      const l = labBoard(b.design, b.design.parts.find((p) => p.id === id)!)!;
      expect(l.user).toBe("sunrise");
      expect(l.uarts.map((u) => u.device)).toEqual([dev]);
      if (type === "rdk-s100") expect(l.i2c.map((x) => x.bus)).toEqual([4]);
      else expect(l.i2c.map((x) => x.bus)).toEqual([0]);
    }
    const b = builder();
    const id = b.add("rdk-s100");
    const l = labBoard(b.design, b.design.parts.find((p) => p.id === id)!)!;
    expect(l.uarts).toEqual([]); // as shipped the lever is on I2C5
    expect(l.i2c.map((x) => x.bus)).toEqual([4, 5]);
  });

  it("is null for a part that isn't a board", () => {
    const b = builder();
    const id = b.add("hc-sr04");
    expect(labBoard(b.design, b.design.parts.find((p) => p.id === id)!)).toBeNull();
  });

  it("hostnames are the design's slug, never empty", () => {
    expect(hostFor({ ...pi5Lidar(), name: "My Robot!" })).toBe("my-robot");
    expect(hostFor({ ...pi5Lidar(), name: "机器人" })).toBe("vizio-design");
  });
});

describe("headerPin", () => {
  it("Pi 5: board 10 is BCM 15 is pin10, board 8 is BCM 14", () => {
    const l = pi();
    expect(headerPin(l, 10, "board")).toEqual({ id: "pin10", physical: 10, bcm: 15 });
    expect(headerPin(l, 15, "bcm")).toEqual({ id: "pin10", physical: 10, bcm: 15 });
    expect(headerPin(l, 14, "bcm").id).toBe("pin8");
    expect(headerPin(l, 17, "bcm").id).toBe("pin11");
    expect(headerPin(l, 2, "bcm").id).toBe("pin3");
  });

  it("RDK X5: board 8 is pin8; BCM is a ValueError", () => {
    const l = x5();
    expect(headerPin(l, 8, "board")).toEqual({ id: "pin8", physical: 8, bcm: null });
    expect(() => headerPin(l, 8, "bcm")).toThrow(PinError);
    expect(() => headerPin(l, 8, "bcm")).toThrow(/BOARD/);
  });

  it("supplies, grounds, reserved pins and numbers off the header are not channels", () => {
    const l = pi();
    for (const n of [1, 2, 6, 27, 41, 0]) expect(() => headerPin(l, n, "board")).toThrow(PinError);
    for (const n of [0, 1, 28, 99]) expect(() => headerPin(l, n, "bcm")).toThrow(PinError);
    expect(() => headerPin(l, 10.5, "board")).toThrow(PinError);
    expect(() => headerPin(l, "10", "board")).toThrow(PinError);
    expect(() => headerPin(l, 10, "wiringpi")).toThrow(PinError);
  });
});
