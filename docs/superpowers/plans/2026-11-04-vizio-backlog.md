# Backlog Clearance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix or close every parked review note: the OPEN rows of `triage-A.md` and `triage-B.md`, plus sections C and D of `notes-raw.md`.

**Architecture:** Most rows are small, local fixes whose evidence and proposed fix are already in the triage tables. Each task owns one area of the code and a fixed list of row ids, so no two tasks edit the same lines. Three small engine additions carry the behaviour decisions:
- `fedFrom`, so one power rail can count against another;
- per-socket line limits;
- tie names.

The UI tasks follow the existing React patterns.

**Tech Stack:** React 19, TypeScript, Vite 8, Vitest + jsdom, zod.

**Spec:** `docs/superpowers/specs/2026-11-04-vizio-backlog-design.md`. Triage tables: `docs/superpowers/specs/backlog/triage-A.md`, `triage-B.md` and `notes-raw.md` (sections C and D).

## Global Constraints

- **Commits:** plain messages, with no Co-Authored-By line and no mention of AI, Claude or Anthropic.
- **Before each commit:** run `npx vitest run` (all green), `npx tsc -b` and `npx vite build`.
- **Saved designs:** a change may alter what a saved design shows only when its row says "changes saved designs: yes", or the spec's decision says so.
  - Otherwise `src/design/v1Designs.test.ts`, `src/design/oldDesigns.test.ts` and `src/parts/__snapshots__/catalog.pins.json` stay unchanged.
  - When expectations must change, update them deliberately and list every changed string in the report.
- **Data:**
  - Every figure has a maker's source URL.
  - Estimates carry `estimate: true`.
  - Nothing is guessed.
  - When a lookup finds nothing, use the decision's fallback, and say so in the report.
- **OWNER-DECISION rows are not touched.**
- **Rows:** every row id a task lists ends as one of:
  - fixed, with its commit;
  - closed, with the reason, when the decision says close, or when the code already does it.
  
  The report has a table: row id → outcome → commit or reason.
- **Copy:**
  - Warnings are plain language, for makers.
  - Catalog-name copy stays at 160 characters or fewer per field (A31's decision keeps users' names whole).
  - "a"/"an" follows sound ("a USB-C port").

## Review Focus

1. **A saved design whose warnings change silently.** Every changed string is either listed in a report, or a guard test fails. Tasks 3–6 run the guard tests unchanged first, and change expectations only for rows marked "yes".
2. **A D457 or IMX219 with no catalog part that fits.** No fix may name a socket type the catalog doesn't have. Task 6 adds a sweep test over every port type.
3. **Opening another design while a save is failing loses edits** (A60). Task 8 tests that the open is refused and the edits stay.
4. **Export popups blocked after lazy loading** (A88). Task 9 tests that `window.open` is called before any `await`.
5. **The `fedFrom` sum double-counting** a load reached through both rails (A19). Task 5 tests an Uno with a load on 3V3 only, on 5V only, and on both.

---

### Task 1: Tidy the code (no behaviour change)

**Rows:**
- **A:** A3, A4, A11, A33, A34.
- **B:** B8, B11, B17, B25, B51.
- **C:**
  - snapshot serialiser;
  - `headers.ts` `supply` name includes GND;
  - Pi 5 `as number` cast;
  - `findPort` location;
  - stray comment line (C Task 3);
  - the 12 V supply's plug end labelled "jack" (C Task 4). Close it, citing the line, if the port is already labelled "DC plug";
  - label backing width estimate (C Task 2): replace with a measured-width helper only if it stays testable in jsdom, otherwise document the per-character estimate in a comment and close it.

**Files:**
- Create `src/design/ports.ts`.
- Delete `src/ui/ports.ts`, moving its test to `src/design/ports.test.ts`.
- Modify `src/tables/partsList.ts`, `src/tables/pinTable.ts`, `src/ui/CableView.tsx`, `src/ui/SelectionCard.tsx`, `src/parts/headers.ts`, `src/parts/defs/raspberry-pi-5.ts`, `src/parts/catalog.snapshot.test.ts`, and the files the rows' evidence names.

**Interfaces:**
- Produces:
  - `findPort(d: Design, ref: {part: string; port: string}): {part: PartInstance; def: PartDef; port: PortDef} | null` and `portLabel(d: Design, ref): string`, both in `src/design/ports.ts`.
  - The snapshot serialiser `snapshotOf(def: PartDef): unknown`, which writes `"<undefined>"` for a key whose value is `undefined` and `"<function>"` for a function.

- [ ] **Step 1: Regenerate the snapshot in the new format.**
  - Before regenerating, check with a throwaway script that the old file parsed equals the new file parsed after stripping the markers.
  - Paste the check's output into the report.
