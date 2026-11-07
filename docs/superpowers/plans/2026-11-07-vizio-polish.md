# Vizio Polish Round Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the phone and Chinese rounds' parked items:
- Chinese for Vizio's own pin-label notes
- one word for a socket on a part
- the English "(mAh) (mAh)" bug
- touch helpers moved out of `Diagram.tsx`
- a phone tutorial smoke test in both languages

**Architecture:**
- A display-only `pinLabelText(lang, label)` rewrites known Vizio annotations in Chinese. Every place that shows a pin label uses it. Sorting, comparisons and layout keep the raw label.
- The other items are small, independent changes.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-07-vizio-polish-design.md`. Read it, especially "Settled after the builder check".

## Global Constraints

- **English output** is unchanged, except the settings card's number-setting label, which shows its unit once.
- **Existing tests stay unchanged**, with two exceptions, and the report names each one:
  - Chinese expectations that contain annotated pin labels, updated to the new Chinese form
  - the one English settings-card expectation, if any
- **Pin data** (ids, labels in `src/parts/defs/`, `__snapshots__/catalog.pins.json`) is unchanged.
- **Display only.** The printed part of a pin label is never altered. Only these annotations change, and only in Chinese:

  | English | Chinese |
  |---|---|
  | `(pin N)` | `（N 脚）` |
  | `(pin N, off)` | `（N 脚，关）` |
  | `(MCU N)` | `（MCU N 脚）` |
  | `DC jack ±` | `DC 插座 ±` |
  | `DC plug ±` | `DC 插头 ±` |
  | `Servo N …` | `舵机 N …` |
  | `Bus N …` | `总线 N …` |
  | `Signal` | `信号` |

  Sorting, comparisons and layout keep the raw label.
- **No new runtime dependencies.**
- **Commits** follow the `area: what changed` style, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A label with two parentheses**, such as "3V3(OUT) (pin 36)", keeps its own "(OUT)" and gets only the suffix rewritten. *(Task 1 test.)*
2. **S100 SW6 variants**: the same pin id is labelled "(pin 3)" in one setting and "(pin 3, off)" in another, and in Chinese both keep the number and the off state. *(Task 1 test.)*
3. **A warning naming an annotated pin, rendered in Chinese**, shows the Chinese annotation, while its English twin is byte-identical. *(Task 1 test.)*
4. **Sorting pins by label** gives the same order in both languages. *(Task 1 test.)*
5. **The phone tutorial smoke in Chinese** isn't flaky: zoom detection is language-neutral and there are no fixed sleeps. *(Task 4.)*

---

### Task 1: Chinese pin-label annotations everywhere

**Files:**
- Modify:
  - `src/i18n/partText.ts` (add `pinLabelText`)
  - `src/i18n/testing.ts` (`strayEnglish` protects each label's Chinese display form)
  - every place that shows a pin label: `src/checks/rules/*` via `ctx.lang`, `src/tables/pinTable.ts`, `src/tables/powerBudget.ts`, `src/ui/PartBox.tsx`, `src/ui/SelectionCard.tsx`, `src/ui/Diagram.tsx` (aria names and the hint), `src/tutorial/steps.ts`, and the exports through these
- Test: `src/i18n/pinLabel.test.ts`, plus updates to the Chinese expectations the change exposes

**Interfaces:**
- Produces: `export function pinLabelText(lang: Lang, label: string): string;`
  - In English it is the identity.
  - In Chinese it applies end-anchored rewrites for the suffixes and anchored rewrites for the prefixes and whole labels, as in Global Constraints.
- Call sites that sort or compare labels keep the raw label: `rules/shared.ts` `localeCompare`, voltageMismatch `/^LV\d+$/`, motorOnPin's comparisons, and `layout.ts` sizing.

- [ ] **Step 1: Write failing tests.** In `pinLabel.test.ts`, over every catalog part × every setting variant × every pin:
  - English is the identity.
  - The Chinese display:
    - contains every number in the label
    - contains every token of the printed part, meaning the label with the annotation removed
    - contains 关 if and only if the label has ", off"
    - has no `strayEnglish` words
  - Exact cases:
    - "GP0 (pin 1)" → "GP0（1 脚）"
    - "3V3(OUT) (pin 36)" → "3V3(OUT)（36 脚）"
    - "I2C5_SCL (pin 5, off)" → "I2C5_SCL（5 脚，关）"
    - "GPIO_MCU_36 (MCU 11)" → "GPIO_MCU_36（MCU 11 脚）"
    - "DC jack +" → "DC 插座 +"
    - "DC plug −" → "DC 插头 −"
    - "Servo 1 G" → "舵机 1 G"
    - "Bus 2 Vcc" → "总线 2 Vcc"
    - "Signal" → "信号"
    - "Trig", "D9", "SVP (GPIO36)", "J25 12V" unchanged
  - In a Chinese App, the card for an S100 pin with SW6 off shows "（N 脚，关）".
  - A Chinese warning naming an annotated pin shows the Chinese form, and the English is unchanged. Take a fixture from `src/i18n/checks/fixtures.ts` that names a Pico or S100 pin.
  - Sorting pins by label gives the same order in both languages.
- [ ] **Step 2:** Run `npx vitest run src/i18n/pinLabel.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Thread the function through every display site. Switch `strayEnglish` to protect `pinLabelText("zh", label)` forms instead of raw labels. Update the Chinese expectations this exposes, naming each in the report.
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS, with English tests unchanged.
- [ ] **Step 5:** Run `npx playwright test`. Expected: all pass, since the zh spec uses Uno and HC-SR04 pins.
- [ ] **Step 6: Commit.** `i18n: Chinese for Vizio's own notes in pin labels`.

### Task 2: One word for a socket, and the settings unit shown once

**Files:**
- Modify: `src/i18n/parts.zh.ts`, any other Chinese text using 连接器 for a socket on a part, `src/i18n/GLOSSARY.md` (if the rule needs an example), and the number-setting label message (`src/i18n/ui.ts`, `numberLabel`) or its use in `src/ui/SelectionCard.tsx`
- Test: `src/i18n/glossary.test.ts`, plus a settings-card case in an existing UI test file or a new one

**Rules:**
- 接口 is a receptacle on a board or part body: J2000, J25, CSI sockets on boards, and the GMSL sockets on the expansion board.
- 连接器 is the plug on a cable or ribbon end, or on a module's attached lead: camera modules' "摄像头连接器", the LD19's connector, and the RealSense FAKRA.
- The settings card skips the unit when the label already ends with `(unit)`.

- [ ] **Step 1: Write failing tests.**
  - Every Chinese part text (`parts.zh.ts` and the outputs of `partText`, `portTypeLabel` and `cableTypeName`) that contains 连接器 is on an explicit allowed list of cable-end uses.
  - The English settings card for a 2S LiPo shows "Capacity (mAh)" once, with no "(mAh) (mAh)". The Chinese card shows the unit once.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Update any Chinese test expectations that pin the old wording, and name each in the report.
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS.
- [ ] **Step 5: Commit.** `i18n: 接口 for sockets on parts; settings unit shown once`.

### Task 3: Touch helpers out of Diagram.tsx

**Files:**
- Create: `src/ui/touchTargets.ts`, `src/ui/touchTargets.test.ts`
- Modify: `src/ui/Diagram.tsx`

**Interfaces:**
- Produces from `touchTargets.ts`: `pinchView`, `tapTargetOf`, `endCentres`, `COVERS` and `hintFor(lang, …)`, with the same signatures as today's module-level functions plus `lang` for `hintFor`. `hintFor` uses `pinLabelText`.
- `src/ui/touchPick.ts` is unchanged.

- [ ] **Step 1:** Move the helpers without changing behaviour. Run `npx vitest run src/ui`. Expected: every existing test passes unchanged.
- [ ] **Step 2:** Add unit tests for the pure helpers:
  - `pinchView`: zoom about the midpoint, and clamping
  - `hintFor`: English and Chinese text for a pin and a port, including an annotated pin label
- [ ] **Step 3:** Run `npm test && npm run build`. Expected: PASS. Commit: `ui: touch helpers live in their own module`.

### Task 4: Phone tutorial smoke in both languages, docs

**Files:**
- Modify: `e2e/phone.spec.ts`, `CHANGELOG.md`, `CLAUDE.md` (mention `pinLabelText` beside `partText` in the i18n bullet, and `touchTargets.ts` beside the touch helpers)

**Rules:**
- `tapPin` zoom detection is language-neutral: the view transform changed and the `.wire-hint` shows a note.
- Add `test.describe` blocks for English and for Chinese (`test.use({ locale: "zh-CN" })`). Each runs the hands-on tutorial by taps from Start to Finish.
  - Each checks that the wiring steps' copy contains "Tap" or 点按 (whichever the Chinese copy uses), never "drag" or 拖.
  - Each checks that every pin a step asks for is not covered by the docked tutorial card: the pin centre isn't inside the card's bounding box.

- [ ] **Step 1: Write the scenarios.**
- [ ] **Step 2:** Run `npx playwright test` three times in a row. Expected: all pass each time.
- [ ] **Step 3: Docs.** A CHANGELOG "Changed"/"Fixed" line, and the CLAUDE.md bullets.
- [ ] **Step 4:** Run `npm test && npm run build && python3 ops/test-release.py`. Then commit: `test: phone tutorial by touch in English and Chinese, docs`.
