import { I2C_SETTING } from "./i2c";
import { serialPortOf, serialPortPin, serialPortPins } from "./serialPorts";
import { sourceVolts } from "../checks/rules/shared";
import { CATALOG, getPart, searchParts } from "./catalog";
import { CELL_SETTING, packBudget, packVolts } from "./defs/aa-cells";
import {
  CABLE_TYPES,
  PORT_TYPE_LABEL,
  cableTypeFor,
  type PortType,
} from "./ports";
import { SEARCH_SHOP, USD_TO_CNY, isShopUrl } from "./shops";
import {
  defaultSettings,
  resolvePins,
  type Capability,
  type Figure,
  type PartDef,
  type PinDef,
  type SettingValues,
} from "./types";

// Every settings combination worth checking: booleans both ways, each choice
// option, numbers at their default.
function settingsCombos(part: PartDef): SettingValues[] {
  let combos: SettingValues[] = [{}];
  for (const s of part.settings ?? []) {
    const values: (boolean | number | string)[] =
      s.type === "boolean"
        ? [true, false]
        : s.type === "choice"
          ? s.options.map((o) => o.value)
          : [s.default];
    combos = combos.flatMap((c) => values.map((v) => ({ ...c, [s.id]: v })));
  }
  return combos;
}

function isFigure(v: unknown): v is Figure {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as Figure).value === "number"
  );
}

function figures(pin: PinDef): [string, Figure][] {
  return Object.entries(pin).filter((e): e is [string, Figure] =>
    isFigure(e[1]),
  );
}

function eachResolved(
  fn: (part: PartDef, pins: PinDef[], s: SettingValues) => void,
) {
  for (const part of CATALOG) {
    for (const s of settingsCombos(part)) fn(part, resolvePins(part, s), s);
  }
}

function pinOf(
  partId: string,
  pinId: string,
  settings: SettingValues = {},
): PinDef {
  const part = getPart(partId);
  if (!part) throw new Error(`no part ${partId}`);
  const pin = resolvePins(part, settings).find((p) => p.id === pinId);
  if (!pin) throw new Error(`no ${partId} pin ${pinId}`);
  return pin;
}

function pinsOf(partId: string, settings: SettingValues = {}): PinDef[] {
  const part = getPart(partId);
  if (!part) throw new Error(`no part ${partId}`);
  return resolvePins(part, settings);
}

function unoPin(id: string, settings: SettingValues = {}): PinDef {
  return pinOf("arduino-uno-r3", id, settings);
}

/** A figure's value and estimate flag, for comparing in one go. */
function fig(f: Figure | undefined) {
  return f && { value: f.value, estimate: f.estimate ?? false };
}

function logicVolts(pin: PinDef): number | undefined {
  return pin.logic && "value" in pin.logic ? pin.logic.value : undefined;
}

function follows(pin: PinDef): string | undefined {
  return pin.logic && "followsPin" in pin.logic
    ? pin.logic.followsPin
    : undefined;
}

function sameTie(partId: string, ids: string[]): boolean {
  const part = getPart(partId)!;
  return (part.ties ?? []).some((tie) => ids.every((id) => tie.includes(id)));
}

describe("part catalog", () => {
  it("every part has unique id and unique pin ids", () => {
    const ids = CATALOG.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    eachResolved((part, pins, s) => {
      const pinIds = pins.map((p) => p.id);
      expect(new Set(pinIds).size, `${part.id} ${JSON.stringify(s)}`).toBe(
        pinIds.length,
      );
    });
  });

  it("pin ids are identical across settings", () => {
    for (const part of CATALOG) {
      const base = resolvePins(part, defaultSettings(part)).map((p) => p.id);
      for (const s of settingsCombos(part)) {
        expect(
          resolvePins(part, s).map((p) => p.id),
          `${part.id} ${JSON.stringify(s)}`,
        ).toEqual(base);
      }
    }
  });

  it("every figure has an http(s) source listed in part.sources", () => {
    for (const part of CATALOG) {
      for (const url of part.sources) expect(url).toMatch(/^https?:\/\//);
    }
    eachResolved((part, pins) => {
      for (const pin of pins) {
        for (const [field, fig] of figures(pin)) {
          const where = `${part.id} ${pin.id}.${field}`;
          expect(fig.source, where).toMatch(/^https?:\/\//);
          expect(part.sources, where).toContain(fig.source);
        }
      }
    });
  });

  it("ties reference existing pins", () => {
    eachResolved((part, pins) => {
      const ids = new Set(pins.map((p) => p.id));
      for (const tie of part.ties ?? []) {
        for (const id of tie)
          expect(ids.has(id), `${part.id} tie ${id}`).toBe(true);
      }
    });
  });

  it("followsPin references an existing pin", () => {
    eachResolved((part, pins) => {
      const ids = new Set(pins.map((p) => p.id));
      for (const pin of pins) {
        if (pin.logic && "followsPin" in pin.logic) {
          expect(
            ids.has(pin.logic.followsPin),
            `${part.id} ${pin.id} follows ${pin.logic.followsPin}`,
          ).toBe(true);
        }
      }
    });
  });

  it("every power source pin has volts and a current budget", () => {
    eachResolved((part, pins, s) => {
      for (const pin of pins) {
        if (pin.kind !== "power-out" && pin.kind !== "power-rail") continue;
        const where = `${part.id} ${pin.id} ${JSON.stringify(s)}`;
        expect(pin.volts, where).toBeDefined();
        expect(pin.maxCurrentMa, where).toBeDefined();
        expect(pin.maxCurrentMa!.value, where).toBeGreaterThan(0);
      }
    });
  });

  // T5: a socket with its own limit says what kind it is and what plugs in,
  // for the per-socket warning's copy, rather than the copy guessing it.
  it("every socket with a per-socket limit names its kind and what it takes", () => {
    let found = 0;
    eachResolved((part, pins) => {
      for (const pin of pins) {
        if (!pin.lineMaxMa || !pin.port) continue;
        const port = part.ports?.find((q) => q.id === pin.port!.id);
        expect(port?.socketNoun, `${part.id} ${pin.id}`).toBeDefined();
        found++;
      }
    });
    expect(found).toBeGreaterThan(0);
    expect(getPart("rdk-s100-camera-board")?.ports?.find((q) => q.id === "gmsl1")?.socketNoun).toEqual({
      kind: "GMSL",
      takes: "camera",
    });
  });

  it("contains every part", () => {
    expect(CATALOG.map((p) => p.id).sort()).toEqual(
      [
        "arduino-uno-r3",
        "esp32-devkitc",
        "raspberry-pi-5",
        "arduino-mega-2560-r3",
        "raspberry-pi-4",
        "pi-pico-w",
        "esp32-c3-devkitm-1",
        "tt-gear-motor",
        "sg90",
        "mg996r",
        "l298n",
        "tb6612fng",
        "hc-sr04",
        "tcrt5000",
        "mpu6050-gy521",
        "bno085",
        "bme280",
        "bh1750",
        "max17048-fuel-gauge",
        "vl53l0x",
        "pir-hc-sr501",
        "dht22",
        "gps-neo6m",
        "joystick-ky023",
        "potentiometer-10k",
        "rotary-encoder-ky040",
        "aa-pack-4",
        "aa-pack-6",
        "lipo-1s",
        "lipo-2s",
        "lm2596",
        "tp4056-module",
        "mt3608",
        "pololu-s9v11f5",
        "pololu-s9v11f3s5",
        "husb238-pd",
        "neopixel-ring-16",
        "level-shifter-bss138",
        "pi-camera-module-3",
        "rdk-x5",
        "rdk-x3",
        "rdk-x3-module",
        "rdk-s100",
        "rdk-x5-camera-rs800w",
        "rdk-x3-camera-rs400w",
        "rdk-x3-camera-rs800w",
        "rdk-stereo-camera",
        "rdk-x3-camera-adapter",
        "rdk-x5-power-adapter",
        "rdk-x5-poe-module",
        "dc-power-supply-12v",
        "power-supply-12v-5a",
        "rdk-s100-camera-board",
        "yahboom-imx219-camera",
        "arducam-mini-2mp-plus",
        "realsense-d457",
        "ld19-lidar",
        "sts3215",
        "bus-servo-adapter",
        "pi-pico-2",
        "push-button-6mm",
        "limit-switch",
        "ssd1306-oled-i2c",
        "ssd1306-oled-128x32-i2c",
        "sh1106-oled-i2c",
        "waveshare-oled-049-i2c",
        "lcd-1602-i2c",
        "ds3231",
        "max7219-matrix",
        "max7219-digits",
        "tm1637-display",
        "ht16k33-alphanumeric",
        "epaper-2in13-v4",
        "micro-oled-hdmi-kit",
        "st7735r-tft-128x160",
        "st7789-tft-240x240",
        "gc9a01-tft-round",
        "ili9341-tft-touch",
        "ssd1351-oled-128x128",
        "ssd1331-oled-96x64",
        "sharp-memory-lcd-144x168",
        "hc05-bluetooth",
        "nrf24l01",
        "relay-module-5v-1ch",
        "ws2812b-strip",
        "led-5mm",
        "buzzer-ky006",
        "a4988",
        "pca9685",
        "drv8833",
        "n20-encoder-motor",
        "nema17-stepper",
        "esp32-s3-devkitc-1",
        "arduino-nano",
        "mg90s",
        "drv8825",
        "ir-obstacle-ky032",
        "photoresistor-ky018",
        "soil-moisture-capacitive",
        "battery-9v",
        "lipo-3s",
      ].sort(),
    );
  });

  it("every io pin has logic and tolerant5V defined", () => {
    eachResolved((part, pins) => {
      for (const pin of pins.filter((p) => p.kind === "io")) {
        expect(pin.logic, `${part.id} ${pin.id}`).toBeDefined();
        expect(pin.tolerant5V, `${part.id} ${pin.id}`).toBeDefined();
      }
    });
  });

  it("uno facts", () => {
    const uno = getPart("arduino-uno-r3")!;
    expect(uno).toBeDefined();
    expect(uno.category).toBe("Boards");

    const pins = resolvePins(uno, {});
    const byCap = (cap: Capability) =>
      pins
        .filter((p) => p.caps?.includes(cap))
        .map((p) => p.label)
        .sort();
    expect(byCap("pwm")).toEqual(["D10", "D11", "D3", "D5", "D6", "D9"]);
    expect(byCap("i2c-sda")).toEqual(["A4"]);
    expect(byCap("i2c-scl")).toEqual(["A5"]);
    expect(byCap("uart-rx")).toEqual(["D0"]);
    expect(byCap("uart-tx")).toEqual(["D1"]);

    const io = pins.filter((p) => p.kind === "io");
    expect(io.map((p) => p.id).sort()).toEqual(
      [
        ...Array.from({ length: 14 }, (_, i) => `d${i}`),
        ...Array.from({ length: 6 }, (_, i) => `a${i}`),
      ].sort(),
    );
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(true);
      expect(p.logic && "value" in p.logic && p.logic.value, p.id).toBe(5);
    }

    expect(unoPin("vin").kind).toBe("power-in");
    expect(unoPin("vin").powersPart).toBe(true);
    expect(unoPin("5v").kind).toBe("power-rail");
    expect(unoPin("3v3").kind).toBe("power-out");
    for (const id of ["reset", "aref", "ioref"])
      expect(unoPin(id).kind).toBe("reserved");

    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds.sort()).toEqual(["gnd1", "gnd2", "gnd3"]);
    expect(uno.ties?.some((tie) => grounds.every((g) => tie.includes(g)))).toBe(
      true,
    );

    expect(uno.poweredBySetting).toBe("usb");
    expect(defaultSettings(uno).usb).toBe(true);

    // The figures the warning rules read. A wrong value should fail here.
    for (const p of io) {
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 20, estimate: false });
    }
    expect(fig(unoPin("3v3").volts)).toEqual({ value: 3.3, estimate: false });
    expect(fig(unoPin("3v3").maxCurrentMa)).toEqual({
      value: 50,
      estimate: false,
    });
    expect(fig(unoPin("vin").minInVolts)).toEqual({
      value: 7,
      estimate: false,
    });
    expect(fig(unoPin("vin").maxInVolts)).toEqual({
      value: 12,
      estimate: false,
    });
    expect(fig(unoPin("5v").volts)).toEqual({ value: 5, estimate: false });
    expect(fig(unoPin("5v", { usb: true }).maxCurrentMa)).toEqual({
      value: 400,
      estimate: true,
    });
    expect(fig(unoPin("5v", { usb: false }).maxCurrentMa)).toEqual({
      value: 120,
      estimate: true,
    });
  });

  it("uno 5V budget depends on how the board is powered", () => {
    const usb = unoPin("5v", { usb: true }).maxCurrentMa!;
    const vin = unoPin("5v", { usb: false }).maxCurrentMa!;
    expect(usb.value).toBeGreaterThan(0);
    expect(vin.value).toBeGreaterThan(0);
    expect(usb.value).not.toBe(vin.value);
    expect(unoPin("5v").maxCurrentMa).toEqual(usb); // resolvePins fills defaults
  });
});