- [ ] **Step 2: Make each row's change.**
  - Every existing test passes unchanged, apart from import paths.
  - Run `git diff --stat` and confirm no test expectation strings changed.
- [ ] **Step 3: Run the suite, tsc and build. Commit** "refactor: move findPort to design, tidy helpers and casts, and make the pin snapshot see undefined values".

### Task 2: Missing tests on stable code

**Rows:**
- **A:** A2, A22, A25, A26, A35, A37, A38, A39, A44, A49, A53, A54, A69, A86, A87, A90.
- **B:** B2, B4, B6, B7, B9, B10, B13, B18, B22, B30, B31, B55.
- **C:**
  - "two tests don't assert warning count";
  - "label-over-pin drag half is vacuous";
  - "stray parts[3] assertion";
  - "stand-in test parts to replace" (C Task 5): use real D457s where a test's figures allow it, and keep the stand-ins only where a draw no catalog camera has is needed (state which);
  - "no explicit test that the test-3 parts list omits pi-5-camera-cable". Close it if the existing `toEqual` on rows already proves it, and cite the line.

**Files:** test files only, as each row's evidence names. B4 may add a test-only seam next to `setTestParts`.

- [ ] **Step 1: Write each row's test as its proposed fix describes.**
  - If a new test fails because of a real bug, don't fix it here: record the row, the failing assertion and the bug in the report.
  - Mark that test `it.fails` with a comment naming the row, so the suite stays green. The controller assigns the fix.
- [ ] **Step 2: Run the suite, tsc and build. Commit** "test: cover the parked test gaps".

### Task 3: RDK parts data and lookups

**Rows:** B28 (close: the spec keeps the short cable names), B32, B33, B35, B36, B38, B39 (the port half), B40, B41, B42, B52.

**Files:**
- `src/parts/defs/rdk-x5.ts`, `rdk-x3.ts`, `rdk-x3-module.ts`, `rdk-x3-camera-adapter.ts`;
- the snapshot;
- `src/parts/catalog.test.ts`.

