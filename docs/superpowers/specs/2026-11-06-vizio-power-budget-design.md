# Vizio power budget: design

Date: 2026-11-06. Status: draft for the owner's approval. Builder check done; its questions are settled in the text and marked "Builder-check call".

## Why

A maker planning a robot wants to know two things about power before buying a battery: **can this battery or supply give what my parts need, and how long will it run?** Vizio's warnings answer part of the first question for board rails, but by ruling R6 motor current is not followed through drivers back to the battery, so nothing tells a maker that four AA cells can't really start two TT motors, and nothing estimates runtime at all.

The power budget is a read-only view of the design that answers both questions per supply, using the same sourced-figure discipline as the rest of the catalog. It is the one feature borrowed from Schematica's `power.js` idea (summed and average power), kept small.

## Decisions the owner made (2026-11-06)

1. **Scope: peak, typical and runtime.** For each supply: the worst-case total, the typical running total, and for batteries an estimated runtime. This needs a sourced typical draw for every part that draws power, and a capacity for every battery.
2. **Panel only.** The budget never adds, removes or changes a warning. `runChecks`, every rule, ruling R6 and every existing warning test stay exactly as they are. The obstacle-car example must still finish with no warnings.
3. **Editable battery capacity with a sourced default.** Each battery part gets a `Capacity (mAh)` number setting whose default comes from a datasheet or a documented estimate.

## Goals

