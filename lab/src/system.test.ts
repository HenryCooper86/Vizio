// @vitest-environment node
import { execFileSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readBytes, realSystem } from "./system";

const hasMkfifo = (() => {
  try {
    execFileSync("sh", ["-c", "command -v mkfifo"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("the setup file in the home", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const setup = () => {
    dir = mkdtempSync(join(tmpdir(), "vizio-home-"));
    const sys = realSystem({ runDir: dir, ttyHelper: "/nonexistent", log: () => {} });
    const home = { user: "pi", home: dir, uid: process.getuid!(), gid: process.getgid!() };
    return {
      write: (content: string) => sys.writeHomeFile(home, "setup.py", content),
      at: (n: string) => readFileSync(join(dir, n), "utf8"),
    };
  };

  it("is written, then replaced while unchanged, and written beside it once the maker edits it", async () => {
    const { write, at } = setup();
    expect(await write("one")).toBe("setup.py");
    expect(await write("two")).toBe("setup.py");
    expect(at("setup.py")).toBe("two");
    writeFileSync(join(dir, "setup.py"), "mine");
    expect(await write("three")).toBe("setup.py.new");
    expect(at("setup.py")).toBe("mine");
    expect(at("setup.py.new")).toBe("three");
  });

  it("a file the companion never wrote is the maker's", async () => {
    const { write, at } = setup();
    writeFileSync(join(dir, "setup.py"), "mine");
    expect(await write("new")).toBe("setup.py.new");
    expect(at("setup.py")).toBe("mine");
  });

  it("never writes through a symlink planted in the home, nor reads one to a device", async () => {
    const { write } = setup();
    const outside = join(dir, "outside.txt");
    writeFileSync(outside, "keep");
    symlinkSync("/dev/zero", join(dir, "setup.py"));
    expect(await write("x")).toBe("setup.py.new");
    rmSync(join(dir, "setup.py.new"));
    symlinkSync(outside, join(dir, "setup.py.new"));
    await expect(write("y")).rejects.toThrow();
    expect(readFileSync(outside, "utf8")).toBe("keep");
  });

  it("a directory in the way is the maker's too", async () => {
    const { write, at } = setup();
    mkdirSync(join(dir, "setup.py"));
    expect(await write("x")).toBe("setup.py.new");
    expect(at("setup.py.new")).toBe("x");
  });

  it.skipIf(!hasMkfifo)("a FIFO never blocks the companion", async () => {
    const { write } = setup();
    mkdirSync(join(dir, "setup.py"));
    execFileSync("mkfifo", [join(dir, "setup.py.new")]);
    await expect(write("x")).rejects.toThrow(/not a plain file/);
    rmSync(join(dir, "setup.py"), { recursive: true });
    execFileSync("mkfifo", [join(dir, "setup.py")]);
    rmSync(join(dir, "setup.py.new"));
    expect(await write("y")).toBe("setup.py.new");
  }, 5000);
});

describe("workspace files and programs in the home", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const setup = () => {
    dir = mkdtempSync(join(tmpdir(), "vizio-ws-"));
    const sys = realSystem({ runDir: join(dir, "run"), ttyHelper: "/nonexistent", log: () => {} });
    const homeDir = join(dir, "home");
    mkdirSync(homeDir);
    const home = { user: "maker", home: homeDir, uid: process.getuid!(), gid: process.getgid!() };
    return { sys, home, homeDir };
  };

  it("a workspace file is written in its folder, made when missing", async () => {
    const { sys, home, homeDir } = setup();
    expect(await sys.writeHomeFile(home, "pico/main.py", "print(1)")).toBe("pico/main.py");
    expect(readFileSync(join(homeDir, "pico", "main.py"), "utf8")).toBe("print(1)");
    expect(await sys.writeHomeFile(home, "pico/main.py", "print(2)")).toBe("pico/main.py");
    expect(readFileSync(join(homeDir, "pico", "main.py"), "utf8")).toBe("print(2)");
  });

  it("refuses a workspace folder that is a symlink, and a name that climbs out", async () => {
    const { sys, home, homeDir } = setup();
    mkdirSync(join(dir, "elsewhere"));
    symlinkSync(join(dir, "elsewhere"), join(homeDir, "pico"));
    await expect(sys.writeHomeFile(home, "pico/main.py", "x")).rejects.toThrow();
    expect(() => readFileSync(join(dir, "elsewhere", "main.py"))).toThrow();
    await expect(sys.writeHomeFile(home, "../escape.py", "x")).rejects.toThrow(/not a file in/);
  });

  it("reads a program inside the home only: no symlink on the way, a plain file, under the cap", async () => {
    const { sys, home, homeDir } = setup();
    mkdirSync(join(homeDir, "sketch", "out"), { recursive: true });
    writeFileSync(join(homeDir, "sketch", "out", "sketch.ino.hex"), ":00000001FF\n");
    expect((await sys.readHomeFile!(home, join(homeDir, "sketch/out/sketch.ino.hex"), 1000)).toString()).toBe(":00000001FF\n");
    expect((await sys.readHomeFile!(home, "sketch/out/sketch.ino.hex", 1000)).length).toBe(12);
    await expect(sys.readHomeFile!(home, "sketch/out/sketch.ino.hex", 5)).rejects.toThrow(/over 5 bytes/);
    await expect(sys.readHomeFile!(home, "/etc/passwd", 1e6)).rejects.toThrow(/is not in/);
    await expect(sys.readHomeFile!(home, "sketch/../../x", 1e6)).rejects.toThrow(/not a file in/);
    writeFileSync(join(dir, "secret"), "s");
    symlinkSync(join(dir, "secret"), join(homeDir, "link.hex"));
    await expect(sys.readHomeFile!(home, "link.hex", 1e6)).rejects.toThrow();
    symlinkSync(dir, join(homeDir, "up"));
    await expect(sys.readHomeFile!(home, "up/secret", 1e6)).rejects.toThrow();
    await expect(sys.readHomeFile!(home, "sketch", 1e6)).rejects.toThrow();
  });
});

describe("the device layer's placeholders and battery files", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("/dev/videoN placeholders come and go; the battery's files are the power-supply class's, in µV and %", async () => {
    dir = mkdtempSync(join(tmpdir(), "vizio-dev-"));
    const { devLayer } = await import("./devNodes");
    const dev = devLayer({ helper: "/nonexistent", log: () => {}, runDir: join(dir, "run"), devDir: dir });
    const release = dev.video!(2);
    expect(readFileSync(join(dir, "video1"), "utf8")).toBe("");
    release();
    expect(() => readFileSync(join(dir, "video0"))).toThrow();
    const root = dev.battery!(3, { volts: 7.42, charge: 49.6, discharging: true })!;
    expect(root).toBe(join(dir, "run", "session-3", "power_supply"));
    const at = (n: string) => readFileSync(join(root, "vizio-battery", n), "utf8");
    expect([at("voltage_now"), at("capacity"), at("status"), at("type")]).toEqual(["7420000\n", "50\n", "Discharging\n", "Battery\n"]);
    expect(dev.battery!(3, null)).toBe(root);
    expect(() => at("capacity")).toThrow();
  });
});

describe("readBytes", () => {
  it("reads at most cap + 1 bytes and refuses more, whatever the size said", () => {
    const d = mkdtempSync(join(tmpdir(), "vizio-rb-"));
    try {
      const f = join(d, "f");
      writeFileSync(f, "x".repeat(100));
      const fd = openSync(f, "r");
      expect(readBytes(fd, 100).length).toBe(100);
      expect(() => readBytes(fd, 99)).toThrow(/over 99 bytes/);
      closeSync(fd);
      // A source that never ends is stopped at the cap.
      const zero = openSync("/dev/zero", "r");
      expect(() => readBytes(zero, 200_000)).toThrow(/over 200000 bytes/);
      closeSync(zero);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
});
