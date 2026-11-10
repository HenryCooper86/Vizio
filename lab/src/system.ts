// The real `System` a session uses in the container: the board's user, the
// home file, the bridge socket and the shell in a PTY. Run as root (the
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
import { serveBridge } from "./bridge";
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
  const size = fstatSync(fd).size;
  const buf = Buffer.alloc(size);
  let got = 0;
  while (got < size) {
    const n = readSync(fd, buf, got, size - got, got);
    if (n === 0) break;
    got += n;
  }
  return buf.subarray(0, got).toString("utf8");
}

function writeAll(fd: number, content: string, home: UserHome) {
  const buf = Buffer.from(content, "utf8");
  ftruncateSync(fd, 0);
  let put = 0;
  while (put < buf.length) put += writeSync(fd, buf, put, buf.length - put, put);
  if (isRoot()) fchownSync(fd, home.uid, home.gid);
}

const codeOf = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code;

const isRoot = () => typeof process.getuid === "function" && process.getuid() === 0;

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

  return {
    log,
    dev: oneOwnerPerUart(devLayer({ helper: opts.ttyHelper, log })),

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
      // A fresh file: made here, so it is the companion's.
      try {
        const fd = openPlain(path, constants.O_CREAT | constants.O_EXCL);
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
        fd = openPlain(path, 0);
      } catch {
        fd = null;
      }
      if (fd !== null)
        try {
          const now = readAll(fd);
          if (now === content || wrote.get(path) === now) {
            if (now !== content) writeAll(fd, content, home);
            wrote.set(path, content);
            return name;
          }
        } finally {
          closeSync(fd);
        }
      const beside = openPlain(`${path}.new`, constants.O_CREAT);
      try {
        writeAll(beside, content, home);
      } finally {
        closeSync(beside);
      }
      return `${name}.new`;
    },

    async serveBridge(n, bridge) {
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
    },

    spawnShell({ home, env, cols, rows }): Pty {
      // --no-new-privs: nothing the shell runs can gain privileges (no setuid
      // binary works), on top of running as the board's user.
      const [file, args] = isRoot()
        ? ["setpriv", ["--no-new-privs", `--reuid=${home.uid}`, `--regid=${home.gid}`, "--init-groups", "/bin/bash", "-l"]]
        : ["/bin/bash", ["-l"]];
      if (!opts.spawnPty) throw new Error("no PTY here");
      const p = opts.spawnPty(file, args, { name: "xterm-256color", cols, rows, cwd: home.home, env });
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
