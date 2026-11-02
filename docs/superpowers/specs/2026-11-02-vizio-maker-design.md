# Vizio for makers: design

Status: draft for the owner's approval
Date: 2026-11-02
Replaces the direction in `2026-10-09-vizio-design.md` and every later spec. Those stay in git history as the record of the old mobility app.

## Why this exists

The owner stopped working on Vizio because it got too big and confusing. In ten days it went from "draw a vehicle concept for a proposal" to about 88,000 lines covering 3D, physics, robot joints, an AI assistant, engineering review reports, requirements tracking and decision tables. It stopped feeling like one idea.

This restart goes back to a single idea:

> **A maker with a robot idea plans it in Vizio and leaves with a clear design: a parts list and a wiring diagram with exact pins, checked for mistakes, that they can share with a friend by link.**

The person is a hobbyist or student building with boards like Arduino, Raspberry Pi and ESP32, plus servos, DC motors and sensors. They have a robot in their head (a robot car, a line follower, a small arm) and don't yet know exactly which parts they need or how to wire them. They want to get it right before buying parts and plugging things in.

Today they use separate tools that don't talk to each other: Tinkercad for shape or circuits, Fritzing for wiring, a spreadsheet for the parts list. **Vizio's difference is one design with linked views.** Add a part once and it's in the wiring and the parts list. Wire it wrong and Vizio explains how to fix it.

## Success

v1 is done when the owner can:

1. Open Vizio and design an **obstacle-avoiding robot car** from scratch (Arduino Uno, L298N motor driver, two TT gear motors, HC-SR04 distance sensor, battery pack).
2. See the warnings catch real beginner mistakes along the way, and fix them using the explanations.
3. Finish with no warnings left, a complete pin table and a parts list with a total.
4. Send a link to a friend, who opens it and sees the same design.

## Goals (v1)

- A small library of **real maker parts with their real pins**.
- A **wiring diagram** where you connect pin to pin.
- An automatic **pin table** listing every wire, pin to pin.
- An automatic **parts list** with quantities, approximate prices and a total.
- **Wiring warnings** in plain language that point at the problem and suggest a fix.
- **Autosave** in the browser, **share by link**, and **export**.
- One ready-made **example design** (the obstacle-avoiding car).

## Non-goals (v1, possibly later)

These are on the v2 list. Don't build them now, but don't make them impossible:

- **"Real look" wiring:** the same wiring drawn with realistic part pictures, Fritzing-style. It must render from the same data as the block diagram, so v1's data model needs no change to support it. Each part will need artwork with pin positions.
- **3D view** of the robot.

Out entirely, unless the owner brings them back:

- Accounts, sign-in, a server or a database
- An AI assistant
- Vehicles (cars, drones, motorcycles) and the automotive/Horizon/D-Robotics catalogs
- Engineering review reports, requirements, decisions, evidence, revisions, comments
- Physics, simulation, robot joints, materials
- Code generation, circuit simulation, breadboard/PCB layout
- Uploading your own parts

## Anti-goals

These would make v1 a failure even if every feature works:

- **Too big or confusing again.** If a new maker can't understand the screen within a minute, or the code grows features nobody asked for, the restart has failed. When in doubt, leave it out and add it to the v2 list.
- **Wrong pin data.** A maker who wires a real board from Vizio's diagram and finds a pin was wrong will stop trusting it. Every pin, voltage and current figure must come from the part's datasheet or official pinout, with the source recorded.
- **Warnings that nag or block.** Warnings explain and suggest. They never stop the maker from placing a wire or saving, and they never claim the design is guaranteed safe.

## The screen

One screen, three areas (the owner chose this layout from mockups):

