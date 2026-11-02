# Vizio

Vizio is a wiring planner for hobby robot makers. You pick real boards and parts, connect their real pins, and get plain-language warnings when something would go wrong, like a motor wired straight to a board pin. You finish with a pin table, a parts list, diagram and summary exports, and a share link. It runs entirely in the browser (React, TypeScript and Vite) and has no server.

The earlier, much larger mobility app is preserved at the git tag `v0-mobility`.

## Run it

You need Node 22.12 or newer.

```
npm install
npm run dev       # dev server on 127.0.0.1
npm test          # run the tests once
npm run build     # type-check and build into dist/
npm run preview   # serve the built site locally
```

## The parts it knows

- Boards: Arduino Uno R3, ESP32 DevKitC, Raspberry Pi 5
- Motors: TT gear motor, SG90 micro servo, MG996R servo
- Drivers: L298N, TB6612FNG
- Sensors: HC-SR04 ultrasonic, TCRT5000 IR line sensor, MPU-6050 (GY-521)
- Power: 4xAA pack, 6xAA pack, 2S LiPo, LM2596 buck converter
- Helpers: 4-channel logic level shifter (BSS138)

Each part is one file in `src/parts/defs/`.

## Add a part

1. Create a file in `src/parts/defs/` that exports a `PartDef`. Copy a similar part, such as `hc-sr04.ts`.
2. Register it in `src/parts/catalog.ts` (import it and add it to `CATALOG`, in library order).
3. Add its facts and pinned-figure tests in `src/parts/catalog.test.ts`.

Every voltage, current and pin figure needs a source URL from the part's datasheet or official pinout. If no reliable document prints a figure, set `estimate: true` and say in a comment how you arrived at it. Wrong pin data is the worst bug this app can have.

## What the checks do and don't do

Warnings appear live and explain the problem, why it matters and how to fix it. They never block you from wiring or saving. The checks are:

- Motor on a board pin: a DC motor wired directly to a board GPIO.
- Voltage mismatch: a 5 V output into a 3.3 V pin, such as the HC-SR04 Echo into an ESP32 or Pi.
- Power into the wrong place: a source above the rated voltage of a pin or input.
- Too much current from the board: servos or motors powered from a board's 5V or 3.3V pin beyond its rating.
- Missing common ground: parts that exchange signals but share no ground.
- Two outputs fighting: two output pins wired together on a signal net.
- Required pins unconnected: a part is missing power, ground or a needed signal.
- Wrong pin capability: for example a servo signal on a pin without PWM.

These catch common mistakes. They are not a guarantee that a design is safe, so check the datasheets before you power anything.

## Sharing and privacy

Designs are saved in your browser and never leave it. A share link carries the whole design in the URL fragment (the part after `#`), which browsers don't send to any server, so nothing is uploaded. Anyone with the link sees a read-only view and can make their own copy. Clearing site data deletes your saved designs, so export a JSON backup for anything you care about.

## Deploying

Vizio is a static site. See `ops/README.md` for the server setup, release steps and rollback.
