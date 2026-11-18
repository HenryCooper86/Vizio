import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import { CATALOG } from "../parts/catalog";
import { DEVICE_FACTORIES } from "./devices";
import { boardsIn, simModel } from "./model";
import type { SimVisual } from "./types";

const model = (d: Design, boardId: string) => simModel(d, runChecks(d), boardId);
const byType = (m: ReturnType<typeof simModel>, type: string) => m.devices.filter((x) => x.part.type === type);

describe("DEVICE_FACTORIES", () => {
  it("is keyed by catalog part types", () => {
    const ids = new Set(CATALOG.map((p) => p.id));
    for (const type of Object.keys(DEVICE_FACTORIES)) expect(ids.has(type)).toBe(true);
  });
});

describe("boardsIn", () => {
  it("lists the parts with a code language, in design order", () => {
    const d = obstacleCar();
    expect(boardsIn(d).map((p) => p.type)).toEqual(["arduino-uno-r3"]);
    const b = builder();
    const esp = b.add("esp32-devkitc");
    b.add("hc-sr04");
    const pico = b.add("pi-pico-2");
    expect(boardsIn(b.design).map((p) => p.id)).toEqual([esp, pico]);
  });
});

describe("simModel on the example car", () => {
  const car = () => {
    const d = obstacleCar();
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
    return { d, uno, m: model(d, uno.id) };
  };

  it("simulates the pack on the Uno's VIN, the HC-SR04, the L298N and both TT motors", () => {
    const { m, uno } = car();
    expect(m.board.id).toBe(uno.id);
    expect(m.language).toBe("arduino");
    expect(m.devices.map((x) => x.part.type)).toEqual(["aa-pack-6", "hc-sr04", "l298n", "tt-gear-motor", "tt-gear-motor"]);
    for (const x of m.devices) {
      expect(x.device).not.toBeNull();
      expect(x.why).toBeNull();
    }
    const sonar = byType(m, "hc-sr04")[0];
    expect(sonar.pins.map((p) => [p.boardPin.boardPin, p.devicePin]).sort()).toEqual([
      ["d11", "trig"],
      ["d12", "echo"],
    ]);
    expect(byType(m, "tt-gear-motor")[0].pins).toEqual([]);
  });

  it("pulseIn after a trigger: 2436 µs at the default 42 cm", () => {
    const { m } = car();
    expect(m.pulseIn("d12")).toBe(0);
    m.write("d11", { kind: "level", level: 1 });
    m.tick(1);
    m.write("d11", { kind: "level", level: 0 });
    expect(m.pulseIn("d12")).toBe(2436);
    expect(m.pulseIn("d12")).toBe(0);
    m.write("d11", { kind: "level", level: 1 });
    m.write("d11", { kind: "level", level: 0 });
    expect(m.pulseIn("d12", 1000)).toBe(0); // past the timeout
    expect(m.visuals().get(sonar(m))).toEqual({ kind: "sonar", pinging: true, distanceCm: 42 });
  });
  const sonar = (m: ReturnType<typeof simModel>) => byType(m, "hc-sr04")[0].part.id;

  it("IN1–IN4 turn the motors", () => {
    const { m } = car();
    const [left, right] = byType(m, "tt-gear-motor").map((x) => x.part.id);
    const driver = byType(m, "l298n")[0].part.id;
    expect(m.visuals().get(left)).toEqual({ kind: "motor", speed: 0 });
    m.write("d4", { kind: "level", level: 1 });
    m.write("d5", { kind: "level", level: 0 });
    m.write("d6", { kind: "level", level: 0 });
    m.write("d7", { kind: "level", level: 1 });
    const v = m.visuals();
    expect(v.get(left)).toEqual({ kind: "motor", speed: 1 });
    expect(v.get(right)).toEqual({ kind: "motor", speed: -1 });
    expect(v.get(driver)).toMatchObject({ kind: "driver", channels: [1, -1] });
    expect(m.visuals().get(left)).not.toBe(v.get(left));
  });

  it("reads: Echo idles low; a pin with nothing on it reads its pull", () => {
    const { m } = car();
    expect(m.read("d12", "up")).toBe(0);
    expect(m.read("d2", "up")).toBe(1);
    expect(m.read("d2", "down")).toBe(0);
    expect(m.read("d2", null)).toBe(0);
    expect(m.deviceOn("d12")?.pin).toBe("echo");
    expect(m.deviceOn("d2")).toBeNull();
  });

  it("tick advances the clock", () => {
    const { m } = car();
    expect(m.now()).toBe(0);
    m.tick(16);
    m.tick(16);
    expect(m.now()).toBe(32);
  });
});

