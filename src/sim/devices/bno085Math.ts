// The BNO085's orientation, the one copy: the SHTP packets the device model
// answers with and the steps a host takes to get an orientation out of them
// (send a Set Feature command for the rotation vector, then read packets until
// the report arrives, and turn its quaternion into yaw, pitch and roll). The
// device model, the Serial Monitor shell and the scripted helpers run the
// functions here; the sketch and the Python helper source carry the same steps
// as code (`orientationPython`). Everything is from two documents:
// - CEVA's BNO080/BNO085 datasheet (1000-3927 v1.17): the I²C address
//   "either 0x4A or 0x4B" (SA0 low or high); SHTP's 4-byte header (length LSB,
//   length MSB, channel, sequence number; bit 15 of the length marks a
//   continuation, and the length counts the header); "the host could read the
//   first 4 bytes to determine the number of clocks to generate and then repeat
//   the read with the required number of clocks"; channel 2 is the sensor hub
//   control channel, channel 3 the input sensor reports; the Set Feature command
//   (Figure 1-33, 17 bytes: 0xFD, feature report ID, feature flags, change
//   sensitivity x2, report interval x4, batch interval x4, sensor-specific
//   configuration x4, little endian) and the rotation vector's Q points,
//   "Q point 1 = 14" and "Q point 2 = 12" (Figure 1-32).
// - Hillcrest's SH-2 Reference Manual v1.2 (1000-3625): 6.5.18 Rotation Vector
//   (report 0x05: report ID, sequence number, status, delay, then the unit
//   quaternion's i, j, k and real as 16-bit signed Q14, then the heading
//   accuracy as Q12 radians; "the Q point is 14"), 6.5.19 Game Rotation Vector
//   (0x08: the same four numbers, no accuracy), 6.5.5 Get Feature Response
//   (0xFC, the Set Feature layout back) and 7.2.1 the Base Timestamp Reference
//   (0xFB, a signed 32-bit delta in 100 microsecond ticks), which opens a batch.
//
// What is left out: the advertisement and reset-complete packets a real chip
// sends after reset, the Product ID exchange, calibration and every sensor but
// the two rotation vectors; the report's accuracy is always "high" (status 3)
// and the delay 0. Yaw, pitch and roll are the usual intrinsic Z-Y-X angles of
// the quaternion; the scene's heading is "from magnetic north" only as far as
// the simulation says so.

/** "either 0x4A or 0x4B": SA0 low, SA0 high (the breakout's DI pin). */
export const BNO085_ADDRESS = 0x4a;
export const BNO085_ADDRESS_HIGH = 0x4b;
/** The addresses a host tries, in order. */
export const ORIENTATION_ADDRESSES = [BNO085_ADDRESS, BNO085_ADDRESS_HIGH] as const;

export const SHTP_CHANNEL = { control: 2, reports: 3 } as const;
export const REPORT = { setFeature: 0xfd, getFeatureResponse: 0xfc, baseTimestamp: 0xfb, rotationVector: 0x05, gameRotationVector: 0x08 } as const;
/** Q points: the quaternion's four numbers, and the rotation vector's heading accuracy. */
export const Q_QUAT = 14;
export const Q_ACCURACY = 12;
/** The Set Feature command's report interval in microseconds: 10 ms, a head tracker's usual 100 Hz (the datasheet's power table lists 100 Hz fusion). */
export const REPORT_INTERVAL_US = 10000;

/** The simulation's own knob spans, not figures about the part. */
export const BNO085_SIM = { yaw: { min: -180, max: 180 }, pitch: { min: -90, max: 90 }, roll: { min: -180, max: 180 }, step: 1 } as const;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const int16 = (v: number) => clamp(Math.round(v), -32768, 32767);
const word = (v: number): [number, number] => [v & 0xff, (v >> 8) & 0xff];

/** A unit quaternion {i, j, k, real} for yaw about z, pitch about y, roll about x (degrees), applied in that order. */
export function quaternionOf(yaw: number, pitch: number, roll: number) {
  const cy = Math.cos(rad(yaw) / 2), sy = Math.sin(rad(yaw) / 2);
  const cp = Math.cos(rad(pitch) / 2), sp = Math.sin(rad(pitch) / 2);
  const cr = Math.cos(rad(roll) / 2), sr = Math.sin(rad(roll) / 2);
  return {
    i: sr * cp * cy - cr * sp * sy,
    j: cr * sp * cy + sr * cp * sy,
    k: cr * cp * sy - sr * sp * cy,
    real: cr * cp * cy + sr * sp * sy,
  };
}

