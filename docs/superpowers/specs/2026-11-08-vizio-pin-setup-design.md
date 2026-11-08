# Vizio: copy pin setup as code

Date: 2026-11-08. Base: main after the new parts round.

## Why

After wiring, the maker's next step is code, and the first lines of that code are the pin numbers. Copying them by hand from a pin table is where "I wired D9 but wrote 10" happens. Vizio already knows every wire, so it can write those lines for them.

## Decisions the owner made (2026-11-08)

1. **One language per board**, the one people actually use on it:
   - Arduino C++ for the Uno, Nano, ESP32 and ESP32-S3
   - MicroPython for the Pico 2
   - Python with gpiozero for the Raspberry Pi 5
   - Python with Hobot.GPIO for the RDK X3, X3 module, X5 and S100
2. **Release** as every round.

## Research

`/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/code-research.md` has the citations.

## What it writes

A pure function `pinSetup(design, boardPartId, lang): { code, filename, language }` in `src/export/pinSetup.ts`.

### Pin numbers

These are the core, and must never be wrong:

| Board | Number written | Taken from |
|---|---|---|
| Uno, Nano | `9` for D9, `A0` for A0 | label `Dn` → `n`, `An` → `An` |
| ESP32, ESP32-S3 | GPIO number (`32`) | id `gpioN` |
| Pico 2 | GP number (`Pin(15)`) | label `GPn (pin m)` → `n` |
| Raspberry Pi 5 | BCM number (gpiozero default, `17`) | label `GPIOn (pin m)` → `n` |
| RDK boards | physical header pin with `GPIO.setmode(GPIO.BOARD)` (`11`) | id `pinN` |

- **A test covers every `io` pin of every board:**
  - the mapping gives a number
  - numbers are unique per board
  - the Pi number equals the label's GPIO number
  - the RDK number equals the physical pin
  - the Pico number equals the label's GP number

  Hand-checked spot values are pinned:
  - Uno D9→9, A4→A4
  - ESP32 IO32→32
  - Pico GP15
  - Pi GPIO17 is pin 11
  - X5 pin 11