```
┌──────────────────────────────────────────────────────────────┐
│ Vizio · Robot car            [Undo][Redo]  [Share] [Export]  │
├────────────┬─────────────────────────────────────────────────┤
│ Parts      │                                                 │
│ [search ]  │            Wiring diagram                       │
│ Boards     │   (blocks with real pin names, color-coded      │
│ Motors     │    wires, pan + zoom)                           │
│ Drivers    │                                     ⚠ 2 problems│
│ Sensors    │                                                 │
│ Power      │                                                 │
├────────────┴─────────────────────────────────────────────────┤
│ [Pin table] [Parts list]        (bottom panel, resizable)    │
│ Uno D5 → L298N IN1 · signal   |  Arduino Uno ×1   ≈ $  …     │
└──────────────────────────────────────────────────────────────┘
```

- **Left: parts library.** Grouped by Boards, Motors, Drivers, Sensors, Power, with search (name and common words like "ultrasonic", "distance"). Click or drag a part to add it.
- **Center: wiring diagram.** See "Wiring diagram" below.
- **Bottom: pin table and parts list.** Both are generated from the design and can't be edited directly, except for prices (see below). Builder's call: two tabs, or side by side when there's room.
- **Warnings badge** on the diagram shows the count. Clicking it opens the list. Clicking a warning highlights the wire or part involved.

Desktop and laptop are the main target. On phone width, a shared link must be readable (diagram, pin table, parts list). Editing on a phone doesn't need to be comfortable. *Claude's call.*

## Wiring diagram

Style: **clean blocks with real pin names** (option A from the mockups).

- Each part is a box showing its name and its pins, labeled as on the real board (`D5`, `5V`, `GND`, `IN1`, `Trig`, …). Pins sit on the box edges. Builder's call on how to arrange them, but keep the board's natural grouping (an Uno's digital header together, for example).
- Make a wire by dragging from one pin to another. Builder's call whether click-pin-then-click-pin also works, but some keyboard-accessible way to connect two pins is required.
- Wire colors by type: **power red, ground black/dark, signal green**. The type comes from the pins, so the maker never sets it. Builder's call on the exact colors, but they must stay distinguishable for common color blindness, so add a line style or label too.
- Parts can be moved, renamed ("Left motor"), duplicated and deleted. Deleting a part removes its wires.
- Pan and zoom, plus fit-to-content.
- Undo/redo for every design change. A drag counts as one step.
- Selecting a pin or wire shows what it is (e.g. "D9 · digital, PWM, 5 V logic").
- Multiple wires on one pin are allowed (common for GND and 5V).

## Pin table

Generated from the wires. One row per wire: **From** (part + pin), **To** (part + pin), **Type**. Sorted so it reads as a build checklist, grouped by board. Builder's call on the exact order. It's included in exports and share views.

*Claude's call:* the pin table can also list each board's free pins, since that helps when choosing where to connect next. Keep it if it's cheap and stays readable.

## Parts list

Generated from the parts on the diagram: part name, quantity, approximate unit price, line total and grand total.

- Prices are **typical approximate prices in USD, marked "approx."** They're stored with the catalog. The maker can override a price in their design, and the override is saved and shared. *Claude's call.*
- No shop links in v1. No automatic extras like jumper wires. *Claude's call.*

## Wiring warnings

Warnings appear live as the design changes. Each one has:

- what's wrong, in one plain sentence naming the parts and pins
- why it matters, in one sentence
- how to fix it, as a concrete suggestion
- a link to the wire or part (clicking it highlights them)

Example: *"The TT motor is wired straight to Arduino pin D5. Arduino pins can't supply enough current for a motor and the board can be damaged. Put an L298N motor driver between them: D5 → IN1, and the driver's OUT1 → motor."*

v1 rules (the builder may refine the wording and add rules that fit the same pattern):

1. **Motor on a board pin.** A DC motor terminal connected directly to a board GPIO.
2. **Voltage mismatch.** A 5 V output into a pin that isn't 5 V tolerant, like ESP32 or Raspberry Pi GPIO (3.3 V). Also the HC-SR04's 5 V Echo into a 3.3 V board. The suggested fix is the level shifter module.
3. **Power into the wrong place.** A power source above a pin's or input's rated voltage (a 2S LiPo straight into a 5V pin, for example).
4. **Too much current from the board.** Servos or motors powered from a board's 5V/3.3V pin beyond its rated current (for example, more than one SG90 from the Uno's 5V, or any MG996R).
5. **Missing common ground.** Parts that exchange signals but don't share ground.
6. **Two outputs fighting.** Two output pins wired together on a signal net.
7. **Required pins unconnected.** A part on the diagram is missing a pin it needs to work, such as no power, no ground, or a sensor's signal pin going nowhere. This one is softer ("not finished yet"), since it fires while the maker is still working.
8. **Wrong pin capability.** A servo signal on a pin without PWM, or an I²C device on non-I²C pins, where the board has fixed ones.