describe("board facts", () => {
  it("esp32 devkitc", () => {
    const esp = getPart("esp32-devkitc")!;
    expect(esp).toBeDefined();
    expect(esp.category).toBe("Boards");
    expect(esp.poweredBySetting).toBe("usb");
    expect(defaultSettings(esp).usb).toBe(true);

    const pins = pinsOf("esp32-devkitc");
    const io = pins.filter((p) => p.kind === "io");
    // The 26 GPIOs on the DevKitC headers that aren't flash pins.
    expect(io.map((p) => p.id).sort()).toEqual(
      [
        0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26,
        27, 32, 33, 34, 35, 36, 39,
      ]
        .map((n) => `gpio${n}`)
        .sort(),
    );
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.maxCurrentMa, p.id).toBeDefined();
    }
    for (const n of [34, 35, 36, 39]) {
      expect(pinOf("esp32-devkitc", `gpio${n}`).caps, `gpio${n}`).not.toContain(
        "out",
      );
    }
    expect(pinOf("esp32-devkitc", "gpio36").label).toBe("SVP (GPIO36)");
    expect(pinOf("esp32-devkitc", "gpio39").label).toBe("SVN (GPIO39)");
    for (const p of io.filter((p) => p.caps?.includes("out"))) {
      expect(p.caps, p.id).toContain("pwm");
    }
    for (let n = 6; n <= 11; n++) {
      expect(pinOf("esp32-devkitc", `gpio${n}`).kind, `gpio${n}`).toBe(
        "reserved",
      );
    }
    expect(pinOf("esp32-devkitc", "en").kind).toBe("reserved");
    expect(pinOf("esp32-devkitc", "gpio21").caps).toContain("i2c-sda");
    expect(pinOf("esp32-devkitc", "gpio22").caps).toContain("i2c-scl");
    expect(pinOf("esp32-devkitc", "gpio1").caps).toContain("uart-tx");
    expect(pinOf("esp32-devkitc", "gpio3").caps).toContain("uart-rx");
    // Serial and SPI route to any GPIO through the GPIO matrix. GPIO34–39
    // are input-only, so they can receive (serial RX, SPI MISO) but not
    // drive. GPIO1/3 are UART0, wired to the USB-UART bridge, so they keep
    // only their fixed direction. Flash pins and EN get nothing (R150).
    for (const p of io) {
      const n = Number(p.id.slice(4));
      expect(p.routable, p.id).toEqual(
        n === 1 || n === 3
          ? undefined
          : n >= 34
            ? ["uart-rx", "spi-miso"]
            : ["uart-tx", "uart-rx", "spi-mosi", "spi-miso", "spi-sck"],
      );
    }
    for (const p of pins.filter((p) => p.kind !== "io")) {
      expect(p.routable, p.id).toBeUndefined();
    }

    for (const id of ["5v", "3v3"]) {
      const rail = pinOf("esp32-devkitc", id);
      expect(rail.kind, id).toBe("power-rail");
      expect(rail.powersPart, id).toBe(true);
      expect(rail.minInVolts, id).toBeDefined();
      expect(rail.maxInVolts, id).toBeDefined();
    }
    expect(fig(pinOf("esp32-devkitc", "5v").volts)?.value).toBe(5);
    expect(fig(pinOf("esp32-devkitc", "3v3").volts)?.value).toBe(3.3);
    expect(
      pinOf("esp32-devkitc", "3v3", { usb: true }).maxCurrentMa,
    ).not.toEqual(pinOf("esp32-devkitc", "3v3", { usb: false }).maxCurrentMa);

    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds.sort()).toEqual(["gnd1", "gnd2", "gnd3"]);
    expect(sameTie("esp32-devkitc", grounds)).toBe(true);
  });

  it("raspberry pi 5", () => {
    const pi = getPart("raspberry-pi-5")!;
    expect(pi).toBeDefined();
    expect(pi.category).toBe("Boards");
    expect(pi.poweredBySetting).toBe("usb");
    expect(defaultSettings(pi).usb).toBe(true);
    expect(pi.settings?.[0].help).toMatch(/USB-C/);

    // The 40-pin header; the ports' lines are checked below.
    const pins = pinsOf("raspberry-pi-5").filter((p) => !p.port);
    expect(pins.map((p) => p.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`),
    );
    for (const p of pins) {
      expect(p.label, p.id).toMatch(new RegExp(`\\(pin ${p.id.slice(3)}\\)$`));
    }
    // Four serial ports on the header (R163): UART0 on GPIO14/15 is the
    // fixed one; RP1's pin table gives UART2 on GPIO4/5, UART3 on GPIO8/9 and
    // UART4 on GPIO12/13 (TX on the first of each pair), which an overlay
    // turns on, so they are routable and stay ordinary pins for suggestions.
    const serial = (key: "caps" | "routable", cap: "uart-tx" | "uart-rx") => pins.filter((p) => p[key]?.includes(cap)).map((p) => p.label);
    expect(serial("caps", "uart-tx")).toEqual(["GPIO14 (pin 8)"]);
    expect(serial("caps", "uart-rx")).toEqual(["GPIO15 (pin 10)"]);
    expect(serial("routable", "uart-tx")).toEqual(["GPIO4 (pin 7)", "GPIO8 (pin 24)", "GPIO12 (pin 32)"]);
    expect(serial("routable", "uart-rx")).toEqual(["GPIO9 (pin 21)", "GPIO5 (pin 29)", "GPIO13 (pin 33)"]);
    expect(pins.filter((p) => p.routable).length).toBe(6);
    // serialPorts.ts names the same pins: each id's label carries the GPIO
    // RP1 gives that port and line, and the pin can carry that line.
    const GPIO: Record<string, number> = { "0tx": 14, "0rx": 15, "2tx": 4, "2rx": 5, "3tx": 8, "3rx": 9, "4tx": 12, "4rx": 13 };
    expect(serialPortPins("raspberry-pi-5")).toHaveLength(8);
    for (const id of serialPortPins("raspberry-pi-5")) {
      const at = serialPortOf("raspberry-pi-5", id)!;
      const pin = pinOf("raspberry-pi-5", id);
      expect(pin.label, id).toMatch(new RegExp(`^GPIO${GPIO[`${at.port}${at.line}`]} `));
      expect([...(pin.caps ?? []), ...(pin.routable ?? [])], id).toContain(`uart-${at.line}`);
      expect(serialPortPin("raspberry-pi-5", at.port, at.line)).toBe(id);
      expect(at.device).toBe(`/dev/ttyAMA${at.port}`);
    }
    expect(serialPortOf("raspberry-pi-5", "pin12")).toBeNull();
    expect(serialPortOf("arduino-uno-r3", "d0")).toBeNull();
    expect(pinOf("raspberry-pi-5", "pin12").label).toBe("GPIO18 (pin 12)");
    expect(pinOf("raspberry-pi-5", "pin2").label).toBe("5V (pin 2)");
    expect(pinOf("raspberry-pi-5", "pin6").label).toBe("GND (pin 6)");

    // GPIO number → pin, read from the labels.
    const gpio = new Map<number, PinDef>();
    for (const p of pins) {
      const m = /^GPIO(\d+) /.exec(p.label);
      if (m) gpio.set(Number(m[1]), p);
    }
    expect([...gpio.keys()].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 28 }, (_, i) => i),
    );
    expect(gpio.get(2)!.caps).toContain("i2c-sda");
    expect(gpio.get(3)!.caps).toContain("i2c-scl");
    expect(gpio.get(14)!.caps).toContain("uart-tx");
    expect(gpio.get(15)!.caps).toContain("uart-rx");
    const pwm = [...gpio.entries()]
      .filter(([, p]) => p.caps?.includes("pwm"))
      .map(([n]) => n)
      .sort((a, b) => a - b);
    expect(pwm).toEqual([12, 13, 18, 19]);
    // GPIO0/1 are the HAT ID EEPROM pins.
    expect(gpio.get(0)!.kind).toBe("reserved");
    expect(gpio.get(1)!.kind).toBe("reserved");

    const io = pins.filter((p) => p.kind === "io");
    expect(io).toHaveLength(26);
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 16, estimate: false });
    }

    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds).toEqual(
      [6, 9, 14, 20, 25, 30, 34, 39].map((n) => `pin${n}`),
    );
    expect(sameTie("raspberry-pi-5", grounds)).toBe(true);

    for (const id of ["pin2", "pin4"]) {
      const p = pinOf("raspberry-pi-5", id);
      expect(p.kind, id).toBe("power-rail");
      expect(p.powersPart, id).toBe(true);
      expect(p.volts?.value, id).toBe(5);
    }
    for (const id of ["pin1", "pin17"]) {
      const p = pinOf("raspberry-pi-5", id);
      expect(p.kind, id).toBe("power-out");
      expect(p.volts?.value, id).toBe(3.3);
    }
    expect(sameTie("raspberry-pi-5", ["pin2", "pin4"])).toBe(true);
    expect(sameTie("raspberry-pi-5", ["pin1", "pin17"])).toBe(true);
  });

  it("raspberry pi 5 has two csi-22 camera ports, a usb-c power port and two micro-HDMI outputs", () => {
    const pi = getPart("raspberry-pi-5")!;
    expect(pi.ports).toEqual([
      { id: "usb", label: "USB-C power", type: "usb-c" },
      { id: "cam0", label: "CAM/DISP 0", type: "csi-22" },
      { id: "cam1", label: "CAM/DISP 1", type: "csi-22" },
      { id: "hdmi0", label: "HDMI0", type: "micro-hdmi", video: "out" },
      { id: "hdmi1", label: "HDMI1", type: "micro-hdmi", video: "out" },
    ]);
    const all = pinsOf("raspberry-pi-5");
    const lines = all.filter((p) => p.port);
    // After the header, so the header pins keep their order.
    expect(all.slice(0, 40).every((p) => !p.port)).toBe(true);
    expect(
      lines.map((p) => [p.id, p.label, p.port!.id, p.port!.line, p.kind]),
    ).toEqual([
      ["usb-vbus", "USB-C VBUS", "usb", "vbus", "power-rail"],
      ["usb-gnd", "USB-C GND", "usb", "gnd", "ground"],
      ["cam0-3v3", "CAM/DISP 0 3V3", "cam0", "3v3", "power-out"],
      ["cam0-gnd", "CAM/DISP 0 GND", "cam0", "gnd", "ground"],
      ["cam1-3v3", "CAM/DISP 1 3V3", "cam1", "3v3", "power-out"],
      ["cam1-gnd", "CAM/DISP 1 GND", "cam1", "gnd", "ground"],
    ]);
    for (const p of lines) {
      expect(p.side, p.id).toBe("bottom");
      expect(p.group, p.id).toBe("port");
    }

    // VBUS is the 5V pins' rail, with the same figures, in both settings.
    for (const usb of [true, false]) {
      const vbus = pinOf("raspberry-pi-5", "usb-vbus", { usb });
      const five = pinOf("raspberry-pi-5", "pin2", { usb });
      for (const f of [
        "volts",
        "maxCurrentMa",
        "minInVolts",
        "maxInVolts",
        "drawMa",
      ] as const)
        expect(vbus[f], f).toEqual(five[f]);
      expect(vbus.powersPart).toBe(true);
    }
    expect(sameTie("raspberry-pi-5", ["pin2", "pin4", "usb-vbus"])).toBe(true);
    expect(
      sameTie("raspberry-pi-5", ["pin6", "usb-gnd", "cam0-gnd", "cam1-gnd"]),
    ).toBe(true);
    // Warnings name a tie by its first pin, so the header pin stays first.
    expect(pi.ties!.map((t) => t[0])).toEqual(["pin6", "pin2", "pin1"]);
    // The camera sockets' 3.3 V is its own supply, not the header's 3V3.
    expect(sameTie("raspberry-pi-5", ["pin1", "cam0-3v3"])).toBe(false);
    expect(sameTie("raspberry-pi-5", ["cam0-3v3", "cam1-3v3"])).toBe(false);
  });

  it("rdk x5", () => {
    const x5 = getPart("rdk-x5")!;
    expect(x5).toBeDefined();
    expect(x5.name).toBe("RDK X5");
    expect(x5.category).toBe("Boards");
    // The price is one RAM size, so the description names it (B36).
    // One method for both RDK boards' own draw (B33/B38): the recommended
    // adapter less the header's 5V budget, which shares the feed's net.
    expect(fig(pinOf("rdk-x5", "usb-vbus").drawMa)).toEqual({
      value: 4500,
      estimate: true,
    });
    expect(x5.description).toMatch(/ The price is the 4GB board\.$/);
    for (const k of ["d-robotics", "rdk", "horizon", "x5", "sunrise"])
      expect(x5.keywords, k).toContain(k);
    expect(x5.poweredBySetting).toBe("usb");
    expect(x5.settings?.map((s) => [s.id, s.label, s.type])).toEqual([
      ["usb", "Powered by USB", "boolean"],
    ]);
    expect(defaultSettings(x5).usb).toBe(true);
    expect(x5.settings?.[0].help).toMatch(/USB-C/);

    // The 40-pin header; the ports' lines are checked below.
    const pins = pinsOf("rdk-x5").filter((p) => !p.port);
    expect(pins.map((p) => p.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`),
    );
    for (const p of pins) {
      const n = Number(p.id.slice(3));
      expect(p.label, p.id).toMatch(new RegExp(`\\(pin ${n}\\)$`));
      expect(p.side, p.id).toBe(n % 2 === 1 ? "left" : "right");
    }
    // The pin names D-Robotics prints (the pinout's "CVM Func" column).
    // prettier-ignore
    expect(pins.map((p) => p.label.replace(/ \(pin \d+\)$/, ""))).toEqual([
      "3V3", "5V",
      "I2C5_SDA", "5V",
      "I2C5_SCL", "GND",
      "I2S1_MCLK", "UART_TXD",
      "GND", "UART_RXD",
      "GPIO17", "I2S1_BCLK",
      "GPIO27", "GND",
      "GPIO22", "GPIO23",
      "3V3", "GPIO24",
      "SPI1_MOSI", "GND",
      "SPI1_MISO", "GPIO25",
      "SPI1_SCLK", "SPI1_CSN1",
      "GND", "SPI1_CSN0",
      "I2C0_SDA", "I2C0_SCL",
      "GPIO5", "GND",
      "GPIO6", "PWM6",
      "PWM7", "GND",
      "I2S1_LRCK", "GPIO16",
      "GPIO26", "I2S1_SDIN",
      "GND", "I2S1_SDOUT",
    ]);

    const withCap = (cap: Capability) =>
      pins
        .filter((p) => p.caps?.includes(cap))
        .map((p) => Number(p.id.slice(3)));
    expect(withCap("i2c-sda")).toEqual([3, 27]);
    expect(withCap("i2c-scl")).toEqual([5, 28]);
    expect(withCap("uart-tx")).toEqual([8]);
    expect(withCap("uart-rx")).toEqual([10]);
    expect(withCap("pwm")).toEqual([18, 29, 31, 32, 33, 37]);

    const io = pins.filter((p) => p.kind === "io");
    expect(io).toHaveLength(28);
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 9.4, estimate: true });
    }

    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds).toEqual(
      [6, 9, 14, 20, 25, 30, 34, 39].map((n) => `pin${n}`),
    );
    expect(sameTie("rdk-x5", grounds)).toBe(true);

    for (const id of ["pin2", "pin4"]) {
      const p = pinOf("rdk-x5", id);
      expect(p.kind, id).toBe("power-rail");
      expect(p.powersPart, id).toBe(true);
      expect(p.volts?.value, id).toBe(5);
    }
    for (const id of ["pin1", "pin17"]) {
      const p = pinOf("rdk-x5", id);
      expect(p.kind, id).toBe("power-out");
      expect(p.volts?.value, id).toBe(3.3);
    }
    expect(sameTie("rdk-x5", ["pin2", "pin4"])).toBe(true);
    expect(sameTie("rdk-x5", ["pin1", "pin17"])).toBe(true);
    expect(sameTie("rdk-x5", ["pin1", "pin2"])).toBe(false);
  });

  it("rdk x5 has two csi-22 camera ports, a usb-c power port, a PoE header and an HDMI output", () => {
    const x5 = getPart("rdk-x5")!;
    expect(x5.ports).toEqual([
      { id: "usb", label: "USB-C power", type: "usb-c" },
      { id: "cam1", label: "CAM1", type: "csi-22" },
      { id: "cam2", label: "CAM2", type: "csi-22" },
      { id: "poe", label: "PoE", type: "poe-header" },
      { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
    ]);
    const all = pinsOf("rdk-x5");
    expect(all.slice(0, 40).every((p) => !p.port)).toBe(true);
    expect(
      all
        .filter((p) => p.port)
        .map((p) => [p.id, p.label, p.port!.id, p.port!.line, p.kind]),
    ).toEqual([
      ["usb-vbus", "USB-C VBUS", "usb", "vbus", "power-rail"],
      ["usb-gnd", "USB-C GND", "usb", "gnd", "ground"],
      ["cam1-3v3", "CAM1 3V3", "cam1", "3v3", "power-out"],
      ["cam1-gnd", "CAM1 GND", "cam1", "gnd", "ground"],
      ["cam2-3v3", "CAM2 3V3", "cam2", "3v3", "power-out"],
      ["cam2-gnd", "CAM2 GND", "cam2", "gnd", "ground"],
    ]);

    // The schematic's DCIN_USBC_40PIN_5V net: VBUS is the 5V pins' rail,
    // with the same figures, in both settings.
    for (const usb of [true, false]) {
      const vbus = pinOf("rdk-x5", "usb-vbus", { usb });
      const five = pinOf("rdk-x5", "pin2", { usb });
      for (const f of [
        "volts",
        "maxCurrentMa",
        "minInVolts",
        "maxInVolts",
        "drawMa",
      ] as const)
        expect(vbus[f], f).toEqual(five[f]);
      expect(vbus.powersPart).toBe(true);
    }
    expect(sameTie("rdk-x5", ["pin2", "pin4", "usb-vbus"])).toBe(true);
    expect(sameTie("rdk-x5", ["pin6", "usb-gnd", "cam1-gnd", "cam2-gnd"])).toBe(
      true,
    );
    // Warnings name a tie by its first pin, so header pins stay first.
    expect(x5.ties!.map((t) => t[0])).toEqual([
      "pin6",
      "pin2",
      "pin1",
      "cam1-3v3",
    ]);
    // Both sockets' pin 22 is VDD_CAM_3V3, not the header's VDD_3V3.
    expect(sameTie("rdk-x5", ["cam1-3v3", "cam2-3v3"])).toBe(true);
    expect(sameTie("rdk-x5", ["pin1", "cam1-3v3"])).toBe(false);
  });

  it("rdk x3", () => {
    const x3 = getPart("rdk-x3")!;
    expect(x3).toBeDefined();
    expect(x3.name).toBe("RDK X3");
    expect(x3.category).toBe("Boards");
    // The price is one RAM size, so the description names it (B36).
    // One method for both RDK boards' own draw (B33/B38): the recommended
    // adapter less the header's 5V budget, which shares the feed's net.
    expect(fig(pinOf("rdk-x3", "usb-vbus").drawMa)).toEqual({
      value: 2500,
      estimate: true,
    });
    expect(x3.description).toMatch(/ The price is the 2GB board\.$/);
    for (const k of ["d-robotics", "rdk", "horizon", "x3", "sunrise"])
      expect(x3.keywords, k).toContain(k);
    expect(x3.poweredBySetting).toBe("usb");
    expect(x3.settings?.map((s) => [s.id, s.label, s.type])).toEqual([
      ["usb", "Powered by USB", "boolean"],
    ]);
    expect(defaultSettings(x3).usb).toBe(true);
    expect(x3.settings?.[0].help).toMatch(/USB-C/);

    // The 40-pin header; the ports' lines are checked below.
    const pins = pinsOf("rdk-x3").filter((p) => !p.port);
    expect(pins.map((p) => p.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`),
    );
    for (const p of pins) {
      const n = Number(p.id.slice(3));
      expect(p.label, p.id).toMatch(new RegExp(`\\(pin ${n}\\)$`));
      expect(p.side, p.id).toBe(n % 2 === 1 ? "left" : "right");
    }
    // The pin names D-Robotics prints (the "RDK X3 40Pin Pinout Diagram"'s
    // "CVM Function Name" column).
    // prettier-ignore
    expect(pins.map((p) => p.label.replace(/ \(pin \d+\)$/, ""))).toEqual([
      "3V3", "5V",
      "I2C0_SDA", "5V",
      "I2C0_SCL", "GND",
      "I2S0_MCLK", "UART_TXD",
      "GND", "UART_RXD",
      "GPIO17", "I2S0_BCLK",
      "GPIO27", "GND",
      "GPIO22", "GPIO23",
      "3V3", "GPIO24",
      "SPI1_MOSI", "GND",
      "SPI1_MISO", "GPIO25",
      "SPI1_SCLK", "SPI1_CSN",
      "GND", "GPIO7",
      "I2C3_SDA", "I2C3_SCL",
      "GPIO5", "GND",
      "GPIO6", "PWM4",
      "PWM0", "GND",
      "I2S0_LRCK", "GPIO16",
      "GPIO26", "I2S1_SDIO",
      "GND", "I2S0_SDIO",
    ]);

    const withCap = (cap: Capability) =>
      pins
        .filter((p) => p.caps?.includes(cap))
        .map((p) => Number(p.id.slice(3)));
    // Only the buses on by default: I2C0, UART3 and the two PWM channels.
    expect(withCap("i2c-sda")).toEqual([3]);
    expect(withCap("i2c-scl")).toEqual([5]);
    expect(withCap("uart-tx")).toEqual([8]);
    expect(withCap("uart-rx")).toEqual([10]);
    expect(withCap("pwm")).toEqual([32, 33]);

    const io = pins.filter((p) => p.kind === "io");
    expect(io).toHaveLength(28);
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 3, estimate: true });
    }

    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds).toEqual(
      [6, 9, 14, 20, 25, 30, 34, 39].map((n) => `pin${n}`),
    );
    expect(sameTie("rdk-x3", grounds)).toBe(true);

    for (const id of ["pin2", "pin4"]) {
      const p = pinOf("rdk-x3", id);
      expect(p.kind, id).toBe("power-rail");
      expect(p.powersPart, id).toBe(true);
      expect(p.volts?.value, id).toBe(5);
    }
    for (const id of ["pin1", "pin17"]) {
      const p = pinOf("rdk-x3", id);
      expect(p.kind, id).toBe("power-out");
      expect(p.volts?.value, id).toBe(3.3);
    }
    expect(sameTie("rdk-x3", ["pin2", "pin4"])).toBe(true);
    expect(sameTie("rdk-x3", ["pin1", "pin17"])).toBe(true);
    expect(sameTie("rdk-x3", ["pin1", "pin2"])).toBe(false);
  });

  it("rdk x3 has a csi-24 camera port, a usb-c power port and an HDMI output", () => {
    const x3 = getPart("rdk-x3")!;
    expect(x3.ports).toEqual([
      { id: "usb", label: "USB-C power", type: "usb-c" },
      { id: "cam", label: "MIPI CSI", type: "csi-24" },
      { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
    ]);
    expect(PORT_TYPE_LABEL["csi-24"]).toBe("24-pin CSI camera connector");
    const all = pinsOf("rdk-x3");
    expect(all.slice(0, 40).every((p) => !p.port)).toBe(true);
    expect(
      all
        .filter((p) => p.port)
        .map((p) => [p.id, p.label, p.port!.id, p.port!.line, p.kind]),
    ).toEqual([
      ["usb-vbus", "USB-C VBUS", "usb", "vbus", "power-in"],
      ["usb-gnd", "USB-C GND", "usb", "gnd", "ground"],
      ["cam-3v3", "MIPI CSI 3V3", "cam", "3v3", "power-out"],
      ["cam-gnd", "MIPI CSI GND", "cam", "gnd", "ground"],
    ]);

    // No X3 document shows VBUS (USB_5V) and the 5V pins (VDD_5V_IN) on one
    // net, so VBUS is its own input that powers the board, not tied to them.
    for (const usb of [true, false]) {
      const vbus = pinOf("rdk-x3", "usb-vbus", { usb });
      const five = pinOf("rdk-x3", "pin2", { usb });
      expect(vbus.powersPart).toBe(true);
      for (const f of ["minInVolts", "maxInVolts", "drawMa"] as const)
        expect(vbus[f], f).toEqual(five[f]);
    }
    expect(sameTie("rdk-x3", ["pin2", "usb-vbus"])).toBe(false);
    expect(sameTie("rdk-x3", ["pin6", "usb-gnd", "cam-gnd"])).toBe(true);
    // Warnings name a tie by its first pin, so header pins stay first.
    expect(x3.ties!.map((t) => t[0])).toEqual(["pin6", "pin2", "pin1"]);
    // The socket's 3.3 V is VDD_3V3 before the header's 1 A fuse (F4), so it
    // is not the header's 3V3 pins.
    expect(sameTie("rdk-x3", ["pin1", "cam-3v3"])).toBe(false);
  });

  it("rdk x3 module", () => {
    const md = getPart("rdk-x3-module")!;
    expect(md).toBeDefined();
    expect(md.name).toBe("RDK X3 Module");
    expect(md.category).toBe("Boards");
    expect(md.description).toMatch(/carrier board/);
    for (const k of [
      "d-robotics",
      "rdk",
      "horizon",
      "x3",
      "module",
      "carrier",
      "sunrise",
    ])
      expect(md.keywords, k).toContain(k);
    expect(md.settings?.map((s) => [s.id, s.label, s.type, s.default])).toEqual(
      [
        ["io", "Header logic level", "choice", "3.3"],
        ["supply", "Powered by its own supply", "boolean", true],
        // "Do not connect U112 by default" (carrier schematic).
        ["u112", "U112 jumper fitted", "boolean", false],
      ],
    );
    expect(md.settings![2].help).toMatch(/12 V/);
    // The price is one SKU, so the description names it (B41).
    expect(md.description).toMatch(
      / The price is the 2GB, 32GB eMMC wireless module \(RDK X3 MD 102032\) with the carrier\.$/,
    );
    expect(md.description).not.toMatch(/any RAM/);
    const io = md.settings![0];
    expect(io.type === "choice" && io.options.map((o) => o.value)).toEqual([
      "3.3",
      "1.8",
    ]);
    expect(md.poweredBySetting).toBe("supply");
    expect(md.settings![1].help).toMatch(/12 V/);

    // The carrier's 40-pin header; the DC input and ports are checked below.
    const header = pinsOf("rdk-x3-module").slice(0, 40);
    expect(header.map((p) => p.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`),
    );
    for (const p of header) {
      const n = Number(p.id.slice(3));
      expect(p.port, p.id).toBeUndefined();
      expect(p.label, p.id).toMatch(new RegExp(`\\(pin ${n}\\)$`));
      expect(p.side, p.id).toBe(n % 2 === 1 ? "left" : "right");
    }
    // The names on the "X3 CM 40Pin Pinout Diagram" ("CVM Function Name").
    // prettier-ignore
    expect(header.map((p) => p.label.replace(/ \(pin \d+\)$/, ""))).toEqual([
      "3V3", "5V",
      "I2C0_SDA", "5V",
      "I2C0_SCL", "GND",
      "I2S0_MCLK", "UART_TXD",
      "GND", "UART_RXD",
      "GPIO17", "I2S0_BCLK",
      "GPIO27", "GND",
      "GPIO22", "GPIO23",
      "3V3", "GPIO24",
      "SPI1_MOSI", "GND",
      "SPI1_MISO", "GPIO25",
      "SPI1_SCLK", "SPI1_CSN",
      "GND", "GPIO7",
      "I2C3_SDA", "I2C3_SCL",
      "GPIO5", "GND",
      "GPIO6", "PWM4",
      "PWM0", "GND",
      "I2S0_LRCK", "GPIO16",
      "GPIO26", "I2S1_SDIO",
      "GND", "I2S0_SDIO",
    ]);

    const withCap = (cap: Capability) =>
      header
        .filter((p) => p.caps?.includes(cap))
        .map((p) => Number(p.id.slice(3)));
    expect(withCap("i2c-sda")).toEqual([3]);
    expect(withCap("i2c-scl")).toEqual([5]);
    expect(withCap("uart-tx")).toEqual([8]);
    expect(withCap("uart-rx")).toEqual([10]);
    expect(withCap("pwm")).toEqual([32, 33]);

    // The io pins' level follows the setting; nothing else changes with it.
    for (const level of ["3.3", "1.8"]) {
      const pins = pinsOf("rdk-x3-module", { io: level });
      const io = pins.filter((p) => p.kind === "io");
      expect(io).toHaveLength(28);
      for (const p of io) {
        expect(p.tolerant5V, p.id).toBe(false);
        expect(logicVolts(p), p.id).toBe(Number(level));
        expect(p.caps, p.id).toContain("out");
        expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 3, estimate: true });
      }
      expect(pins.filter((p) => p.kind !== "io")).toEqual(
        pinsOf("rdk-x3-module", { io: "3.3" }).filter((p) => p.kind !== "io"),
      );
    }
    expect(
      logicVolts(pinOf("rdk-x3-module", "pin3")), // default
    ).toBe(3.3);

    const grounds = header.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds).toEqual(
      [6, 9, 14, 20, 25, 30, 34, 39].map((n) => `pin${n}`),
    );
    // The header's 5V is the carrier's VDD_5V_INTER, an output: the core
    // module's own 5 V joins it only through a jumper that is off by default.
    for (const id of ["pin2", "pin4"]) {
      const p = pinOf("rdk-x3-module", id);
      expect(p.kind, id).toBe("power-out");
      expect(p.powersPart, id).toBeUndefined();
      expect(fig(p.volts), id).toEqual({ value: 5, estimate: false });
      expect(fig(p.maxCurrentMa), id).toEqual({ value: 500, estimate: false });
    }
    for (const id of ["pin1", "pin17"]) {
      const p = pinOf("rdk-x3-module", id);
      expect(p.kind, id).toBe("power-out");
      expect(fig(p.volts), id).toEqual({ value: 3.3, estimate: false });
      expect(fig(p.maxCurrentMa), id).toEqual({ value: 800, estimate: false });
    }
    expect(sameTie("rdk-x3-module", ["pin2", "pin4"])).toBe(true);
    expect(sameTie("rdk-x3-module", ["pin1", "pin17"])).toBe(true);
    expect(sameTie("rdk-x3-module", ["pin1", "pin2"])).toBe(false);
  });

  it("rdk x3 module: with U112 fitted, the header 5V pins can power the module", () => {
    // U112 joins the header's VDD_5V_INTER to the core module's VDD_5V, the
    // module's "+5V (Input) 4.75V-5.25V. Main power input" (module brief),
    // rated "5V/3A DC".
    for (const supply of [true, false]) {
      for (const id of ["pin2", "pin4"]) {
        const p = pinOf("rdk-x3-module", id, { supply, u112: true });
        expect(p.kind, id).toBe("power-rail");
        expect(p.powersPart, id).toBe(true);
        expect(fig(p.volts), id).toEqual({ value: 5, estimate: false });
        expect(fig(p.maxCurrentMa), id).toEqual({ value: 500, estimate: false });
        expect(fig(p.minInVolts), id).toEqual({ value: 4.75, estimate: false });
        expect(fig(p.maxInVolts), id).toEqual({ value: 5.25, estimate: false });
        expect(fig(p.drawMa), id).toEqual({ value: 3000, estimate: true });
      }
    }
    // Only the header's 5V pins change.
    const other = (u112: boolean) =>
      pinsOf("rdk-x3-module", { u112 }).filter(
        (p) => p.id !== "pin2" && p.id !== "pin4",
      );
    expect(other(true)).toEqual(other(false));
    // The DC input is unchanged and still powers the module.
    expect(pinOf("rdk-x3-module", "dc-12v", { u112: true }).powersPart).toBe(
      true,
    );
  });

  it("rdk x3 module has a 12 V DC input, three camera ports and an HDMI output", () => {
    const md = getPart("rdk-x3-module")!;
    expect(md.ports).toEqual([
      { id: "cam0", label: "CAM0", type: "csi-15" },
      { id: "cam1", label: "CAM1", type: "csi-24" },
      { id: "cam2", label: "CAM2", type: "csi-15" },
      { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
    ]);

    // The DC jack as a pin pair, on top (the ports are at the bottom).
    const dc = pinsOf("rdk-x3-module").slice(40, 42);
    expect(dc.map((p) => [p.id, p.label, p.kind, p.side, p.port])).toEqual([
      ["dc-12v", "DC+", "power-in", "top", undefined],
      ["dc-gnd", "DC−", "ground", "top", undefined],
    ]);
    const vin = pinOf("rdk-x3-module", "dc-12v");
    expect(vin.powersPart).toBe(true);
    expect(fig(vin.minInVolts)).toEqual({ value: 11.4, estimate: true });
    expect(fig(vin.maxInVolts)).toEqual({ value: 12.6, estimate: true });
    expect(fig(vin.drawMa)).toEqual({ value: 2000, estimate: true });

    expect(
      pinsOf("rdk-x3-module")
        .filter((p) => p.port)
        .map((p) => [p.id, p.label, p.port!.id, p.port!.line, p.kind]),
    ).toEqual([
      ["cam0-3v3", "CAM0 3V3", "cam0", "3v3", "power-out"],
      ["cam0-gnd", "CAM0 GND", "cam0", "gnd", "ground"],
      ["cam1-3v3", "CAM1 3V3", "cam1", "3v3", "power-out"],
      ["cam1-gnd", "CAM1 GND", "cam1", "gnd", "ground"],
      ["cam2-3v3", "CAM2 3V3", "cam2", "3v3", "power-out"],
      ["cam2-gnd", "CAM2 GND", "cam2", "gnd", "ground"],
    ]);
    // The carrier brief's per-socket figures: 300 mA on the 15-pin sockets,
    // 500 mA on the 24-pin one.
    const camBudget = (id: string) =>
      fig(pinOf("rdk-x3-module", id).maxCurrentMa);
    expect(camBudget("cam0-3v3")).toEqual({ value: 300, estimate: false });
    expect(camBudget("cam1-3v3")).toEqual({ value: 500, estimate: false });
    expect(camBudget("cam2-3v3")).toEqual({ value: 300, estimate: false });

    expect(
      sameTie("rdk-x3-module", [
        "pin6",
        "dc-gnd",
        "cam0-gnd",
        "cam1-gnd",
        "cam2-gnd",
      ]),
    ).toBe(true);
    // Warnings name a tie by its first pin, so header pins stay first.
    expect(md.ties!.map((t) => t[0])).toEqual(["pin6", "pin2", "pin1"]);
    // Each socket keeps its own budget, and none is the header's fused 3V3.
    expect(sameTie("rdk-x3-module", ["cam0-3v3", "cam2-3v3"])).toBe(false);
    expect(sameTie("rdk-x3-module", ["pin1", "cam1-3v3"])).toBe(false);
    expect(sameTie("rdk-x3-module", ["pin2", "dc-12v"])).toBe(false);
  });

  it("rdk s100", () => {
    const s = getPart("rdk-s100")!;
    expect(s).toBeDefined();
    expect(s.name).toBe("RDK S100");
    expect(s.category).toBe("Boards");
    expect(s.description).toMatch(/16-pin MCU/);
    for (const k of ["d-robotics", "rdk", "horizon", "s100", "mcu"])
      expect(s.keywords, k).toContain(k);
    expect(s.settings?.map((x) => [x.id, x.label, x.type, x.default])).toEqual(
      [
        ["sw", "40PIN switch (SW6)", "choice", "i2c"],
        ["pcm", "PCM0 switch (SW6)", "choice", "wifi"],
        ["supply", "Powered by its own supply", "boolean", true],
      ],
    );
    const values = (i: number) => {
      const c = s.settings![i];
      return c.type === "choice" && c.options.map((o) => o.value);
    };
    expect(values(0)).toEqual(["i2c", "uart"]);
    expect(values(1)).toEqual(["wifi", "header"]);
    expect(s.poweredBySetting).toBe("supply");
    expect(s.settings![2].help).toMatch(/12–20 V/);
    expect(s.settings![2].help).toMatch(/DC jack/);
    // Only the DC input powers it: the DC jack (J1), for a 6.0 × 2.5 mm
    // barrel plug. The USB-C is for flashing and debugging only. The camera
    // expansion connector (J25) takes the camera board.
    expect(s.ports).toEqual([
      { id: "jack", label: "DC jack", type: "dc-6025" },
      { id: "j25", label: "Camera connector (J25)", type: "s100-camera-b2b" },
      { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
    ]);

    // The 40-pin main header (J24).
    const header = pinsOf("rdk-s100").slice(0, 40);
    expect(header.map((p) => p.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`),
    );
    for (const p of header) {
      const n = Number(p.id.slice(3));
      expect(p.port, p.id).toBeUndefined();
      expect(p.group, p.id).not.toBe("mcu");
      expect(p.label, p.id).toMatch(
        new RegExp(`\\(pin ${n}(, off)?\\)$`),
      );
      expect(p.side, p.id).toBe(n % 2 === 1 ? "left" : "right");
    }
    // The "S100 RDK 40-Pin Function Comparison Table" ("CVM Function Name"),
    // without the "_3V3" every signal name ends in.
    // prettier-ignore
    expect(header.map((p) => p.label.replace(/ \(pin \d+(, off)?\)$/, ""))).toEqual([
      "3V3", "5V",
      "I2C5_SDA", "5V",
      "I2C5_SCL", "GND",
      "PCM0_MCLK", "UART2_TX",
      "GND", "UART2_RX",
      "40PIN_GPIO0", "PCM0_BCLK",
      "40PIN_GPIO1", "GND",
      "40PIN_GPIO2", "40PIN_GPIO6",
      "3V3", "40PIN_GPIO7",
      "SPI0_MOSI", "GND",
      "SPI0_MISO", "40PIN_GPIO8",
      "SPI0_CLK", "SPI0_CS0",
      "GND", "SPI0_CS1",
      "I2C4_SDA", "I2C4_SCL",
      "40PIN_GPIO3", "GND",
      "40PIN_GPIO4", "GPIO_CAM_5",
      "GPIO_CAM_4", "GND",
      "PCM0_FSYNC", "40PIN_GPIO9",
      "40PIN_GPIO5", "PCM0_DATA0",
      "GND", "PCM0_DATA1",
    ]);

    const withCap = (cap: Capability) =>
      header
        .filter((p) => p.caps?.includes(cap))
        .map((p) => Number(p.id.slice(3)));
    // As shipped, SW6 is on I2C5: I2C5 and I2C4 are on; UART2 is off.
    expect(withCap("i2c-sda")).toEqual([3, 27]);
    expect(withCap("i2c-scl")).toEqual([5, 28]);
    expect(withCap("uart-tx")).toEqual([]);
    expect(withCap("uart-rx")).toEqual([]);
    expect(withCap("pwm")).toEqual([32, 33]);

    // 28 signal pins, less the four PCM0 pins and UART2's two, which SW6
    // leaves unconnected as shipped.
    const io = header.filter((p) => p.kind === "io");
    expect(io).toHaveLength(22);
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      // No document gives a per-pin current.
      expect(p.maxCurrentMa, p.id).toBeUndefined();
    }

    const grounds = header.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds).toEqual(
      [6, 9, 14, 20, 25, 30, 34, 39].map((n) => `pin${n}`),
    );
    // The header's power pins are outputs of the board's own rails: only the
    // DC input powers the board.
    for (const id of ["pin2", "pin4"]) {
      const p = pinOf("rdk-s100", id);
      expect(p.kind, id).toBe("power-out");
      expect(fig(p.volts), id).toEqual({ value: 5, estimate: false });
      expect(fig(p.maxCurrentMa), id).toEqual({ value: 1000, estimate: false });
    }
    for (const id of ["pin1", "pin17"]) {
      const p = pinOf("rdk-s100", id);
      expect(p.kind, id).toBe("power-out");
      expect(fig(p.volts), id).toEqual({ value: 3.3, estimate: false });
      expect(fig(p.maxCurrentMa), id).toEqual({ value: 1000, estimate: false });
    }
    expect(sameTie("rdk-s100", ["pin2", "pin4"])).toBe(true);
    expect(sameTie("rdk-s100", ["pin1", "pin17"])).toBe(true);
    expect(sameTie("rdk-s100", ["pin1", "pin2"])).toBe(false);
  });

  it("rdk s100's SW6 levers connect I2C5 or UART2, and PCM0 to the header or the Wi-Fi slot", () => {
    const SWITCHED = ["pin3", "pin5", "pin8", "pin10", "pin12", "pin35", "pin38", "pin40"];
    const at = (settings: SettingValues) =>
      Object.fromEntries(
        pinsOf("rdk-s100", settings)
          .filter((p) => SWITCHED.includes(p.id))
          .map((p) => [p.id, [p.label, p.kind, p.caps ?? []]]),
      );
    const off = (label: string) => [label, "reserved", []];
    // As shipped: I2C5 on pins 3/5, PCM0 on the Wi-Fi slot.
    expect(at({})).toEqual({
      pin3: ["I2C5_SDA (pin 3)", "io", ["out", "i2c-sda"]],
      pin5: ["I2C5_SCL (pin 5)", "io", ["out", "i2c-scl"]],
      pin8: off("UART2_TX (pin 8, off)"),
      pin10: off("UART2_RX (pin 10, off)"),
      pin12: off("PCM0_BCLK (pin 12, off)"),
      pin35: off("PCM0_FSYNC (pin 35, off)"),
      pin38: off("PCM0_DATA0 (pin 38, off)"),
      pin40: off("PCM0_DATA1 (pin 40, off)"),
    });
    expect(at({ sw: "uart", pcm: "header" })).toEqual({
      pin3: off("I2C5_SDA (pin 3, off)"),
      pin5: off("I2C5_SCL (pin 5, off)"),
      pin8: ["UART2_TX (pin 8)", "io", ["out", "uart-tx"]],
      pin10: ["UART2_RX (pin 10)", "io", ["out", "uart-rx"]],
      pin12: ["PCM0_BCLK (pin 12)", "io", ["out"]],
      pin35: ["PCM0_FSYNC (pin 35)", "io", ["out"]],
      pin38: ["PCM0_DATA0 (pin 38)", "io", ["out"]],
      pin40: ["PCM0_DATA1 (pin 40)", "io", ["out"]],
    });
    // Each lever moves only its own pins.
    const pair = (settings: SettingValues) =>
      Object.fromEntries(
        Object.entries(at(settings)).filter(([id]) =>
          ["pin3", "pin5", "pin8", "pin10"].includes(id),
        ),
      );
    expect(pair({ pcm: "header" })).toEqual(pair({}));
    expect(at({ sw: "uart" }).pin12).toEqual(at({}).pin12);
    // Pin 7 (PCM0_MCLK) has no M.2 counterpart and stays a GPIO.
    expect(pinOf("rdk-s100", "pin7").kind).toBe("io");
    // The reserved pins carry no figures, and every other pin is the same
    // whatever the levers.
    for (const p of pinsOf("rdk-s100"))
      if (p.kind === "reserved") {
        expect(p.logic, p.id).toBeUndefined();
        expect(p.tolerant5V, p.id).toBeUndefined();
      }
    const others = (settings: SettingValues) =>
      pinsOf("rdk-s100", settings).filter((p) => !SWITCHED.includes(p.id));
    expect(others({ sw: "uart", pcm: "header" })).toEqual(others({}));
    // I2C4 stays on pins 27/28 with the 40PIN lever on UART2.
    const i2c = pinsOf("rdk-s100", { sw: "uart" })
      .filter((p) => p.caps?.includes("i2c-sda") || p.caps?.includes("i2c-scl"))
      .map((p) => p.id);
    expect(i2c).toEqual(["pin27", "pin28", "mcu5", "mcu7"]);
  });

  it("rdk s100 has a 16-pin MCU header and a 12–20 V DC input", () => {
    const s = getPart("rdk-s100")!;
    // The 16-pin MCU header (J22), after the main header.
    const mcu = pinsOf("rdk-s100").slice(40, 56);
    expect(mcu.map((p) => p.id)).toEqual(
      Array.from({ length: 16 }, (_, i) => `mcu${i + 1}`),
    );
    for (const p of mcu) {
      const n = Number(p.id.slice(3));
      expect(p.port, p.id).toBeUndefined();
      expect(p.group, p.id).toBe("mcu");
      expect(p.label, p.id).toMatch(new RegExp(` \\(MCU ${n}\\)$`));
      expect(p.side, p.id).toBe(n % 2 === 1 ? "left" : "right");
    }
    // The pin list's "Signal Name" column, without the "_3V3" suffix.
    // prettier-ignore
    expect(mcu.map((p) => p.label.replace(/ \(MCU \d+\)$/, ""))).toEqual([
      "3V3", "5V",
      "GND", "GND",
      "I2C9_SDA", "GND",
      "I2C9_SCL", "SPI3_MISO",
      "GPIO_MCU_37", "SPI3_MOSI",
      "GPIO_MCU_36", "SPI3_SCLK",
      "UART5_TXD", "SPI3_CSN0",
      "UART5_RXD", "SPI3_CSN1",
    ]);
    // No label is shared with a main header pin.
    const labels = pinsOf("rdk-s100").map((p) => p.label);
    expect(new Set(labels).size).toBe(labels.length);

    const withCap = (cap: Capability) =>
      mcu
        .filter((p) => p.caps?.includes(cap))
        .map((p) => Number(p.id.slice(3)));
    expect(withCap("i2c-sda")).toEqual([5]);
    expect(withCap("i2c-scl")).toEqual([7]);
    expect(withCap("uart-tx")).toEqual([13]);
    expect(withCap("uart-rx")).toEqual([15]);
    expect(withCap("pwm")).toEqual([9, 11]);
    const io = mcu.filter((p) => p.kind === "io");
    expect(io).toHaveLength(11);
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      expect(p.maxCurrentMa, p.id).toBeUndefined();
    }
    expect(
      mcu.filter((p) => p.kind === "ground").map((p) => p.id),
    ).toEqual(["mcu3", "mcu4", "mcu6"]);
    const mcu3v3 = pinOf("rdk-s100", "mcu1");
    expect(mcu3v3.kind).toBe("power-out");
    expect(fig(mcu3v3.volts)).toEqual({ value: 3.3, estimate: false });
    expect(fig(mcu3v3.maxCurrentMa)).toEqual({ value: 300, estimate: false });
    const mcu5v = pinOf("rdk-s100", "mcu2");
    expect(mcu5v.kind).toBe("power-out");
    expect(fig(mcu5v.volts)).toEqual({ value: 5, estimate: false });
    expect(fig(mcu5v.maxCurrentMa)).toEqual({ value: 200, estimate: false });
    // The MCU header's rails are its own, with their own budgets.
    expect(sameTie("rdk-s100", ["pin1", "mcu1"])).toBe(false);
    expect(sameTie("rdk-s100", ["pin2", "mcu2"])).toBe(false);

    // The DC jack (J1) as a pin pair on top, kept with the same ids so
    // saved wires still work, and as a port whose lines are tied to them.
    const dc = pinsOf("rdk-s100").slice(56, 60);
    expect(dc.map((p) => [p.id, p.label, p.kind, p.side, p.port])).toEqual([
      ["dc-in", "DC+", "power-in", "top", undefined],
      ["dc-gnd", "DC−", "ground", "top", undefined],
      [
        "jack-vplus",
        "DC jack +",
        "power-in",
        "bottom",
        { id: "jack", line: "vplus" },
      ],
      [
        "jack-gnd",
        "DC jack −",
        "ground",
        "bottom",
        { id: "jack", line: "gnd" },
      ],
    ]);
    for (const id of ["dc-in", "jack-vplus"]) {
      const vin = pinOf("rdk-s100", id);
      expect(vin.powersPart, id).toBe(true);
      expect(fig(vin.minInVolts), id).toEqual({ value: 12, estimate: false });
      expect(fig(vin.maxInVolts), id).toEqual({ value: 20, estimate: false });
      expect(fig(vin.drawMa), id).toEqual({ value: 5500, estimate: true });
    }

    expect(
      sameTie("rdk-s100", [
        "pin6",
        "pin39",
        "mcu3",
        "mcu4",
        "mcu6",
        "dc-gnd",
        "jack-gnd",
      ]),
    ).toBe(true);
    expect(sameTie("rdk-s100", ["dc-in", "jack-vplus"])).toBe(true);
    // Warnings name a tie by its first pin, so main header pins come first,
    // and DC+ before the jack's line.
    expect(s.ties!.map((t) => t[0])).toEqual(["pin6", "pin2", "pin1", "dc-in"]);
  });

  it("rdk s100's camera expansion connector (J25) gives 3.3 V and 12 V to the camera board", () => {
    const j25 = pinsOf("rdk-s100").slice(60);
    expect(
      j25.map((p) => [p.id, p.label, p.kind, p.side, p.port]),
    ).toEqual([
      ["j25-3v3", "J25 3V3", "power-out", "bottom", { id: "j25", line: "3v3" }],
      ["j25-12v", "J25 12V", "power-out", "bottom", { id: "j25", line: "12v" }],
      ["j25-gnd", "J25 GND", "ground", "bottom", { id: "j25", line: "gnd" }],
    ]);
    const v3 = pinOf("rdk-s100", "j25-3v3");
    expect(fig(v3.volts)).toEqual({ value: 3.3, estimate: false });
    expect(fig(v3.maxCurrentMa)).toEqual({ value: 1700, estimate: false });
    const v12 = pinOf("rdk-s100", "j25-12v");
    expect(fig(v12.volts)).toEqual({ value: 12, estimate: false });
    expect(fig(v12.maxCurrentMa)).toEqual({ value: 800, estimate: false });
    for (const p of j25) expect(p.required, p.id).toBeUndefined();
    // J25's rails are their own, apart from the ground.
    expect(sameTie("rdk-s100", ["pin6", "j25-gnd"])).toBe(true);
    for (const id of ["j25-3v3", "j25-12v"])
      expect(
        (getPart("rdk-s100")!.ties ?? []).some((t) => t.includes(id)),
        id,
      ).toBe(false);
  });

  it("raspberry pi pico 2", () => {
    const pico = getPart("pi-pico-2")!;
    expect(pico).toBeDefined();
    expect(pico.name).toBe("Raspberry Pi Pico 2");
    expect(pico.category).toBe("Boards");
    expect(pico.poweredBySetting).toBe("usb");
    expect(defaultSettings(pico).usb).toBe(true);
    expect(pico.ports).toBeUndefined();
    for (const k of ["pico", "rp2350", "raspberry", "microcontroller"])
      expect(pico.keywords, k).toContain(k);

    // All 40 edge pins, labelled as on the official pinout.
    const pins = pinsOf("pi-pico-2");
    expect(pins.map((p) => p.id).sort()).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`).sort(),
    );
    const label = (n: number) => pinOf("pi-pico-2", `pin${n}`).label;
    // prettier-ignore
    expect(Array.from({ length: 40 }, (_, i) => label(i + 1))).toEqual([
      "GP0 (pin 1)", "GP1 (pin 2)", "GND (pin 3)", "GP2 (pin 4)", "GP3 (pin 5)",
      "GP4 (pin 6)", "GP5 (pin 7)", "GND (pin 8)", "GP6 (pin 9)", "GP7 (pin 10)",
      "GP8 (pin 11)", "GP9 (pin 12)", "GND (pin 13)", "GP10 (pin 14)", "GP11 (pin 15)",
      "GP12 (pin 16)", "GP13 (pin 17)", "GND (pin 18)", "GP14 (pin 19)", "GP15 (pin 20)",
      "GP16 (pin 21)", "GP17 (pin 22)", "GND (pin 23)", "GP18 (pin 24)", "GP19 (pin 25)",
      "GP20 (pin 26)", "GP21 (pin 27)", "GND (pin 28)", "GP22 (pin 29)", "RUN (pin 30)",
      "GP26 (pin 31)", "GP27 (pin 32)", "AGND (pin 33)", "GP28 (pin 34)", "ADC_VREF (pin 35)",
      "3V3(OUT) (pin 36)", "3V3_EN (pin 37)", "GND (pin 38)", "VSYS (pin 39)", "VBUS (pin 40)",
    ]);
    // Pins 1–20 down the left edge, 21–40 down the right.
    for (const p of pins) {
      const n = Number(p.id.slice(3));
      expect(p.side, p.id).toBe(n <= 20 ? "left" : "right");
    }

    // The 26 GPIOs: 3.3 V, not 5 V tolerant, every one can output and PWM.
    const io = pins.filter((p) => p.kind === "io");
    expect(io).toHaveLength(26);
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      expect(p.caps, p.id).toContain("pwm");
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 12, estimate: false });
    }
    const withCap = (cap: Capability) =>
      io
        .filter((p) => p.caps?.includes(cap))
        .map((p) => p.label.replace(/ \(pin \d+\)$/, ""));
    expect(withCap("analog")).toEqual(["GP26", "GP27", "GP28"]);
    expect(withCap("i2c-sda")).toEqual(["GP4"]);
    expect(withCap("i2c-scl")).toEqual(["GP5"]);
    expect(withCap("uart-tx")).toEqual(["GP0"]);
    expect(withCap("uart-rx")).toEqual(["GP1"]);

    for (const n of [30, 35, 37])
      expect(pinOf("pi-pico-2", `pin${n}`).kind, `pin${n}`).toBe("reserved");

    // All eight ground pins, AGND (pin 33) included, are one ground.
    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds.sort()).toEqual(
      [3, 8, 13, 18, 23, 28, 33, 38].map((n) => `pin${n}`).sort(),
    );
    expect(sameTie("pi-pico-2", grounds)).toBe(true);
    expect(sameTie("pi-pico-2", ["pin3", "pin33"])).toBe(true);
    expect(pico.ties![0][0]).toBe("pin3");

    const vbus = pinOf("pi-pico-2", "pin40");
    const vsys = pinOf("pi-pico-2", "pin39");
    const out3v3 = pinOf("pi-pico-2", "pin36");
    for (const p of [vbus, vsys]) {
      expect(p.kind, p.id).toBe("power-rail");
      expect(p.powersPart, p.id).toBe(true);
    }
    expect(out3v3.kind).toBe("power-out");
    // VBUS 5 V ± 10 %; VSYS 1.8–5.5 V; 3V3 under 300 mA (Pico 2 datasheet).
    expect(fig(vbus.volts)).toEqual({ value: 5, estimate: false });
    expect(fig(vbus.minInVolts)).toEqual({ value: 4.5, estimate: false });
    expect(fig(vbus.maxInVolts)).toEqual({ value: 5.5, estimate: false });
    expect(fig(vsys.minInVolts)).toEqual({ value: 1.8, estimate: false });
    expect(fig(vsys.maxInVolts)).toEqual({ value: 5.5, estimate: false });
    expect(fig(out3v3.volts)).toEqual({ value: 3.3, estimate: false });
    expect(fig(out3v3.maxCurrentMa)).toEqual({ value: 300, estimate: false });
    // VSYS sits one Schottky drop below VBUS, so feeding VSYS can't make VBUS.
    expect(vsys.volts!.value).toBeLessThan(vbus.volts!.value);
    // On USB, VBUS and VSYS share what the port has left after the board and
    // a fully loaded 3V3 pin.
    expect(
      vbus.maxCurrentMa!.value +
        vsys.maxCurrentMa!.value +
        out3v3.maxCurrentMa!.value +
        vbus.drawMa!.value,
    ).toBeLessThanOrEqual(500);
    expect(sameTie("pi-pico-2", ["pin39", "pin40"])).toBe(false);
  });

  it("esp32-s3-devkitc-1", () => {
    const id = "esp32-s3-devkitc-1";
    const s3 = getPart(id)!;
    expect(s3).toBeDefined();
    expect(s3.name).toBe("ESP32-S3-DevKitC-1");
    expect(s3.category).toBe("Boards");
    expect(s3.poweredBySetting).toBe("usb");
    expect(defaultSettings(s3).usb).toBe(true);
    expect(s3.ports).toBeUndefined();
    expect(s3.description).toContain("ESP32-S3-WROOM-1-N16R8");
    // B69: no N16R8 listing was found, so the price is DigiKey's N8R8 board,
    // and its listing is a source.
    expect(s3.priceUsd).toBe(15);
    expect(s3.sources).toContain(
      "https://www.digikey.com/en/products/detail/espressif-systems/ESP32-S3-DEVKITC-1-N8R8/15295894",
    );

    // J1 down the left side, J3 down the right, 22 pins each (user guide).
    const pins = pinsOf(id);
    const side = (s: string) =>
      pins.filter((p) => p.side === s).map((p) => p.label);
    // prettier-ignore
    expect(side("left")).toEqual([
      "3V3", "3V3", "RST", "GPIO4", "GPIO5", "GPIO6", "GPIO7", "GPIO15",
      "GPIO16", "GPIO17", "GPIO18", "GPIO8", "GPIO3", "GPIO46", "GPIO9",
      "GPIO10", "GPIO11", "GPIO12", "GPIO13", "GPIO14", "5V", "GND",
    ]);
    // prettier-ignore
    expect(side("right")).toEqual([
      "GND", "TX (GPIO43)", "RX (GPIO44)", "GPIO1", "GPIO2", "GPIO42",
      "GPIO41", "GPIO40", "GPIO39", "GPIO38", "GPIO37", "GPIO36", "GPIO35",
      "GPIO0", "GPIO45", "GPIO48", "GPIO47", "GPIO21", "GPIO20", "GPIO19",
      "GND", "GND",
    ]);
    expect(pins).toHaveLength(44);

    // The octal PSRAM pins (35–37) are kept for the board. Strapping pins
    // (0, 3, 45, 46) stay usable, as on the ESP32 DevKitC.
    const reserved = pins.filter((p) => p.kind === "reserved").map((p) => p.id);
    expect(reserved.sort()).toEqual(
      ["rst", ...[35, 36, 37].map((n) => `gpio${n}`)].sort(),
    );

    const io = pins.filter((p) => p.kind === "io");
    expect(io.map((p) => p.id).sort()).toEqual(
      [
        0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
        20, 21, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48,
      ]
        .map((n) => `gpio${n}`)
        .sort(),
    );
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(false);
      expect(logicVolts(p), p.id).toBe(3.3);
      expect(p.caps, p.id).toContain("out");
      expect(p.caps, p.id).toContain("pwm");
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 20, estimate: true });
    }
    const withCap = (cap: Capability) =>
      io
        .filter((p) => p.caps?.includes(cap))
        .map((p) => Number(p.id.slice(4)))
        .sort((a, b) => a - b);
    // ADC1 channels only: ADC2 can't be read while Wi-Fi is on.
    expect(withCap("analog")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(withCap("i2c-sda")).toEqual([8]);
    expect(withCap("i2c-scl")).toEqual([9]);
    expect(withCap("uart-tx")).toEqual([43]);
    expect(withCap("uart-rx")).toEqual([44]);
    // Serial and SPI route to any GPIO through the GPIO matrix. GPIO43/44
    // are UART0, wired to the USB-UART bridge, so they keep only their fixed
    // direction; the PSRAM pins and RST get nothing (R150).
    for (const p of io) {
      const uart0 = p.id === "gpio43" || p.id === "gpio44";
      expect(p.routable, p.id).toEqual(
        uart0
          ? undefined
          : ["uart-tx", "uart-rx", "spi-mosi", "spi-miso", "spi-sck"],
      );
    }
    for (const p of pins.filter((p) => p.kind !== "io")) {
      expect(p.routable, p.id).toBeUndefined();
    }

    for (const p of ["3v3_1", "3v3_2", "5v"].map((p) => pinOf(id, p))) {
      expect(p.kind, p.id).toBe("power-rail");
      expect(p.powersPart, p.id).toBe(true);
    }
    expect(sameTie(id, ["3v3_1", "3v3_2"])).toBe(true);
    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds.sort()).toEqual(["gnd1", "gnd2", "gnd3", "gnd4"]);
    expect(sameTie(id, grounds)).toBe(true);

    // On USB both rails share one port: 500 mA less the board's own draw.
    const usb = (pin: string) => pinOf(id, pin, { usb: true });
    expect(
      usb("5v").maxCurrentMa!.value +
        usb("3v3_1").maxCurrentMa!.value +
        usb("5v").drawMa!.value,
    ).toBeLessThanOrEqual(500);
    expect(usb("3v3_1").maxCurrentMa!.source).toBe(
      usb("5v").maxCurrentMa!.source,
    );
    // Off USB, the 3.3 V regulator's heat limit sets the 3V3 budget.
    expect(pinOf(id, "3v3_1", { usb: false }).maxCurrentMa!.source).toContain(
      "sg-micro",
    );
  });

  it("arduino nano", () => {
    const id = "arduino-nano";
    const nano = getPart(id)!;
    expect(nano).toBeDefined();
    expect(nano.name).toBe("Arduino Nano");
    expect(nano.category).toBe("Boards");
    expect(nano.poweredBySetting).toBe("usb");
    expect(defaultSettings(nano).usb).toBe(true);
    expect(nano.ports).toBeUndefined();
    expect(nano.description).toContain("ATmega328P");

    // J2 down the left side, J1 down the right, USB end first (schematic and
    // official pinout).
    const pins = pinsOf(id);
    const side = (s: string) =>
      pins.filter((p) => p.side === s).map((p) => p.label);
    // prettier-ignore
    expect(side("left")).toEqual([
      "D13", "+3V3", "AREF", "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7",
      "+5V", "RESET", "GND", "VIN",
    ]);
    // prettier-ignore
    expect(side("right")).toEqual([
      "D12", "D11", "D10", "D9", "D8", "D7", "D6", "D5", "D4", "D3", "D2",
      "GND", "RESET", "D0/RX", "D1/TX",
    ]);
    expect(pins).toHaveLength(30);

    const byCap = (cap: Capability) =>
      pins
        .filter((p) => p.caps?.includes(cap))
        .map((p) => p.label)
        .sort();
    expect(byCap("pwm")).toEqual(["D10", "D11", "D3", "D5", "D6", "D9"]);
    expect(byCap("i2c-sda")).toEqual(["A4"]);
    expect(byCap("i2c-scl")).toEqual(["A5"]);
    expect(byCap("uart-rx")).toEqual(["D0/RX"]);
    expect(byCap("uart-tx")).toEqual(["D1/TX"]);
    expect(byCap("analog")).toEqual(
      ["A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7"].sort(),
    );

    const io = pins.filter((p) => p.kind === "io");
    expect(io.map((p) => p.id).sort()).toEqual(
      [
        ...Array.from({ length: 14 }, (_, i) => `d${i}`),
        ...Array.from({ length: 8 }, (_, i) => `a${i}`),
      ].sort(),
    );
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(true);
      expect(logicVolts(p), p.id).toBe(5);
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 20, estimate: false });
    }
    // A6 and A7 are analog inputs only: they can't output.
    for (const a of ["a6", "a7"])
      expect(pinOf(id, a).caps, a).toEqual(["analog"]);
    for (const p of io.filter((p) => p.id !== "a6" && p.id !== "a7"))
      expect(p.caps, p.id).toContain("out");

    for (const r of ["aref", "reset1", "reset2"])
      expect(pinOf(id, r).kind, r).toBe("reserved");
    expect(sameTie(id, ["reset1", "reset2"])).toBe(true);
    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds.sort()).toEqual(["gnd1", "gnd2"]);
    expect(sameTie(id, grounds)).toBe(true);

    expect(pinOf(id, "vin").kind).toBe("power-in");
    expect(pinOf(id, "vin").powersPart).toBe(true);
    expect(pinOf(id, "5v").kind).toBe("power-rail");
    expect(pinOf(id, "5v").powersPart).toBe(true);
    expect(pinOf(id, "3v3").kind).toBe("power-out");

    // Same ATmega328P as the Uno, so the same chip figures.
    const uno5v = pinOf("arduino-uno-r3", "5v");
    expect(pinOf(id, "5v").minInVolts).toEqual(uno5v.minInVolts);
    expect(pinOf(id, "5v").maxInVolts).toEqual(uno5v.maxInVolts);

    // On USB the 500 mA fuse feeds the board, the 3V3 pin and the 5V pin.
    const usb = (pin: string) => pinOf(id, pin, { usb: true });
    expect(
      usb("5v").maxCurrentMa!.value +
        usb("3v3").maxCurrentMa!.value +
        usb("5v").drawMa!.value,
    ).toBeLessThanOrEqual(500);
    expect(pinOf(id, "5v", { usb: false }).maxCurrentMa!.source).toContain(
      "lm1117",
    );
  });
});