- **A board pin with no number** (anything the table can't parse) is never guessed. It's left out, with a comment naming it.

### Which lines

For each wire with one end on the chosen board's `io` pin and the other end on another part:

1. **A constant.** Its name is the part plus the pin label, ASCII upper snake case (`HC_SR04_TRIG`).
   - The name comes from the part's display name if that's ASCII, otherwise from the catalog name.
   - Names are unique per board (`_2`, `_3`), and at most 32 characters.
   - A trailing comment says what it connects to, using the display name and pin label in the chosen language: `// HC-SR04 · Trig`.
2. **A mode**, from the other end's pin kind:

   | Other end | Mode |
   |---|---|
   | `input` (the board drives it) | output |
   | `output` | input |
   | `contact` (a button) | input with pull-up |

   - **ESP32 input-only pins** (no `out` capability) never get an output or pull-up mode. Contacts there get plain input and a comment: add a 10 kΩ pull-up.
   - **RDK:** Hobot.GPIO documents no pull-ups, so contacts get `GPIO.IN` and the same comment.
   - **Per language:**

     | Language | Output | Input | Pull-up |
     |---|---|---|---|
     | Arduino | `pinMode(X, OUTPUT)` | `INPUT` | `INPUT_PULLUP` |
     | MicroPython | `Pin(X, Pin.OUT)` | `Pin.IN` | `Pin.PULL_UP` |
     | gpiozero | `DigitalOutputDevice(X)` | `DigitalInputDevice(X)` | `Button(X)` (its default is a pull-up) |
     | Hobot.GPIO | `GPIO.setup(X, GPIO.OUT)` | `GPIO.IN` | — |
3. **Bus pins get a constant and no mode.** I²C is detected the same way the flow animation does (ruling R68): a pin with `pullUp`, `needs` I²C, or labelled SDA/SCL/XDA/XCL. Serial is a pin that `needs` a UART capability, or whose label is TX/RX/TXD/RXD.
   - Instead of a mode, one comment line per bus, all as comments so nothing fails to compile:
     - **Uno/Nano:** "I²C: `Wire.begin()` uses A4/A5"; "serial: `Serial` uses D0/D1, other pins need SoftwareSerial".
     - **ESP32:** `Wire.begin(SDA_CONST, SCL_CONST)`.
     - **Pico:** `I2C(bus, sda=Pin(..), scl=Pin(..))`. The bus id is derived from the SDA pin only if the builder confirms the RP2350 GPIO function table from Raspberry Pi's datasheet; otherwise the comment says to check the bus id.
     - **Pi 5:** `SMBus(1)` / `/dev/i2c-1` for header pins 3/5, only if confirmed; otherwise "run `ls /dev/i2c*`".
     - **RDK:** "run `ls /dev/i2c*`".
4. **Not written:**
   - power and ground wires
   - wires between two boards (one comment: "connects to <board>")
   - `motor-in` pins on a board pin (the design already warns: one comment)
   - `reserved` pins

### The file

- **A header comment** (in the chosen language) gives:
  - the design name
  - the board
  - "Made by Vizio from your wiring. Check each pin against your board before running."
  - if the design has problems or to-finish notes, how many, and "fix them first"
- **Then** the constants, then a minimal skeleton:
  - **Arduino:** `void setup() { …modes… }` and an empty `void loop() {}`
  - **MicroPython/Python:** the imports, the pin objects, and a `# your code here` comment
- **Comments** follow the interface language, through `src/i18n/export.ts`. Code and identifiers stay ASCII.
- **Filename:** `<design name>-<board>.ino` or `.py`, using the existing safe-filename helper.

## Where it shows

- **Export menu:** "Pin setup code…" / 「引脚设置代码…」.
- **The dialog:**
  - **Board picker:** a board picker when the design has two or more boards. A design with none says "Add a board first." and shows no code.
  - **Code:** a read-only `<pre>` of the code, with its language named.
  - **Copy:** copies the code to the clipboard and confirms "Copied".
  - **Download:** saves the file.
  - **Escape** and the close button close it, and focus returns to the menu button.
- **Phones:** the dialog fits at 360 px with the code scrolling sideways. It's reached through More → Export, as the other exports are.
- **Read-only shared designs** can use it. It's an export and changes nothing.

## Anti-goals

- A wrong pin number, or a guessed one.
- Code that claims more than the wiring shows:
  - no library-specific driver code (no `Servo.attach`, no OLED init)
  - no timings
  - no pull-ups on pins that don't support them
- Changes to the other exports.

## Tests

- **The mapping table test above.**
- **Golden outputs** for the example car (Uno) in English and Chinese.
- **One small design per language:**
  - a Pico 2 with a button and the OLED
  - a Pi 5 with an HC-SR04
  - an RDK X5 with a relay
  - an ESP32 with a button on GPIO34 (input only: the comment, no pull-up)
- **Generated Python parses:** a vitest runs `python3 -c "import ast,sys; ast.parse(sys.stdin.read())"` on every generated Python file. It's skipped with a clear message if `python3` is missing; CI has it.
- **Arduino structure:** balanced braces, `setup` and `loop` present, and every constant used once in `setup`, unless it's a bus pin.
- **Names:** Chinese display names fall back to catalog names, duplicates get suffixes, and the length is capped.
- **UI:**
  - the menu item, the board picker, Copy (mocked clipboard), Download, Escape and focus
  - the Chinese labels
  - a phone e2e opens it from More

## Settled after the builder check *(Claude's calls)*

1. **One constant per board pin, not per wire.**
   - **Partner pins:** follow the board pin's net (`buildNets`). The partner pins are every pin on that net that isn't on a board.
   - **The name** comes from the first partner pin in design order (part plus that pin's label), never from the board's label. So an RDK relay reads `RELAY_IN`, not `RELAY_40PIN_GPIO0`.
   - **Mode from the partners:**

     | Partners on the net | Mode |
     |---|---|
     | any `input` and no `output` | output |
     | any `output` and no `input` | input |
     | contacts only | pull-up |
     | `input` and `output` both | constant only, comment "this pin's net has both inputs and outputs" |
     | a `shifted` level-shifter channel | constant only, comment "goes through the level shifter; set the mode for the part on the other side" |
     | an `io` pin of another board | constant only, comment "connects to <board> · <pin>" |

   No direction is ever guessed.
2. **Nano A6/A7** (`analogOnly`) get the constant, no mode, and the comment "analog input only: use analogRead(A6)". The design's own warning still stands.
3. **Board pins without a number** are listed in one comment ("not in this code: …") and get no constant. That covers the S100's `mcuN` pins, which aren't on the 40-pin header. The mapping test exempts exactly those and asserts they show in that comment.
4. **Uno and Nano numbers come from the id:** `dN` → `N`, `aN` → `AN`. The Nano's D0/D1 labels are `D0/RX` and `D1/TX`. Language is keyed on the real part ids; the builder lists all ten.
5. **Bus pins** are decided by the partner pins only:
   - **I²C:** flow.ts's I²C test, exported and shared.
   - **Serial:** `needs` a UART capability, or the label is TX/RX/TXD/RXD.

   The board pin's own caps or label don't count. A relay on an RDK's pin 3 gets a normal mode.
6. **Bus comments ship as the safe fallbacks.**
   - **Pico:** "machine.I2C(…, sda=Pin(4), scl=Pin(5)): check which I2C bus (0 or 1) these pins belong to on the Pico pinout".
   - **Pi 5 and RDK:** "run `ls /dev/i2c*` to find the bus".

   The Uno/Nano and ESP32 comments stay as above (high confidence).
7. **The dialog's open state** lives in `ExportMenu`, built the way `TutorialsDialog`/`DesignsDialog` are. Focus returns to the Export button.
