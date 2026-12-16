# Vizio Lab

A real Linux shell for the Console panel. On a Raspberry Pi 5, a Raspberry Pi 4
or an RDK board (X5, X3, X3 Module, S100), the panel finds Vizio Lab on `127.0.0.1:7340` and
swaps its scripted REPL for a terminal: bash as the board's user in a Debian 12
container, with Python 3.11, `gpiozero`, `pyserial`, `RPi.GPIO`, `Hobot.GPIO`,
`smbus2`, `nano`, `vim` and `less`. The parts wired in the diagram answer from
Vizio's device models (the same ones the scripted console uses), so their
readings are simulated, never measured.

What a session gives you:

- **Login**: `pi@<design-slug>` on a Pi 5 or a Pi 4, `sunrise@ubuntu` on an RDK board.
- **Home**: the pin setup code (Export → Pin setup code) as its file, written
  at the start and after each design change. If you edited it, the new one is
  written beside it as `<name>.new`.
- **GPIO, PWM, I²C**: through the bridge below. `gpiozero` uses the `vizio`
  pin factory (`GPIOZERO_PIN_FACTORY=vizio` is set), `RPi.GPIO`/`Hobot.GPIO`
  take BOARD numbers (and BCM on the Pi boards; `RPi.GPIO.RPI_INFO` names the
  board, a Pi 5 or a Pi 4 Model B), `smbus2.SMBus(n)` opens the
  board's bus (`i2c_rdwr` with `i2c_msg` too). `i2cdetect -y <bus>` scans it; `/dev/i2c-<bus>` is a placeholder.
- **SPI**: `spidev.SpiDev().open(0, 0)` or `open(0, 1)` on the Pi 5 and Pi 4 is SPI0
  (SCLK GPIO11, MOSI GPIO10, CE0 GPIO8 or CE1 GPIO7), driving the chip enable
  low around each transfer as the kernel driver does; the colour screens and the
  Arducam answer there, and a WS2812B strip on MOSI (read by timing from `max_speed_hz`).
  Only mode 0, MSB first, `bits_per_word` 8 sends bytes. The RDK boards' documents give no `/dev/spidevB.D` number
  for their SPI header pins, so `open()` there says the device isn't there.
- **UART**: the header UART exists (`/dev/ttyAMA0` on the Pi 5 and on the Pi 4,
  which is that board after `dtoverlay=disable-bt`, as its pin setup code says;
  UART3, 4 and 5 with a wire on GPIO4/5, 8/9 or 12/13 are `/dev/ttyAMA3`–`5`
  there; `/dev/ttyS1`
  on the X5, `/dev/ttyS3` on the X3 and X3 Module, `/dev/ttyS2` on the S100
  with its 40PIN lever on UART2). On the Pi 5, each of UART2, 3 and 4 with a
  wire on one of its pins (GPIO4/5, 8/9, 12/13) is there too, as
  `/dev/ttyAMA2`, `3` and `4`. An LD19 LiDAR wired to its RX streams real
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

