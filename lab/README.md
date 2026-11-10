# Vizio Lab

A real Linux shell for the Console panel. On a Raspberry Pi 5 or an RDK board
(X5, X3, X3 Module, S100), the panel finds Vizio Lab on `127.0.0.1:7340` and
swaps its scripted REPL for a terminal: bash as the board's user in a Debian 12
container, with Python 3.11, `gpiozero`, `pyserial`, `RPi.GPIO`, `Hobot.GPIO`,
`smbus2`, `nano`, `vim` and `less`. The parts wired in the diagram answer from
Vizio's device models (the same ones the scripted console uses), so their
readings are simulated, never measured.

What a session gives you:

- **Login**: `pi@<design-slug>` on a Pi 5, `sunrise@ubuntu` on an RDK board.
- **Home**: the pin setup code (Export → Pin setup code) as its file, written
  at the start and after each design change. If you edited it, the new one is
  written beside it as `<name>.new`.
- **GPIO, PWM, I²C**: through the bridge below. `gpiozero` uses the `vizio`
  pin factory (`GPIOZERO_PIN_FACTORY=vizio` is set), `RPi.GPIO`/`Hobot.GPIO`
  take BOARD numbers (and BCM on the Pi 5), `smbus2.SMBus(n)` opens the
  board's bus. `i2cdetect -y <bus>` scans it; `/dev/i2c-<bus>` is a placeholder.
- **UART**: the header UART exists (`/dev/ttyAMA0` on the Pi 5, `/dev/ttyS1`
  on the X5, `/dev/ttyS3` on the X3 and X3 Module, `/dev/ttyS2` on the S100
  with its 40PIN lever on UART2). An LD19 LiDAR wired to its RX streams real
  47-byte LD19 packets at 230400 baud's pace, 300 a second.
- A design edit rebuilds the board and keeps your shell; Restart in the panel
  is a reboot.

### Cameras and power

Every camera and power part in the design is simulated. Frames are a
synthetic test scene (sky, ground, one round object whose size follows the
distance knob, a moving marker on the bottom edge, noise), drawn in Python from
a description the companion sends, so no pixels cross the bridge. Volts are the
catalog's figures (a battery's from a made-up discharge curve against its
charge knob) and amps the power budget's typical load. Nothing is measured.

- `picamera2` (Pi 5): `Picamera2(camera_num)`, `create_preview_configuration`
  (640x480, `XBGR8888`), `create_still_configuration` (full sensor, `BGR888`),
  `create_video_configuration` (1280x720, `XBGR8888`), `configure`, `start`,
  `stop`, `close`, `capture_array(name)`, `capture_image`, `capture_file`,
  `capture_metadata`, `camera_properties`, `global_camera_info()` and
  `Preview.NULL`. Array channel order follows picamera2: `RGB888` is B, G, R
  (OpenCV order), `BGR888` is R, G, B, `XBGR8888` is R, G, B, 255. The
  metadata (`ExposureTime`, `AnalogueGain`, `Lux`, `SensorTimestamp`,
  `FrameDuration`) is made up from the light knob and the frame counter.
  Encoders, outputs and previews are not emulated.
- `pyrealsense2` (a RealSense D457 in the design): `pipeline`, `config`
  with `enable_stream(stream.depth | stream.color, w, h, format.z16 |
  format.bgr8, fps)`, `wait_for_frames()`, `get_depth_frame()`,
  `get_color_frame()`, `get_data()` (numpy), `get_distance(x, y)` (metres; the
  object is at the distance knob) and `context().query_devices()`. Without a
  D457 it raises `RuntimeError("No device connected")`.
- `hobot_vio.libsrcampy` (RDK boards): `Camera().open_cam(pipe_id,
  video_index, fps, width, height)`, `get_img(2, width, height)` (NV12 bytes)
  and `close_cam()`. `Decoder`, `Encoder` and `Display` raise
  `NotImplementedError("not emulated")`.
