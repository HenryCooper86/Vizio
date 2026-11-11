// The companion's entry point, bundled into lab/dist/companion.mjs. In the
// container it runs as root and listens on 0.0.0.0:7340, which only the
// 127.0.0.1 port mapping reaches (lab/compose.yaml).

import { arch } from "node:process";
import { fileURLToPath } from "node:url";
import { spawn as spawnPty } from "node-pty";
import { LAB_PORT } from "../../src/sim/lab/protocol";
import { allowedOrigins, startServer } from "./server";
import { realSystem } from "./system";

const env = process.env;
const log = (msg: string) => console.log(`[vizio-lab] ${msg}`);
const port = Number(env.VIZIO_LAB_PORT) || LAB_PORT;
const root = typeof process.getuid === "function" && process.getuid() === 0;
const runDir = env.VIZIO_RUN_DIR || (root ? "/run/vizio" : `${env.TMPDIR ?? "/tmp"}/vizio-lab-run`);
const ttyHelper = env.VIZIO_TTY_HELPER || fileURLToPath(new URL("../bin/vizio-tty", import.meta.url));
const version = env.VIZIO_LAB_VERSION || "dev";
const FAMILIES = ["linux", "avr", "esp32", "pico"] as const;
const family = (FAMILIES as readonly string[]).includes(env.VIZIO_LAB_FAMILY ?? "") ? (env.VIZIO_LAB_FAMILY as (typeof FAMILIES)[number]) : "linux";

const server = await startServer({
  // In the container (root) every interface, so `docker run -p 127.0.0.1:…` reaches it;
  // run by hand on a computer, loopback only: a shell is not for the network.
  host: env.VIZIO_LAB_HOST || (root ? "0.0.0.0" : "127.0.0.1"),
  port,
  version,
  arch,
  family,
  // The vizio-lab-esp32-qemu image: real firmware under QEMU beside the native core.
  firmware: family === "esp32" && env.VIZIO_LAB_FIRMWARE === "1",
  origins: allowedOrigins(env.VIZIO_LAB_ORIGINS),
  system: realSystem({ runDir, ttyHelper, log, spawnPty }),
});
log(`Vizio Lab ${version} (${arch}) listening on port ${port}`);
if (!root) log("not running as root: device nodes and the board's user are skipped, the shell runs as this user");

const stop = () => {
  log("stopping");
  void server.close().finally(() => process.exit(0));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