describe("motor facts", () => {
  it("tt gear motor has two required motor terminals", () => {
    const pins = pinsOf("tt-gear-motor");
    expect(pins.map((p) => [p.id, p.kind, p.required])).toEqual([
      ["m1", "motor-in", true],
      ["m2", "motor-in", true],
    ]);
    expect(getPart("tt-gear-motor")!.category).toBe("Motors");
  });

  it.each([
    ["sg90", 825, true],
    ["mg996r", 2500, false],
  ])("%s servo", (id, stallMa, estimate) => {
    expect(getPart(id)!.category).toBe("Motors");
    const signal = pinOf(id, "signal");
    expect(signal.kind).toBe("input");
    expect(signal.needs).toEqual(["pwm"]);
    expect(signal.required).toBe(true);
    const vplus = pinOf(id, "vplus");
    expect(vplus.label).toBe("V+");
    expect(vplus.kind).toBe("power-in");
    expect(vplus.required).toBe(true);
    expect(fig(vplus.drawMa)).toEqual({ value: stallMa, estimate });
    expect(vplus.minInVolts).toBeDefined();
    expect(vplus.maxInVolts).toBeDefined();
    expect(pinOf(id, "gnd").kind).toBe("ground");
  });

  it("sts3215 is a 12 V bus servo with two daisy-chain sockets", () => {
    const part = getPart("sts3215")!;
    expect(part.name).toBe("STS3215 bus servo");
    expect(part.category).toBe("Motors");
    expect(part.description).toMatch(/Feetech STS3215/);
    expect(part.description).toMatch(/12 V/);
    expect(part.description).toMatch(/ST-3215-C018/);
    // The bus ID (memory address 5, default 1; 254 is the broadcast address).
    expect(part.settings).toEqual([
      expect.objectContaining({ id: "id", type: "number", default: 1, min: 1, max: 253, step: 1 }),
    ]);
    expect(part.alwaysPowered).toBeUndefined();
    // Two sockets, neither required on its own: the last servo in a chain
    // uses only one.
    expect(part.ports).toEqual([
      { id: "bus1", label: "Bus 1", type: "feetech-bus" },
      { id: "bus2", label: "Bus 2", type: "feetech-bus" },
    ]);
    // Only the power lines are modelled; the data line isn't.
    expect(
      pinsOf("sts3215").map((p) => [p.id, p.label, p.kind, p.port]),
    ).toEqual([
      ["bus1-vplus", "Bus 1 Vcc", "power-in", { id: "bus1", line: "vplus" }],
      ["bus1-gnd", "Bus 1 GND", "ground", { id: "bus1", line: "gnd" }],
      ["bus2-vplus", "Bus 2 Vcc", "power-in", { id: "bus2", line: "vplus" }],
      ["bus2-gnd", "Bus 2 GND", "ground", { id: "bus2", line: "gnd" }],
    ]);
    for (const id of ["bus1-vplus", "bus2-vplus"]) {
      const v = pinOf("sts3215", id);
      expect(v.required, id).toBe(true);
      // Not a power input of its own: a servo-to-servo cable carries power.
      expect(v.powersPart, id).toBeUndefined();
      expect(fig(v.drawMa), id).toEqual({ value: 2700, estimate: false });
      expect(fig(v.minInVolts), id).toEqual({ value: 4, estimate: false });
      expect(fig(v.maxInVolts), id).toEqual({ value: 14, estimate: false });
    }
    expect(sameTie("sts3215", ["bus1-vplus", "bus2-vplus"])).toBe(true);
    expect(sameTie("sts3215", ["bus1-gnd", "bus2-gnd"])).toBe(true);
    expect(part.priceUsd).toBe(22);
    for (const q of ["feetech", "sts3215", "st3215", "bus servo"])
      expect(
        searchParts(q).map((p) => p.id),
        q,
      ).toContain("sts3215");
  });
});

describe("driver facts", () => {
  const l298nCombos = [true, false].flatMap((reg5v) =>
    [true, false].map((enJumpers) => ({ reg5v, enJumpers })),
  );

  it("l298n defaults to both jumpers fitted", () => {
    const part = getPart("l298n")!;
    expect(part.category).toBe("Drivers");
    expect(defaultSettings(part)).toEqual({ reg5v: true, enJumpers: true });
  });

  it.each(l298nCombos)("l298n with %o", (s) => {
    const pins = pinsOf("l298n", s);
    expect(pins.map((p) => p.id)).toEqual([
      "out1",
      "out2",
      "vs",
      "gnd",
      "5v",
      "ena",
      "in1",
      "in2",
      "in3",
      "in4",
      "enb",
      "out3",
      "out4",
    ]);

    const vs = pinOf("l298n", "vs", s);
    expect(vs.label).toBe("+12V");
    expect(vs.kind).toBe("power-in");
    expect(vs.required).toBe(true);
    expect(vs.minInVolts).toBeDefined();
    expect(vs.maxInVolts).toBeDefined();
    expect(vs.drawMa).toBeDefined();

    const five = pinOf("l298n", "5v", s);
    if (s.reg5v) {
      expect(five.kind).toBe("power-out");
      expect(five.volts?.value).toBe(5);
      expect(five.maxCurrentMa).toBeDefined();
      expect(five.required).toBeFalsy();
    } else {
      expect(five.kind).toBe("power-in");
      expect(five.required).toBe(true);
    }

    for (const id of ["ena", "enb"]) {
      const en = pinOf("l298n", id, s);
      expect(en.kind, id).toBe("input");
      if (s.enJumpers) {
        expect(en.required, id).toBeFalsy();
        expect(en.needs, id).toBeUndefined();
      } else {
        expect(en.required, id).toBe(true);
        expect(en.needs, id).toEqual(["pwm"]);
      }
    }

    for (const id of ["in1", "in2", "in3", "in4"]) {
      const p = pinOf("l298n", id, s);
      expect(p.kind, id).toBe("input");
      expect(p.required, id).toBe(true);
      expect(logicVolts(p), id).toBe(5);
      expect(p.tolerant5V, id).toBe(true);
    }
    for (const id of ["out1", "out2", "out3", "out4"]) {
      expect(pinOf("l298n", id, s).kind, id).toBe("motor-out");
    }
  });

  it("tb6612fng", () => {
    expect(getPart("tb6612fng")!.category).toBe("Drivers");
    for (const id of ["pwma", "pwmb"]) {
      expect(pinOf("tb6612fng", id).kind, id).toBe("input");
      expect(pinOf("tb6612fng", id).needs, id).toEqual(["pwm"]);
    }
    expect(pinOf("tb6612fng", "stby").kind).toBe("input");
    expect(pinOf("tb6612fng", "stby").required).toBe(true);
    for (const id of ["ain1", "ain2", "bin1", "bin2", "pwma", "pwmb", "stby"]) {
      expect(follows(pinOf("tb6612fng", id)), id).toBe("vcc");
    }
    for (const id of ["ao1", "ao2", "bo1", "bo2"]) {
      expect(pinOf("tb6612fng", id).kind, id).toBe("motor-out");
    }
    expect(pinOf("tb6612fng", "vm").kind).toBe("power-in");
    expect(pinOf("tb6612fng", "vm").required).toBe(true);
    expect(pinOf("tb6612fng", "vcc").kind).toBe("power-in");
    expect(pinOf("tb6612fng", "vcc").required).toBe(true);
    const grounds = pinsOf("tb6612fng")
      .filter((p) => p.kind === "ground")
      .map((p) => p.id);
    expect(grounds.length).toBeGreaterThan(1);
    expect(sameTie("tb6612fng", grounds)).toBe(true);
  });

  it("bus servo adapter is Waveshare's Bus Servo Adapter (A)", () => {
    const part = getPart("bus-servo-adapter")!;
    expect(part.name).toBe("Bus Servo Adapter (A)");
    expect(part.category).toBe("Drivers");
    expect(part.description).toMatch(/Waveshare Bus Servo Adapter \(A\)/);
    expect(part.alwaysPowered).toBeUndefined();
    expect(defaultSettings(part)).toEqual({ jumper: "a" });
    expect(part.ports).toEqual([
      { id: "servo1", label: "Servo 1", type: "feetech-bus" },
      { id: "servo2", label: "Servo 2", type: "feetech-bus" },
    ]);
    // Jumper on A: the TX/RX header drives the bus. The pins are named from
    // the board's side: "the connection must be RX-RX, TX-TX".
    expect(
      pinsOf("bus-servo-adapter").map((p) => [p.id, p.label, p.kind]),
    ).toEqual([
      ["dc-plus", "DC+", "power-in"],
      ["dc-minus", "DC−", "ground"],
      ["tx", "TX", "input"],
      ["rx", "RX", "output"],
      ["gnd", "GND", "ground"],
      ["servo1-vplus", "Servo 1 V", "power-in"],
      ["servo1-gnd", "Servo 1 G", "ground"],
      ["servo2-vplus", "Servo 2 V", "power-in"],
      ["servo2-gnd", "Servo 2 G", "ground"],
    ]);
    const tx = pinOf("bus-servo-adapter", "tx");
    expect(tx.needs).toEqual(["uart-tx"]);
    expect(logicVolts(tx)).toBe(3.3);
    expect(tx.tolerant5V).toBe(true);
    expect(tx.required).toBe(true);
    const rx = pinOf("bus-servo-adapter", "rx");
    expect(rx.needs).toEqual(["uart-rx"]);
    expect(logicVolts(rx)).toBe(3.3);
    expect(rx.required).toBe(true);
    const dc = pinOf("bus-servo-adapter", "dc-plus");
    expect(dc.required).toBe(true);
    expect(dc.drawMa).toBeUndefined();
    expect(fig(dc.maxInVolts)).toEqual({ value: 12.6, estimate: false });
    expect(pinOf("bus-servo-adapter", "dc-minus").required).toBe(true);
    // B63: the 5.5 × 2.1 mm jack is the same input, but no catalog supply
    // has that plug, so the todo stays and says to draw the supply.
    for (const id of ["dc-plus", "dc-minus"])
      expect(pinOf("bus-servo-adapter", id).todoFix, id).toBe(
        "A supply in its 5.5 × 2.1 mm DC jack is joined to DC+ and DC−. In Vizio, draw the supply and wire it to {pins}.",
      );
    // The bus sockets' V is the DC input itself; their lines pass it through.
    for (const id of ["servo1-vplus", "servo2-vplus"]) {
      expect(pinOf("bus-servo-adapter", id).drawMa, id).toBeUndefined();
      expect(pinOf("bus-servo-adapter", id).required, id).toBeFalsy();
    }
    expect(
      sameTie("bus-servo-adapter", ["dc-plus", "servo1-vplus", "servo2-vplus"]),
    ).toBe(true);
    expect(
      sameTie("bus-servo-adapter", [
        "dc-minus",
        "gnd",
        "servo1-gnd",
        "servo2-gnd",
      ]),
    ).toBe(true);
    // Jumper on B: a computer drives the bus over USB, and TX/RX aren't
    // connected.
    for (const id of ["tx", "rx"]) {
      const p = pinOf("bus-servo-adapter", id, { jumper: "b" });
      expect(p.kind, id).toBe("reserved");
      expect(p.required, id).toBeFalsy();
    }
    expect(part.priceUsd).toBe(5);
    for (const q of ["waveshare", "bus servo", "servo adapter"])
      expect(
        searchParts(q).map((p) => p.id),
        q,
      ).toContain("bus-servo-adapter");
  });
});

describe("sensor facts", () => {
  it("hc-sr04", () => {
    expect(getPart("hc-sr04")!.category).toBe("Sensors");
    expect(getPart("hc-sr04")!.description).toMatch(/HC-SR04P/);
    const echo = pinOf("hc-sr04", "echo");
    expect(echo.label).toBe("Echo");
    expect(echo.kind).toBe("output");
    expect(echo.logic).toEqual({ followsPin: "vcc" });
    const trig = pinOf("hc-sr04", "trig");
    expect(trig.kind).toBe("input");
    expect(trig.required).toBe(true);
    const vcc = pinOf("hc-sr04", "vcc");
    expect(vcc.kind).toBe("power-in");
    expect(vcc.required).toBe(true);
    expect(vcc.minInVolts).toBeDefined();
    expect(vcc.maxInVolts).toBeDefined();
    expect(pinOf("hc-sr04", "gnd").required).toBe(true);
  });

  it("tcrt5000", () => {
    expect(getPart("tcrt5000")!.category).toBe("Sensors");
    const d = pinOf("tcrt5000", "do");
    expect(d.kind).toBe("output");
    expect(d.logic).toEqual({ followsPin: "vcc" });
    expect(d.required).toBe(true);
    const a = pinOf("tcrt5000", "ao");
    expect(a.kind).toBe("output");
    expect(a.required).toBeFalsy();
    expect(pinOf("tcrt5000", "vcc").required).toBe(true);
    expect(pinOf("tcrt5000", "gnd").required).toBe(true);
  });

  it("pi camera module 3", () => {
    const cam = getPart("pi-camera-module-3")!;
    expect(cam.name).toBe("Raspberry Pi Camera Module 3");
    expect(cam.category).toBe("Sensors");
    expect(cam.description).toMatch(/standard field of view/);
    expect(cam.description).not.toMatch(/\bwide\b|NoIR/i);
    expect(cam.priceUsd).toBe(25);
    expect(cam.settings ?? []).toEqual([]);
    expect(cam.ports).toEqual([
      { id: "cam", label: "Camera connector", type: "csi-15", required: true },
    ]);
    const pins = pinsOf("pi-camera-module-3");
    expect(pins.map((p) => [p.id, p.label, p.port?.line, p.kind])).toEqual([
      ["cam-3v3", "3V3", "3v3", "power-in"],
      ["cam-gnd", "GND", "gnd", "ground"],
    ]);
    for (const p of pins) expect(p.port?.id, p.id).toBe("cam");
    expect(fig(pinOf("pi-camera-module-3", "cam-3v3").drawMa)).toEqual({
      value: 250,
      estimate: true,
    });
    expect(searchParts("camera").map((p) => p.id)).toContain(
      "pi-camera-module-3",
    );
    expect(searchParts("raspberry pi camera").map((p) => p.id)).toEqual([
      "pi-camera-module-3",
    ]);
  });

  // The D-Robotics cameras: one required socket per ribbon, a 3.3 V line
  // (estimated draw) and a ground line, named like the boards' socket lines.
  function cameraFacts(
    id: string,
    ports: { id: string; label: string; type: string; worksWith: string[] }[],
  ) {
    const cam = getPart(id)!;
    expect(cam.category).toBe("Sensors");
    expect(cam.settings ?? []).toEqual([]);
    expect(cam.ties ?? []).toEqual([]);
    expect(cam.ports).toEqual(ports.map((p) => ({ ...p, required: true })));
    const lines = pinsOf(id);
    expect(lines.map((p) => [p.id, p.port?.id, p.port?.line, p.kind])).toEqual(
      ports.flatMap((p) => [
        [`${p.id}-3v3`, p.id, "3v3", "power-in"],
        [`${p.id}-gnd`, p.id, "gnd", "ground"],
      ]),
    );
    for (const p of ports)
      expect(fig(pinOf(id, `${p.id}-3v3`).drawMa), p.id).toEqual({
        value: 250,
        estimate: true,
      });
    for (const k of ["d-robotics", "rdk", "horizon", "camera"])
      expect(cam.keywords, k).toContain(k);
    return cam;
  }

  it("rdk x5 camera rs800w", () => {
    const cam = cameraFacts("rdk-x5-camera-rs800w", [
      {
        id: "cam",
        label: "Camera connector",
        type: "csi-15",
        worksWith: ["rdk-x5"],
      },
    ]);
    expect(cam.name).toBe("RDK X5 Camera RS800W");
    expect(cam.description).toMatch(/IMX219/);
    expect(cam.description).toMatch(/120°/);
    expect(cam.priceUsd).toBe(23);
    expect(pinsOf(cam.id).map((p) => p.label)).toEqual(["3V3", "GND"]);
  });

  it("rdk x3 camera rs400w and rs800w", () => {
    const x3 = (id: string) =>
      cameraFacts(id, [
        {
          id: "cam",
          label: "Camera connector",
          type: "csi-24",
          worksWith: ["rdk-x3", "rdk-x3-module"],
        },
      ]);
    const rs400 = x3("rdk-x3-camera-rs400w");
    expect(rs400.name).toBe("RDK X3 Camera RS400W");
    expect(rs400.description).toMatch(/GC4663/);
    expect(rs400.priceUsd).toBe(14);
    const rs800 = x3("rdk-x3-camera-rs800w");
    expect(rs800.name).toBe("RDK X3 Camera RS800W");
    expect(rs800.description).toMatch(/IMX219/);
    expect(rs800.description).toMatch(/77°/);
    expect(rs800.priceUsd).toBe(18);
  });

  it("rdk stereo camera module takes both RDK X5 camera sockets", () => {
    const cam = cameraFacts("rdk-stereo-camera", [
      { id: "j1", label: "J1", type: "csi-22", worksWith: ["rdk-x5"] },
      { id: "j2", label: "J2", type: "csi-22", worksWith: ["rdk-x5"] },
    ]);
    expect(cam.name).toBe("RDK Stereo Camera Module");
    expect(cam.description).toMatch(/SC230AI/);
    expect(cam.priceUsd).toBe(40);
    expect(pinsOf(cam.id).map((p) => p.label)).toEqual([
      "J1 3V3",
      "J1 GND",
      "J2 3V3",
      "J2 GND",
    ]);
  });

  it("searching finds the D-Robotics cameras", () => {
    const ids = (q: string) => searchParts(q).map((p) => p.id);
    expect(ids("rdk camera")).toEqual([
      "rdk-x5-camera-rs800w",
      "rdk-x3-camera-rs400w",
      "rdk-x3-camera-rs800w",
      "rdk-stereo-camera",
      // Yahboom's camera is made for the RDK boards too.
      "yahboom-imx219-camera",
      "rdk-x3-camera-adapter",
      "rdk-s100-camera-board",
    ]);
    expect(ids("stereo")).toEqual(["rdk-stereo-camera"]);
    expect(ids("imx219")).toEqual([
      "rdk-x5-camera-rs800w",
      "rdk-x3-camera-rs800w",
      "yahboom-imx219-camera",
    ]);
    expect(ids("rs800w")).toEqual([
      "rdk-x5-camera-rs800w",
      "rdk-x3-camera-rs800w",
    ]);
  });

  // Ruling R9: Yahboom's IMX219, the variant whose maker documents the RDK
  // S100. Its own 15-pin socket has power on pin 1, and its 22-pin to 15-pin
  // ribbon comes with it.
  it("yahboom imx219 camera", () => {
    const id = "yahboom-imx219-camera";
    const cam = getPart(id)!;
    // "IMX219" leads the name, so a narrow part box never cuts it off.
    expect(cam.name).toBe("Yahboom IMX219 Camera");
    expect(cam.category).toBe("Sensors");
    expect(cam.settings ?? []).toEqual([]);
    expect(cam.ties ?? []).toEqual([]);
    expect(cam.priceUsd).toBe(18);
    expect(cam.description).toMatch(/IMX219/);
    expect(cam.description).toMatch(/77°/);
    expect(cam.ports).toEqual([
      {
        id: "cam",
        label: "Camera connector",
        type: "csi-15",
        required: true,
        worksWith: ["rdk-x5", "rdk-s100"],
      },
    ]);
    expect(
      pinsOf(id).map((p) => [p.id, p.label, p.kind, p.port?.id, p.port?.line]),
    ).toEqual([
      ["cam-3v3", "3V3", "power-in", "cam", "3v3"],
      ["cam-gnd", "GND", "ground", "cam", "gnd"],
    ]);
    expect(pinOf(id, "cam-3v3").required).toBe(true);
    expect(fig(pinOf(id, "cam-3v3").drawMa)).toEqual({
      value: 250,
      estimate: true,
    });
    for (const k of ["yahboom", "imx219", "camera", "rdk", "s100", "x5"])
      expect(cam.keywords, k).toContain(k);
  });

  // Ruling R10: the D457 as documented. Seeed's 4-in-1 cable joins it to the
  // RDK S100 camera board.
  it("realsense d457", () => {
    const id = "realsense-d457";
    const cam = getPart(id)!;
    expect(cam.name).toBe("Intel RealSense Depth Camera D457");
    expect(cam.category).toBe("Sensors");
    expect(cam.description).toContain("Seeed Mini-Fakra 4-in-1 Cable");
    expect(cam.description).not.toContain("isn't in the catalog");
    expect(cam.settings ?? []).toEqual([]);
    expect(cam.ties ?? []).toEqual([]);
    expect(cam.priceUsd).toBe(599);
    expect(cam.ports).toEqual([
      { id: "gmsl", label: "GMSL (FAKRA)", type: "fakra-c", required: true },
    ]);
    expect(PORT_TYPE_LABEL["fakra-c"]).toBe("FAKRA connector (C-code, blue)");
    expect(
      pinsOf(id).map((p) => [p.id, p.label, p.kind, p.port?.id, p.port?.line]),
    ).toEqual([
      ["gmsl-12v", "GMSL 12V", "power-in", "gmsl", "12v"],
      ["gmsl-gnd", "GMSL GND", "ground", "gmsl", "gnd"],
    ]);
    const v = pinOf(id, "gmsl-12v");
    expect(v.required).toBe(true);
    expect(fig(v.drawMa)).toEqual({ value: 300, estimate: false });
    expect(fig(v.minInVolts)).toEqual({ value: 10.8, estimate: false });
    expect(fig(v.maxInVolts)).toEqual({ value: 13.2, estimate: false });
    // No USB-C port: it plugs into nothing in the catalog.
    expect((cam.ports ?? []).some((p) => p.type === "usb-c")).toBe(false);
    for (const k of ["intel", "realsense", "d457", "depth", "gmsl", "fakra"])
      expect(cam.keywords, k).toContain(k);
  });

  it("ld19 lidar", () => {
    const part = getPart("ld19-lidar")!;
    expect(part.name).toBe("LD19 LiDAR");
    expect(part.category).toBe("Sensors");
    expect(part.description).toMatch(/LDROBOT LD19/);
    expect(part.settings).toBeUndefined();
    expect(part.ports).toBeUndefined();
    // The datasheet's four pins, in its order, labelled as printed.
    expect(pinsOf("ld19-lidar").map((p) => [p.id, p.label, p.kind])).toEqual([
      ["tx", "Tx", "output"],
      ["pwm", "PWM", "input"],
      ["gnd", "GND", "ground"],
      ["p5v", "P5V", "power-in"],
    ]);
    const tx = pinOf("ld19-lidar", "tx");
    expect(tx.needs).toEqual(["uart-rx"]);
    expect(logicVolts(tx)).toBe(3.3);
    expect(tx.required).toBe(true);
    const pwm = pinOf("ld19-lidar", "pwm");
    expect(logicVolts(pwm)).toBe(3.3);
    expect(pwm.tolerant5V).toBe(false);
    expect(pwm.needs).toEqual(["pwm"]);
    // B62: "When external speed control is not used, the PWM pin must be
    // grounded" (datasheet V2.5, 3.1), so a free PWM is a todo.
    expect(pwm.required).toBe(true);
    expect(pwm.todoFix).toBe(
      "Ground PWM if you don't drive it: the LD19 datasheet says it must be grounded.",
    );
    const required = pinsOf("ld19-lidar")
      .filter((p) => p.required)
      .map((p) => p.id)
      .sort();
    expect(required).toEqual(["gnd", "p5v", "pwm", "tx"]);
    // B60: a live listing of DFRobot's LD19 kit (with adapter board), not
    // Waveshare's discontinued kit.
    expect(part.priceUsd).toBe(141);
    expect(part.sources).toContain(
      "https://www.robotshop.com/products/dfrobot-dtof-ld19-laser-lidar-sensor-kit-12m",
    );
    expect(part.sources).not.toContain(
      "https://www.waveshare.com/dtof-lidar-ld19.htm",
    );
    expect(searchParts("lidar").map((p) => p.id)).toEqual(["ld19-lidar"]);
    expect(searchParts("ldrobot").map((p) => p.id)).toEqual(["ld19-lidar"]);
    expect(part.keywords).not.toContain("d500");
  });

  it("the 2026-11-11 sensors and inputs: pin order as printed, and what each signal is", () => {
    const labels = (id: string) => pinsOf(id).map((x) => x.label);
    expect(labels("vl53l0x")).toEqual(["VIN", "2v8", "GND", "GPIO", "SHDN", "SCL", "SDA"]);
    expect(labels("pir-hc-sr501")).toEqual(["VCC", "OUT", "GND"]);
    expect(labels("dht22")).toEqual(["VCC", "DATA", "GND"]);
    expect(labels("gps-neo6m")).toEqual(["VCC", "RxD", "TxD", "GND"]);
    expect(labels("joystick-ky023")).toEqual(["GND", "+5V", "VRx", "VRy", "SW"]);
    expect(labels("potentiometer-10k")).toEqual(["1", "2", "3"]);
    expect(labels("rotary-encoder-ky040")).toEqual(["GND", "+", "SW", "DT", "CLK"]);
    // I2C on the time-of-flight sensor, at Vin's level.
    expect(pinOf("vl53l0x", "scl").needs).toEqual(["i2c-scl"]);
    expect(pinOf("vl53l0x", "sda").needs).toEqual(["i2c-sda"]);
    expect(pinOf("vl53l0x", "sda").logic).toEqual({ followsPin: "vin" });
    // The PIR's output is 3.3 V whatever its supply; it needs at least 4.5 V.
    expect(pinOf("pir-hc-sr501", "out").logic).toMatchObject({ value: 3.3 });
    expect(pinOf("pir-hc-sr501", "vcc").minInVolts?.value).toBe(4.5);
    // The DHT22's one wire: the sensor answers on it, and the board must be able to drive it.
    expect(pinOf("dht22", "data")).toMatchObject({ kind: "output", needs: ["out"], logic: { followsPin: "vcc" }, required: true });
    // The GPS sends on TxD; RxD is optional and 5 V safe.
    expect(pinOf("gps-neo6m", "txd")).toMatchObject({ kind: "output", required: true });
    expect(pinOf("gps-neo6m", "rxd").tolerant5V).toBe(true);
    expect(pinOf("gps-neo6m", "rxd").required).toBeFalsy();
    // Analog outputs follow their supply.
    for (const [id, pin] of [["joystick-ky023", "vrx"], ["joystick-ky023", "vry"], ["potentiometer-10k", "wiper"]] as const)
      expect(pinOf(id, pin), `${id} ${pin}`).toMatchObject({ kind: "output", analogOut: true, logic: { followsPin: "vcc" } });
    // The two push switches only pull SW to ground: an output with no level of its own, and optional.
    for (const id of ["joystick-ky023", "rotary-encoder-ky040"]) {
      const sw = pinOf(id, "sw");
      expect([sw.kind, sw.logic, sw.required], id).toEqual(["output", undefined, undefined]);
      expect(getPart(id)!.switches, id).toBeUndefined();
    }
    for (const id of ["dt", "clk"]) expect(pinOf("rotary-encoder-ky040", id)).toMatchObject({ kind: "output", required: true });
  });

  it("ws2812b strip: its draw follows the number of LEDs, and DIN needs 0.7 of its supply", () => {
    expect(getPart("ws2812b-strip")!.category).toBe("Helpers");
    expect(pinOf("ws2812b-strip", "5v").drawMa?.value).toBe(480); // 8 LEDs at 60 mA
    expect(pinOf("ws2812b-strip", "5v", { leds: 1 }).drawMa?.value).toBe(60);
    expect(pinOf("ws2812b-strip", "5v", { leds: 60 }).drawMa?.value).toBe(3600);
    expect(pinOf("ws2812b-strip", "5v", { leds: 60 }).typicalMa?.value).toBe(1200);
    const din = pinOf("ws2812b-strip", "din");
    expect(din.kind).toBe("input");
    expect(din.logic).toEqual({ followsPin: "5v" });
    expect(din.minHigh).toEqual({ ofLevel: { value: 0.7, source: "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf" } });
    expect(din.needs).toEqual(["out"]);
    expect(pinOf("ws2812b-strip", "dout").required).toBeFalsy();
    expect(pinsOf("ws2812b-strip").filter((x) => x.required).map((x) => x.id)).toEqual(["5v", "din", "gnd"]);
  });

  it("led with resistor and passive buzzer: a signal leg and a ground leg, no figures claimed", () => {
    for (const [id, signal, ground] of [["led-5mm", "anode", "cathode"], ["buzzer-ky006", "s", "gnd"]] as const) {
      expect(getPart(id)!.category, id).toBe("Helpers");
      expect(pinsOf(id).map((x) => x.id), id).toEqual([signal, ground]);
      const s = pinOf(id, signal);
      expect([s.kind, s.needs, s.tolerant5V, s.required], id).toEqual(["input", ["out"], true, true]);
      expect(s.logic, id).toBeUndefined();
      expect(pinOf(id, ground).kind, id).toBe("ground");
      expect(getPart(id)!.sources, id).toHaveLength(1);
    }
    expect(pinOf("led-5mm", "anode").label).toBe("+");
    expect(pinOf("buzzer-ky006", "s").label).toBe("S");
  });

  it("drv8833 and the n20 gear motor with encoder", () => {
    expect(getPart("drv8833")!.category).toBe("Drivers");
    // No logic supply pin: the inputs claim no level, take 5 V, and SLP must be wired.
    for (const id of ["ain1", "ain2", "bin1", "bin2", "slp"]) {
      const pin = pinOf("drv8833", id);
      expect([pin.kind, pin.logic, pin.tolerant5V, pin.required], id).toEqual(["input", undefined, true, true]);
    }
    expect(pinOf("drv8833", "flt")).toMatchObject({ kind: "output" });
    expect(pinOf("drv8833", "flt").required).toBeFalsy();
    for (const id of ["aout1", "aout2", "bout1", "bout2"])
      expect(pinOf("drv8833", id), id).toMatchObject({ kind: "motor-out", drawsFrom: { pins: ["vm"], converter: "linear" } });
    const motor = getPart("n20-encoder-motor")!;
    expect(motor.category).toBe("Motors");
    expect(pinsOf("n20-encoder-motor").map((x) => x.label)).toEqual(["M+", "M−", "ENC VCC", "ENC GND", "A", "B"]);
    for (const id of ["m1", "m2"]) expect(pinOf("n20-encoder-motor", id)).toMatchObject({ kind: "motor-in", required: true });
    // The encoder is optional: the motor runs without it.
    for (const id of ["enc_vcc", "enc_gnd", "enc_a", "enc_b"]) expect(pinOf("n20-encoder-motor", id).required, id).toBeFalsy();
    for (const id of ["enc_a", "enc_b"]) expect(pinOf("n20-encoder-motor", id)).toMatchObject({ kind: "output", logic: { followsPin: "enc_vcc" } });
  });

  it("pca9685 (Adafruit 16-channel servo driver)", () => {
    const part = getPart("pca9685")!;
    expect(part.category).toBe("Drivers");
    // The control header in its printed order, then the sixteen outputs.
    expect(pinsOf("pca9685").slice(0, 6).map((x) => x.label)).toEqual(["GND", "OE", "SCL", "SDA", "VCC", "V+"]);
    const outs = pinsOf("pca9685").filter((x) => x.kind === "output");
    expect(outs.map((x) => x.id)).toEqual(Array.from({ length: 16 }, (_, n) => `pwm${n}`));
    for (const o of outs) expect(o.logic, o.id).toEqual({ followsPin: "vcc" });
    for (const id of ["scl", "sda"]) {
      const pin = pinOf("pca9685", id);
      expect(pin.needs, id).toEqual([id === "scl" ? "i2c-scl" : "i2c-sda"]);
      expect(pin.pullUp, id).toBe(true);
      expect(pin.tolerant5V, id).toBe(true);
      expect(pin.logic, id).toEqual({ followsPin: "vcc" });
    }
    expect(pinsOf("pca9685").filter((x) => x.required).map((x) => x.id)).toEqual(["gnd", "scl", "sda", "vcc"]);
    // V+ is passed through to the servos and not used by the chip: no draw, 12 V at most.
    const vplus = pinOf("pca9685", "vplus");
    expect(vplus.kind).toBe("power-in");
    expect(vplus.drawMa).toBeUndefined();
    expect(vplus.maxInVolts?.value).toBe(12);
    expect(pinOf("pca9685", "oe").required).toBeFalsy();
  });

  it("bme280 (Adafruit breakout)", () => {
    const part = getPart("bme280")!;
    expect(part.category).toBe("Sensors");
    // Header order as printed on the board.
    expect(pinsOf("bme280").map((x) => x.label)).toEqual(["VIN", "3Vo", "GND", "SCK", "SDO", "SDI", "CS"]);
    const sck = pinOf("bme280", "sck");
    expect(sck.kind).toBe("input");
    expect(sck.needs).toEqual(["i2c-scl"]);
    const sdi = pinOf("bme280", "sdi");
    expect(sdi.needs).toEqual(["i2c-sda"]);
    // Level-shifted to Vin's level and safe at 5 V; no pull-ups are claimed (the guide names none).
    for (const id of ["sck", "sdi", "sdo", "cs"]) {
      const pin = pinOf("bme280", id);
      expect(pin.logic, id).toEqual({ followsPin: "vin" });
      expect(pin.tolerant5V, id).toBe(true);
      expect(pin.pullUp, id).toBeUndefined();
    }
    expect(pinsOf("bme280").filter((x) => x.required).map((x) => x.id)).toEqual(["vin", "gnd", "sck", "sdi"]);
    const out = pinOf("bme280", "3vo");
    expect(out.kind).toBe("power-out");
    expect(out.drawsFrom).toEqual({ pins: ["vin"], converter: "linear" });
    expect(part.sources).toHaveLength(2);
  });

  it("bh1750 (GY-302 module)", () => {
    const part = getPart("bh1750")!;
    expect(part.category).toBe("Sensors");
    expect(pinsOf("bh1750").map((x) => x.label)).toEqual(["VCC", "GND", "SCL", "SDA", "ADDR"]);
    expect(pinOf("bh1750", "scl").needs).toEqual(["i2c-scl"]);
    expect(pinOf("bh1750", "sda").needs).toEqual(["i2c-sda"]);
    // AZ-Delivery: "From 3.3V to 5V DC", "190μA (max)"; ROHM's 120 µA is the chip's, so an estimate.
    const vcc = pinOf("bh1750", "vcc");
    expect([vcc.minInVolts?.value, vcc.maxInVolts?.value, vcc.drawMa?.value, vcc.drawMa?.estimate]).toEqual([3.3, 5, 0.19, undefined]);
    expect([vcc.typicalMa?.value, vcc.typicalMa?.estimate]).toEqual([0.12, true]);
    // Levels follow VCC; no pull-ups and no 5 V tolerance are claimed (no document says either).
    for (const id of ["scl", "sda", "addr"]) {
      const pin = pinOf("bh1750", id);
      expect(pin.logic, id).toEqual({ followsPin: "vcc" });
      expect(pin.tolerant5V, id).toBeUndefined();
      expect(pin.pullUp, id).toBeUndefined();
    }
    // ADDR: "VAH 0.7 * VCC" (ROHM). SDA and SCL read 0.7 x DVI, and no document says what the module
    // ties DVI to, so they carry no threshold (a guessed one could warn about a bus that is fine).
    const level = (id: string) => (pinOf("bh1750", id).minHigh as { ofLevel: { value: number; estimate?: boolean } }).ofLevel;
    expect([level("addr").value, level("addr").estimate]).toEqual([0.7, undefined]);
    for (const id of ["scl", "sda"]) expect(pinOf("bh1750", id).minHigh, id).toBeUndefined();
    for (const id of ["scl", "sda"]) expect(pinOf("bh1750", id).tieHigh, id).toBeUndefined();
    // ADDR may go to the module's own VCC, which is what picks the second address (R218).
    expect(pinOf("bh1750", "addr").tieHigh).toMatchObject({ sameAs: "vcc" });
    expect(pinsOf("bh1750").filter((x) => x.required).map((x) => x.id)).toEqual(["vcc", "gnd", "scl", "sda"]);
    expect(part.sources).toHaveLength(2);
  });

  it("ds3231 (Adafruit RTC breakout)", () => {
    const part = getPart("ds3231")!;
    expect(part.category).toBe("Helpers");
    expect(pinsOf("ds3231").map((x) => x.label)).toEqual(["Vin", "GND", "SCL", "SDA", "BAT", "32K", "SQW", "RST"]);
    // Adafruit: "2.3V to 5.5V"; the data sheet's "VCC 2.3 3.3 5.5".
    const vin = pinOf("ds3231", "vin");
    expect([vin.minInVolts?.value, vin.maxInVolts?.value, vin.minInVolts?.estimate, vin.maxInVolts?.estimate]).toEqual([2.3, 5.5, undefined, undefined]);
    // The chip's "650 µA max" conversion current and "170 µA max" standby current: the chip's, so estimates.
    expect([vin.drawMa?.value, vin.drawMa?.estimate, vin.typicalMa?.value, vin.typicalMa?.estimate]).toEqual([0.65, true, 0.17, true]);
    // SCL and SDA: "a 10K pullup resistor to Vin" (Adafruit); "VIH 0.7 x VCC" (data sheet, not an estimate).
    for (const [id, need] of [["scl", "i2c-scl"], ["sda", "i2c-sda"]] as const) {
      const pin = pinOf("ds3231", id);
      expect(pin.needs, id).toEqual([need]);
      expect(pin.pullUp, id).toBe(true);
      expect(pin.required, id).toBe(true);
      expect(pin.logic, id).toEqual({ followsPin: "vin" });
      const level = (pin.minHigh as { ofLevel: { value: number; estimate?: boolean } }).ofLevel;
      expect([level.value, level.estimate], id).toEqual([0.7, undefined]);
      expect(pin.tolerant5V, id).toBeUndefined();
      expect(pin.tieHigh, id).toBeUndefined();
    }
    // BAT: "VBat can be between 2.3V and 5.5V"; optional, and no current figure.
    const bat = pinOf("ds3231", "bat");
    expect([bat.kind, bat.minInVolts?.value, bat.maxInVolts?.value, bat.required, bat.drawMa, bat.typicalMa]).toEqual(["power-in", 2.3, 5.5, undefined, undefined, undefined]);
    // 32K, SQW and RST are open drain: outputs with no level of their own, as the DRV8833's FLT; all optional.
    for (const id of ["32k", "sqw", "rst"]) {
      const pin = pinOf("ds3231", id);
      expect([pin.kind, pin.logic, pin.required, pin.pullUp, pin.minHigh], id).toEqual(["output", undefined, undefined, undefined, undefined]);
    }
    expect(pinsOf("ds3231").filter((x) => x.required).map((x) => x.id)).toEqual(["vin", "gnd", "scl", "sda"]);
    expect(part.sources).toHaveLength(3);
  });

  it("mpu6050 gy-521", () => {
    expect(getPart("mpu6050-gy521")!.category).toBe("Sensors");
    const sda = pinOf("mpu6050-gy521", "sda");
    expect(sda.kind).toBe("input");
    expect(sda.needs).toEqual(["i2c-sda"]);
    expect(logicVolts(sda)).toBe(3.3);
    const scl = pinOf("mpu6050-gy521", "scl");
    expect(scl.kind).toBe("input");
    expect(scl.needs).toEqual(["i2c-scl"]);
    expect(logicVolts(scl)).toBe(3.3);
    const required = pinsOf("mpu6050-gy521")
      .filter((p) => p.required)
      .map((p) => p.id)
      .sort();
    expect(required).toEqual(["gnd", "scl", "sda", "vcc"]);
  });
});