describe("simModel reads", () => {
  it("a button to GND reads 1 with a pull-up, 0 while held", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [uno, "d2"]);
    b.wire([btn, "p3"], [uno, "gnd1"]);
    const m = model(b.design, uno);
    const dev = m.devices.find((x) => x.part.id === btn)!.device!;
    expect(m.read("d2", "up")).toBe(1);
    dev.setScene("pressed", true);
    expect(m.read("d2", "up")).toBe(0);
    expect(m.visuals().get(btn)).toEqual({ kind: "button", pressed: true });
  });

  it("a button to a supply reads 0 with a pull-down, 1 while held (an ESP32 pin, which has one)", () => {
    // On an Uno the same wiring gets rule 8's pull-down note, so the button is not ready there.
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: true });
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [esp, "gpio4"]);
    b.wire([btn, "p4"], [esp, "3v3"]);
    const m = model(b.design, esp);
    expect(m.devices.find((x) => x.part.id === btn)!.device).not.toBeNull();
    expect(m.read("gpio4", "down")).toBe(0);
    m.devices.find((x) => x.part.id === btn)!.device!.setScene("pressed", true);
    expect(m.read("gpio4", "down")).toBe(1);
  });

  it("a part a to-finish note names is not simulated, and the note is why", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [uno, "d2"]);
    b.wire([btn, "p4"], [uno, "5v"]);
    const m = model(b.design, uno);
    const d = m.devices.find((x) => x.part.id === btn)!;
    expect(d.device).toBeNull();
    expect(d.why?.status).toBe("not-ready");
    expect((d.why as { what: string }).what).toMatch(/floats/);
  });

  it("a relay's COM follows the coil", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const r = b.add("relay-module-5v-1ch");
    b.wire([r, "vcc"], [uno, "5v"]);
    b.wire([r, "gnd"], [uno, "gnd1"]);
    b.wire([r, "in"], [uno, "d7"]);
    b.wire([r, "com"], [uno, "d8"]);
    b.wire([r, "nc"], [uno, "gnd2"]);
    b.wire([r, "no"], [uno, "3v3"]);
    const m = model(b.design, uno);
    expect(m.read("d8", null)).toBe(0); // at rest COM–NC, on GND
    m.write("d7", { kind: "level", level: 0 }); // active LOW
    expect(m.read("d8", null)).toBe(1); // COM–NO, on 3.3V
    expect(m.visuals().get(r)).toEqual({ kind: "relay", on: true });
  });

  it("a TCRT5000's AO reads its VCC's catalog voltage over dark", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const s = b.add("tcrt5000");
    b.wire([s, "vcc"], [uno, "5v"]);
    b.wire([s, "gnd"], [uno, "gnd1"]);
    b.wire([s, "do"], [uno, "d3"]);
    b.wire([s, "ao"], [uno, "a0"]);
    const m = model(b.design, uno);
    expect(m.readAnalog("a0")).toBe(0);
    expect(m.read("d3", null)).toBe(0);
    m.devices.find((x) => x.part.id === s)!.device!.setScene("dark", true);
    expect(m.readAnalog("a0")).toBe(5);
    expect(m.read("d3", null)).toBe(1);
    expect(m.readAnalog("d2")).toBe(0);
  });
});

