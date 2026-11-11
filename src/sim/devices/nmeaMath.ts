// NMEA 0183 sentences, the one copy of the maths: the GPS device model builds
// its sentences here, the Serial Monitor shell and the scripted Python helpers
// read them back with `parseNmea` / `nmeaPosition`, and the sketch and the
// Python helper source carry the same checksum and field arithmetic as code
// (`nmeaPython`).
//
// The format, from the NMEA 0183 convention every GPS receiver follows (and
// that the NEO-6M's NMEA output uses): "$" + the talker and sentence name +
// comma-separated fields + "*" + a two-digit hexadecimal checksum, the XOR of
// every character between "$" and "*". Latitude is ddmm.mmmm with N or S,
// longitude dddmm.mmmm with E or W. GGA is the fix data (time, position, fix
// quality 0 = no fix), RMC the recommended minimum (time, status A = valid or
// V = warning, position). The sentence the convention itself prints as its
// example, $GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47,
// has the checksum 47.

/** "The NEO-6M sends position sentences once a second at 9600 baud" (the part's description). */
export const GPS_BAUD = 9600;
/** One position sentence pair per second of the board's clock. */
export const GPS_PERIOD_MS = 1000;

/** The checksum of the text between "$" and "*": its characters XORed, as two upper-case hex digits. */
export function nmeaChecksum(body: string): string {
  let x = 0;
  for (let i = 0; i < body.length; i++) x ^= body.charCodeAt(i) & 0xff;
  return x.toString(16).toUpperCase().padStart(2, "0");
}

/** A complete sentence for `body` (without "$" and "*"): `$body*HH`. */
export const nmeaSentence = (body: string): string => `$${body}*${nmeaChecksum(body)}`;

