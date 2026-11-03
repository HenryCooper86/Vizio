# Ports, cables and more boards: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teach Vizio a second way to connect parts (ports joined by cables), then add the four RDK boards, the D-Robotics accessories and the agreed companion parts.

**Architecture:** A port is a socket on a part. Its electrical **lines** (power, ground) are ordinary `PinDef`s marked with `port`, hidden from the pin edges. A cable joins the matching lines of its two ports, so `buildNets`/`analyzePower` and every existing rule work through cables unchanged. Cable types live in a small registry keyed by the pair of port types. One new rule, `plug-fit`, covers plugs that don't fit and accessories a board doesn't support. Design schema goes to 2 with a `cables` list. Version 1 still loads.

**Tech Stack:** React 19, TypeScript, Vite 8, Vitest + Testing Library + jsdom, zod, lucide-react 1.54.0 (icon shapes copied into `src/ui/partIcons.ts`).

**Spec:** `docs/superpowers/specs/2026-11-03-vizio-ports-and-boards-design.md`, which builds on `docs/superpowers/specs/2026-11-02-vizio-maker-design.md`. Read both before any task.

## Global Constraints

- Everything in the v1 plan's global constraints still holds (`docs/superpowers/plans/2026-11-02-vizio-maker.md`, "Global constraints"). That includes browser-only, no new runtime dependencies, the warning copy style and the "about"/"may" wording for estimates.
- `npm test`, `npx tsc --noEmit` and `npm run build` pass at the end of every task.
- **Commit messages:** plain conventional messages (`feat:`, `fix:`, `docs:` …). **No `Co-Authored-By` lines and no mention of AI, Claude or Anthropic.** This is the owner's standing rule.
- **Data rule (spec, "Wrong data"):** every pin, port and figure comes from the maker's own documents, with the source recorded per figure (the catalog test "every figure has an http(s) source listed in part.sources" enforces this). Reading a pinout off a documentation image is fine; guessing is not. If a part's pins or ports can't be sourced, **skip that part**: record it in the task report under "Deferred", and the stage still ships.
- Estimates are allowed for single figures only, marked `estimate: true`.
- Ports exist only where a catalog part plugs in, plus a board's power input when a catalog adapter fits it (spec, Non-goals).
- A port takes one cable. Ports never connect to pins.
- Every new part gets a unique icon from the table in Task 9 and its category's colour (`KIND_LOOK`).
- Limits: `MAX_PARTS = 200`, `MAX_WIRES = 600` (unchanged), `MAX_CABLES = 200` (new).
- Old designs: same parts, positions, wires, settings, prices and warnings. Boxes that gain ports grow at the bottom; the top-left corner and all pin positions stay put.

## Review Focus

1. **A version-1 design or share link** made before this change must open with identical warnings and identical pin positions. Test in Task 2 (schema) and Task 10 (the obstacle car plus a Pi 5 design).
2. **Deleting a part that has cables** must remove its cables. Undo must bring both back. Test in Task 3.
3. **A tampered or damaged design** must be rejected with the friendly "damaged" message and never crash. Examples: two cables on one port, a cable to a port that doesn't exist, a cable from a part to itself on the same port, a cable id equal to a wire id. Test in Task 2.
4. **A warning on a net that runs through a cable** must highlight the cable, and clicking it must select the cable rather than look for a wire. Test in Task 7.
5. **One mistake, one warning:** a 5 V adapter on a 12–20 V input must produce exactly one warning naming the adapter and the port. Test in Task 17, once the X5 power adapter exists, using the S100 from Task 14. If no catalog adapter fits the S100's power input, the test documents why the case can't arise.

---

## Stage 1: Ports and cables

### Task 1: Port and cable data model

**Files:**
- Modify: `src/parts/types.ts`
- Create: `src/parts/ports.ts` (port types and the cable type registry)
- Modify: `src/parts/catalog.test.ts`

**Interfaces:**
- Produces, in `src/parts/types.ts`:
  - `PortDef = { id: string; label: string; type: PortType; required?: boolean; worksWith?: string[] }`. `label` is as printed, e.g. "CAM 0" or "USB-C power". `required` means the part can't work without this cable (the camera's own socket). `worksWith` lists the board part ids the maker documents this accessory for; when absent, any board.
  - `PinDef` gains `port?: { id: string; line: string }`. Such a pin is a line inside port `id` (`line` is e.g. `"vbus"`, `"gnd"`, `"3v3"`). It is never drawn on an edge and can't take a wire.
  - `PartDef` gains `ports?: PortDef[]` (static, not setting-dependent).
