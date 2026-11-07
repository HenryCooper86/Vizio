# Vizio: more tutorials

Date: 2026-11-08. Base: main at 5415c4c.

## Why

The one hands-on tutorial (Uno + HC-SR04) teaches the core loop: add parts, wire pins, read a warning, fix it, read the pin table. Beginners' next questions are about motors, batteries, servos and I²C sensors. These are also where most real wiring mistakes happen. Four short tutorials, each built around one idea, get makers there with Vizio's own warnings as the teacher.

## Decisions the owner made (2026-11-08)

1. **Four new tutorials:**
   - **Drive a motor:** battery → L298N → TT gear motor, with the Uno on the driver's inputs. The point: motor power is separate from logic power, the grounds are shared, and a motor never goes on a board pin.
   - **Power a board from a battery:** a battery pack to the Uno's VIN and GND (6×AA; see the settled calls), then the Power tab's runtime. The point: VIN versus 5V, and reading the power budget.
   - **Move a servo:** an SG90 with its signal on a PWM pin, powered from its own pack (see the settled calls). The point: PWM-capable pins, and a servo's own supply.
   - **Read an I²C sensor:** an MPU-6050 with SDA and SCL on the board's fixed I²C pins (Uno A4/A5), plus power and ground. The point: I²C uses fixed pins.
2. **Picking one:** the Help (Tutorial) button opens a **list** of all five tutorials. Each entry has a title, a one-line description, a done mark, and an "in progress" mark for the one running. The first-visit offer still starts the first tutorial.
3. **Release.** As every round: push and deploy once the final review passes.

## Principles (from the first tutorial, kept)

- **Steps follow the design, not a script.** Each step's condition is checked against the current design, so undo and working out of order behave as they do today. A wrong wire holds its step with a hint, and the pins are strict.
- **True to the checks.** Each tutorial has a test that runs its scripted design through `runChecks` at every step and pins the warnings expected there. If a rule or a part's data changes so that a tutorial would describe a warning that doesn't happen, CI fails.
- **Real warnings only.** Where a tutorial has a "read the warning" step, that warning must be the one the real checks give at that point, quoted live (as step 5 of the first tutorial does).
  - **Drive a motor:** the natural teaching warning is the missing shared ground: the Uno and the L298N's grounds aren't joined until the maker does it.
  - **The other three** may use the to-finish note for a pin not yet wired, or no warning step at all.

  Which warnings each tutorial actually gets is settled by running the checks, never by assumption.
- **Clean finish.** Every tutorial ends with no warnings at all.
- **Text from the catalog.** Part names and pin labels come from the catalog through `pinLabelText`. All copy exists in English and Chinese, following the house voice and the glossary.
- **Settings.** Tutorials use the parts' default settings. The exception is a step that tells the maker to change a setting, such as turning off the Uno's "Powered by USB" in the battery tutorial so the pack is what powers it. A step like that is checked against the design's settings too.

## The engine

- **Data-driven tutorials.** A `TutorialDef` describes each tutorial: id, title, one-liner, design name, the parts it uses (by key and catalog type), and an ordered list of steps. The step kinds are:
  - add a part
  - wire a group of pin pairs (any ground counts where a pair says "ground")
  - change a setting
  - read the warning (a fix that completes a pair)
  - look at a panel (pin table, parts list or Power tab), finished with Next
  - finish

  The existing `tourState` and `tourCopy` take the definition. The first tutorial is ported to this shape, and its behaviour and copy must stay **byte-identical**: every existing tutorial test passes unchanged.
- **Ids:**
  - `first-wiring` (the existing one)
  - `drive-motor`
  - `battery-board`
  - `servo`
  - `i2c-sensor`
- **Design names**, each numbered " 2", " 3" when taken, as today:

  | Tutorial | English | Chinese |
  |---|---|---|
  | first-wiring | My first robot | 我的第一个机器人 |
  | drive-motor | Motor practice | 电机练习 |
  | battery-board | Battery practice | 电池练习 |
  | servo | Servo practice | 舵机练习 |
  | i2c-sensor | I²C practice | I²C 练习 |
- **Memory.** `vizio-maker-v1:tutorial` gains `done?: string[]` (tutorial ids finished) and records which tutorial is running.
  - An old record whose `running` is a bare design id reads as `first-wiring`, so it needs no migration step and nothing is lost.
  - `answer` keeps its meaning for the first-visit offer.

