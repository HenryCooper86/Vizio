# Changelog

All notable changes to Vizio. Dates are when the change reached `main`.

## Unreleased

### Added

- Three small OLED screens for HUDs: the SH1106 1.3 inch (DisplayModule), the SSD1306 0.91 inch 128x32 and Waveshare's 0.49 inch (SSD1315, 64x32). Each is simulated in the console, with its own text size and the right driver in the starter program and the Python and Arduino helpers.
- You can edit in the Picture view. Drag the real parts, draw wires from pin to pin, delete, undo and use a part's card there, with a mouse, a finger or the keyboard. Every pin can be reached: on the part where a maker's document places it, else on a named pin list beside it. Turn 90° (R) turns a part, Shift with an arrow nudges it, and Tidy up lays the picture out again. The layout is saved with the design and apart from the diagram's.
- Connect it for me adds the parts a wiring needs: a level shifter for a 5 V sensor on a 3.3 V board, a battery for a servo, a driver and a supply for a motor. The card names them first, with the cells a battery pack needs, and a box leaves them out. The parts and their wires are one undo step, and the diagram moves to show them all.
- 536 of the 574 wiring guides are now complete (330 before). Each says which other part you need, what it does and why, in the checks' own words.
- A starter program: a short, whole program for the parts you wired, in Export → Pin setup code and on 497 of the wiring guides. It moves or lights each part once, slowly, or prints its readings. It says which libraries to install and names any part it leaves out, with the reason. A guide without one says why.
- A new warning when a part's bus line (SPI or I²C) and another of its signals are on one board pin.
- "Report a wrong pin or figure" on each part's card, reference entry and wiring guides, and "Send feedback" in Help. Both open a filled-in form on GitHub; your design is not sent.
- The Picture view has a breadboard: Parts / Breadboard at its foot. A board or module whose pin order its makers' documents give plugs into the holes, the rest lie beside it, and each wire is a jumper from a free hole of its pin's strip. It marks a strip that would join two pins the design keeps apart, and a pin with no free hole left. You can move the parts there too (they drop into the holes), and Export has it as a PNG and an SVG.
- Teachers can share a broken design as a "Find the fault" challenge: Export → Share as a challenge…, with a title and a hint. Whoever opens the link gets their own copy to mend, with the warnings hidden until they ask.
- The real board monitor can put the starter program on a Raspberry Pi Pico 2 or Pico W running MicroPython: it checks the board, keeps any old main.py under a new name, writes the program as main.py and restarts the board. The pin setup dialog links there. Tried against a made-up board only so far.
- Export → KiCad schematic (.kicad_sch), for KiCad 8 or later: one symbol per part with its pins named as printed, joined by net labels exactly as Vizio's nets join them. The pin numbers are Vizio's pin names, not footprint pads.
- Each wiring guide says whether anyone has built it on a real board, with a form to tell us how it went. No guide has a record yet.
- The console runs the design's starter program by itself, typing each line for you: outputs at rest, a short notice, then things move and sensors are read in a gentle loop. The car's wheels turn, the arms and robot dogs move, and the diagram, the bench and the 3D view follow. Type anything or press Stop to take over; Stop is remembered. On a Pico 2 the real MicroPython runs the program itself.
- The 3D bench draws the design's wires as jumper wires between the parts' pins, coloured as in the Picture view, and they glow with what they carry while the console runs. A wire ends on a pin's real place only where the part's drawing gives it; other pins are on a labelled card in front of the part. A Wires switch hides them.
- The 3D robot fits the view, its joints turn at a servo's speed instead of jumping, and the servo that moved is marked in the joint list, on the robot and in the diagram. The 3D tab opens taller and starts loading sooner.
- The overview page has a new section, "From a plan to a robot that moves", with a card for each of Connect it for me, the starter program, the self-running console, live wires, the 3D robots, the bench's wires, the Picture view, the breadboard, the KiCad schematic, Find the fault, Wokwi import and the wiring guides. More in the box adds real MicroPython, Vizio Lab and the real board monitor, and the exports, the steps and the limits name what is new.