- A **Power** view in the bottom panel listing every supply in the design, each with its loads, typical and peak totals, what the supply can give, and (for batteries) "about X h Y min".
- Current is followed **through** parts that pass power on: motor drivers (motor terminals draw from the driver's motor supply), regulators and boards (a load on a board's 5V rail or a converter's output appears, converted, on the supply that feeds that part). The battery sees what it really feeds.
- A **typical draw** figure on every pin that has a `drawMa` today, sourced or marked `estimate: true` with a comment, like every other figure.
- The HTML **summary export** gains a Power section with the same content.

## Non-goals

- No change to warnings or check semantics (decision 2). A later round may turn the budget into a warning; this one must not.
- No duty-cycle or "motors run X% of the time" controls. Runtime assumes everything draws its typical current all the time, which errs short. The view says so.
- No energy over time, sleep modes, charge curves, temperature or voltage-sag modelling.
- No new design schema version. Capacity lives in part settings, which designs already store.
- No CSV or JSON export changes (the JSON backup already carries settings).

## Anti-goals

- **Wrong figures.** A typical draw or capacity without a source or an `estimate: true` comment is the same class of bug as a wrong pin. Every new figure is pinned by a test in `catalog.test.ts` like the existing ones.
- **False precision.** Runtime is shown rounded (to 5 minutes under 1 h, to 10 minutes above) and always as "about". Any estimate in the chain marks the result as an estimate, the same way warnings carry `estimate`.
- **A cluttered screen.** A new maker must still understand the screen within a minute. The Power view is one more tab, not a dashboard.

## What the maker sees

The bottom panel gets a third view, **Power**, next to Pin table and Parts list.

For each supply, a block:

```
6×AA battery pack (Battery)                    can give about 1,000 mA*
  Arduino Uno R3 (Uno)          VIN       typical  50 mA    peak 200 mA
  HC-SR04 (Distance sensor)     via Uno 5V  typical  15 mA  peak  15 mA
  L298N (Driver)                +12V      typical  40 mA    peak  70 mA
  TT gear motor (Left)          via L298N typical 160 mA    peak 1,500 mA*
  TT gear motor (Right)         via L298N typical 160 mA    peak 1,500 mA*
  Total                                   typical 425 mA    peak 3,285 mA*
  Runs about 3 h 40 min at typical draw (2,000 mAh*, 80% usable).
  Peak is above what this pack can give: motors starting together can
  reset the board.
  * estimate
```

(The numbers above are illustrative only; the real ones come from the sourced figures.)

- **Supplies** are the live power sources the power analysis already finds: battery packs (`alwaysPowered`), plug-in supplies (12 V supply, RDK X5 power adapter, PoE module), and a board powered by its own USB/setting (`poweredBySetting`), listed as "USB (from the computer or a charger)". Supplies are ordered as their parts appear in the design.
- **Loads** are listed once each, with the part's name and the pin, or "via <part> <pin>" when the current reaches the supply through another part.
- **What it can give** is the source pin's existing `maxCurrentMa` budget. When a supply has none, the line is left out.
- **Runtime** is shown only for batteries (parts with a `capacityMah` setting). Runtime = capacity × usable fraction ÷ typical total. The usable fraction is a single sourced or estimated figure per chemistry (an estimate of 80% for LiPo, so the pack isn't run flat; the builder sources the AA figures). Mains supplies show no runtime.
- **The over-peak note** appears when peak total is above what the supply can give. It is a plain sentence in the view, not a `Warning`; it never appears in the warnings panel or the warning count.
- **Nothing to show:** a design with no live supply shows one line: "Add a battery or power supply to see the power budget."
- **A net fed by two supplies at once** (already a warning elsewhere) can't be split honestly. Its loads are listed under a single block titled with both supplies, with "shared, can't tell how they split" and no runtime.
- A load whose current path can't be followed (an unpowered part, a part with no typical figure) is not guessed at: unpowered parts are left out; a missing figure is a programmer error caught by a catalog test (below), not a runtime state.

## Data changes

### Typical draw

New optional field on `PinDef`:

```ts
typicalMa?: Figure; // power-in / motor-in / port power line: draw while doing its normal job
```

- Required (by a catalog test) on every pin, for every settings combination, that has `drawMa`. `typicalMa.value <= drawMa.value`.
- "Normal job" per kind of part, which the builder writes into a comment on each figure:
  - DC motors: running at rated voltage with a light load (no-load current from the datasheet when that's all it prints, marked estimate if a load allowance is added).
  - Servos: moving under light load, or idle-plus-moving average from the datasheet; estimate if derived.
  - Boards: running a typical program with no peripherals (the board's own idle/typical figure from its official documentation, e.g. Raspberry Pi's published idle power).
  - Sensors, cameras, lidar: operating current from the datasheet.
  - Drivers, regulators, shifters: quiescent current (already what most of their `drawMa` figures are).
- Each figure's `source` must be one of the part's `sources`, as today.

### Battery capacity

A number setting `capacityMah` on each battery part (4×AA, 6×AA, 2S LiPo):

- `label: "Capacity (mAh)"`, a sensible min/max/step (e.g. 100–20,000, step 50), help text saying what to enter ("the mAh printed on your pack or cells").
- Defaults: the 2S LiPo uses the 1000 mAh pack it is already modelled on (`PACK`). AA packs share one default for both cell types, the lower of the alkaline (E91) and NiMH (eneloop pro) capacities at a robot-sized current (around a few hundred mA), sourced from those sheets; the help text says alkaline cells give much less at high current.
- A series pack's capacity is one cell's capacity (cells in series add voltage, not mAh); the help text says to enter one cell's rating for AA packs.
- Changing the setting changes nothing in the checks.
- Adding the setting changes `__snapshots__/catalog.pins.json` only through new settings combinations for these three parts; the snapshot diff is reviewed to confirm no other part's pins changed.

### Usable fraction

New optional field on a battery's power-out pin (pins can already depend on settings, so the AA packs' figure follows the cell type through `CELLS` in `aa-cells.ts`):

```ts
usableFraction?: Figure; // battery + pin: share of the rated capacity a robot can use
```

Required (by a catalog test) on the power-out pin of every part with `capacityMah`. Sourced or an estimate with a comment (LiPo: about 80% so the pack isn't run flat). It changes the pin snapshot for the three battery parts only. *(Builder-check call: it lives on the pin rather than `PartDef` because it depends on the cell-type setting.)*

### Current pass-through

The budget needs to know, for a power-out, power-rail or motor-out pin, which inputs of the same part its current can come from and how it converts. New optional field on `PinDef`:

```ts
// power-out / power-rail / motor-out: the pins of the same part (power-in,
// power-rail, or a port's power line) this pin's current can be drawn from,
// for the power budget only. The walk uses whichever is on the net it came in on.
drawsFrom?: { pins: string[]; converter: "linear" | "switching"; efficiency?: Figure };
```

- A list, because one rail can have several feeds: the Uno's 5V comes from USB (a port power line) or from VIN through its regulator. *(Builder-check call.)*
- Each L298N/TB6612 `motor-out` pin has its own `drawsFrom` pointing at the driver's motor supply (`vs`, `vm`); the walk counts per motor, not per pin (below).
- `linear` (and plain pass-through, including driver outputs and board 5V rails fed by a linear regulator or a polyfuse): input current = output current. Regulator loss is not added on top. *(Builder-check call: matches how `drawMa` already models boards.)*
- `switching` (the LM2596, switching regulators on boards): input current = output current × Vout ÷ (Vin × efficiency). Vin is the feeding net's voltage from `analyzePower`. Efficiency is a sourced figure (the LM2596 datasheet's efficiency curves) or an estimate with a comment.
- Pins that already carry `fedFrom` (the Uno 3.3V from 5V) keep it for the checks; the builder may derive `drawsFrom` from `fedFrom` where they mean the same thing rather than duplicating data, but must not change what `fedFrom` does for rule 4.
- A board whose power rail is itself the feed (powered through its 5V pin) is a load on that net with its own `typicalMa`, as `drawMa` already models today.
- Every power-out, power-rail and motor-out pin on a part that is not a battery or a mains supply must have `drawsFrom` (a catalog test), so no current silently disappears.

## How the budget is computed

A pure function, `powerBudget(design)` in `src/tables/powerBudget.ts`, next to the pin table and parts list. It calls `buildNets` and `analyzePower` (as `runChecks` does) and does not touch `src/checks/rules/`.

The walk goes **down** from each supply, not up from each load. *(Builder-check call: it settles which feed a multi-feed rail uses, and finds motors on driver outputs.)*

1. **Find the supplies (roots only).** Batteries (`alwaysPowered`) and mains supplies are always supplies. A setting-powered board (USB) is a supply only when no other supply reaches its feed pins; otherwise it is a load. A regulator's output or a board's rail is never a supply block of its own: its loads appear under the root that feeds it. Tied source pins on one part count once (as rule 4's `distinctSources` does).
2. **Walk a net.** On a supply's net, the loads are the power-in pins and port power lines of powered parts, counted once per tie group (as rule 4 does), each with typical and peak current. A board's own `typicalMa`/`drawMa` sits on whichever pin feeds it, exactly as `drawMa` already does for rule 4.
3. **Follow pass-through parts.** For each part on the net through one of its `drawsFrom` feed pins, walk the net of every output pin that lists that feed, and push what that walk finds back to this net, converted (`linear` or `switching`, Vin from `analyzePower`'s net voltage). Those loads show as "via <part> <pin>".
4. **Motors count once per motor part.** A motor's load is its stall (`drawMa`) and `typicalMa` taken once per motor part, not once per terminal (m1 and m2 carry the same figure). It is found when at least one of its `motor-in` pins is on a net reached by the walk (a driver's `motor-out` net, or a supply's net directly); it is attributed to the first such net in walk order. A half-wired motor still counts (the unfinished check already covers it), which errs toward more current.
5. **Cycles.** Keep a visited set of (part, pin). On revisiting, stop that branch and add a note to the block: "Part of this supply's load couldn't be followed (a loop in the wiring)." No figure is dropped silently.
6. **Shared nets.** When two or more supplies are live on the same net (already a warning elsewhere), they form one block titled with all of them, holding everything the walk finds below that net, with "shared, can't tell how they split", the combined "can give" left out and no runtime. A supply that is itself a load on another supply's net (a USB-powered board also fed by a battery) is treated as a load, per step 1.
7. **Peak** is the sum of every load's worst case at once (both motors stalled together), the same worst-case basis rule 4 uses. The over-peak note is worded for that: "If everything starts or stalls at once, this can need more than the pack gives, which can reset the board." It will show on the obstacle car (two TT motors' stall current against six AA cells). That is intended: it is the R6 gap made visible, in the panel only. *(Builder-check call.)*
8. Sum per supply; compute runtime for batteries; mark the block estimate if any figure on any path is an estimate.

The result is plain data (`SupplyBlock[]`), rendered by a `PowerBudget.tsx` view and by the summary export. Numbers are formatted with the same helpers the warnings use (`ma`, `about`) where they fit.

## Where it lives in the UI

- `BottomPanel.tsx`: a third tab, **Power**, after Parts list, with the same keyboard tab behaviour. On wide screens (above `WIDE`), the panel shows three columns. If three columns are too cramped at the `WIDE` breakpoint, the builder may instead put Parts list and Power as tabs in the right-hand column; either way, every view stays reachable by keyboard and screen reader, and the panel's `aria-label` names all three.
- Read-only share views show the Power view too (it changes nothing).
- The capacity setting appears in the selection card like any other number setting (e.g. the LM2596's output voltage), with no new UI code beyond what settings already get.

## Tests

- `catalog.test.ts`: every `drawMa` pin has `typicalMa` ≤ it, for every settings combination; every new figure pinned (value and estimate flag), like R10; every pass-through pin has `drawsFrom` whose `pins` all exist on the same part (port power lines included); every battery power-out pin has `usableFraction`; every battery has `capacityMah` with a sourced default.
- `powerBudget.test.ts`: a battery feeding one load; a load via a board's 5V rail; motors via an L298N and a TB6612; a load behind an LM2596 (switching conversion, checked numerically); two supplies on one net; no supply; an unpowered part left out; runtime rounding; the estimate flag; a cycle doesn't hang and adds its note; a motor wired to both outputs of one channel counts once; a board fed by USB versus VIN (the walk picks the live feed).
- The obstacle-car test: the budget has one supply (the 6×AA pack), lists the Uno, HC-SR04 (via the Uno's 5V), L298N and both motors (via the L298N), and still has no warnings. Share-link length test still passes with the new setting stored.
- UI: the Power tab renders, keyboard tab switching covers three tabs, the empty state, a read-only view shows it.
- Summary export: includes the Power section; the existing CSP and escaping tests cover the new text.

## Constraints

- Node 22.12+, React 19, TypeScript, zod; no new dependencies.
- `npm test`, `npm run build` and `python3 ops/test-release.py` pass; CI runs them.
- Every new user-facing sentence follows the warnings' plain-language style.
- Record any judgment call about a figure or the calculation in `docs/rulings-2026-11-02.md` (new numbered rulings), as earlier rounds did.

## Left to the builder

- The exact typical figures, AA default capacity and usable fractions, as long as each is sourced or a documented estimate.
- Visual layout of the Power view within the existing panel styles.
- Whether `drawsFrom` is derived from existing fields for some parts.
- Internal type names and file split beyond `src/tables/powerBudget.ts` and `src/ui/PowerBudget.tsx`.