- Produces, in `src/parts/ports.ts`:
  - `PortType`, a string union. Start with `"usb-c" | "csi-15" | "csi-22"`. Later tasks add types as their documents require.
  - `PORT_TYPE_LABEL: Record<PortType, string>`, e.g. `"csi-22": "22-pin MIPI CSI camera socket"`.
  - `CableType = { id: string; name: string; ends: [PortType, PortType]; priceUsd: number; inBoxWith: string[]; sources: string[] }`.
  - `CABLE_TYPES: CableType[]`, empty for now. Task 10 fills it.
  - `cableTypeFor(a: PortType, b: PortType): CableType | undefined`. It's order-insensitive.
  - `portPins(def: PartDef, settings: SettingValues, portId: string): PinDef[]` returns the line pins of one port.

- [ ] **Step 1: Write failing catalog tests** in `catalog.test.ts`, under `describe("ports")`:
  - `port ids are unique per part and never collide with pin ids`
  - `every port line pin names an existing port, and no port line pin has a side-only role`. A port line pin's `kind` is one of `ground | power-in | power-out | power-rail`.
  - `no part has both bottom-side pins and ports` (the strip sits on the bottom edge)
  - `every cable type joins known port types, has a source, and inBoxWith names catalog parts`
  - `worksWith names catalog boards`
- [ ] **Step 2:** `npx vitest run src/parts`. Expect FAIL (types missing).
- [ ] **Step 3: Implement** the types and `ports.ts`. `resolvePins` keeps returning port line pins: they belong to the part. UI code filters on `pin.port`.
- [ ] **Step 4:** `npx vitest run src/parts` passes, `npx tsc --noEmit` is clean.
- [ ] **Step 5: Commit** `feat: port and cable types in the part data model`

### Task 2: Design schema 2 with cables

**Files:**
- Modify: `src/design/types.ts`, `src/design/schema.ts`, `src/design/schema.test.ts`, `src/test/limits.ts` (if it builds designs), `src/share/share.test.ts`, `src/export/export.test.ts` (JSON round-trip)

**Interfaces:**
- Produces:
  - `PortRef = { part: string; port: string }`
  - `Cable = { id: string; a: PortRef; b: PortRef }`
  - `Design.schema: 2`
  - `Design.cables: Cable[]`
  - `MAX_CABLES = 200` in `types.ts`
- `parseDesign` accepts `schema: 1` (no `cables`, upgraded to `schema: 2, cables: []`) and `schema: 2`. `newDesign` makes schema 2.

- [ ] **Step 1: Failing tests** in `schema.test.ts`:
  - `opens a version-1 design unchanged, with no cables`. Use the parts, wires, settings, prices, names and positions of a v1 fixture, and expect deep equality apart from `schema` and `cables`.
  - `round-trips cables`
  - `rejects`, each case with the "damaged" message:
    - duplicate cable ids
    - a cable id equal to a wire id
    - a cable to an unknown part or unknown port
    - both ends on the same port
    - two cables on one port
    - more than `MAX_CABLES`
  - In `share.test.ts`: `a share link carries cables`, and `a version-1 share payload still opens`.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3: Implement.** Port existence is checked against `getPart(type).ports`. A port's "used" set enforces one cable per port.
- [ ] **Step 4:** All tests pass. Fix any test that builds `Design` literals with `schema: 1` by switching them to `newDesign()`, or add `cables: []`.
- [ ] **Step 5: Commit** `feat: design schema 2 with cables; version 1 still opens`

### Task 3: Cable commands and selection kinds

**Files:**
- Modify: `src/design/commands.ts`, `src/design/commands.test.ts`, `src/ui/useDesign.ts`, `src/checks/testing.ts`

**Interfaces:**
- Produces, in `commands.ts`:
  - `CABLES_LIMIT_MESSAGE` = `` `This design has reached the limit of ${MAX_CABLES} cables.` ``
  - `addCable(d: Design, a: PortRef, b: PortRef): { design: Design; cableId: string | null; atLimit?: true; busy?: true }`. Returns `null` for the same port, a missing port, or two ports on the same part. Sets `busy` when either port already has a cable. Sets `atLimit` at `MAX_CABLES`. Adding a cable whose plug doesn't fit is **allowed**, because warnings never block.
  - `deleteCable(d: Design, cableId: string): Design`
  - `deletePart` also removes the part's cables. `duplicatePart` copies no cables (the same as wires).