/** Yaw, pitch and roll in degrees of a quaternion, the inverse of `quaternionOf`. */
export function anglesOf(q: { i: number; j: number; k: number; real: number }) {
  const { i, j, k, real: r } = q;
  const roll = Math.atan2(2 * (r * i + j * k), 1 - 2 * (i * i + j * j));
  const pitch = Math.asin(clamp(2 * (r * j - k * i), -1, 1));
  const yaw = Math.atan2(2 * (r * k + i * j), 1 - 2 * (j * j + k * k));
  return { yaw: deg(yaw), pitch: deg(pitch), roll: deg(roll) };
}

/** The Set Feature packet a host sends on channel 2 to switch the rotation vector on, SHTP header included (21 bytes). */
export function setFeaturePacket(report: number = REPORT.rotationVector, intervalUs: number = REPORT_INTERVAL_US): number[] {
  const body = [REPORT.setFeature, report, 0, 0, 0, intervalUs & 0xff, (intervalUs >> 8) & 0xff, (intervalUs >> 16) & 0xff, (intervalUs >> 24) & 0xff, 0, 0, 0, 0, 0, 0, 0, 0];
  return [(body.length + 4) & 0xff, 0, SHTP_CHANNEL.control, 0, ...body];
}

/** A packet with an SHTP header round `body`. */
export function shtpPacket(channel: number, seq: number, body: number[]): number[] {
  const length = body.length + 4;
  return [length & 0xff, (length >> 8) & 0x7f, channel, seq & 0xff, ...body];
}

/** The input report body for a rotation vector: the base timestamp, then the report (10 + 5 bytes; the game rotation vector has no accuracy word). */
export function rotationReportBody(report: number, seq: number, q: { i: number; j: number; k: number; real: number }, accuracyRad = 0.02): number[] {
  const fix = (v: number, qPoint: number) => word(int16(v * 2 ** qPoint));
  return [
    REPORT.baseTimestamp, 0, 0, 0, 0,
    report, seq & 0xff, 3, 0,
    ...fix(q.i, Q_QUAT), ...fix(q.j, Q_QUAT), ...fix(q.k, Q_QUAT), ...fix(q.real, Q_QUAT),
    ...(report === REPORT.rotationVector ? fix(accuracyRad, Q_ACCURACY) : []),
  ];
}

/** The I²C a host talks through, at one address: no register, the bytes of one transfer. */
export type OrientationBus = { write(bytes: number[]): void; read(count: number, register: number | undefined): number[] };

export type Orientation = { yaw: number; pitch: number; roll: number; quaternion: { i: number; j: number; k: number; real: number } };

/**
 * What a host does with the quaternion in a rotation vector packet (the whole
 * packet, SHTP header included), or null when the packet is not one.
 */
export function parseRotationPacket(pkt: number[]): Orientation | null {
  if (pkt.length < 4 || pkt[2] !== SHTP_CHANNEL.reports) return null;
  let at = 4;
  if (pkt[at] === REPORT.baseTimestamp) at += 5;
  const id = pkt[at];
  if (id !== REPORT.rotationVector && id !== REPORT.gameRotationVector) return null;
  if (pkt.length < at + 12) return null;
  const s16 = (lo: number, hi: number) => {
    const v = (hi << 8) | lo;
    return (v >= 0x8000 ? v - 0x10000 : v) / 2 ** Q_QUAT;
  };
  const quaternion = { i: s16(pkt[at + 4], pkt[at + 5]), j: s16(pkt[at + 6], pkt[at + 7]), k: s16(pkt[at + 8], pkt[at + 9]), real: s16(pkt[at + 10], pkt[at + 11]) };
  return { ...anglesOf(quaternion), quaternion };
}

/**
 * One reading, step for step as the helpers and the sketch do it: the Set Feature
 * packet, then up to eight rounds of reading the 4-byte header and the packet it
 * announces, until the rotation vector arrives. Degrees, or null when the sensor
 * did not answer or sent no report.
 */
export function orientationReading(bus: OrientationBus): Orientation | null {
  bus.write(setFeaturePacket());
  for (let round = 0; round < 8; round++) {
    const head = bus.read(4, undefined);
    const length = head.length === 4 ? (head[0] | (head[1] << 8)) & 0x7fff : 0;
    if (length <= 4) continue;
    const found = parseRotationPacket(bus.read(length, undefined));
    if (found) return found;
  }
  return null;
}