describe("simModel: why a part isn't simulated", () => {
  it("a part with a warning is not-ready with that warning's what", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const s = b.add("hc-sr04");
    b.wire([s, "vcc"], [uno, "5v"]);
    b.wire([s, "gnd"], [uno, "gnd1"]);
    b.wire([s, "trig"], [uno, "d11"]);
    const warnings = runChecks(b.design);
    const w = warnings.find((x) => x.parts.includes(s))!;
    const m = simModel(b.design, warnings, uno);
    expect(m.devices).toHaveLength(1);
    expect(m.devices[0].device).toBeNull();
    expect(m.devices[0].why).toEqual({ status: "not-ready", what: w.what });
    // Nothing simulated: the pin reads its pull, and pulseIn gives 0.
    m.write("d11", { kind: "level", level: 1 });
    m.write("d11", { kind: "level", level: 0 });
    expect(m.pulseIn("d11")).toBe(0);
    // No device's visual: only the board's own pins (R165), D11 last driven low.
    expect([...m.visuals().keys()]).toEqual([uno]);
    expect(m.visuals().get(uno)).toEqual({ kind: "board", pins: { d11: { kind: "out", level: 0 } } });
  });

  it("gives the board's pin states: driven, PWM, a device's level, analog volts, a bus line and a floating input (R165)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const led = b.add("led-5mm");
    b.wire([led, "anode"], [uno, "d9"]);
    b.wire([led, "cathode"], [uno, "gnd1"]);
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [uno, "d2"]);
    b.wire([btn, "p3"], [uno, "gnd2"]);
    const pot = b.add("potentiometer-10k");
    b.wire([pot, "vcc"], [uno, "5v"]);
    b.wire([pot, "gnd"], [uno, "gnd3"]);
    b.wire([pot, "wiper"], [uno, "a0"]);
    const m = simModel(b.design, runChecks(b.design), uno);
    m.write("d9", { kind: "pwm", freqHz: 490, duty: 0.25 });
    m.write("d13", { kind: "level", level: 1 });
    const pins = (m.visuals().get(uno) as Extract<SimVisual, { kind: "board" }>).pins;
    expect(pins.d9).toEqual({ kind: "pwm", duty: 0.25, hz: 490 });
    expect(pins.d13).toEqual({ kind: "out", level: 1 }); // not wired: listed because the code drove it (the Uno's L LED)
    expect(pins.a0.kind).toBe("analog");
    // A button to GND: the setup gives D2 its pull-up, so it reads high while the button is up (R166).
    expect(pins.d2).toEqual({ kind: "in", level: 1 });
    m.write("d9", { kind: "float" });
    expect((m.visuals().get(uno) as Extract<SimVisual, { kind: "board" }>).pins.d9).toEqual({ kind: "in", level: null });
  });

  it("a motor on an unpowered driver is unpowered", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const h = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    for (const [pin, io] of [
      ["in1", "d4"],
      ["in2", "d5"],
      ["in3", "d6"],
      ["in4", "d7"],
    ])
      b.wire([h, pin], [uno, io]);
    b.wire([h, "gnd"], [uno, "gnd1"]);
    b.wire([h, "out1"], [motor, "m1"]);
    b.wire([h, "out2"], [motor, "m2"]);
    const m = model(b.design, uno);
    expect(m.devices.find((x) => x.part.id === h)!.why?.status).toBe("not-ready");
    expect(m.devices.find((x) => x.part.id === motor)!.why).toEqual({ status: "unpowered" });
  });

  it("an unpowered design: parts with no warning naming them are unpowered", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const s = b.add("hc-sr04");
    b.wire([s, "vcc"], [uno, "5v"]);
    b.wire([s, "gnd"], [uno, "gnd1"]);
    b.wire([s, "trig"], [uno, "d11"]);
    b.wire([s, "echo"], [uno, "d12"]);
    // The checks name the sensor ("has no power"); without those words, the
    // model still knows it isn't live.
    const named = model(b.design, uno).devices[0].why;
    expect(named?.status).toBe("not-ready");
    expect(simModel(b.design, [], uno).devices[0].why).toEqual({ status: "unpowered" });
  });

  it("a ready HC-05 is simulated, and its pins reach the two-way serial lookups", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const h = b.add("hc05-bluetooth");
    b.wire([h, "vcc"], [esp, "5v"]);
    b.wire([h, "gnd"], [esp, "gnd1"]);
    b.wire([h, "txd"], [esp, "gpio16"]);
    b.wire([h, "rxd"], [esp, "gpio17"]);
    expect(runChecks(b.design)).toEqual([]);
    const m = model(b.design, esp);
    expect(m.devices.map((x) => x.why)).toEqual([null]);
    expect(m.uartInto("gpio16")).toBeNull(); // not a one-way record sender
    expect(m.serialInto("gpio16")?.type).toBe("hc05-bluetooth"); // its TXD feeds the board's RX
    expect(m.serialFrom("gpio17")?.type).toBe("hc05-bluetooth"); // the board's TX feeds its RXD
    expect(m.serialInto("gpio17")).toBeNull();
    expect(m.serialFrom("gpio16")).toBeNull();
  });

  it("a camera on a cable is simulated: a device with no pins, a frame and knobs", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    b.cable([pi, "cam0"], [cam, "cam"]);
    const m = model(b.design, pi);
    const sd = m.devices.find((x) => x.part.id === cam)!;
    expect(sd.pins).toEqual([]);
    // Ready or not, it is never "via-cable" any more: the reason is a warning or nothing.
    expect(sd.why === null || sd.why.status === "not-ready" || sd.why.status === "unpowered").toBe(true);
    if (!sd.why) {
      expect(sd.device!.frame!(0)).toMatchObject({ distanceCm: null, counter: 0 });
      expect(sd.device!.scene.map((k) => k.id)).toEqual(["light"]);
    }
  });

  // A 5 V HC-SR04 on a Pico 2: Trig straight from GP16 (TTL takes 3.3 V), Echo
  // through a BSS138 channel (HV1 → LV1 → GP17). Rulings R117.
  const shifted = (wireHv = true) => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const sonar = b.add("hc-sr04");
    const shifter = b.add("level-shifter-bss138");
    b.wire([sonar, "vcc"], [pico, "pin40"]); // VBUS
    b.wire([sonar, "gnd"], [pico, "pin38"]);
    b.wire([sonar, "trig"], [pico, "pin21"]); // GP16
    b.wire([sonar, "echo"], [shifter, "hv1"]);
    b.wire([shifter, "lv1"], [pico, "pin22"]); // GP17
    b.wire([shifter, "lv"], [pico, "pin36"]); // 3V3(OUT)
    b.wire([shifter, "gnd1"], [pico, "pin28"]);
    if (wireHv) b.wire([shifter, "hv"], [pico, "pin40"]);
    return { d: b.design, pico, sonar, shifter };
  };

  it("sees through a ready level shifter: the sonar behind it is simulated and its Echo reaches GP17", () => {
    const { d, pico, sonar, shifter } = shifted();
    expect(runChecks(d).filter((w) => w.severity === "problem")).toEqual([]);
    const m = model(d, pico);
    const s = m.devices.find((x) => x.part.id === sonar)!;
    expect(s.device).not.toBeNull();
    expect(s.pins.map((p) => [p.boardPin.boardPin, p.devicePin, p.through ?? null])).toEqual([
      ["pin21", "trig", null],
      ["pin22", "echo", shifter],
    ]);
    expect(m.devices.find((x) => x.part.id === shifter)!.device).not.toBeNull();
    m.write("pin21", { kind: "level", level: 1 });
    m.write("pin21", { kind: "level", level: 0 });
    expect(m.pulseIn("pin22")).toBe(2436);
  });

  it("a shifter that isn't ready blocks its far side: the sonar says so with the shifter's todo", () => {
    const { d, pico, sonar, shifter } = shifted(false);
    const m = model(d, pico);
    const s = m.devices.find((x) => x.part.id === sonar)!;
    expect(s.device).toBeNull();
    expect(s.why?.status).toBe("via-shifter");
    expect((s.why as { shifter: string }).shifter).toBe(shifter);
    expect((s.why as { what: string }).what).toMatch(/still needs: HV/);
    expect(m.pulseIn("pin22")).toBe(0);
  });

  it("a part on another board's pins is not listed", () => {
    const b = builder();
    const a = b.add("arduino-uno-r3", { usb: true });
    const other = b.add("arduino-uno-r3", { usb: true });
    const s = b.add("hc-sr04");
    b.wire([s, "vcc"], [other, "5v"]);
    b.wire([s, "gnd"], [other, "gnd1"]);
    b.wire([s, "trig"], [other, "d11"]);
    b.wire([s, "echo"], [other, "d12"]);
    expect(model(b.design, a).devices).toEqual([]);
    expect(model(b.design, other).devices.map((x) => x.part.id)).toEqual([s]);
  });

  it("throws for a part that isn't a board", () => {
    const b = builder();
    const s = b.add("hc-sr04");
    expect(() => model(b.design, s)).toThrow();
    expect(() => model(b.design, "nope")).toThrow();
  });
});

