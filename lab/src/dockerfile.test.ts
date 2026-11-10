// @vitest-environment node
// The image installs ws and node-pty by exact version; they must be the ones
// the app's package.json pins, which the bundle was built and tested against.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("lab/Dockerfile", () => {
  it("installs node-pty and ws at package.json's versions", () => {
    const dev = (JSON.parse(read("../../package.json")) as { devDependencies: Record<string, string> }).devDependencies;
    const dockerfile = read("../Dockerfile");
    for (const name of ["node-pty", "ws"]) {
      expect(dev[name]).toMatch(/^\d+\.\d+\.\d+$/);
      expect(dockerfile).toContain(`${name}@${dev[name]}`);
    }
  });

  it("pins every Python package it installs from PyPI", () => {
    const dockerfile = read("../Dockerfile");
    const line = dockerfile.match(/^ARG PY_PACKAGES="([^"]+)"$/m)?.[1] ?? "";
    expect(line.split(" ").every((p) => /^[A-Za-z0-9-]+==[\w.]+$/.test(p))).toBe(true);
    expect(dockerfile).toMatch(/pytest==\d/);
  });
});

const FILES = ["Dockerfile", "Dockerfile.pico", "Dockerfile.avr", "Dockerfile.esp32", "Dockerfile.esp32-qemu"];
/** The Dockerfile with `\` continuations joined and comments dropped. */
const instructions = (name: string) =>
  read(`../${name}`)
    .replace(/\\\n/g, " ")
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
const EXACT = /^\d+(\.\d+)+([.\-+\w]*)?$/;

describe.each(FILES)("%s pins what it fetches", (name) => {
  const text = instructions(name);

  it("pip install names exact versions (or the repo's own package path)", () => {
    for (const m of text.matchAll(/pip install ([^\n&|;]+)/g)) {
      const args = m[1].split(/\s+/).filter((a) => a && !a.startsWith("-"));
      for (const a of args) {
        if (a === "$PY_PACKAGES" || a.startsWith("/opt/")) continue;
        expect(a, `${name}: ${a}`).toMatch(/^[A-Za-z0-9._-]+==\d[\w.]*$/);
      }
    }
  });

  it("npm install names exact versions; npm ci installs from the lockfile", () => {
    for (const m of text.matchAll(/npm install ([^\n&|;]+)/g)) {
      const pkgs = m[1].split(/\s+/).filter((a) => a && !a.startsWith("-"));
      expect(pkgs.length).toBeGreaterThan(0);
      for (const p of pkgs) expect(p, `${name}: ${p}`).toMatch(/^(@[\w-]+\/)?[\w.-]+@\d+\.\d+\.\d+$/);
    }
    for (const m of text.matchAll(/npm ci[^\n&|;]*/g)) expect(m[0]).toContain("--ignore-scripts");
  });

  it("arduino-cli, its cores and libraries are at exact versions with the checksums checked", () => {
    const raw = read(`../${name}`);
    const cli = raw.match(/^ARG ARDUINO_CLI_VERSION=(\S+)$/m);
    if (!/arduino-cli/.test(text)) return;
    expect(cli?.[1], `${name}: ARDUINO_CLI_VERSION`).toMatch(EXACT);
    for (const a of ["AMD64", "ARM64"]) expect(raw).toMatch(new RegExp(`^ARG ARDUINO_CLI_SHA256_${a}=[0-9a-f]{64}$`, "m"));
    expect(text).toContain("sha256sum -c");
    for (const m of raw.matchAll(/^ARG ARDUINO_\w*CORE=(\S+)$/gm)) expect(m[1]).toMatch(/^[\w]+:[\w]+@\d+\.\d+\.\d+$/);
    for (const m of text.matchAll(/arduino-cli (?:core|lib) install ([^\n;&]+)/g)) {
      const arg = m[1].replace(/--[\w-]+/g, "").trim();
      expect(arg, `${name}: ${arg}`).toMatch(/^"\$ARDUINO_(\w+)"$|^"\$lib"$/);
    }
    const libs = raw.match(/^ARG ARDUINO_LIBRARIES="([^"]+)"$/m)?.[1];
    if (libs) for (const l of libs.split("|")) expect(l, `${name}: ${l}`).toMatch(/^[\w .+-]+@\d+\.\d+\.\d+$/);
  });

  it("downloads a tarball only with a pinned sha256", () => {
    const raw = read(`../${name}`);
    if (/MICROPYTHON_VERSION/.test(raw)) {
      expect(raw).toMatch(/^ARG MICROPYTHON_VERSION=\d+\.\d+\.\d+$/m);
      expect(raw).toMatch(/^ARG MICROPYTHON_SHA256=[0-9a-f]{64}$/m);
      expect(text).toMatch(/echo "\$\{MICROPYTHON_SHA256\}  mp\.tar\.xz" \| sha256sum -c -/);
    }
    // Any other curl of a versioned archive must be checked in the same instruction.
    for (const line of text.split("\n").filter((l) => /curl .*(\.tar|\.zip)/.test(l))) expect(line, name).toContain("sha256sum -c");
  });

  it("the final image carries the licence notices", () => {
    expect(read(`../${name}`)).toContain("COPY THIRD_PARTY_NOTICES.md LICENSE /usr/share/doc/vizio-lab/");
  });
});