Thresholds (current limits, tolerances) come from datasheets and are stored as part data, not hard-coded in rules. Warnings never block anything. A footer note says the checks catch common mistakes and are not a guarantee.

## Parts library (v1)

About 15 parts, each with every pin, its role, voltage and current limits, and a source link:

| Group | Parts |
|---|---|
| Boards | Arduino Uno R3, Raspberry Pi 5 (40-pin header), ESP32 DevKitC (ESP32-WROOM-32) |
| Motors | TT gear motor (yellow, 3–6 V), SG90 micro servo, MG996R servo |
| Drivers | L298N module, TB6612FNG module |
| Sensors | HC-SR04 ultrasonic, IR line sensor (TCRT5000 module), MPU-6050 (GY-521 module) |
| Power | AA battery pack (4×AA and 6×AA), 2S LiPo (7.4 V), voltage regulator (LM2596 buck module) |
| Helpers | 4-channel logic level shifter (BSS138 bidirectional module) |

The owner named the boards and the part types (servos, DC motors, sensors). The exact models, drivers, power parts and the level shifter are Claude's picks, chosen as the most common hobby parts. The level shifter is there so every v1 warning can be fixed inside Vizio. Without it, a 5 V sensor on an ESP32 or Pi could never reach "no warnings left." Resistors and other generic two-pin parts are not in v1. *Claude's call.*

### Part settings

Some parts behave differently depending on something set on the physical board, not on the wiring. Those parts get a **small number of settings**, shown when the part is selected, each defaulting to the most common real-world setup. Parts without settings show none. The warnings read these settings. *Claude's call*, chosen because a fixed assumption would give wrong warnings to makers whose board is set differently.

v1 settings:

- **Arduino Uno, ESP32 DevKitC, Raspberry Pi 5:** "Powered by USB" (default on). When on, the board counts as powered and its 5V/3.3V pins are a source with the USB budget. When off, it needs a wire to a power input (VIN, 5V, etc.). This lets the example car pass rule 7 while the Uno runs off USB or a battery.
- **L298N:** "5V regulator jumper" (default fitted: the 5V terminal is an *output*, valid when the supply is ≤ 12 V). "ENA/ENB jumpers" (default fitted: enable pins tied high, no PWM wire needed. Removed: ENA/ENB need a PWM pin).
- **LM2596:** output voltage, a number (default 5.0 V).
- **AA battery packs:** cell type, alkaline (1.5 V/cell, default) or rechargeable NiMH (1.2 V/cell).

A pin's role (input vs output) may depend on a setting, so the data model must allow that. Changing a setting is one undo step. Don't add settings beyond these in v1 without a clear wrong-warning case.

Each pin needs at least: label, role (power out, power in, ground, digital I/O, analog in, PWM-capable, I²C SDA/SCL, UART TX/RX, motor terminal, …), logic voltage, whether it's 5 V tolerant, and current limits where they matter. The data model must make it easy to add a part later, ideally a single data file per part with no new code.

