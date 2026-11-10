// The real `System` a session uses in the container: the board's user, the
// home files, the bridge socket and the shell in a PTY. Run as root (the
// container's companion), the shell runs as the board's user through
// `setpriv`; run as anyone else (by hand on a Mac), it runs as that user in a
// scratch home, so the companion still starts and a session still answers.

import { execFile } from "node:child_process";
import {
  chownSync, closeSync, constants, existsSync, fchownSync, fstatSync, ftruncateSync, mkdirSync, openSync, readSync,
  readlinkSync, renameSync, rmSync, symlinkSync, writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { IPty, IPtyForkOptions } from "node-pty";
import { spawnAvrWorker } from "./avr/host";
import { serveBridge, serveBridgeTcp } from "./bridge";
import { devLayer, oneOwnerPerUart } from "./devNodes";
import type { Pty, System, UserHome } from "./session";

const run = promisify(execFile);

/** The largest setup file read back for comparison; the real one is a few kB. */
const HOME_FILE_CAP = 1_000_000;

/**
 * Open a file in the user's home as root without trusting what the user put
 * there. One open, with O_NOFOLLOW (a symlink fails) and O_NONBLOCK (a FIFO
 * or device can't stall the event loop), then everything goes through that
 * fd: it must be a plain file with no other hard links and a sane size, so a
 * race between a check and the open can't swap anything in.
 */
function openPlain(path: string, extra: number): number {
  const fd = openSync(path, constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK | extra, 0o644);
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > HOME_FILE_CAP) throw new Error(`${path} is not a plain file`);
    return fd;
  } catch (e) {
    closeSync(fd);
    throw e;
  }
}

function readAll(fd: number): string {
  return readBytes(fd, HOME_FILE_CAP).toString("utf8");
}

/**
 * Read a file through its fd, at most `cap + 1` bytes: the size is never
 * trusted (a file can grow after it was checked), and more than `cap` bytes
 * arriving is a refusal.
 */
export function readBytes(fd: number, cap: number): Buffer {
  const chunks: Buffer[] = [];
  let got = 0;
  while (got <= cap) {
    const buf = Buffer.alloc(Math.min(64 * 1024, cap + 1 - got));
    const n = readSync(fd, buf, 0, buf.length, got);
    if (n === 0) break;
    chunks.push(buf.subarray(0, n));
    got += n;
  }
  if (got > cap) throw new Error(`the file is over ${cap} bytes`);
  return Buffer.concat(chunks);
}

function writeAll(fd: number, content: string, home: UserHome) {
  const buf = Buffer.from(content, "utf8");
  ftruncateSync(fd, 0);
  let put = 0;
  while (put < buf.length) put += writeSync(fd, buf, put, buf.length - put, put);
  if (isRoot()) fchownSync(fd, home.uid, home.gid);
}

const codeOf = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code;

/**
 * Root works inside a folder of the user's home (`~/pico`, `~/sketch/out`)
 * without trusting the folders: the user owns them and could swap one for a
 * symlink to /etc between a check and an open. So each folder is opened with
 * O_NOFOLLOW | O_DIRECTORY from the one before it, and names inside it are
 * reached through /proc/self/fd/<fd>/<name>: the kernel resolves that to the
 * folder the fd holds, whatever the path names now (openat(2) in effect).
 * Where /proc isn't there (a Mac, not root) the joined path is used.
 */
const PROC_FD = process.platform === "linux" && existsSync("/proc/self/fd");
type Dir = { fd: number; path: string };
const inDir = (d: Dir, name: string) => (PROC_FD ? `/proc/self/fd/${d.fd}/${name}` : join(d.path, name));

/** The parts of a path inside the home, refusing anything that climbs out of it. */
export function homeParts(home: string, path: string): string[] {
  const rel = path.startsWith("/") ? (path.startsWith(`${home.replace(/\/+$/, "")}/`) ? path.slice(home.replace(/\/+$/, "").length + 1) : null) : path;
  if (rel === null) throw new Error(`${path} is not in ${home}`);
  const parts = rel.split("/").filter((p) => p !== "" && p !== ".");
  if (!parts.length || parts.some((p) => p === "..")) throw new Error(`${path} is not a file in ${home}`);
  return parts;
}