**Decisions:** the spec's rows B33/B38, B39, B40 and B42.
- **B39:** if the carrier's DC jack is documented as taking a 6.0 × 2.5 mm plug, add port `{id: "jack", label: "DC jack", type: "dc-6025"}` to `rdk-x3-module`.
  - Its lines are `jack-vplus` (power-in, `powersPart`, the Module's documented input range, tied to DC+) and `jack-gnd` (in the ground tie). This follows `rdk-s100.ts`.
- **B42:** setting `{id: "u112", label: "U112 jumper fitted", …}`, with the documented default.

- [ ] **Step 1: Write tests for the figures you found.** Each test pins a value and its source, as the catalog tests do (`fig(v.drawMa)` and so on). If B39's port is added, also test:
  - an X3 Module plus the 12 V supply by cable gives `runChecks` → `[]`;
  - the X5 adapter's USB-C in that jack gives one plug-fit "doesn't fit".
- [ ] **Step 2: Run, see them fail. Implement. Update the snapshot deliberately, listing the parts touched.**
- [ ] **Step 3: Run the suite, tsc and build. Commit** "data: RDK board draws, X3 Module jack and range, U112 jumper, and cited comments".

### Task 4: Other parts data

**Rows:** A5 (comment only, per the spec), A12, A41, A42, B60, B62, B63, B69.

**Files:** `src/parts/defs/arduino-uno.ts`, `aa-cells.ts` (A12), `src/design/examples` or wherever A41/A42's evidence points, `ld19-lidar.ts`, `bus-servo-adapter.ts`, `esp32-s3-devkitc-1.ts`, the snapshot, and the catalog tests.

**Decisions:**
- **B62:** the LD19's `pwm` pin becomes `required: true`. Its todo's fix reads: "Ground PWM if you don't drive it: the LD19 datasheet says it must be grounded."
- **B63:** per the spec, look up the jack and a fitting supply. Otherwise the todo stays, and its fix ends with "In Vizio, draw the supply and wire it to DC+ and DC−."
- **A12:** `packVolts` throws on an unknown chemistry, instead of silently falling back.

- [ ] **Step 1: Write the tests.**
  - LD19 alone on a board, with PWM free: one todo with the exact fix above.
  - The rest are figure and source pins.
- [ ] **Step 2: Run, see them fail. Implement. Update the snapshot and the guard expectations deliberately.** B62 adds a todo to saved LD19 designs; list each one.
- [ ] **Step 3: Run the suite, tsc and build. Commit** "data: LD19 PWM grounding, prices with live sources, and pack chemistry checks".

### Task 5: Check behaviour

**Rows:**
- **A:** A19, A27, A30.
- **B:** B49, B70.
- **C:** "GMSL warning names one channel's line"; "550 mA/channel unmodelled"; "no test of an over-budget draw on the plugged supply".

**Files:**
- `src/parts/types.ts`;
- `src/checks/nets.ts`;
- `src/checks/rules/tooMuchCurrent.ts`, `voltageMismatch.ts` or `pinCapability.ts` (A30, B70), `powerWrongPlace.ts` (A27, B49);
- `src/parts/defs/arduino-uno.ts`, `arduino-nano.ts`, `rdk-s100-camera-board.ts`;
- tests in `src/checks/power.test.ts`, `signal.test.ts` and `ports.test.ts`.

**Interfaces (produces):**
- `PinDef.fedFrom?: string`: the id of the power pin of the same part whose budget this rail's load also counts against. Arduino Uno: `"3v3"` is fed from `"5v"`.
- `PinDef.lineMaxMa?: Figure`: on a port line, the most current this socket's line carries to the part at the cable's far end. On the camera board's `gmsl1..4-12v` it is 550, sourced from the hardware page ("a maximum current of 550mA@12V per GMSL camera channel").
- `PartDef.tieNames?: Record<string, string>`: a name for a tie group, keyed by its first pin id. Warnings use it instead of the first pin's label. The camera board gets `{"gmsl1-12v": "GMSL 12 V feed", "cam0-3v3": "MIPI 3.3 V feed"}`.

**Steps:**
- [ ] **Step 1: Write the failing tests.**
  - **A19:**
    - a VIN-fed Uno with a 3.3 V load and a 5 V load, together over the 5 V budget, gets one too-much-current warning naming 5V;
    - the same loads under budget give none;
    - a load on 3V3 only is counted once.
  - **A27:** a VIN-fed Uno plus the LM2596 at 5 V on 5V gets one warning. The fix tells the maker to power the board one way only, citing Arduino's statement. Or, if no source is found, a test pins `[]`, with a comment naming the lookup.
  - **A30:** two inputs on ESP32 GPIO34 give exactly one warning, whose `what` names both parts.
  - **B70:** Nano A6 wired to a digital output gives one problem: "A6 is an analog input only, so it can't read or drive a digital signal."
  - **B49:** the row's probe case.
  - **Camera board:** with three 400 mA test cameras and no jack, `what` contains "RDK S100 Camera Expansion Board's GMSL 12 V feed".
  - **Per-socket:** a 600 mA test GMSL camera on GMSL 2, with a supply in the jack, gives exactly one too-much-current warning:
    - what: "Test GMSL camera can draw up to 600 mA through RDK S100 Camera Expansion Board's GMSL 2, more than one socket can carry."
    - why: "Each GMSL socket carries at most 550 mA."
    - fix: "Use a GMSL camera that draws 550 mA or less."
  - **Supply over budget:** a test supply part rated 1000 mA in the board's jack, with 4 × 300 mA D457s, gives one too-much-current warning naming that supply.
- [ ] **Step 2: Run, see them fail. Implement. Update guard expectations only for these rows, listing each string.**
- [ ] **Step 3: Run the suite, tsc and build. Commit** "checks: count fed-from rails, per-socket limits, named feeds, one warning per input-only pin, and Nano analog-only pins".

### Task 6: Warning copy

**Rows:**
- **A:** A31, A102, A105, A106, A107.
- **B:** B12, B14, B39 (the copy half, if Task 3 added no port), B43, B48, B53, B54, B56, B57, B65, B66.
- **C:** unpowered S100 fix; "take the wire off" for a cable; dead-end "Plug it into a … instead".
- **D:** both items.

**Files:** `src/checks/rules/unfinished.ts`, `plugFit.ts`, `powerWrongPlace.ts`, `voltageMismatch.ts`, `tooMuchCurrent.ts` and `shared.ts`, with their tests.

**Exact copy:**
- **Unpowered S100:** "Plug a 12 V Power Supply into its DC jack, turn on “Powered by its own supply” in its settings, or wire DC+ to a battery or regulator."
  - General rule: when an unpowered part has an empty power-input port that a catalog Power part's port fits, the fix starts "Plug a <supply name> into its <port label>, …".
  - List every other part whose text changes, for example the X5 with its USB-C.
- **D457 on a Raspberry Pi 5 CAM/DISP 0:** fix "Plug it into a GMSL mini-Fakra connector instead, like RDK S100 Camera Expansion Board's GMSL 1."
  - Rule: when no catalog part has a port of the plug's own type, name a port type that a cable joins it to, and the first catalog part with one.
- **Two D457s cabled together:**
  - why: "No cable joins two FAKRA connectors (C-code, blue)."
  - fix: as for the D457 above.
- **D457 alone on a Pi 5:** the has-no-power fix is "Plug GMSL (FAKRA) into an RDK S100 Camera Expansion Board." It matches through `cableTypeFor`.
- **Two power sources joined by a cable:** "take the cable out of <port label>" replaces "take the wire off <pin>".
- **A106, A107, B12, B14, B43, B56/B57:** as the spec's decisions say, with the exact strings in the tests.

**Steps:**
- [ ] **Step 1: Write the failing tests with the exact strings above.**
  - Add a sweep test: for every catalog port type, no `fix` produced by plug-fit for a cable from that port to a Raspberry Pi 5's USB port names a port type that no catalog part has.
  - Add the A31 test: a part renamed to 60 characters appears whole in `what`.
- [ ] **Step 2: Run, see them fail. Implement.**
  - Update guard expectations for changed strings only, listing each one.
  - Run the triage probes again: the probe cases in A105, A106, A107, B12, B14 and B48.
- [ ] **Step 3: Run the suite, tsc and build. Commit** "copy: fixes name parts and sockets that exist, the S100's DC jack, cables, every victim, and the real supply".

### Task 7: The pin card and cable UI

**Rows:**
- **B:** B19, B21, B23.
- **C:** the pin card's routable serial.

**Files:** `src/ui/SelectionCard.tsx`, `src/ui/Diagram.tsx`, `src/ui/CableView.tsx`, `src/ui/WireView.tsx`, `src/ui/wiring.test.tsx` and `src/ui/panels.test.tsx`.

**Exact copy:**
- **ESP32 IO18 card:** contains "serial TX/RX (any pin)".
- **ESP32 GPIO35:** contains "serial RX (any pin)".
- **GPIO1 (UART0, fixed):** keeps "serial TX" and has no "(any pin)".
- **B19:** two ports on one part, by keyboard or drag: "A cable can't join two ports of the same part."
- **B23:** "This cable's other end is gone.", with a Delete button.

**Steps:**
- [ ] **Step 1: Write the failing tests.**
  - `describePin` checks for the three pins above.
  - The B19 status text, for both keyboard and drag.
  - **B21:** after deleting a cable, and a wire, by keyboard, `document.activeElement` is the first end's part button.
  - **B23:** the card renders for a cable whose part was removed from the design JSON.
- [ ] **Step 2: Run, see them fail. Implement.**
- [ ] **Step 3: Run the suite, tsc and build. Commit** "ui: routable serial on the pin card, same-part cable message, focus after delete, and a card for a broken cable".

### Task 8: v1 UI and storage notes

**Rows:**
- **UI:** A55, A56, A61, A62, A63, A65, A66, A67, A68, A70, A71, A72, A73, A74, A75 (close: the spec keeps physical order), A76, A79, A80, A81, A82, A85, A89.
- **Storage:** A43, A46, A47, A50, A51, A60, A64, A84.

**Files:** as each row's evidence names, under `src/ui/` and `src/share/` or `src/storage/`, with tests next to them.

**Decisions:**
- **A60:** while a save is failing, `load(id)` returns `{ok: false, reason: "unsaved"}`, keeps the current design and its edits, and keeps the save error shown.
- **A64:** flush on `visibilitychange` to hidden as well as on `pagehide`.

**Steps:**
- [ ] **Step 1: Write one failing test per row.** Where a row is pure markup, such as A56 or A74, a snapshot of the role or heading level is enough.
  - **A60:** make storage fail; edit; call load(other). Expect the result `{ok:false, reason:"unsaved"}`, the edited design still current, and the status showing the error.
- [ ] **Step 2: Run, see them fail. Implement.**
- [ ] **Step 3: Run the suite, tsc and build. Commit** in two commits, ui and storage: "ui: …" and "storage: keep edits when a save fails, flush on hide, and tidy share decoding".

### Task 9: Lazy exports and the ops note

**Rows:** A88, A103, A108, A94.

**Files:** `src/ui/ExportMenu.tsx`, `src/export/summary.ts`, `src/export/png.ts`, `src/export/diagramSvg.ts`, `src/export/export.test.ts`, and the ops test that A94's evidence names.

**Decision:**
- PNG, SVG, CSV and JSON load with `await import(...)`.
- The summary calls `const w = window.open("", "_blank")` synchronously in the click handler, before any `await`. It then imports `summary.ts` and writes into `w.document`. If `w` is null, it shows the existing popup-blocked message.

**Steps:**
- [ ] **Step 1: Write the failing tests.**
  - Clicking "Summary" calls `window.open` before the module import resolves: mock the import and assert the call order.
  - `npx vite build` puts `react-dom/server` in a chunk other than the entry. A test reads `dist/.vite/manifest.json`, or the step checks it by hand and pastes the chunk list into the report.
  - **A94:** a tighter assertion.
- [ ] **Step 2: Run, see them fail. Implement. Build, and record the main chunk size before and after.**
- [ ] **Step 3: Run the suite, tsc and build. Commit** "perf: load export code on demand, keeping the summary window opening on the click".