- Produces, in `useDesign.ts`: `Selection` gains `{ kind: "cable"; id: string }` and `{ kind: "port"; ref: PortRef }`. The stale-selection cleanup handles both.
- Produces, in `testing.ts`: `builder().cable(a: [part, port], b: [part, port]): string`.

- [ ] **Step 1: Failing tests:**
  - `addCable joins two free ports`
  - `addCable refuses a busy port and says so`
  - `addCable refuses the same part`
  - `addCable at the limit`
  - `deletePart removes its cables, and undo restores both` (through `history`)
  - `deleteCable`
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5: Commit** `feat: add and delete cables`

### Task 4: Cables in the electrical model

**Files:**
- Modify: `src/checks/nets.ts`, `src/checks/nets.test.ts`, `src/checks/types.ts` (comment only)

**Interfaces:**
- `buildNets` unions, for each cable, every pair of line pins with the same `line` across the two ports. Line pins joined by a cable count as wired.
- `Net.wireIds` now holds the ids of the **wires and cables** on the net. Keep the field name and update its comment and the comment on `Warning.wires`. Cable and wire ids share one id space (Task 2 enforces uniqueness).
- Line pins of an empty port are in no net (like unwired pins).

- [ ] **Step 1: Failing tests** in `nets.test.ts`. Use **test-only part defs**: add an optional `parts` override to whatever lookup `nets.ts` uses, or register fixtures through a small `withTestParts` helper in `src/checks/testing.ts`. No real part has ports until Task 10. The fixtures are a "supply" (`alwaysPowered`, one `usb-c` port with `vbus` power-out 5 V/3 A and `gnd`) and a "load" (one `usb-c` port with `vbus` power-in `powersPart` and `gnd`).
  - `a cable joins matching lines only`
  - `a supply powers a load through a cable`
  - `unplugging the cable unpowers the load`
  - `net.wireIds lists the cable`
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement. Keep `getPart` the single lookup. If you add a test seam, it must be invisible to production code paths, e.g. a module-level override that only tests set.
- [ ] **Step 4:** All checks tests pass. The power and signal suites are untouched and green.
- [ ] **Step 5: Commit** `feat: cables carry power and ground through the nets`

### Task 5: The plug-fit rule and required ports

**Files:**
- Create: `src/checks/rules/plugFit.ts`
- Modify: `src/checks/types.ts` (`RULE_ORDER` gets `"plug-fit"` appended), `src/checks/index.ts`, `src/checks/rules/unfinished.ts`
- Test: `src/checks/ports.test.ts` (new)

**Interfaces:**
- Warning rules, id `plug-fit:<cableId>`, severity `problem`:
  - **Doesn't fit:** no `cableTypeFor(typeA, typeB)`.
    - what: `"<Part A> <port A> and <Part B> <port B> don't take the same plug."`
    - why: `"A <PORT_TYPE_LABEL a> can't connect to a <PORT_TYPE_LABEL b>."`
    - fix: if some catalog part has one port that fits A's type and another that fits B's type (via `cableTypeFor`), then `"Put the <bridge part name> between them."`. Otherwise `"Plug it into a <PORT_TYPE_LABEL of a type that fits> instead."`, choosing a free port on the other part whose type fits, if any.
  - **Not supported:** the plug fits, but one end's port has `worksWith` and the other end's part type isn't in it.
    - what: `"<Accessory> isn't made for <Board>."`
    - why: `"<Maker>'s documents list it for <worksWith board names joined with " and ">> only."` Here `<Maker>` is the first word of the accessory's name source. Use "Its maker's" if that's unclear.
    - fix: `"Use it with <first worksWith board name>, or pick a camera made for <Board>."` For a non-camera, say "an accessory".
- `unfinished`: a `required` port with no cable produces the usual todo, naming the port: `"<Part> <port label> isn't connected yet."` Empty, not-required ports never warn.
- The adapter voltage and current cases come from the existing rules through the lines (spec, "One mistake, one warning"). This task adds no adapter rule.

