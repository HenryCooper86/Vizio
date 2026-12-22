// The starter program as an Arduino sketch, for the Uno, Nano, Mega and the
// ESP32 boards. It spells a ProgramPlan and decides nothing about pins. Only
// the libraries that come with the Arduino IDE are used, but for the parts
// with no sane way without one (an OLED, a WS2812B strip, the VL53L0X's
// start-up, the bus servos, and a servo on an ESP32): those are named at the
// top. Text it prints sits in program memory (F()), as the Uno has 2 KB of RAM.

import { hexAddress } from "../parts/i2c";
import { cString } from "../export/codeText";
import { oledScreen } from "../sim/oledScreens";
import { BH1750_ADDRESS, BH1750_ADDRESS_HIGH, BH1750_COUNTS_PER_LUX, BH1750_OP } from "../sim/devices/bh1750Math";
import { BNO085_ADDRESS, BNO085_ADDRESS_HIGH } from "../sim/devices/bno085Math";
import { CLIMATE_ADDRESSES, FORCED_CTRL_HUM, FORCED_CTRL_MEAS } from "../sim/devices/bme280Math";
import { DS3231_ADDRESS, DS3231_STATUS } from "../sim/devices/ds3231Math";
import { MAX17048_ADDRESS, MAX17048_REG, MAX17048_VCELL_LSB } from "../sim/devices/max17048Math";
import { HUSB238_ADDRESS, HUSB238_REG } from "../sim/devices/husb238Math";
import { GPS_BAUD } from "../sim/devices/nmeaMath";
import { STEPS_PER_DETENT, quadratureTableText } from "../sim/devices/quadratureMath";
import { STS_BAUD } from "../sim/devices/sts3215";
import { VL53L0X_NO_TARGET } from "../sim/devices/vl53l0xMath";
import {
  BT_BAUD, CLIMATE_WORDS_CPP, ECHO_TIMEOUT_US, LCD_ADDRESS, OLED_ADDRESS, pcaName, servoDriverSetupCpp, SERVO_MAX_US, SERVO_MIN_US,
  alphaCpp, alphaSetupCpp, climateMathsCpp, digits8Cpp, digits8SetupCpp, epaperCpp, lcdCpp, lcdSetupCpp, matrixCpp, matrixSetupCpp, readRegistersCpp, servoDriverCpp, tm1637Cpp,
} from "../sim/sketchText";
import { SCREEN_BACKGROUND, SCREEN_INK, SCREEN_SPECS, TEXT_SIZE } from "../sim/devices/screenMath";
import { screenCpp, spiBeginCpp } from "../sim/devices/screenCode";
import { arducamCpp, arducamSpiBeginCpp } from "../sim/devices/arducamCode";
import type { Job, JobOf, Pin, ProgramPlan, SerialPort } from "./plan";
import { BEEP_HZ, MOTOR_MS, MOTOR_PERCENT, PIXEL_LEVEL, SERVO_PATH, STEP_COUNT, STEP_HALF_MS, jobsOf, movesThings, namer, onceEach, pieces, plain } from "./words";
import type { Words } from "./words";

const hex = (v: number) => `0x${v.toString(16).toUpperCase().padStart(2, "0")}`;
const hex4 = (v: number) => `0x${v.toString(16).toUpperCase().padStart(4, "0")}`;
const flash = (s: string) => `F(${cString(s)})`;
const indent = (lines: string[], pad = "  ") => lines.map((l) => (l ? pad + l : l));

/** A library to install: its name in the library manager. */
export type Library = { name: string; how: string };
/** A writer's whole program below the header. */
export type Written = { libraries: Library[]; body: string[] };

