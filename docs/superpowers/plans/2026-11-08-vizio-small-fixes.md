# Vizio Small Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clear four backlog items:
- the 12 Chinese wording fixes
- the assistant stopping when closed
- I²C bus lines in the pin setup code
- tutorial cards that no longer cover pins on short phones

**Architecture:** four independent tasks, each touching its own area: `src/i18n` with GLOSSARY.md, `src/assistant`, `src/export`, and `src/ui` tutorial placement. None of them changes check semantics or part data.

**Tech Stack:** React 19, TypeScript, vitest/jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-small-fixes-design.md`. Read it fully: its numbered lists hold the exact strings.

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/recon-small.md` has file:line notes for Tasks 2–4.

## Global Constraints

- **Text that stays put:**
  - English user-facing text doesn't change, except the new strings this plan adds.
  - Part figures and `src/parts/__snapshots__/catalog.pins.json` don't change.
- **New text:** each new string goes through a message module in both English and Chinese. Chinese follows `GLOSSARY.md`, and `strayEnglish` must pass.
- **Commits:**
  - The message format is `area: what changed`.
  - There's no Co-Authored-By line and no mention of AI.
  - Stage only your own files and commit with `git commit -- <paths>`.
- **Each task ends** with `npm test && npm run build` passing. Task 4 also runs `npx playwright test`.

## Review Focus

1. **A collapsed card on a step with an error:** the error line still shows, so the maker sees why the tap was refused. *(Task 4.)*
2. **Closing the assistant after its answer is finished:** no "stopped" note appears, and the chat is kept. *(Task 2.)*
3. **SDA and SCL on two different controllers (RDK X5 pin 3 with pin 28):** no bus line is written, and a comment says why. *(Task 3.)*
4. **Rotating a phone or resizing during a wiring step:** the framing re-runs, and the pins stay uncovered. *(Task 4.)*
5. **Chinese text after the wording fixes:** every fixture string that quoted 根, 重启 or 去掉 is updated, and nothing still uses the old word. *(Task 1.)*

---

### Task 1: Chinese wording and glossary

**Files:**
- Modify: `GLOSSARY.md`, `src/i18n/tables.ts`, `src/i18n/checks/*.ts` (the 根 and 去掉 strings), `src/i18n/errors.ts`, `src/i18n/export.ts`, `src/i18n/parts.zh.ts`, `src/i18n/tutorials.ts`, `src/parts/parts.zh.test.ts` (`ALLOWED_IN_TEXT`, if needed)
- Modify: `docs/superpowers/specs/backlog/2026-11-08-open-notes.md`
- Test: the existing zh tests and fixtures that quote these strings

- [ ] **Step 1:** Add a test to `src/i18n/glossary.test.ts` (create it if absent). It asserts that no Chinese message module contains `根导线`, `主板重启` or `去掉这`, and that `GLOSSARY.md` contains rows for `复位`, `条`, and the UI ellipsis rule.
- [ ] **Step 2:** Run `npx vitest run src/i18n/glossary.test.ts`. It must FAIL.
- [ ] **Step 3:** Apply spec §1 items 1–12 exactly as written, in both the module code and the glossary. For item 11, add a singular `它` branch to `powerWrongPlace.highWhat`, plus a unit test that calls it with one victim and no limit. Then update the backlog note as the spec's last paragraph of §1 says.
- [ ] **Step 4:** Run `npm test`. Fix every test that quoted an old string by updating the expected Chinese only.
- [ ] **Step 5:** Run `npm run build`, then commit with the message `i18n: Chinese wording fixes and glossary entries`.

### Task 2: Assistant stops when closed

**Files:**
- Modify: `src/assistant/useAssistant.ts` (`Msg` gains `stopped?: boolean`; `stop(reason?: "closed")`), `src/assistant/AssistantPanel.tsx`, `src/i18n/assistant.ts`
- Test: `src/ui/assistantShell.test.tsx`

**Interfaces:**
- Produces: `Msg = { role; content; cutOff?: boolean; stopped?: boolean }`. `stop("closed")` marks a non-empty, unfinished assistant message `stopped: true`.