- [ ] **Step 1: Failing tests** in `ports.test.ts`, using the Task 4 fixture parts plus a fixture "camera" (`csi-15`, `required`, `worksWith: [fixture board]`) and a fixture "bridge" with a `csi-15` and a `csi-22` port:
  - `a plug that fits gives no warning`
  - `a plug that doesn't fit warns and names the bridge part`
  - `without a bridge, it suggests a port that fits`
  - `an accessory on a board it isn't made for warns`
  - `an unplugged required port is unfinished; an empty board port is not`
  - `warnings sort plug-fit after pin-capability`
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** All tests pass.
- [ ] **Step 5: Commit** `feat: warn when a plug doesn't fit or an accessory isn't made for the board`

### Task 6: Ports on part boxes

**Files:**
- Modify: `src/ui/layout.ts`, `src/ui/layout.test.ts`, `src/ui/PartBox.tsx`, `src/styles.css`, `src/ui/diagram.test.tsx`

**Interfaces:**
- `partBox(part)` also returns `ports: PortPos[]`, where `PortPos = { port: string; x: number; y: number; w: number }`. `x` and `y` are the socket's bottom-centre, where cables attach, relative to the part. `w` is the pill width.
- Constants: `PORT_STRIP = 34` (extra height when a part has ports), `PORT_PILL_H = 22`, `PORT_GAP = 8`, `PORT_PAD = 10`. A pill's width is `max(52, label length × 6.2 + 16)` rounded up to an even number.
- Pills run left to right from `x = PORT_PAD`. The box width grows if the pills need more room than `MIN_WIDTH`/`MIN_BOARD_WIDTH`.
- **Pin positions never move:** the strip is added below the body (`height = old height + PORT_STRIP`). Pins keep their old `y`, and `x` for right-side pins changes only if the width grew. **Rule:** if the pills would widen a part with right-side pins, wrap the pills to a second row (another `PORT_STRIP`) instead of widening.
- `partBox` and the pin edges skip pins with `port` set.
- `pinPoint` is unchanged. New: `portPoint(d: Design, ref: PortRef): PortPos | null` in canvas coordinates.
- `PartBox` draws each port as `<g data-port="<partId>:<portId>" role="button" tabIndex={0} aria-label="<label> port">`. Inside is a rounded pill whose stroke is the port type's colour and whose text is the label. An empty port has `stroke-dasharray="3 2"` in a muted grey. The pill sits so that its bottom edge touches the box's bottom edge.

- [ ] **Step 1: Failing tests:**
  - `layout.test.ts`:
    - `a part with ports grows by PORT_STRIP and keeps every pin position`
    - `pills wrap rather than move right-side pins`
    - `portPoint is the pill's bottom centre`
    - `port line pins are not on any edge`
  - `diagram.test.tsx`: `a port renders as a labelled socket, dashed when empty`
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3: Implement.** Port type colours: add `PORT_LOOK: Record<PortType, { color: string }>` to `src/ui/partLook.tsx`. Camera sockets use the Sensors teal `#0E7A84`, USB-C and power use the Power green `#1E7F4A`, and other types use a colour from `KIND_LOOK` that matches what they carry. Pills also show the label, so colour is never the only cue.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5: Commit** `feat: draw ports as sockets on the bottom edge of a part`

### Task 7: Drawing and making cables on the diagram

**Files:**
- Create: `src/ui/CableView.tsx`
- Modify: `src/ui/Diagram.tsx`, `src/ui/WarningsPanel.tsx`, `src/App.tsx` (highlight type), `src/ui/wiring.test.tsx`, `src/ui/panels.test.tsx`

**Interfaces:**
- A cable is drawn as a cubic curve between the two `portPoint`s. Each end leaves straight down 40 px before curving. Under the curve is a soft band (`stroke-width 9`, the port colour at 0.28 opacity), and on top a 2 px core in the port colour. The group has `data-cable="<id>"`, a hit target and `role="button"` with `aria-label="Cable: <A part> <A port> to <B part> <B port>"`.
- The cable's name label (from `cableTypeFor`, else "Cable") is drawn at the midpoint when the zoom is ≥ 0.75 and hidden below that.
- **Making a cable:** a drag from a `[data-port]` to another `[data-port]` calls `addCable`. Enter/Space on a port, then on another port, does the same. This mirrors the pin flow. A pin-to-port or port-to-pin attempt does nothing and announces `"Ports connect to ports, pins to pins."`.
  - On `busy`, announce `"That port already has a cable."`.
  - On `atLimit`, call `onNotice(CABLES_LIMIT_MESSAGE)`.