describe("power and helper facts", () => {
  it.each([
    ["aa-pack-4", "alkaline", 6.0],
    ["aa-pack-4", "nimh", 4.8],
    ["aa-pack-6", "alkaline", 9.0],
    ["aa-pack-6", "nimh", 7.2],
  ])("%s with %s cells", (id, cells, volts) => {
    const part = getPart(id)!;
    expect(part.category).toBe("Power");
    expect(part.alwaysPowered).toBe(true);
    expect(defaultSettings(part).cells).toBe("alkaline");
    const plus = pinOf(id, "plus", { cells });
    expect(plus.label).toBe("+");
    expect(plus.kind).toBe("power-out");
    expect(plus.volts?.value).toBeCloseTo(volts, 5);
    expect(plus.maxCurrentMa).toBeDefined();
    expect(pinOf(id, "minus", { cells }).kind).toBe("ground");
  });

  // A12: an unknown cell type is a programmer error, not a silent alkaline.
  it("pack volts and budget throw on an unknown cell type", () => {
    expect(() => packVolts(4, "lithium")).toThrow(/lithium/);
    expect(() => packBudget(undefined)).toThrow(/undefined/);
    expect(() => packVolts(4, "toString")).toThrow();
    // A cell setting that stopped being a choice would leave no options to
    // try, and the loop below would pass on nothing.
    expect(CELL_SETTING.type).toBe("choice");
    if (CELL_SETTING.type !== "choice") return;
    expect(CELL_SETTING.options.length).toBeGreaterThan(0);
    for (const o of CELL_SETTING.options) {
      expect(packVolts(4, o.value).value, o.value).toBeGreaterThan(0);
      expect(packBudget(o.value).value, o.value).toBeGreaterThan(0);
    }
  });

  it("lipo 2s", () => {
    const part = getPart("lipo-2s")!;
    expect(part.alwaysPowered).toBe(true);
    const plus = pinOf("lipo-2s", "plus");
    expect(plus.kind).toBe("power-out");
    expect(plus.volts?.value).toBe(7.4);
    expect(plus.maxVolts?.value).toBe(8.4);
    expect(pinOf("lipo-2s", "minus").kind).toBe("ground");
  });

  it("lm2596 output follows its setting", () => {
    const part = getPart("lm2596")!;
    expect(part.category).toBe("Power");
    expect(defaultSettings(part).outVolts).toBe(5);
    expect(pinOf("lm2596", "out_plus").kind).toBe("power-out");
    expect(pinOf("lm2596", "out_plus").volts?.value).toBe(5);
    expect(pinOf("lm2596", "out_plus", { outVolts: 3.3 }).volts?.value).toBe(
      3.3,
    );
    expect(pinOf("lm2596", "in_plus").kind).toBe("power-in");
    expect(pinOf("lm2596", "in_plus").required).toBe(true);
    // The input has to sit above the output it's set to.
    expect(
      pinOf("lm2596", "in_plus", { outVolts: 12 }).minInVolts!.value,
    ).toBeGreaterThan(12);
    expect(sameTie("lm2596", ["in_minus", "out_minus"])).toBe(true);
  });

  it("push button has four contact legs, tied 1-2 and 3-4, and no figures", () => {
    const part = getPart("push-button-6mm")!;
    expect(part.name).toBe("Push button (6x6 mm)");
    expect(part.category).toBe("Helpers");
    expect(part.settings ?? []).toEqual([]);
    expect(part.ties).toEqual([
      ["p1", "p2"],
      ["p3", "p4"],
    ]);
    const pins = pinsOf(part.id);
    expect(pins.map((p) => [p.id, p.label, p.kind, p.side])).toEqual([
      ["p1", "1", "contact", "left"],
      ["p2", "2", "contact", "left"],
      ["p3", "3", "contact", "right"],
      ["p4", "4", "contact", "right"],
    ]);
    expect(sameTie(part.id, ["p1", "p2"])).toBe(true);
    expect(sameTie(part.id, ["p3", "p4"])).toBe(true);
    expect(sameTie(part.id, ["p1", "p3"])).toBe(false);
    for (const p of pins) {
      expect(p.required).toBeUndefined();
      expect(p.volts ?? p.drawMa ?? p.logic ?? p.minInVolts).toBeUndefined();
    }
    expect(part.priceUsd).toBe(0.1);
  });

  it("the OLED, HC-05 and relay module facts", () => {
    const oled = getPart("ssd1306-oled-i2c")!;
    expect(oled.category).toBe("Displays");
    const oledPins = pinsOf(oled.id);
    expect(oledPins.map((p) => p.id)).toEqual(["gnd", "vcc", "scl", "sda"]);
    const vcc = oledPins.find((p) => p.id === "vcc")!;
    expect([vcc.minInVolts?.value, vcc.maxInVolts?.value, vcc.drawMa?.value]).toEqual([3.3, 5.5, 20]);
    for (const id of ["scl", "sda"]) {
      const p = oledPins.find((q) => q.id === id)!;
      expect([p.pullUp, p.tolerant5V, p.required]).toEqual([true, true, true]);
      expect(p.needs).toEqual([id === "sda" ? "i2c-sda" : "i2c-scl"]);
    }

    const hc = getPart("hc05-bluetooth")!;
    expect(hc.category).toBe("Helpers");
    const hcPins = pinsOf(hc.id);
    expect(hcPins.map((p) => p.id)).toEqual(["state", "rxd", "txd", "gnd", "vcc", "en"]);
    const rxd = hcPins.find((p) => p.id === "rxd")!;
    expect([rxd.kind, rxd.tolerant5V, rxd.required, rxd.logic]).toEqual([
      "input",
      false,
      true,
      expect.objectContaining({ value: 3.3 }),
    ]);
    expect(rxd.needs).toBeUndefined();
    expect(hcPins.find((p) => p.id === "txd")!.needs).toBeUndefined();
    const hv = hcPins.find((p) => p.id === "vcc")!;
    expect([hv.minInVolts?.value, hv.maxInVolts?.value, hv.drawMa?.value]).toEqual([3.6, 6, 45]);
    expect(hcPins.find((p) => p.id === "en")!.required).toBeUndefined();

    const relay = getPart("relay-module-5v-1ch")!;
    expect(relay.category).toBe("Helpers");
    expect(relay.ties).toBeUndefined();
    const rPins = pinsOf(relay.id);
    expect(rPins.map((p) => p.id)).toEqual(["in", "vcc", "gnd", "com", "no", "nc"]);
    const inPin = rPins.find((p) => p.id === "in")!;
    expect([inPin.kind, inPin.logic, inPin.tolerant5V, inPin.required, inPin.needs]).toEqual([
      "input",
      { followsPin: "vcc" },
      true,
      true,
      undefined,
    ]);
    const rv = rPins.find((p) => p.id === "vcc")!;
    expect([rv.minInVolts?.value, rv.maxInVolts?.value, rv.drawMa?.value]).toEqual([4.5, 5.5, 90]);
    for (const id of ["com", "no", "nc"]) {
      const p = rPins.find((q) => q.id === id)!;
      expect(p.kind).toBe("contact");
      expect(p.required).toBeUndefined();
    }
  });

  it("the A4988 and the NEMA 17 facts", () => {
    const drv = getPart("a4988")!;
    expect(drv.category).toBe("Drivers");
    expect(drv.ties).toEqual([["gnd1", "gnd2"]]);
    const pins = pinsOf(drv.id);
    expect(pins.map((p) => p.label)).toEqual([
      "EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR",
      "VMOT", "GND", "2B", "2A", "1A", "1B", "VDD", "GND",
    ]);
    const get = (id: string) => pins.find((p) => p.id === id)!;
    for (const id of ["step", "dir", "rst", "slp"]) {
      expect([get(id).kind, get(id).required, get(id).logic, get(id).tolerant5V], id).toEqual([
        "input", true, { followsPin: "vdd" }, true,
      ]);
      expect(get(id).needs, id).toBeUndefined();
    }
    for (const id of ["en", "ms1", "ms2", "ms3"]) {
      expect(get(id).required, id).toBeUndefined();
    }
    expect(get("rst").todoFix).toBe(
      "Wire RST to SLP's net, or both to a board pin you set HIGH in code.",
    );
    expect(get("slp").todoFix).toBe(get("rst").todoFix);
    for (const id of ["out1a", "out1b", "out2a", "out2b"]) {
      expect(get(id).kind, id).toBe("motor-out");
      expect(get(id).drawsFrom, id).toEqual({ pins: ["vmot"], converter: "linear" });
    }
    expect(get("vmot").typicalMa?.estimate).toBe(true);
    expect(get("vdd").typicalMa?.estimate).toBe(true);

    const motor = getPart("nema17-stepper")!;
    expect(motor.category).toBe("Motors");
    expect(motor.ties).toBeUndefined();
    const mp = pinsOf(motor.id);
    expect(mp.map((p) => [p.id, p.label, p.kind, p.required])).toEqual([
      ["a1", "A+", "motor-in", true],
      ["a2", "A\u2212", "motor-in", true],
      ["b1", "B+", "motor-in", true],
      ["b2", "B\u2212", "motor-in", true],
    ]);
    for (const p of mp) {
      expect([p.drawMa?.value, p.typicalMa?.value, p.drawMa?.estimate], p.id).toEqual([1680, 1680, true]);
    }
  });

  it("level shifter channels follow their rail", () => {
    expect(getPart("level-shifter-bss138")!.category).toBe("Helpers");
    for (let n = 1; n <= 4; n++) {
      const hv = pinOf("level-shifter-bss138", `hv${n}`);
      expect(hv.kind).toBe("shifted");
      expect(hv.logic).toEqual({ followsPin: "hv" });
      const lv = pinOf("level-shifter-bss138", `lv${n}`);
      expect(lv.kind).toBe("shifted");
      expect(lv.logic).toEqual({ followsPin: "lv" });
    }
    expect(sameTie("level-shifter-bss138", ["gnd1", "gnd2"])).toBe(true);
  });

  it("rdk x3 camera adapter passes 3.3 V and ground from its 24-pin tail to its 15-pin socket", () => {
    const part = getPart("rdk-x3-camera-adapter")!;
    expect(part.name).toBe("RDK X3 Camera Adapter");
    expect(part.category).toBe("Helpers");
    expect(part.settings ?? []).toEqual([]);
    expect(part.poweredBySetting).toBeUndefined();
    // Both sides are required: the adapter only works with both plugged in.
    expect(part.ports).toEqual([
      {
        id: "csi24",
        label: "24PIN",
        type: "csi-24",
        required: true,
        worksWith: ["rdk-x3"],
      },
      { id: "csi15", label: "15PIN", type: "csi-15", required: true },
    ]);
    const lines = pinsOf(part.id);
    expect(
      lines.map((p) => [p.id, p.label, p.port?.id, p.port?.line, p.kind]),
    ).toEqual([
      ["csi24-3v3", "24PIN 3V3", "csi24", "3v3", "power-in"],
      ["csi24-gnd", "24PIN GND", "csi24", "gnd", "ground"],
      ["csi15-3v3", "15PIN 3V3", "csi15", "3v3", "power-in"],
      ["csi15-gnd", "15PIN GND", "csi15", "gnd", "ground"],
    ]);
    // A plain pass-through: no figures, nothing required, never powers itself.
    for (const p of lines) {
      expect(figures(p), p.id).toEqual([]);
      expect(p.required, p.id).toBeUndefined();
      expect(p.powersPart, p.id).toBeUndefined();
    }
    expect(part.ties).toEqual([
      ["csi24-3v3", "csi15-3v3"],
      ["csi24-gnd", "csi15-gnd"],
    ]);
    for (const k of [
      "d-robotics",
      "rdk",
      "x3",
      "camera",
      "adapter",
      "15-pin",
      "24-pin",
    ])
      expect(part.keywords, k).toContain(k);
    expect(part.description).toMatch(/24-pin/);
    expect(part.description).toMatch(/15-pin/);
    expect(part.priceUsd).toBe(4);
    expect(searchParts("camera adapter").map((p) => p.id)).toEqual([
      "rdk-x3-camera-adapter",
    ]);
  });
});

describe("rdk x5 power parts", () => {
  it("rdk x5 power adapter gives 5 V, up to 5.1 V, 5 A on its attached USB-C cable", () => {
    const part = getPart("rdk-x5-power-adapter")!;
    expect(part.name).toBe("RDK X5 Power Adapter");
    expect(part.category).toBe("Power");
    expect(part.alwaysPowered).toBe(true);
    expect(part.settings ?? []).toEqual([]);
    expect(part.poweredBySetting).toBeUndefined();
    // Not required: an adapter lying on the bench is not a mistake. Any
    // USB-C board may take it.
    expect(part.ports).toEqual([
      { id: "usb", label: "USB-C", type: "usb-c", madeFor: ["rdk-x5"] },
    ]);
    const lines = pinsOf(part.id);
    expect(
      lines.map((p) => [p.id, p.label, p.port?.id, p.port?.line, p.kind]),
    ).toEqual([
      ["usb-vbus", "USB-C VBUS", "usb", "vbus", "power-out"],
      ["usb-gnd", "USB-C GND", "usb", "gnd", "ground"],
    ]);
    const vbus = pinOf(part.id, "usb-vbus");
    expect(fig(vbus.volts)).toEqual({ value: 5, estimate: false });
    expect(fig(vbus.maxVolts)).toEqual({ value: 5.1, estimate: false });
    expect(fig(vbus.maxCurrentMa)).toEqual({ value: 5000, estimate: false });
    for (const p of lines) expect(p.required, p.id).toBeUndefined();
    for (const k of [
      "d-robotics",
      "rdk",
      "horizon",
      "x5",
      "power adapter",
      "power supply",
      "usb-c",
      "charger",
    ])
      expect(part.keywords, k).toContain(k);
    expect(part.description).toMatch(/27 W/);
    expect(part.description).toMatch(/CN, US, EU or UK plug/);
    expect(part.priceUsd).toBe(7);
    expect(searchParts("x5 power adapter").map((p) => p.id)).toEqual([
      "rdk-x5-power-adapter",
    ]);
  });

  it("rdk x5 poe module mounts on the X5's PoE header and gives 5 V, 4.5 A", () => {
    const part = getPart("rdk-x5-poe-module")!;
    expect(part.name).toBe("RDK X5 PoE Module");
    expect(part.category).toBe("Power");
    expect(part.alwaysPowered).toBe(true);
    expect(part.settings ?? []).toEqual([]);
    expect(part.description).toMatch(/PoE switch/);
    expect(part.description).toMatch(/Ethernet/);
    // Its 2×2 socket must sit on the X5's PoE header to get any power.
    expect(part.ports).toEqual([
      {
        id: "poe",
        label: "PoE",
        type: "poe-header",
        required: true,
        worksWith: ["rdk-x5"],
      },
    ]);
    const pins = pinsOf(part.id);
    expect(pins.map((p) => [p.id, p.label, p.kind, p.port])).toEqual([
      ["5v", "5V", "power-out", undefined],
      ["gnd", "GND", "ground", undefined],
    ]);
    const five = pinOf(part.id, "5v");
    expect(fig(five.volts)).toEqual({ value: 5, estimate: false });
    expect(fig(five.maxCurrentMa)).toEqual({ value: 4500, estimate: false });
    expect(five.required).toBeUndefined();
    for (const k of [
      "d-robotics",
      "rdk",
      "horizon",
      "x5",
      "poe",
      "power over ethernet",
      "ethernet",
      "hat",
    ])
      expect(part.keywords, k).toContain(k);
    expect(part.priceUsd).toBe(20);
    expect(searchParts("poe").map((p) => p.id)).toEqual(["rdk-x5-poe-module"]);
  });

  it("the X5's PoE header has no lines: its four pins carry the Ethernet pairs' PoE voltage, which only the module uses", () => {
    expect(PORT_TYPE_LABEL["poe-header"]).toBe("PoE header");
    for (const id of ["rdk-x5", "rdk-x5-poe-module"])
      expect(
        pinsOf(id).filter((p) => p.port?.id === "poe"),
        id,
      ).toEqual([]);
  });
});

describe("12 V power supply", () => {
  it("gives 12 V, 5.5 A on its attached lead with a 6.0 × 2.5 mm barrel plug, in the S100 kit", () => {
    const part = getPart("dc-power-supply-12v")!;
    expect(part.name).toBe("12 V Power Supply");
    expect(part.category).toBe("Power");
    expect(part.alwaysPowered).toBe(true);
    expect(part.settings ?? []).toEqual([]);
    expect(part.poweredBySetting).toBeUndefined();
    // Not required: a supply on the bench is not a mistake.
    expect(part.ports).toEqual([
      { id: "dc", label: "DC plug", type: "dc-6025", madeFor: ["rdk-s100"] },
    ]);
    expect(PORT_TYPE_LABEL["dc-6025"]).toBe("6.0 × 2.5 mm DC barrel jack");
    const lines = pinsOf(part.id);
    expect(
      lines.map((p) => [p.id, p.label, p.port?.id, p.port?.line, p.kind]),
    ).toEqual([
      ["dc-vplus", "DC plug +", "dc", "vplus", "power-out"],
      ["dc-gnd", "DC plug −", "dc", "gnd", "ground"],
    ]);
    const plus = pinOf(part.id, "dc-vplus");
    expect(fig(plus.volts)).toEqual({ value: 12, estimate: false });
    expect(plus.maxVolts).toBeUndefined();
    expect(fig(plus.maxCurrentMa)).toEqual({ value: 5500, estimate: false });
    for (const p of lines) expect(p.required, p.id).toBeUndefined();
    for (const k of [
      "power supply",
      "power adapter",
      "psu",
      "12v",
      "dc",
      "barrel",
      "rdk s100",
      "s100",
    ])
      expect(part.keywords, k).toContain(k);
    expect(part.description).toMatch(/6\.0 × 2\.5 mm/);
    // Ruling R3: one comes in the S100 kit, a second is bought separately.
    expect(part.description).toMatch(/One comes in the RDK S100 kit/);
    expect(part.description).toMatch(
      /a second one, for example for the camera board, is bought separately/,
    );
    expect(getPart("rdk-s100")!.description).toMatch(/12 V Power Supply/);
    // No bare-board listing exists, so the S100 keeps its kit price and the
    // supply that comes in the kit is $0 (spec price rule, second branch).
    expect(part.priceUsd).toBe(0);
    expect(getPart("rdk-s100")!.priceUsd).toBe(600);
    expect(searchParts("12v power supply").map((p) => p.id)).toEqual([
      "dc-power-supply-12v",
      "power-supply-12v-5a", // the 5.5 × 2.1 mm one, for the bus servo adapter (R157)
    ]);
    expect(searchParts("s100 power").map((p) => p.id)).toEqual([
      "dc-power-supply-12v",
    ]);
  });
});

describe("rdk s100 camera expansion board", () => {
  const ID = "rdk-s100-camera-board";

  it("mounts on the S100's J25 and has two MIPI sockets, four GMSL sockets and a 12 V jack", () => {
    const gmsl = { kind: "GMSL", takes: "camera" };
    const part = getPart(ID)!;
    expect(part.name).toBe("RDK S100 Camera Expansion Board");
    expect(part.category).toBe("Helpers");
    expect(part.settings ?? []).toEqual([]);
    expect(part.alwaysPowered).toBeUndefined();
    expect(part.priceUsd).toBe(50);
    expect(part.ports).toEqual([
      {
        id: "j25",
        label: "S100 connector (J2000)",
        type: "s100-camera-b2b",
        required: true,
        worksWith: ["rdk-s100"],
      },
      { id: "cam0", label: "MIPI 1", type: "csi-22" },
      { id: "cam1", label: "MIPI 2", type: "csi-22" },
      { id: "gmsl1", label: "GMSL 1", type: "gmsl-mini-fakra", socketNoun: gmsl },
      { id: "gmsl2", label: "GMSL 2", type: "gmsl-mini-fakra", socketNoun: gmsl },
      { id: "gmsl3", label: "GMSL 3", type: "gmsl-mini-fakra", socketNoun: gmsl },
      { id: "gmsl4", label: "GMSL 4", type: "gmsl-mini-fakra", socketNoun: gmsl },
      { id: "jack", label: "DC jack", type: "dc-6025" },
    ]);
    expect(PORT_TYPE_LABEL["s100-camera-b2b"]).toBe(
      "100-pin camera expansion connector",
    );
    expect(PORT_TYPE_LABEL["gmsl-mini-fakra"]).toBe(
      "GMSL mini-Fakra connector",
    );

    const lines = pinsOf(ID);
    expect(
      lines.map((p) => [p.id, p.label, p.kind, p.port?.id, p.port?.line]),
    ).toEqual([
      ["j25-3v3", "J2000 3V3", "power-in", "j25", "3v3"],
      ["j25-12v", "J2000 12V", "power-in", "j25", "12v"],
      ["j25-gnd", "J2000 GND", "ground", "j25", "gnd"],
      ["cam0-3v3", "MIPI 1 3V3", "power-out", "cam0", "3v3"],
      ["cam0-gnd", "MIPI 1 GND", "ground", "cam0", "gnd"],
      ["cam1-3v3", "MIPI 2 3V3", "power-out", "cam1", "3v3"],
      ["cam1-gnd", "MIPI 2 GND", "ground", "cam1", "gnd"],
      ["gmsl1-12v", "GMSL 1 12V", "power-out", "gmsl1", "12v"],
      ["gmsl1-gnd", "GMSL 1 GND", "ground", "gmsl1", "gnd"],
      ["gmsl2-12v", "GMSL 2 12V", "power-out", "gmsl2", "12v"],
      ["gmsl2-gnd", "GMSL 2 GND", "ground", "gmsl2", "gnd"],
      ["gmsl3-12v", "GMSL 3 12V", "power-out", "gmsl3", "12v"],
      ["gmsl3-gnd", "GMSL 3 GND", "ground", "gmsl3", "gnd"],
      ["gmsl4-12v", "GMSL 4 12V", "power-out", "gmsl4", "12v"],
      ["gmsl4-gnd", "GMSL 4 GND", "ground", "gmsl4", "gnd"],
      ["jack-vplus", "DC jack +", "power-in", "jack", "vplus"],
      ["jack-gnd", "DC jack −", "ground", "jack", "gnd"],
    ]);
    for (const p of lines) expect(p.required, p.id).toBeUndefined();

    // The S100's 3.3 V powers the board (its power LED); its 12 V passes
    // through to the GMSL sockets and draws nothing of its own.
    expect(
      lines.filter((p) => p.powersPart).map((p) => p.id),
    ).toEqual(["j25-3v3"]);
    for (const p of lines) expect(p.drawMa, p.id).toBeUndefined();

    // 500 mA at 3.3 V shared by both MIPI sockets.
    for (const id of ["cam0-3v3", "cam1-3v3"]) {
      const p = pinOf(ID, id);
      expect(fig(p.volts), id).toEqual({ value: 3.3, estimate: false });
      expect(fig(p.maxCurrentMa), id).toEqual({ value: 500, estimate: false });
      expect(p.untilPlugged, id).toBeUndefined();
    }
    expect(sameTie(ID, ["cam0-3v3", "cam1-3v3"])).toBe(true);

    // 700 mA at 12 V from J25 for all four GMSL sockets, until a supply is
    // in the jack (ruling R4); the jack's + is tied to them.
    for (const n of [1, 2, 3, 4]) {
      const id = `gmsl${n}-12v`;
      const p = pinOf(ID, id);
      expect(fig(p.volts), id).toEqual({ value: 12, estimate: false });
      expect(fig(p.maxCurrentMa), id).toEqual({ value: 700, estimate: false });
      expect(p.untilPlugged, id).toBe("jack");
    }
    expect(
      sameTie(ID, [
        "gmsl1-12v",
        "gmsl2-12v",
        "gmsl3-12v",
        "gmsl4-12v",
        "jack-vplus",
      ]),
    ).toBe(true);
    // The jack takes a 12 V adapter.
    const jack = pinOf(ID, "jack-vplus");
    expect(fig(jack.minInVolts)).toEqual({ value: 12, estimate: false });
    expect(fig(jack.maxInVolts)).toEqual({ value: 12, estimate: false });
    expect(jack.powersPart).toBeUndefined();

    // J25's 3.3 V and 12 V aren't tied to the sockets: the board's own
    // budgets apply there.
    for (const id of ["j25-3v3", "j25-12v"])
      expect(
        (part.ties ?? []).some((t) => t.includes(id)),
        id,
      ).toBe(false);
    expect(
      sameTie(ID, [
        "j25-gnd",
        "cam0-gnd",
        "cam1-gnd",
        "gmsl1-gnd",
        "gmsl2-gnd",
        "gmsl3-gnd",
        "gmsl4-gnd",
        "jack-gnd",
      ]),
    ).toBe(true);

    // Ruling R7: no level-switch setting, but the description names it.
    expect(part.description).toMatch(/SW2201/);
    expect(part.description).toMatch(/700 mA/);
    for (const k of [
      "d-robotics",
      "rdk",
      "rdk s100",
      "s100",
      "camera",
      "expansion board",
      "gmsl",
      "mipi",
      "csi",
      "max96712",
    ])
      expect(part.keywords, k).toContain(k);
  });
});

describe("searchParts", () => {
  it("matches name and keywords, case-insensitive, every word must match", () => {
    expect(searchParts("uno").map((p) => p.id)).toContain("arduino-uno-r3");
    expect(searchParts("  ARDUINO   Uno ").map((p) => p.id)).toContain(
      "arduino-uno-r3",
    );
    expect(searchParts("arduino zzz")).toEqual([]);
  });

  it("returns every part for an empty query", () => {
    expect(searchParts("")).toEqual(CATALOG);
  });

  it('searchParts("ultrasonic") returns HC-SR04', () => {
    expect(searchParts("ultrasonic").map((p) => p.id)).toEqual(["hc-sr04"]);
  });

  it('searchParts("motor driver") returns the three H-bridge drivers', () => {
    expect(
      searchParts("motor driver")
        .map((p) => p.id)
        .sort(),
    ).toEqual(["drv8833", "l298n", "tb6612fng"]);
  });

  const ids = (q: string) =>
    searchParts(q)
      .map((p) => p.id)
      .sort();

  it('searchParts("rdk") returns the RDK boards and the D-Robotics accessories', () => {
    expect(ids("rdk")).toEqual([
      "dc-power-supply-12v",
      "rdk-s100",
      "rdk-s100-camera-board",
      "rdk-stereo-camera",
      "rdk-x3",
      "rdk-x3-camera-adapter",
      "rdk-x3-camera-rs400w",
      "rdk-x3-camera-rs800w",
      "rdk-x3-module",
      "rdk-x5",
      "rdk-x5-camera-rs800w",
      "rdk-x5-poe-module",
      "rdk-x5-power-adapter",
      "yahboom-imx219-camera",
    ]);
  });

  it('searchParts("camera") returns every camera, plus the RDK X3 Camera Adapter and the S100 camera board', () => {
    // The adapter and the board are not cameras, but their names and
    // keywords say "camera".
    expect(ids("camera")).toEqual([
      "arducam-mini-2mp-plus",
      "pi-camera-module-3",
      "rdk-s100-camera-board",
      "rdk-stereo-camera",
      "rdk-x3-camera-adapter",
      "rdk-x3-camera-rs400w",
      "rdk-x3-camera-rs800w",
      "rdk-x5-camera-rs800w",
      "realsense-d457",
      "yahboom-imx219-camera",
    ]);
  });

  it('searchParts("realsense") returns the D457 only', () => {
    expect(ids("realsense")).toEqual(["realsense-d457"]);
    expect(ids("depth camera")).toEqual([
      "rdk-stereo-camera",
      "realsense-d457",
    ]);
  });

  it('searchParts("lidar") returns the LD19 only', () => {
    expect(ids("lidar")).toEqual(["ld19-lidar"]);
  });

  it('searchParts("servo") returns the hobby servos, the STS3215 and its adapter, and the PCA9685 servo driver', () => {
    expect(ids("servo")).toEqual([
      "bus-servo-adapter",
      "mg90s",
      "mg996r",
      "pca9685",
      "sg90",
      "sts3215",
    ]);
  });
});

