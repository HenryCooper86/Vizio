# Vizio Lab: a real console in a local container

Date: 2026-11-10. Base: main at b567f91.

## Why

The console simulates a board in the page: a scripted Serial Monitor, a small Python evaluator, and real MicroPython in a worker for the Pico 2. It shows what code does, but it is not a system: no files, no `pip`, no editor, no `ls /dev/tty*`. The owner wants the console to be realistic, with OrbStack/Docker doing the system emulation on the maker's own machine, connected locally, so a maker can write and run real code against the sensors and modules wired in the diagram.

## Decisions the owner made (2026-11-10)

- The console gets a realistic mode backed by OrbStack/Docker, running locally as a full system, able to emulate coding against the wired sensors and modules.
- **Linux boards first**: the Raspberry Pi 5 and the RDK X5, X3, X3 Module and S100 (the boards whose language is gpiozero or Hobot.GPIO). Arduino, ESP32 and Pico 2 keep today's console this round.
- **Hosted site plus a local companion**: vizio.bionicloud.net stays as it is; one Docker command starts the companion on the maker's Mac; the Console panel finds it on 127.0.0.1 and switches from scripted to real. The same works from `npm run dev`.
- **A real terminal**: xterm.js attached to a PTY in the container, with the device strip and scene knobs beside it.

## Shape

```
browser (vizio.bionicloud.net or 127.0.0.1:5173)
  ConsolePanel ── WebSocket ws://127.0.0.1:7340 ──▶ companion (Node 22, in the container)
     xterm.js  ◀── term.out / visuals ───────────    ├─ SimBoard (src/sim/model.ts and the device models, bundled)
     knobs     ── scene ─────────────────────────▶    ├─ PTY: bash as the board's user (node-pty)
                                                      ├─ /run/vizio/board.sock: the bridge Python talks to
                                                      └─ /dev/ttyAMA0 (Pi 5) or the RDK's UART: a pty the LD19 frames stream into
container: Debian 12 (bookworm-slim), python3, gpiozero, pyserial, nano, vim-tiny, less, i2cdetect (shim)
  Python: vizio_lab (bridge client), gpiozero pin factory "vizio", RPi.GPIO and Hobot.GPIO shims, smbus2/smbus shims
```