- Parts for a helmet or wearable HUD: the BNO085 head tracker (drag Yaw, Pitch and Roll; `read orientation` in the Serial Monitor, `orientation()` in Python), the 1S LiPo cell, the TP4056 charger module, the MT3608 boost converter and the 16-LED NeoPixel ring.

### Changed

- Screens have their own library category, Displays: the SSD1306 OLED, the LCD 1602 and the MAX7219 matrix are there now, between Sensors and Power. They look and export as before.
- The diagram's motion is calmer and only shows what is happening. A stopped motor's wires are drawn Off and a driven motor's current runs out and back; while the console runs, its live wires replace Show flow, and supply and ground stay still. Show flow draws sparse beads instead of dashes. Icons turn only while their motor or LiDAR runs. Everything keeps one tempo, holds still when zoomed far out or busy, and stops with reduced motion.

### Fixed

- The wiring guides and Connect it for me put the LD19 LiDAR and the bus servo adapter on serial pins that the board's own USB chip holds: the LD19 on the three ESP32 boards, the adapter on those and the Mega. They now go to free pins, and the checks' advice names those pins first. If you wired either from its guide to GPIO1 or GPIO3 (GPIO43 or GPIO44 on the S3, GPIO20 or GPIO21 on the C3, D1 on the Mega), move those wires to the pins the guide now gives.
- The NRF24L01's guides for the ESP32-S3 and the ESP32-C3 put two of its signals on one pin, CE with a data line and CSN with another, and said all checks passed. Each signal now has its own pin. If you wired a radio from either guide, move CE and CSN to the pins it now gives.
- On the Raspberry Pi, Pico and RDK boards, the GPS and Bluetooth modules were put on pins with no serial port. They now go to one.
- On the RDK S100, serial parts were put on the 16-pin header, which belongs to the board's separate real-time processor. They now go to pins 8 and 10, and the guide says which switch to set.
- The joystick's two sticks and its button, a motor's encoder, the rotary encoder's button and the DRV8825's DIR are now wired; the guides wired only power and called it done. On the six boards with no analog input, the joystick's guide now says its sticks can't be read.
- An LED strip on a Raspberry Pi or RDK board, and a servo on the RDK X5, go to the pins the board's own software can drive them from.
- The LD19's PWM pin is wired to ground, as its datasheet says to when it isn't used.

### Changed

- The Picture view looks better and is easier to read. Wires run round the parts in their own lanes instead of across them, each signal has its own jumper colour, and picking a wire fades the others. The parts are lit and cast shadows, sit closer together, and show warnings and Ready marks. Show flow, live wires and the presentation work in it too. The picture exports have the same new look.
- The DRV8833's and the VL53L0X's supply currents are now from TI's and ST's datasheets instead of estimates.

## 1.0.6 — 2026-12-13

### Added