// Every load-bearing number the warning rules read, for every part and every
// settings combination: value, plus "e" when it is an estimate. A change to any
// figure has to be made here too, on purpose.
describe("pinned figures", () => {
  const FIELDS = [
    "volts",
    "maxVolts",
    "maxCurrentMa",
    "minInVolts",
    "maxInVolts",
    "drawMa",
  ] as const;

  function collect(): Record<string, string> {
    const out: Record<string, string> = {};
    const show = (f: Figure) => `${f.value}${f.estimate ? "e" : ""}`;
    for (const part of CATALOG) {
      // io pin figures per settings combination; one entry for the part when
      // every combination agrees, one per combination when a setting changes
      // them (the RDK X3 Module's header level).
      const io: Record<string, Record<string, string>> = {
        maxCurrentMa: {},
        logic: {},
      };
      for (const s of settingsCombos(part)) {
        // An I²C address changes no pin (R218; sameAddress.test.ts holds that), so one address stands for all.
        if (I2C_SETTING in s && s[I2C_SETTING] !== defaultSettings(part)[I2C_SETTING]) continue;
        const tag = Object.entries(s)
          .filter(([k]) => k !== I2C_SETTING)
          .map(([k, v]) => `${k}=${v}`)
          .join(",");
        for (const pin of resolvePins(part, s)) {
          if (pin.kind === "io") {
            io.maxCurrentMa[tag] = pin.maxCurrentMa
              ? show(pin.maxCurrentMa)
              : "none";
            io.logic[tag] = String(logicVolts(pin));
            continue;
          }
          for (const f of FIELDS) {
            const fg = pin[f];
            if (fg) out[`${part.id} [${tag}] ${pin.id}.${f}`] = show(fg);
          }
          const lv = logicVolts(pin);
          if (lv !== undefined)
            out[`${part.id} [${tag}] ${pin.id}.logic`] = String(lv);
        }
      }
      for (const [field, byTag] of Object.entries(io)) {
        const values = new Set(Object.values(byTag));
        if (values.size === 1) out[`${part.id} io.${field}`] = [...values][0];
        else if (values.size > 1)
          for (const [tag, v] of Object.entries(byTag))
            out[`${part.id} [${tag}] io.${field}`] = v;
      }
    }
    return out;
  }

  it("matches the reviewed values", () => {
    expect(collect()).toEqual({
      "arduino-mega-2560-r3 [usb=false] 3v3.maxCurrentMa": "50",
      "arduino-mega-2560-r3 [usb=false] 3v3.volts": "3.3",
      "arduino-mega-2560-r3 [usb=false] 5v-x1.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=false] 5v-x1.maxCurrentMa": "140e",
      "arduino-mega-2560-r3 [usb=false] 5v-x1.maxInVolts": "5.5",
      "arduino-mega-2560-r3 [usb=false] 5v-x1.minInVolts": "4.5",
      "arduino-mega-2560-r3 [usb=false] 5v-x1.volts": "5",
      "arduino-mega-2560-r3 [usb=false] 5v-x2.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=false] 5v-x2.maxCurrentMa": "140e",
      "arduino-mega-2560-r3 [usb=false] 5v-x2.maxInVolts": "5.5",
      "arduino-mega-2560-r3 [usb=false] 5v-x2.minInVolts": "4.5",
      "arduino-mega-2560-r3 [usb=false] 5v-x2.volts": "5",
      "arduino-mega-2560-r3 [usb=false] 5v.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=false] 5v.maxCurrentMa": "140e",
      "arduino-mega-2560-r3 [usb=false] 5v.maxInVolts": "5.5",
      "arduino-mega-2560-r3 [usb=false] 5v.minInVolts": "4.5",
      "arduino-mega-2560-r3 [usb=false] 5v.volts": "5",
      "arduino-mega-2560-r3 [usb=false] vin.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=false] vin.maxInVolts": "12",
      "arduino-mega-2560-r3 [usb=false] vin.minInVolts": "7",
      "arduino-mega-2560-r3 [usb=true] 3v3.maxCurrentMa": "50",
      "arduino-mega-2560-r3 [usb=true] 3v3.volts": "3.3",
      "arduino-mega-2560-r3 [usb=true] 5v-x1.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=true] 5v-x1.maxCurrentMa": "400e",
      "arduino-mega-2560-r3 [usb=true] 5v-x1.maxInVolts": "5.5",
      "arduino-mega-2560-r3 [usb=true] 5v-x1.minInVolts": "4.5",
      "arduino-mega-2560-r3 [usb=true] 5v-x1.volts": "5",
      "arduino-mega-2560-r3 [usb=true] 5v-x2.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=true] 5v-x2.maxCurrentMa": "400e",
      "arduino-mega-2560-r3 [usb=true] 5v-x2.maxInVolts": "5.5",
      "arduino-mega-2560-r3 [usb=true] 5v-x2.minInVolts": "4.5",
      "arduino-mega-2560-r3 [usb=true] 5v-x2.volts": "5",
      "arduino-mega-2560-r3 [usb=true] 5v.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=true] 5v.maxCurrentMa": "400e",
      "arduino-mega-2560-r3 [usb=true] 5v.maxInVolts": "5.5",
      "arduino-mega-2560-r3 [usb=true] 5v.minInVolts": "4.5",
      "arduino-mega-2560-r3 [usb=true] 5v.volts": "5",
      "arduino-mega-2560-r3 [usb=true] vin.drawMa": "50e",
      "arduino-mega-2560-r3 [usb=true] vin.maxInVolts": "12",
      "arduino-mega-2560-r3 [usb=true] vin.minInVolts": "7",
      "arduino-mega-2560-r3 io.logic": "5",
      "arduino-mega-2560-r3 io.maxCurrentMa": "20",
      "esp32-c3-devkitm-1 [usb=false] 3v3_1.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=false] 3v3_1.maxCurrentMa": "60e",
      "esp32-c3-devkitm-1 [usb=false] 3v3_1.maxInVolts": "3.6",
      "esp32-c3-devkitm-1 [usb=false] 3v3_1.minInVolts": "3",
      "esp32-c3-devkitm-1 [usb=false] 3v3_1.volts": "3.3",
      "esp32-c3-devkitm-1 [usb=false] 3v3_2.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=false] 3v3_2.maxCurrentMa": "60e",
      "esp32-c3-devkitm-1 [usb=false] 3v3_2.maxInVolts": "3.6",
      "esp32-c3-devkitm-1 [usb=false] 3v3_2.minInVolts": "3",
      "esp32-c3-devkitm-1 [usb=false] 3v3_2.volts": "3.3",
      "esp32-c3-devkitm-1 [usb=false] 5v_1.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=false] 5v_1.maxCurrentMa": "85e",
      "esp32-c3-devkitm-1 [usb=false] 5v_1.maxInVolts": "5.5e",
      "esp32-c3-devkitm-1 [usb=false] 5v_1.minInVolts": "3.7",
      "esp32-c3-devkitm-1 [usb=false] 5v_1.volts": "5",
      "esp32-c3-devkitm-1 [usb=false] 5v_2.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=false] 5v_2.maxCurrentMa": "85e",
      "esp32-c3-devkitm-1 [usb=false] 5v_2.maxInVolts": "5.5e",
      "esp32-c3-devkitm-1 [usb=false] 5v_2.minInVolts": "3.7",
      "esp32-c3-devkitm-1 [usb=false] 5v_2.volts": "5",
      "esp32-c3-devkitm-1 [usb=true] 3v3_1.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=true] 3v3_1.maxCurrentMa": "50e",
      "esp32-c3-devkitm-1 [usb=true] 3v3_1.maxInVolts": "3.6",
      "esp32-c3-devkitm-1 [usb=true] 3v3_1.minInVolts": "3",
      "esp32-c3-devkitm-1 [usb=true] 3v3_1.volts": "3.3",
      "esp32-c3-devkitm-1 [usb=true] 3v3_2.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=true] 3v3_2.maxCurrentMa": "50e",
      "esp32-c3-devkitm-1 [usb=true] 3v3_2.maxInVolts": "3.6",
      "esp32-c3-devkitm-1 [usb=true] 3v3_2.minInVolts": "3",
      "esp32-c3-devkitm-1 [usb=true] 3v3_2.volts": "3.3",
      "esp32-c3-devkitm-1 [usb=true] 5v_1.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=true] 5v_1.maxCurrentMa": "85e",
      "esp32-c3-devkitm-1 [usb=true] 5v_1.maxInVolts": "5.5e",
      "esp32-c3-devkitm-1 [usb=true] 5v_1.minInVolts": "3.7",
      "esp32-c3-devkitm-1 [usb=true] 5v_1.volts": "5",
      "esp32-c3-devkitm-1 [usb=true] 5v_2.drawMa": "365e",
      "esp32-c3-devkitm-1 [usb=true] 5v_2.maxCurrentMa": "85e",
      "esp32-c3-devkitm-1 [usb=true] 5v_2.maxInVolts": "5.5e",
      "esp32-c3-devkitm-1 [usb=true] 5v_2.minInVolts": "3.7",
      "esp32-c3-devkitm-1 [usb=true] 5v_2.volts": "5",
      "esp32-c3-devkitm-1 io.logic": "3.3",
      "esp32-c3-devkitm-1 io.maxCurrentMa": "20e",
      "gc9a01-tft-round [] vcc.drawMa": "31.2e",
      "gc9a01-tft-round [] vcc.maxInVolts": "5",
      "gc9a01-tft-round [] vcc.minInVolts": "3.3",
      "ili9341-tft-touch [spiJumpers=false] 3v3.maxCurrentMa": "150e",
      "ili9341-tft-touch [spiJumpers=false] 3v3.volts": "3.3",
      "ili9341-tft-touch [spiJumpers=false] im1.logic": "3.3",
      "ili9341-tft-touch [spiJumpers=false] im2.logic": "3.3",
      "ili9341-tft-touch [spiJumpers=false] im3.logic": "3.3",
      "ili9341-tft-touch [spiJumpers=false] vin.maxInVolts": "5",
      "ili9341-tft-touch [spiJumpers=false] vin.minInVolts": "3",
      "ili9341-tft-touch [spiJumpers=true] 3v3.maxCurrentMa": "150e",
      "ili9341-tft-touch [spiJumpers=true] 3v3.volts": "3.3",
      "ili9341-tft-touch [spiJumpers=true] vin.maxInVolts": "5",
      "ili9341-tft-touch [spiJumpers=true] vin.minInVolts": "3",
      "pi-pico-w [usb=false] pin36.maxCurrentMa": "300",
      "pi-pico-w [usb=false] pin36.volts": "3.3",
      "pi-pico-w [usb=false] pin39.drawMa": "100e",
      "pi-pico-w [usb=false] pin39.maxCurrentMa": "30e",
      "pi-pico-w [usb=false] pin39.maxInVolts": "5.5",
      "pi-pico-w [usb=false] pin39.maxVolts": "5e",
      "pi-pico-w [usb=false] pin39.minInVolts": "1.8",
      "pi-pico-w [usb=false] pin39.volts": "4.7e",
      "pi-pico-w [usb=false] pin40.drawMa": "100e",
      "pi-pico-w [usb=false] pin40.maxCurrentMa": "70e",
      "pi-pico-w [usb=false] pin40.maxInVolts": "5.5",
      "pi-pico-w [usb=false] pin40.minInVolts": "4.5",
      "pi-pico-w [usb=false] pin40.volts": "5",
      "pi-pico-w [usb=true] pin36.maxCurrentMa": "300",
      "pi-pico-w [usb=true] pin36.volts": "3.3",
      "pi-pico-w [usb=true] pin39.drawMa": "100e",
      "pi-pico-w [usb=true] pin39.maxCurrentMa": "30e",
      "pi-pico-w [usb=true] pin39.maxInVolts": "5.5",
      "pi-pico-w [usb=true] pin39.maxVolts": "5e",
      "pi-pico-w [usb=true] pin39.minInVolts": "1.8",
      "pi-pico-w [usb=true] pin39.volts": "4.7e",
      "pi-pico-w [usb=true] pin40.drawMa": "100e",
      "pi-pico-w [usb=true] pin40.maxCurrentMa": "70e",
      "pi-pico-w [usb=true] pin40.maxInVolts": "5.5",
      "pi-pico-w [usb=true] pin40.minInVolts": "4.5",
      "pi-pico-w [usb=true] pin40.volts": "5",
      "pi-pico-w io.logic": "3.3",
      "pi-pico-w io.maxCurrentMa": "12",
      "raspberry-pi-4 [usb=false] cam-3v3.maxCurrentMa": "250e",
      "raspberry-pi-4 [usb=false] cam-3v3.volts": "3.3",
      "raspberry-pi-4 [usb=false] pin1.maxCurrentMa": "50e",
      "raspberry-pi-4 [usb=false] pin1.volts": "3.3",
      "raspberry-pi-4 [usb=false] pin17.maxCurrentMa": "50e",
      "raspberry-pi-4 [usb=false] pin17.volts": "3.3",
      "raspberry-pi-4 [usb=false] pin2.drawMa": "1250e",
      "raspberry-pi-4 [usb=false] pin2.maxCurrentMa": "550e",
      "raspberry-pi-4 [usb=false] pin2.maxInVolts": "5.25e",
      "raspberry-pi-4 [usb=false] pin2.minInVolts": "4.75e",
      "raspberry-pi-4 [usb=false] pin2.volts": "5",
      "raspberry-pi-4 [usb=false] pin4.drawMa": "1250e",
      "raspberry-pi-4 [usb=false] pin4.maxCurrentMa": "550e",
      "raspberry-pi-4 [usb=false] pin4.maxInVolts": "5.25e",
      "raspberry-pi-4 [usb=false] pin4.minInVolts": "4.75e",
      "raspberry-pi-4 [usb=false] pin4.volts": "5",
      "raspberry-pi-4 [usb=false] usb-vbus.drawMa": "1250e",
      "raspberry-pi-4 [usb=false] usb-vbus.maxCurrentMa": "550e",
      "raspberry-pi-4 [usb=false] usb-vbus.maxInVolts": "5.25e",
      "raspberry-pi-4 [usb=false] usb-vbus.minInVolts": "4.75e",
      "raspberry-pi-4 [usb=false] usb-vbus.volts": "5",
      "raspberry-pi-4 [usb=true] cam-3v3.maxCurrentMa": "250e",
      "raspberry-pi-4 [usb=true] cam-3v3.volts": "3.3",
      "raspberry-pi-4 [usb=true] pin1.maxCurrentMa": "50e",
      "raspberry-pi-4 [usb=true] pin1.volts": "3.3",
      "raspberry-pi-4 [usb=true] pin17.maxCurrentMa": "50e",
      "raspberry-pi-4 [usb=true] pin17.volts": "3.3",
      "raspberry-pi-4 [usb=true] pin2.drawMa": "1250e",
      "raspberry-pi-4 [usb=true] pin2.maxCurrentMa": "550e",
      "raspberry-pi-4 [usb=true] pin2.maxInVolts": "5.25e",
      "raspberry-pi-4 [usb=true] pin2.minInVolts": "4.75e",
      "raspberry-pi-4 [usb=true] pin2.volts": "5",
      "raspberry-pi-4 [usb=true] pin4.drawMa": "1250e",
      "raspberry-pi-4 [usb=true] pin4.maxCurrentMa": "550e",
      "raspberry-pi-4 [usb=true] pin4.maxInVolts": "5.25e",
      "raspberry-pi-4 [usb=true] pin4.minInVolts": "4.75e",
      "raspberry-pi-4 [usb=true] pin4.volts": "5",
      "raspberry-pi-4 [usb=true] usb-vbus.drawMa": "1250e",
      "raspberry-pi-4 [usb=true] usb-vbus.maxCurrentMa": "550e",
      "raspberry-pi-4 [usb=true] usb-vbus.maxInVolts": "5.25e",
      "raspberry-pi-4 [usb=true] usb-vbus.minInVolts": "4.75e",
      "raspberry-pi-4 [usb=true] usb-vbus.volts": "5",
      "raspberry-pi-4 io.logic": "3.3",
      "raspberry-pi-4 io.maxCurrentMa": "16",
      "arduino-uno-r3 io.maxCurrentMa": "20",
      "arduino-uno-r3 io.logic": "5",
      "arduino-uno-r3 [usb=true] 3v3.volts": "3.3",
      "arduino-uno-r3 [usb=true] 3v3.maxCurrentMa": "50",
      "arduino-uno-r3 [usb=true] 5v.volts": "5",
      "arduino-uno-r3 [usb=true] 5v.maxCurrentMa": "400e",
      "arduino-uno-r3 [usb=true] 5v.minInVolts": "4.5",
      "arduino-uno-r3 [usb=true] 5v.maxInVolts": "5.5",
      "arduino-uno-r3 [usb=true] 5v.drawMa": "50e",
      "arduino-uno-r3 [usb=true] vin.drawMa": "50e",
      "arduino-uno-r3 [usb=true] vin.minInVolts": "7",
      "arduino-uno-r3 [usb=true] vin.maxInVolts": "12",
      "arduino-uno-r3 [usb=false] 3v3.volts": "3.3",
      "arduino-uno-r3 [usb=false] 3v3.maxCurrentMa": "50",
      "arduino-uno-r3 [usb=false] 5v.volts": "5",
      "arduino-uno-r3 [usb=false] 5v.maxCurrentMa": "120e",
      "arduino-uno-r3 [usb=false] 5v.minInVolts": "4.5",
      "arduino-uno-r3 [usb=false] 5v.maxInVolts": "5.5",
      "arduino-uno-r3 [usb=false] 5v.drawMa": "50e",
      "arduino-uno-r3 [usb=false] vin.drawMa": "50e",
      "arduino-uno-r3 [usb=false] vin.minInVolts": "7",
      "arduino-uno-r3 [usb=false] vin.maxInVolts": "12",
      "esp32-devkitc [usb=true] 3v3.volts": "3.3",
      "esp32-devkitc [usb=true] 3v3.maxCurrentMa": "80e",
      "esp32-devkitc [usb=true] 3v3.minInVolts": "3",
      "esp32-devkitc [usb=true] 3v3.maxInVolts": "3.6",
      "esp32-devkitc [usb=true] 3v3.drawMa": "250e",
      "esp32-devkitc io.maxCurrentMa": "20e",
      "esp32-devkitc io.logic": "3.3",
      "esp32-devkitc [usb=true] 5v.volts": "5",
      "esp32-devkitc [usb=true] 5v.maxCurrentMa": "120e",
      "esp32-devkitc [usb=true] 5v.minInVolts": "4.6",
      "esp32-devkitc [usb=true] 5v.maxInVolts": "6e",
      "esp32-devkitc [usb=true] 5v.drawMa": "250e",
      "esp32-devkitc [usb=false] 3v3.volts": "3.3",
      "esp32-devkitc [usb=false] 3v3.maxCurrentMa": "90e",
      "esp32-devkitc [usb=false] 3v3.minInVolts": "3",
      "esp32-devkitc [usb=false] 3v3.maxInVolts": "3.6",
      "esp32-devkitc [usb=false] 3v3.drawMa": "250e",
      "esp32-devkitc [usb=false] 5v.volts": "5",
      "esp32-devkitc [usb=false] 5v.maxCurrentMa": "120e",
      "esp32-devkitc [usb=false] 5v.minInVolts": "4.6",
      "esp32-devkitc [usb=false] 5v.maxInVolts": "6e",
      "esp32-devkitc [usb=false] 5v.drawMa": "250e",
      "raspberry-pi-5 [usb=true] pin1.volts": "3.3",
      "raspberry-pi-5 [usb=true] pin1.maxCurrentMa": "50e",
      "raspberry-pi-5 [usb=true] pin2.volts": "5",
      "raspberry-pi-5 [usb=true] pin2.maxCurrentMa": "1000e",
      "raspberry-pi-5 [usb=true] pin2.minInVolts": "4.75e",
      "raspberry-pi-5 [usb=true] pin2.maxInVolts": "5.25e",
      "raspberry-pi-5 [usb=true] pin2.drawMa": "800e",
      "raspberry-pi-5 io.maxCurrentMa": "16",
      "raspberry-pi-5 io.logic": "3.3",
      "raspberry-pi-5 [usb=true] pin4.volts": "5",
      "raspberry-pi-5 [usb=true] pin4.maxCurrentMa": "1000e",
      "raspberry-pi-5 [usb=true] pin4.minInVolts": "4.75e",
      "raspberry-pi-5 [usb=true] pin4.maxInVolts": "5.25e",
      "raspberry-pi-5 [usb=true] pin4.drawMa": "800e",
      "raspberry-pi-5 [usb=true] pin17.volts": "3.3",
      "raspberry-pi-5 [usb=true] pin17.maxCurrentMa": "50e",
      "raspberry-pi-5 [usb=true] usb-vbus.volts": "5",
      "raspberry-pi-5 [usb=true] usb-vbus.maxCurrentMa": "1000e",
      "raspberry-pi-5 [usb=true] usb-vbus.minInVolts": "4.75e",
      "raspberry-pi-5 [usb=true] usb-vbus.maxInVolts": "5.25e",
      "raspberry-pi-5 [usb=true] usb-vbus.drawMa": "800e",
      "raspberry-pi-5 [usb=true] cam0-3v3.volts": "3.3",
      "raspberry-pi-5 [usb=true] cam0-3v3.maxCurrentMa": "250e",
      "raspberry-pi-5 [usb=true] cam1-3v3.volts": "3.3",
      "raspberry-pi-5 [usb=true] cam1-3v3.maxCurrentMa": "250e",
      "raspberry-pi-5 [usb=false] pin1.volts": "3.3",
      "raspberry-pi-5 [usb=false] pin1.maxCurrentMa": "50e",
      "raspberry-pi-5 [usb=false] pin2.volts": "5",
      "raspberry-pi-5 [usb=false] pin2.maxCurrentMa": "1000e",
      "raspberry-pi-5 [usb=false] pin2.minInVolts": "4.75e",
      "raspberry-pi-5 [usb=false] pin2.maxInVolts": "5.25e",
      "raspberry-pi-5 [usb=false] pin2.drawMa": "800e",
      "raspberry-pi-5 [usb=false] pin4.volts": "5",
      "raspberry-pi-5 [usb=false] pin4.maxCurrentMa": "1000e",
      "raspberry-pi-5 [usb=false] pin4.minInVolts": "4.75e",
      "raspberry-pi-5 [usb=false] pin4.maxInVolts": "5.25e",
      "raspberry-pi-5 [usb=false] pin4.drawMa": "800e",
      "raspberry-pi-5 [usb=false] pin17.volts": "3.3",
      "raspberry-pi-5 [usb=false] pin17.maxCurrentMa": "50e",
      "raspberry-pi-5 [usb=false] usb-vbus.volts": "5",
      "raspberry-pi-5 [usb=false] usb-vbus.maxCurrentMa": "1000e",
      "raspberry-pi-5 [usb=false] usb-vbus.minInVolts": "4.75e",
      "raspberry-pi-5 [usb=false] usb-vbus.maxInVolts": "5.25e",
      "raspberry-pi-5 [usb=false] usb-vbus.drawMa": "800e",
      "raspberry-pi-5 [usb=false] cam0-3v3.volts": "3.3",
      "raspberry-pi-5 [usb=false] cam0-3v3.maxCurrentMa": "250e",
      "raspberry-pi-5 [usb=false] cam1-3v3.volts": "3.3",
      "raspberry-pi-5 [usb=false] cam1-3v3.maxCurrentMa": "250e",
      "rdk-x5 [usb=true] pin1.volts": "3.3",
      "rdk-x5 [usb=true] pin1.maxCurrentMa": "800",
      "rdk-x5 [usb=true] pin2.volts": "5",
      "rdk-x5 [usb=true] pin2.maxCurrentMa": "500",
      "rdk-x5 [usb=true] pin2.minInVolts": "4.75e",
      "rdk-x5 [usb=true] pin2.maxInVolts": "5.2",
      "rdk-x5 [usb=true] pin2.drawMa": "4500e",
      "rdk-x5 io.maxCurrentMa": "9.4e",
      "rdk-x5 io.logic": "3.3",
      "rdk-x5 [usb=true] pin4.volts": "5",
      "rdk-x5 [usb=true] pin4.maxCurrentMa": "500",
      "rdk-x5 [usb=true] pin4.minInVolts": "4.75e",
      "rdk-x5 [usb=true] pin4.maxInVolts": "5.2",
      "rdk-x5 [usb=true] pin4.drawMa": "4500e",
      "rdk-x5 [usb=true] pin17.volts": "3.3",
      "rdk-x5 [usb=true] pin17.maxCurrentMa": "800",
      "rdk-x5 [usb=true] usb-vbus.volts": "5",
      "rdk-x5 [usb=true] usb-vbus.maxCurrentMa": "500",
      "rdk-x5 [usb=true] usb-vbus.minInVolts": "4.75e",
      "rdk-x5 [usb=true] usb-vbus.maxInVolts": "5.2",
      "rdk-x5 [usb=true] usb-vbus.drawMa": "4500e",
      "rdk-x5 [usb=true] cam1-3v3.volts": "3.3",
      "rdk-x5 [usb=true] cam1-3v3.maxCurrentMa": "500e",
      "rdk-x5 [usb=true] cam2-3v3.volts": "3.3",
      "rdk-x5 [usb=true] cam2-3v3.maxCurrentMa": "500e",
      "rdk-x5 [usb=false] pin1.volts": "3.3",
      "rdk-x5 [usb=false] pin1.maxCurrentMa": "800",
      "rdk-x5 [usb=false] pin2.volts": "5",
      "rdk-x5 [usb=false] pin2.maxCurrentMa": "500",
      "rdk-x5 [usb=false] pin2.minInVolts": "4.75e",
      "rdk-x5 [usb=false] pin2.maxInVolts": "5.2",
      "rdk-x5 [usb=false] pin2.drawMa": "4500e",
      "rdk-x5 [usb=false] pin4.volts": "5",
      "rdk-x5 [usb=false] pin4.maxCurrentMa": "500",
      "rdk-x5 [usb=false] pin4.minInVolts": "4.75e",
      "rdk-x5 [usb=false] pin4.maxInVolts": "5.2",
      "rdk-x5 [usb=false] pin4.drawMa": "4500e",
      "rdk-x5 [usb=false] pin17.volts": "3.3",
      "rdk-x5 [usb=false] pin17.maxCurrentMa": "800",
      "rdk-x5 [usb=false] usb-vbus.volts": "5",
      "rdk-x5 [usb=false] usb-vbus.maxCurrentMa": "500",
      "rdk-x5 [usb=false] usb-vbus.minInVolts": "4.75e",
      "rdk-x5 [usb=false] usb-vbus.maxInVolts": "5.2",
      "rdk-x5 [usb=false] usb-vbus.drawMa": "4500e",
      "rdk-x5 [usb=false] cam1-3v3.volts": "3.3",
      "rdk-x5 [usb=false] cam1-3v3.maxCurrentMa": "500e",
      "rdk-x5 [usb=false] cam2-3v3.volts": "3.3",
      "rdk-x5 [usb=false] cam2-3v3.maxCurrentMa": "500e",
      "rdk-x3 [usb=true] pin1.volts": "3.3",
      "rdk-x3 [usb=true] pin1.maxCurrentMa": "800",
      "rdk-x3 [usb=true] pin2.volts": "5",
      "rdk-x3 [usb=true] pin2.maxCurrentMa": "500",
      "rdk-x3 [usb=true] pin2.minInVolts": "4.75e",
      "rdk-x3 [usb=true] pin2.maxInVolts": "5.25e",
      "rdk-x3 [usb=true] pin2.drawMa": "2500e",
      "rdk-x3 io.maxCurrentMa": "3e",
      "rdk-x3 io.logic": "3.3",
      "rdk-x3 [usb=true] pin4.volts": "5",
      "rdk-x3 [usb=true] pin4.maxCurrentMa": "500",
      "rdk-x3 [usb=true] pin4.minInVolts": "4.75e",
      "rdk-x3 [usb=true] pin4.maxInVolts": "5.25e",
      "rdk-x3 [usb=true] pin4.drawMa": "2500e",
      "rdk-x3 [usb=true] pin17.volts": "3.3",
      "rdk-x3 [usb=true] pin17.maxCurrentMa": "800",
      "rdk-x3 [usb=true] usb-vbus.minInVolts": "4.75e",
      "rdk-x3 [usb=true] usb-vbus.maxInVolts": "5.25e",
      "rdk-x3 [usb=true] usb-vbus.drawMa": "2500e",
      "rdk-x3 [usb=true] cam-3v3.volts": "3.3",
      "rdk-x3 [usb=true] cam-3v3.maxCurrentMa": "500e",
      "rdk-x3 [usb=false] pin1.volts": "3.3",
      "rdk-x3 [usb=false] pin1.maxCurrentMa": "800",
      "rdk-x3 [usb=false] pin2.volts": "5",
      "rdk-x3 [usb=false] pin2.maxCurrentMa": "500",
      "rdk-x3 [usb=false] pin2.minInVolts": "4.75e",
      "rdk-x3 [usb=false] pin2.maxInVolts": "5.25e",
      "rdk-x3 [usb=false] pin2.drawMa": "2500e",
      "rdk-x3 [usb=false] pin4.volts": "5",
      "rdk-x3 [usb=false] pin4.maxCurrentMa": "500",
      "rdk-x3 [usb=false] pin4.minInVolts": "4.75e",
      "rdk-x3 [usb=false] pin4.maxInVolts": "5.25e",
      "rdk-x3 [usb=false] pin4.drawMa": "2500e",
      "rdk-x3 [usb=false] pin17.volts": "3.3",
      "rdk-x3 [usb=false] pin17.maxCurrentMa": "800",
      "rdk-x3 [usb=false] usb-vbus.minInVolts": "4.75e",
      "rdk-x3 [usb=false] usb-vbus.maxInVolts": "5.25e",
      "rdk-x3 [usb=false] usb-vbus.drawMa": "2500e",
      "rdk-x3 [usb=false] cam-3v3.volts": "3.3",
      "rdk-x3 [usb=false] cam-3v3.maxCurrentMa": "500e",
      "rdk-x3-module io.maxCurrentMa": "3e",
      "rdk-x3-module [io=3.3,supply=true,u112=false] io.logic": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin1.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin2.volts": "5",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin4.volts": "5",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin17.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=false] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=true,u112=false] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=3.3,supply=true,u112=false] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=3.3,supply=true,u112=false] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=3.3,supply=true,u112=false] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=false] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=true,u112=false] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=false] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=true,u112=false] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=false] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=true,u112=true] io.logic": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin1.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin2.volts": "5",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin2.minInVolts": "4.75",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin2.maxInVolts": "5.25",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin2.drawMa": "3000e",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin4.volts": "5",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin4.minInVolts": "4.75",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin4.maxInVolts": "5.25",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin4.drawMa": "3000e",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin17.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=true] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=true,u112=true] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=3.3,supply=true,u112=true] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=3.3,supply=true,u112=true] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=3.3,supply=true,u112=true] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=true] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=true,u112=true] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=true] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=true,u112=true] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=true,u112=true] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=false,u112=false] io.logic": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin1.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin2.volts": "5",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin4.volts": "5",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin17.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=false] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=false,u112=false] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=3.3,supply=false,u112=false] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=3.3,supply=false,u112=false] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=3.3,supply=false,u112=false] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=false] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=false,u112=false] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=false] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=false,u112=false] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=false] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=false,u112=true] io.logic": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin1.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin2.volts": "5",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin2.minInVolts": "4.75",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin2.maxInVolts": "5.25",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin2.drawMa": "3000e",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin4.volts": "5",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin4.minInVolts": "4.75",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin4.maxInVolts": "5.25",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin4.drawMa": "3000e",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin17.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=true] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=3.3,supply=false,u112=true] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=3.3,supply=false,u112=true] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=3.3,supply=false,u112=true] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=3.3,supply=false,u112=true] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=true] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=3.3,supply=false,u112=true] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=true] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=3.3,supply=false,u112=true] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=3.3,supply=false,u112=true] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=true,u112=false] io.logic": "1.8",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin1.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin2.volts": "5",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin4.volts": "5",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin17.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=false] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=true,u112=false] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=1.8,supply=true,u112=false] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=1.8,supply=true,u112=false] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=1.8,supply=true,u112=false] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=false] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=true,u112=false] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=false] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=true,u112=false] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=false] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=true,u112=true] io.logic": "1.8",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin1.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin2.volts": "5",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin2.minInVolts": "4.75",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin2.maxInVolts": "5.25",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin2.drawMa": "3000e",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin4.volts": "5",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin4.minInVolts": "4.75",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin4.maxInVolts": "5.25",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin4.drawMa": "3000e",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin17.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=true] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=true,u112=true] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=1.8,supply=true,u112=true] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=1.8,supply=true,u112=true] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=1.8,supply=true,u112=true] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=true] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=true,u112=true] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=true] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=true,u112=true] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=true,u112=true] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=false,u112=false] io.logic": "1.8",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin1.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin2.volts": "5",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin4.volts": "5",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin17.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=false] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=false,u112=false] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=1.8,supply=false,u112=false] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=1.8,supply=false,u112=false] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=1.8,supply=false,u112=false] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=false] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=false,u112=false] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=false] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=false,u112=false] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=false] cam2-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=false,u112=true] io.logic": "1.8",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin1.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin1.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin2.volts": "5",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin2.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin2.minInVolts": "4.75",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin2.maxInVolts": "5.25",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin2.drawMa": "3000e",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin4.volts": "5",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin4.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin4.minInVolts": "4.75",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin4.maxInVolts": "5.25",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin4.drawMa": "3000e",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin17.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=true] pin17.maxCurrentMa": "800",
      "rdk-x3-module [io=1.8,supply=false,u112=true] dc-12v.minInVolts": "11.4e",
      "rdk-x3-module [io=1.8,supply=false,u112=true] dc-12v.maxInVolts": "12.6e",
      "rdk-x3-module [io=1.8,supply=false,u112=true] dc-12v.drawMa": "2000e",
      "rdk-x3-module [io=1.8,supply=false,u112=true] cam0-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=true] cam0-3v3.maxCurrentMa": "300",
      "rdk-x3-module [io=1.8,supply=false,u112=true] cam1-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=true] cam1-3v3.maxCurrentMa": "500",
      "rdk-x3-module [io=1.8,supply=false,u112=true] cam2-3v3.volts": "3.3",
      "rdk-x3-module [io=1.8,supply=false,u112=true] cam2-3v3.maxCurrentMa": "300",
      "rdk-s100 io.maxCurrentMa": "none",
      "rdk-s100 io.logic": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin4.volts": "5",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin17.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] mcu1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] mcu2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] dc-in.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] j25-12v.volts": "12",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=true] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin4.volts": "5",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin17.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] mcu1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] mcu2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] dc-in.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] j25-12v.volts": "12",
      "rdk-s100 [sw=i2c,pcm=wifi,supply=false] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin4.volts": "5",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin17.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] mcu1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] mcu2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] dc-in.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] j25-12v.volts": "12",
      "rdk-s100 [sw=i2c,pcm=header,supply=true] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin4.volts": "5",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin17.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] mcu1.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] mcu2.volts": "5",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] dc-in.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] j25-12v.volts": "12",
      "rdk-s100 [sw=i2c,pcm=header,supply=false] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin2.volts": "5",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin4.volts": "5",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin17.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] mcu1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] mcu2.volts": "5",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] dc-in.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] j25-12v.volts": "12",
      "rdk-s100 [sw=uart,pcm=wifi,supply=true] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin2.volts": "5",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin4.volts": "5",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin17.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] mcu1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] mcu2.volts": "5",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] dc-in.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] j25-12v.volts": "12",
      "rdk-s100 [sw=uart,pcm=wifi,supply=false] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin2.volts": "5",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin4.volts": "5",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin17.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=true] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=true] mcu1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=true] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=uart,pcm=header,supply=true] mcu2.volts": "5",
      "rdk-s100 [sw=uart,pcm=header,supply=true] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=uart,pcm=header,supply=true] dc-in.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=header,supply=true] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=header,supply=true] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=header,supply=true] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=header,supply=true] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=header,supply=true] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=header,supply=true] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=true] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=uart,pcm=header,supply=true] j25-12v.volts": "12",
      "rdk-s100 [sw=uart,pcm=header,supply=true] j25-12v.maxCurrentMa": "800",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin1.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin2.volts": "5",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin2.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin4.volts": "5",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin4.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin17.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=false] pin17.maxCurrentMa": "1000",
      "rdk-s100 [sw=uart,pcm=header,supply=false] mcu1.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=false] mcu1.maxCurrentMa": "300",
      "rdk-s100 [sw=uart,pcm=header,supply=false] mcu2.volts": "5",
      "rdk-s100 [sw=uart,pcm=header,supply=false] mcu2.maxCurrentMa": "200",
      "rdk-s100 [sw=uart,pcm=header,supply=false] dc-in.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=header,supply=false] dc-in.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=header,supply=false] dc-in.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=header,supply=false] jack-vplus.minInVolts": "12",
      "rdk-s100 [sw=uart,pcm=header,supply=false] jack-vplus.maxInVolts": "20",
      "rdk-s100 [sw=uart,pcm=header,supply=false] jack-vplus.drawMa": "5500e",
      "rdk-s100 [sw=uart,pcm=header,supply=false] j25-3v3.volts": "3.3",
      "rdk-s100 [sw=uart,pcm=header,supply=false] j25-3v3.maxCurrentMa": "1700",
      "rdk-s100 [sw=uart,pcm=header,supply=false] j25-12v.volts": "12",
      "rdk-s100 [sw=uart,pcm=header,supply=false] j25-12v.maxCurrentMa": "800",
      "ssd1351-oled-128x128 [] 3v3.maxCurrentMa": "150e",
      "ssd1351-oled-128x128 [] 3v3.volts": "3.3",
      "ssd1351-oled-128x128 [] vin.drawMa": "30e",
      "ssd1351-oled-128x128 [] vin.maxInVolts": "5",
      "ssd1351-oled-128x128 [] vin.minInVolts": "3",
      "sharp-memory-lcd-144x168 [] 3v3.maxCurrentMa": "300e",
      "sharp-memory-lcd-144x168 [] 3v3.volts": "3.3",
      "sharp-memory-lcd-144x168 [] cs.logic": "3.3",
      "sharp-memory-lcd-144x168 [] disp.logic": "3.3",
      "sharp-memory-lcd-144x168 [] ein.logic": "3.3",
      "sharp-memory-lcd-144x168 [] emd.logic": "3.3",
      "sharp-memory-lcd-144x168 [] mosi.logic": "3.3",
      "sharp-memory-lcd-144x168 [] sck.logic": "3.3",
      "sharp-memory-lcd-144x168 [] vin.drawMa": "0.22e",
      "sharp-memory-lcd-144x168 [] vin.maxInVolts": "5",
      "sharp-memory-lcd-144x168 [] vin.minInVolts": "3.3",
      "ssd1331-oled-96x64 [] ccs.logic": "3.3",
      "ssd1331-oled-96x64 [] cs.logic": "3.3",
      "ssd1331-oled-96x64 [] dc.logic": "3.3",
      "ssd1331-oled-96x64 [] mosi.logic": "3.3",
      "ssd1331-oled-96x64 [] rst.logic": "3.3",
      "ssd1331-oled-96x64 [] sck.logic": "3.3",
      "ssd1331-oled-96x64 [] vcc.drawMa": "25e",
      "ssd1331-oled-96x64 [] vcc.maxInVolts": "5",
      "ssd1331-oled-96x64 [] vcc.minInVolts": "3.3",
      "st7735r-tft-128x160 [] vcc.drawMa": "50e",
      "st7735r-tft-128x160 [] vcc.maxInVolts": "5",
      "st7735r-tft-128x160 [] vcc.minInVolts": "3",
      "st7789-tft-240x240 [] 3v3.maxCurrentMa": "300e",
      "st7789-tft-240x240 [] 3v3.volts": "3.3",
      "st7789-tft-240x240 [] miso.logic": "3.3",
      "st7789-tft-240x240 [] vin.maxInVolts": "5",
      "st7789-tft-240x240 [] vin.minInVolts": "3.3",
      "tt-gear-motor [] m1.drawMa": "1500e",
      "tt-gear-motor [] m2.drawMa": "1500e",
      "sg90 [] vplus.minInVolts": "4.8",
      "sg90 [] vplus.maxInVolts": "6",
      "sg90 [] vplus.drawMa": "825e",
      "mg996r [] vplus.minInVolts": "4.8",
      "micro-oled-hdmi-kit [] vin.drawMa": "800",
      "micro-oled-hdmi-kit [] vin.maxInVolts": "5",
      "micro-oled-hdmi-kit [] vin.minInVolts": "3.6",
      "mg996r [] vplus.maxInVolts": "7.2",
      "mg996r [] vplus.drawMa": "2500",
      "l298n [reg5v=true,enJumpers=true] vs.minInVolts": "7",
      "l298n [reg5v=true,enJumpers=true] vs.maxInVolts": "12",
      "l298n [reg5v=true,enJumpers=true] vs.drawMa": "106",
      "l298n [reg5v=true,enJumpers=true] 5v.volts": "5",
      "l298n [reg5v=true,enJumpers=true] 5v.maxCurrentMa": "80e",
      "l298n [reg5v=true,enJumpers=true] ena.logic": "5",
      "l298n [reg5v=true,enJumpers=true] in1.logic": "5",
      "l298n [reg5v=true,enJumpers=true] in2.logic": "5",
      "l298n [reg5v=true,enJumpers=true] in3.logic": "5",
      "l298n [reg5v=true,enJumpers=true] in4.logic": "5",
      "l298n [reg5v=true,enJumpers=true] enb.logic": "5",
      "l298n [reg5v=true,enJumpers=false] vs.minInVolts": "7",
      "l298n [reg5v=true,enJumpers=false] vs.maxInVolts": "12",
      "l298n [reg5v=true,enJumpers=false] vs.drawMa": "106",
      "l298n [reg5v=true,enJumpers=false] 5v.volts": "5",
      "l298n [reg5v=true,enJumpers=false] 5v.maxCurrentMa": "80e",
      "l298n [reg5v=true,enJumpers=false] ena.logic": "5",
      "l298n [reg5v=true,enJumpers=false] in1.logic": "5",
      "l298n [reg5v=true,enJumpers=false] in2.logic": "5",
      "l298n [reg5v=true,enJumpers=false] in3.logic": "5",
      "l298n [reg5v=true,enJumpers=false] in4.logic": "5",
      "l298n [reg5v=true,enJumpers=false] enb.logic": "5",
      "l298n [reg5v=false,enJumpers=true] vs.minInVolts": "7.5e",
      "l298n [reg5v=false,enJumpers=true] vs.maxInVolts": "35",
      "l298n [reg5v=false,enJumpers=true] vs.drawMa": "70",
      "l298n [reg5v=false,enJumpers=true] 5v.minInVolts": "4.5",
      "l298n [reg5v=false,enJumpers=true] 5v.maxInVolts": "7",
      "l298n [reg5v=false,enJumpers=true] 5v.drawMa": "36",
      "l298n [reg5v=false,enJumpers=true] ena.logic": "5",
      "l298n [reg5v=false,enJumpers=true] in1.logic": "5",
      "l298n [reg5v=false,enJumpers=true] in2.logic": "5",
      "l298n [reg5v=false,enJumpers=true] in3.logic": "5",
      "l298n [reg5v=false,enJumpers=true] in4.logic": "5",
      "l298n [reg5v=false,enJumpers=true] enb.logic": "5",
      "l298n [reg5v=false,enJumpers=false] vs.minInVolts": "7.5e",
      "l298n [reg5v=false,enJumpers=false] vs.maxInVolts": "35",
      "l298n [reg5v=false,enJumpers=false] vs.drawMa": "70",
      "l298n [reg5v=false,enJumpers=false] 5v.minInVolts": "4.5",
      "l298n [reg5v=false,enJumpers=false] 5v.maxInVolts": "7",
      "l298n [reg5v=false,enJumpers=false] 5v.drawMa": "36",
      "l298n [reg5v=false,enJumpers=false] ena.logic": "5",
      "l298n [reg5v=false,enJumpers=false] in1.logic": "5",
      "l298n [reg5v=false,enJumpers=false] in2.logic": "5",
      "l298n [reg5v=false,enJumpers=false] in3.logic": "5",
      "l298n [reg5v=false,enJumpers=false] in4.logic": "5",
      "l298n [reg5v=false,enJumpers=false] enb.logic": "5",
      "tb6612fng [] vm.minInVolts": "4.5",
      "tb6612fng [] vm.maxInVolts": "13.5",
      "tb6612fng [] vm.drawMa": "5e",
      "tb6612fng [] vcc.minInVolts": "2.7",
      "tb6612fng [] vcc.maxInVolts": "5.5",
      "tb6612fng [] vcc.drawMa": "2.2",
      "hc-sr04 [] vcc.minInVolts": "4.5e",
      "hc-sr04 [] vcc.maxInVolts": "5.5e",
      "hc-sr04 [] vcc.drawMa": "15",
      "tcrt5000 [] vcc.minInVolts": "3.3",
      "tcrt5000 [] vcc.maxInVolts": "5",
      "tcrt5000 [] vcc.drawMa": "20",
      "pi-camera-module-3 [] cam-3v3.drawMa": "250e",
      "rdk-x5-camera-rs800w [] cam-3v3.drawMa": "250e",
      "rdk-x3-camera-rs400w [] cam-3v3.drawMa": "250e",
      "rdk-x3-camera-rs800w [] cam-3v3.drawMa": "250e",
      "rdk-stereo-camera [] j1-3v3.drawMa": "250e",
      "rdk-stereo-camera [] j2-3v3.drawMa": "250e",
      "yahboom-imx219-camera [] cam-3v3.drawMa": "250e",
      "realsense-d457 [] gmsl-12v.minInVolts": "10.8",
      "realsense-d457 [] gmsl-12v.maxInVolts": "13.2",
      "realsense-d457 [] gmsl-12v.drawMa": "300",
      "mpu6050-gy521 [] vcc.minInVolts": "3.3e",
      "mpu6050-gy521 [] vcc.maxInVolts": "5.5e",
      "mpu6050-gy521 [] vcc.drawMa": "10e",
      "mpu6050-gy521 [] scl.logic": "3.3",
      "mpu6050-gy521 [] sda.logic": "3.3",
      "mpu6050-gy521 [] xda.logic": "3.3",
      "mpu6050-gy521 [] xcl.logic": "3.3",
      "mpu6050-gy521 [] ad0.logic": "3.3",
      "mpu6050-gy521 [] int.logic": "3.3",
      "ws2812b-strip [leds=8] 5v.minInVolts": "3.5",
      "ws2812b-strip [leds=8] 5v.maxInVolts": "5.3",
      "ws2812b-strip [leds=8] 5v.drawMa": "480",
      "drv8833 [] vm.minInVolts": "2.7",
      "drv8833 [] vm.maxInVolts": "10.8",
      "drv8833 [] vm.drawMa": "3",
      "n20-encoder-motor [] m1.drawMa": "200",
      "n20-encoder-motor [] m2.drawMa": "200",
      "n20-encoder-motor [] enc_vcc.minInVolts": "3",
      "n20-encoder-motor [] enc_vcc.maxInVolts": "5",
      "pca9685 [] vcc.minInVolts": "3",
      "pca9685 [] vcc.maxInVolts": "5",
      "nrf24l01 [] vcc.drawMa": "13.5e",
      "nrf24l01 [] vcc.maxInVolts": "3.6",
      "nrf24l01 [] vcc.minInVolts": "1.9",
      "pca9685 [] vcc.drawMa": "10",
      "pca9685 [] vplus.maxInVolts": "12",
      "dht22 [] vcc.drawMa": "2.5",
      "dht22 [] vcc.maxInVolts": "5",
      "dht22 [] vcc.minInVolts": "3",
      "gps-neo6m [] rxd.logic": "3.3",
      "gps-neo6m [] txd.logic": "3.3",
      "gps-neo6m [] vcc.drawMa": "45",
      "gps-neo6m [] vcc.maxInVolts": "5",
      "gps-neo6m [] vcc.minInVolts": "3.6e",
      "joystick-ky023 [] vcc.drawMa": "1e",
      "joystick-ky023 [] vcc.maxInVolts": "5",
      "joystick-ky023 [] vcc.minInVolts": "3.3",
      "pir-hc-sr501 [] out.logic": "3.3",
      "pir-hc-sr501 [] vcc.drawMa": "2",
      "pir-hc-sr501 [] vcc.maxInVolts": "12",
      "pir-hc-sr501 [] vcc.minInVolts": "4.5",
      "potentiometer-10k [] vcc.drawMa": "0.5e",
      "rotary-encoder-ky040 [] vcc.maxInVolts": "5",
      "rotary-encoder-ky040 [] vcc.minInVolts": "3.3",
      "vl53l0x [] 2v8.maxCurrentMa": "100",
      "vl53l0x [] 2v8.volts": "2.8",
      "vl53l0x [] gpio.logic": "2.8",
      "vl53l0x [] vin.drawMa": "20",
      "vl53l0x [] vin.maxInVolts": "5",
      "vl53l0x [] vin.minInVolts": "3",
      "bme280 [] vin.minInVolts": "3",
      "bme280 [] vin.maxInVolts": "5",
      "bme280 [] vin.drawMa": "1e",
      "bme280 [] 3vo.volts": "3.3",
      "bme280 [] 3vo.maxCurrentMa": "100",
      "bh1750 [] vcc.minInVolts": "3.3",
      "bh1750 [] vcc.maxInVolts": "5",
      "bh1750 [] vcc.drawMa": "0.19",
      "ds3231 [] vin.minInVolts": "2.3",
      "ds3231 [] vin.maxInVolts": "5.5",
      "ds3231 [] vin.drawMa": "0.65e",
      "ds3231 [] bat.minInVolts": "2.3",
      "ds3231 [] bat.maxInVolts": "5.5",
      "ld19-lidar [] tx.logic": "3.3",
      "ld19-lidar [] pwm.logic": "3.3",
      "ld19-lidar [] p5v.minInVolts": "4.5",
      "ld19-lidar [] p5v.maxInVolts": "5.5",
      "ld19-lidar [] p5v.drawMa": "300",
      "sts3215 [id=1] bus1-vplus.minInVolts": "4",
      "sts3215 [id=1] bus1-vplus.maxInVolts": "14",
      "sts3215 [id=1] bus1-vplus.drawMa": "2700",
      "sts3215 [id=1] bus2-vplus.minInVolts": "4",
      "sts3215 [id=1] bus2-vplus.maxInVolts": "14",
      "sts3215 [id=1] bus2-vplus.drawMa": "2700",
      "bus-servo-adapter [jumper=a] dc-plus.maxInVolts": "12.6",
      "bus-servo-adapter [jumper=a] tx.logic": "3.3",
      "bus-servo-adapter [jumper=a] rx.logic": "3.3",
      "bus-servo-adapter [jumper=b] dc-plus.maxInVolts": "12.6",
      "aa-pack-4 [cells=alkaline,capacityMah=1700] plus.volts": "6",
      "aa-pack-4 [cells=alkaline,capacityMah=1700] plus.maxCurrentMa": "1000e",
      "aa-pack-4 [cells=nimh,capacityMah=1700] plus.volts": "4.8",
      "aa-pack-4 [cells=nimh,capacityMah=1700] plus.maxCurrentMa": "2000e",
      "aa-pack-6 [cells=alkaline,capacityMah=1700] plus.volts": "9",
      "aa-pack-6 [cells=alkaline,capacityMah=1700] plus.maxCurrentMa": "1000e",
      "aa-pack-6 [cells=nimh,capacityMah=1700] plus.volts": "7.2",
      "aa-pack-6 [cells=nimh,capacityMah=1700] plus.maxCurrentMa": "2000e",
      "lipo-2s [capacityMah=1000] plus.volts": "7.4",
      "lipo-2s [capacityMah=1000] plus.maxVolts": "8.4",
      "lipo-2s [capacityMah=1000] plus.maxCurrentMa": "5000e",
      "lm2596 [outVolts=5] in_plus.minInVolts": "7",
      "lm2596 [outVolts=5] in_plus.maxInVolts": "40",
      "lm2596 [outVolts=5] in_plus.drawMa": "10",
      "lm2596 [outVolts=5] out_plus.volts": "5",
      "lm2596 [outVolts=5] out_plus.maxCurrentMa": "1500",
      "lipo-1s [capacityMah=1200] plus.volts": "3.7",
      "lipo-1s [capacityMah=1200] plus.maxVolts": "4.2",
      "lipo-1s [capacityMah=1200] plus.maxCurrentMa": "2000",
      "tp4056-module [] in_plus.minInVolts": "4",
      "tp4056-module [] in_plus.maxInVolts": "8",
      "tp4056-module [] in_plus.drawMa": "1050e",
      "tp4056-module [] b_plus.maxInVolts": "4.2",
      "tp4056-module [] out_plus.volts": "3.7e",
      "tp4056-module [] out_plus.maxVolts": "4.2",
      "tp4056-module [] out_plus.maxCurrentMa": "2000e",
      "mt3608 [outVolts=5] in_plus.minInVolts": "2",
      "mt3608 [outVolts=5] in_plus.maxInVolts": "4.5e",
      "mt3608 [outVolts=5] in_plus.drawMa": "2.2",
      "mt3608 [outVolts=5] out_plus.volts": "5",
      "mt3608 [outVolts=5] out_plus.maxCurrentMa": "1000e",
      "bno085 [] vin.minInVolts": "3",
      "bno085 [] vin.maxInVolts": "5",
      "bno085 [] vin.drawMa": "14.64e",
      "bno085 [] 3vo.volts": "3.3",
      "bno085 [] 3vo.maxCurrentMa": "100",
      "bno085 [] int.logic": "3.3",
      "neopixel-ring-16 [] 5v.minInVolts": "4",
      "neopixel-ring-16 [] 5v.maxInVolts": "7",
      "neopixel-ring-16 [] 5v.drawMa": "960",
  "husb238-pd [volts=12,amps=1] vplus.maxCurrentMa": "1000",
  "husb238-pd [volts=12,amps=1] vplus.volts": "12",
  "husb238-pd [volts=12,amps=2] vplus.maxCurrentMa": "2000",
  "husb238-pd [volts=12,amps=2] vplus.volts": "12",
  "husb238-pd [volts=12,amps=3] vplus.maxCurrentMa": "3000",
  "husb238-pd [volts=12,amps=3] vplus.volts": "12",
  "husb238-pd [volts=15,amps=1] vplus.maxCurrentMa": "1000",
  "husb238-pd [volts=15,amps=1] vplus.volts": "15",
  "husb238-pd [volts=15,amps=2] vplus.maxCurrentMa": "2000",
  "husb238-pd [volts=15,amps=2] vplus.volts": "15",
  "husb238-pd [volts=15,amps=3] vplus.maxCurrentMa": "3000",
  "husb238-pd [volts=15,amps=3] vplus.volts": "15",
  "husb238-pd [volts=18,amps=1] vplus.maxCurrentMa": "1000",
  "husb238-pd [volts=18,amps=1] vplus.volts": "18",
  "husb238-pd [volts=18,amps=2] vplus.maxCurrentMa": "2000",
  "husb238-pd [volts=18,amps=2] vplus.volts": "18",
  "husb238-pd [volts=18,amps=3] vplus.maxCurrentMa": "3000",
  "husb238-pd [volts=18,amps=3] vplus.volts": "18",
  "husb238-pd [volts=20,amps=1] vplus.maxCurrentMa": "1000",
  "husb238-pd [volts=20,amps=1] vplus.volts": "20",
  "husb238-pd [volts=20,amps=2] vplus.maxCurrentMa": "2000",
  "husb238-pd [volts=20,amps=2] vplus.volts": "20",
  "husb238-pd [volts=20,amps=3] vplus.maxCurrentMa": "3000",
  "husb238-pd [volts=20,amps=3] vplus.volts": "20",
  "husb238-pd [volts=5,amps=1] vplus.maxCurrentMa": "1000",
  "husb238-pd [volts=5,amps=1] vplus.volts": "5",
  "husb238-pd [volts=5,amps=2] vplus.maxCurrentMa": "2000",
  "husb238-pd [volts=5,amps=2] vplus.volts": "5",
  "husb238-pd [volts=5,amps=3] vplus.maxCurrentMa": "3000",
  "husb238-pd [volts=5,amps=3] vplus.volts": "5",
  "husb238-pd [volts=9,amps=1] vplus.maxCurrentMa": "1000",
  "husb238-pd [volts=9,amps=1] vplus.volts": "9",
  "husb238-pd [volts=9,amps=2] vplus.maxCurrentMa": "2000",
  "husb238-pd [volts=9,amps=2] vplus.volts": "9",
  "husb238-pd [volts=9,amps=3] vplus.maxCurrentMa": "3000",
  "husb238-pd [volts=9,amps=3] vplus.volts": "9",
  "max17048-fuel-gauge [] bat.drawMa": "0.04",
  "max17048-fuel-gauge [] bat.maxInVolts": "4.5",
  "max17048-fuel-gauge [] bat.minInVolts": "2.5",
  "max17048-fuel-gauge [] vin.drawMa": "1.8e",
  "max17048-fuel-gauge [] vin.maxInVolts": "5",
  "max17048-fuel-gauge [] vin.minInVolts": "3",
  "pololu-s9v11f3s5 [output=3.3,input=cell] vin.drawMa": "0.2",
  "pololu-s9v11f3s5 [output=3.3,input=cell] vin.maxInVolts": "16",
  "pololu-s9v11f3s5 [output=3.3,input=cell] vin.minInVolts": "3",
  "pololu-s9v11f3s5 [output=3.3,input=cell] vout.maxCurrentMa": "1150e",
  "pololu-s9v11f3s5 [output=3.3,input=cell] vout.volts": "3.3",
  "pololu-s9v11f3s5 [output=3.3,input=mid] vin.drawMa": "0.2",
  "pololu-s9v11f3s5 [output=3.3,input=mid] vin.maxInVolts": "16",
  "pololu-s9v11f3s5 [output=3.3,input=mid] vin.minInVolts": "3",
  "pololu-s9v11f3s5 [output=3.3,input=mid] vout.maxCurrentMa": "1500",
  "pololu-s9v11f3s5 [output=3.3,input=mid] vout.volts": "3.3",
  "pololu-s9v11f3s5 [output=5,input=cell] vin.drawMa": "0.2",
  "pololu-s9v11f3s5 [output=5,input=cell] vin.maxInVolts": "16",
  "pololu-s9v11f3s5 [output=5,input=cell] vin.minInVolts": "3",
  "pololu-s9v11f3s5 [output=5,input=cell] vout.maxCurrentMa": "900e",
  "pololu-s9v11f3s5 [output=5,input=cell] vout.volts": "5",
  "pololu-s9v11f3s5 [output=5,input=mid] vin.drawMa": "0.2",
  "pololu-s9v11f3s5 [output=5,input=mid] vin.maxInVolts": "16",
  "pololu-s9v11f3s5 [output=5,input=mid] vin.minInVolts": "3",
  "pololu-s9v11f3s5 [output=5,input=mid] vout.maxCurrentMa": "1500",
  "pololu-s9v11f3s5 [output=5,input=mid] vout.volts": "5",
  "pololu-s9v11f5 [input=cell] vin.drawMa": "0.2",
  "pololu-s9v11f5 [input=cell] vin.maxInVolts": "16",
  "pololu-s9v11f5 [input=cell] vin.minInVolts": "3",
  "pololu-s9v11f5 [input=cell] vout.maxCurrentMa": "800e",
  "pololu-s9v11f5 [input=cell] vout.volts": "5",
  "pololu-s9v11f5 [input=high] vin.drawMa": "0.2",
  "pololu-s9v11f5 [input=high] vin.maxInVolts": "16",
  "pololu-s9v11f5 [input=high] vin.minInVolts": "3",
  "pololu-s9v11f5 [input=high] vout.maxCurrentMa": "1250e",
  "pololu-s9v11f5 [input=high] vout.volts": "5",
  "pololu-s9v11f5 [input=mid] vin.drawMa": "0.2",
  "pololu-s9v11f5 [input=mid] vin.maxInVolts": "16",
  "pololu-s9v11f5 [input=mid] vin.minInVolts": "3",
  "pololu-s9v11f5 [input=mid] vout.maxCurrentMa": "1500",
  "pololu-s9v11f5 [input=mid] vout.volts": "5",
      "level-shifter-bss138 [] lv.minInVolts": "1.8",
      "level-shifter-bss138 [] lv.drawMa": "1.3e",
      "level-shifter-bss138 [] hv.maxInVolts": "10",
      "level-shifter-bss138 [] hv.drawMa": "2e",
      "rdk-x5-power-adapter [] usb-vbus.volts": "5",
      "rdk-x5-power-adapter [] usb-vbus.maxVolts": "5.1",
      "rdk-x5-power-adapter [] usb-vbus.maxCurrentMa": "5000",
      "dc-power-supply-12v [] dc-vplus.volts": "12",
      "dc-power-supply-12v [] dc-vplus.maxCurrentMa": "5500",
      "power-supply-12v-5a [] plus.volts": "12",
      "power-supply-12v-5a [] plus.maxCurrentMa": "5000",
      "rdk-x5-poe-module [] 5v.volts": "5",
      "rdk-x5-poe-module [] 5v.maxCurrentMa": "4500",
      "rdk-s100-camera-board [] cam0-3v3.volts": "3.3",
      "rdk-s100-camera-board [] cam0-3v3.maxCurrentMa": "500",
      "rdk-s100-camera-board [] cam1-3v3.volts": "3.3",
      "rdk-s100-camera-board [] cam1-3v3.maxCurrentMa": "500",
      "rdk-s100-camera-board [] gmsl1-12v.volts": "12",
      "rdk-s100-camera-board [] gmsl1-12v.maxCurrentMa": "700",
      "rdk-s100-camera-board [] gmsl2-12v.volts": "12",
      "rdk-s100-camera-board [] gmsl2-12v.maxCurrentMa": "700",
      "rdk-s100-camera-board [] gmsl3-12v.volts": "12",
      "rdk-s100-camera-board [] gmsl3-12v.maxCurrentMa": "700",
      "rdk-s100-camera-board [] gmsl4-12v.volts": "12",
      "rdk-s100-camera-board [] gmsl4-12v.maxCurrentMa": "700",
      "rdk-s100-camera-board [] jack-vplus.minInVolts": "12",
      "rdk-s100-camera-board [] jack-vplus.maxInVolts": "12",
      "pi-pico-2 io.maxCurrentMa": "12",
      "pi-pico-2 io.logic": "3.3",
      "pi-pico-2 [usb=true] pin36.volts": "3.3",
      "pi-pico-2 [usb=true] pin36.maxCurrentMa": "300",
      "pi-pico-2 [usb=true] pin39.volts": "4.7e",
      "pi-pico-2 [usb=true] pin39.maxCurrentMa": "60e",
      "pi-pico-2 [usb=true] pin39.minInVolts": "1.8",
      "pi-pico-2 [usb=true] pin39.maxInVolts": "5.5",
      "pi-pico-2 [usb=true] pin39.maxVolts": "5e",
      "pi-pico-2 [usb=true] pin39.drawMa": "20e",
      "pi-pico-2 [usb=true] pin40.volts": "5",
      "pi-pico-2 [usb=true] pin40.maxCurrentMa": "120e",
      "pi-pico-2 [usb=true] pin40.minInVolts": "4.5",
      "pi-pico-2 [usb=true] pin40.maxInVolts": "5.5",
      "pi-pico-2 [usb=true] pin40.drawMa": "20e",
      "pi-pico-2 [usb=false] pin36.volts": "3.3",
      "pi-pico-2 [usb=false] pin36.maxCurrentMa": "300",
      "pi-pico-2 [usb=false] pin39.volts": "4.7e",
      "pi-pico-2 [usb=false] pin39.maxCurrentMa": "60e",
      "pi-pico-2 [usb=false] pin39.minInVolts": "1.8",
      "pi-pico-2 [usb=false] pin39.maxInVolts": "5.5",
      "pi-pico-2 [usb=false] pin39.maxVolts": "5e",
      "pi-pico-2 [usb=false] pin39.drawMa": "20e",
      "pi-pico-2 [usb=false] pin40.volts": "5",
      "pi-pico-2 [usb=false] pin40.maxCurrentMa": "120e",
      "pi-pico-2 [usb=false] pin40.minInVolts": "4.5",
      "pi-pico-2 [usb=false] pin40.maxInVolts": "5.5",
      "pi-pico-2 [usb=false] pin40.drawMa": "20e",
      "esp32-s3-devkitc-1 io.maxCurrentMa": "20e",
      "esp32-s3-devkitc-1 io.logic": "3.3",
      "esp32-s3-devkitc-1 [usb=true] 3v3_1.volts": "3.3",
      "esp32-s3-devkitc-1 [usb=true] 3v3_1.maxCurrentMa": "50e",
      "esp32-s3-devkitc-1 [usb=true] 3v3_1.minInVolts": "3",
      "esp32-s3-devkitc-1 [usb=true] 3v3_1.maxInVolts": "3.6",
      "esp32-s3-devkitc-1 [usb=true] 3v3_1.drawMa": "370e",
      "esp32-s3-devkitc-1 [usb=true] 3v3_2.volts": "3.3",
      "esp32-s3-devkitc-1 [usb=true] 3v3_2.maxCurrentMa": "50e",
      "esp32-s3-devkitc-1 [usb=true] 3v3_2.minInVolts": "3",
      "esp32-s3-devkitc-1 [usb=true] 3v3_2.maxInVolts": "3.6",
      "esp32-s3-devkitc-1 [usb=true] 3v3_2.drawMa": "370e",
      "esp32-s3-devkitc-1 [usb=true] 5v.volts": "5",
      "esp32-s3-devkitc-1 [usb=true] 5v.maxCurrentMa": "80e",
      "esp32-s3-devkitc-1 [usb=true] 5v.minInVolts": "3.7",
      "esp32-s3-devkitc-1 [usb=true] 5v.maxInVolts": "5.5e",
      "esp32-s3-devkitc-1 [usb=true] 5v.drawMa": "370e",
      "esp32-s3-devkitc-1 [usb=false] 3v3_1.volts": "3.3",
      "esp32-s3-devkitc-1 [usb=false] 3v3_1.maxCurrentMa": "50e",
      "esp32-s3-devkitc-1 [usb=false] 3v3_1.minInVolts": "3",
      "esp32-s3-devkitc-1 [usb=false] 3v3_1.maxInVolts": "3.6",
      "esp32-s3-devkitc-1 [usb=false] 3v3_1.drawMa": "370e",
      "esp32-s3-devkitc-1 [usb=false] 3v3_2.volts": "3.3",
      "esp32-s3-devkitc-1 [usb=false] 3v3_2.maxCurrentMa": "50e",
      "esp32-s3-devkitc-1 [usb=false] 3v3_2.minInVolts": "3",
      "esp32-s3-devkitc-1 [usb=false] 3v3_2.maxInVolts": "3.6",
      "esp32-s3-devkitc-1 [usb=false] 3v3_2.drawMa": "370e",
      "esp32-s3-devkitc-1 [usb=false] 5v.volts": "5",
      "esp32-s3-devkitc-1 [usb=false] 5v.maxCurrentMa": "80e",
      "esp32-s3-devkitc-1 [usb=false] 5v.minInVolts": "3.7",
      "esp32-s3-devkitc-1 [usb=false] 5v.maxInVolts": "5.5e",
      "esp32-s3-devkitc-1 [usb=false] 5v.drawMa": "370e",
      "arduino-nano io.maxCurrentMa": "20",
      "arduino-nano io.logic": "5",
      "arduino-nano [usb=true] 3v3.volts": "3.3",
      "arduino-nano [usb=true] 3v3.maxCurrentMa": "50",
      "arduino-nano [usb=true] 5v.volts": "5",
      "arduino-nano [usb=true] 5v.maxCurrentMa": "430e",
      "arduino-nano [usb=true] 5v.minInVolts": "4.5",
      "arduino-nano [usb=true] 5v.maxInVolts": "5.5",
      "arduino-nano [usb=true] 5v.drawMa": "19e",
      "arduino-nano [usb=true] vin.minInVolts": "7",
      "arduino-nano [usb=true] vin.maxInVolts": "12",
      "arduino-nano [usb=true] vin.drawMa": "19e",
      "arduino-nano [usb=false] 3v3.volts": "3.3",
      "arduino-nano [usb=false] 3v3.maxCurrentMa": "50",
      "arduino-nano [usb=false] 5v.volts": "5",
      "arduino-nano [usb=false] 5v.maxCurrentMa": "270e",
      "arduino-nano [usb=false] 5v.minInVolts": "4.5",
      "arduino-nano [usb=false] 5v.maxInVolts": "5.5",
      "arduino-nano [usb=false] 5v.drawMa": "19e",
      "arduino-nano [usb=false] vin.minInVolts": "7",
      "arduino-nano [usb=false] vin.maxInVolts": "12",
      "arduino-nano [usb=false] vin.drawMa": "19e",
      "a4988 [] vdd.drawMa": "8",
      "a4988 [] vdd.maxInVolts": "5.5",
      "a4988 [] vdd.minInVolts": "3",
      "a4988 [] vmot.drawMa": "4",
      "a4988 [] vmot.maxInVolts": "35",
      "a4988 [] vmot.minInVolts": "8",
      "hc05-bluetooth [] en.logic": "3.3",
      "hc05-bluetooth [] rxd.logic": "3.3",
      "hc05-bluetooth [] state.logic": "3.3",
      "hc05-bluetooth [] txd.logic": "3.3",
      "hc05-bluetooth [] vcc.drawMa": "45e",
      "hc05-bluetooth [] vcc.maxInVolts": "6",
      "hc05-bluetooth [] vcc.minInVolts": "3.6",
      "nema17-stepper [] a1.drawMa": "1680e",
      "nema17-stepper [] a2.drawMa": "1680e",
      "nema17-stepper [] b1.drawMa": "1680e",
      "nema17-stepper [] b2.drawMa": "1680e",
      "relay-module-5v-1ch [] vcc.drawMa": "90e",
      "relay-module-5v-1ch [] vcc.maxInVolts": "5.5e",
      "relay-module-5v-1ch [] vcc.minInVolts": "4.5e",
      "lcd-1602-i2c [] vcc.drawMa": "164e",
      "lcd-1602-i2c [] vcc.maxInVolts": "5.5e",
      "lcd-1602-i2c [] vcc.minInVolts": "4.5e",
      "arducam-mini-2mp-plus [] vcc.drawMa": "70",
      "arducam-mini-2mp-plus [] vcc.maxInVolts": "5",
      "arducam-mini-2mp-plus [] vcc.minInVolts": "3.3",
      "epaper-2in13-v4 [] vcc.drawMa": "8e",
      "epaper-2in13-v4 [] vcc.maxInVolts": "5",
      "epaper-2in13-v4 [] vcc.minInVolts": "3.3",
      "ht16k33-alphanumeric [] vcc.drawMa": "80e",
      "ht16k33-alphanumeric [] vcc.maxInVolts": "5",
      "ht16k33-alphanumeric [] vcc.minInVolts": "3",
      "max7219-digits [] vcc.drawMa": "330",
      "max7219-digits [] vcc.maxInVolts": "5.5",
      "max7219-digits [] vcc.minInVolts": "4",
      "tm1637-display [] vcc.drawMa": "80",
      "tm1637-display [] vcc.maxInVolts": "5.5",
      "tm1637-display [] vcc.minInVolts": "3.3",
      "max7219-matrix [] vcc.drawMa": "330",
      "max7219-matrix [] vcc.maxInVolts": "5.5",
      "max7219-matrix [] vcc.minInVolts": "4",
      "ssd1306-oled-i2c [] scl.logic": "3.3",
      "ssd1306-oled-i2c [] sda.logic": "3.3",
      "ssd1306-oled-i2c [] vcc.drawMa": "20e",
      "ssd1306-oled-i2c [] vcc.maxInVolts": "5.5e",
      "ssd1306-oled-i2c [] vcc.minInVolts": "3.3",
      "sh1106-oled-i2c [] scl.logic": "3.3",
      "sh1106-oled-i2c [] sda.logic": "3.3",
      "sh1106-oled-i2c [] vcc.drawMa": "50e",
      "sh1106-oled-i2c [] vcc.maxInVolts": "5.5",
      "sh1106-oled-i2c [] vcc.minInVolts": "2.8",
      "ssd1306-oled-128x32-i2c [] scl.logic": "3.3",
      "ssd1306-oled-128x32-i2c [] sda.logic": "3.3",
      "ssd1306-oled-128x32-i2c [] vcc.maxInVolts": "5.5e",
      "ssd1306-oled-128x32-i2c [] vcc.minInVolts": "3.3",
      "waveshare-oled-049-i2c [] vcc.maxInVolts": "5.5e",
      "waveshare-oled-049-i2c [] vcc.minInVolts": "3.3",
      "battery-9v [capacityMah=450] plus.maxCurrentMa": "50e",
      "battery-9v [capacityMah=450] plus.volts": "9",
      "drv8825 [] vmot.drawMa": "8",
      "drv8825 [] vmot.maxInVolts": "45",
      "drv8825 [] vmot.minInVolts": "8.2",
      "ir-obstacle-ky032 [] vcc.drawMa": "20e",
      "ir-obstacle-ky032 [] vcc.maxInVolts": "5",
      "ir-obstacle-ky032 [] vcc.minInVolts": "3.3",
      "lipo-3s [capacityMah=1000] plus.maxCurrentMa": "5000e",
      "lipo-3s [capacityMah=1000] plus.maxVolts": "12.6",
      "lipo-3s [capacityMah=1000] plus.volts": "11.1",
      "mg90s [] vplus.drawMa": "700e",
      "mg90s [] vplus.maxInVolts": "6",
      "mg90s [] vplus.minInVolts": "4.8",
      "photoresistor-ky018 [] vcc.drawMa": "0.5e",
      "photoresistor-ky018 [] vcc.maxInVolts": "5",
      "photoresistor-ky018 [] vcc.minInVolts": "3.3",
      "soil-moisture-capacitive [] aout.logic": "3",
      "soil-moisture-capacitive [] vcc.drawMa": "5",
      "soil-moisture-capacitive [] vcc.maxInVolts": "5.5",
      "soil-moisture-capacitive [] vcc.minInVolts": "3.3",
    });
  });

  it("every io pin of a board has the same limit and level", () => {
    for (const id of [
      "arduino-uno-r3",
      "esp32-devkitc",
      "raspberry-pi-5",
      "rdk-x5",
      "rdk-x3",
      "rdk-s100",
      "pi-pico-2",
      "esp32-s3-devkitc-1",
      "arduino-nano",
    ]) {
      const io = pinsOf(id).filter((p) => p.kind === "io");
      const keys = new Set(
        io.map((p) => `${fig(p.maxCurrentMa)?.value}/${logicVolts(p)}`),
      );
      expect(keys.size, id).toBe(1);
    }
  });

  it("lm2596 input stays 2 V above the output it is set to", () => {
    const minIn = (outVolts: number) =>
      pinOf("lm2596", "in_plus", { outVolts }).minInVolts!.value;
    expect(minIn(1.25)).toBe(4.5);
    expect(minIn(3.3)).toBe(5.3);
    expect(minIn(5)).toBe(7);
    expect(minIn(12)).toBe(14);
    expect(minIn(24)).toBe(26);
  });
});