- Commands: `rpicam-hello --list-cameras` (and `-t`, which says a preview is
  not available), `rpicam-still -o file.png [--width --height --camera]`,
  `rpicam-vid -t <ms> -o file` (one JPEG after another, no container, in real
  time, at most 300 frames), the `libcamera-` names of all three,
  `v4l2-ctl --list-devices`, `vcgencmd pmic_read_adc EXT5V_V` (the volts of
  the 5 V rail in the design) and `BATT_V` (a battery), `vcgencmd
  get_throttled` (always `throttled=0x0`; `measure_volts` and other commands
  are not emulated), and `vizio-power` (the rails table, `--json` for
  scripts). Each says it is simulated in `--help`.
- OpenCV is not installed or shimmed: `pip install opencv-python-headless`
  works, and `cv2.imread` of a frame saved with `rpicam-still` works.
  `cv2.VideoCapture(0)` on `/dev/video0` is not emulated; use `picamera2`.
- The Python modules behind these are `vizio_lab.camera` (`cameras()`,
  `Camera(n).frame()/.rgb()/.depth()/.save(path)`), `vizio_lab.scene` (the
  same formulas as `src/sim/scene.ts`, held to `scene.fixtures.json`) and
  `vizio_lab.power` (`rails()`).

## Start

You need the `docker` command. On a Mac, OrbStack or Docker Desktop provides it (and `docker compose`); no separate Docker install is needed with OrbStack. From this repository:

```
docker compose -f lab/compose.yaml up --build
```

Or, once the image is published:

```
docker run --rm --init -p 127.0.0.1:7340:7340 ghcr.io/henrycooper86/vizio-lab
```

