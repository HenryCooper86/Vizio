# Follow-ups after the ports and boards round: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add cameras and 12 V power for the RDK S100, model the ESP32's routable serial pins, lift cable labels above part boxes, and merge duplicated helper code. None of it may change old designs.

**Architecture:**
- Shared helpers move into `src/parts/ports.ts` and a new `src/parts/headers.ts`, and the UI gets one `findPort`. The tests guard that this changes nothing.
- Routable serial is a new `PinDef.routable` capability list. Capability checks honour it, but free-pin suggestions don't, so old suggestion texts stay put.
- The S100 gains a DC-jack port tied to its existing DC+/DC− pins.
- The camera board is a Helper with a board-to-board port onto the S100, two 22-pin ribbon sockets and a GMSL port. Its 12 V draw flows through the existing nets and current rules.

**Tech Stack:** React 19, TypeScript, Vite 8, Vitest, zod.

**Spec:** `docs/superpowers/specs/2026-11-04-vizio-followups-design.md`, which builds on `docs/superpowers/specs/2026-11-03-vizio-ports-and-boards-design.md`.

## Global Constraints

- **The last round's global constraints still hold** (`docs/superpowers/plans/2026-11-03-vizio-ports-and-boards.md`, "Global Constraints"):
  - Every figure comes from the maker's documents, with its source.
  - Estimates are marked.
  - Commits use plain conventional messages, with **no Co-Authored-By lines and no mention of AI, Claude or Anthropic**.
  - `npm test`, `npx tsc --noEmit` and `npm run build` pass at the end of every task.
- **Old designs stay the same.** `src/design/v1Designs.test.ts` with its fixture, `src/design/oldDesigns.test.ts` and every pinned-figure table pass unchanged in every task. If a task truly needs a changed expectation, it says so explicitly and the report justifies it.
- **S100 designs saved since 2026-11-04** keep their DC+/DC− pin ids, their wires and their warnings.
- **Parts that can't be sourced** are deferred, and the report names the success test left unmet. Each stage ships on its own.
- **Cables not sold separately** cost $0 and are in the box (the `usb-c-lead` pattern).

## Review Focus

1. **v1 ESP32 designs** keep identical warning and fix texts, including free-pin suggestions, after the serial change. Test in Task 3.
2. **An S100 design saved before this round**, with a battery wired to DC+/DC−, gives the same warnings after the DC-jack port is added. Test in Task 4.
3. **A camera board not mounted on an S100**, or a camera plugged into a camera board that is not mounted, gives one clear todo and never "no problems". Test in Task 5.
4. **A cable label drawn above a part box** must not block clicks or drags on the pins and ports underneath it. Test in Task 2.
5. **ESP32 GPIO 34–39 (input-only)** used as a serial TX target still warns. Test in Task 3.

---

## Stage 1: Labels and helpers

### Task 1: Shared helpers, no behaviour change

**Files:**
- Modify: `src/parts/ports.ts` (add `portLine`), the part files that copy a `line` helper (rdk-x5, rdk-x3, rdk-x3-module, rdk-s100, raspberry-pi-5, the cameras, the camera adapter, the power adapter, the PoE module, sts3215, bus-servo-adapter, and any others found by `grep -l "const line" src/parts/defs`)
- Create: `src/parts/headers.ts` (the 40-pin header builder)
- Create: `src/ui/ports.ts` (`findPort`), used by `src/tables/partsList.ts`, `src/tables/pinTable.ts`, `src/ui/CableView.tsx` and `src/ui/SelectionCard.tsx`

**Interfaces:**
- **`portLine`** in `src/parts/ports.ts`:
  ```ts
  portLine(portId: string, line: string, label: string, kind: PinDef["kind"], extra?: Partial<PinDef>): PinDef
  ```
  It gives `side: "bottom"`, `group: "port"` and `port: { id: portId, line }`, plus `extra`. The pin `id` must equal the ids each file uses today; read each copy and keep the ids byte-identical.