- Delete/Backspace on a selected cable deletes it.
- Warnings and highlights: `warning.wires` and `highlight.wires` ids that match a cable style the cable the same way they style wires. `WarningsPanel` selects `{ kind: "cable" }` when the first id is a cable, and `{ kind: "wire" }` otherwise.
- Read-only designs (shared links) can't make or delete cables, matching wires.

- [ ] **Step 1: Failing tests:**
  - `wiring.test.tsx`:
    - `dragging from a port to a port adds one cable (one undo step)`
    - `keyboard: Enter on a port, then another, adds a cable`
    - `port to pin is refused with the message`
    - `a busy port is refused with the message`
    - `Delete removes a selected cable`
    - `read-only: no cables can be made`
  - `panels.test.tsx`: `a warning on a cable's net highlights the cable and selects it on click`
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement. Cables are drawn above the wires and below the part boxes.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5: Commit** `feat: make and draw cables between ports`

### Task 8: Cables in the selection card, tables and exports

**Files:**
- Modify:
  - `src/ui/SelectionCard.tsx`
  - `src/tables/pinTable.ts`
  - `src/tables/partsList.ts`
  - `src/tables/tables.test.ts`
  - `src/ui/PinTable.tsx`
  - `src/ui/PartsList.tsx`
  - `src/export/csv.ts`
  - `src/export/diagramSvg.ts`
  - `src/export/summary.ts`
  - `src/export/visual.test.ts`
  - `src/export/export.test.ts`

**Interfaces:**
- **Selection card:**
  - Port: `"<label> · <PORT_TYPE_LABEL>"`, plus "Plugged into <part> <port>" or "Empty".
  - Cable: both ends, the cable name, and a Delete button.
- **`pinTable`:**
  - `PinRow` gains `kind: "wire" | "cable"`. `type` becomes `WireType | "cable"`.
  - Cable rows come after all wire rows: `from: "<part> <port label>"`, `to: "<part> <port label>"`, `type: "cable"`, `wireId` = the cable id.
  - `freePins` ignores port line pins.
- **`partsList`:**
  - `PartRow` gains `kind: "part" | "cable"`.
  - For each cable whose type exists and whose `inBoxWith` includes neither end's part type, it adds or increments a row with `type: <cable type id>`, `name: <cable type name>`, `unitUsd: priceUsd` (the price override applies by cable type id too).
  - Cables whose plug doesn't fit add no row.
- **Exports:**
  - The CSVs include the new rows.
  - The SVG/PNG draws cables with the same `CableView` shapes. It keeps the no-`aria-` rule of the existing visual test, so give `CableView` an `exporting` prop that drops the ARIA attributes.
  - The summary lists cables in the pin table section.

- [ ] **Step 1: Failing tests:**
  - `tables.test.ts`:
    - `cables are listed after wires in the pin table`
    - `a cable not in the box is a parts-list line; one in the box is not`
    - `price overrides apply to cables`
  - `visual.test.ts`: `the SVG export draws cables`
  - `export.test.ts`: `CSV includes cable rows`
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5: Commit** `feat: cables in the selection card, pin table, parts list and exports`

### Task 9: Icons for every new part

**Files:** `src/ui/partIcons.ts`, `src/ui/partLook.test.ts`

Copy each icon's shapes from `node_modules/lucide-react/dist/esm/icons/<name>.mjs` (`__iconData`) as plain data, the same way the existing entries were made. Do not import lucide components; the export test forbids `aria-` attributes. Add all of these now. Parts that end up deferred keep their unused icon, which is harmless.

| Part id | Icon |
|---|---|
| `rdk-x5` | `brain-circuit` |
| `rdk-x3` | `brain` |
| `rdk-x3-module` | `layers` |
| `rdk-s100` | `server-cog` |
| `pi-pico-2` | `memory-stick` |
| `esp32-s3-devkitc-1` | `radio-tower` |
| `arduino-nano` | `component` |
| `pi-camera-module-3` | `focus` |
| `rdk-x5-camera-rs800w` | `camera` |
| `rdk-x3-camera-rs400w` | `webcam` |
| `rdk-x3-camera-rs800w` | `aperture` |
| `rdk-stereo-camera` | `glasses` |
| `rdk-s100-mipi-camera` | `video` |
| `rdk-s100-gmsl-camera` | `cctv` |
| `ld19-lidar` | `orbit` |
| `sts3215` | `refresh-cw` |
| `bus-servo-adapter` | `git-merge` |
| `rdk-x5-power-adapter` | `plug-zap` |
| `rdk-x5-poe-module` | `ethernet-port` |
| `rdk-x3-camera-adapter` | `split` |