/** Open the home's folder `parts` (made, and given to the user, when `make` is set and it's missing). */
function openFolder(home: UserHome, parts: string[], make: boolean): Dir {
  let d: Dir = { fd: openSync(home.home, constants.O_RDONLY | constants.O_DIRECTORY), path: home.home };
  try {
    for (const part of parts) {
      const at = inDir(d, part);
      if (make)
        try {
          mkdirSync(at, { mode: 0o755 });
          if (isRoot()) chownSync(at, home.uid, home.gid);
        } catch (e) {
          if (codeOf(e) !== "EEXIST") throw e;
        }
      const fd = openSync(at, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      closeSync(d.fd);
      d = { fd, path: join(d.path, part) };
    }
    return d;
  } catch (e) {
    closeSync(d.fd);
    throw e;
  }
}

const isRoot = () => typeof process.getuid === "function" && process.getuid() === 0;

/** The largest program `avr.load` reads: a 32 KB flash is under 100 KB of Intel HEX. */
export const HEX_FILE_CAP = 512 * 1024;

export type SystemOptions = {
  /** Where bridge sockets live: /run/vizio in the container. */
  runDir: string;
  /** The tty helper, lab/bin/vizio-tty. */
  ttyHelper: string;
  /** node-pty's `spawn`, passed in by main.ts so the tests never load the native addon. */
  spawnPty?: (file: string, args: string[], options: IPtyForkOptions) => IPty;
  log: (msg: string) => void;
};

/** User name → uid, gid and home, from the passwd database. */
async function lookup(user: string): Promise<UserHome | null> {
  try {
    const { stdout } = await run("getent", ["passwd", user]);
    const f = stdout.trim().split(":");
    if (f.length < 7) return null;
    return { user, uid: Number(f[2]), gid: Number(f[3]), home: f[5] };
  } catch {
    return null;
  }
}

export function realSystem(opts: SystemOptions): System {
  const { log } = opts;
  // What the companion last wrote at each path: the setup file is replaced
  // only while it still holds exactly that, so a maker's edits are never lost.
  const wrote = new Map<string, string>();

  /** Write `base` in the open folder `dir`; `path` is its name for the record, `name` what the caller asked for. */
  const writeIn = (dir: Dir, base: string, path: string, name: string, content: string, home: UserHome): string => {
    // A fresh file: made here, so it is the companion's.
    try {
      const fd = openPlain(inDir(dir, base), constants.O_CREAT | constants.O_EXCL);
      try {
        writeAll(fd, content, home);
      } finally {
        closeSync(fd);
      }
      wrote.set(path, content);
      return name;
    } catch (e) {
      if (codeOf(e) !== "EEXIST") throw e;
    }
    // Something is there. Replace it only while it still holds exactly what
    // the companion wrote; a link, a FIFO, a directory or the maker's edits
    // are theirs, and the new setup goes beside it.
    let fd: number | null = null;
    try {
      fd = openPlain(inDir(dir, base), 0);
    } catch {
      fd = null;
    }
    if (fd !== null)
      try {
        let now: string | null;
        try {
          now = readAll(fd);
        } catch {
          now = null; // grew past the cap since it was opened: the maker's
        }
        if (now !== null && (now === content || wrote.get(path) === now)) {
          if (now !== content) writeAll(fd, content, home);
          wrote.set(path, content);
          return name;
        }
      } finally {
        closeSync(fd);
      }
    const beside = openPlain(inDir(dir, `${base}.new`), constants.O_CREAT);
    try {
      writeAll(beside, content, home);
    } finally {
      closeSync(beside);
    }
    return `${name}.new`;
  };

  const serveSocket = async (n: number, bridge: Parameters<typeof serveBridge>[1]) => {
    const path = join(opts.runDir, `board-${n}.sock`);
    const server = await serveBridge(path, bridge, log);
    // The plan's name for the socket points at the newest session's, for a
    // process that didn't inherit VIZIO_BOARD_SOCK.
    const link = join(opts.runDir, "board.sock");
    try {
      rmSync(`${link}.tmp`, { force: true });
      symlinkSync(path, `${link}.tmp`);
      renameSync(`${link}.tmp`, link);
    } catch (e) {
      log(`bridge: could not link ${link}: ${e instanceof Error ? e.message : String(e)}`);
    }
    return {
      path,
      server: {
        async close() {
          await server.close();
          try {
            if (readlinkSync(link) === path) rmSync(link, { force: true });
          } catch {
            // no link, or another session's
          }
        },
      },
    };
  };

  return {
    log,
    dev: oneOwnerPerUart(devLayer({ helper: opts.ttyHelper, log, runDir: opts.runDir })),

    async prepareUser(user) {
      if (!isRoot()) {
        // Not in the container: a scratch home under the temp directory.
        const home = join(tmpdir(), "vizio-lab", user);
        mkdirSync(home, { recursive: true });
        return { user, home, uid: process.getuid?.() ?? 0, gid: process.getgid?.() ?? 0 };
      }
      let found = await lookup(user);
      if (!found) {
        // The image makes `pi` and `sunrise`; this covers an image without them.
        await run("useradd", ["--create-home", "--shell", "/bin/bash", user]);
        found = await lookup(user);
      }
      if (!found) throw new Error(`could not make the user ${user}`);
      if (!existsSync(found.home)) {
        mkdirSync(found.home, { recursive: true, mode: 0o755 });
        chownSync(found.home, found.uid, found.gid);
      }
      return found;
    },

    async writeHomeFile(home, name, content) {
      const path = join(home.home, name);
      const parts = homeParts(home.home, name);
      const base = parts.pop()!;
      const dir = openFolder(home, parts, true);
      try {
        return writeIn(dir, base, path, name, content, home);
      } finally {
        closeSync(dir.fd);
      }
    },

    async readHomeFile(home, path, cap) {
      const parts = homeParts(home.home, path);
      const base = parts.pop()!;
      const dir = openFolder(home, parts, false);
      try {
        const fd = openSync(inDir(dir, base), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const st = fstatSync(fd);
          if (!st.isFile()) throw new Error(`${path} is not a plain file`);
          if (st.nlink !== 1) throw new Error(`${path} has other hard links`);
          if (st.size > cap) throw new Error(`${path} is over ${cap} bytes`);
          return readBytes(fd, cap);
        } finally {
          closeSync(fd);
        }
      } finally {
        closeSync(dir.fd);
      }
    },

    spawnAvr: (onMessage) => spawnAvrWorker(onMessage),

    async serveBridge(n, bridge, extra) {
      const served = await serveSocket(n, bridge);
      if (!extra?.tcp) return served;
      try {
        const tcp = await serveBridgeTcp(bridge, log);
        return {
          ...served,
          tcp: tcp.address,
          server: {
            async close() {
              await Promise.all([served.server.close(), tcp.close()]);
            },
          },
        };
      } catch (e) {
        await served.server.close();
        throw e;
      }
    },

    spawnShell({ home, env, cols, rows, cwd }): Pty {
      // --no-new-privs: nothing the shell runs can gain privileges (no setuid
      // binary works), on top of running as the board's user.
      const [file, args] = isRoot()
        ? ["setpriv", ["--no-new-privs", `--reuid=${home.uid}`, `--regid=${home.gid}`, "--init-groups", "/bin/bash", "-l"]]
        : ["/bin/bash", ["-l"]];
      if (!opts.spawnPty) throw new Error("no PTY here");
      const p = opts.spawnPty(file, args, { name: "xterm-256color", cols, rows, cwd: cwd ?? home.home, env });
      return {
        write: (d) => p.write(d),
        resize: (c, r) => {
          try {
            p.resize(c, r);
          } catch {
            // the shell already ended
          }
        },
        pause: () => p.pause(),
        resume: () => p.resume(),
        kill: () => {
          // A reboot ends everything the shell started, including what was
          // nohup'd or disowned: node-pty makes the shell a session leader,
          // so the whole session goes. Then the PTY itself is let go.
          const done = () => (p as unknown as { destroy?: () => void }).destroy?.();
          if (process.platform === "linux")
            execFile("pkill", ["-KILL", "-s", String(p.pid)], () => done());
          else {
            try {
              process.kill(-p.pid, "SIGKILL"); // macOS pkill has no -s: the shell's process group
            } catch {
              // already gone
            }
            done();
          }
        },
        onData: (cb) => void p.onData(cb),
        onExit: (cb) => void p.onExit((e) => cb(e.exitCode)),
      };
    },
  };
}