Everything under `lab/`: `Dockerfile`, `compose.yaml`, `README.md`, the companion (`lab/src/`, TypeScript for Node, bundled by Vite's SSR build from `lab/src/main.ts` into `lab/dist/companion.mjs`, reusing `src/sim/model.ts`, the device models, `parseDesign` and `runChecks`), the Python package (`lab/py/vizio_lab/` with its `pyproject.toml` and `tests/`), and the integration test (`lab/test/`). The protocol the browser and the companion share lives in `src/sim/lab/protocol.ts`, the one file both sides import.

## A session

1. The maker opens the Console on a Linux board. `useConsole` opens `ws://127.0.0.1:7340/` (the port is fixed; `VIZIO_LAB_PORT` changes it on both sides, the panel reading `?lab=PORT` from the page URL for a non-default one). Within 6 s it is either connected or not (a refused port fails at once; the deadline only bounds a pending socket, such as Chrome's first local-network check for the site).
2. **Not connected**: the panel shows a one-line status, "Vizio Lab isn't running on this computer", the command to start it with a Copy button, and the scripted REPL below exactly as today. Nothing else changes. It retries every 5 s while the panel is open.
3. **Connected**: `hello` both ways (protocol version; the companion names its image version). The panel sends `design` (the design, its warnings, the board id, the language). The companion validates the design with `parseDesign` (size cap 1 MB), builds the `SimBoard` with `simModel`, writes the device nodes and the home directory, starts bash as the board's user, and answers `ready`. The panel replaces the log and input with the terminal; the device strip and knobs stay above it; the header's switch reads **Lab / Scripted** (remembered under `vizio-maker-v1:console-lab`, default Lab).
4. Typing goes to the PTY (`term.in`); output comes back (`term.out`); resizing the panel sends `term.resize`. Visuals stream (`visuals`, at most 10 Hz, only when changed) and drive `SimLayer` as the worker's do today. Knobs send `scene`.
5. A design edit (debounced 250 ms, as the MicroPython worker does) sends a new `design`: the companion rebuilds the board and the device nodes but **keeps the shell** (killing a maker's editor over a wire drag would be rude); the panel shows a transient "Board updated from the design" status. Pins the code holds that no longer exist read 0 and drive nothing.
6. **Restart** ends the PTY and the board and starts both afresh (a reboot). Switching the board select does the same for the other board. Closing the panel keeps the session; closing the page ends it (the companion ends a session 5 s after its socket closes).

## Inside the container

- **Image**: `debian:bookworm-slim` (the Raspberry Pi OS Bookworm base; Python 3.11, the version the scripted REPL's banner prints), Node 22 for the companion, `python3-pip`, `gpiozero`, `pyserial`, `nano`, `vim-tiny`, `less`, `procps`. Built for the host platform by default (arm64 on the owner's Mac, so `uname -m` prints aarch64 as on a Pi); `lab/publish.sh` builds and pushes a multi-arch image (amd64 + arm64) to `ghcr.io/henrycooper86/vizio-lab` for makers without the repo. The companion runs as root (it makes device nodes); the shell runs as the board's user.
- **Users and names**: Pi 5 sessions log in as `pi` with the hostname the design's slug (`pi@lidar-scanner:~ $`, the Raspberry Pi OS prompt); RDK sessions as `sunrise` with hostname `ubuntu` (D-Robotics' default user and prompt). A short MOTD names the board and the design and says this is Vizio Lab.
- **Home**: the pin setup code as its file (`lidar-scanner-raspberry-pi-5.py`, what Export → Pin setup code gives), written fresh at each session start and after each design update (the maker's other files are kept; the setup file is overwritten only if unchanged since the companion wrote it, else written beside it with a `.new` suffix).
- **GPIO, PWM, I²C: the bridge**. A Unix socket `/run/vizio/board.sock`, newline-delimited JSON requests and replies, one connection per Python process. Operations: `hello`; `pins` (the board's setup pins: physical number, BCM/GPIO number where the board has one, name, partners); `gpio.setup {pin, numbering, mode, pull}`, `gpio.write {pin, numbering, level}`, `gpio.read {pin, numbering}`; `pwm.set {pin, numbering, hz, duty}` (duty 0..1, `null` stops); `i2c.scan {bus}`, `i2c.write {bus, addr, bytes}`, `i2c.read {bus, addr, reg, n}`. `numbering` is `"board"` (the physical header pin, Hobot.GPIO's BOARD mode and RPi.GPIO's) or `"bcm"` (gpiozero's and BCM mode); the companion maps either to the board pin id through `SetupPin.number` and `pinNumber`. A `gpio.write` that pulses an HC-SR04's Trig answers with the Echo pulse it causes (`{echo: {pin, us}}`) so the Python side can raise the echo pin's edges with real timing. A pin nothing is wired to still works: it reads its pull (else 0) and writes nothing, as the scripted shells do. I²C bus numbers follow `i2cBus` (bus 1 on the Pi 5; the RDK's header bus from its def); a device on a bus the design doesn't wire is `OSError [Errno 121] Remote I/O error`, a bus the board lacks `FileNotFoundError`.
- **Python packages** (`lab/py/vizio_lab`): the bridge client; `RPi.GPIO` and `Hobot.GPIO` modules with the RPi.GPIO API the scripted shell already defines (`setmode`, `setup`, `output`, `input`, `PWM`, `cleanup`, `gpio_function`, the constants); `smbus2` and `smbus` modules with `SMBus(bus)` and the byte/block calls; a gpiozero pin factory `vizio` (entry point `gpiozero_pin_factories`, selected by `GPIOZERO_PIN_FACTORY=vizio` in the shell's environment) built on gpiozero's `MockFactory`/`MockPWMPin`, whose pins forward state to the bridge and raise edge callbacks for inputs (a thread polls input pins at 1 kHz and fires `when_changed`; the Trig answer fires the Echo edges on time). `/usr/local/bin/i2cdetect` is a small script that answers `-y <bus>` from `i2c.scan` in i2c-tools' layout, and `/dev/i2c-<bus>` exists as an empty placeholder so `ls /dev/i2c*` shows the bus the setup code's note names.
- **UART**: the companion owns a pty pair per board UART that a device sends into (made by a tiny Python helper, `vizio-tty`, that calls `os.openpty()`, symlinks the slave to the board's device name, and relays the master to its stdin/stdout). The Pi 5's UART0 (GPIO14/15, header pins 8/10) is `/dev/ttyAMA0`; the RDK X5's header UART (pins 8/10) is the device name its UART doc gives (`/dev/ttyS1` on the X5; the implementer confirms each RDK board's name from the def's `UART_DOC` and records it in `lab/src/boards.ts`). An LD19 on the RX pin streams **real LD19 frames** at the real pace: 47-byte packets (header `0x54`, VerLen `0x2C`, speed in °/s, start angle in 0.01°, 12 points of distance mm and intensity, end angle, timestamp ms, CRC-8 over the first 46 bytes with the LD19 manual's table, which is CRC-8 poly 0x4D), 12 points per packet from the model's `uart.records`, 300 packets a second (3600 points at 10 Hz). Bytes the maker writes to the port are read and dropped (the LD19 takes no commands). A UART with nothing simulated on it still exists and stays silent.
- **No analog**: the Linux boards have no ADC, so there is no `analog.read`; a TCRT5000 wired to one works through its DO only, as today.

## The browser side

- `src/sim/lab/protocol.ts`: the message types (`LabIn` browser→companion, `LabOut` companion→browser), the port, the protocol version.
- `src/sim/lab/client.ts`: the WebSocket client (connect with a 6 s deadline, hello, send design, term and scene messages, callbacks for term output, visuals, status; reconnect every 5 s while wanted).
- `src/sim/lab/Terminal.tsx`: xterm.js (`@xterm/xterm`, `@xterm/addon-fit`; exact versions; MIT, added to `THIRD_PARTY_NOTICES.md`), lazy-loaded only once a session is connected, so the hosted site loads nothing of it otherwise. Theme follows the app's (light/dark).
- `useConsole`: `lab` state (`status`: `off` for a non-Linux board or the Scripted choice, `looking`, `connected`, `unavailable`; `version`; `send`), the Lab/Scripted preference, the design re-send on edits, the visuals from the lab replacing the scripted clock's while connected.
- `ConsolePanel`: the status line and command with Copy when unavailable; the terminal when connected; the device strip in both. Text in `src/i18n/console.ts` under `lab.*`, English and Chinese. The panel's "simulated readings" note stays: the readings are still the models'.
- Styles: `.console-terminal`, `.console-lab-status`, the command block; the terminal fills the panel's remaining height.

## Security

- The companion listens on 127.0.0.1 only (compose publishes `127.0.0.1:7340:7340`; the image's default bind is 0.0.0.0 inside the container, which only that mapping reaches).
- **Origin allowlist**: the WebSocket upgrade is refused (403) unless the `Origin` is `https://vizio.bionicloud.net`, `http://127.0.0.1:5173`, `http://localhost:5173`, `http://127.0.0.1:4173` or one listed in `VIZIO_LAB_ORIGINS`. Without this, any web page could open a shell in the container.
- The design is validated with `parseDesign` and capped at 1 MB; at most 4 sessions at once; a session ends 5 s after its socket closes.
- The shell is an unprivileged user in the container with no host mounts; the companion's socket and pty helper run as root inside the container only. `lab/README.md` says what the container can reach (nothing of the host) and how to stop it.
- The browser never runs anything the companion sends; terminal bytes go to xterm.js, which renders them as text.

## Tests

- **Companion (vitest, `// @vitest-environment node`, under `lab/src/*.test.ts`)**: the pin mapping for the Pi 5 (board 10 → GPIO15 → `pin10`) and the RDK X5 (board 8 → `pin8`; BCM through the pinout where the def gives one); the bridge over the Pi 5 LiDAR example and the RDK X5 example designs (a `gpio.read` on an unwired pin, an `i2c.scan` on the Pico-less bus, the Trig/Echo answer on a design with an HC-SR04); the LD19 encoder (47 bytes, header, angles, CRC against hand-computed values and a frame from the manual); the session handler with a fake PTY and socket (design → ready → term echo → design update keeps the shell → restart); the origin check.
- **Python (pytest, run in the image build)**: each shim against a fake bridge server: `Hobot.GPIO` setmode/setup/output/input/PWM, the errors the scripted shell raises; `smbus2` byte and block calls, Errno 121; the gpiozero factory with `LED`, `Button` (edge callbacks), `PWMOutputDevice`, `AngularServo`, `DistanceSensor` (the Echo edges land within 200 µs of the answer).
- **Integration (`lab/test/lab.test.ts`, `npm run lab:test`; CI builds the image for amd64 on the Ubuntu runner and runs it)**: start the container; connect with the right Origin; a wrong Origin is refused; send the Pi 5 LiDAR example; wait for `ready`; type `python3 -c "import serial; s = serial.Serial('/dev/ttyAMA0', 230400); b = s.read(47); print(b[0], b[1], len(b))"` and expect `84 44 47`; send the RDK X5 example and run `python3 -c "import Hobot.GPIO as GPIO; GPIO.setmode(GPIO.BOARD); GPIO.setup(8, GPIO.OUT); GPIO.output(8, 1); print(GPIO.input(8))"`; `ls /dev/tty*` lists the UART; the MOTD names the design.
- **Browser (vitest)**: `useConsole` with a fake WebSocket: unavailable within the deadline shows the command and keeps the scripted shell; connected shows the terminal, sends design on edit (debounced), replays knobs; Scripted choice closes the socket. **Smoke**: the console on the Pi 5 example without a lab shows the status line and command and the scripted REPL still answers.

## Anti-goals (this round)

- Arduino, ESP32 and Pico 2 in the lab (next: `arduino-cli` and an AVR emulator in the same container, the Serial Monitor over the same terminal).
- Cameras (`picamera2`, `/dev/video*`), the bus servo protocol (STS3215 over the adapter), a real `/dev/i2c-*` kernel device, SPI.
- Serving the Vizio app from the container.
- Changing the scripted shells or the MicroPython worker.

## Assumptions (the owner can correct)

- Port **7340**, fixed, 127.0.0.1 only.
- The image name `ghcr.io/henrycooper86/vizio-lab`; publishing is the owner's step (`lab/publish.sh`), like deploying. Until it is published, the panel's command is `docker compose -f lab/compose.yaml up --build` from the repo; once published, `docker run --rm -p 127.0.0.1:7340:7340 ghcr.io/henrycooper86/vizio-lab`. The panel shows the `docker run` form; the README gives both.
- Chrome and Firefox allow a `ws://127.0.0.1` socket from the https page (127.0.0.1 is a potentially trustworthy origin); Safari may not, so the status line's hint mentions `npm run dev` for Safari.
- CI builds the image on the Ubuntu runner (amd64, with `node-pty` compiled there) and runs the Python and integration tests; it does not publish.