- **`headerPins`** in `src/parts/headers.ts`:
  ```ts
  headerPins(spec: { labels: (string)[]; power: Record<number, Partial<PinDef>>; io: (n: number) => Partial<PinDef> | null; … }): PinDef[]
  ```
  The exact shape is the builder's choice. It must reproduce today's PinDefs for the RDK X5, X3, X3 Module and S100 deep-equal. Adopt it for the Pi 5 only if that also comes out deep-equal.
- **`findPort`** in `src/ui/ports.ts`:
  ```ts
  findPort(d: Design, ref: PortRef): { part: PlacedPart; def: PartDef; port: PortDef } | null
  ```

- [ ] **Step 1:** Add a safety-net test, `src/parts/catalog.snapshot.test.ts`. For every catalog part and every combination of its settings, it serialises `resolvePins(def, settings)` and `def.ports`, and compares them against a JSON snapshot written **before** any refactor. Use vitest `toMatchFileSnapshot("./__snapshots__/catalog.pins.json")`. Commit the snapshot first, on its own: `test: snapshot every part's pins and ports`.
- [ ] **Step 2:** Refactor the part files onto `portLine` and `headerPins`, and the four UI and table files onto `findPort`. Remove the copies.
- [ ] **Step 3:** Run `npm test`. The snapshot, `v1Designs`, `oldDesigns` and all other tests pass unchanged. Run `npx tsc --noEmit` and `npm run build`.
- [ ] **Step 4:** Commit: `refactor: shared port-line, header and findPort helpers`.

### Task 2: Cable labels above part boxes

**Files:**
- Modify: `src/ui/CableView.tsx`, `src/ui/Diagram.tsx`, `src/export/diagramSvg.ts`, `src/styles.css`
- Test: `src/ui/wiring.test.tsx`, `src/export/visual.test.ts`

**Interfaces:**
- `CableView` splits into the curve, which stays in the cables layer, and a `CableLabel` component drawn in a new layer after the part boxes (`data-layer="cable-labels"`).
- The label sits on a white rounded rectangle, padded 3 px, with `pointer-events: none`.
- The zoom ≥ 0.75 rule is unchanged.
- The export draws labels after the parts too. It has no `aria-` attributes, as before.

- [ ] **Step 1: Failing tests.**
  - `wiring.test.tsx`: "cable labels are drawn after the part boxes". In the DOM order, the `cable-labels` layer follows the parts layer.
  - `wiring.test.tsx`: "a label over a pin doesn't block wiring". Place a cable whose label midpoint lies over a pin of a third part, then drag from that pin: a wire is added.
  - `visual.test.ts`: "export draws cable labels above parts".
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expect PASS, with the full suite green.
- [ ] **Step 5:** Commit: `fix: draw cable labels above part boxes`.

## Stage 2: ESP32 serial

### Task 3: Routable serial pins on the ESP32 and ESP32-S3

**Files:**
- Modify:
  - `src/parts/types.ts` (`PinDef.routable?: Capability[]`)
  - `src/parts/defs/esp32-devkitc.ts`
  - `src/parts/defs/esp32-s3-devkitc-1.ts`
  - `src/checks/rules/pinCapability.ts`
  - `src/checks/rules/shared.ts` (only if needed; see below)
- Test: `src/checks/signal.test.ts`, `src/parts/catalog.test.ts`

**Interfaces:**
- `PinDef.routable` lists capabilities a pin can take through the chip's routing matrix, in addition to its fixed `caps`.
- `pinCapability`'s input and output `needs` checks accept a pin when every needed capability is in `caps ∪ routable`.
- **`freePins` ignores `routable`.** Its BUS exclusion and its "extra caps" ranking still use `caps` only, so every old suggestion text is unchanged.
  - **Exception:** when a fix asks for a UART cap, the routable pins are acceptable candidates. They are ranked after the pins with a fixed UART cap, so the defaults come first.
