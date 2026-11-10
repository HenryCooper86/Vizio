# Vizio Lab 2: every part simulated, every board emulated, the console at the bottom

Date: 2026-11-10. Follows `2026-11-10-vizio-lab-design.md` (Vizio Lab, the Linux boards). Rulings R121–R124 stand.

## Why

After the first Lab round a maker with a Pi 5 or an RDK board gets a real shell whose Python sees the diagram's sensors. Three gaps remain:

1. **Parts without a model.** The console's device strip says "No simulation for this part yet" for the bus servo adapter and the STS3215, the HC-05, and the power parts, and "Reached through a cable: not simulated" for all nine cameras. A design built from the catalog should simulate every part it holds.
2. **Boards without a lab.** The Uno R3, Nano, ESP32 DevKitC, ESP32-S3 and Pico 2 keep the scripted console (and real MicroPython in the page for the Pico 2). The owner wants them emulated as the Linux boards are: real firmware, compiled from the maker's own code, running against the same device models.
3. **The console is a side panel.** It competes with the Assistant for the right edge and gives a terminal a narrow column. IDEs put the terminal at the bottom, in a tabbed, resizable panel. So does Vizio now.

## Decisions the owner made (2026-11-10)

- **Real firmware everywhere.** Uno/Nano: `arduino-cli` compiles the sketch with avr-gcc; an AVR emulator runs the real binary. ESP32/S3: the arduino-esp32 core compiles; Espressif's QEMU runs the image. Pico 2: real MicroPython (the unix port) with Vizio's `machine` module. One lab image per board family, pulled when first needed.
- **Cameras return synthetic frames**: `picamera2`, OpenCV-style capture and `pyrealsense2` shims return generated frames with scene knobs (light; an object's distance for depth cameras). `rpicam-hello --list-cameras` and `/dev/video*` exist. The panel shows a thumbnail.
- **Tabbed bottom panel.** The bottom strip becomes an IDE-style panel with tabs Pin table, Parts list, Power, Console; draggable height, collapse, remembered. The Console tab takes the full width; the Assistant stays at the side.

## Shape

Three workstreams, each shippable on its own, in this order:

1. **The bottom panel** (page only).
2. **Device models for every part** (page and the Linux lab): bus servo adapter + STS3215, HC-05, the nine cameras, the power parts.
3. **Boards in the lab**: the Pico 2 image, the AVR image, the ESP32 image, and the panel knowing which image a board needs.

### What "simulated" means per part

| Part | Model | Page visual | Scene knobs | Linux lab | MCU lab |
| --- | --- | --- | --- | --- | --- |
| Bus Servo Adapter (A) | a half-duplex UART bus master: bytes from the board's TX go to every servo on its two ports; the addressed servo's status packet comes back on RX. Jumper B (USB) → not reachable from the board, the strip says why | none of its own (the servos show) | — | the board's UART device carries the bus (pyserial at 1 000 000 baud) | `Serial1`/`SoftwareSerial` bytes reach it |
| STS3215 bus servo | the Feetech STS protocol (`FF FF id len instr params chk`): PING, READ, WRITE, REG_WRITE, ACTION, SYNC_WRITE over the memory table (ID 5, baud 6, torque 40, acceleration 41, goal position 42–43 0–4095, goal time 44–45, goal speed 46–47, present position 56–57, speed 58–59, load 60–61, voltage 62, temperature 63, moving 66, current 69–70). Position moves at the goal speed (steps/s, 0 = full speed 3 400 steps/s per the spec sheet) toward the goal; voltage reads the net's supply; temperature 32 °C + load | `busServo`: a 360° dial with the horn angle and the servo's ID | `load` toggle (stalls the horn 10 % short of its goal, load bit set) | the same bytes | the same bytes |
| HC-05 Bluetooth | a UART at 9600 (data) or 38400 (AT mode, EN high at power-up): AT, AT+NAME?/=, AT+VERSION?, AT+UART?/=, AT+ROLE?, AT+ADDR?, AT+PSWD?, AT+RESET answer as the HC-05 firmware 2.0 does; STATE follows the pairing knob; in data mode, bytes from the board are what "the phone" sees, and the phone's line is what the board receives | `bluetooth`: paired or not, the last line each way | `paired` toggle; `message` text (a line the phone sends) | the board UART device | `Serial1`/`SoftwareSerial` |
| Cameras (Pi Camera 3, IMX219, RS400W, RS800W ×2, stereo camera, S100 camera board, D457) | a frame source: width × height from the def, a deterministic test scene (gradient sky, ground, one object whose apparent size follows the distance knob, brightness from the light knob, a frame counter, per-pixel noise from `noise.ts`); depth cameras (D457, stereo) also a depth map with the object at the knob distance | `camera`: a 48 × 32 thumbnail of the scene, the frame counter | `light` 0–100 %; `distance` cm (depth cameras) | `picamera2` (Pi 5), `hobot_vio.libsrcampy.Camera` (RDK), `pyrealsense2` (D457), `rpicam-hello --list-cameras`, `rpicam-still`, `rpicam-vid` (writes frames), `/dev/video0`, `v4l2-ctl --list-devices`; frames drawn in Python from the knobs the bridge reports | — (no camera on these boards) |
| Power parts (12 V supply, 2S LiPo, AA ×4/×6, LM2596, PoE module, X5 power adapter, X3 camera adapter, S100 camera board's rail) | a rail: volts from the def (a battery's from a discharge curve against the `charge` knob: 2S LiPo 8.4 → 6.6 V, AA 1.55 → 1.0 V per cell), amps from the power budget's load on it | `power`: volts and the budget's load, a battery bar | `charge` 0–100 % (batteries) | `vcgencmd pmic_read_adc`/`measure_volts` (Pi 5), `/sys/class/power_supply/vizio-battery/{voltage_now,capacity,status}` when a battery powers the board, on every Linux board | the emulator's `analogRead` on a pin wired to the rail reads it |

Every part listed in the device strip then says "Simulated", except a part the design keeps unready (the existing `not-ready`, `unpowered`, `via-shifter` reasons stay). `via-cable` disappears as a reason: a part a cable reaches now has a model; a cable's far end that has no pins and no model (a plain plug) is not listed at all.

Contract changes (`src/sim/types.ts`):

- `Device.serial?: { baud: number; rxPin: string | null; txPin: string | null; receive(bytes: number[], t: number): void; transmit(max: number, t: number): number[] }`: two-way bytes. The LD19's one-way `uart.records` stays for the scripted shells; the lab's LD19 frames stay in `ld19Frames.ts`.
- `Device.frame?(t: number): { width: number; height: number; light: number; distanceCm: number | null; counter: number }`: a camera describes its scene; the drawer (SVG in the page, Python in the lab) renders it, so bytes never cross the bridge.
- `SimVisual` gains `busServo`, `bluetooth`, `camera`, `power`. `SceneKnob` gains `charge`, `light`, `load`, `paired` and a `{ id: "message"; kind: "text"; value: string }` kind (the strip shows an input and a Send button).
- `SimBoard.serialInto(boardPin)` / `serialFrom(boardPin)` replace `uartInto` for the two-way case; the Linux companion pumps the board's UART pty both ways through them.
- `NotSimulated` loses `via-cable`, gains `{ status: "usb-only" }` (the adapter on jumper B).

Scripted shells (page): the Python REPLs gain `vizio.bus_servo(id).position()/move(pos, speed)`, `vizio.bluetooth.send(text)/lines()`, `vizio.camera.capture()` (prints the frame's size and the object's apparent size), `vizio.battery()`; the Serial Monitor's sketch mirrors a `SMS_STS` move, an HC-05 echo and a battery print when those parts are wired. These are shortcuts, worded as such; the real code paths are in the lab.

### The bottom panel

`src/ui/BottomPanel.tsx` already has a drag handle, a remembered height and tabs below 1100 px. It becomes tabs at every width (an IDE panel), with:

- Tabs: Pin table, Parts list, Power, Console. The Console tab is listed only when a board is placed. Tab labels in `ui.panel.*`; the Console tab's is the console's title.
- A collapse button at the tab bar's right (chevron): the panel shrinks to its tab bar; clicking a tab expands it again. The collapsed state and the height are remembered under `vizio-maker-v1:panel-height` (height) and `vizio-maker-v1:panel` (`{ tab, collapsed }`).
- Maximum height 80 % of the window (was 60 %): a terminal wants room. Double-clicking the handle toggles between the remembered height and the maximum.
- The Console tab's content is the console laid out for width: a left column (board select, Lab/Scripted and Real MicroPython/Scripted switches, lab status, the device strip with its knobs; scrolls) of 320 px, and the shell (terminal, or the scripted log and input) filling the rest, full height. The header actions (Restart, Show code) sit at the right of the tab bar while the Console tab is active, like an IDE panel's actions. No close button: the tab bar is the way out.
- The top bar's Console button (and More → Console on a phone) selects the Console tab and expands the panel; pressed state while the tab is active. The simulation runs (and the diagram shows `SimLayer`) while the Console tab is active; switching to another tab pauses it and keeps the board (the lab session stays connected; the terminal stays mounted, hidden, so no output is lost).
- Phone (≤ 640 px): the tabs already exist; the Console tab's left column stacks above the shell, each a collapsible section.
- The tutorial targets `pin-table-tab` and `power-tab` already exist on the tab buttons; the tour's `pin-table`/`power` targets move to the tab panel.
- `ConsolePanel.tsx` loses its `<aside>` shell and `onClose`; it renders inside the tab panel. `useConsole` is unchanged.

### Boards in the lab

One image per board family, each a separate Dockerfile stage set on the same base and companion, published as:

| Image | Boards | Port | Inside |
| --- | --- | --- | --- |
| `ghcr.io/henrycooper86/vizio-lab` | Pi 5, RDK X5/X3/X3 Module/S100 | 7340 | as today, plus the new Python shims and tools |
| `ghcr.io/henrycooper86/vizio-lab-pico` | Pico 2 | 7343 | MicroPython unix port + Vizio's `machine` |
| `ghcr.io/henrycooper86/vizio-lab-avr` | Uno R3, Nano | 7341 | arduino-cli + arduino:avr core + the AVR emulator |
| `ghcr.io/henrycooper86/vizio-lab-esp32` | ESP32 DevKitC, ESP32-S3 | 7342 | arduino-cli + esp32 core + Espressif QEMU |

Each companion says in `hello` which boards it serves (`boards: string[]`); the client connects to the family's port (`LAB_PORT_BY_FAMILY` in `protocol.ts`; `?lab=PORT` still overrides) and, when a companion answers for the wrong family, the status says which image to run. The panel's command shows the family's image and port. `lab/compose.yaml` lists the four services under profiles (`docker compose --profile avr up`). `lab/publish.sh` publishes all four (or `./lab/publish.sh avr` one).

Every MCU session is a bash shell in a workspace (`~/sketch` or `~/pico`) with the Export → Pin setup code as the starting file, and a `vizio` command:

- `vizio build`: compile (arduino-cli for AVR/ESP32; `mpy-cross` syntax check for the Pico).
- `vizio run`: build if needed, then run the firmware in the emulator in the foreground with the serial console attached (Ctrl-C stops it; the device strip and the diagram follow the pins). For the Pico, `vizio run` runs `main.py` in MicroPython and drops to its REPL; `vizio repl` is the bare REPL (Ctrl-D soft-reboots, re-running `boot.py` then `main.py` from `~/pico`, as the Pico does).
- `vizio monitor`: attach to a running emulator's serial port.
- The scripted console's sketch is also in the workspace as `console.ino` / `console.py`, so `vizio run console` shows the same thing the page's scripted shell shows, but for real.

#### Pico 2 (research done)

- MicroPython v1.29.0 unix port built from source in a build stage (`make -C mpy-cross && make -C ports/unix submodules && make -C ports/unix`), standard variant, amd64 and arm64; the final stage copies the binary (~1 MB) and `libffi8`.
- `machine` is an *extensible* built-in in the unix port, so a `machine.py` earlier on `sys.path` wins without a rebuild. `MICROPYPATH=/opt/vizio/mpy` holds `machine.py`, `vizio_board.py`, `vizio.py`, `rp2.py` (stub), `neopixel.py`; the user's `~/pico` is the cwd and comes after.
- The unix port's `socket` has no `AF_UNIX`, so the companion's bridge also listens on `127.0.0.1:<port>` inside the container (same newline JSON, one listener per session; the address in `VIZIO_BOARD_TCP`). The Python side is a rewrite of `src/sim/mpy/shims.ts`'s `machine` over that socket: `Pin` (incl. `Pin("LED")`, `irq` by polling at 1 kHz as `vizio_lab.gpio` does), `PWM`, `I2C`, `ADC` (new bridge op `adc.read` → volts), `UART` (`machine.UART(0/1, baudrate, tx, rx)` over the session's UART bridge: new ops `uart.open/write/read`), `time_pulse_us` (new op `gpio.pulse`), `Timer` (thread-based), `unique_id`, `freq`, `reset`/`soft_reset` (exits the process with a code the supervisor reads).
- The REPL: a supervisor on the PTY runs `micropython -i /opt/vizio/mpy/_boot.py` (runs `boot.py`, `main.py` from `~/pico`, then the REPL); Ctrl-D at the prompt exits, the supervisor prints `MPY: soft reboot` and respawns, resetting the session's pins. Raw REPL and paste mode are the unix port's own.
- Not covered, said in the MOTD: `_thread` differs, no `machine.WDT`, floating point is double, no USB.