export function writeCpp(plan: ProgramPlan, w: Words): Written {
  const { t } = w;
  const esp = plan.board.type.startsWith("esp32");
  const named = namer();
  for (const taken of ["setup", "loop", "wait", "turn", "st"]) named(taken);

  const includes = new Set<string>();
  const libraries: Library[] = [];
  const constants = new Map<string, Pin>();
  const globals: string[] = [];
  const modes: string[] = []; // setup(): pin modes and resting levels, before anything else
  const starts: string[] = []; // setup(): buses, ports and parts started
  const tries: string[] = []; // setup(): what runs once
  const helpers: string[][] = [];
  const functions: string[][] = [];
  const loop: string[] = [];
  const polls: string[] = [];

  const note = (text: string) => `// ${plain(text)}`;
  const lead = (label: string) => `${t.lead(label)}${t.lead("").endsWith(":") ? " " : ""}`;
  const pin = (p: Pin): string => {
    constants.set(p.sp.name, p);
    return p.sp.name;
  };
  const library = (name: string, include: string, how = t.libraryManager) => {
    includes.add(include);
    if (!libraries.some((l) => l.name === name)) libraries.push({ name, how });
  };
  const help = (first: string, make: () => string[]) => {
    if (!helpers.some((h) => h.includes(first))) helpers.push(make());
  };
  const mode = (p: Pin, m: "OUTPUT" | "INPUT" | "INPUT_PULLUP", level?: "LOW" | "HIGH") => {
    const line = `pinMode(${pin(p)}, ${m});`;
    if (!modes.includes(line)) modes.push(line);
    if (level) {
      const set = `digitalWrite(${pin(p)}, ${level});`;
      if (!modes.includes(set)) modes.push(set);
    }
  };
  /** Print one line: the part's name, then a message with its readings in place. */
  const say = (label: string, message: string, ...values: string[]): string[] => {
    const parts: (string | { value: string })[] = [lead(label)];
    for (const x of pieces(message))
      if (typeof x === "number") parts.push({ value: values[x] });
      else if (typeof parts[parts.length - 1] === "string") parts[parts.length - 1] += x;
      else parts.push(x);
    return parts.map((x, i) => `Serial.print${i === parts.length - 1 ? "ln" : ""}(${typeof x === "string" ? flash(x) : x.value});`);
  };
  const fresh = onceEach([t.externalPull]);
  const fn = (head: string, comments: string[], body: string[]) => functions.push([...comments.filter(fresh).map(note), `void ${head} {`, ...indent(body), "}"]);

  const needRead = () => {
    const first = "bool readRegisters(uint8_t addr, uint8_t reg, uint8_t* buf, uint8_t count) {";
    help(first, () => [note(t.readRegisters), ...readRegistersCpp("readRegisters")]);
  };
  const needAnswers = () =>
    help("bool answers(uint8_t addr) {", () => [note(t.answers), "bool answers(uint8_t addr) {", "  Wire.beginTransmission(addr);", "  return Wire.endTransmission() == 0;", "}"]);
  const needPulse = () =>
    help("void pulsePin(int pin, int percent, unsigned long ms) {", () => [
      note(t.pulsePin),
      "void pulsePin(int pin, int percent, unsigned long ms) {",
      "  unsigned long start = millis();",
      "  while (millis() - start < ms) {",
      "    digitalWrite(pin, HIGH);",
      "    delayMicroseconds(20 * percent);",
      "    digitalWrite(pin, LOW);",
      "    delayMicroseconds(20 * (100 - percent));",
      "  }",
      "}",
    ]);
  const needTable = () => {
    const table = `const int8_t encoderTable[16] = {${quadratureTableText()}};`;
    if (!globals.includes(table)) globals.unshift(note(t.quadrature), table);
  };

  // ---- the I²C bus
  if (plan.bus && plan.jobs.some((j) => ["imu", "climate", "lux", "fuel", "pd", "orientation", "tof", "clock", "oled", "lcd", "alpha", "servoDriver", "spicam"].includes(j.kind))) {
    includes.add("<Wire.h>");
    if (esp) starts.push(`Wire.begin(${pin(plan.bus.sda)}, ${pin(plan.bus.scl)});`);
    else starts.push(note(t.i2cFixed(plan.bus.sda.def.label, plan.bus.scl.def.label)), "Wire.begin();", note(t.i2cTimeout), "Wire.setWireTimeout(25000, true);");
  }

  // ---- serial ports
  const soft = plan.jobs.filter((j) => "port" in j && j.port.kind === "soft").length;
  const openPort = (n: string, port: SerialPort, baud: number, rx: Pin, tx: Pin | null): void => {
    if (port.kind === "mega") {
      globals.push(`HardwareSerial& ${n} = ${port.name};`);
      starts.push(`${n}.begin(${baud});`);
    } else if (port.kind === "esp") {
      globals.push(`HardwareSerial ${n}(${port.uart});`);
      starts.push(`${n}.begin(${baud}, SERIAL_8N1, ${pin(rx)}, ${tx ? pin(tx) : "-1"});`);
    } else {
      includes.add("<SoftwareSerial.h>");
      if (!tx) globals.push(note(t.gpsOnly));
      globals.push(`SoftwareSerial ${n}(${pin(rx)}, ${pin(tx ?? rx)});`);
      starts.push(`${n}.begin(${baud});`);
    }
  };
  const listen = (n: string): string[] => (soft > 1 ? [note(t.listen), `${n}.listen();`] : []);

  const servoPath = (go: (deg: number) => string): string[] => SERVO_PATH.flatMap((deg) => [go(deg), "delay(600);"]);

  const write: { [K in Job["kind"]]: (j: JobOf<K>, label: string) => void } = {
    distance(j, label) {
      mode(j.trig, "OUTPUT", "LOW");
      mode(j.echo, "INPUT");
      const f = named("readDistance");
      fn(`${f}()`, [t.distance], [
        `digitalWrite(${pin(j.trig)}, HIGH);`,
        "delayMicroseconds(10);",
        `digitalWrite(${pin(j.trig)}, LOW);`,
        `unsigned long us = pulseIn(${pin(j.echo)}, HIGH, ${ECHO_TIMEOUT_US});`,
        "if (us == 0) {",
        ...indent(say(label, t.noEcho)),
        "  return;",
        "}",
        ...say(label, t.cm, "us / 58.0, 1"),
      ]);
      loop.push(`${f}();`);
    },
    level(j, label) {
      mode(j.pin, j.pull === "up" ? "INPUT_PULLUP" : "INPUT");
      const f = named({ button: "readButton", line: "readLine", obstacle: "readObstacle", motion: "readMotion" }[j.what]);
      fn(`${f}()`, [...(j.pull === "external" ? [t.externalPull] : []), ...(j.what === "line" ? [t.trimmer] : [])], [
        `bool isLow = digitalRead(${pin(j.pin)}) == LOW;`,
        ...say(label, "{0}", `isLow ? ${flash(t.state[j.low])} : ${flash(t.state[j.high])}`),
      ]);
      loop.push(`${f}();`);
    },
    analog(j, label) {
      const top = esp ? 4095 : 1023;
      const f = named({ light: "readLight", soil: "readSoil", pot: "readKnob", line: "readLineAmount" }[j.what]);
      fn(`${f}()`, [t.analogTop(top)], say(label, t.analog(top), `analogRead(${pin(j.pin)})`));
      loop.push(`${f}();`);
    },
    joystick(j, label) {
      if (j.sw) mode(j.sw, "INPUT_PULLUP");
      const f = named("readJoystick");
      const items = [
        ...(j.x ? [[t.joystickX, `analogRead(${pin(j.x)})`]] : []),
        ...(j.y ? [[t.joystickY, `analogRead(${pin(j.y)})`]] : []),
        ...(j.sw ? [["{0}", `digitalRead(${pin(j.sw)}) == LOW ? ${flash(t.state.pressed)} : ${flash(t.state.released)}`]] : []),
      ];
      fn(
        `${f}()`,
        [...(j.x || j.y ? [t.analogTop(esp ? 4095 : 1023)] : []), ...(j.sw ? [t.pressSwitch] : [])],
        say(label, items.map(([m], i) => m.replace("{0}", `{${i}}`)).join(", "), ...items.map(([, v]) => v)),
      );
      loop.push(`${f}();`);
    },
    encoder(j, label) {
      mode(j.clk, "INPUT");
      mode(j.dt, "INPUT");
      if (j.sw) mode(j.sw, "INPUT_PULLUP");
      needTable();
      const n = named("knob");
      const poll = named("pollKnob");
      const f = named("readKnobTurns");
      globals.push(`int ${n}State = 3;`, `long ${n}Steps = 0;`);
      functions.push([
        note(t.pollEncoder),
        `void ${poll}() {`,
        `  int now = (digitalRead(${pin(j.clk)}) << 1) | digitalRead(${pin(j.dt)});`,
        `  ${n}Steps += encoderTable[(${n}State << 2) | now];`,
        `  ${n}State = now;`,
        "}",
      ]);
      fn(`${f}()`, j.sw ? [t.pressSwitch] : [], [
        ...(j.sw
          ? say(label, `${t.position}, {1}`, `${n}Steps / ${STEPS_PER_DETENT}`, `digitalRead(${pin(j.sw)}) == LOW ? ${flash(t.state.pressed)} : ${flash(t.state.released)}`)
          : say(label, t.position, `${n}Steps / ${STEPS_PER_DETENT}`)),
      ]);
      polls.push(`${poll}();`);
      loop.push(`${f}();`);
    },
    dht(j, label) {
      mode(j.pin, "INPUT_PULLUP");
      const p = pin(j.pin);
      const f = named("readDht");
      fn(`${f}()`, [t.dht, t.dhtWait], [
        "uint8_t data[5] = {0, 0, 0, 0, 0};",
        `pinMode(${p}, OUTPUT);`,
        `digitalWrite(${p}, LOW);`,
        "delay(2);",
        `digitalWrite(${p}, HIGH);`,
        `pinMode(${p}, INPUT_PULLUP);`,
        `bool ok = pulseIn(${p}, HIGH, 1000) > 0;`,
        "for (int i = 0; ok && i < 40; i++) {",
        `  unsigned long high = pulseIn(${p}, HIGH, 1000);`,
        "  if (high == 0) ok = false;",
        "  data[i / 8] = (data[i / 8] << 1) | (high > 50 ? 1 : 0);",
        "}",
        "if (!ok || (uint8_t)(data[0] + data[1] + data[2] + data[3]) != data[4]) {",
        ...indent(say(label, t.dhtFailed)),
        "  return;",
        "}",
        "float humidity = ((data[0] << 8) | data[1]) / 10.0;",
        "float celsius = (((data[2] & 0x7F) << 8) | data[3]) / 10.0;",
        "if (data[2] & 0x80) celsius = -celsius;",
        ...say(label, t.dhtReading, "celsius, 1", "humidity, 1"),
      ]);
      loop.push(`${f}();`);
    },
    imu(j, label) {
      needRead();
      const a = hex(j.address);
      starts.push(note(t.imuWake), `Wire.beginTransmission(${a});`, "Wire.write(0x6B);", "Wire.write(0x00);", "Wire.endTransmission();");
      help("float word16(const uint8_t* b) { return (int16_t)((b[0] << 8) | b[1]); }", () => ["float word16(const uint8_t* b) { return (int16_t)((b[0] << 8) | b[1]); }"]);
      const f = named("readMotionSensor");
      fn(`${f}()`, [t.imu], [
        "uint8_t raw[14];",
        `if (!readRegisters(${a}, 0x3B, raw, 14)) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        ...say(label, t.imuReading, ...[0, 2, 4].map((i) => `word16(raw + ${i}) / 16384.0, 2`), ...[8, 10, 12].map((i) => `word16(raw + ${i}) / 131.0, 0`)),
      ]);
      loop.push(`${f}();`);
    },
    climate(j, label) {
      needRead();
      needAnswers();
      help(CLIMATE_WORDS_CPP[0], () => [...CLIMATE_WORDS_CPP]);
      const f = named("readWeather");
      fn(`${f}()`, [t.climate], [
        `uint8_t addr = ${j.only ? hex(j.only) : `answers(${hex(CLIMATE_ADDRESSES[0])}) ? ${hex(CLIMATE_ADDRESSES[0])} : ${hex(CLIMATE_ADDRESSES[1])}`};`,
        "uint8_t lo[26], hi[7], raw[8];",
        "bool ok = readRegisters(addr, 0x88, lo, 26) && readRegisters(addr, 0xE1, hi, 7);",
        "if (ok) {",
        "  Wire.beginTransmission(addr);",
        "  Wire.write(0xF2);",
        `  Wire.write(${hex(FORCED_CTRL_HUM)});`,
        "  Wire.endTransmission();",
        "  Wire.beginTransmission(addr);",
        "  Wire.write(0xF4);",
        `  Wire.write(${hex(FORCED_CTRL_MEAS)});`,
        "  Wire.endTransmission();",
        "  delay(15);",
        "  ok = readRegisters(addr, 0xF7, raw, 8);",
        "}",
        "if (!ok) {",
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        ...climateMathsCpp(plain(t.climateMaths)),
        ...say(label, t.climateReading, "celsius, 1", "h, 1", "pa / 100.0, 1"),
      ]);
      loop.push(`${f}();`);
    },
    lux(j, label) {
      needAnswers();
      const f = named("readLux");
      fn(`${f}()`, [t.lux], [
        `uint8_t addr = ${j.only ? hex(j.only) : `answers(${hex(BH1750_ADDRESS)}) ? ${hex(BH1750_ADDRESS)} : ${hex(BH1750_ADDRESS_HIGH)}`};`,
        "Wire.beginTransmission(addr);",
        `Wire.write(${hex(BH1750_OP.contHigh)});`,
        "Wire.endTransmission();",
        "delay(180);",
        "if (Wire.requestFrom(addr, (uint8_t)2, (uint8_t)true) != 2) {",
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        "uint8_t high = Wire.read();",
        "uint8_t low = Wire.read();",
        ...say(label, t.luxReading, `(((unsigned int)high << 8) | low) / ${BH1750_COUNTS_PER_LUX}, 1`),
      ]);
      loop.push(`${f}();`);
    },
    fuel(_j, label) {
      needRead();
      const f = named("readBattery");
      fn(`${f}()`, [t.fuel], [
        "uint8_t d[4];",
        `if (!readRegisters(${hex(MAX17048_ADDRESS)}, ${hex(MAX17048_REG.vcell)}, d, 4)) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        ...say(label, t.fuelReading, `(((unsigned int)d[0] << 8) | d[1]) * ${MAX17048_VCELL_LSB}, 2`, "d[2] + d[3] / 256.0, 1"),
      ]);
      loop.push(`${f}();`);
    },
    pd(_j, label) {
      needRead();
      const f = named("readCharger");
      fn(`${f}()`, [t.pd], [
        "uint8_t status;",
        `if (!readRegisters(${hex(HUSB238_ADDRESS)}, ${hex(HUSB238_REG.status0)}, &status, 1)) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        "const int volts[] = {0, 5, 9, 12, 15, 18, 20};",
        "const float amps[] = {0.5, 0.7, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 4, 4.5, 5};",
        "if ((status >> 4) == 0 || (status >> 4) > 6) {",
        ...indent(say(label, t.pdNone)),
        "  return;",
        "}",
        ...say(label, t.pdReading, "volts[status >> 4]", "amps[status & 0x0F], 2"),
      ]);
      loop.push(`${f}();`);
    },
    orientation(j, label) {
      needAnswers();
      const f = named("readOrientation");
      fn(`${f}()`, [t.orientation], [
        "const uint8_t setFeature[21] = {21, 0, 2, 0, 0xFD, 0x05, 0, 0, 0, 0x10, 0x27, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};",
        `uint8_t addr = ${j.only ? hex(j.only) : `answers(${hex(BNO085_ADDRESS)}) ? ${hex(BNO085_ADDRESS)} : ${hex(BNO085_ADDRESS_HIGH)}`};`,
        "Wire.beginTransmission(addr);",
        "Wire.write(setFeature, 21);",
        "Wire.endTransmission();",
        "for (int round = 0; round < 8; round++) {",
        "  delay(20);",
        "  if (Wire.requestFrom(addr, (uint8_t)4) != 4) continue;",
        "  uint8_t head[4];",
        "  for (int i = 0; i < 4; i++) head[i] = Wire.read();",
        "  int len = (head[0] | (head[1] << 8)) & 0x7FFF;",
        "  if (len <= 4 || len > 32) continue;",
        "  if (Wire.requestFrom(addr, (uint8_t)len) != len) continue;",
        "  uint8_t data[32];",
        "  for (int i = 0; i < len; i++) data[i] = Wire.read();",
        "  int k = (data[4] == 0xFB) ? 9 : 4;",
        "  if (data[2] != 3 || data[k] != 0x05) continue;",
        "  float q[4];",
        "  for (int i = 0; i < 4; i++) q[i] = (int16_t)(data[k + 4 + 2 * i] | (data[k + 5 + 2 * i] << 8)) / 16384.0;",
        "  float roll = atan2(2 * (q[3] * q[0] + q[1] * q[2]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])) * 180 / PI;",
        "  float pitch = asin(constrain(2 * (q[3] * q[1] - q[2] * q[0]), -1, 1)) * 180 / PI;",
        "  float yaw = atan2(2 * (q[3] * q[2] + q[0] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])) * 180 / PI;",
        ...indent(say(label, t.orientationReading, "yaw, 1", "pitch, 1", "roll, 1")),
        "  return;",
        "}",
        ...say(label, t.noAnswer),
      ]);
      loop.push(`${f}();`);
    },
    tof(_j, label) {
      library("VL53L0X (Pololu)", "<VL53L0X.h>");
      const n = named("rangeFinder");
      const f = named("readRange");
      globals.push(`VL53L0X ${n};`, `bool ${n}Ready = false;`);
      starts.push(`${n}.setTimeout(500);`, `${n}Ready = ${n}.init();`);
      fn(`${f}()`, [t.tof], [
        `unsigned int mm = ${n}Ready ? ${n}.readRangeSingleMillimeters() : 0;`,
        `if (!${n}Ready || ${n}.timeoutOccurred()) {`,
        ...indent(say(label, t.noAnswer)),
        `} else if (mm >= ${VL53L0X_NO_TARGET}) {`,
        ...indent(say(label, t.tofNothing)),
        "} else {",
        ...indent(say(label, t.tofReading, "mm")),
        "}",
      ]);
      loop.push(`${f}();`);
    },
    clock(_j, label) {
      needRead();
      help("int fromBcd(uint8_t v) { return (v >> 4) * 10 + (v & 0x0F); }", () => ["int fromBcd(uint8_t v) { return (v >> 4) * 10 + (v & 0x0F); }"]);
      const f = named("readClock");
      fn(`${f}()`, [t.clock], [
        "uint8_t d[7], status;",
        `if (!readRegisters(${hex(DS3231_ADDRESS)}, 0x00, d, 7) || !readRegisters(${hex(DS3231_ADDRESS)}, 0x0F, &status, 1)) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        `if (status & ${hex(DS3231_STATUS.osf)}) {`,
        ...indent(say(label, t.clockUnset)),
        "  return;",
        "}",
        "int hour = (d[2] & 0x40) ? fromBcd(d[2] & 0x1F) % 12 + ((d[2] & 0x20) ? 12 : 0) : fromBcd(d[2] & 0x3F);",
        "int year = 2000 + fromBcd(d[6]) + ((d[5] & 0x80) ? 100 : 0);",
        "char text[32];",
        'snprintf(text, sizeof(text), "%04d-%02d-%02d %02d:%02d:%02d", year, fromBcd(d[5] & 0x1F), fromBcd(d[4] & 0x3F), hour, fromBcd(d[1] & 0x7F), fromBcd(d[0] & 0x7F));',
        ...say(label, "{0}", "text"),
      ]);
      loop.push(`${f}();`);
    },
    gps(j, label) {
      const n = named("gps");
      const f = named("readGps");
      openPort(n, j.port, GPS_BAUD, j.rx, null);
      starts.push(`${n}.setTimeout(1200);`);
      fn(`${f}()`, [t.gps], [
        ...listen(n),
        `while (${n}.available()) ${n}.read();`,
        "char line[90];",
        "size_t length = 0;",
        `if (${n}.find('$')) length = ${n}.readBytesUntil('\\r', line, sizeof(line) - 1);`,
        "line[length] = 0;",
        "if (length == 0) {",
        ...indent(say(label, t.gpsNone)),
        "  return;",
        "}",
        ...say(label, "{0}", "line"),
      ]);
      loop.push(`${f}();`);
    },
    bluetooth(j, label) {
      const n = named("bluetooth");
      const f = named("talkBluetooth");
      openPort(n, j.port, BT_BAUD, j.rx, j.tx);
      fn(`${f}()`, [t.bluetooth], [
        ...listen(n),
        `${n}.print("Hello from Vizio, line ");`,
        `${n}.println(turn);`,
        ...say(label, t.btSent),
        ...(soft > 1 ? ["delay(200);"] : []),
        `if (${n}.available()) {`,
        `  Serial.print(${flash(`${lead(label)}${pieces(t.btHeard)[0]}`)});`,
        `  while (${n}.available()) Serial.write(${n}.read());`,
        "  Serial.println();",
        "}",
      ]);
      loop.push(`${f}();`);
    },
    busServos(j) {
      library("SCServo (Feetech)", "<SCServo.h>");
      const n = named("servoBus");
      const f = named("readBusServos");
      openPort(n, j.port, STS_BAUD, j.rx, j.tx);
      const s = named("busServos");
      globals.push(`SMS_STS ${s};`);
      starts.push(`${s}.pSerial = &${n};`);
      fn(
        `${f}()`,
        [t.busServoRead],
        [
          "int at;",
          ...j.servos.flatMap((x) => {
            const name = w.name(x.part);
            return [`at = ${s}.ReadPos(${x.bus});`, "if (at < 0) {", ...indent(say(name, t.busServoNone(x.bus))), "} else {", ...indent(say(name, t.busServoAt(x.bus), "at")), "}"];
          }),
        ],
      );
      loop.push(`${f}();`);
    },
    servo(j, label) {
      if (esp) library("ESP32Servo (Kevin Harrington, John K. Bennett)", "<ESP32Servo.h>");
      else includes.add("<Servo.h>");
      const n = named("servo");
      const f = named("tryServo");
      globals.push(`Servo ${n};`);
      fn(`${f}()`, [t.servo], [...say(label, t.servoMoves), `${n}.attach(${pin(j.pin)}, ${SERVO_MIN_US}, ${SERVO_MAX_US});`, ...servoPath((deg) => `${n}.write(${deg});`), `${n}.detach();`]);
      tries.push(`${f}();`);
    },
    servoDriver(j, label) {
      const [writeFn, setFn] = [servoDriverCpp(plain(t.servoPulse), j.address)].map((l) => [l.slice(0, l.indexOf("")), l.slice(l.indexOf("") + 1)])[0];
      help(writeFn[0], () => writeFn);
      help(`${pcaName(j.address)}Servo`, () => setFn);
      needAnswers();
      starts.push(note(t.servoDriver), ...servoDriverSetupCpp(j.address));
      const f = named("tryServoDriver");
      fn(`${f}()`, [t.servo, ...(j.servos.some((s) => s.part) ? [] : [t.servoChannel])], [
        `if (!answers(${hex(j.address)})) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        ...j.servos.flatMap((s) => [...say(s.part ? w.name(s.part) : label, t.channelMoves(s.channel)), ...servoPath((deg) => `${pcaName(j.address)}Servo(${s.channel}, ${deg});`)]),
      ]);
      tries.push(`${f}();`);
    },
    motors(j) {
      if (j.standby) mode(j.standby, "OUTPUT", "LOW");
      for (const m of j.wheels) {
        for (const p of [m.forward, m.back, m.speed]) if (p) mode(p, "OUTPUT", "LOW");
        const label = w.wheel(j.id, m);
        if (m.encoder) {
          mode(m.encoder.a, "INPUT");
          mode(m.encoder.b, "INPUT");
          needTable();
          help("long pulseAndCount(int pin, int percent, unsigned long ms, int a, int b) {", () => [
            note(t.pulseCount),
            "long pulseAndCount(int pin, int percent, unsigned long ms, int a, int b) {",
            "  long count = 0;",
            "  int state = (digitalRead(a) << 1) | digitalRead(b);",
            "  unsigned long start = millis();",
            "  while (millis() - start < ms) {",
            "    digitalWrite(pin, micros() % 2000 < 20UL * percent ? HIGH : LOW);",
            "    int now = (digitalRead(a) << 1) | digitalRead(b);",
            "    count += encoderTable[(state << 2) | now];",
            "    state = now;",
            "  }",
            "  digitalWrite(pin, LOW);",
            "  return count;",
            "}",
          ]);
        } else needPulse();
        const f = named("tryMotor");
        const run = (on: Pin, message: string): string[] => {
          const power = m.speed ?? on;
          const pulse = m.encoder
            ? [`count = pulseAndCount(${pin(power)}, ${MOTOR_PERCENT}, ${MOTOR_MS}, ${pin(m.encoder.a)}, ${pin(m.encoder.b)});`]
            : [`pulsePin(${pin(power)}, ${MOTOR_PERCENT}, ${MOTOR_MS});`];
          return [
            ...say(label, message),
            ...(m.speed ? [`digitalWrite(${pin(on)}, HIGH);`] : []),
            ...pulse,
            ...(m.speed ? [`digitalWrite(${pin(on)}, LOW);`] : []),
            ...(m.encoder ? say(label, t.motorCount, "count") : []),
            "delay(500);",
          ];
        };
        fn(`${f}()`, [t.motor, t.motorPins, ...(j.standby ? [t.standby] : [])], [
          ...(m.encoder ? ["long count;"] : []),
          ...(j.standby ? [`digitalWrite(${pin(j.standby)}, HIGH);`, "delay(2);"] : []),
          ...(m.forward ? run(m.forward, t.motorForward) : []),
          ...(m.back ? run(m.back, t.motorBack) : []),
          ...(j.standby ? [`digitalWrite(${pin(j.standby)}, LOW);`] : []),
        ]);
        tries.push(`${f}();`);
      }
    },
    stepper(j, label) {
      mode(j.step, "OUTPUT", "LOW");
      if (j.dir) mode(j.dir, "OUTPUT", "LOW");
      if (j.enable) mode(j.enable, "OUTPUT", "HIGH");
      for (const p of j.wake) mode(p, "OUTPUT", "LOW");
      help("void takeSteps(int pin, int count) {", () => [
        note(t.steps),
        "void takeSteps(int pin, int count) {",
        "  for (int i = 0; i < count; i++) {",
        "    digitalWrite(pin, HIGH);",
        `    delay(${STEP_HALF_MS});`,
        "    digitalWrite(pin, LOW);",
        `    delay(${STEP_HALF_MS});`,
        "  }",
        "}",
      ]);
      const f = named("tryStepper");
      const name = j.motor ? w.name(j.motor) : label;
      fn(`${f}()`, [t.stepper, t.stepperCurrent], [
        ...j.wake.map((p) => `digitalWrite(${pin(p)}, HIGH);`),
        ...(j.enable ? [`digitalWrite(${pin(j.enable)}, LOW);`] : []),
        "delay(5);",
        ...say(name, t.stepsForward),
        `takeSteps(${pin(j.step)}, ${STEP_COUNT});`,
        "delay(500);",
        ...(j.dir ? [`digitalWrite(${pin(j.dir)}, HIGH);`, ...say(name, t.stepsBack), `takeSteps(${pin(j.step)}, ${STEP_COUNT});`] : []),
        ...(j.enable ? [`digitalWrite(${pin(j.enable)}, HIGH);`] : []),
        ...j.wake.map((p) => `digitalWrite(${pin(p)}, LOW);`),
      ]);
      tries.push(`${f}();`);
    },
    relay(j, label) {
      modes.push(note(t.relayOff));
      mode(j.pin, "OUTPUT", "HIGH");
      const f = named("tryRelay");
      fn(`${f}()`, [t.relay], [...say(label, t.relayOn), `digitalWrite(${pin(j.pin)}, LOW);`, "delay(1000);", ...say(label, t.relayOffNow), `digitalWrite(${pin(j.pin)}, HIGH);`, "delay(500);"]);
      tries.push(`${f}();`);
    },
    led(j) {
      mode(j.pin, "OUTPUT", "LOW");
      loop.push(`digitalWrite(${pin(j.pin)}, turn % 2 ? HIGH : LOW);  ${note(`${w.name(j.id)}: ${t.led}`)}`);
    },
    buzzer(j, label) {
      mode(j.pin, "OUTPUT", "LOW");
      const f = named("tryBuzzer");
      fn(`${f}()`, [t.buzzer], [...say(label, t.beep), `tone(${pin(j.pin)}, ${BEEP_HZ});`, "delay(200);", `noTone(${pin(j.pin)});`]);
      tries.push(`${f}();`);
    },
    pixels(j) {
      library("Adafruit NeoPixel", "<Adafruit_NeoPixel.h>");
      const n = named("strip");
      const f = named("showStrip");
      globals.push(`Adafruit_NeoPixel ${n}(${j.count}, ${pin(j.pin)}, NEO_GRB + NEO_KHZ800);`);
      starts.push(`${n}.begin();`, `${n}.show();`);
      fn(`${f}()`, [t.pixels], [
        `${n}.clear();`,
        `${n}.setPixelColor(turn % ${j.count}, ${n}.Color(0, ${PIXEL_LEVEL}, ${PIXEL_LEVEL}));`,
        `${n}.show();`,
      ]);
      loop.push(`${f}();`);
    },
    oled(j, label) {
      const screen = oledScreen(j.type);
      needAnswers();
      const n = named("display");
      const f = named("showDisplay");
      if (screen.arduino.lib === "u8g2") {
        // The SH1106 (132 columns of RAM, page addressing only) and the 0.49 inch module (64 columns in the middle of 128) need a driver
        // that knows their offsets: U8g2 does (R197). Its default address is 0x3C written 8-bit.
        library("U8g2", "<U8g2lib.h>");
        globals.push(`${screen.arduino.ctor} ${n}(U8G2_R0, U8X8_PIN_NONE);`, `bool ${n}Ready = false;`);
        if (j.address !== OLED_ADDRESS) starts.push(`${n}.setI2CAddress(${hex(j.address)} * 2);`);
        starts.push(`${n}Ready = answers(${hex(j.address)}) && ${n}.begin();`);
        fn(`${f}()`, [t.oled(hexAddress(j.address))], [
          `if (!${n}Ready) {`,
          ...indent(say(label, t.noAnswer)),
          "  return;",
          "}",
          `${n}.clearBuffer();`,
          `${n}.setFont(u8g2_font_8x13_tf);`,
          `${n}.drawStr(0, 13, "Hello!");`,
          `${n}.setCursor(0, 29);`,
          `${n}.print(turn);`,
          `${n}.sendBuffer();`,
        ]);
        loop.push(`${f}();`);
        return;
      }
      library("Adafruit SSD1306", "<Adafruit_SSD1306.h>");
      library("Adafruit GFX Library", "<Adafruit_GFX.h>");
      globals.push(`Adafruit_SSD1306 ${n}(${screen.width}, ${screen.height}, &Wire, -1);`, `bool ${n}Ready = false;`);
      starts.push(`${n}Ready = answers(${hex(j.address)}) && ${n}.begin(SSD1306_SWITCHCAPVCC, ${hex(j.address)}, true, false);`);
      fn(`${f}()`, [t.oled(hexAddress(j.address))], [
        `if (!${n}Ready) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        `${n}.clearDisplay();`,
        `${n}.setTextColor(SSD1306_WHITE);`,
        `${n}.setTextSize(2);`,
        `${n}.setCursor(0, 0);`,
        `${n}.println(F("Hello!"));`,
        `${n}.print(turn);`,
        `${n}.display();`,
      ]);
      loop.push(`${f}();`);
    },
    lcd(j, label) {
      needAnswers();
      const n = named("lcd");
      const f = named("showLcd");
      const lines = lcdCpp(n, plain(t.lcdPort), plain(t.lcdNibble), j.address);
      const blocks: string[][] = [[]];
      for (const l of lines) if (l === "") blocks.push([]);
      else blocks[blocks.length - 1].push(l);
      helpers.push(...blocks, [
        `void ${n}_text(uint8_t row, const char* text) {`,
        `  ${n}_byte(row == 0 ? 0x80 : 0xC0, 0);`,
        `  for (int i = 0; i < 16 && text[i]; i++) ${n}_byte(text[i], 1);`,
        "}",
      ]);
      starts.push(note(t.lcdStart), ...lcdSetupCpp(n));
      fn(`${f}()`, [t.lcd(hexAddress(j.address), j.address === LCD_ADDRESS ? "0x3F" : null)], [
        `if (!answers(${hex(j.address)})) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        "char number[17];",
        'snprintf(number, sizeof(number), "%-16lu", turn);',
        `${n}_text(0, "Hello!");`,
        `${n}_text(1, number);`,
      ]);
      loop.push(`${f}();`);
    },
    matrix(j) {
      mode(j.din, "OUTPUT", "LOW");
      mode(j.clk, "OUTPUT", "LOW");
      mode(j.cs, "OUTPUT", "HIGH");
      const n = named("matrix");
      const f = named("showMatrix");
      helpers.push(matrixCpp(n, { din: pin(j.din), cs: pin(j.cs), clk: pin(j.clk) }, plain(t.matrix)));
      starts.push(...matrixSetupCpp(n));
      fn(`${f}()`, [], [`for (uint8_t row = 0; row < 8; row++) ${n}_send(row + 1, (row + turn) % 2 ? 0xAA : 0x55);`]);
      loop.push(`${f}();`);
    },
    digits8(j) {
      mode(j.din, "OUTPUT", "LOW");
      mode(j.clk, "OUTPUT", "LOW");
      mode(j.cs, "OUTPUT", "HIGH");
      const n = named("digits");
      const f = named("showDigits");
      helpers.push(digits8Cpp(n, { din: pin(j.din), cs: pin(j.cs), clk: pin(j.clk) }, { send: plain(t.matrix), codeB: plain(t.digitsCodeB) }));
      starts.push(...digits8SetupCpp(n));
      fn(`${f}()`, [], [`${n}_show(String(turn));`]);
      loop.push(`${f}();`);
    },
    tm1637(j) {
      mode(j.clk, "OUTPUT", "HIGH");
      mode(j.dio, "OUTPUT", "HIGH");
      const n = named("tm1637");
      const f = named("showTm1637");
      helpers.push(tm1637Cpp(n, { clk: pin(j.clk), dio: pin(j.dio) }, { bits: plain(t.tmBits), font: plain(t.tmFont) }));
      starts.push(`${n}_show("");`);
      fn(`${f}()`, [], [`${n}_show(String(turn % 10000));`]);
      loop.push(`${f}();`);
    },
    alpha(j, label) {
      needAnswers();
      const n = named("alpha");
      const f = named("showAlpha");
      helpers.push(alphaCpp(n, { font: plain(t.alphaFont), ram: plain(t.alphaRam) }, j.address));
      starts.push(...alphaSetupCpp(n));
      fn(`${f}()`, [t.alpha(hexAddress(j.address))], [
        `if (!answers(${hex(j.address)})) {`,
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        `${n}_show(String("VIZ") + String(turn % 10));`,
      ]);
      loop.push(`${f}();`);
    },
    epaper(j) {
      for (const p of [j.din, j.clk, j.cs, j.dc, j.rst]) mode(p, "OUTPUT");
      mode(j.cs, "OUTPUT", "HIGH");
      mode(j.rst, "OUTPUT", "HIGH");
      mode(j.busy, "INPUT");
      const n = named("epaper");
      const f = named("showEpaper");
      helpers.push(epaperCpp(n, { din: pin(j.din), clk: pin(j.clk), cs: pin(j.cs), dc: pin(j.dc), rst: pin(j.rst), busy: pin(j.busy) }, { spi: plain(t.epaperSpi), init: plain(t.epaperInit), wait: plain(t.epaperWait) }));
      fn(`${f}()`, [t.epaperOnce], [`${n}_show(2);`]);
      tries.push(`${f}();`);
    },
    spicam(j, label) {
      includes.add("<SPI.h>");
      mode(j.cs, "OUTPUT", "HIGH");
      const n = named("camera");
      const f = named("takePicture");
      const lines = arducamCpp(n, pin(j.cs), t.cameraNotes);
      const blocks: string[][] = [[]];
      for (const l of lines) if (l === "") blocks.push([]);
      else blocks[blocks.length - 1].push(l);
      helpers.push(...blocks);
      // One SPI.begin() for the port, with MISO named too on an ESP32.
      const begin = arducamSpiBeginCpp(plan.board.type, pin(j.sck), pin(j.miso), pin(j.mosi));
      const at = starts.findIndex((x) => x.startsWith("SPI.begin("));
      if (at < 0) starts.push(note(t.cameraSpi), begin);
      else if (starts[at].endsWith(`, -1, ${pin(j.mosi)});`)) starts[at] = begin;
      fn(`${f}()`, [t.camera], [
        "bool jpeg = false;",
        `long size = ${n}_capture(&jpeg);`,
        "if (size < 0) {",
        ...indent(say(label, t.noAnswer)),
        "  return;",
        "}",
        ...say(label, t.cameraReading, "size"),
      ]);
      loop.push(`${f}();`);
    },
    screen(j) {
      includes.add("<SPI.h>");
      const sharp = SCREEN_SPECS[j.type].protocol === "sharp"; // its CS is active HIGH and it has no DC
      mode(j.cs, "OUTPUT", sharp ? "LOW" : "HIGH");
      if (j.dc) mode(j.dc, "OUTPUT", "LOW");
      if (j.rst) mode(j.rst, "OUTPUT", "HIGH");
      if (j.backlight) mode(j.backlight, "OUTPUT", "HIGH");
      const n = named("screen");
      const f = named("showScreen");
      const lines = screenCpp(j.type, n, { cs: pin(j.cs), dc: j.dc ? pin(j.dc) : "", rst: j.rst ? pin(j.rst) : null }, t.screenNotes);
      const blocks: string[][] = [[]];
      for (const l of lines) if (l === "") blocks.push([]);
      else blocks[blocks.length - 1].push(l);
      helpers.push(...blocks);
      // One SPI.begin() for every screen on the port.
      const begin = spiBeginCpp(plan.board.type, pin(j.sck), pin(j.mosi));
      if (!starts.includes(begin) && !starts.some((x) => x.startsWith("SPI.begin("))) starts.push(note(t.screenSpi), begin);
      const bg = hex4(SCREEN_BACKGROUND);
      starts.push(`${n}_start();`, `${n}_fill(${bg});`, `${n}_text("Hello!", 0, 0, ${hex4(SCREEN_INK)}, ${bg});`);
      fn(`${f}()`, [t.screen], [
        "char number[11];",
        'snprintf(number, sizeof(number), "%lu", turn);',
        `${n}_text(number, 0, ${8 * TEXT_SIZE * 2}, ${hex4(SCREEN_INK)}, ${bg});`,
      ]);
      loop.push(`${f}();`);
    },
  };

  for (const j of plan.jobs) {
    for (const h of j.holds ?? []) {
      modes.push(note(`${w.name(j.id)}: ${t.hold[h.why]}`));
      mode(h.pin, "OUTPUT", h.high ? "HIGH" : "LOW");
    }
    (write[j.kind] as (job: Job, label: string) => void)(j, w.name(j.id));
  }

  // ---- put together
  const slow = jobsOf(plan.jobs, "dht").length > 0;
  const moving = movesThings(plan.jobs);
  const pause = slow ? 2000 : 1000;
  const body: string[] = [];
  if (includes.size) body.push(...INCLUDE_ORDER.filter((i) => includes.has(i)).map((i) => `#include ${i}`), "");
  const sorted = [...constants].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
  if (sorted.length) body.push(...sorted.map(([name, p]) => `const int ${name} = ${p.sp.number};  // ${plain(w.partners(p))}`), "");
  if (globals.length) body.push(...globals);
  if (loop.length) body.push(`unsigned long turn = 0;  ${note(t.turnCount)}`);
  if (body[body.length - 1] !== "") body.push("");
  for (const h of helpers) body.push(...h, "");
  for (const f of functions) body.push(...f, "");
  if (polls.length)
    body.push(note(t.waitPolls), "void wait(unsigned long ms) {", "  unsigned long start = millis();", "  while (millis() - start < ms) {", ...indent(polls, "    "), "  }", "}", "");
  body.push("void setup() {");
  if (modes.length) body.push(...(moving ? [`  ${note(t.stopFirst)}`] : []), ...indent(modes), "");
  body.push("  Serial.begin(115200);", "  delay(500);", `  Serial.println(${flash(w.t.hello(plain(plan.designName)))});`);
  if (starts.length) body.push("", ...indent(starts));
  if (tries.length) {
    body.push("");
    if (moving) body.push(`  Serial.println(${flash(t.keepClear)});`, "  delay(3000);");
    body.push(...indent(tries));
  }
  body.push("}", "", "void loop() {");
  if (loop.length) {
    body.push("  turn++;", ...indent(loop));
    body.push("  Serial.println();", `  ${polls.length ? "wait" : "delay"}(${pause});  ${note(slow ? t.everyTwoSeconds : t.everySecond)}`);
  } else body.push(`  ${note(t.nothingRepeats)}`);
  body.push("}");
  return { libraries, body };
}

// A library that needs another one included first comes after it.
const INCLUDE_ORDER = [
  "<Servo.h>", "<ESP32Servo.h>", "<SoftwareSerial.h>", "<SPI.h>", "<Wire.h>", "<Adafruit_GFX.h>", "<Adafruit_SSD1306.h>", "<U8g2lib.h>", "<Adafruit_NeoPixel.h>", "<SCServo.h>", "<VL53L0X.h>",
];