(`--init`, and `init: true` in the compose file, put a small init in front of
the companion to reap the processes a shell leaves behind.) Then open the Console in Vizio (https://vizio.bionicloud.net, or `npm run dev`)
on a Linux board. Safari may refuse a `ws://127.0.0.1` socket from the https
site; use `npm run dev` there.

## Stop

`Ctrl-C` in the terminal that runs it, or `docker compose -f lab/compose.yaml down`
(for the `docker run` form: `docker ps`, then `docker stop <id>`).

What persists: the `docker run --rm` form removes the container when it
stops, so every start has fresh home directories. Compose keeps its container:
after `Ctrl-C` (or a restart of Docker), `up` starts the same container again
with your files in the homes. `docker compose -f lab/compose.yaml down`
removes it, and the next `up` starts fresh.

## What it can reach

Nothing of your computer. No folder is mounted, the port is published on
127.0.0.1 only (other machines on your network can't connect), and the shell
runs as an unprivileged user inside the container, with no-new-privileges
set, so nothing it runs can gain root. Restart ends everything the shell
started. The companion runs as root
inside the container only, to make the device nodes. The container has the
network access Docker gives any container (so `pip install` works).

## Who may connect

Any web page can try to open `ws://127.0.0.1:7340`, so the companion refuses
the connection (HTTP 403) unless the page's `Origin` is one of:

- `https://vizio.bionicloud.net`
- `http://127.0.0.1:5173`, `http://localhost:5173` (`npm run dev`)
- `http://127.0.0.1:4173` (`npm run preview`)

Add more with `VIZIO_LAB_ORIGINS`, comma-separated, e.g.
`docker run --rm --init -p 127.0.0.1:7340:7340 -e VIZIO_LAB_ORIGINS=http://192.168.1.5:5173 ghcr.io/henrycooper86/vizio-lab`.
A connection must then say `hello` with the protocol version first; designs
are checked with the app's own `parseDesign` and capped at 1 MB; at most four
sessions run at once; a session ends 5 s after its page closes. Two sessions
on the same board type share one container, so only the first gets the UART
name (`/dev/ttyAMA0` say); the second's MOTD says it is in use.

Other settings: `VIZIO_LAB_PORT` (default 7340; the page reads `?lab=PORT`),
`VIZIO_LAB_VERSION` (set by the image build).

## How it fits together

```
browser ── WebSocket (src/sim/lab/protocol.ts) ──▶ companion (lab/src, Node 22)
                                                     ├─ SimBoard from the design (src/sim/model.ts)
                                                     ├─ bash in a PTY as pi / sunrise (node-pty)
                                                     ├─ /run/vizio/board-N.sock: the bridge
                                                     └─ the UART: a pty from lab/bin/vizio-tty
container Python (lab/py): vizio_lab, RPi.GPIO, Hobot.GPIO, smbus2, smbus, gpiozero factory, i2cdetect
```

- `lab/src/main.ts`, `server.ts`: the WebSocket server, Origin check, hello.
- `session.ts`: one session (design → board, user, home file, nodes, bridge, shell).
- `boards.ts`: users, hostnames, UART device names (with their sources), I²C buses.
- `pins.ts`: BOARD/BCM numbers → the board's pin ids.
- `bridge.ts`: the bridge ops and the Unix-socket server.
- `ld19Frames.ts`: LD19 packets and their CRC-8.
- `devNodes.ts`, `system.ts`: what touches the container (nodes, users, PTY).

### The bridge

A Unix socket (`VIZIO_BOARD_SOCK` in the shell's environment;
`/run/vizio/board.sock` links to the newest session's), one JSON object per
line. A request is `{"id": n, "op": "...", ...}`; the reply is
`{"id": n, "ok": true, ...}` or
`{"id": n, "ok": false, "error": {"type", "errno", "message"}}`.

| op | request | reply |
| --- | --- | --- |
| `hello` | | `board`, `language`, `pins` (`[{id, number, bcm, name, mode, partners}]`), `i2c` (`[{bus}]`) |
| `gpio.setup` | `pin`, `numbering` (`board`/`bcm`), `mode` (`in`/`out`), `pull` (`up`/`down`/null), `initial`? | |
| `gpio.write` | `pin`, `numbering`, `level` | `echo`? `{pin, bcm, us}` when the write ended an HC-SR04 Trig pulse |
| `gpio.read` | `pin`, `numbering` | `level` |
| `pwm.set` | `pin`, `numbering`, `hz`, `duty` (0..1, null stops) | |
| `i2c.scan` | `bus` | `addresses` |
| `i2c.write` | `bus`, `addr`, `bytes` | |
| `i2c.read` | `bus`, `addr`, `reg` (or null), `n` | `bytes` |

A pin that isn't a header GPIO, or BCM on an RDK board, is a `ValueError`. A
pin nothing is wired to reads its pull (else 0) and drives nothing; an output
reads back its level. A bus the board lacks is
`[Errno 2] No such file or directory: '/dev/i2c-N'`; no device at an address
is `[Errno 121] Remote I/O error`. The RDK documents name the I²C controller
but no `/dev` number, so the lab numbers a controller's bus by the controller
(I2C5 is `/dev/i2c-5`); on a real board `ls /dev/i2c*` tells.

## Tests

```
npm run lab:unit    # the companion's unit tests (no Docker)
npm run lab:build   # the bundle, lab/dist/companion.mjs
npm run lab:test    # builds the image (running lab/py's pytest inside), starts it, and drives sessions over WebSocket
```

## Publishing

`lab/publish.sh` builds amd64 and arm64 and pushes
`ghcr.io/henrycooper86/vizio-lab:<package.json version>` and `:latest`. It is
the owner's step, after `docker login ghcr.io`. The first run makes a buildx
builder named `vizio-lab` (docker-container driver; the default builder of
OrbStack and Docker Desktop can't push a two-platform image). The other
platform is built under emulation, with the image's pytest run included, so
the build takes a while; `docker buildx rm vizio-lab` removes the builder.

## Licences

The image bundles: [ws](https://github.com/websockets/ws) (MIT),
[node-pty](https://github.com/microsoft/node-pty) (MIT),
[gpiozero](https://github.com/gpiozero/gpiozero) (BSD-3-Clause),
[pyserial](https://github.com/pyserial/pyserial) (BSD-3-Clause), Node.js (MIT
and others, its own LICENSE), and Debian 12's packages under their own
licences (`/usr/share/doc/*/copyright` in the image). Vizio's own code is MIT.