- Connect it for me: select a part and Vizio proposes its wires, each one tried against all twelve checks before it is offered. You see the wires first and add them in one undo step. A pin it can't place is left with the reason: the check that turned it down, a servo or driver that needs its own battery, or a motor that needs a driver.
- Wiring guides at `/wiring/`: a page for each part on each board (574, in English and Chinese), worked out by the same code when the site is built. Each has the diagram, the wires pin by pin, what is left and why, starter code and a link that opens the wiring in the editor. A page says all twelve checks pass only when they do. The pages are plain HTML that needs no script, and they are in the sitemap.
- Picture view: see your design as the real boards and modules from above, with jumper wires to the actual pins, from the new Picture button (More on a phone). It is read-only, and works on shared links and in presentations. Export → Picture (PNG) and Picture (SVG) give a light printable picture, credited for the makers' board artwork.
- Pin positions from the makers' board files and datasheets for 23 parts. Where a pin's place isn't documented, its wire ends on a labelled "Wire ends" strip beside the part and is never guessed.
- Find the fault: twelve small robots, each wired with one fault that one of the twelve checks finds, in Help and on the empty design's start panel. Warnings stay hidden while you look, and the assistant waits; two hints (the check's name, then the app's own warning) and "Check my wiring" say when it is fixed, and done challenges are marked with the hints they took. A challenge is remembered on this device only, never in the design.
- Open a Wokwi project: Designs → "Open a Wokwi project" reads a `diagram.json` (a file or pasted text, in the browser, nothing sent) as a new design for twenty-odd Wokwi parts (the Uno, Nano, Mega and Pico 2, sensors, displays, an A4988 and more), folds a resistor in series with an LED into the LED, and gives the twelve checks the wiring to read. Its report names every part and wire left out and why; an ESP32 board is left out because Wokwi's documentation gives no pin list for one.
- An exported diagram (PNG and SVG) ends with the design's name, "Made with Vizio" and a QR code that opens the design read-only. A switch in the Export menu turns it off; a design too large for a code that scans gets the name and address without one.
- The 3D tab shows how much of the physics engine and the robot's model has loaded, instead of a line of text that doesn't move.
- The user guide's common questions cover the five new features, and the guide, the parts reference, the overview and Help link the wiring guides.
- The overview's sections arrive again as they are scrolled to, and once more when scrolled back to: headings draw a short accent rule, the lists of checks and limits slide in, the recordings swing in to face the reader, a card's title is underlined while pointed at, and the Open editor button glows slowly. The headline and the live demonstration are there from the first paint. All of it is off with reduced motion, and nothing is hidden in print or before the page's script has run.
- Four examples, one on each of the newer boards, so every board has one: GPS rover (Arduino Mega 2560, with a Bluetooth radio and a GPS module each on a serial port of its own), Motion camera (Raspberry Pi 4), Matrix sign (Raspberry Pi Pico W, with a level shifter for the 5 V matrix) and Distance gauge (ESP32-C3-DevKitM-1).
- Two parts in the catalog, simulated in the Console: the BH1750 light sensor (GY-302), read in lux with a Light level slider, and the DS3231 real-time clock, which counts from the moment the simulation starts and can be set from code. The Serial Monitor has `read lux`, `read clock` and `setclock`; the Python consoles have `lux()`, `rtc_time()` and `rtc_set()`. Both moved from the community parts.
- Vizio Lab runs the four newer boards too, so every board has it: the Raspberry Pi 4 in the Linux image, the Pico W in the MicroPython image (`Pin("LED")` works; no Wi-Fi or Bluetooth), the ESP32-C3-DevKitM-1 in the ESP32 image (its own pins, one core, no `Serial2` or `Wire1`; no real-firmware mode) and the Arduino Mega 2560 in the Arduino image, where the compiled sketch runs on an emulated ATmega2560 with all six timers, four serial ports and sixteen analog inputs.
- A printable case for the Mega 2560, the Pi 4, the Pico W and the ESP32-C3. The Pi 4's bench model is now drawn from its maker's drawing file, and its case has an opening under the board for the microSD card.
- Two serial warnings: on a Mega, a part's TX on a pin that can't receive; on an ESP32, more serial parts than the board has spare hardware ports (one on the C3). A part's TX and RX on two of the Mega's ports is flagged as on the Pi boards.
- The Pico W's on-board LED lights in the console and on the bench when code uses `Pin("LED")`.
- The LED matrix lights on the 3D bench, and `matrix_rows`, `lcd_text` and `oled_text` work in the Raspberry Pi and RDK consoles as well as MicroPython's.
- Seven parts, all simulated in the Console: the MG90S micro servo, the DRV8825 stepper driver (no logic supply pin, RST and SLP both held low until a pin takes them high), a 3S LiPo battery, a 9 V battery, the KY-018 photoresistor module, the KY-032 IR obstacle sensor and DFRobot's capacitive soil moisture sensor.
- Three examples: Plant monitor, Camera slider and Sun tracker.
- Four boards: the Arduino Mega 2560 Rev3, the Raspberry Pi 4 Model B, the Raspberry Pi Pico W and the ESP32-C3-DevKitM-1, each with its pins and figures from its maker's documents, pin setup code, a console (Serial Monitor on the Mega and the C3, MicroPython on the Pico W, gpiozero on the Pi 4) and a bench model.
- Two displays in the catalog, drawn while the console runs: the LCD 1602 with its I²C backpack (two rows of text) and the MAX7219 8×8 LED matrix (its 64 LEDs). The Serial Monitor has `lcd` and `matrix` commands and MicroPython has `lcd_text` and `matrix_rows`.
- A limit switch (micro switch) with COM, NO and NC: the checks know which pair is joined while it is released and which while pressed.
- Your own parts can have a driver's output (a pin a motor's terminal is wired to), so a driver board can be described and shared.
- Eight community parts to start the registry: ADS1115, DS18B20 probe, HX711, INA219, microSD breakout, TM1637 display, and the 28BYJ-48 stepper motor with its ULN2003 driver board.
- `npm run verify`: the checks CI runs, on your own machine (`npm run verify:quick` for the tests and type check alone), and a pre-push hook for pushes to `main` that a clone turns on with `npm run hooks`.
- `robots.txt` and a sitemap, and three more cards on the overview (Present and record, Community parts, Embed a design).
- Present: the diagram alone, read-only and full screen where the browser allows it, with a bar that steps through the parts one at a time (arrow keys, a clicker's keys, Esc), a pointer for an audience to follow, and "Copy presentation link", a share link that opens straight in this view.
- Record: a video of the tab through the browser's own screen recorder, with the microphone if chosen, then Save or Share. The video is made in the browser and nothing is uploaded; a recording stops by itself after 30 minutes.
- Full screen, beside the zoom controls with Present and Record (More in a narrow window).
- The parts library can be hidden in a wide window and brought back with the Parts button; the guide's and the parts reference's "On this page" list hides the same way. Both are remembered on the device.
- A finishing pass on the look: the brand gradient on the mark, Export and a line under the top bar, short opening motion for menus, cards and dialogs, library headings that stay in view, thinner scrollbars.
- The overview opens on a live demonstration: the obstacle-avoiding car drawn by the editor's own code, with three wiring mistakes to make on it and the warning each one raises, in the checks' own words. It also lists all twelve checks and every part in the catalog, each linked to the guide or the parts reference.
- The site works with no connection after one visit: a service worker keeps the editor, the overview, the guide and the parts reference.
- Export has "Embed code (HTML)": a frame for your own page that shows a read-only picture of the design with its warning count and a link that opens it in Vizio.
- Community parts: parts other makers have described and shared, kept in the repository (`community/parts/`) with a credit and the documents their figures came from, and listed from the parts library. Adding one puts a copy in your own parts. CONTRIBUTING says how to share one.
- A real board over USB: the Console tab's "Real board" button opens a serial monitor on your own board (Chrome and Edge on a computer), to read what it prints and send it lines. The diagram stays on the simulation.
- Links to Vizio show a preview picture and description where they are shared.
- Your own parts: a module Vizio doesn't have can be described in a short form (its name and pins, with the voltages and currents you know) from the end of the parts library, saved on this device, and placed, wired and checked like any part; its card says its figures were entered by hand. A design carries a copy of each one it uses, so a share link or JSON backup opens anywhere. Vizio Lab doesn't run a design with one yet.
- The overview shows the editor at work: four recordings made on the built-in examples (a missing wire caught, the Console simulating the car, the robot arm posed in 3D, and the tables and exports), each with a button that opens the same example; the app's own counts of examples, parts, checks and tutorials; and a grid of the remaining features. The recordings play only while on screen, and wait for their own control with reduced motion.
- An overview page at `/welcome.html` (also `/welcome`) for someone who has not opened Vizio yet: what it is, four of the checks, the steps from parts to a plan, and what it does not do, in English and Chinese. The site now opens on it: the editor moved to `/app`, the buttons on the overview, the guide and the parts reference go there, and a share link made when the editor was at the root still opens its design. Its sections arrive as they are scrolled to and again when scrolled back to, and the guide and the parts reference gained the same motion; all of it is off with reduced motion.
- A user guide at `/guide.html` and a parts reference at `/parts.html`: every part's pins and figures with links to the datasheets and guides they came from. Help links to both, and a part's card links to its entry.
- Examples have their own button in the top bar, opening a gallery of the eleven projects with the parts each one uses.

- Fourteen parts, all simulated in the Console: the BME280 weather sensor, VL53L0X distance sensor, HC-SR501 PIR, DHT22 and NEO-6M GPS; the PCA9685 16-channel servo driver and the DRV8833 motor driver; the N20 gear motor with encoder; a WS2812B LED strip, an LED with its resistor and a passive buzzer; a joystick, a potentiometer and a rotary encoder. A servo on one of the PCA9685's outputs moves when code writes the chip.
- Four examples: Bluetooth car, Pan-tilt camera, Weather station and Robot arm.
- The 3D view has controls of its own: pause, step and speed; a slider on every joint to pose the robot by hand; a Grab mode to pull a link and feel the servos pull back; and view options for wireframe, joint axes, contact points and a camera that follows a link.
- A Twenty-servo humanoid example: a Raspberry Pi 5 with four bus servo adapters, each on its own serial port and its own 12 V 5 A supply. The Pi 5 gained its serial ports 2 to 4 (GPIO4/5, 8/9, 12/13), a warning when a part's TX and RX are wired to two different ports, and pin setup code that names each port's device and the line that turns it on.
- SPI on every board (MOSI, MISO and SCK, from each maker's pin tables), with a warning when a part's SPI line is on a pin without it, and the NRF24L01 radio module (checks only; the Console does not simulate it yet).

### Changed

- Vizio Lab is 1.0.6: its companions know the BH1750 and the DS3231, and the Pico helper file gained `lux`, `rtc_time` and `rtc_set`.
- Vizio Lab is 1.0.5: its companions run the Mega 2560, the Pi 4, the Pico W and the ESP32-C3, and show a Pico's on-board LED.
- The ESP32-C3-DevKitM-1's price is its seller's ($9.95) and no longer an estimate.
- Two ESP32 serial parts each get their own hardware port in the pin setup code and the console's sketch.
- Vizio Lab is 1.0.4: its companions know the seven new parts, and the Arduino lab counts a DRV8825's steps.
- zod 4.6.7 and undici 8.13.1, for their security advisories.
- The overview page was rebuilt: every section is on the page from the start (nothing waits to be scrolled to, and its entrance motion is gone), and the overview, the guide and the parts reference share the editor's brand mark; the pulsing dot beside the guide's name is gone.
- On a phone the diagram fits with a smaller margin, so a design is drawn larger.
- The Arduino sketch the Console shows keeps its messages in program memory, so it leaves an Uno most of its RAM (the example car's sketch went from 56% to 13%).
- Vizio Lab images are version 1.0.3: a Raspberry Pi 5 with parts wired to its serial ports 2 to 4 gets `/dev/ttyAMA2` to `/dev/ttyAMA4` beside `/dev/ttyAMA0`.
- Vizio Lab images are version 1.0.2: the Pico helper file gained `climate` and `servo_driver`.
- Vizio Lab images are version 1.0.1, and the Console's `docker run` line now names that version, so copying it always starts the current image instead of an older one from Docker's cache. A Console connected to an older Vizio Lab says so and shows the command for the new one.
- The bottom panel is tabs at every width (Pin table, Parts list, Power), with a collapse button, a taller maximum (80% of the window; double-click the handle to toggle it) and your tab and collapsed choice remembered. The Console moved into it as a fourth tab, shown when a board is placed, with the board and parts in a column beside a full-height shell; Restart and Show code sit in the tab bar, and switching tabs keeps a Vizio Lab session connected. On a phone the board and parts column folds above the shell.
- A Pico 2 driving an A4988 or TB6612 input with the part's logic supply on the Pico's VSYS now gets a "may" warning: on USB VSYS can be up to 5 V, so the input may need about 3.5 V and the Pico sends 3.3 V. The fix is the Pico's 3V3(OUT). Rule 4's too-high text for VSYS now quotes it as "up to about 5 V" instead of "about 4.7 V".
- Level shifter, over-voltage: the fix now names a channel that is free (or, for a pin already on a shifter channel, "Move IO18 from HV1 to LV1, with LV on 3.3 V") instead of always HV1 and LV1. It no longer names a channel that is already wired or prints a pin to itself, and for pins at different levels it puts LV on the lowest one.
- Pull-up advice is worded for each board: INPUT_PULLUP on Arduino boards, `Pin.PULL_UP` on the Pico 2, gpiozero's Button on the Pi 5, and a 10 kΩ resistor to the pin's own level on RDK boards, whose internal pulls are undocumented. Pin setup code now says "8.2 kΩ or less" for a Pico 2 pull-down resistor instead of 10 kΩ.
- Level shifter: an ESP32 pin into a shifter's LV1 that also feeds an A4988 STEP with VDD on 5V now gets the too-low warning. Its fix is to wire the A4988's VDD to the ESP32's 3V3 when a fitting power pin exists; "Move STEP from LV1 to HV1, with HV on 5 V" appears only when no board power pin fits, or when the board drives the shifter's HV side (an Uno's D2 on HV1, LV1 on STEP). Fixes no longer name a channel that is already wired or print a pin to itself, and a shifter channel with nothing driving it no longer raises a warning.
- A shared link's top bar now stays on one row from 760 px: the read-only note shrinks with an ellipsis before any button is cut off, and its full text is in its tooltip.
- Dark mode: brighter reserved pin labels and a clearer board band on the diagram.
- Chinese wording fixes from the review: 复位 for reset, 条 as the measure word for 导线, 删除 for removing a wire, and the other suggested changes. Applied without a native-speaker review.
- Closing the assistant while it answers now stops the answer and keeps the part already written, with a note.
- On short phones the tutorial card folds to one row, and the diagram moves the step's pins into view above it.
- Chinese pin notes read naturally (`（N 脚）`, `DC 插座 ±`, `舵机 N …`, `总线 N …`, `信号`), sockets on parts say 接口, and a number setting shows its unit once. English and all pin data are unchanged.
- The phone smoke test now runs the hands-on tutorial by touch, from Start to Finish, in English and in Chinese.
- A load on too low a rail, such as a relay on the ESP32's 3V3, now gets one warning (move it to the right rail) instead of two with fixes that disagree, and no short-runtime note for its battery until it moves. When several loads are on too low a rail, the suggested supply suits every one of them and can carry them all; when no one voltage suits them all, the fix says to give each its own supply.
- Show flow now moves the wires beside a push button or relay, such as a sensor's power wire on the same 5V as a button leg. A wire moves only if it runs the same way with the switch open and closed; the switch's own wires stay still.
- The A4988's RST/SLP to-finish note now says to wire them to a board pin you set HIGH in code, not to a logic-high pin: wired to the board's 5V as that suggested, the pins raised a power-wrong-place warning.
- The overview, guide and parts pages no longer scroll sideways in a window between about 480 and 590 pixels wide: the header's text links now go below 640 pixels, where they stopped fitting (the footer has them).

### Added
- Vizio Lab for every board: one companion image per board family. The Uno and Nano run the real compiled sketch on an AVR emulator (arduino-cli + avr8js); the ESP32 boards build with arduino-cli against a native core that drives the diagram's parts; the Pico 2 runs real MicroPython with its `machine` module; the Linux boards gain cameras (picamera2, pyrealsense2, hobot_vio, rpicam commands), power readings and two-way serial devices. The panel connects to the board's family (ports 7340–7343) and shows that family's `docker run` line.

- The Console's parts grow: a Waveshare Bus Servo Adapter with STS3215 servos (the real Feetech packets, ID, position, speed; a 360-degree dial on the diagram), an HC-05 Bluetooth module (data mode and AT commands; paired and message knobs), every camera (a synthetic scene with light and distance knobs; a thumbnail on the diagram) and the power parts (volts and load; batteries have a charge knob). In the Python consoles, `vizio.bus_servo(id)` with `.position()`, `.degrees()`, `.move(pos, speed)` and `.ping()`, `vizio.bluetooth.send()`, `.lines()` and `.at()`, `vizio.camera.capture()`, `vizio.battery()` and `vizio.rail()`, plus `machine.UART` on the Pico 2 and `serial.Serial` on the Pi 5 and RDK boards; real MicroPython gets the same `vizio` helpers as real code over `machine.UART`. The Serial Monitor's sketch has a `servo <id> <pos>` command (SCServo's `WritePosEx` and `ReadPos`) and a `bt <text>` command that prints the phone's lines as they arrive. Readings are simulated.
- A ready glow: a part that is wired, powered and clean glows in its own colour (LiDAR teal, cameras pink, servos orange, supplies green, and so on), the glow pulses and the part's icon runs by kind (a gear spins, a servo sways, a sensor blinks, a board breathes); its card says "Ready". Screen only; exports are unchanged, and reduced-motion settings stop the animation.
- The Console (top bar; More on a phone): a simulated board in a side panel with the parts wired to it, scene knobs (distance, tilt, a pressed button, a dark surface) and device badges on the diagram. A Serial Monitor printed by a real sketch for the Arduino boards, a Python REPL for the Pico 2, the Pi 5 and the RDK boards, and real MicroPython for the Pico 2 (the official WebAssembly port in a worker, with a Program editor, Run and Stop). It sees through a ready level shifter.
- Examples under Designs: seven ready projects, one per board family (Obstacle-avoiding car, Servo radar, Stepper turntable, Line follower, Tilt display, LiDAR scanner, Vision robot head), each with no warnings and every part ready; opening one makes your own copy.
- Vizio Lab: the Console's real mode for the Raspberry Pi 5 and the RDK boards. A companion runs in a Docker container on your own computer (`lab/`, `docker compose -f lab/compose.yaml up --build`); the panel finds it on 127.0.0.1 and shows a real terminal, a bash shell as the board's user with the pin setup code in its home. Python there (gpiozero, RPi.GPIO, Hobot.GPIO, smbus2, pyserial, `i2cdetect`) sees the diagram's parts through Vizio's device models, and an LD19 LiDAR streams real frames into the board's UART device. The companion accepts connections only from Vizio's own pages, re-validates every design, and the shell cannot reach your computer. A design edit keeps the shell; Restart reboots the board.
- A site icon: the top bar's pin-dot mark as the browser tab's favicon (it follows the system theme), with a home-screen icon and web manifest for phones.
- A problem warning when pressing a button or switching a relay puts a supply above the pin's limit onto a board pin, such as a Pico 2 pin to VBUS, a Pi 5 or ESP32 pin to 5V, or an Uno pin to a 7.4 V battery. The fix wires the switch to GND instead and turns on the pin's pull-up. Pin setup code gives the same advice for such a pin instead of suggesting a pull-down.
- A to-finish note when a level shifter channel feeds an input but nothing drives it, such as LV1 wired to an A4988 STEP with nothing on HV1.
- A to-finish note when a button or relay joins an Uno, Nano or Pico 2 pin to a supply: those pins have a pull-up but no usable pull-down (the Pico 2's is unreliable on some chips, RP2350 erratum E9), so the pin reads random values while the button is up. The fix wires the button to GND with the pull-up on, or adds a resistor to GND (8.2 kΩ or less on the Pico 2).
- Dark mode: choose Light, Dark or Match system from the theme button in the top bar (More on a phone). The choice is remembered on this device, Match system follows the system as it changes, and the page opens in the right theme with no flash. The diagram turns dark on screen, with each wire type keeping its colour and dash; exports and the printable summary stay light.
- A problem warning, switch-short, when pressing a button or switching a relay would join a supply to ground or to another supply, such as a relay with COM on 5V and NO on GND, or one that shorts at rest through NC. When the button is also read by a board pin, the fix says how to rewire it for INPUT_PULLUP, moving the wire to a pin with a pull-up when the pin has none (ESP32 GPIO34–39).
- A warning when an ESP32 GPIO34–39 pin reads a button with nothing to hold its level: those pins have no internal pull-up or pull-down, so the input floats while the button is up. The fix names free pins that have one, or a 10 kΩ resistor.
- A warning when a board's logic high is too low for an A4988, TB6612 or L298N input, such as an ESP32 into an A4988 with VDD on 5V, which needs at least 3.5 V. One warning names every input of that part it affects, and the fix moves the part's logic supply to a board pin that suits, or adds a level shifter.
- Pin setup code names the I²C bus where it is confirmed: a working `I2C(0, …)` line on the Pico 2's GP4/GP5, bus 1 on the Pi 5's GPIO2/GPIO3, and the controller on RDK boards. It says so when SDA and SCL are on different buses or one is missing.
- Assistant, in the top bar (under More on a phone): ask questions about your design, its warnings and its pin table, using your own key with the provider you choose. It is off until opened, nothing is sent before you press Send, the key stays in memory unless you opt in to remembering it, and its code is loaded only when you first open it.
- Pin setup code, in the Export menu: for a board in your design, the wired pins as constants and modes in the language of that board (Arduino C++ for the Uno, Nano and ESP32s, MicroPython for the Pico 2, gpiozero for the Pi 5, Hobot.GPIO for the RDK boards), to copy or download. Check each pin against your board.
- Six new parts: a 6x6 mm push button, an SSD1306 OLED display (I²C), an HC-05 Bluetooth module, a 5 V one-channel relay module, an A4988 stepper driver and a NEMA 17 stepper motor, each with Chinese text.
- A problem warning, switch-same-side, when both wires on a push button go to legs that are joined inside it, so pressing changes nothing. It replaces only the problem warnings the button itself causes; other problems on the same wires still show.
- Four more hands-on tutorials (Drive a motor, Power a board from a battery, Move a servo, Read an I²C sensor), chosen from a Tutorials list that Help now opens (More → Tutorial on phones), with a done mark on each finished one. Smoke tests in the desktop, phone and Chinese projects cover them.
- A JD / Taobao switch beside the USD / ¥ switch in the parts list: Buy links, the CSV and the summary search the chosen shop, remembered per browser. JD stays the default.
- Show flow: a top-bar button (in More on phones) animates which way power and one-way signals run along the wires, with a still arrowhead under reduced motion. It is off by default, remembered, and never appears in exports.
- A to-finish note when a battery lasts under 30 minutes at typical draw, and a matching warning mark beside its runtime on the Power tab.
- A Simplified Chinese interface: a 中文 / EN switch in the top bar covers the whole app (warnings, part descriptions, tables, exports and the tutorial). The app starts in Chinese when the browser's language is Chinese, and English is unchanged. A zh project in the smoke test covers it.
- A phone view: touch pan and pinch, tap one pin then another to wire, a one-row top bar with a More menu, a pin list, and a bottom sheet for the selection. The tutorial says "tap" when you use a finger. A phone project in the smoke test covers it.
- A browser smoke test (Playwright, Chromium) that runs the tutorial, the exports and the share link against the built site, in CI and with `npm run smoke`.
- A hands-on tutorial that walks you through wiring a Uno and an HC-SR04, step by step with a highlight on each target. Start it from the offer on first launch or the Tutorial button.
- A Power view in the bottom panel: per supply, each load's typical and peak current, what the supply can give, and how long a battery lasts.
- Typical draws and rail feeds for every board and part.
- A battery capacity setting.
- A Power section in the HTML summary.
- ¥ RMB prices for every part and cable, every price above ¥0 is the USD price times 6.7459 (the PBOC USD/CNY central parity fixing of 2026-09-22, via a secondary report), so all are estimates, marked *.
- A USD / ¥ switch in the parts list, with your own price overrides kept per currency.
- Buy links on each part (for now all JD searches; no official shop links yet), in the parts list, the CSV and the HTML summary.
- The CSV parts list and HTML summary follow the chosen currency; the ¥ CSV adds an Estimate column.

## 1.0.0 — 2026-11-06

The first release of the maker app, rebuilt from scratch on 2026-11-02 (the old mobility app is at the tag `v0-mobility`).

### Added

- A parts library of 38 real boards, motors, drivers, sensors, cameras, power parts and helpers, every pin figure sourced from its datasheet or official pinout.
- A wiring diagram with pin-to-pin wires and port-to-port cables (camera, USB, power and bus sockets).
- Nine live checks with plain-language problem, why and fix: motor on a board pin, voltage mismatch, power into the wrong place, too much current from the board, missing common ground, two outputs fighting, unfinished parts, wrong pin capability and plugs that don't fit.
- A pin table, a parts list with prices and a total, and exports: CSV, JSON backup, diagram SVG and PNG, and an HTML summary.
- Autosave in the browser with several designs, undo and redo, and a read-only share link that carries the whole design in the URL fragment.
- The obstacle-avoiding car example.
- An MIT licence, CI, and contributing and security guides.