- **Data**, sourced from Espressif's GPIO-matrix documents (the ESP32 and ESP32-S3 technical reference manuals, "IO MUX and GPIO Matrix"):
  - Every user GPIO that can be routed gets `routable: ["uart-tx", "uart-rx"]`.
  - ESP32 GPIO 34–39 get `["uart-rx"]` only, because they are input-only.
  - Flash and PSRAM pins and `reserved` pins get none.
  - Strapping pins are routable, as on the chip, and stay last in suggestions.

- [ ] **Step 1: Failing tests** (in `signal.test.ts`):
  - "a bus servo adapter on ESP32 IO18/IO19 gives no serial warning"
  - "on the ESP32-S3 GPIO17/18, same"
  - "an LD19 Tx on ESP32 GPIO34 (input-only RX is fine), but the adapter's RX output into GPIO34 as a TX target warns". Write it to match the real direction: a board pin that must transmit can't be 34–39.
  - "a serial fix on an ESP32 suggests the default UART pins first"
  - "every v1 ESP32 warning and fix text is unchanged". Covered by `v1Designs`, plus one explicit design: the obstacle-car pattern on an ESP32 with an outputs-fighting fix, with its text taken from base `4b20737`.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement. Put the sourced quotes in comments.
- [ ] **Step 4:** Run the tests. Expect PASS, with the full suite green.
- [ ] **Step 5:** Commit: `feat: ESP32 serial pins can be routed to most GPIOs`.

## Stage 3: 12 V power

### Task 4: The 12 V supply and the S100 DC jack

**Files:**
- Create: `src/parts/defs/<supply-id>.ts`
- Modify:
  - `src/parts/ports.ts` (a new DC barrel port type, its label and its attached-lead cable type)
  - `src/ui/partLook.tsx` (`PORT_LOOK`)
  - `src/ui/partIcons.ts` (the icon for the supply: `plug`)
  - `src/parts/defs/rdk-s100.ts` (the port, tied to `dc+`/`dc−`; the price per the spec)
  - `src/parts/catalog.ts`
- Test: `src/checks/ports.test.ts`, `src/parts/catalog.test.ts`, `src/design/oldDesigns.test.ts`

**Interfaces:**
- **Port type id:** `dc-<size>`, named for the documented barrel size, e.g. `dc-5521` for 5.5 × 2.1 mm.
- **The supply:**
  - `alwaysPowered`, with one port carrying a `vplus` power-out line (rated volts and current) and a `gnd` line.
  - The cable type is `<supply>-lead`, in the box, $0.
  - Its price follows the spec's price rule. Record which branch applies in a comment.
- **The S100:**
  - Gains port `dc` with lines tied to the existing `dc+`/`dc−` pins, keeping their ids.
  - That port's `vplus` line is a `power-in` with `powersPart`, 12–20 V.

- [ ] **Step 1: Failing tests:**
  - **Success test 1:** "the S100 on the 12 V supply by cable has no warnings, with `supply` off". Assert that the S100 is powered through the cable.
  - **Success test 2:** "the X5 Power Adapter into the S100's DC jack doesn't fit". Exact `plug-fit` text.
  - **Review Focus 2:** "an S100 design with a 2S LiPo wired to DC+/DC− keeps the same warnings". Take the expected values from base `4b20737` (generate them on a git-archive copy in the scratchpad), and add the design to `oldDesigns.test.ts`.
  - **Catalog:** the supply's facts and pinned figures.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expect PASS, with the full suite green.
- [ ] **Step 5:** Commit: `feat: a 12 V supply and a DC jack on the RDK S100`.

## Stage 4: S100 cameras

### Task 5: RDK S100 Camera Expansion Board

**Files:**
- Create: `src/parts/defs/rdk-s100-camera-board.ts`
- Modify:
  - `src/parts/ports.ts` (port types for the J25 board-to-board connector, the mirrored 22-pin socket if it really differs from `csi-22`, and GMSL; plus their cable types)
  - `src/ui/partLook.tsx`
  - `src/ui/partIcons.ts` (icon: `layers-2`)
  - `src/parts/defs/rdk-s100.ts` (the J25 port, with `3v3` 1700 mA and `12v` 800 mA power-out lines)
  - `src/checks/rules/tooMuchCurrent.ts` (fix text only)
  - `src/parts/catalog.ts`