**Where the numbers come from** (*Claude's call*):

- Prefer the official pinout or datasheet (Arduino, Raspberry Pi, Espressif, the chip maker's datasheet for the chip on a module, such as the L298 or TB6612FNG). For generic clone modules with no official datasheet, a widely used vendor datasheet or a well-known reference is acceptable.
- Record the **source per figure**, not just per part. Any voltage or current limit used by a warning carries its source URL.
- If no reliable source exists, use a conservative estimate and mark it `estimate`. Warnings that rely on an estimate say "about" or "may" in their text. Don't drop a part for lacking one figure.
- **Current warnings use the worst-case figure** (stall or peak current for servos and motors), because that's what browns out a board when a servo starts or stalls. Warning text says "can draw up to …". If the numbers don't support the example "more than one SG90 from the Uno's 5V", the numbers win and the example changes.
- Common module variants differ (some HC-SR04 variants run at 3.3 V, for example). Pick the most common variant, say which one in the part's description, and don't merge variants.
- Before release, the builder cross-checks every pin and limit against its recorded source. A separate review of the data (a second agent or person, not the original author) is required for the boards and the L298N, since the example car depends on them. No owner sign-off is needed beyond the success test. *Claude's call.*

## Saving, sharing, export

- **Autosave** in the browser (IndexedDB or localStorage, builder's call), with a list of the maker's designs to create, open, rename and delete. Deletion asks first. A visible "Saved" or "Couldn't save" state shows the real result.
- **Share link:** the whole design is compressed into the link fragment (`#...`), so nothing is uploaded and no server is needed. The old app's `src/export/share.ts` and `base64url.ts` do exactly this and can be adapted. Opening a link shows the design read-only, with a **"Make my own copy"** button that saves it into the friend's own designs. The original never changes. *Claude's call.*
- **Export:** parts list as CSV, wiring diagram as PNG and SVG, and a one-page printable summary (diagram + pin table + parts list) the maker can save as PDF from the browser. Plus a JSON file of the design for backup and import.
- Designs carry a schema version, so later versions (v2 "Real look", 3D) can open v1 designs.

## Getting started

- First visit opens the **Obstacle-avoiding car** example, fully wired and warning-free, with a clear "New design" button. *Claude's call.*
- An empty design shows a short hint pointing at the parts library.

## How it gets made

Decided by the owner:

- **Clean start.** A new, small app, not a trimmed version of the old one.
- Browser-only, static site, no accounts or server.

Claude's calls:

- Keep the stack the old app used: **React + TypeScript + Vite**, Vitest for tests. Don't add the 3D, physics or AI dependencies.
- Build on a new branch. Before replacing anything on `main`, tag the current state (e.g. `v0-mobility`) so the old app is easy to find. Old code is copied in only where it clearly fits. Likely candidates: share-link encoding, the undo/redo history pattern, canvas pan/zoom math. Don't port the old schema, command system or panels wholesale. They carry the complexity this restart is leaving behind.
- The live site (vizio.bionicloud.net) keeps serving the old app until the new one meets the success test above.
- Keep the name **Vizio**.

### Retiring the old app

Decided by the owner: **retire the old app completely** when the new one goes live. It doesn't stay reachable at a side address.

What that means for the builder (details are Claude's calls):

- Tag the old app (`v0-mobility`) before removing its code from `main`. The new app replaces the repo contents. The old `server/` (AI relay), `shared/` and old docs go away. The old specs and reviews stay in git history only.
- **Server:** stop and remove the AI relay service on the Lightsail host. Simplify `ops/deploy-lightsail.sh` and `ops/README.md` to deploy a static site only (build, upload, swap, check the page loads), keeping HTTPS and the domain as they are. Keep a rollback path to the previous static release.
- **Old share links** (`#...` fragments in the old format) open the new app with a short, friendly note: "This link was made with an older version of Vizio that's no longer available." Never an error or a crash.
- **Old browser storage:** the new app uses its own storage names and ignores the old app's data. It doesn't read, migrate or delete it.

## Left to the builder

- Data model shape for parts, pins, wires and designs
- Diagram rendering (SVG is the natural fit) and pin layout on each box
- How warnings are computed (e.g. building nets from wires and checking rules per net)
- Bottom-panel layout details, visual polish, icons, colors within the constraints above
- Test strategy. Pin data and warning rules deserve thorough tests, because they're where trust is won or lost.