- [ ] **Step 1:** Write a failing test in `partLook.test.ts`, `has an icon for every planned part`, that checks every id in this table maps to a distinct icon, distinct from the existing parts' icons too.
- [ ] **Step 2:** Run it. Expect FAIL.
- [ ] **Step 3:** Add the `PART_ICON_NAMES` entries and the `ICON_NODES` shapes.
- [ ] **Step 4:** Run it. Expect PASS.
- [ ] **Step 5: Commit** `feat: icons for the new parts`

### Task 10: Raspberry Pi 5 ports and the Raspberry Pi Camera Module 3

**Files:**
- Modify: `src/parts/defs/raspberry-pi-5.ts`, `src/parts/ports.ts` (cable types), `src/parts/catalog.ts`, `src/parts/catalog.test.ts`
- Create: `src/parts/defs/pi-camera-module-3.ts`
- Modify: `src/ui/partIcons.ts` (icon from Task 9), `src/examples/obstacleCar.test.ts`
- Test: `src/checks/ports.test.ts` (real-part cases)

**What to find and model** (sources: Raspberry Pi documentation and datasheets, as in the existing Pi 5 file):
- **Pi 5 camera sockets.** The Pi 5 has two 4-lane MIPI connectors (CAM/DISP 0 and CAM/DISP 1), which are 22-pin "mini" sockets. Give each a `csi-22` port with a `3v3` line (power-out, budget from the docs, otherwise an estimate marked as such) and a `gnd` line.
- **Pi 5 USB-C power port.** A `usb-c` port with a `vbus` line that is a `power-rail` tied (via `ties`) to header pins 2 and 4, with the same figures as the 5V pins, plus a `gnd` line tied to ground.
- **Pi Camera Module 3** (Sensors), standard field of view, as the description says.
  - It has a `csi-15` port, `required`, with `worksWith` absent (it works with any Raspberry Pi board in the catalog).
  - Its `3v3` line is power-in with the documented draw.
  - Its price is the official list price.
- **Cable types:**
  - The 15-pin ribbon that ships with the camera (`csi-15`↔`csi-15`, `inBoxWith: ["pi-camera-module-3"]`).
  - Raspberry Pi's own 22-pin to 15-pin camera cable for Pi 5 (`csi-22`↔`csi-15`, sold separately, at its official price).

- [ ] **Step 1: Failing tests:**
  - `catalog.test.ts` "board facts": `raspberry pi 5 has two csi-22 camera ports and a usb-c power port`, plus the pinned figures for the new lines.
  - `catalog.test.ts` "ports": `cableTypeFor is order-insensitive`, using the two new cable types.
  - `ports.test.ts`:
    - `Pi Camera Module 3 on a Pi 5 camera port fits, is powered, and adds the 22-to-15 cable to the parts list`
    - `an unplugged camera is unfinished`
  - `obstacleCar.test.ts`: `the example still has no warnings and identical pin positions`.
  - A new test: `a version-1 Pi 5 design opens with identical warnings and pin positions`.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement the data with a source per figure.
- [ ] **Step 4:** Tests pass. Then check in a browser (`npm run dev`) that a Pi 5 with a camera looks like option A from the spec: dashed empty CAM 1, a teal cable and a "MIPI ribbon"-style label.
- [ ] **Step 5: Commit** `feat: Raspberry Pi 5 camera and power ports, and the Pi Camera Module 3`

**Stage 1 ends here. It can merge and deploy on its own, with the owner's go-ahead.**

---

## Shared steps for every new part (Tasks 11–22)

Each part task follows the same pattern. The task text lists only what's specific.

1. **Research.** Find the official pinout, datasheet and power figures. Record every URL in `sources` and on each figure. For D-Robotics, prefer `https://developer.d-robotics.cc/rdk_doc_center/en` and fall back to `https://d-robotics.github.io/rdk_doc/en/`, recording which one you used. Download PDFs and images into the scratchpad, not the repo.
2. **Failing tests first** in `catalog.test.ts`:
   - a "facts" test, with the pin count, the labels of power and ground pins, the I²C/UART/PWM pins, logic level, 5 V tolerance and ports
   - entries in the "pinned figures" table
   - `contains every part` updated