#### Uno R3 and Nano (research done)

- **Emulator: avr8js 0.21.1** (Wokwi's ATmega328P core, MIT, no dependencies), run *inside the companion* in a `worker_thread`, with the session's `SimBoard` in the same thread. Ruled out: simavr (Debian 12 has 1.6; a C host program of ~800 lines, every pin change crossing a socket asynchronously, so sonar echoes and I²C would need lockstep pauses) and `qemu-system-avr` (USART and 16-bit timers only: no ADC, no TWI, no external GPIO). avr8js decides it because the device models are already JavaScript: the emulator calls `board.write/read/readAnalog/pulseIn/i2cDevice` on the AVR's own cycle clock, so timing stays exact even when the emulator runs slower than real time.
- **Pacing**: slices of 160 000 cycles (10 ms of AVR time), each advancing `SimBoard.tick(10)`; after a slice the runner compares `cpu.cycles / 16e6` with the wall clock, sleeps when ahead, catches up (capped) when behind and reports its speed in the MOTD/status (`running at 0.8× real time`). `sramBytes = 2048`, so an Adafruit SSD1306 framebuffer runs out of memory as it does on a real Uno. **Speed measured** (2026-11-10, Node 22 on the owner's Apple Silicon Mac, a hand-assembled busy loop): 254 M cycles/s, 15.9× an Uno's real time, so a container keeps 1× with room; the integration test asserts ≥ 1× on CI's runner. Below 1× the runner still works (consistent `millis()`), only slower than the wall, and says so.
- **Pin mapping** (`lab/src/avr.ts`): Uno/Nano digital 0–13 → PD0–7, PB0–5; A0–A5 → PC0–5 (ADC 0–5); Nano A6/A7 → ADC 6/7 only. `DDRx`/`PORTx` listeners give `board.write(pin, {level})` or `{float}` (input, with pull-up when PORT bit set); before each slice and on device events `port.setPin(i, board.read(pin, pull))`; PWM (hardware OC pins and Servo's software pulses alike) is measured from edge timestamps in cycles → `{pwm, freqHz, duty}`; the HC-SR04 echo is scheduled with `cpu.addClockEvent` after `board.pulseIn(echo)` µs × 16; ADC via `onADCRead` → `completeADCRead(round(board.readAnalog(pin) / 5 × 1023))`; TWI via `AVRTWI.eventHandler` (ack on `connectToSlave` when `board.i2cDevice(addr)` exists, bytes between START and STOP a write, repeated start + reads a register read); UART0 via `AVRUSART.onByteTransmit` → the session pty at `/dev/ttyACM0` (Uno) or `/dev/ttyUSB0` (Nano), pty input → `writeByte` paced at the baud rate; a `serial` device wired to pins 0/1 (HC-05, the bus servo adapter) gets the same bytes. `SoftwareSerial` on other pins: bit-level waveforms are decoded/encoded on the cycle clock at the device's baud (the HC-05's 9600; the adapter's 1 M is too fast for SoftwareSerial, as on a real Uno, so the strip says so).
- **Toolchain**: `arduino-cli 1.5.1` (`Linux_64bit` / `Linux_ARM64` tarballs by `TARGETARCH`) with the `arduino:avr 1.8.8` core; avr-gcc 7.3.0-atmel3.6.1-arduino7, avrdude 8.0.0-arduino1 and arduinoOTA all ship `aarch64-linux-gnu` builds, so both platforms build natively. Baked in at image build under `ARDUINO_DIRECTORIES_DATA=/opt/arduino/data` (staging deleted, `ARDUINO_UPDATER_ENABLE_NOTIFICATION=false`, readable by the shell's user), with a pre-warmed build cache for both FQBNs. Libraries baked in and pinned: Servo (core), Adafruit SSD1306 + GFX + BusIO, MPU6050 (Electronic Cats), NewPing, Stepper (core), SoftwareSerial (core), SCServo (Feetech). `vizio build` → `arduino-cli compile --fqbn arduino:avr:uno|nano --output-dir out`, `vizio run` loads `out/<sketch>.ino.hex` through a bridge op `avr.load`; `arduino-cli upload -p /dev/ttyACM0` is routed to the same op by a `platform.local.txt` upload pattern (verify; else the docs say `vizio run`). The bootloader and avrdude are not emulated (avr8js implements no SPM).
- **Image**: ~200–260 MB over the base per arch (arduino-cli 40 MB, avr-gcc 130–170 MB, core and libraries 25 MB). **Licences**: the image redistributes GPL avr-gcc/avrdude and the LGPL core: `THIRD_PARTY_NOTICES.md` and `lab/README.md` name them with source links.
- **Not emulated**: SLEEP (a no-op), SPM/bootloader, the USB bridge's auto-reset, fuses, ICP1 input capture, clock stretching, current and voltage behaviour (the checks cover those).

#### ESP32 DevKitC and ESP32-S3 (research done; the owner's "real firmware" choice amended, see Assumptions)

- **What QEMU gives.** Espressif's QEMU (`esp-develop-9.2.2-20261109`, prebuilt for x86_64 and aarch64, ~72 MB unstripped) runs real ESP32 and ESP32-S3 firmware with UART, timers, flash/NVS, PSRAM and multitasking. Its GPIO model drops writes to `GPIO_OUT`/`ENABLE` and reads `GPIO_IN` as 0 on both chips; the IO_MUX, ADC (`SENS`), RMT, I2S and PCNT are unimplemented stubs; LEDC (ESP32 only) sets an internal LED object with no pin; I²C exists on the ESP32 only with a hard-wired sensor and resets the watchdog with the `i2c_master` driver the Arduino core 3.3 uses; there is no Wi-Fi or Bluetooth model. Espressif's maintainers have said they found no reasonable way to expose GPIO. Arduino's own CI runs only peripheral-free sketches under QEMU and never the S3. A pin-capable QEMU exists only as lcgamboa's GPL fork (`picsimlab-esp32`), classic ESP32 only, built from source as a library with C callbacks. **So real firmware under QEMU cannot see the diagram's sensors**, which is the point of the lab.
- **What the lab does instead (assumption A5):** a **Vizio-native Arduino core** for both boards. An arduino-cli platform `vizio:esp32` (architecture folder `esp32`, so libraries declaring `architectures=esp32` stay compatible; FQBNs `vizio:esp32:devkitc` and `vizio:esp32:s3devkitc1`) compiles the sketch with the image's host `g++ -std=gnu++17` into a Linux executable that runs in the PTY: `Serial` is stdin/stdout, `pinMode`/`digitalRead`/`digitalWrite`/`attachInterrupt` (a bridge poll thread at 1 kHz, as `vizio_lab.gpio` does), `analogRead` (12-bit, `adc.read`), `ledcAttach`/`ledcWrite`/`analogWrite` (`pwm.set`), `Wire` (`i2c.*`), `Serial1`/`Serial2` (`uart.*` to a wired `serial` device), `pulseIn` (`gpio.pulse`), `millis`/`micros`/`delay` (real time), FreeRTOS `xTaskCreate*`/`vTaskDelay` on pthreads, `ESP.*` and `Preferences` shims, `WiFi.h` that compiles and never connects (`WL_NO_SHIELD`, said in the MOTD). The variant files give the DevKitC and S3 pin maps, `LED_BUILTIN` (S3: the RGB LED on GPIO48 as a plain pin) and the ADC channel maps; the bridge gains the `gpio` numbering (ESP32 GPIO numbers) beside `board`/`bcm`. Print/Stream/String come from ArduinoCore-API (LGPL-2.1, noticed), with EpoxyDuino (MIT) as the pattern.
- **Honest limits**, in the MOTD and the docs: not real firmware. ESP-IDF calls (`gpio_set_level`, `rmt_*`), register access, ISR latency, deep sleep and dual-core semantics are approximations or absent; a library that drives hardware directly (NeoPixel over RMT) does not build and the error says so. Timing is the host's.
- **Build and image:** `build-essential` + arduino-cli + the platform ≈ 300 MB over the base; a sketch compiles in seconds on either architecture; the pre-warmed cache covers both FQBNs.
- **Later, if still wanted (not this round):** a "Real firmware (serial only)" mode on stock Espressif QEMU (esp32 core 3.3.12, xtensa toolchain 14.2.0 for both architectures, ≈ 1.8 GB per image, `<sketch>.ino.merged.bin` → `qemu-system-xtensa -machine esp32 -m 4M -drive file=…,if=mtd -serial mon:stdio`), labelled as not driving the diagram's pins; or lcgamboa's fork bridged by a C host for the classic ESP32 only.

## Security

Unchanged from the first spec: 127.0.0.1 only, Origin allowlist, no mounts, unprivileged shell, no-new-privileges, 1 MB design cap, four sessions. New: the TCP bridge listener binds 127.0.0.1 inside the container only (not published); `vizio build` runs arduino-cli as the shell's user with the cores baked into the image, so a build needs no network (`pip install`/`arduino-cli lib install` still can).

## Tests

- Page: a device test per new model (protocol bytes for the STS3215 and HC-05 against hand-assembled packets; the frame description; battery curve endpoints), `examples.test.ts` holds every example's parts simulated (no `no-model`, no `via-cable`), `consoleLab`/`ConsolePanel` tests for the tab layout, smoke tests for the tabbed panel (desktop, phone, zh) and `strayEnglish` over the new text.
- Companion: pins and bridge for each new board, the TCP listener, the `vizio` command (a fake emulator), the serial pump both ways.
- Images: `npm run lab:test` grows a case per image (built in CI as separate jobs, the ESP32 one allowed to take long): a Pico session runs `main.py` and reads a pin; an AVR session builds and runs a blink and the strip sees the pin toggle; an ESP32 session builds a serial-print sketch and sees its output.

## Anti-goals (this round)

- Wi-Fi/Bluetooth radios on the ESP32 (QEMU has none); the HC-05 model is the module's UART behaviour, not a radio.
- Real image processing (no OpenCV models); frames are test scenes.
- ROS, `hobot_dnn`, the RDK's BPU.
- Arduino sketches on the Pico 2 (C SDK); the Pico stays MicroPython.
- USB (serial over USB is the terminal; `lsusb` shows nothing).

## Assumptions (the owner can correct)

- Ports per family (7340–7343) rather than one port, so two labs can run at once.
- A bash workspace plus the `vizio` command for the MCU boards, rather than dropping the maker straight into a Serial Monitor; the Pico's REPL is one command away and is what `vizio run` ends in.
- The bottom panel is tabs at every width (the three tables stop sitting side by side on wide screens).
- The STS3215 ID is a new part setting (`id`, 1–253, default 1); two servos on the bus with the same ID get a warning-free "both answer" behaviour (the model answers from the first) rather than a new rule.
- **A5 (amends the owner's "real firmware everywhere" for the ESP32 boards).** Stock QEMU cannot drive or read GPIO, so an ESP32 sketch under it would never see the diagram's sensors. The lab therefore runs ESP32/S3 sketches on a Vizio-native Arduino core with full pin fidelity, and real-firmware QEMU (serial only) is deferred. The Uno, Nano and Pico 2 keep real firmware as decided. The owner can reverse this (QEMU serial-only mode now, or the GPL fork for the classic ESP32).
