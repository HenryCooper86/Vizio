# Vizio Ready Glow and Console Implementation Plan

> **For agentic workers:** implement task by task; each task is reviewed before the next starts. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a part glows when its wiring is complete, powered and clean; a Console side panel simulates the chosen board and the ready parts wired to it, in the board's own shell, and the diagram animates what the shell does.

**Spec:** `docs/superpowers/specs/2026-11-09-vizio-glow-and-console-design.md`.

**Architecture:**
- **Checks:** one new pure function, `readyParts`, beside the rules; no rule changes.
- **UI:** `PartBox` and `Diagram` get opt-in props (`glow`, `sim`) that exports never pass.
- **Sim:** a new `src/sim/` layer: pure device models and shells, one lazy-loaded panel.
- **Words:** `src/i18n/console.ts`; new `ui.ts` fields for the card line and the top bar button.

## Global Constraints

- **Exports byte-identical:** the SVG/PNG export and the summary never change. Tests assert no `part-glow` and no `data-layer="sim"` in `diagramSvg` output.
- **No design edits:** nothing in `src/sim/` imports `src/design/commands.ts`.
- **No electrical claims:** a simulated reading never prints a current or voltage figure that isn't a catalog figure.
- **Words:** every new text is English and Chinese through a message module; `strayEnglish` passes; part names and pin labels are parameters.
- **Reduced motion:** every animation has a `prefers-reduced-motion: reduce` fallback.
- **Commits:** `area: what changed`; no Co-Authored-By; no AI mention; stage only your own files.
- **Each task ends** with `npm test && npm run build` passing. Tasks 1, 8 and 10 also run `npx playwright test`.

## Review Focus

1. **The example car:** which parts glow, and does each one deserve it (powered, wired, no problem or unfinished todo)?
2. **A TT motor on an unpowered L298N:** no glow.
3. **The SVG export of the car:** unchanged bytes.
4. **`read` on the car's Uno:** a distance line from the HC-SR04 at the scene's default; `servo1 90` turns the horn.
5. **A Pico 2 REPL line outside the API:** the refusal lists what works and evaluates nothing.

---

### Task 1: `readyParts` and the glow (Phase 1)

**Files:**
- Create: `src/checks/ready.ts`, `src/checks/ready.test.ts`, `src/ui/glow.ts`, `src/ui/glow.test.tsx`
- Modify: `src/ui/PartBox.tsx` (prop `glow?: string`), `src/ui/Diagram.tsx` (compute ready set, pass colour), `src/ui/SelectionCard.tsx` (Ready line), `src/i18n/ui.ts` (`card.ready`), `src/styles.css` (`.part-glow` keyframes, reduced motion), `src/export/diagramSvg.test.ts` or `src/ui/exportChunks.test.ts` (no glow in export), `e2e/smoke.spec.ts`, `docs/rulings-2026-11-02.md` (R99–R101), `CLAUDE.md` (one line under checks and ui).

- [ ] `readyParts(design, warnings)` per the spec's three conditions; cached per design and warnings object is not needed (it is cheap).
- [ ] `glowColor(type)` with the per-part table and the kind fallback (`KIND_LOOK` colours).
- [ ] `PartBox`: when `glow` is set, render `<g class="part-glow" pointerEvents="none">` with two rects behind the body; `data-ready="true"` on the part group.
- [ ] `Diagram`: `ready = useMemo(() => readyParts(design, warnings))`; pass `glow={ready.has(p.id) ? glowColor(p.type) : undefined}`.
- [ ] Card line `ui.card.ready` in both languages.
- [ ] CSS: breathe 3 s, `part-glow-in` 0.6 s; reduced motion static.
- [ ] Tests listed in the spec; smoke test "the example car glows".
- [ ] Rulings R99 (ready definition), R100 (short-runtime doesn't block), R101 (no toggle; always on).

### Task 2: Sim core, devices with pins (Phase 2a)

**Files:**
- Create: `src/sim/types.ts` (`Device`, `SimVisual`, `Scene`, `Level`, `BusWrite`), `src/sim/noise.ts` (seeded PRNG), `src/sim/model.ts`, `src/sim/model.test.ts`, `src/sim/devices/index.ts` (registry by part type), `src/sim/devices/{hcSr04,pushButton,tcrt5000,servo,hBridgeMotor,stepper,relay}.ts` and tests.

- [ ] `simModel(design, warnings, boardId)` lists devices per the spec's reasons; uses `readyParts`, `buildNets`, `analyzePower`, `pinSetupModel`.
- [ ] The H-bridge model covers L298N and TB6612 truth tables (read each def and its sources; cite them in comments); the motor's visual is the TT motor part's.
- [ ] Seeded noise from the design id.

### Task 3: Sim core, bus devices (Phase 2b)

**Files:**
- Create: `src/sim/devices/{ssd1306,mpu6050,ld19}.ts` and tests.

- [ ] SSD1306 at 0x3C with 4 × 16 text; MPU-6050 at 0x68 with WHO_AM_I and the register map for accel/gyro/temp (cite the register map); LD19 frames from the synthetic room.

### Task 4: The Arduino console sketch and Serial Monitor shell (Phase 3a)

**Files:**
- Create: `src/sim/shell.ts`, `src/sim/arduinoSketch.ts`, `src/sim/arduinoShell.ts`, tests, golden files `src/sim/__fixtures__/sketch/{car-en,car-zh,esp32-en}.txt`.
- Modify: `src/i18n/console.ts` (create; the protocol's help text and messages).

- [ ] The sketch builds on `pinSetup`'s output and adds the loop; it compiles in spirit (balanced, real library calls).
- [ ] The shell's lines equal what the sketch prints.

### Task 5: The Python evaluator with MicroPython and gpiozero bindings (Phase 3b)

**Files:**
- Create: `src/sim/py/{tokens,parse,eval}.ts`, `src/sim/py/micropython.ts`, `src/sim/py/gpiozero.ts`, `src/sim/pyRepl.ts`, tests.

- [ ] Grammar per the spec; refusal message lists the API; no `eval`/`Function`.

### Task 6: The Console panel (Phase 4)

**Files:**
- Create: `src/sim/ConsolePanel.tsx`, `src/sim/useConsole.ts`, `src/sim/consolePanel.test.tsx`.
- Modify: `src/App.tsx`, `src/ui/TopBar.tsx`, `src/ui/MoreMenu.tsx`, `src/i18n/ui.ts`, `src/styles.css`, `src/i18n/app.zh.test.tsx`.

- [ ] Lazy load; exclusive with the assistant; board select; disclaimer; device strip with scene knobs; terminal with history; Show code.

### Task 7: The diagram overlay (Phase 5)

**Files:**
- Create: `src/ui/SimLayer.tsx`, `src/ui/simLayer.test.tsx`.
- Modify: `src/ui/Diagram.tsx` (`sim?` prop), `src/App.tsx` (pass the visuals while the console is open), `src/styles.css`.

- [ ] One drawing per `SimVisual` kind; reduced motion fallback; export unchanged.

### Task 8: Smoke, docs and rulings

- [ ] `e2e/smoke.spec.ts`: open the console on the car, `read`, see a distance line; `servo1 90` shows the horn.
- [ ] `CLAUDE.md`: `src/sim/` paragraph; `README` if it lists features.
- [ ] Rulings for every call made on the owner's behalf.