3. **Data file** in `src/parts/defs/<id>.ts`, following `raspberry-pi-5.ts`. The description states the exact variant. Add keywords, including the maker name ("d-robotics", "rdk", "horizon" for RDK parts) and what it is ("camera", "lidar", …).
   - **Boards get a power setting** (spec, "Boards without an adapter in the catalog"): `usb` "Powered by USB" when the board runs from USB, otherwise `supply` "Powered by its own supply". It defaults to on and is wired up as `poweredBySetting`.
4. **Catalog:** add the part to `CATALOG` in library order (boards, motors, drivers, sensors, power, helpers). Its icon is already in `partIcons.ts` (Task 9 table).
5. **Verify:** `npm test`, `npx tsc --noEmit`, `npm run build`.
6. **Commit** `feat: add <part name>`.
7. **Report:** list every figure marked `estimate`, and anything deferred.

## Stage 2: RDK boards

### Task 11: RDK X5 (`rdk-x5`, Boards)
- The 40-pin header, every pin, with 3.3 V logic. Find the PWM, I²C, UART and SPI pins and the header's 5V/3V3 budgets.
- Power input: USB-C, with its voltage and current need from the docs. This is a `usb-c` port with a `vbus` power-in line, `powersPart`, `minInVolts`, `maxInVolts` and `drawMa`.
- Camera sockets: the type and count from the docs. Use the exact connector pin count, and add a port type if it's new.
- A PoE header, as a port type `poe-header`, only if the X5 PoE module (Task 17) is sourceable. Otherwise leave it out.
- Power setting: `usb`.

### Task 12: RDK X3 (`rdk-x3`, Boards)
- The 40-pin header with 3.3 V logic. The docs give "1A @ 3.3V/1A @ 5V" for the 40-pin interface.
- Power: the docs say it "requires the use of a power adapter supporting 5V/3A". Model it as a `usb-c` port if it's USB-C, as the docs show.
- Camera socket: its exact pin count. This decides whether the X3 cameras need the X3 camera adapter (Task 15).
- Power setting: `usb`.

### Task 13: RDK X3 Module (`rdk-x3-module`, Boards)
- Model it as the module on its official carrier board, and say so in the description.
- The carrier's 40-pin header.
- A setting `io` "Header logic level", a choice of `3.3` (default) or `1.8`. The io pins' `logic` follows it.
- Power: the carrier's DC input. The docs recommend a 12V/2A adapter.
- Power setting: `supply`.

### Task 14: RDK S100 (`rdk-s100`, Boards)
- The 40-pin main GPIO header.
- **The 16-pin MCU GPIO header**, labelled so the maker can tell the two headers apart. Use group `mcu`, and label pins e.g. "MCU GPIO3 (pin 5)".
- Power input: 12–20 V DC, as a power-in with `minInVolts` 12 and `maxInVolts` 20. Find the connector type and model it as a port only if a catalog adapter fits it; otherwise there's no port.
- Camera expansion header: model it only if the S100 MIPI/GMSL cameras are sourceable (Task 17).
- Power setting: `supply`.

**Stage 2 ends here. It can ship on its own.**

## Stage 3: D-Robotics accessories

### Task 15: RDK cameras (Sensors)
- Parts:
  - `rdk-x5-camera-rs800w`
  - `rdk-x3-camera-rs400w`
  - `rdk-x3-camera-rs800w`
  - `rdk-stereo-camera`
- For each camera:
  - its connector pin count and port type
  - `worksWith`, from the docs (for example the X5 RS800W → `["rdk-x5"]`)
  - its power draw, as an estimate if the docs give none
  - the ribbon in its box, as a cable type with `inBoxWith`
  - price
- Test: each camera on its board fits with no warnings, and on the other RDK board it gives the `plug-fit` "isn't made for" or "doesn't fit" warning, whichever the data implies.

### Task 16: RDK X3 Camera Adapter (`rdk-x3-camera-adapter`, Helpers)
- Two ports, matching the docs' "24-pin to 15-pin". The `3v3` and `gnd` lines are tied straight through (`ties`), so power passes along.
- Cable types: whatever plugs into each side, per the docs.
- Test: **spec success test 2.** A camera whose ribbon doesn't fit the X3's socket warns "Put the RDK X3 Camera Adapter between them". After adding the adapter and two cables, there's no warning. If the docs show no X3 camera actually needs the adapter, test that the warning appears for whatever socket pair the adapter bridges, and note the finding in the report.