describe("lab/Dockerfile.esp32", () => {
  it("leaves the platform's test folder out of the shipped image", () => {
    const text = instructions("Dockerfile.esp32");
    expect(text).toContain("rm -rf /opt/arduino/user/hardware/vizio/esp32/test");
  });
});

describe("lab/Dockerfile.esp32-qemu", () => {
  const raw = read("../Dockerfile.esp32-qemu");
  const text = instructions("Dockerfile.esp32-qemu");
  const arg = (name: string) => raw.match(new RegExp(`^ARG ${name}=(.+)$`, "m"))?.[1];

  it("carries lab/Dockerfile.esp32's stages verbatim", () => {
    const esp32 = read("../Dockerfile.esp32");
    const from = esp32.indexOf("ARG ARDUINO_CLI_VERSION=");
    const to = esp32.indexOf("# ---- the image");
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    expect(raw).toContain(esp32.slice(from, to));
  });

  it("pins Espressif's QEMU release and checks each architecture's sha256", () => {
    const release = arg("QEMU_RELEASE");
    expect(release).toMatch(/^esp-develop-\d+\.\d+\.\d+-\d{8}$/);
    expect(arg("QEMU_VERSION")).toBe(release!.replace(/^esp-develop-/, "esp_develop_").replace(/-/g, "_"));
    for (const a of ["AMD64", "ARM64"]) expect(arg(`QEMU_SHA256_${a}`)).toMatch(/^[0-9a-f]{64}$/);
    expect(text).toMatch(/curl [^\n]*qemu\/releases\/download\/\$\{QEMU_RELEASE\}[^\n]*sha256sum -c -/);
  });

  it("installs the core from its release's index, pinned by sha256", () => {
    const core = arg("ARDUINO_ESP32_CORE");
    expect(core).toMatch(/^esp32:esp32@\d+\.\d+\.\d+$/);
    const version = core!.split("@")[1];
    expect(arg("ESP32_INDEX_URL")).toBe(`https://github.com/espressif/arduino-esp32/releases/download/${version}/package_esp32_index.json`);
    expect(arg("ESP32_INDEX_SHA256")).toMatch(/^[0-9a-f]{64}$/);
    expect(text).toMatch(/curl -fsSL -o index\.json "\$ESP32_INDEX_URL"; *echo "\$ESP32_INDEX_SHA256  index\.json" \| sha256sum -c -/);
    // arduino-cli sees only the trimmed copy, as a local file.
    expect(text).toContain("ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS=file:///opt/arduino/esp32-index/package_esp32_index.json");
    expect(text).not.toMatch(/--additional-urls/);
  });

  it("is the esp32 family with firmware, gated on both images' tests", () => {
    expect(text).toMatch(/VIZIO_LAB_FAMILY=esp32/);
    expect(text).toMatch(/VIZIO_LAB_FIRMWARE=1/);
    expect(text).toMatch(/^EXPOSE 7340$/m);
    expect(text).toContain("COPY --from=test /esp32-passed");
    expect(text).toContain("COPY --from=firmware-test /firmware-passed");
    expect(text).toContain("rm -rf /opt/arduino/user/hardware/vizio/esp32/test");
  });
});