/** The time field, hhmmss.ss, for a whole number of seconds since the board's clock started (00:00:00). */
export function nmeaTime(seconds: number): string {
  const s = ((Math.floor(seconds) % 86400) + 86400) % 86400;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}${p(Math.floor(s / 60) % 60)}${p(s % 60)}.00`;
}

/** A coordinate as its NMEA field and hemisphere: degrees (2 digits for latitude, 3 for longitude), minutes to four decimals. */
export function nmeaCoordinate(deg: number, kind: "lat" | "lon"): { field: string; hemi: string } {
  const abs = Math.abs(deg);
  let whole = Math.floor(abs);
  let minutes = Math.round((abs - whole) * 60 * 10000) / 10000;
  if (minutes >= 60) {
    whole += 1;
    minutes = 0;
  }
  const digits = kind === "lat" ? 2 : 3;
  const mm = minutes.toFixed(4).padStart(7, "0");
  return { field: String(whole).padStart(digits, "0") + mm, hemi: kind === "lat" ? (deg < 0 ? "S" : "N") : deg < 0 ? "W" : "E" };
}

export type GpsFix = { lat: number; lon: number } | null;

/**
 * $GPGGA at `second`. With a fix: the position and quality 1. Without: the
 * position fields empty and quality 0 with 00 satellites, as a receiver with no
 * sky sends. Satellites, HDOP, altitude and geoid separation are not modelled,
 * so with a fix those fields are empty too (no figure is made up).
 */
export function ggaSentence(second: number, fix: GpsFix): string {
  if (!fix) return nmeaSentence(`GPGGA,${nmeaTime(second)},,,,,0,00,,,M,,M,,`);
  const la = nmeaCoordinate(fix.lat, "lat");
  const lo = nmeaCoordinate(fix.lon, "lon");
  return nmeaSentence(`GPGGA,${nmeaTime(second)},${la.field},${la.hemi},${lo.field},${lo.hemi},1,,,,M,,M,,`);
}

/** $GPRMC at `second`: status A and the position with a fix, status V and empty fields without. Speed, course and date are not modelled and left empty. */
export function rmcSentence(second: number, fix: GpsFix): string {
  if (!fix) return nmeaSentence(`GPRMC,${nmeaTime(second)},V,,,,,,,,,,N`);
  const la = nmeaCoordinate(fix.lat, "lat");
  const lo = nmeaCoordinate(fix.lon, "lon");
  return nmeaSentence(`GPRMC,${nmeaTime(second)},A,${la.field},${la.hemi},${lo.field},${lo.hemi},,,,,,A`);
}

/** A sentence split into its name (GPGGA) and fields, or null when it is not `$…*HH` with a right checksum. */
export function parseNmea(line: string): { name: string; fields: string[] } | null {
  const m = /^\$([^*]+)\*([0-9A-Fa-f]{2})\s*$/.exec(line.trim());
  if (!m || nmeaChecksum(m[1]) !== m[2].toUpperCase()) return null;
  const [name, ...fields] = m[1].split(",");
  return { name, fields };
}

/** Degrees from an NMEA coordinate field and hemisphere letter. */
export function nmeaDegrees(field: string, hemi: string, degreeDigits: 2 | 3): number | null {
  if (!field || !hemi) return null;
  const deg = Number(field.slice(0, degreeDigits));
  const min = Number(field.slice(degreeDigits));
  if (!Number.isFinite(deg) || !Number.isFinite(min)) return null;
  const v = deg + min / 60;
  return hemi === "S" || hemi === "W" ? -v : v;
}

/**
 * The position in a GGA or RMC sentence, in degrees: `{ lat, lon }`, null for a
 * sentence with no fix (quality 0, status V, or empty fields), and undefined
 * for a line that is not a good GGA or RMC.
 */
export function nmeaPosition(line: string): { lat: number; lon: number } | null | undefined {
  const s = parseNmea(line);
  if (!s) return undefined;
  const gga = s.name.endsWith("GGA");
  const rmc = s.name.endsWith("RMC");
  if (!gga && !rmc) return undefined;
  // GGA fields: time, lat, N, lon, E, quality; RMC fields: time, status, lat, N, lon, E.
  const valid = gga ? s.fields[5] !== undefined && s.fields[5] !== "" && s.fields[5] !== "0" : s.fields[1] === "A";
  const at = gga ? 1 : 2;
  const lat = nmeaDegrees(s.fields[at], s.fields[at + 1], 2);
  const lon = nmeaDegrees(s.fields[at + 2], s.fields[at + 3], 3);
  return valid && lat !== null && lon !== null ? { lat, lon } : null;
}

/**
 * The Python lines of `nmea_position(line)`: the checksum and the field
 * arithmetic above, as runnable code. Returns (latitude, longitude) in
 * degrees, None without a fix or when the line is not a good GGA or RMC.
 * Indices are into the body's comma split, where item 0 is the sentence name.
 */
export function nmeaPython(pad: string): string[] {
  return [
    "def nmea_position(line):",
    "    # $GPGGA / $GPRMC: the text between $ and * XORed must equal the two hex digits after the *",
    "    line = line.strip()",
    "    if not line.startswith('$') or '*' not in line:",
    "        return None",
    "    body, _, check = line[1:].partition('*')",
    "    x = 0",
    "    for ch in body:",
    "        x ^= ord(ch)",
    "    if '%02X' % x != check.strip().upper():",
    "        return None",
    "    f = body.split(',')",
    "    if f[0].endswith('GGA'):",
    "        ok, at = len(f) > 6 and f[6] not in ('', '0'), 2",
    "    elif f[0].endswith('RMC'):",
    "        ok, at = len(f) > 2 and f[2] == 'A', 3",
    "    else:",
    "        return None",
    "    if not ok or len(f) < at + 4 or not f[at] or not f[at + 2]:",
    "        return None",
    "    # latitude is ddmm.mmmm, longitude dddmm.mmmm; S and W are negative",
    "    lat = int(f[at][:2]) + float(f[at][2:]) / 60",
    "    lon = int(f[at + 2][:3]) + float(f[at + 2][3:]) / 60",
    "    return (-lat if f[at + 1] == 'S' else lat, -lon if f[at + 3] == 'W' else lon)",
  ].map((l) => (l ? pad + l : l));
}