### Task 17: RDK X5 Power Adapter and PoE Module (Power), and the S100 cameras (Sensors)
- **Review-focus test 5** goes here: a 5 V adapter on the S100 (Task 14) produces exactly one warning, naming the adapter and the port. If no catalog adapter fits the S100's power input, add a test that documents why the case can't arise.
- `rdk-x5-power-adapter`: `alwaysPowered`. Its output port has a `vbus` power-out with the rated voltage and current, and `gnd`. Its cable is attached (`inBoxWith`). **Spec success test 1:** an X5 with its RS800W camera and this adapter, connected by cables, gives no warnings.
- `rdk-x5-poe-module`: model only what the docs show (a header onto the X5 and its 5 V output). It's `alwaysPowered`, with a description saying the power comes from a PoE switch over Ethernet. Defer it if the header's pinout can't be sourced.
- `rdk-s100-mipi-camera` and `rdk-s100-gmsl-camera`: only if the S100 docs give the connector and the supported cameras. Otherwise defer them (spec, "possibly").

**Stage 3 ends here. It can ship on its own.**

## Stage 4: Companions

### Task 18: LD19 LiDAR (`ld19-lidar`, Sensors)
- LDROBOT's datasheet: four pins, TX (output, its logic level), PWM (input, optional), GND, and P5V (power-in, with draw).
- Test: wired to an RDK X5's UART RX, 5V and GND, it gives no warnings.

### Task 19: Feetech STS3215 (`sts3215`, Motors) and bus servo adapter (`bus-servo-adapter`, Drivers)
- Port type `feetech-bus` with lines `vplus` and `gnd`. The data line isn't modelled; that's a spec non-goal.
- Servo:
  - **two** `feetech-bus` ports, "Bus 1" and "Bus 2", with lines tied through, so they can be daisy-chained
  - `vplus` power-in with the datasheet's stall current as `drawMa`
  - `minInVolts` and `maxInVolts` for the variant chosen (state 7.4 V or 12 V in the description)
- Adapter: choose the most common board with a published pinout, for example Waveshare Bus Servo Adapter (A), and state it in the description.
  - its bus port or ports
  - its UART pins to a board (TX/RX/GND)
  - its servo power input, as pins if it's a terminal, or as `alwaysPowered` with a setting for the supply's current if it's a barrel jack with nothing in the catalog to plug in
- Cable type: `feetech-bus`↔`feetech-bus`, in the box with the servo.
- Test: three STS3215s chained from the adapter. With a supply too weak for three stalls, the existing too-much-current warning fires once.

### Task 20: Raspberry Pi Pico 2 (`pi-pico-2`, Boards)
- Its 40 castellated pins, 3.3 V logic and not 5 V tolerant. Use the RP2350 datasheet and the Pico 2 datasheet.
- VSYS/VBUS/3V3_EN as the datasheet describes.
- Power setting: `usb`.

### Task 21: ESP32-S3-DevKitC-1 (`esp32-s3-devkitc-1`, Boards)
- Espressif's user guide pin headers (J1/J3), with 3.3 V logic. Strapping and flash/PSRAM pins are `reserved`, following the existing ESP32 DevKitC file.
- Power setting: `usb`.

### Task 22: Arduino Nano (`arduino-nano`, Boards)
- The classic ATmega328P Nano. Use Arduino's official pinout and datasheet, with 5 V logic. Follow `arduino-uno.ts` for shared ATmega328P figures.
- Power setting: `usb`.

**Stage 4 ends here.**

## Final checks

### Task 23: Data review and search
- **An independent reviewer, not the author of the data files, cross-checks every new board's pins and every power figure against its recorded source**, as v1 did for the boards. Fix what they find.
- Update the `searchParts` tests: "rdk" returns the RDK boards, "camera" returns every camera, "lidar" returns the LD19, and "servo" includes the STS3215.
- Run `npm test`, `npx tsc --noEmit` and `npm run build`. Then use a browser to check success tests 1–5 from the spec by hand, and record the results in the report.
- Commit `test: data review fixes and search for the new parts`.