describe("review fixes", () => {
  const maxCurrent = (id: string, pin: string, s: SettingValues) =>
    pinOf(id, pin, s).maxCurrentMa!.value;

  it("l298n supply range depends on the 5V jumper", () => {
    const withReg = pinOf("l298n", "vs", { reg5v: true });
    const noReg = pinOf("l298n", "vs", { reg5v: false });
    expect(withReg.minInVolts!.source).toContain("l78m");
    expect(withReg.maxInVolts!.source).toContain("handsontec");
    expect(noReg.minInVolts!.source).toContain("l298");
    expect(noReg.maxInVolts!.source).toContain("handsontec");
  });

  it("board rails on USB share the USB budget", () => {
    // Uno: 500 mA fuse, minus 50 mA for the board (the 3.3 V regulator is fed from 5V).
    const unoSum =
      maxCurrent("arduino-uno-r3", "5v", { usb: true }) +
      maxCurrent("arduino-uno-r3", "3v3", { usb: true });
    expect(unoSum).toBeLessThanOrEqual(500 - 50);
    // ESP32: 500 mA, minus 260 mA for the board (Wi-Fi transmit average + USB chip).
    const espSum =
      maxCurrent("esp32-devkitc", "5v", { usb: true }) +
      maxCurrent("esp32-devkitc", "3v3", { usb: true });
    expect(espSum).toBeLessThanOrEqual(500 - 260);
    expect(
      pinOf("esp32-devkitc", "3v3", { usb: true }).maxCurrentMa!.source,
    ).toBe(pinOf("esp32-devkitc", "5v", { usb: true }).maxCurrentMa!.source);
  });

  it("tb6612fng warns about 3.3 V boards and labels match the silkscreen", () => {
    expect(getPart("tb6612fng")!.description).toContain(
      "With a 3.3 V board, power VCC from 3.3 V — the inputs need 0.7 × VCC to read high.",
    );
    const label = (id: string) => pinOf("tb6612fng", id).label;
    expect([label("ao1"), label("ao2"), label("bo1"), label("bo2")]).toEqual([
      "A01",
      "A02",
      "B01",
      "B02",
    ]);
  });

  it("esp32 labels follow the V4 silkscreen, ids unchanged", () => {
    const label = (id: string) => pinOf("esp32-devkitc", id).label;
    expect(label("gpio36")).toBe("SVP (GPIO36)");
    expect(label("gpio39")).toBe("SVN (GPIO39)");
    expect(label("gpio9")).toBe("SD2 (GPIO9)");
    expect(label("gpio10")).toBe("SD3 (GPIO10)");
    expect(label("gpio8")).toBe("SD1 (GPIO8)");
    expect(label("gpio7")).toBe("SD0 (GPIO7)");
    expect(getPart("esp32-devkitc")!.description).toContain("ESP32-WROOM-32E");
  });
});