- [ ] **Step 1: Failing tests** in `assistantShell.test.tsx`, using the manual stream helper from `assistant.test.tsx`:
  - **"closing mid-answer aborts and keeps the partial answer":**
    1. Push "Partial", then click Close.
    2. `signal.aborted` is true.
    3. Reopen. "Partial" shows with the note "Stopped when the panel was closed.". There's no Stop button, the composer is enabled, and there's no `role="alert"`.
  - **"Escape mid-answer does the same":** the same assertions, closing with Escape.
  - **"closing after the answer finished adds no note":** the note is absent.
  - **"zh note":** with lang `zh`, the note reads 「关闭面板时已停止。」.
- [ ] **Step 2:** Run `npx vitest run src/ui/assistantShell.test.tsx`. These tests must FAIL.
- [ ] **Step 3: Implement.** In `AssistantPanel`, add `useEffect(() => { if (!open) a.stop("closed"); }, [open])`. Render the note under a `stopped` message, the same way the cut-off note is rendered. Strings: `stoppedOnClose` in both languages.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass.
- [ ] **Step 5:** Commit with the message `assistant: closing the panel stops the answer`.

### Task 3: I²C bus lines in pin setup code

**Files:**
- Modify: `src/export/pinSetupModel.ts`, `src/export/pinSetup.ts`, `src/i18n/export.ts`
- Modify: `src/export/__fixtures__/pinSetup/{pico,pi5,rdk-x5}-{en,zh}.txt`. Add an OLED on I²C to the Pi 5 and RDK X5 fixture designs in the golden test.
- Modify: `docs/rulings-2026-11-02.md` (add R76; R74 gets "amended by R76")
- Test: `src/export/pinSetupModel.test.ts`, `src/export/pinSetup.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type I2cLine = { controller: string; line: "sda" | "scl"; bus?: number }
  export function i2cBus(partType: string, pinNumber: string): I2cLine | null
  ```
  - `controller` is the printed name, for example `"I2C0"` or `"I2C5"`.
  - `bus` is present only where code can use it: Pico `0`, Pi 5 `1`.

- [ ] **Step 1: Failing table test** in `pinSetupModel.test.ts` covering every mapped pin and some unmapped ones:
  - **Pico 2:** `"4"` → `{I2C0, sda, bus 0}`, `"5"` → `{I2C0, scl, bus 0}`, `"6"` → `null`.
  - **Pi 5:** `"2"` → `{I2C1, sda, bus 1}`, `"3"` → `{I2C1, scl, bus 1}`, `"4"` → `null`.
  - **X3 and X3 module:** `"3"` → `{I2C0, sda}`, `"5"` → `{I2C0, scl}`, `"27"` → `null`.
  - **X5:** `"3"` → `{I2C5, sda}`, `"5"` → `{I2C5, scl}`, `"27"` → `{I2C0, sda}`, `"28"` → `{I2C0, scl}`.
  - **S100:** `"3"` → `{I2C5, sda}`, `"5"` → `{I2C5, scl}`, `"27"` → `{I2C4, sda}`, `"28"` → `{I2C4, scl}`.
  - **Uno:** `"18"` → `null`.

  The S100 page must be re-read before you trust these values (`rdk-s100.ts` `I2C_DOC`). If it disagrees, follow the page, and record the disagreement in the report.
- [ ] **Step 2: Failing golden and branch tests** in `pinSetup.test.ts`:
  - **Pico:** the code contains `from machine import I2C, Pin` (the import list stays sorted) and `i2c = I2C(0, sda=Pin(SSD1306_OLED_I2C_SDA), scl=Pin(SSD1306_OLED_I2C_SCL))`.
  - **Pi 5:** a comment naming I2C bus 1, `/dev/i2c-1` (only if Step 3 found an official source) and `SMBus(1)`.
  - **X5 on pins 3/5:** a comment naming I2C5, with `ls /dev/i2c*`.
  - **X5 with SDA on pin 3 and SCL on pin 28:** the comment "SDA is on I2C5 and SCL is on I2C0: both lines must be on the same bus." and no bus line.
  - **Only SDA wired:** a comment naming the missing line.
  - **Chinese:** each of these in Chinese.