describe("simModel buses", () => {
  it("i2cScan on a Pico 2 with an SSD1306 and an MPU-6050", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const imu = b.add("mpu6050-gy521");
    const oled = b.add("ssd1306-oled-i2c");
    b.wire([oled, "vcc"], [pico, "pin36"]);
    b.wire([oled, "gnd"], [pico, "pin3"]);
    b.wire([imu, "vcc"], [pico, "pin36"]);
    b.wire([imu, "gnd"], [pico, "pin8"]);
    b.wire([oled, "sda"], [pico, "pin6"]); // GP4
    b.wire([oled, "scl"], [pico, "pin7"]); // GP5
    b.wire([imu, "sda"], [oled, "sda"]);
    b.wire([imu, "scl"], [oled, "scl"]);
    const m = model(b.design, pico);
    expect(m.language).toBe("micropython");
    expect(m.i2cScan()).toEqual([0x3c, 0x68]);
    const dev = m.i2cDevice(0x68)!;
    expect(dev.type).toBe("mpu6050-gy521");
    expect(dev.i2c!.read(1, 0x75, m.now())).toEqual([0x68]);
    expect(m.i2cDevice(0x3c)!.type).toBe("ssd1306-oled-i2c");
    expect(m.i2cDevice(0x50)).toBeNull();
    m.i2cDevice(0x3c)!.showText!(["Hi"]);
    expect(m.visuals().get(oled)).toEqual({ kind: "oled", lines: ["Hi"] });
    expect(m.visuals().get(imu)).toEqual({ kind: "imu", pitch: 0, roll: 0 });
  });

  it("uartInto finds an LD19 on a Pi 5's RX pin, and the lidar sweeps", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const l = b.add("ld19-lidar");
    b.wire([l, "p5v"], [pi, "pin2"]);
    b.wire([l, "gnd"], [pi, "pin6"]);
    b.wire([l, "pwm"], [pi, "pin9"]); // GND
    b.wire([l, "tx"], [pi, "pin10"]); // GPIO15, RXD
    const m = model(b.design, pi);
    expect(m.language).toBe("gpiozero");
    const dev = m.uartInto("pin10")!;
    expect(dev.type).toBe("ld19-lidar");
    expect(dev.uart!.records(2, m.now()).map((r) => r.angle)).toEqual([0, 1]);
    expect(m.uartInto("pin8")).toBeNull();
    m.tick(25);
    expect(m.visuals().get(l)).toEqual({ kind: "lidar", sweeping: true, angle: 90 });
  });

  it("the same design gives the same readings", () => {
    const d = obstacleCar();
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!.id;
    const read = () => {
      const m = model(d, uno);
      const sensor = m.devices.find((x) => x.part.type === "hc-sr04")!.device!;
      sensor.setScene("distance", 42.4);
      return [0, 1, 2, 3, 4, 5].map(() => {
        m.write("d11", { kind: "level", level: 1 });
        m.write("d11", { kind: "level", level: 0 });
        return m.pulseIn("d12");
      });
    };
    expect(read()).toEqual(read());
  });
});