describe("ports", () => {
  const withPorts = CATALOG.filter((p) => p.ports?.length);

  it("port ids are unique per part and never collide with pin ids", () => {
    for (const part of withPorts) {
      const ids = part.ports!.map((p) => p.id);
      expect(new Set(ids).size, part.id).toBe(ids.length);
      for (const s of settingsCombos(part)) {
        const pinIds = new Set(resolvePins(part, s).map((p) => p.id));
        for (const id of ids)
          expect(pinIds.has(id), `${part.id}/${id}`).toBe(false);
      }
    }
  });

  it("every port line pin's id is its port's id and line", () => {
    for (const part of withPorts) {
      for (const s of settingsCombos(part)) {
        for (const pin of resolvePins(part, s)) {
          if (!pin.port) continue;
          expect(pin.id, `${part.id}/${pin.id}`).toBe(`${pin.port.id}-${pin.port.line}`);
        }
      }
    }
  });

  it("every port line pin names an existing port, and no port line pin has a side-only role", () => {
    const roles = ["ground", "power-in", "power-out", "power-rail"];
    for (const part of CATALOG) {
      const portIds = new Set((part.ports ?? []).map((p) => p.id));
      for (const s of settingsCombos(part)) {
        for (const pin of resolvePins(part, s)) {
          if (!pin.port) continue;
          expect(portIds.has(pin.port.id), `${part.id}/${pin.id}`).toBe(true);
          expect(roles, `${part.id}/${pin.id}`).toContain(pin.kind);
        }
      }
    }
  });

  it("no part has both bottom-side pins and ports", () => {
    for (const part of withPorts) {
      for (const s of settingsCombos(part)) {
        const bottom = resolvePins(part, s).filter(
          (p) => !p.port && p.side === "bottom",
        );
        expect(
          bottom.map((p) => p.id),
          part.id,
        ).toEqual([]);
      }
    }
  });

  it("every cable type joins known port types, has a source, and inBoxWith names catalog parts", () => {
    for (const cable of CABLE_TYPES) {
      for (const end of cable.ends) {
        expect(PORT_TYPE_LABEL[end], `${cable.id}/${end}`).toBeTruthy();
      }
      expect(cable.sources.length, cable.id).toBeGreaterThan(0);
      for (const url of cable.sources) expect(url).toMatch(/^https?:\/\//);
      for (const id of cable.inBoxWith) {
        expect(getPart(id), `${cable.id}/${id}`).toBeDefined();
      }
    }
  });

  it("cable type ids are unique", () => {
    const ids = CABLE_TYPES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("the cable types", () => {
    expect(
      CABLE_TYPES.map((c) => [c.id, c.name, c.ends, c.priceUsd, c.inBoxWith]),
    ).toEqual([
      [
        "pi-camera-ribbon",
        "Standard camera cable",
        ["csi-15", "csi-15"],
        0,
        ["pi-camera-module-3"],
      ],
      [
        "pi-5-camera-cable",
        "Standard–Mini camera cable",
        ["csi-22", "csi-15"],
        1,
        ["rdk-x5-camera-rs800w", "yahboom-imx219-camera"],
      ],
      [
        "rdk-camera-ribbon-22",
        "22-pin camera ribbon",
        ["csi-22", "csi-22"],
        0,
        ["rdk-stereo-camera"],
      ],
      [
        "rdk-camera-ribbon-24",
        "24-pin camera ribbon",
        ["csi-24", "csi-24"],
        0,
        [
          "rdk-x3-camera-rs400w",
          "rdk-x3-camera-rs800w",
          "rdk-x3-camera-adapter",
        ],
      ],
      [
        "usb-c-lead",
        "Attached USB-C lead",
        ["usb-c", "usb-c"],
        0,
        ["rdk-x5-power-adapter"],
      ],
      [
        "rdk-x5-poe-mount",
        "PoE header mount",
        ["poe-header", "poe-header"],
        0,
        ["rdk-x5-poe-module"],
      ],
      [
        "bus-servo-cable",
        "3-pin bus servo cable",
        ["feetech-bus", "feetech-bus"],
        0.33,
        ["sts3215"],
      ],
      [
        "dc-power-supply-12v-lead",
        "Attached DC lead",
        ["dc-6025", "dc-6025"],
        0,
        ["dc-power-supply-12v"],
      ],
      [
        "rdk-s100-camera-board-mount",
        "Camera board mount",
        ["s100-camera-b2b", "s100-camera-b2b"],
        0,
        ["rdk-s100-camera-board"],
      ],
      [
        "seeed-mini-fakra-4in1-cable",
        "Seeed Mini-Fakra 4-in-1 Cable",
        ["gmsl-mini-fakra", "fakra-c"],
        39,
        [],
      ],
      // R201: a board's micro-HDMI port to a standard HDMI socket, and to the HUD kit's micro-HDMI input.
      ["micro-hdmi-to-hdmi-cable", "Micro-HDMI to HDMI cable", ["micro-hdmi", "hdmi"], 6, []],
      ["micro-hdmi-cable", "Micro-HDMI to micro-HDMI cable", ["micro-hdmi", "micro-hdmi"], 6, []],
    ]);
    // One cable's four legs serve one camera board's four GMSL sockets.
    expect(
      CABLE_TYPES.filter((c) => c.onePerPart).map((c) => [c.id, c.onePerPart]),
    ).toEqual([["seeed-mini-fakra-4in1-cable", "gmsl-mini-fakra"]]);
  });

  it("cableTypeFor is order-insensitive", () => {
    expect(cableTypeFor("csi-22", "csi-15")?.id).toBe("pi-5-camera-cable");
    expect(cableTypeFor("csi-15", "csi-22")?.id).toBe("pi-5-camera-cable");
    expect(cableTypeFor("csi-15", "csi-15")?.id).toBe("pi-camera-ribbon");
    expect(cableTypeFor("csi-22", "csi-22")?.id).toBe("rdk-camera-ribbon-22");
    expect(cableTypeFor("csi-24", "csi-24")?.id).toBe("rdk-camera-ribbon-24");
    expect(cableTypeFor("csi-24", "csi-15")).toBeUndefined();
    expect(cableTypeFor("csi-24", "csi-22")).toBeUndefined();
    expect(cableTypeFor("usb-c", "usb-c")?.id).toBe("usb-c-lead");
    expect(cableTypeFor("poe-header", "poe-header")?.id).toBe(
      "rdk-x5-poe-mount",
    );
    expect(cableTypeFor("poe-header", "usb-c")).toBeUndefined();
    expect(cableTypeFor("feetech-bus", "feetech-bus")?.id).toBe(
      "bus-servo-cable",
    );
    expect(cableTypeFor("feetech-bus", "usb-c")).toBeUndefined();
    expect(cableTypeFor("dc-6025", "dc-6025")?.id).toBe(
      "dc-power-supply-12v-lead",
    );
    expect(cableTypeFor("dc-6025", "usb-c")).toBeUndefined();
    expect(cableTypeFor("s100-camera-b2b", "s100-camera-b2b")?.id).toBe(
      "rdk-s100-camera-board-mount",
    );
    // The D457's FAKRA C joins the camera board's mini-FAKRA through Seeed's
    // 4-in-1 cable, and nothing else.
    for (const t of Object.keys(PORT_TYPE_LABEL) as PortType[])
      expect(cableTypeFor("fakra-c", t)?.id, t).toBe(
        t === "gmsl-mini-fakra" ? "seeed-mini-fakra-4in1-cable" : undefined,
      );
    expect(cableTypeFor("usb-c", "dc-6025")).toBeUndefined();
    expect(cableTypeFor("usb-c", "csi-15")).toBeUndefined();
    expect(cableTypeFor("csi-15", "usb-c")).toBeUndefined();
  });

  it("worksWith names catalog boards", () => {
    for (const part of withPorts) {
      for (const port of part.ports!) {
        for (const id of port.worksWith ?? []) {
          expect(getPart(id)?.category, `${part.id}/${port.id}/${id}`).toBe(
            "Boards",
          );
        }
      }
    }
  });
});

describe("power budget data", () => {
  function eachPowerChecked(
    fn: (part: PartDef, pins: PinDef[], where: string) => void,
  ) {
    eachResolved((part, pins, s) => {
      fn(part, pins, `${part.id} ${JSON.stringify(s)}`);
    });
  }

  it("every drawMa pin has a typicalMa no larger", () => {
    eachPowerChecked((_part, pins, where) => {
      for (const pin of pins) {
        if (!pin.drawMa) continue;
        const w = `${where} ${pin.id}`;
        expect(pin.typicalMa, w).toBeDefined();
        expect(pin.typicalMa!.value, w).toBeLessThanOrEqual(pin.drawMa.value);
      }
    });
  });

  it("every pass-through output has drawsFrom, and none lists itself", () => {
    eachPowerChecked((part, pins, where) => {
      if (part.alwaysPowered) return;
      const ids = new Set(pins.map((p) => p.id));
      for (const pin of pins) {
        if (!["power-out", "power-rail", "motor-out"].includes(pin.kind))
          continue;
        const w = `${where} ${pin.id}`;
        // power-rail pins are also inputs, so a rail fed only from outside
        // (USB, which is not a pin) has none.
        if (pin.kind !== "power-rail") expect(pin.drawsFrom, w).toBeDefined();
        const d = pin.drawsFrom;
        if (!d) continue;
        expect(d.pins, w).not.toContain(pin.id);
        expect(d.pins.length, w).toBeGreaterThanOrEqual(1);
        for (const id of d.pins)
          expect(ids.has(id), `${w} -> ${id}`).toBe(true);
        if (d.converter === "switching") {
          expect(d.efficiency, w).toBeDefined();
          expect(d.efficiency!.value, w).toBeGreaterThan(0);
          expect(d.efficiency!.value, w).toBeLessThanOrEqual(1);
        }
      }
    });
  });

  it("every battery has a capacity and a usable fraction", () => {
    eachPowerChecked((part, pins, where) => {
      if (part.settings?.some((s) => s.id === "capacityMah")) {
        const outs = pins.filter(
          (p) => p.kind === "power-out" && p.usableFraction,
        );
        expect(outs.length, where).toBeGreaterThanOrEqual(1);
        for (const p of outs) {
          expect(p.usableFraction!.value, where).toBeGreaterThan(0);
          expect(p.usableFraction!.value, where).toBeLessThanOrEqual(1);
        }
      }
    });
    for (const id of ["aa-pack-4", "aa-pack-6", "lipo-2s"]) {
      const part = getPart(id)!;
      expect(
        part.settings?.some((s) => s.id === "capacityMah"),
        id,
      ).toBe(true);
    }
  });

  it("battery capacity defaults and usable fractions are pinned", () => {
    for (const id of ["aa-pack-4", "aa-pack-6", "lipo-2s"]) {
      const cap = getPart(id)!.settings!.find((x) => x.id === "capacityMah")!;
      expect(cap, id).toMatchObject({
        label: "Capacity (mAh)",
        type: "number",
        min: 100,
        max: 20000,
        step: 50,
        unit: "mAh",
      });
    }
    for (const id of ["aa-pack-4", "aa-pack-6"])
      expect(defaultSettings(getPart(id)!).capacityMah, id).toBe(1700);
    expect(defaultSettings(getPart("lipo-2s")!).capacityMah).toBe(1000);
    for (const id of ["aa-pack-4", "aa-pack-6"]) {
      const alk = pinOf(id, "plus", { cells: "alkaline" }).usableFraction!;
      const nimh = pinOf(id, "plus", { cells: "nimh" }).usableFraction!;
      expect([alk.value, alk.estimate], id).toEqual([0.8, true]);
      expect([nimh.value, nimh.estimate], id).toEqual([0.9, true]);
    }
    const lipo = pinOf("lipo-2s", "plus").usableFraction!;
    expect([lipo.value, lipo.estimate]).toEqual([0.8, true]);
  });

  it("typical draws of non-board parts are pinned", () => {
    // [part, pin, settings, value, estimate]
    const rows: [string, string, SettingValues, number, boolean][] = [
      ["tt-gear-motor", "m1", {}, 160, false],
      ["tt-gear-motor", "m2", {}, 160, false],
      ["sg90", "vplus", {}, 175, true],
      ["mg996r", "vplus", {}, 700, true],
      ["sts3215", "bus1-vplus", {}, 180, false],
      ["sts3215", "bus2-vplus", {}, 180, false],
      ["l298n", "vs", { reg5v: true }, 74, false],
      ["l298n", "vs", { reg5v: false }, 50, false],
      ["l298n", "5v", { reg5v: false }, 24, false],
      ["tb6612fng", "vm", {}, 5, true],
      ["tb6612fng", "vcc", {}, 1.5, false],
      ["hc-sr04", "vcc", {}, 15, false],
      ["tcrt5000", "vcc", {}, 20, false],
      ["mpu6050-gy521", "vcc", {}, 5, true],
      ["bme280", "vin", {}, 1, true],
      ["bh1750", "vcc", {}, 0.12, true],
      ["ds3231", "vin", {}, 0.17, true],
      ["nrf24l01", "vcc", {}, 13.5, false],
      ["vl53l0x", "vin", {}, 19, false],
      ["pir-hc-sr501", "vcc", {}, 2, false],
      ["dht22", "vcc", {}, 2.5, false],
      ["gps-neo6m", "vcc", {}, 45, false],
      ["joystick-ky023", "vcc", {}, 1, true],
      ["potentiometer-10k", "vcc", {}, 0.5, true],
      ["pca9685", "vcc", {}, 6, false],
      ["drv8833", "vm", {}, 1.7, false],
      ["n20-encoder-motor", "m1", {}, 100, false],
      ["n20-encoder-motor", "m2", {}, 100, false],
      ["ws2812b-strip", "5v", {}, 160, false],
      ["ws2812b-strip", "5v", { leds: 30 }, 600, false],
      ["ld19-lidar", "p5v", {}, 180, false],
      ["pi-camera-module-3", "cam-3v3", {}, 250, true],
      ["rdk-x5-camera-rs800w", "cam-3v3", {}, 250, true],
      ["rdk-x3-camera-rs400w", "cam-3v3", {}, 250, true],
      ["rdk-x3-camera-rs800w", "cam-3v3", {}, 250, true],
      ["rdk-stereo-camera", "j1-3v3", {}, 250, true],
      ["rdk-stereo-camera", "j2-3v3", {}, 250, true],
      ["yahboom-imx219-camera", "cam-3v3", {}, 250, true],
      ["realsense-d457", "gmsl-12v", {}, 300, false],
      ["lm2596", "in_plus", {}, 5, false],
      ["level-shifter-bss138", "lv", {}, 0.33, true],
      ["level-shifter-bss138", "hv", {}, 0.5, true],
      // Boards.
      ["arduino-uno-r3", "5v", {}, 50, true],
      ["arduino-uno-r3", "vin", {}, 50, true],
      ["arduino-nano", "5v", {}, 19, false],
      ["arduino-nano", "vin", {}, 19, false],
      ["esp32-devkitc", "3v3", {}, 110, true],
      ["esp32-devkitc", "5v", {}, 110, true],
      ["esp32-s3-devkitc-1", "3v3_1", {}, 106, true],
      ["esp32-s3-devkitc-1", "3v3_2", {}, 106, true],
      ["esp32-s3-devkitc-1", "5v", {}, 106, true],
      ["pi-pico-2", "pin39", {}, 12.74, false],
      ["pi-pico-2", "pin40", {}, 12.74, false],
      ["raspberry-pi-5", "pin2", {}, 800, false],
      ["raspberry-pi-5", "pin4", {}, 800, false],
      ["raspberry-pi-5", "usb-vbus", {}, 800, false],
      ["rdk-x5", "pin2", {}, 1140, true],
      ["rdk-x5", "pin4", {}, 1140, true],
      ["rdk-x5", "usb-vbus", {}, 1140, true],
      ["rdk-x3", "pin2", {}, 2500, true],
      ["rdk-x3", "pin4", {}, 2500, true],
      ["rdk-x3", "usb-vbus", {}, 2500, true],
      ["rdk-x3-module", "dc-12v", {}, 2000, true],
      ["rdk-x3-module", "pin2", { u112: true, supply: false }, 3000, true],
      ["rdk-s100", "dc-in", {}, 2100, true],
      ["rdk-s100", "jack-vplus", {}, 2100, true],
    ];
    for (const [id, pin, s, value, estimate] of rows) {
      const f = pinOf(id, pin, s).typicalMa!;
      expect([f.value, !!f.estimate], `${id} ${pin}`).toEqual([
        value,
        estimate,
      ]);
    }
  });

  it("pass-through feeds of non-board parts are pinned", () => {
    const from = (id: string, pin: string, s: SettingValues = {}) =>
      pinOf(id, pin, s).drawsFrom;
    for (const o of ["out1", "out2", "out3", "out4"])
      expect(from("l298n", o)).toEqual({ pins: ["vs"], converter: "linear" });
    expect(from("l298n", "5v", { reg5v: true })).toEqual({
      pins: ["vs"],
      converter: "linear",
    });
    for (const o of ["ao1", "ao2", "bo1", "bo2"])
      expect(from("tb6612fng", o)).toEqual({
        pins: ["vm"],
        converter: "linear",
      });
    const lm = from("lm2596", "out_plus")!;
    expect([lm.pins, lm.converter]).toEqual([["in_plus"], "switching"]);
    expect([lm.efficiency!.value, lm.efficiency!.estimate]).toEqual([
      0.73,
      true,
    ]);
    for (const l of ["cam0-3v3", "cam1-3v3"])
      expect(from("rdk-s100-camera-board", l)).toEqual({
        pins: ["j25-3v3"],
        converter: "linear",
      });
    for (const n of [1, 2, 3, 4])
      expect(from("rdk-s100-camera-board", `gmsl${n}-12v`)).toEqual({
        pins: ["j25-12v", "jack-vplus"],
        converter: "linear",
      });
  });

  it("pass-through feeds of boards are pinned", () => {
    const from = (id: string, pin: string, s: SettingValues = {}) =>
      pinOf(id, pin, s).drawsFrom;
    const linear = (...pins: string[]) => ({ pins, converter: "linear" });
    // Uno and Nano: the 3.3 V is made from the 5 V, which VIN feeds.
    expect(from("arduino-uno-r3", "3v3")).toEqual(linear("5v"));
    expect(from("arduino-uno-r3", "5v")).toEqual(linear("vin"));
    expect(from("arduino-nano", "3v3")).toEqual(linear("5v"));
    expect(from("arduino-nano", "5v")).toEqual(linear("vin"));
    // ESP32 boards: 3V3 from the 5V pin through an LDO; the 5V pin is fed from outside (USB), so it has none.
    expect(from("esp32-devkitc", "3v3")).toEqual(linear("5v"));
    expect(from("esp32-devkitc", "5v")).toBeUndefined();
    for (const p of ["3v3_1", "3v3_2"])
      expect(from("esp32-s3-devkitc-1", p)).toEqual(linear("5v"));
    expect(from("esp32-s3-devkitc-1", "5v")).toBeUndefined();
    // Pico 2: VSYS from VBUS through a diode; 3V3(OUT) from VSYS through the RT6150.
    expect(from("pi-pico-2", "pin39")).toEqual(linear("pin40"));
    expect(from("pi-pico-2", "pin40")).toBeUndefined();
    const pico = from("pi-pico-2", "pin36")!;
    expect([pico.pins, pico.converter]).toEqual([["pin39"], "switching"]);
    expect([pico.efficiency!.value, pico.efficiency!.estimate]).toEqual([
      0.8,
      true,
    ]);
    // Pi 5 and RDK X5: the 5V pins sit on the USB-C VBUS; 3V3 and the camera sockets come from either.
    for (const id of ["raspberry-pi-5", "rdk-x5", "rdk-x3"]) {
      for (const p of ["pin2", "pin4"])
        expect(from(id, p), `${id} ${p}`).toEqual(linear("usb-vbus"));
      for (const p of ["pin1", "pin17"])
        expect(from(id, p), `${id} ${p}`).toEqual(
          linear("pin2", "pin4", "usb-vbus"),
        );
    }
    for (const id of ["raspberry-pi-5", "rdk-x5"])
      expect(from(id, "usb-vbus")).toBeUndefined();
    for (const l of ["cam0-3v3", "cam1-3v3"])
      expect(from("raspberry-pi-5", l)).toEqual(
        linear("pin2", "pin4", "usb-vbus"),
      );
    for (const l of ["cam1-3v3", "cam2-3v3"])
      expect(from("rdk-x5", l)).toEqual(linear("pin2", "pin4", "usb-vbus"));
    expect(from("rdk-x3", "cam-3v3")).toEqual(
      linear("pin2", "pin4", "usb-vbus"),
    );
    // RDK X3 module: the carrier's buck converters make 5 V and 3.3 V from the 12 V jack.
    for (const p of ["pin1", "pin17", "cam0-3v3", "cam1-3v3", "cam2-3v3"]) {
      const d = from("rdk-x3-module", p)!;
      expect([d.pins, d.converter], p).toEqual([["dc-12v"], "switching"]);
      expect([d.efficiency!.value, d.efficiency!.estimate], p).toEqual([
        0.8,
        true,
      ]);
    }
    for (const s of [{}, { u112: true, supply: false }] as SettingValues[]) {
      const d = from("rdk-x3-module", "pin2", s)!;
      expect([d.pins, d.converter]).toEqual([["dc-12v"], "switching"]);
    }
    // RDK S100: every output comes from whichever of the DC pin or jack is on the net.
    for (const p of [
      "pin1",
      "pin2",
      "pin4",
      "pin17",
      "mcu1",
      "mcu2",
      "j25-3v3",
      "j25-12v",
    ])
      expect(from("rdk-s100", p), p).toEqual(linear("dc-in", "jack-vplus"));
  });

  it("every new power figure's source is listed in part.sources", () => {
    eachResolved((part, pins) => {
      for (const pin of pins) {
        const eff = pin.drawsFrom?.efficiency;
        if (eff)
          expect(part.sources, `${part.id} ${pin.id}`).toContain(eff.source);
        for (const f of [pin.typicalMa, pin.usableFraction]) {
          if (f)
            expect(part.sources, `${part.id} ${pin.id}`).toContain(f.source);
        }
      }
    });
  });
});

// Boards and RDK accessories: every ¥ figure is a USD x USD_TO_CNY estimate and
// every Buy link is a JD search (rulings R62, R63); no official listing was opened.
const STORE_DONE_BOARDS_RDK = [
  "arduino-mega-2560-r3",
  "esp32-c3-devkitm-1",
  "pi-pico-w",
  "raspberry-pi-4",
  "arduino-nano",
  "arduino-uno-r3",
  "esp32-devkitc",
  "esp32-s3-devkitc-1",
  "pi-pico-2",
  "raspberry-pi-5",
  "rdk-s100",
  "rdk-s100-camera-board",
  "rdk-x3-module",
  "rdk-x3",
  "rdk-x5",
  "rdk-stereo-camera",
  "rdk-x3-camera-adapter",
  "rdk-x3-camera-rs400w",
  "rdk-x3-camera-rs800w",
  "rdk-x5-camera-rs800w",
  "rdk-x5-poe-module",
  "rdk-x5-power-adapter",
];

describe("store data", () => {
  const items = [...CATALOG, ...CABLE_TYPES];

  it("every part and cable type has a checked RMB price with a shop source", () => {
    for (const x of items) {
      const c = x.priceCny;
      expect(c, `${x.id} priceCny`).toBeDefined();
      expect(
        Number.isInteger(c!.value) &&
          (x.priceUsd > 0 ? c!.value > 0 : c!.value === 0),
        `${x.id} value`,
      ).toBe(true);
      expect(c!.checked, `${x.id} checked`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(isShopUrl(c!.source), `${x.id} source`).toBe(true);
    }
  });

  it("buy links are shop URLs", () => {
    for (const x of items)
      if (x.buy) expect(isShopUrl(x.buy.url), `${x.id} buy`).toBe(true);
  });

  it("free cables cost 0 RMB and have no buy link", () => {
    for (const c of CABLE_TYPES) {
      if (c.priceUsd !== 0) continue;
      expect(c.priceCny?.value, c.id).toBe(0);
      expect(c.buy, c.id).toBeUndefined();
    }
  });
});

describe("boards and RDK accessories store data", () => {
  const parts = STORE_DONE_BOARDS_RDK.map((id) => CATALOG.find((x) => x.id === id)!);

  it("covers every board and rdk part", () => {
    const want = CATALOG.filter(
      (p) => p.category === "Boards" || p.id.startsWith("rdk-"),
    ).map((p) => p.id);
    expect([...STORE_DONE_BOARDS_RDK].sort()).toEqual(want.sort());
  });

  it("pins the conversion rate", () => {
    expect(USD_TO_CNY).toBe(6.7459);
  });

  it.each(STORE_DONE_BOARDS_RDK)("%s: estimate from priceUsd, JD search", (id) => {
    const p = CATALOG.find((x) => x.id === id)!;
    expect(p.priceCny?.value).toBe(Math.round(p.priceUsd * USD_TO_CNY));
    expect(p.priceCny?.estimate).toBe(true);
    expect(p.priceCny?.checked).toBe("2026-11-06");
    expect(p.buy?.shop).toBe(SEARCH_SHOP);
    expect(new URL(p.buy!.url).hostname).toBe("search.jd.com");
    expect(new URL(p.priceCny!.source).hostname).toBe("search.jd.com");
  });

  it("pins a few values", () => {
    const v = (id: string) => parts.find((p) => p.id === id)!.priceCny!.value;
    expect(v("rdk-x5")).toBe(938);
    expect(v("pi-pico-2")).toBe(34);
    expect(v("rdk-s100")).toBe(4048);
  });
});

// Parts and cables outside the boards and RDK accessories (rulings R62-R65):
// a ¥ figure is a USD x USD_TO_CNY estimate and a Buy link is a JD search,
// except free items (¥0, no link).
describe("remaining parts and cables store data", () => {
  const rest = [...CATALOG, ...CABLE_TYPES].filter(
    (x) => !STORE_DONE_BOARDS_RDK.includes(x.id),
  );

  it("derives every estimate from priceUsd", () => {
    for (const x of [...CATALOG, ...CABLE_TYPES]) {
      if (x.priceUsd === 0) continue;
      expect(x.priceCny?.estimate, `${x.id} estimate`).toBe(true);
      expect(x.priceCny?.value, x.id).toBe(Math.round(x.priceUsd * USD_TO_CNY));
      expect(x.priceCny?.checked, x.id).toBe("2026-11-06");
      expect(new URL(x.priceCny!.source).hostname, x.id).toBe("search.jd.com");
    }
  });

  it("paid items link to a JD search", () => {
    for (const x of rest) {
      if (x.priceUsd === 0) {
        expect(x.buy, x.id).toBeUndefined();
        continue;
      }
      expect(x.buy?.shop, x.id).toBe(SEARCH_SHOP);
      expect(new URL(x.buy!.url).hostname, x.id).toBe("search.jd.com");
    }
  });

  it("free items cost 0 with a JD search source and no link", () => {
    for (const x of rest.filter((y) => y.priceUsd === 0)) {
      expect(x.priceCny?.value, x.id).toBe(0);
      expect(x.priceCny?.estimate, x.id).toBeUndefined();
      expect(new URL(x.priceCny!.source).hostname, x.id).toBe("search.jd.com");
    }
  });

  it("pins a few values", () => {
    const v = (id: string) =>
      [...CATALOG, ...CABLE_TYPES].find((x) => x.id === id)!.priceCny!.value;
    expect(v("sg90")).toBe(20);
    expect(v("l298n")).toBe(34);
    expect(v("realsense-d457")).toBe(4041);
    expect(v("seeed-mini-fakra-4in1-cable")).toBe(263);
    expect(v("bus-servo-cable")).toBe(2);
    expect(v("usb-c-lead")).toBe(0);
  });
});

describe("searching in Chinese", () => {
  const ids = (q: string) => searchParts(q, "zh").map((p) => p.id);

  it("finds parts by their Chinese description and category", () => {
    expect(ids("舵机")).toEqual(expect.arrayContaining(["sg90", "mg996r", "sts3215"]));
    expect(ids("超声波")).toContain("hc-sr04");
    expect(ids("电机")).toEqual(expect.arrayContaining(["tt-gear-motor", "sg90", "mg996r", "sts3215"]));
  });

  it("still finds parts by their printed names and English keywords", () => {
    expect(ids("lidar")).toEqual(["ld19-lidar"]);
    expect(ids("sg90")).toContain("sg90");
  });

  it("English search does not read the Chinese text", () => {
    expect(searchParts("舵机")).toEqual([]);
    expect(searchParts("舵机", "en")).toEqual([]);
  });
});

describe("switch, pull and logic-high data", () => {
  it("every part with a contact pin lists its switches, between its own contact pins", () => {
    for (const part of CATALOG) {
      for (const s of settingsCombos(part)) {
        const contacts = new Set(
          resolvePins(part, s)
            .filter((p) => p.kind === "contact")
            .map((p) => p.id),
        );
        if (!contacts.size) {
          expect(part.switches, part.id).toBeUndefined();
          continue;
        }
        expect(part.switches?.length, part.id).toBeGreaterThan(0);
        for (const pair of part.switches ?? []) {
          expect(contacts.has(pair.a), `${part.id} ${pair.a}`).toBe(true);
          expect(contacts.has(pair.b), `${part.id} ${pair.b}`).toBe(true);
        }
      }
    }
  });

  // Flow leaves contact wires still and relies on every contact switching.
  it("every contact pin is in one of its part's switch pairs, directly or through a tie", () => {
    for (const part of CATALOG) {
      const paired = new Set(
        (part.switches ?? []).flatMap(({ a, b }) => [a, b]),
      );
      const reaches = (id: string) =>
        paired.has(id) ||
        (part.ties ?? []).some((g) => g.includes(id) && g.some((t) => paired.has(t)));
      for (const s of settingsCombos(part))
        for (const pin of resolvePins(part, s))
          if (pin.kind === "contact")
            expect(reaches(pin.id), `${part.id} ${pin.id}`).toBe(true);
    }
  });

  it("the push button joins its sides when pressed", () => {
    expect(getPart("push-button-6mm")!.switches).toEqual([
      { a: "p1", b: "p3", when: "pressed" },
    ]);
  });

  it("the limit switch joins COM to NO when pressed and to NC when released", () => {
    const part = getPart("limit-switch")!;
    expect(part.switches).toEqual([
      { a: "com", b: "no", when: "pressed" },
      { a: "com", b: "nc", when: "released" },
    ]);
    expect(part.category).toBe("Helpers");
    expect(resolvePins(part, {}).map((p) => [p.label, p.kind])).toEqual([
      ["COM", "contact"],
      ["NO", "contact"],
      ["NC", "contact"],
    ]);
    expect(part.ties).toBeUndefined();
  });

  it("the relay joins COM to NO when on and to NC when off", () => {
    expect(getPart("relay-module-5v-1ch")!.switches).toEqual([
      { a: "com", b: "no", when: "on" },
      { a: "com", b: "nc", when: "off" },
    ]);
  });

  it("only the ESP32 DevKitC's GPIO34–39 have no internal pull", () => {
    const flagged = new Set<string>();
    eachResolved((part, pins) => {
      for (const pin of pins)
        if (pin.noInternalPull !== undefined) {
          expect(pin.noInternalPull, `${part.id} ${pin.id}`).toBe(true);
          flagged.add(`${part.id} ${pin.id}`);
        }
    });
    // GPIO37 and GPIO38 are not on the DevKitC's headers.
    expect([...flagged].sort()).toEqual([
      "esp32-devkitc gpio34",
      "esp32-devkitc gpio35",
      "esp32-devkitc gpio36",
      "esp32-devkitc gpio39",
    ]);
    for (const id of ["gpio34", "gpio35", "gpio36", "gpio39"])
      expect(pinOf("esp32-devkitc", id).kind, id).toBe("io");
  });

  it("only the Uno's and Nano's digital pins and A0–A5, the Mega's D0–D53 and A0–A15, and the Pico 2's GP pins, have no internal pull-down", () => {
    const flagged = new Set<string>();
    eachResolved((part, pins) => {
      for (const pin of pins)
        if (pin.noInternalPullDown !== undefined) {
          expect(pin.noInternalPullDown, `${part.id} ${pin.id}`).toBe(true);
          expect(pin.kind, `${part.id} ${pin.id}`).toBe("io");
          // "No pulls at all" is `noInternalPull`'s, and A6/A7 have no pull-up.
          expect(pin.noInternalPull, `${part.id} ${pin.id}`).toBeUndefined();
          expect(pin.analogOnly, `${part.id} ${pin.id}`).toBeUndefined();
          flagged.add(`${part.id} ${pin.id}`);
        }
    });
    const arduino = [
      ...Array.from({ length: 14 }, (_, n) => `d${n}`),
      ...Array.from({ length: 6 }, (_, n) => `a${n}`),
    ];
    const mega = [
      ...Array.from({ length: 54 }, (_, n) => `d${n}`),
      ...Array.from({ length: 16 }, (_, n) => `a${n}`),
    ];
    const pico = pinsOf("pi-pico-2").filter((p) => p.kind === "io");
    // GP0–GP22 and GP26–GP28.
    expect(pico).toHaveLength(26);
    expect([...flagged].sort()).toEqual(
      [
        ...arduino.map((id) => `arduino-uno-r3 ${id}`),
        ...arduino.map((id) => `arduino-nano ${id}`),
        ...mega.map((id) => `arduino-mega-2560-r3 ${id}`),
        ...pico.map((p) => `pi-pico-2 ${p.id}`),
      ].sort(),
    );
    for (const id of ["a6", "a7"])
      expect(pinOf("arduino-nano", id).noInternalPullDown, id).toBeUndefined();
    // The Pico W's RP2040 has a working pull-down on every pad (its datasheet's Table 646), unlike the Pico 2's RP2350.
    for (const p of pinsOf("pi-pico-w")) expect(p.noInternalPullDown, p.id).toBeUndefined();
  });

  it("every part with no internal pull-down lists the datasheet that says so", () => {
    const ATMEGA328P =
      "https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf";
    const RP2350 = "https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf";
    const ATMEGA2560 =
      "https://ww1.microchip.com/downloads/aemDocuments/documents/OTH/ProductDocuments/DataSheets/ATmega640-1280-1281-2560-2561-Datasheet-DS40002211A.pdf";
    const source: Record<string, string> = {
      "arduino-uno-r3": ATMEGA328P,
      "arduino-nano": ATMEGA328P,
      "arduino-mega-2560-r3": ATMEGA2560,
      "pi-pico-2": RP2350,
    };
    const parts = new Set<string>();
    eachResolved((part, pins) => {
      if (pins.some((p) => p.noInternalPullDown)) parts.add(part.id);
    });
    expect([...parts].sort()).toEqual(Object.keys(source).sort());
    for (const id of parts) expect(getPart(id)!.sources, id).toContain(source[id]);
  });

  it("the A4988 and TB6612 inputs read high at 0.7 × their own level", () => {
    for (const partId of ["a4988", "tb6612fng"]) {
      const inputs = pinsOf(partId).filter((p) => p.kind === "input");
      expect(inputs.length, partId).toBeGreaterThan(0);
      for (const p of inputs) {
        const mh = p.minHigh;
        expect(mh && "ofLevel" in mh ? mh.ofLevel.value : undefined, `${partId} ${p.id}`).toBe(0.7);
        expect(mh && "ofLevel" in mh ? mh.ofLevel.estimate : true, `${partId} ${p.id}`).toBeUndefined();
      }
    }
  });

  it("the L298N's IN1–4, ENA and ENB read high from 2.3 V, with or without the jumpers", () => {
    for (const enJumpers of [true, false]) {
      const pins = pinsOf("l298n", { enJumpers });
      for (const id of ["in1", "in2", "in3", "in4", "ena", "enb"]) {
        const mh = pins.find((p) => p.id === id)!.minHigh;
        expect(mh && "value" in mh ? fig(mh) : undefined, `${id} ${enJumpers}`).toEqual({
          value: 2.3,
          estimate: false,
        });
      }
    }
  });

  it("minHigh is set only on those inputs, and the relay has none", () => {
    const withMinHigh = new Set<string>();
    eachResolved((part, pins) => {
      for (const pin of pins)
        if (pin.minHigh) {
          expect(pin.kind, `${part.id} ${pin.id}`).toBe("input");
          withMinHigh.add(part.id);
        }
    });
    expect([...withMinHigh].sort()).toEqual(["a4988", "bh1750", "drv8825", "ds3231", "l298n", "lcd-1602-i2c", "max17048-fuel-gauge", "max7219-digits", "max7219-matrix", "mpu6050-gy521", "neopixel-ring-16", "nrf24l01", "pololu-s9v11f3s5", "tb6612fng", "tm1637-display", "ws2812b-strip"]);
    expect(pinOf("relay-module-5v-1ch", "in").minHigh).toBeUndefined();
  });

  it("every minHigh has a source from the part's sources", () => {
    eachResolved((part, pins) => {
      for (const pin of pins) {
        if (!pin.minHigh) continue;
        const f = "ofLevel" in pin.minHigh ? pin.minHigh.ofLevel : pin.minHigh;
        const where = `${part.id} ${pin.id}.minHigh`;
        expect(f.source, where).toMatch(/^https?:\/\//);
        expect(part.sources, where).toContain(f.source);
      }
    });
  });
});

describe("signal-pin maximum and VSYS top", () => {
  it("every Uno, Nano and Mega io pin has maxSignalVolts 5.5 with a source; A6/A7 and other parts' pins have none", () => {
    for (const part of CATALOG) {
      for (const s of settingsCombos(part)) {
        for (const pin of resolvePins(part, s)) {
          const board =
            part.id === "arduino-uno-r3" || part.id === "arduino-nano" || part.id === "arduino-mega-2560-r3";
          const wants = board && pin.kind === "io" && !pin.analogOnly;
          const at = `${part.id} ${pin.id}`;
          if (part.id === "pololu-s9v11f3s5" && pin.id === "en") {
            // EN is pulled up to VIN (up to 16 V, the page): R207.
            expect(pin.maxSignalVolts?.value, at).toBe(16);
          } else if (wants) {
            expect(pin.maxSignalVolts?.value, at).toBe(5.5);
            expect(pin.maxSignalVolts?.source, at).toBeTruthy();
          } else {
            expect(pin.maxSignalVolts, at).toBeUndefined();
          }
        }
      }
    }
    expect(pinOf("arduino-nano", "a6").maxSignalVolts).toBeUndefined();
    expect(pinOf("arduino-nano", "a7").maxSignalVolts).toBeUndefined();
  });

  it("the Pico 2 VSYS pin has an estimated 5 V top and still 4.7 V nominal", () => {
    const vsys = pinOf("pi-pico-2", "pin39");
    expect(vsys.label).toContain("VSYS");
    expect(fig(vsys.maxVolts)).toEqual({ value: 5, estimate: true });
    expect(vsys.volts?.value).toBe(4.7);
    expect(sourceVolts(vsys).top?.value).toBe(5);
    expect(sourceVolts(vsys).nominal?.value).toBe(4.7);
  });
});

// SPI on the boards (rulings R150). Each board's fixed SPI pins, by pin id and
// label, so a later change cannot move one silently. Chip select is an
// ordinary output, so no pin carries it. The quotes are the board files'.
describe("SPI pins", () => {
  const SPI = new Set<string>(["spi-mosi", "spi-miso", "spi-sck"]);
  /** "pin id label" → its SPI capability, for every settings combination (they must agree). */
  function spiPins(boardId: string): Record<string, string> {
    const part = getPart(boardId)!;
    let first: Record<string, string> | undefined;
    for (const s of settingsCombos(part)) {
      const got: Record<string, string> = {};
      for (const p of resolvePins(part, s))
        for (const c of p.caps ?? []) if (SPI.has(c)) got[`${p.id} ${p.label}`] = c;
      if (first) expect(got, `${boardId} ${JSON.stringify(s)}`).toEqual(first);
      first = got;
    }
    return first ?? {};
  }

  const PINNED: Record<string, Record<string, string>> = {
    "arduino-uno-r3": { "d11 D11": "spi-mosi", "d12 D12": "spi-miso", "d13 D13": "spi-sck" },
    "arduino-nano": { "d11 D11": "spi-mosi", "d12 D12": "spi-miso", "d13 D13": "spi-sck" },
    "esp32-devkitc": { "gpio23 IO23": "spi-mosi", "gpio19 IO19": "spi-miso", "gpio18 IO18": "spi-sck" },
    "esp32-s3-devkitc-1": { "gpio11 GPIO11": "spi-mosi", "gpio13 GPIO13": "spi-miso", "gpio12 GPIO12": "spi-sck" },
    "raspberry-pi-5": {
      "pin19 GPIO10 (pin 19)": "spi-mosi",
      "pin21 GPIO9 (pin 21)": "spi-miso",
      "pin23 GPIO11 (pin 23)": "spi-sck",
    },
    "pi-pico-2": { "pin25 GP19 (pin 25)": "spi-mosi", "pin21 GP16 (pin 21)": "spi-miso", "pin24 GP18 (pin 24)": "spi-sck" },
    // The Mega's store page: "SPI: 50 (MISO), 51 (MOSI), 52 (SCK), 53 (SS)".
    "arduino-mega-2560-r3": { "d51 D51": "spi-mosi", "d50 D50": "spi-miso", "d52 D52": "spi-sck" },
    // The Pi 4's datasheet, Table 5: ALT0 "SPI0 MOSI" GPIO10, "SPI0 MISO" GPIO9, "SPI0 SCLK" GPIO11.
    "raspberry-pi-4": {
      "pin19 GPIO10 (pin 19)": "spi-mosi",
      "pin21 GPIO9 (pin 21)": "spi-miso",
      "pin23 GPIO11 (pin 23)": "spi-sck",
    },
    // The Pico W's pinout: the same default set as the Pico 2's.
    "pi-pico-w": { "pin25 GP19 (pin 25)": "spi-mosi", "pin21 GP16 (pin 21)": "spi-miso", "pin24 GP18 (pin 24)": "spi-sck" },
    // The Arduino core's esp32c3 variant: "MOSI = 6; MISO = 5; SCK = 4".
    "esp32-c3-devkitm-1": { "gpio6 GPIO6": "spi-mosi", "gpio5 GPIO5": "spi-miso", "gpio4 GPIO4": "spi-sck" },
    "rdk-x5": {
      "pin19 SPI1_MOSI (pin 19)": "spi-mosi",
      "pin21 SPI1_MISO (pin 21)": "spi-miso",
      "pin23 SPI1_SCLK (pin 23)": "spi-sck",
    },
    "rdk-x3": {
      "pin19 SPI1_MOSI (pin 19)": "spi-mosi",
      "pin21 SPI1_MISO (pin 21)": "spi-miso",
      "pin23 SPI1_SCLK (pin 23)": "spi-sck",
    },
    "rdk-x3-module": {
      "pin19 SPI1_MOSI (pin 19)": "spi-mosi",
      "pin21 SPI1_MISO (pin 21)": "spi-miso",
      "pin23 SPI1_SCLK (pin 23)": "spi-sck",
    },
    "rdk-s100": {
      "pin19 SPI0_MOSI (pin 19)": "spi-mosi",
      "pin21 SPI0_MISO (pin 21)": "spi-miso",
      "pin23 SPI0_CLK (pin 23)": "spi-sck",
      "mcu10 SPI3_MOSI (MCU 10)": "spi-mosi",
      "mcu8 SPI3_MISO (MCU 8)": "spi-miso",
      "mcu12 SPI3_SCLK (MCU 12)": "spi-sck",
    },
  };

  it("pins every board's fixed SPI pins", () => {
    const boards = CATALOG.filter((p) => p.category === "Boards").map((p) => p.id);
    expect(Object.keys(PINNED).sort()).toEqual([...boards].sort());
    for (const id of boards) expect(spiPins(id), id).toEqual(PINNED[id]);
  });

  it("only boards' io pins offer SPI, and only the radio, the camera and the seven SPI screens ask for it", () => {
    const askers = ["nrf24l01", "epaper-2in13-v4", "arducam-mini-2mp-plus", "st7735r-tft-128x160", "st7789-tft-240x240", "gc9a01-tft-round", "ili9341-tft-touch", "ssd1351-oled-128x128", "ssd1331-oled-96x64", "sharp-memory-lcd-144x168"];
    for (const part of CATALOG)
      for (const s of settingsCombos(part))
        for (const p of resolvePins(part, s)) {
          const offered = [...(p.caps ?? []), ...(p.routable ?? [])].filter((c) => SPI.has(c));
          if (offered.length) {
            expect(part.category, `${part.id} ${p.id}`).toBe("Boards");
            expect(p.kind, `${part.id} ${p.id}`).toBe("io");
          }
          if ((p.needs ?? []).some((c) => SPI.has(c))) expect(askers, part.id).toContain(part.id);
        }
  });

  it("Arduino Uno and Nano: the ATmega328P's fixed pins, D10 not marked", () => {
    // "D13 PB5 … SCK", "D12 PB4 … CIPO", "~D11 PB3 … COPI", "CIPO/COPI have
    // previously been referred to as MISO/MOSI" (official pinouts); "SS …
    // SPI Chip Select" on D10 is a chip select, an ordinary output.
    for (const board of ["arduino-uno-r3", "arduino-nano"]) {
      expect(pinOf(board, "d10").caps, board).toEqual(["out", "pwm"]);
      expect(pinOf(board, "d11").caps, board).toEqual(["out", "pwm", "spi-mosi"]);
      expect(pinOf(board, "d12").routable, board).toBeUndefined();
    }
  });

  it("ESP32 and ESP32-S3: the Arduino core's defaults fixed, every GPIO routable", () => {
    // "MOSI = 23; MISO = 19; SCK = 18" and "MOSI = 11; MISO = 13; SCK = 12"
    // (pins_arduino.h); "General Purpose SPI … Any GPIO Pins" (ESP32
    // datasheet Table 4-6); "SPI2 interfaces can be mapped to any GPIO pins
    // through the GPIO Matrix" (ESP32-S3 datasheet).
    // MISO is read by the board, so an input-only pin can take it; MOSI and
    // SCK are driven, so it can't.
    expect(pinOf("esp32-devkitc", "gpio34").routable).toEqual(["uart-rx", "spi-miso"]);
    expect(pinOf("esp32-devkitc", "gpio25").routable).toContain("spi-mosi");
    // UART0, wired to the USB bridge, gets nothing routed.
    expect(pinOf("esp32-devkitc", "gpio1").routable).toBeUndefined();
    expect(pinOf("esp32-s3-devkitc-1", "gpio43").routable).toBeUndefined();
    expect(pinOf("esp32-s3-devkitc-1", "gpio4").routable).toContain("spi-sck");
  });

  it("Raspberry Pi 5: SPI0 only, by GPIO number", () => {
    // "GP10 … MOSI", "GP9 … MISO", "GP11 … Serial clock (SCLK)" (GPIO doc);
    // SPI1 (GPIO20/19/21) needs its own overlay and is left out.
    const gpio = (n: number) => pinsOf("raspberry-pi-5").find((p) => p.label.startsWith(`GPIO${n} `))!;
    expect(gpio(10).caps).toContain("spi-mosi");
    expect(gpio(9).caps).toContain("spi-miso");
    expect(gpio(11).caps).toContain("spi-sck");
    for (const n of [19, 20, 21, 8, 7]) expect(gpio(n).caps?.some((c) => SPI.has(c)), `GPIO${n}`).toBe(false);
  });

  it("Pico 2: SPI0's default set only", () => {
    // "SPI0 RX" GP16, "SPI0 SCK" GP18, "SPI0 TX" GP19 marked "SPI (default)"
    // (pinout); TX is "always a data output", RX "always a data input"
    // (RP2350 §12.3). Other SPI pin sets (GP4/6/7, GP8/10/11 …) are left out.
    const gp = (n: number) => pinsOf("pi-pico-2").find((p) => p.label.startsWith(`GP${n} `))!;
    expect([gp(19), gp(16), gp(18)].map((p) => p.caps?.filter((c) => SPI.has(c)))).toEqual([
      ["spi-mosi"],
      ["spi-miso"],
      ["spi-sck"],
    ]);
    for (const n of [4, 6, 7, 8, 10, 11, 17]) expect(gp(n).caps?.some((c) => SPI.has(c)), `GP${n}`).toBe(false);
  });

  it("RDK boards: the header's SPI pins match their printed names", () => {
    // RDK X5: "SPI1 bus on the 40-pin header at physical pins 19, 21, 23,
    // 24, 26"; RDK X3: "SPI2 bus … on physical pins 19, 21, 23, 24" (SPI
    // page), printed SPI1 on the pinouts; S100: "SPI0 bus on physical pins
    // 19, 21, 23, 24, 26" (SPI page) and SPI3 on the MCU header (pin list,
    // J22). Every SPI capability sits on a pin whose name says that line.
    const word: Record<string, RegExp> = { "spi-mosi": /_MOSI /, "spi-miso": /_MISO /, "spi-sck": /_(SCLK|CLK) / };
    for (const board of ["rdk-x5", "rdk-x3", "rdk-x3-module", "rdk-s100"])
      for (const p of pinsOf(board)) {
        const spi = (p.caps ?? []).filter((c) => SPI.has(c));
        const named = Object.entries(word).filter(([, re]) => re.test(p.label)).map(([c]) => c);
        expect(spi, `${board} ${p.label}`).toEqual(named);
      }
  });
});

describe("NRF24L01 radio module", () => {
  it("is the 8-pin module, 3.3 V only on VCC, SPI on three pins", () => {
    const part = getPart("nrf24l01")!;
    expect(part.category).toBe("Helpers");
    expect(part.name).not.toContain(",");
    // Header order as the guide gives it.
    expect(pinsOf("nrf24l01").map((p) => p.label)).toEqual(["GND", "VCC", "CE", "CSN", "SCK", "MOSI", "MISO", "IRQ"]);
    const vcc = pinOf("nrf24l01", "vcc");
    // "VDD Supply voltage 1.9 … 3.6 V" (Nordic Table 3): 5 V on VCC is over.
    expect([vcc.kind, vcc.minInVolts?.value, vcc.maxInVolts?.value]).toEqual(["power-in", 1.9, 3.6]);
    expect([vcc.drawMa?.value, vcc.drawMa?.estimate, vcc.typicalMa?.value]).toEqual([13.5, true, 13.5]);
    expect(pinOf("nrf24l01", "sck").needs).toEqual(["spi-sck"]);
    expect(pinOf("nrf24l01", "mosi").needs).toEqual(["spi-mosi"]);
    expect([pinOf("nrf24l01", "miso").kind, pinOf("nrf24l01", "miso").needs]).toEqual(["output", ["spi-miso"]]);
    // CE and CSN need only a pin that can send.
    for (const id of ["ce", "csn"]) expect(pinOf("nrf24l01", id).needs, id).toBeUndefined();
    // "5V tolerant inputs", "VIH … 0.7VDD" (Nordic).
    for (const id of ["ce", "csn", "sck", "mosi"]) {
      const p = pinOf("nrf24l01", id);
      expect([p.kind, p.logic, p.tolerant5V, p.minHigh], id).toEqual([
        "input",
        { followsPin: "vcc" },
        true,
        { ofLevel: expect.objectContaining({ value: 0.7 }) },
      ]);
    }
    expect(pinOf("nrf24l01", "irq").logic).toEqual({ followsPin: "vcc" });
    expect(pinsOf("nrf24l01").filter((p) => p.required).map((p) => p.id)).toEqual([
      "gnd", "vcc", "ce", "csn", "sck", "mosi", "miso",
    ]);
    expect(part.sources).toHaveLength(2);
  });
});

// Rulings R175: seven more parts.
describe("MG90S, DRV8825, the 3S LiPo, the 9 V battery and three sensors", () => {
  const labels = (id: string) => pinsOf(id).map((p) => p.label);

  it("the MG90S is wired like the SG90, with its own figures", () => {
    const part = getPart("mg90s")!;
    expect(part.category).toBe("Motors");
    expect(pinsOf("mg90s").map((p) => [p.id, p.kind, p.required])).toEqual([
      ["gnd", "ground", true],
      ["vplus", "power-in", true],
      ["signal", "input", true],
    ]);
    const signal = pinOf("mg90s", "signal");
    expect(signal.needs).toEqual(["pwm"]);
    expect(signal.tolerant5V).toBe(true);
    const v = pinOf("mg90s", "vplus");
    expect([fig(v.minInVolts), fig(v.maxInVolts)]).toEqual([
      { value: 4.8, estimate: false },
      { value: 6, estimate: false },
    ]);
    // No maker prints a stall or a moving current: both are a distributor's measurements.
    expect(fig(v.drawMa)).toEqual({ value: 700, estimate: true });
    expect(fig(v.typicalMa)).toEqual({ value: 185, estimate: true });
    expect(v.drawMa!.value).toBeGreaterThan(v.typicalMa!.value);
  });

  it("the DRV8825's header, in Pololu's order", () => {
    const part = getPart("drv8825")!;
    expect(part.category).toBe("Drivers");
    expect(part.ties).toEqual([["gnd1", "gnd2"]]);
    expect(labels("drv8825")).toEqual([
      "EN", "M0", "M1", "M2", "RST", "SLP", "STEP", "DIR",
      "VMOT", "GND", "B2", "B1", "A1", "A2", "FLT", "GND",
    ]);
    const get = (id: string) => pinOf("drv8825", id);
    // It has no logic supply: every input reads 2.2 V as high, takes 5 V, and follows no pin.
    for (const id of ["en", "m0", "m1", "m2", "rst", "slp", "step", "dir"]) {
      expect([get(id).kind, get(id).tolerant5V, get(id).minHigh, get(id).logic], id).toEqual([
        "input", true, { value: 2.2, source: "https://www.ti.com/lit/ds/symlink/drv8825.pdf" }, undefined,
      ]);
      expect(get(id).needs, id).toBeUndefined();
    }
    for (const id of ["step", "rst", "slp"]) expect(get(id).required, id).toBe(true);
    for (const id of ["en", "m0", "m1", "m2", "dir"]) expect(get(id).required, id).toBeUndefined();
    // Both are pulled low on the board, so the fix is a high level, not a jumper between them.
    expect(get("rst").todoFix).toBe(get("slp").todoFix);
    // Joined to each other they are still low (rule 7 reads `heldLow`); the only other pins that claim it
    // are the ILI9341 breakout's IM1-IM3, pulled low on its board too (R202).
    expect([get("rst").heldLow, get("slp").heldLow, get("step").heldLow]).toEqual([true, true, undefined]);
    const held: string[] = [];
    eachResolved((part, pins) => {
      for (const pin of pins) if (pin.heldLow && !held.includes(`${part.id}/${pin.id}`)) held.push(`${part.id}/${pin.id}`);
    });
    expect(held).toEqual(["drv8825/rst", "drv8825/slp", "ili9341-tft-touch/im3", "ili9341-tft-touch/im2", "ili9341-tft-touch/im1"]);
    expect(get("rst").todoFix).toBe("Wire RST and SLP to a 3.3 V or 5 V pin, or to a board pin you set HIGH in code; one pin can hold both.");
    // Pololu: "a logic "high" voltage between 2.2 and 5.25 V". Only these two pins may sit on a supply (R176),
    // and the ILI9341's IM1-IM3 on its 3Vo (R202).
    const tied: string[] = [];
    eachResolved((part, pins) => {
      for (const pin of pins) if (pin.tieHigh && !tied.includes(`${part.id}/${pin.id}`)) tied.push(`${part.id}/${pin.id}`);
    });
    // and the address pins a maker says to tie high for the second address (R218).
    expect(tied.filter((x) => !["mpu6050-gy521/ad0", "bh1750/addr", "bno085/di"].includes(x))).toEqual(["drv8825/rst", "drv8825/slp", "ili9341-tft-touch/im3", "ili9341-tft-touch/im2", "ili9341-tft-touch/im1"]);
    expect(get("rst").tieHigh).toEqual({ maxVolts: { value: 5.25, source: "https://www.pololu.com/product/2133" } });
    for (const id of ["outa1", "outa2", "outb1", "outb2"]) {
      expect(get(id).kind, id).toBe("motor-out");
      expect(get(id).drawsFrom, id).toEqual({ pins: ["vmot"], converter: "linear" });
    }
    // FAULT is open drain: an output with no level of its own, never required.
    expect([get("flt").kind, get("flt").logic, get("flt").required]).toEqual(["output", undefined, undefined]);
    expect(fig(get("vmot").typicalMa)).toEqual({ value: 5, estimate: false });
  });

  it("the 3S LiPo is the 2S pack with one more cell", () => {
    const part = getPart("lipo-3s")!;
    expect(part.category).toBe("Power");
    expect(part.alwaysPowered).toBe(true);
    const plus = pinOf("lipo-3s", "plus");
    expect(plus.kind).toBe("power-out");
    expect([plus.volts?.value, plus.maxVolts?.value]).toEqual([11.1, 12.6]);
    const two = pinOf("lipo-2s", "plus");
    expect(plus.volts!.value / 3).toBeCloseTo(two.volts!.value / 2, 6);
    expect(plus.maxVolts!.value / 3).toBeCloseTo(two.maxVolts!.value / 2, 6);
    // The current a pack gives is not on any page that could be read: an estimate.
    expect(fig(plus.maxCurrentMa)).toEqual({ value: 5000, estimate: true });
    expect(pinOf("lipo-3s", "minus").kind).toBe("ground");
    expect(part.settings?.map((s) => s.id)).toEqual(["capacityMah"]);
  });

  it("the 9 V battery gives 9 V and little current", () => {
    const part = getPart("battery-9v")!;
    expect(part.category).toBe("Power");
    expect(part.alwaysPowered).toBe(true);
    expect(labels("battery-9v")).toEqual(["+", "−"]);
    const plus = pinOf("battery-9v", "plus");
    expect(fig(plus.volts)).toEqual({ value: 9, estimate: false });
    expect(plus.volts!.source).toBe("https://data.energizer.com/pdfs/522.pdf");
    expect(plus.maxVolts).toBeUndefined();
    // The sheet prints no maximum current: the budget is the highest drain its capacity chart covers.
    expect(fig(plus.maxCurrentMa)).toEqual({ value: 50, estimate: true });
    const capacity = part.settings!.find((s) => s.id === "capacityMah")!;
    expect(capacity.type === "number" && capacity.default).toBe(450);
  });

  it("the photoresistor module has one analog output that follows its supply", () => {
    expect(getPart("photoresistor-ky018")!.category).toBe("Sensors");
    expect(labels("photoresistor-ky018")).toEqual(["S", "+", "−"]);
    const s = pinOf("photoresistor-ky018", "s");
    expect([s.kind, s.analogOut, s.required, follows(s)]).toEqual(["output", true, true, "vcc"]);
    expect(pinOf("photoresistor-ky018", "vcc").drawMa?.estimate).toBe(true);
    expect(pinOf("photoresistor-ky018", "gnd").kind).toBe("ground");
  });

  it("the IR obstacle sensor's EN is optional and wants an output", () => {
    expect(getPart("ir-obstacle-ky032")!.category).toBe("Sensors");
    expect(labels("ir-obstacle-ky032")).toEqual(["GND", "+", "S", "EN"]);
    const s = pinOf("ir-obstacle-ky032", "s");
    expect([s.kind, s.required, follows(s), s.analogOut]).toEqual(["output", true, "vcc", undefined]);
    const en = pinOf("ir-obstacle-ky032", "en");
    expect([en.kind, en.required, en.needs, follows(en), en.tolerant5V]).toEqual(["input", undefined, ["out"], "vcc", undefined]);
  });

  it("the soil moisture sensor's output stays at 3.0 V or under, whatever the supply", () => {
    const part = getPart("soil-moisture-capacitive")!;
    expect(part.category).toBe("Sensors");
    expect(labels("soil-moisture-capacitive")).toEqual(["GND", "VCC", "AOUT"]);
    const out = pinOf("soil-moisture-capacitive", "aout");
    expect([out.kind, out.analogOut, out.required, logicVolts(out), follows(out)]).toEqual(["output", true, true, 3, undefined]);
    const vcc = pinOf("soil-moisture-capacitive", "vcc");
    expect([fig(vcc.minInVolts), fig(vcc.maxInVolts), fig(vcc.drawMa)]).toEqual([
      { value: 3.3, estimate: false },
      { value: 5.5, estimate: false },
      { value: 5, estimate: false },
    ]);
    expect(part.sources).toContain("https://wiki.dfrobot.com/sen0193/docs/18037");
  });
});

describe("the LCD 1602 (I²C) and the MAX7219 matrix (R176)", () => {
  it("the LCD has the backpack's four pins in its header's order, I²C inputs that follow VCC and need 0.7 of it", () => {
    const part = getPart("lcd-1602-i2c")!;
    const pins = resolvePins(part, defaultSettings(part));
    expect(pins.map((p) => [p.id, p.label, p.kind])).toEqual([
      ["gnd", "GND", "ground"],
      ["vcc", "VCC", "power-in"],
      ["sda", "SDA", "input"],
      ["scl", "SCL", "input"],
    ]);
    for (const id of ["sda", "scl"]) {
      const pin = pins.find((p) => p.id === id)!;
      expect(pin.logic).toEqual({ followsPin: "vcc" });
      expect(pin.minHigh).toEqual({ ofLevel: { value: 0.7, source: "https://www.ti.com/lit/ds/symlink/pcf8574.pdf" } });
      expect(pin.required).toBe(true);
    }
    expect(pins.find((p) => p.id === "sda")!.needs).toEqual(["i2c-sda"]);
    expect(pins.find((p) => p.id === "scl")!.needs).toEqual(["i2c-scl"]);
    // No maker prints the module's current: both figures are another display's, marked estimates.
    const vcc = pins.find((p) => p.id === "vcc")!;
    expect(vcc.drawMa?.estimate).toBe(true);
    expect(vcc.typicalMa).toEqual({ value: 121.5, source: "https://www.sparkfun.com/datasheets/LCD/GDM1602K.pdf", estimate: true });
  });

  it("the matrix has the module's five pins, the datasheet's 4.0–5.5 V and 330 mA, and inputs that need 3.5 V on any pin", () => {
    const part = getPart("max7219-matrix")!;
    const pins = resolvePins(part, defaultSettings(part));
    const sheet = "https://cdn.sparkfun.com/assets/0/1/7/c/a/MAX7219.pdf";
    expect(pins.map((p) => [p.id, p.label, p.kind])).toEqual([
      ["vcc", "VCC", "power-in"],
      ["gnd", "GND", "ground"],
      ["din", "DIN", "input"],
      ["cs", "CS", "input"],
      ["clk", "CLK", "input"],
    ]);
    const vcc = pins.find((p) => p.id === "vcc")!;
    expect(vcc.minInVolts).toEqual({ value: 4, source: sheet });
    expect(vcc.maxInVolts).toEqual({ value: 5.5, source: sheet });
    expect(vcc.drawMa).toEqual({ value: 330, source: sheet });
    expect(vcc.typicalMa?.estimate).toBe(true);
    for (const id of ["din", "cs", "clk"]) {
      const pin = pins.find((p) => p.id === id)!;
      expect(pin.minHigh).toEqual({ value: 3.5, source: sheet });
      // The usual libraries shift the bits out in code: no SPI pin is asked for.
      expect(pin.needs).toBeUndefined();
    }
  });
});

// R201: the HDMI micro OLED HUD kit and the boards' HDMI outputs.
describe("HDMI", () => {
  const SHEET = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-ADTTR-028-1_1.pdf";

  it("the HUD kit is a display with a micro-HDMI input and two power leads, and no USB-C socket", () => {
    const kit = getPart("micro-oled-hdmi-kit")!;
    expect(kit.category).toBe("Displays");
    // The adapter's photos show a red and a black lead on its pads and no socket but the micro-HDMI
    // input (the sheet's "type-c connector" line is read as a slip, R201 amended by R202).
    expect(kit.ports).toEqual([{ id: "hdmi", label: "Micro-HDMI in", type: "micro-hdmi", required: true, video: "in" }]);
    const pins = pinsOf("micro-oled-hdmi-kit");
    expect(pins.map((p) => [p.id, p.kind, p.label, !!p.port])).toEqual([
      ["vin", "power-in", "+ (red lead)", false],
      ["gnd", "ground", "− (black lead)", false],
    ]);
    const vbus = pins[0];
    expect(vbus.powersPart).toBe(true);
    expect(vbus.required).toBe(true);
    // "Power Supply | 3.6 (Min.) … 5 (Max.) V", "Current | 800 (Min.) mA", "power dissipation | 2 (Typ.) W".
    expect(fig(vbus.minInVolts)).toEqual({ value: 3.6, estimate: false });
    expect(fig(vbus.maxInVolts)).toEqual({ value: 5, estimate: false });
    expect(fig(vbus.drawMa)).toEqual({ value: 800, estimate: false });
    expect(fig(vbus.typicalMa)).toEqual({ value: 400, estimate: true });
    for (const f of [vbus.minInVolts, vbus.maxInVolts, vbus.drawMa, vbus.typicalMa]) expect(f!.source).toBe(SHEET);
    expect(kit.sources).toContain(SHEET);
    expect(kit.description).toMatch(/1920 × 1080/);
    expect(kit.description).toMatch(/800 mA/);
  });

  it("the Raspberry Pis have two micro-HDMI outputs, the RDK boards one standard HDMI output, the Picos and Arduinos none", () => {
    const hdmi = (id: string) => (getPart(id)!.ports ?? []).filter((p) => p.video).map((p) => `${p.id} ${p.type} ${p.video}`);
    expect(hdmi("raspberry-pi-5")).toEqual(["hdmi0 micro-hdmi out", "hdmi1 micro-hdmi out"]);
    expect(hdmi("raspberry-pi-4")).toEqual(["hdmi0 micro-hdmi out", "hdmi1 micro-hdmi out"]);
    for (const id of ["rdk-x5", "rdk-x3", "rdk-x3-module", "rdk-s100"]) expect(hdmi(id), id).toEqual(["hdmi hdmi out"]);
    for (const p of CATALOG)
      if (p.category === "Boards" && !/^(raspberry-pi-[45]|rdk-)/.test(p.id)) expect(hdmi(p.id), p.id).toEqual([]);
    // No HDMI port carries a power line: no board's documents give the +5V pin's current.
    for (const p of CATALOG)
      for (const port of p.ports ?? [])
        if (port.video) expect(resolvePins(p, defaultSettings(p)).filter((x) => x.port?.id === port.id), `${p.id} ${port.id}`).toEqual([]);
  });

  it("cables join a micro-HDMI port to a standard one or to another micro-HDMI port", () => {
    expect(cableTypeFor("micro-hdmi", "hdmi")?.id).toBe("micro-hdmi-to-hdmi-cable");
    expect(cableTypeFor("hdmi", "micro-hdmi")?.id).toBe("micro-hdmi-to-hdmi-cable");
    expect(cableTypeFor("micro-hdmi", "micro-hdmi")?.id).toBe("micro-hdmi-cable");
    expect(PORT_TYPE_LABEL["micro-hdmi"]).toBe("micro-HDMI port");
    expect(PORT_TYPE_LABEL.hdmi).toBe("standard HDMI port");
  });
});

describe("SPI colour screens (R198)", () => {
  const SPI_NEEDS = { sck: "spi-sck", mosi: "spi-mosi", miso: "spi-miso" } as const;
  const SPI_IDS = ["sck", "mosi", "miso"];
  const required = (id: string) => pinsOf(id).filter((x) => x.required).map((x) => x.id);
  const shape = (id: string) => pinsOf(id).map((x) => [x.id, x.label, x.kind]);

  it("lists each part in Displays, together after the small OLEDs, with its SPI pins asking for the board's SPI", () => {
    const ids = ["st7735r-tft-128x160", "st7789-tft-240x240", "gc9a01-tft-round", "ili9341-tft-touch", "ssd1351-oled-128x128", "ssd1331-oled-96x64"];
    const at = CATALOG.findIndex((p) => p.id === "waveshare-oled-049-i2c");
    expect(CATALOG.slice(at + 1, at + 7).map((p) => p.id)).toEqual(ids);
    for (const id of ids) {
      expect(getPart(id)!.category, id).toBe("Displays");
      for (const pin of pinsOf(id)) {
        // The ILI9341's Y+ and X- touch pads are read as analog voltages (R202).
        const touchAnalog = id === "ili9341-tft-touch" && (pin.id === "yp" || pin.id === "xm");
        const want = pin.id in SPI_NEEDS ? [SPI_NEEDS[pin.id as keyof typeof SPI_NEEDS]] : touchAnalog ? ["analog"] : undefined;
        expect(pin.needs, `${id} ${pin.id}`).toEqual(want);
        if (SPI_IDS.includes(pin.id)) expect(pin.kind, `${id} ${pin.id}`).toBe(pin.id === "miso" ? "output" : "input");
      }
    }
  });

  it("st7735r (Adafruit 358): the header's ten pins, 3-5 V, about 50 mA, inputs that follow Vcc and take 5 V", () => {
    const product = "https://www.adafruit.com/product/358";
    const pinouts = "https://learn.adafruit.com/1-8-tft-display/pinouts";
    expect(shape("st7735r-tft-128x160")).toEqual([
      ["lite", "Lite", "input"], ["miso", "MISO", "output"], ["sck", "SCLK", "input"], ["mosi", "MOSI", "input"], ["cs", "TFT_CS", "input"],
      ["ccs", "Card CS", "input"], ["dc", "D/C", "input"], ["rst", "RST", "input"], ["vcc", "Vcc", "power-in"], ["gnd", "GND", "ground"],
    ]);
    expect(required("st7735r-tft-128x160")).toEqual(["lite", "sck", "mosi", "cs", "dc", "rst", "vcc", "gnd"]);
    const vcc = pinOf("st7735r-tft-128x160", "vcc");
    expect([vcc.minInVolts, vcc.maxInVolts]).toEqual([{ value: 3, source: pinouts }, { value: 5, source: pinouts }]);
    expect(vcc.drawMa).toEqual({ value: 50, source: product, estimate: true });
    expect(vcc.typicalMa).toEqual({ value: 50, source: product, estimate: true });
    for (const id of ["lite", "sck", "mosi", "cs", "ccs", "dc", "rst"]) {
      const pin = pinOf("st7735r-tft-128x160", id);
      expect([follows(pin), pin.tolerant5V], id).toEqual(["vcc", true]);
    }
    expect(pinOf("st7735r-tft-128x160", "lite").todoFix).toMatch(/Lite/);
  });

  it("st7789 (Adafruit 3787, the EYESPI revision): twelve pins, Vin 3.3-5 V from the silk, a 3.3 V output with an estimated budget, no current claimed on Vin", () => {
    expect(shape("st7789-tft-240x240")).toEqual([
      ["vin", "Vin", "power-in"], ["3v3", "3Vo", "power-out"], ["gnd", "GND", "ground"], ["sck", "SCK", "input"], ["miso", "MISO", "output"], ["mosi", "MOSI", "input"],
      ["cs", "TFTCS", "input"], ["rst", "RST", "input"], ["dc", "DC", "input"], ["ccs", "SDCS", "input"], ["lite", "Lite", "input"], ["te", "TE", "output"],
    ]);
    expect(required("st7789-tft-240x240")).toEqual(["vin", "gnd", "sck", "mosi", "cs", "dc"]);
    const vin = pinOf("st7789-tft-240x240", "vin");
    expect([vin.minInVolts?.value, vin.maxInVolts?.value, vin.drawMa, vin.typicalMa]).toEqual([3.3, 5, undefined, undefined]);
    const out = pinOf("st7789-tft-240x240", "3v3");
    expect(out.volts?.value).toBe(3.3);
    // The EYESPI board sold since November 2022 has an AP2127K-3.3 (300 mA), not rev G's AP2112 (R202).
    expect(fig(out.maxCurrentMa)).toEqual({ value: 300, estimate: true });
    expect(out.maxCurrentMa!.source).toBe("https://www.diodes.com/assets/Datasheets/AP2127.pdf");
    expect(out.drawsFrom).toEqual({ pins: ["vin"], converter: "linear" });
    expect(logicVolts(pinOf("st7789-tft-240x240", "miso"))).toBe(3.3);
    for (const id of ["sck", "mosi", "cs", "rst", "dc", "ccs", "lite"]) expect(follows(pinOf("st7789-tft-240x240", id)), id).toBe("vin");
  });

  it("gc9a01 (Waveshare 1.28 round): eight pins, 3.3-5 V, 31.2 mA estimate, no MISO, backlight optional", () => {
    expect(shape("gc9a01-tft-round")).toEqual([
      ["vcc", "VCC", "power-in"], ["gnd", "GND", "ground"], ["mosi", "DIN", "input"], ["sck", "CLK", "input"], ["cs", "CS", "input"],
      ["dc", "DC", "input"], ["rst", "RST", "input"], ["bl", "BL", "input"],
    ]);
    expect(required("gc9a01-tft-round")).toEqual(["vcc", "gnd", "mosi", "sck", "cs", "dc", "rst"]);
    const wiki = "https://www.waveshare.com/wiki/1.28inch_LCD_Module";
    const vcc = pinOf("gc9a01-tft-round", "vcc");
    expect([vcc.minInVolts, vcc.maxInVolts]).toEqual([{ value: 3.3, source: wiki }, { value: 5, source: wiki }]);
    expect(vcc.drawMa).toEqual({ value: 31.2, source: wiki, estimate: true });
    for (const id of ["mosi", "sck", "cs", "dc", "rst", "bl"]) expect([follows(pinOf("gc9a01-tft-round", id)), pinOf("gc9a01-tft-round", id).tolerant5V], id).toEqual(["vcc", true]);
  });

  it("ili9341 (Adafruit 1770, SPI mode): the 20-pin JP2, touch pads that are plain unrequired pins, IM1-IM3 to 3Vo until their jumpers are closed", () => {
    const head = [
      ["gnd", "GND", "ground"], ["vin", "Vin", "power-in"], ["3v3", "3Vo", "power-out"], ["sck", "CLK", "input"], ["miso", "MISO", "output"], ["mosi", "MOSI", "input"],
      ["cs", "CS", "input"], ["dc", "D/C", "input"], ["rst", "RST", "input"], ["lite", "Lite", "input"], ["yp", "Y+", "input"], ["xp", "X+", "input"],
      ["ym", "Y-", "input"], ["xm", "X-", "input"],
    ];
    const tail = [["im0", "IM0", "reserved"], ["ccs", "CCS", "input"], ["cd", "CD", "output"]];
    // The board file pulls IM0-IM3 low (the 8-bit interface): as shipped, SPI needs IM1-IM3 wired to 3Vo.
    expect(shape("ili9341-tft-touch")).toEqual([...head, ["im3", "IM3", "input"], ["im2", "IM2", "input"], ["im1", "IM1", "input"], ...tail]);
    expect(required("ili9341-tft-touch")).toEqual(["gnd", "vin", "sck", "mosi", "cs", "dc", "im3", "im2", "im1"]);
    for (const id of ["im3", "im2", "im1"]) {
      const pin = pinOf("ili9341-tft-touch", id);
      expect([pin.tolerant5V, pin.heldLow, pin.tieHigh?.maxVolts.value, pin.logic], id).toEqual([false, true, 3.3, { value: 3.3, source: "https://github.com/adafruit/2.8-TFT-Breakout-PCB" }]);
    }
    // With the IM1-IM3 jumpers soldered closed, they are not for wiring, and IM0 never is.
    const closed = pinsOf("ili9341-tft-touch", { spiJumpers: true });
    expect(closed.map((x) => [x.id, x.label, x.kind])).toEqual([...head, ["im3", "IM3", "reserved"], ["im2", "IM2", "reserved"], ["im1", "IM1", "reserved"], ...tail]);
    expect(closed.filter((x) => x.required).map((x) => x.id)).toEqual(["gnd", "vin", "sck", "mosi", "cs", "dc"]);
    const vin = pinOf("ili9341-tft-touch", "vin");
    expect([vin.minInVolts?.value, vin.maxInVolts?.value, vin.drawMa]).toEqual([3, 5, undefined]);
    expect(fig(pinOf("ili9341-tft-touch", "3v3").maxCurrentMa)).toEqual({ value: 150, estimate: true });
    // Y+ and X- are read as analog voltages ("pretty much have to connect to those analog pins"), X+ and Y- are driven.
    for (const [id, needs] of [["yp", ["analog"]], ["xp", undefined], ["ym", undefined], ["xm", ["analog"]]] as const) {
      const pin = pinOf("ili9341-tft-touch", id);
      expect([pin.logic, pin.tolerant5V, pin.required, pin.needs, figures(pin)], id).toEqual([undefined, undefined, undefined, needs, []]);
    }
  });

  it("ssd1351 (Adafruit 1431): eleven pins in the board file's order, no Lite, about 30 mA", () => {
    expect(shape("ssd1351-oled-128x128")).toEqual([
      ["mosi", "MOSI", "input"], ["sck", "SCK", "input"], ["dc", "DC", "input"], ["rst", "RESET", "input"], ["cs", "OLEDCS", "input"], ["ccs", "SDCS", "input"],
      ["miso", "MISO", "output"], ["cd", "CD", "output"], ["3v3", "3Vo", "power-out"], ["vin", "Vin", "power-in"], ["gnd", "GND", "ground"],
    ]);
    expect(required("ssd1351-oled-128x128")).toEqual(["mosi", "sck", "dc", "rst", "cs", "vin", "gnd"]);
    const vin = pinOf("ssd1351-oled-128x128", "vin");
    expect(fig(vin.drawMa)).toEqual({ value: 30, estimate: true });
    expect([vin.minInVolts?.value, vin.maxInVolts?.value]).toEqual([3, 5]);
    expect(pinsOf("ssd1351-oled-128x128").some((x) => /lite/i.test(x.label))).toBe(false);
  });

  it("ssd1331 (Adafruit 684, v2.0 board): ten pins in the board file's header order, 3.3 to 5 V, about 25 mA", () => {
    expect(shape("ssd1331-oled-96x64")).toEqual([
      ["cd", "CD", "output"], ["miso", "MISO", "output"], ["mosi", "MOSI", "input"], ["sck", "SCK", "input"], ["dc", "D/C", "input"], ["rst", "RST", "input"],
      ["cs", "OCS", "input"], ["ccs", "SDCS", "input"], ["vcc", "VCC", "power-in"], ["gnd", "GND", "ground"],
    ]);
    expect(required("ssd1331-oled-96x64")).toEqual(["mosi", "sck", "dc", "rst", "cs", "vcc", "gnd"]);
    const vcc = pinOf("ssd1331-oled-96x64", "vcc");
    expect([vcc.minInVolts?.value, vcc.maxInVolts?.value]).toEqual([3.3, 5]);
    expect(fig(vcc.drawMa)).toEqual({ value: 25, estimate: true });
    expect(pinOf("ssd1331-oled-96x64", "sck").caps).toBeUndefined();
    expect(pinOf("ssd1331-oled-96x64", "mosi").needs).toEqual(["spi-mosi"]);
    expect(pinOf("ssd1331-oled-96x64", "sck").needs).toEqual(["spi-sck"]);
  });

  it("sharp memory lcd (Adafruit 3502): nine pins in the board file's order, no DC or reset, CS needs no SPI cap, 3V3 from a 300 mA regulator", () => {
    expect(shape("sharp-memory-lcd-144x168")).toEqual([
      ["vin", "Vin", "power-in"], ["3v3", "3V3", "power-out"], ["gnd", "GND", "ground"], ["sck", "CLK", "input"], ["mosi", "DI", "input"], ["cs", "CS", "input"],
      ["emd", "EMD", "input"], ["disp", "DISP", "input"], ["ein", "EIN", "input"],
    ]);
    expect(required("sharp-memory-lcd-144x168")).toEqual(["vin", "gnd", "sck", "mosi", "cs"]);
    const vin = pinOf("sharp-memory-lcd-144x168", "vin");
    expect([vin.minInVolts?.value, vin.maxInVolts?.value, fig(vin.drawMa), fig(vin.typicalMa)]).toEqual([3.3, 5, { value: 0.22, estimate: true }, { value: 0.12, estimate: true }]);
    expect(fig(pinOf("sharp-memory-lcd-144x168", "3v3").maxCurrentMa)).toEqual({ value: 300, estimate: true });
    expect(pinOf("sharp-memory-lcd-144x168", "cs").needs).toBeUndefined();
    expect(pinsOf("sharp-memory-lcd-144x168").some((x) => /^(dc|rst|reset)$/i.test(x.label))).toBe(false);
  });
});