- Test: `src/checks/ports.test.ts`, `src/parts/catalog.test.ts`

**Interfaces:**
- **The camera board (Helpers):**
  - Port `j25`, required, with `worksWith: ["rdk-s100"]`.
  - Ports `cam0` and `cam1`: 22-pin sockets whose `3v3` lines share the documented 500 mA budget.
  - A `gmsl` port: one port, whose `12v` line is power-out to the cameras.
  - A 12 V jack port, not required, of the same `dc-*` type as Task 4 if the documents give the same size. If not, follow the spec's fallback: a second sourced supply, or the setting "Powered by its own 12 V supply", default **off**.
- **12 V power path:**
  - With nothing in the jack, the GMSL `12v` line is fed from J25's `12v` through the board, with a budget of **700 mA**. That is the camera board document's own threshold; record the 800 mA S100 figure in a comment.
  - With a supply in the jack, the jack feeds it.
- **`tooMuchCurrent` fix:** when the over-budget source is the camera board's J25-fed 12 V, the fix reads exactly: "Plug a 12 V supply into <camera board name>'s <jack label>."

- [ ] **Step 1: Failing tests:**
  - "camera board on the S100 alone: no warnings"
  - "camera board not on an S100: one todo"
  - "a camera on an unmounted camera board: one todo, not 'no problems'". This is Review Focus 3.
  - "GMSL draw over 700 mA with no jack supply: one too-much-current warning with the exact fix text"
  - "the same with a supply in the jack: no warnings"
  - catalog facts and pinned figures
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement from the camera board's datasheet, pin list and hardware page. The URLs are in `src/parts/defs/rdk-s100.ts` comments and in the spec's sources.
- [ ] **Step 4:** Run the tests. Expect PASS, with the full suite green.
- [ ] **Step 5:** Commit: `feat: add the RDK S100 Camera Expansion Board`.

### Task 6: IMX219 camera and RealSense D457

**Files:**
- Create: `src/parts/defs/<imx219-id>.ts`, `src/parts/defs/realsense-d457.ts`
- Modify:
  - `src/parts/ports.ts` (cable types: the IMX219 ribbon and the D457 GMSL coax)
  - `src/ui/partIcons.ts` (icons: `scan-eye` for the IMX219, `hard-drive` for the D457)
  - `src/parts/catalog.ts`
- Test: `src/checks/ports.test.ts`, `src/parts/catalog.test.ts`

**Interfaces:**
- **IMX219:** the variant D-Robotics lists for the S100 camera board. One required ribbon port, `worksWith: ["rdk-s100-camera-board"]`, and a `3v3` line with its draw.
- **D457:** one required GMSL port, `worksWith: ["rdk-s100-camera-board"]`, and a `12v` power-in line with its documented draw. The coax cable is in the box or priced, per the documents. No USB-C port.

- [ ] **Step 1: Failing tests:**
  - **Success test 3:** an S100 with the 12 V supply, plus the camera board, plus an IMX219 on cam0, plus a D457 on GMSL (with the camera board's jack supplied if its draw needs it) gives `[]`.
  - **Success test 4:** enough D457s to go over 700 mA with no jack supply give one warning with the Task 5 fix text. If one D457 is already over, use one.
  - The IMX219 on a Pi 5 or an X5 gives the plug-fit "isn't made for" or "doesn't fit" warning, whichever the data implies.
  - catalog facts and pinned figures
  - search: "camera" now includes both, and "realsense" finds the D457.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement from the D-Robotics S100 camera board documents and Intel's D457 datasheet.
- [ ] **Step 4:** Run the tests. Expect PASS, with the full suite green.
- [ ] **Step 5:** Commit: `feat: add the IMX219 camera and the RealSense D457`.
