// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { realSystem } from "./system";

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