/**
 * The Python lines of `orientation()`'s body, the source twin of
 * `orientationReading`: MicroPython's `i2c.writeto` / `readfrom` (an `i2c` in
 * scope; `api` "machine"), or smbus2's `i2c_rdwr` on `bus` (inside the caller's
 * `with SMBus(...) as bus:`; `api` "smbus"). `pad` indents them. The result is
 * (yaw, pitch, roll) in degrees, one decimal. `only` is the one address to read,
 * for a design with two of them.
 */
export function orientationPython(api: "machine" | "smbus", pad: string, only?: number): string[] {
  const a0 = "0x" + BNO085_ADDRESS.toString(16).toUpperCase();
  const a1 = "0x" + BNO085_ADDRESS_HIGH.toString(16).toUpperCase();
  const packet = `[21, 0, 2, 0, 0xFD, 0x05, 0, 0, 0, 0x10, 0x27, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]`;
  const lines =
    api === "machine"
      ? [
          only ? `addr = 0x${only.toString(16).toUpperCase()}` : `addr = ${a0} if ${a0} in i2c.scan() else ${a1}  # DI low (or open): ${a0}; DI high: ${a1}`,
          `i2c.writeto(addr, bytes(${packet}))  # SHTP channel 2, Set Feature: rotation vector (0x05) every 10000 us`,
          "pkt = None",
          "for _ in range(8):",
          "    time.sleep_ms(20)",
          "    head = i2c.readfrom(addr, 4)  # the SHTP header says how long the packet is",
          "    n = (head[0] | (head[1] << 8)) & 0x7FFF",
          "    if n <= 4:",
          "        continue",
          "    data = i2c.readfrom(addr, n)  # read it again with the full length",
          "    k = 9 if data[4] == 0xFB else 4  # a base timestamp record (5 bytes) may come first",
          "    if data[2] == 3 and data[k] == 0x05:  # channel 3, rotation vector",
          "        pkt = data[k + 4:k + 12]",
          "        break",
        ]
      : [
          `addr = ${only ? `0x${only.toString(16).toUpperCase()}` : a0}`,
          `write = i2c_msg.write(addr, ${packet})  # SHTP channel 2, Set Feature: rotation vector (0x05) every 10000 us`,
          ...(only
            ? ["bus.i2c_rdwr(write)"]
            : ["try:", "    bus.i2c_rdwr(write)", "except OSError:", `    addr = ${a1}  # DI high`, `    bus.i2c_rdwr(i2c_msg.write(addr, ${packet}))`]),
          "pkt = None",
          "for _ in range(8):",
          "    time.sleep(0.02)",
          "    head = i2c_msg.read(addr, 4)  # the SHTP header says how long the packet is",
          "    bus.i2c_rdwr(head)",
          "    head = list(head)",
          "    n = (head[0] | (head[1] << 8)) & 0x7FFF",
          "    if n <= 4:",
          "        continue",
          "    msg = i2c_msg.read(addr, n)  # read it again with the full length",
          "    bus.i2c_rdwr(msg)",
          "    data = list(msg)",
          "    k = 9 if data[4] == 0xFB else 4  # a base timestamp record (5 bytes) may come first",
          "    if data[2] == 3 and data[k] == 0x05:  # channel 3, rotation vector",
          "        pkt = data[k + 4:k + 12]",
          "        break",
        ];
  return [
    ...lines,
    "if pkt is None:",
    `    raise OSError("the BNO085 sent no rotation vector")`,
    "q = [(((pkt[2 * n + 1] << 8) | pkt[2 * n]) ^ 0x8000) - 0x8000 for n in range(4)]  # i, j, k, real: signed 16-bit",
    "i, j, k, r = [v / 16384 for v in q]  # Q14",
    "roll = math.atan2(2 * (r * i + j * k), 1 - 2 * (i * i + j * j))",
    "pitch = math.asin(max(-1, min(1, 2 * (r * j - k * i))))",
    "yaw = math.atan2(2 * (r * k + i * j), 1 - 2 * (j * j + k * k))",
    "return (round(math.degrees(yaw), 1), round(math.degrees(pitch), 1), round(math.degrees(roll), 1))",
  ].map((l) => pad + l);
}
