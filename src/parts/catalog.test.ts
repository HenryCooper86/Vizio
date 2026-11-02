import { CATALOG, getPart, searchParts } from "./catalog";
import {
  defaultSettings,
  resolvePins,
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
    typeof (v as Figure).value === "number" &&
    typeof (v as Figure).source === "string"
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

  it("contains every v1 part", () => {
    expect(CATALOG.map((p) => p.id).sort()).toEqual(
      [
        "arduino-uno-r3",
        "esp32-devkitc",
        "raspberry-pi-5",
        "tt-gear-motor",
        "sg90",
        "mg996r",
        "l298n",
        "tb6612fng",
        "hc-sr04",
        "tcrt5000",
        "mpu6050-gy521",
        "aa-pack-4",
        "aa-pack-6",
        "lipo-2s",
        "lm2596",
        "level-shifter-bss138",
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
    const byCap = (cap: string) =>
      pins
        .filter((p) => p.caps?.includes(cap as never))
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
      value: 450,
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
    expect(pinOf("esp32-devkitc", "gpio36").label).toBe("VP (GPIO36)");
    expect(pinOf("esp32-devkitc", "gpio39").label).toBe("VN (GPIO39)");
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

    const pins = pinsOf("raspberry-pi-5");
    expect(pins.map((p) => p.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `pin${i + 1}`),
    );
    for (const p of pins) {
      expect(p.label, p.id).toMatch(new RegExp(`\\(pin ${p.id.slice(3)}\\)$`));
    }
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
    ["sg90", 750, true],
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

  it('searchParts("motor driver") returns the two drivers', () => {
    expect(
      searchParts("motor driver")
        .map((p) => p.id)
        .sort(),
    ).toEqual(["l298n", "tb6612fng"]);
  });
});