describe("simModel on the RDK X5 vision example (cables, power, the bus servo)", () => {
  const vision = () => {
    const d = rdkX5Vision();
    const x5 = d.parts.find((p) => p.type === "rdk-x5")!;
    return { d, x5, m: model(d, x5.id) };
  };
  const dev = (m: ReturnType<typeof simModel>, type: string) => m.devices.find((x) => x.part.type === type)!;

  it("lists the camera, both power parts, the adapter and the servo, every one simulated", () => {
    const { m } = vision();
    expect(m.devices.map((x) => x.part.type).sort()).toEqual(
      ["bus-servo-adapter", "lipo-2s", "rdk-x5-camera-rs800w", "rdk-x5-power-adapter", "sts3215"].sort(),
    );
    for (const x of m.devices) expect([x.part.type, x.why]).toEqual([x.part.type, null]);
    expect(dev(m, "rdk-x5-camera-rs800w").pins).toEqual([]);
  });

  it("the TX and RX pins reach the adapter, and bytes round-trip to the servo", () => {
    const { m } = vision();
    expect(m.serialFrom("pin8")?.type).toBe("bus-servo-adapter");
    expect(m.serialInto("pin10")?.type).toBe("bus-servo-adapter");
    const bus = m.serialFrom("pin8")!.serial!;
    expect(bus.baud).toBe(1_000_000);
    bus.receive([0xff, 0xff, 0x01, 0x02, 0x01, 0xfb], m.now()); // PING id 1
    expect(m.serialInto("pin10")!.serial!.transmit(16, m.now())).toEqual([0xff, 0xff, 0x01, 0x02, 0x00, 0xfc]);
    const servo = dev(m, "sts3215").part.id;
    expect(m.visuals().get(servo)).toEqual({ kind: "busServo", angle: 180, id: 1 });
  });

  it("the battery reports its curve and the budget's load; the adapter has no visual of its own", () => {
    const { m } = vision();
    const lipo = dev(m, "lipo-2s");
    const v = m.visuals().get(lipo.part.id);
    expect(v).toMatchObject({ kind: "power", volts: 8.4, charge: 100 });
    lipo.device!.setScene("charge", 0);
    expect(m.visuals().get(lipo.part.id)).toMatchObject({ volts: 6.6, charge: 0 });
    // The pack feeds the servo: the budget's typical load on it is the servo's 180 mA.
    expect((m.visuals().get(lipo.part.id) as { amps: number }).amps).toBe(0.18);
    expect(m.visuals().get(dev(m, "bus-servo-adapter").part.id)).toEqual({ kind: "none" });
  });

  it("the adapter with its jumper on B is usb-only, and so is its servo, with no device", () => {
    const { d, x5 } = vision();
    const adapter = d.parts.find((p) => p.type === "bus-servo-adapter")!;
    adapter.settings = { ...adapter.settings, jumper: "b" };
    const m = model(d, x5.id);
    expect(m.devices.find((x) => x.part.id === adapter.id)?.why).toEqual({ status: "usb-only" });
    const servos = m.devices.filter((x) => x.part.type === "sts3215");
    expect(servos).toHaveLength(1);
    expect(servos[0].why).toEqual({ status: "usb-only" });
    expect(servos[0].device).toBeNull();
    expect(m.serialFrom("pin8")).toBeNull();
  });

  it("two servos on a jumper-B adapter are listed usb-only, three entries with the adapter", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const bus = b.add("bus-servo-adapter", { jumper: "b" });
    const s1 = b.add("sts3215", { id: 1 });
    const s2 = b.add("sts3215", { id: 2 });
    b.wire([pico, "pin1"], [bus, "tx"]);
    b.wire([pico, "pin2"], [bus, "rx"]);
    b.wire([pico, "pin3"], [bus, "gnd"]);
    b.cable([bus, "servo1"], [s1, "bus1"]);
    b.cable([bus, "servo2"], [s2, "bus1"]);
    const m = model(b.design, pico);
    const usb = m.devices.filter((x) => x.why?.status === "usb-only");
    expect(usb.map((x) => x.part.id).sort()).toEqual([bus, s1, s2].sort());
    expect(usb.every((x) => x.device === null)).toBe(true);
  });
});

describe("2026-11-11 audit: the board clock", () => {
  it("only runs forward, and one tick is a day at most", () => {
    const d = obstacleCar();
    const m = model(d, boardsIn(d)[0].id);
    m.tick(250);
    expect(m.now()).toBe(250);
    m.tick(-5000);
    m.tick(NaN);
    m.tick(0);
    expect(m.now()).toBe(250);
    m.tick(1e12);
    expect(m.now()).toBe(250 + 86_400_000);
  });
});