That is the `latest` image, which Docker takes from its cache once pulled:
`docker pull` it again for a newer one. The Console in Vizio shows the same
line with the current version's tag (`…/vizio-lab:1.0.4`), which always
starts the current image, and says so when the Lab it is connected to is an
older one.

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
| `spi.transfer` | `sck`, `mosi`, `numbering`?, `bytes` (up to 8192), `read`? | `bytes`, what the devices on those pins clock back (zeros when none answers, the first answer from a part whose CS is low); nothing with `read: false`. Mode 0, MSB first; CS and DC are GPIO the code drives first (R209). `quiet` with the bytes when no part answered; a write that carries `quiet: true` (bytes the code already read as 0) is an error if a part answers it (R210). With `hz` (the port's clock rate, which `spidev` sends from `max_speed_hz`) the bytes on MOSI also reach a WS2812B strip's DIN, read by timing |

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

`lab/publish.sh` builds amd64 and arm64 and pushes each family's image, tagged
`<package.json version>` and `:latest`: `ghcr.io/henrycooper86/vizio-lab`
(Linux boards, `lab/Dockerfile`), `vizio-lab-avr` (`lab/Dockerfile.avr`),
`vizio-lab-esp32` (`lab/Dockerfile.esp32`), `vizio-lab-esp32-qemu`
(`lab/Dockerfile.esp32-qemu`) and `vizio-lab-pico` (`lab/Dockerfile.pico`).
With no arguments it publishes all five;
`./lab/publish.sh avr esp32` publishes just those. It is the owner's step,
after `docker login ghcr.io`. The first run makes a buildx builder named
`vizio-lab` (docker-container driver; the default builder of OrbStack and
Docker Desktop can't push a two-platform image). The other platform is built
under emulation, with each image's own tests run inside the build (the Linux
and Pico images' pytest, the ESP32 image's `lab/esp32/test/run.sh`, the
firmware image's QEMU boot of both chips), so the build takes a while; `docker buildx rm vizio-lab` removes the builder.

## Licences

The image bundles: [ws](https://github.com/websockets/ws) (MIT),
[node-pty](https://github.com/microsoft/node-pty) (MIT),
[gpiozero](https://github.com/gpiozero/gpiozero) (BSD-3-Clause),
[pyserial](https://github.com/pyserial/pyserial) (BSD-3-Clause), Node.js (MIT
and others, its own LICENSE), and Debian 12's packages under their own
licences (`/usr/share/doc/*/copyright` in the image). Vizio's own code is MIT.
The AVR and ESP32 images carry more (the toolchains and libraries named in
"Licences of the AVR image", "Licences of the ESP32 image" and "Licences of
the ESP32 firmware image" below); the
repository's `THIRD_PARTY_NOTICES.md` lists them all with their sources. Every
image carries that file and Vizio's `LICENSE` in `/usr/share/doc/vizio-lab/`.

## Boards in the lab: one image per family

Each board family is its own image, on its own port (127.0.0.1 only; inside,
every container listens on 7340). The Console panel connects to the board's
family port, and a companion that runs another family answers `wrong-family`
naming the image that does, so the panel can say which one to start.

| Family | Boards | Image | Port | Shell |
| --- | --- | --- | --- | --- |
| linux | Pi 5, Pi 4, RDK X5/X3/X3 Module/S100 | `ghcr.io/henrycooper86/vizio-lab` | 7340 | `pi@<design>`, `sunrise@ubuntu` |
| avr | Uno R3, Nano, Mega 2560 | `ghcr.io/henrycooper86/vizio-lab-avr` | 7341 | `maker@uno`, `maker@nano`, `maker@mega` in `~/sketch` |
| esp32 | ESP32 DevKitC, ESP32-S3, ESP32-C3 | `ghcr.io/henrycooper86/vizio-lab-esp32` | 7342 | `maker@esp32`, `maker@esp32-s3`, `maker@esp32-c3` in `~/sketch` |
| esp32 + real firmware | ESP32 DevKitC, ESP32-S3 | `ghcr.io/henrycooper86/vizio-lab-esp32-qemu` | 7342 | as esp32, plus `vizio firmware` |
| pico | Pico 2, Pico W | `ghcr.io/henrycooper86/vizio-lab-pico` | 7343 | `maker@pico2`, `maker@picow` in `~/pico` |

Every microcontroller session is bash in a workspace whose first file is the
pin setup code (Export → Pin setup code), with a `vizio` command (`vizio help`
lists its verbs). A design edit rebuilds the board and keeps the shell;
Restart is a reboot that ends everything the shell started.

### Pico 2 and Pico W

Start: `docker run --rm --init -p 127.0.0.1:7343:7340 ghcr.io/henrycooper86/vizio-lab-pico`
(or `docker build -f lab/Dockerfile.pico -t vizio-lab-pico .` from this repository).

What's real: MicroPython itself, the unix port of v1.29.0 built from source,
with `mpy-cross`. Your code, the REPL, raw REPL and paste mode are
MicroPython's own. `machine` is Vizio's module (`lab/mpy/machine.py`) over
the bridge: `Pin` (with `Pin("LED")`, GP25, and `irq` by polling at 1 kHz),
`PWM`, `I2C` (0 and 1, on the pins the code picks), `SPI` and `SoftSPI`
(SPI(0) defaults to SCK GP18, MOSI GP19, SPI(1) to GP10 and GP11; mode 0, MSB first, `bits` ignored, R209), `ADC` (GP26–28),
`UART` (to a serial device wired to its pins), `time_pulse_us`, `Timer`,
`unique_id`, `freq`, `reset`/`soft_reset`.

- `~/pico/main.py` is the pin setup code. `~/pico/console.py` is the program
  the page's Program editor starts with in real MicroPython (the setup code
  plus an example loop for the wired parts, from `exampleProgram`);
  `vizio run console` runs it.
- `vizio run [FILE]` runs `boot.py`, then `main.py` (or FILE), then the REPL.
  Ctrl-D at the REPL reboots, as a Pico does, and a second Ctrl-D within 2 s
  leaves for the shell.
- `vizio repl` is the bare REPL. `vizio build` checks every `.py` with `mpy-cross`.
- The bridge is reached over TCP inside the container (`VIZIO_BOARD_TCP`):
  the unix port's `socket` has no Unix sockets.
- The pins a run left driven, for the next run to float, are recorded in
  `$VIZIO_PICO_PINS` (the session sets it to `~/.vizio/pins`; without it
  `$HOME/.vizio/pins`).

What isn't: an RP2350. Code runs on the computer's CPU, so `_thread` is the
host's, floats are doubles and timing is the host's. There is no
`machine.WDT`, no PIO (`rp2` says so) and no USB. GP29's VSYS/3 reading isn't
modelled (rulings R130).

**Pico W** (rulings R177): the same image and module. `Pin("LED")` is the LED
on its wireless chip (it prints as `Pin(EXT_GPIO0, …)`), which no GP number
reaches: `Pin(25)` is a `ValueError`, since GP23, 24, 25 and 29 are the
wireless chip's. `machine.freq()` is the RP2040's 125 MHz. There is no Wi-Fi
or Bluetooth: the unix port has no `network` or `bluetooth` module, so
`import network` is an `ImportError`. The on-board LED of either Pico shows in
the panel's Pins list and on the bench.

### Uno R3, Nano and Mega 2560

Start: `docker run --rm --init -p 127.0.0.1:7341:7340 ghcr.io/henrycooper86/vizio-lab-avr`
(or `docker build -f lab/Dockerfile.avr -t vizio-lab-avr .`). The image is
about 300 MB larger than the Pico's: arduino-cli 1.5.1, the `arduino:avr`
1.8.8 core (avr-gcc 7.3.0) and these libraries, baked in at exact versions so a
build needs no network: Servo 1.3.0 and Stepper 1.1.3 (Arduino's own, which
arduino-cli installs as libraries rather than with the core), Adafruit SSD1306 2.5.17, Adafruit GFX Library 1.13.0,
Adafruit BusIO 1.17.4, MPU6050 1.4.5 (Electronic Cats), SCServo 1.0.2
(Feetech's `SMS_STS`), and the core's Wire, SoftwareSerial,
SPI and EEPROM. `arduino-cli lib install` puts more in `~/Arduino` (it needs
the network). NewPing isn't baked in: its licence lets you use it as-is but
doesn't let others redistribute it, so `arduino-cli lib install NewPing@1.9.7`
fetches it for you.

What's real: your sketch, compiled by the real toolchain, and its `.hex`
running on avr8js, an ATmega328P emulator (CPU, timers, ports, USART, TWI,
ADC, SPI, EEPROM, watchdog), with the diagram's parts answering on the AVR's
own cycle clock. A sonar echo, an I²C read, an SPI byte or an ADC conversion lands on the
cycle it would on the chip. The SPI port reaches the parts on D13/D11 (D52/D51 on
the Mega) in mode 0, MSB first (R209).

- `~/sketch/sketch.ino` is the pin setup code. `~/console/console.ino` is the
  scripted console's sketch: `vizio run console` runs it for real. It has a
  folder of its own because arduino-cli builds every `.ino` in a folder as
  one program.
- `vizio build [SKETCH]` runs `arduino-cli compile --fqbn arduino:avr:uno`
  (or `arduino:avr:nano`, `arduino:avr:mega`) with output in `SKETCH/out`.
- `vizio run [SKETCH]` builds when a source is newer than the `.hex`, loads
  it (`avr.load`) and attaches Serial to the terminal. Each line you type goes
  to the sketch with a newline, as the Arduino IDE's Serial Monitor sends it.
  After a moment it says how fast the emulator runs against real time.
  Ctrl-C stops the sketch.
- `vizio monitor` attaches to a running sketch (Ctrl-C leaves it running),
  `vizio stop` stops it, `vizio status` says whether one runs and how fast,
  `vizio upload` starts one without the monitor.
- `arduino-cli upload -p /dev/ttyACM0 --fqbn arduino:avr:uno ~/sketch` works
  too: a `platform.local.txt` in the core sends the upload to the emulator.
- A serial device (an HC-05, the bus servo adapter) on D0/D1 shares `Serial`
  with the terminal: what the sketch prints reaches both, and what the device
  sends arrives in `Serial` beside what you type, as long as `Serial.begin`'s
  baud is the device's (within 3 %); at another baud the bytes are lost, as
  on the bench. On any other pins it is `SoftwareSerial`: the sketch's bits
  are read off its TX pin at the device's baud, and the device's bytes are
  sent onto its RX pin as bits, on the AVR's own clock. `SoftwareSerial`
  tops out at 115 200 baud on a 16 MHz board, so the bus servo adapter's
  1 000 000 can't run on it (a real Uno can't either): the terminal says so
  once and nothing reaches the adapter. Put it on D0/D1 (rulings R136).

**Mega 2560** (rulings R177): the sketch runs on an emulated ATmega2560.
avr8js ships peripheral descriptions for the ATmega328P only, so the Mega's
are this project's (`lab/src/avr/chips.ts`, from avr-libc's `iomxx0_1.h` and
the datasheet): eleven ports, INT0–INT7, the pin change groups, six timers
(PWM on D2–D13 and D44–D46), four USARTs, the TWI on D20/D21, sixteen ADC
channels, 256 KB of flash, 8 KB of SRAM and 4 KB of EEPROM; the pin map is the
Arduino core's `variants/mega`. A serial device on the pins of `Serial1`
(RX D19, TX D18), `Serial2` (D17, D16) or `Serial3` (D15, D14) has that port to
itself; on any other pins it is `SoftwareSerial`, as on the Uno. Not emulated
on it, beyond the list below: the ADC's differential inputs, the analog
comparator and external memory.

What isn't emulated: the bootloader and avrdude (avr8js has no SPM), the
USB bridge's auto-reset, fuses, sleep (a no-op), input capture (ICP1), clock
stretching, voltages and currents (the checks cover those). Below 1× real time (a slow computer) `millis()` stays consistent;
the sketch is just slower than the wall clock (rulings R131, R132).

### ESP32 DevKitC, ESP32-S3 and ESP32-C3

Start: `docker run --rm --init -p 127.0.0.1:7342:7340 ghcr.io/henrycooper86/vizio-lab-esp32`
(or `docker build -f lab/Dockerfile.esp32 -t vizio-lab-esp32 .`). The image is
about 760 MB on disk (the AVR image's is 710 MB): Debian's gcc 12 and g++, arduino-cli 1.5.1, Vizio's native core
(`lab/esp32`, the arduino-cli platform `vizio:esp32` with the boards
`devkitc`, `s3devkitc1` and `c3devkitm1`) and these libraries, baked in at exact versions so
a build needs no network: Adafruit SSD1306 2.5.17, Adafruit GFX Library 1.13.0,
Adafruit BusIO 1.17.4, MPU6050 1.4.5 (Electronic Cats), ESP32Servo 3.2.1 and
SCServo 1.0.2 (Feetech's `SMS_STS`), all checked to compile against the core,
plus the core's own Wire, SPI, WiFi, Preferences and FreeRTOS shims.
`arduino-cli lib install` puts more in `/opt/arduino/user/libraries` (it needs
the network). NewPing isn't baked in, for the AVR image's reason (its licence
doesn't let others redistribute it): `arduino-cli lib install NewPing@1.9.7`
fetches it, and it builds.

What's real: your sketch, compiled by arduino-cli with the image's gcc against
Vizio's Arduino API, so the language, the libraries and the build errors are a
maker's own. `digitalRead/Write`, `attachInterrupt`, `analogRead`,
`ledcAttach`/`ledcWrite`/`analogWrite`, `Wire` (both controllers, any GPIO),
`Serial1`/`Serial2` to a serial device wired to their pins, `pulseIn`,
`millis`/`delay`, FreeRTOS tasks on threads, `Preferences` and `ESP.*` talk to
the diagram's parts over the board bridge, the way the Pico and Linux images
do. The pins are numbered by GPIO, and an input-only pin (GPIO34-39) refuses
to be an output.

- `~/sketch/sketch.ino` is the pin setup code. `~/console/console.ino` is the
  scripted console's sketch: `vizio run console` runs it for real. It has a
  folder of its own because arduino-cli builds every `.ino` in a folder as
  one program.
- `vizio build [SKETCH]` runs `arduino-cli compile --fqbn vizio:esp32:devkitc`
  (or `vizio:esp32:s3devkitc1`, `vizio:esp32:c3devkitm1`, chosen by the board)
  with output in `SKETCH/out`.
- The **ESP32-C3-DevKitM-1** (rulings R177) has its chip's own shape: GPIO0–21,
  `Wire` on GPIO8/9, `A0`–`A4` on GPIO0–4, one core at 160 MHz, six LEDC
  channels of 14 bits. It has two UARTs and one I²C controller, so there is no
  `Serial2` and no `Wire1`: a sketch that names either doesn't compile, as on
  Espressif's core. `LED_BUILTIN` is GPIO8 as a plain pin (the board's RGB LED
  needs RMT).
- `vizio run [SKETCH]` builds when a source is newer than the program, then
  runs it in the foreground on the terminal: Serial is the terminal (lines you
  type reach `Serial`), and Ctrl-C stops it and releases its pins.
- `arduino-cli upload` only says there is nothing to flash.

What isn't: **real ESP32 firmware.** The sketch becomes a Linux program that
runs on the computer's CPU, so timing, speed, memory and the Xtensa/RISC-V
instruction sets are the computer's, not the chip's. There is no Wi-Fi or
Bluetooth (`WiFi.status()` is `WL_NO_SHIELD`; `BluetoothSerial`, `esp_now`,
`esp_camera` are refused), and no ESP-IDF drivers: a sketch that includes
`driver/rmt.h`, `esp_wifi.h` and the like fails the build with "not emulated by
Vizio Lab" and the peripheral's name. `SPI` reaches the diagram's SPI parts
(the colour screens and the Arducam) through the bridge, on the pins given to
`SPI.begin` or the board's default SPI pins (the global `SPI` is VSPI on the ESP32, FSPI on the S3 and C3, as in arduino-esp32 3.3.0); only mode 0, MSB first, reaches
them, and writes that need no answer are sent in batches, in the sketch's order
with its pin writes, and sent after 20 ms at the latest (R209). Once a transfer
comes back `quiet` (no part on those pins answered), `SPI.transfer()` reads 0 at
once and its bytes join the batch until the next pin write or other bridge call,
so a screen filled a byte at a time costs a few requests (R210). A library that writes the GPIO registers itself
compiles, but its writes don't reach the pins; NeoPixel/WS2812 libraries use the
RMT and stop the build. Why stock QEMU wasn't used is in rulings R134.

### Real firmware under QEMU (ESP32 and ESP32-S3)

Not for the ESP32-C3: it is a RISC-V chip and this image carries Espressif's
Xtensa QEMU and toolchains only. `vizio firmware` says so on a C3.

Start: `docker run --rm --init -p 127.0.0.1:7342:7340 ghcr.io/henrycooper86/vizio-lab-esp32-qemu`
(or `docker compose -f lab/compose.yaml --profile esp32-qemu up --build`, or
`docker build -f lab/Dockerfile.esp32-qemu -t vizio-lab-esp32-qemu .`). It is
the ESP32 image above (same family, same port: run one or the other) with two
things added, so it is much bigger: about 2.1 GB on disk against 760 MB.

- Espressif's [arduino-esp32](https://github.com/espressif/arduino-esp32) core
  3.3.12 (`esp32:esp32`, ESP-IDF 5.5.5 inside), installed from the index file
  its release publishes (pinned by sha256) with only what an ESP32 or ESP32-S3
  build needs: the Xtensa toolchain (GCC 14.2.0, `esp-x32` 2601), esptool
  5.3.1 and the two chips' ESP-IDF libraries. The RISC-V toolchain, the
  debuggers, openocd and the other chips' libraries are never downloaded
  (about 1.2 GB), and the toolchain's unused picolibc and ESP32-S2 parts
  (half a gigabyte unpacked) are deleted. The core and a
  blink for both boards are compiled once into the build cache, so a first
  build takes seconds.
- Espressif's [QEMU](https://github.com/espressif/qemu) `esp-develop-9.2.2-20261109`
  (`qemu-system-xtensa`, 18 MB stripped, with the ESP32 and ESP32-S3 ROMs).

The commands:

- `vizio firmware build [SKETCH]` compiles the sketch (default `~/sketch`)
  with `arduino-cli compile --fqbn esp32:esp32:esp32` (`esp32:esp32:esp32s3`
  on an ESP32-S3) `--board-options FlashMode=dio --build-path SKETCH/firmware`.
  The core writes `SKETCH/firmware/<sketch>.ino.merged.bin`: the whole 4 MB
  flash (bootloader, partition table, boot_app0, your app).
- `vizio firmware run [SKETCH]` builds when a source is newer than the image
  (or the board changed), then runs

  ```
  qemu-system-xtensa -machine esp32 -drive file=SKETCH/firmware/<sketch>.ino.merged.bin,if=mtd,format=raw \
    -display none -monitor none -chardev stdio,id=c0,signal=on -serial chardev:c0 \
    -global driver=timer.esp32.timg,property=wdt_disable,value=true
  ```

  (`esp32s3` for the S3). UART0, which is `Serial`, is the terminal: you see
  the ROM's boot lines, then your sketch's output, and every key you type
  reaches `Serial` as it is (QEMU puts the terminal in raw mode, so Enter
  sends `\r`). **Ctrl-C quits QEMU** ("terminating on signal 2") and the
  prompt comes back with the terminal as it was. Flash writes (`Preferences`,
  NVS) go into the image file and last until the next build. Run it from the
  terminal: QEMU's serial stops at the end of its input, so with input from
  a file or `/dev/null` it prints nothing.
- `vizio build` and `vizio run` are the native core's, as in the ESP32 image.

What it is: **real ESP32 firmware**. Your sketch, the Arduino core, FreeRTOS
and ESP-IDF are compiled for the Xtensa chip and run on QEMU's model of it,
from the ROM bootloader on, so `Serial`, `millis()`, tasks, `ESP.*` and the
heap are the firmware's own. The chip model reads `ESP32-D0WDQ6` (QEMU's
default eFuses) or `ESP32-S3`, there is no PSRAM, as on a DevKitC, and the
watchdogs are off.

What it isn't: **anything beyond the serial port**. Stock QEMU can't drive or
read the GPIO (rulings R134 says why), so the diagram's parts are not driven
and show nothing, `digitalRead` reads 0, and I²C, the ADC and LEDC reach no
part. There is no Wi-Fi or Bluetooth: QEMU has no radio, and starting it
(`WiFi.mode`, `WiFi.begin`) aborts the firmware in `esp_phy_enable` ("assert
failed: ... phy_module_has_clock_bits"), which then reboots, over and over,
until Ctrl-C. Timing is QEMU's, not the chip's.
The ESP32-S3 under QEMU is **experimental**: a blink with `Serial` boots and
prints, but Espressif's S3 machine is younger and covers less. Use the native
`vizio run` for anything that talks to the diagram (rulings R138).

### Linux boards: serial devices, cameras, battery

- A serial device on the header UART (the bus servo adapter, an HC-05) is
  pumped both ways through the UART's pty: what your code writes reaches the
  device on TX, and what it says comes back on RX. One writer per pty: an
  LD19 on RX keeps its packet stream. A pty has no line speed, so the baud
  your code sets isn't checked.
- A cabled camera makes `/dev/video0` (`/dev/video1` for a second), a
  placeholder like `/dev/i2c-N`. The frames come through the bridge's
  `camera.*` ops.
- Battery: a battery that powers the board (on its supply pins, or behind a
  regulator that is) gets the kernel's power-supply files, `voltage_now`
  (µV), `capacity` (%), `status`, `type` and `present`, refreshed when the
  design or the charge knob changes. The container's `/sys` is a read-only
  sysfs where nothing can be made, even by root, so the class directory is
  `/run/vizio/session-<n>/power_supply` and the shell's `VIZIO_POWER_SUPPLY`
  names it: read `$VIZIO_POWER_SUPPLY/vizio-battery/capacity` where a real
  board has `/sys/class/power_supply/<name>/capacity`.

### More bridge ops

Beside the table above. Every pin op takes `numbering`: `board` (header pin;
a Pico's edge pin), `bcm` (Pi 5, Pi 4), `gp` (a Pico's GP number; 64 is the
Pico W's on-board LED) or `gpio` (ESP32 GPIO number), as the board has them.
The Uno's, Nano's and Mega's pins belong to
the sketch, not the bridge.

| op | request | reply |
| --- | --- | --- |
| `adc.read` | `pin`, `numbering` | `volts` (0 when nothing drives it); `ValueError` on a pin without an ADC |
| `gpio.pulse` | `pin`, `numbering`, `level`, `timeoutUs` | `us`, the pulse's length (`pulseIn`); 0 on a timeout, or for a low pulse (no model emits one) |
| `uart.open` | `port`, `baud`, `tx`, `rx` (pins, or null), `numbering` | `uart`, a handle (not `id`: that is the envelope's); at most 16 open |
| `uart.write` | `uart`, `bytes` (up to 4096) | : the serial device on `tx` gets them if its baud is `baud`, else they vanish |
| `uart.read` | `uart`, `max` | `bytes` (non-blocking, may be empty) from the serial device on `rx` |
| `uart.close` | `uart` | |
| `i2c.*` | also `sda`, `scl` (pins in the board's numbering) | on a Pico 2 or an ESP32, the devices on those pins answer bus `0`/`1` |
| `camera.list` | | `cameras`: `[{camera, partId, name, model, width, height, fps, depth}]`; `model` is the sensor (`imx708`, `imx219`, `gc4663`, `sc230ai`) or the part's name |
| `camera.frame` | `camera` | `width`, `height`, `light` (%), `distanceCm` (null without depth), `counter` |
| `power.list` | | `rails`: `[{partId, name, volts, amps, charge, board}]`; `board` marks the rail on the board's own supply pins |
| `avr.load` | `path` (a `.hex` in the home) | `bytes` of flash; the sketch starts |
| `avr.stop`, `avr.reset` | | |
| `avr.status` | | `running`, `loaded` (bytes or null), `speed` (× real time), `capacity`, `board` |
| `avr.attach` | | `attached`; then `{"event": "serial", "bytes": [...]}` lines until another client attaches (`{"event": "detached"}`) or this one closes |
| `avr.detach` | | |
| `avr.serial` | `bytes` (up to 4096) | : typed into the sketch's Serial |

`avr.load` reads the program as root but only inside the shell's home: no
symlink on the way, a plain file with no other hard links, at most 512 KB.

### Tests per image

```
npm run lab:test:linux   # lab/Dockerfile → vizio-lab:test, lab/test/lab.test.ts
npm run lab:test:pico    # lab/Dockerfile.pico → vizio-lab-pico:test, lab/test/pico.test.ts
npm run lab:test:avr     # lab/Dockerfile.avr → vizio-lab-avr:test, lab/test/avr.test.ts
npm run lab:test:esp32   # lab/Dockerfile.esp32 → vizio-lab-esp32:test, lab/test/esp32.test.ts
npm run lab:test:esp32-qemu  # lab/Dockerfile.esp32-qemu → vizio-lab-esp32-qemu:test, lab/test/esp32-qemu.test.ts
npm run lab:test         # all five
```

### Licences of the AVR image

It redistributes the toolchain arduino-cli installs, under their own
licences: [arduino-cli](https://github.com/arduino/arduino-cli) 1.5.1
(GPL-3.0), the [ArduinoCore-avr](https://github.com/arduino/ArduinoCore-avr)
core 1.8.8 (LGPL-2.1), avr-gcc 7.3.0-atmel3.6.1-arduino7 (GPL-3.0; sources at
https://github.com/arduino/toolchain-avr), avr-libc (BSD), avrdude
8.0.0-arduino1 (GPL-2.0; https://github.com/avrdudes/avrdude), arduinoOTA
1.3.0 (GPL-3.0), and the libraries: Servo 1.3.0 and Stepper 1.1.3 (LGPL-2.1),
Adafruit SSD1306 and Adafruit GFX Library (BSD), Adafruit BusIO (MIT), MPU6050
by Electronic Cats (MIT) and SCServo (GPL-3.0). Each library's licence file is
in `/opt/arduino/libraries` in the image. The emulator,
[avr8js](https://github.com/wokwi/avr8js), is MIT.

### Licences of the ESP32 image

The image is Debian 12 with gcc 12, g++ and build-essential (GPL-3.0 with the
GCC Runtime Library Exception; each package's terms are in
`/usr/share/doc/<package>/copyright`, sources via `apt source` or
https://sources.debian.org), [arduino-cli](https://github.com/arduino/arduino-cli)
1.5.1 (GPL-3.0) and Vizio's own core (`lab/esp32`, MIT), which carries files
from [ArduinoCore-API](https://github.com/arduino/ArduinoCore-API) 1.5.2
(LGPL-2.1 or later; `lab/esp32/cores/vizio/api/LICENSE`). The libraries are
Adafruit SSD1306 and Adafruit GFX Library (BSD), Adafruit BusIO (MIT), MPU6050
by Electronic Cats (MIT), ESP32Servo 3.2.1 (LGPL-2.1) and SCServo 1.0.2
(GPL-3.0); each library's licence file is in `/opt/arduino/libraries`. NewPing
(not baked in) is left to the maker's own install.

### Licences of the ESP32 firmware image

Everything in the ESP32 image, plus: Espressif's QEMU
`esp-develop-9.2.2-20261109` (GPL-2.0; source at
https://github.com/espressif/qemu, that tag), with the ESP32 and ESP32-S3 ROM
images as Espressif's release ships them; the arduino-esp32 core 3.3.12
(LGPL-2.1; https://github.com/espressif/arduino-esp32); the ESP-IDF 5.5.5
libraries it links, as prebuilt by esp32-arduino-lib-builder (`esp32-libs` and
`esp32s3-libs` 3.3.12; Apache-2.0, with the licences of the components they
carry; https://github.com/espressif/esp-idf); the xtensa-esp-elf toolchain
14.2.0_20260121 (GCC and binutils GPL-3.0, with the GCC Runtime Library
Exception for the code it links into firmware, newlib under its BSD-style
licences; sources at https://github.com/espressif/crosstool-NG, licence texts in
the toolchain's `share/licenses`); esptool 5.3.1 (GPL-2.0;
https://github.com/espressif/esptool); and the tools arduino-cli installs with a
core: serial-discovery 1.5.2, mdns-discovery 1.1.0, dfu-discovery 0.1.2 and
serial-monitor 0.15.0 (GPL-3.0; https://github.com/arduino), beside ctags.
QEMU links Debian 12's libgcrypt20, libpixman-1-0, libsdl2-2.0-0, libslirp0 and
zlib1g, under their own licences.