## The list

- **Help** opens a small dialog: "Tutorials" / 「教程」. It lists the five tutorials in the order above. Each entry shows its title and one-liner, a ✓ when done, and "In progress" / 「进行中」 for the running one. Choosing one starts it, the same way Start works today: a new design, with the open one kept.
- **Choosing a different tutorial** while one is running ends the current one quietly and starts the new one. Choosing the running one closes the list and focuses its card.
- **On a read-only shared design**, Help stays disabled, as today.
- **Phones:** the list is reached from More → Tutorial and fits at 360 px.

## Tests

- **Engine:** the existing first-tutorial tests pass unchanged. Add a definition-level test that each tutorial's steps all exist and every part type and pin id it names exists in the catalog.
- **Per tutorial:**
  - a `runChecks` walk pinning the warnings at every step, ending with no warnings
  - English and Chinese copy for every step, with no stray English and catalog names carried through
  - an App test that walks it to the finish card with keyboard wiring
- **List and memory:** opening, the done marks after finishing, in progress, switching tutorials, the old record format, and the read-only disabled state.
- **Smoke:**
  - desktop runs each new tutorial end to end with real drags
  - the `zh` project runs Drive a motor in Chinese
  - the phone project opens the list from More and starts one

## Settled after the builder check *(Claude's calls)*

A probe ran each tutorial through `runChecks` step by step. These calls follow from it:

1. **6×AA, not 4×AA, for the battery and motor tutorials.** A 4×AA pack gives 6 V. The Uno's VIN and the L298N's +12V both need at least 7 V, so `power-wrong-place` would never clear. The `aa-pack-6` pack (9 V) ends clean in both.
2. **The servo gets its own 4×AA pack.** An SG90 can stall at about 825 mA. That is more than the Uno's 5V gives (400 mA on USB, 120 mA on VIN), so a servo on the Uno's 5V gets `too-much-current`. The tutorial's point becomes "PWM pin for the signal, and its own supply for the power".
   - Wiring: the pack's + to the servo's V+, its − to the servo's GND, D9 to Signal, and the Uno's GND to the servo's GND.
   - The 6 V pack sits inside the SG90's 4.8–6 V range. It ends clean.
   - There is no warning step. A wrong pin such as D8 is held by the strict-pin hint, as today.
3. **The motor tutorial wires all four inputs.** With the enable jumpers fitted (the default), the L298N's IN3 and IN4 are required, so the to-finish note asks for them.
   - Wiring: D7→IN1, D8→IN2, D4→IN3, D5→IN4, OUT1→M+, OUT2→M−.
   - The copy says the second channel's inputs get pins too, so that channel can't switch on by itself.
4. **The motor tutorial's step order puts the signal wires before the Uno's ground wire.** The order is:
   1. the battery's + and − to the L298N
   2. the motor wires
   3. the four inputs
   4. the "read the warning" step, quoting `missing-ground` live
   5. the fix: the Uno's GND to the L298N's GND

   In this order the warning appears at the first input wire and clears at the ground wire. No other warning shows at any step, apart from the to-finish notes. The Power tab's 6×AA peak (about 1.6 A against 1 A available) raises no warning and is not mentioned.
5. **The battery tutorial wires first, then turns off "Powered by USB".**
   - The order is: 6×AA + → VIN, − → GND, then the setting, then the Power tab.
   - Turning USB off before wiring gives a passing "has no power" note. The steps follow the design, so this is harmless.
6. **I²C wiring:** 5V → VCC, A4 → SDA, A5 → SCL, Uno GND → GND. It ends clean with no warning step.
7. **Memory format:** `{ answer?, running?: designId, tutorial?: TutorialId, done?: TutorialId[] }`.
   - A record with `running` and no `tutorial` means `first-wiring`.
   - `done` survives finish, skip and a quiet end. Skipping never adds or removes a done mark.
   - Ids in `done` that aren't known are dropped on read.
8. **Step counts are per tutorial.** The first tutorial keeps "Step N of 6"; each new one shows its own count.
9. **The first-visit offer** keeps today's rule: it shows only while `answer` is unset.

## Left to the builder

- The exact copy, within the voice and glossary.
- Any wiring detail not fixed above, as long as each tutorial gives its intended teaching warning and finishes clean.
- How the list is built. Reuse the Designs dialog's pattern.