- [ ] **Step 3:** Confirm each source and cite it in a comment beside the map:
  - Pico 2 pinout PDF (already cited in `pi-pico-2.ts`)
  - the Raspberry Pi docs or overlay README for GPIO2/3 = I2C1 and `/dev/i2c-1`
  - the D-Robotics 40-pin I2C page for each RDK

  If `/dev/i2c-1` has no official line, drop it from the Pi comment, as the spec allows.
- [ ] **Step 4: Implement** `i2cBus`, and in `pinSetup.ts` write the bus line or comment for each case in spec §4. Regenerate the golden files and read each diff by eye.
- [ ] **Step 5: Docs.** Add R76: what is now written, the sources, and that only catalog I²C pins are mapped. Then run `npm test && npm run build` and commit with the message `export: I2C bus lines in pin setup code`.

### Task 4: Tutorial card on short phones

**Files:**
- Modify: `src/ui/tourTargets.ts` (add `framePins`), `src/ui/Diagram.tsx` (handle gains `frame`), `src/App.tsx` (pass `onFrame`), `src/ui/TutorialCard.tsx`, `src/styles.css`, `src/i18n/tutorial.ts`
- Modify: `e2e/phone.spec.ts`
- Test: `src/ui/tourTargets.test.ts`, `src/ui/tutorialCard.test.tsx` (or the existing card test file)

**Interfaces:**
- Produces:
  ```ts
  // tourTargets.ts — pure: the pan (dx, dy) and zoom factor that fit `pins` (screen boxes,
  // already padded) inside `free`, never zooming below `minZoom / zoom` of the current zoom.
  // When they can't all fit, it keeps pins[0] plus as many following pins (in order) as fit.
  export const FRAME_MIN_ZOOM = 0.4; // CLEAR_MARGIN / PIN_SPACING
  export function framePins(pins: Box[], free: Box, zoom: number, minZoom?: number):
    { dx: number; dy: number; factor: number; framed: number }
  ```
  - `DiagramHandle.frame(dx: number, dy: number, factor: number): void` zooms about the free area's centre, then pans.
  - The card prop `onFrame(dx, dy, factor)` replaces the one-shot `onPan` use (keep `onFit` for pins off screen).

- [ ] **Step 1: Failing unit tests** for `framePins`, using 390×667 numbers:
  - **Pins already inside:** gives `{dx: 0, dy: 0, factor: 1, framed: n}`.
  - **Two pins 300 px apart vertically, free height 200:** `factor < 1` and the zoom stays ≥ 0.4.
  - **Pins that can't fit at 0.4:** `framed < pins.length`, and pins[0] is inside the result.
  - Assert that `FRAME_MIN_ZOOM === CLEAR_MARGIN / PIN_SPACING`.
- [ ] **Step 2: Failing card tests**, with `innerHeight` 667, docked:
  - **The first wiring step** renders expanded.
  - **A later wiring step** renders collapsed, with a "Show step" button and `aria-expanded="false"`.
  - **Expand:** clicking it shows the body.
  - **Errors:** an error line shows while collapsed.
  - **Height cap:** the card style caps the height at 40vh.
  - **Chinese labels:** 「展开步骤」 and 「收起步骤」.
  - **Framing re-runs** when the card's height changes, so `onFrame` is called again after expanding.
  - **No framing after a manual pan:** `onFrame` is not called after the maker pans (`onUserMove` or the existing manual-move signal; find it in `Diagram`).

  Use `innerHeight` 667 for these tests and restore it afterwards, as the cleanup round did.
- [ ] **Step 3: Implement** spec §2: the compact card, the cap, `framePins`, `frame`, and the re-run rules. Short screen means docked and `innerHeight < 760`.
- [ ] **Step 4: E2E** in `e2e/phone.spec.ts`, as a new test using `test.use({ viewport: { width: 390, height: 667 } })`:
  - Run the Uno tutorial's wiring steps with `tapPin`.
  - After each step's rings appear, check every framed target pin: `uncovered` passes, the pin is inside `section.diagram`, and its bottom is at least 16 px above the card's top.
  - The card's height is ≤ 0.4 × 667.

  Remove the "wiring cards are too tall" comment, and keep the 844 px test.
- [ ] **Step 5:** Run `npm test && npm run build && npx playwright test`. All must pass.
- [ ] **Step 6:** Remove the backlog note's "Small phones" section. Then commit with the message `tutorial: compact card and pin framing on short phones`.
