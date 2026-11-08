# Vizio Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the parked faults, record the ¥ rate check, and review the Chinese text.

**Architecture:** Small, local fixes in the power budget, the tutorial engine, i18n strings, CSS and e2e helpers. There is no new module.

**Tech Stack:** React 19, TypeScript, vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-cleanup-design.md`

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/cleanup-research.md`. It has file and line pointers, the cause of each fault, and the probes.

## Global Constraints

- **Unchanged:**
  - every part figure and `src/parts/__snapshots__/catalog.pins.json`
  - every warning's English text
  - every existing test, unless this plan names it
- **Text:**
  - New user-facing text goes through a message module in English and Chinese.
  - English must stay byte-identical, except the servo tutorial copy.
- **Commits:** in the `area: what changed` style, with no Co-Authored-By line and no mention of AI.
- **Each task ends with** `npm test` and `npm run build` passing. Tasks touching UI or e2e also run `npx playwright test`.

## Review Focus

1. **A 760–960 px desktop window in Chinese:**
   - The top bar stays one row.
   - Designs, Share and Export keep their accessible names. *(Task 3 e2e.)*
2. **A motor with one terminal on a driver and the other on a second supply's driver:** it is listed once. *(Task 1 test.)*
3. **A cable between two parts whose names are Chinese:** no space next to a Chinese character. *(Task 2 test.)*
4. **A held setting step on a 390×667 phone:** both the checkbox and the warnings badge are reachable. *(Task 3 e2e.)*
5. **A ground pair joined only through an uncabled port's ground line:** not joined. *(Task 1 test.)*

---

### Task 1: Power budget and tutorial ground fixes

**Files:**
- Modify: `src/tables/powerBudget.ts`, `src/checks/nets.ts` (export an idle-line helper), `src/tutorial/steps.ts` (`groundLinks` uses it)
- Test: `src/tables/powerBudget.test.ts`, `src/tutorial/walks.test.ts` or a new `src/tutorial/ground.test.ts`

**Interfaces:**
- Produces `isIdleLine(d: Design, partId: string, pin: PinDef): boolean`, exported from `src/checks/nets.ts`.
  - True when `pin.port` is set and no cable in `d.cables` has an end on that part and port.
  - `buildNets` and `groundLinks` both use it.

- [ ] **Step 1: Failing tests.**
  - **One count for a motor:**
    - Setup: two `aa-pack-6` packs (p1, p2) and two `l298n` (d1, d2), plus one `tt-gear-motor`. Wire p1 + → d1.vs and p2 + → d2.vs, then d1.out1 → motor m1 and d2.out3 → motor m2.
    - Assert: `powerBudget(design).flatMap(b => b.loads).filter(l => l.part === motorId)` has length 1.
  - **TB6612 label:** the existing loose assertion around `powerBudget.test.ts:152` becomes an exact `toBe("TT gear motor 2 via TB6612FNG motor driver B01")`. Keep the test's actual format; the research file has the exact string.
  - **Ground through an idle port:**
    - Setup: a fixture part registered with `setTestParts`. It has header GND pins g1 and g2, plus a port with a ground line gp, and gp is tied to both g1 and g2.
    - With no cable on the port, a tutorial ground pair joined only through gp is not met, and `buildNets` agrees.
    - With a cable on the port, the pair is met.
- [ ] **Step 2: Implement.**
  - Hoist the motors set above the per-block loop.
  - Sort outputs by label with `localeCompare(…, "en", { numeric: true })` in both output loops.
  - Add `isIdleLine` and use it in `buildNets` and `groundLinks`.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `power, tutorial: a motor counts once, outputs in label order, tutorial grounds skip idle port lines`.

### Task 2: Copy fixes, rate ruling, backlog note

**Files:**
- Modify:
  - `src/i18n/tutorials.ts` (servo copy, en and zh, body and touch)
  - `src/tutorial/defs.ts` (comment only, if it repeats the claim)
  - `src/i18n/ui.ts` (zh `cableAdded`, `cable`, `toText`, `toName`, `pluggedInto`)
  - `docs/rulings-2026-11-02.md` (R71)
  - `docs/superpowers/specs/backlog/triage-A.md` and `triage-B.md` (a superseded note at the top)
- Test: `src/tutorial/walks.test.ts`, an i18n UI test

- [ ] **Step 1: Failing tests.**
  - **Servo copy:** the English step text contains "Servo library" and "PWM"; the Chinese contains "Servo 库" and "PWM". The zh strayEnglish test still passes; add "Servo" to its allowed words only if needed.
  - **Cable spacing:**
    - `UI.zh.diagram.cableAdded("备用摄像头 摄像头连接器", "RDK X5 CAM2")` is `"已添加线缆：从备用摄像头 摄像头连接器到 RDK X5 CAM2。"`
    - `cableAdded("Pi 5 USB-C", "X5 USB-C")` contains `"从 Pi 5 USB-C 到 X5 USB-C"`
    - `cable`, `toText`, `toName` and `pluggedInto` get matching cases.
- [ ] **Step 2: Implement.**
  - Use the exact wording in spec fix 3.
  - Write R71 from spec item 9: the source re-read, the 2026-11-05 fixing 6.7156 from FXStreet's headline, rate kept, and the cost if wrong.
  - Add the triage note from spec item 11.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `copy: servo PWM wording says what Vizio checks, Chinese cable spacing; docs: R71 rate check, stale triage note`.

### Task 3: Top bar, phone card cap, tapPin

**Files:**
- Modify: `src/styles.css`, `src/ui/TopBar.tsx` (aria-labels), `src/ui/ExportMenu.tsx` if needed, `src/ui/TutorialCard.tsx`, `src/ui/tourTargets.ts` if the measurement lives there, `e2e/phone.spec.ts` (`tapPin`)
- Test: `e2e/smoke.spec.ts`, `e2e/zh.spec.ts`, `e2e/phone.spec.ts`, `src/ui/tutorials.test.tsx`

- [ ] **Step 1: Failing tests.**
  - **Top bar, desktop and zh projects:**
    - At 940×800 and 800×800, `.topbar`'s height is under 70 px, which means one row. Measure first to confirm 57 px means one row.
    - `getByRole("button", { name: "Designs" })` and `{ name: "Share" }` resolve, plus the Chinese names in zh.
  - **Card cap, unit test:**
    - Setup: mock the `.selection-card` rect (bottom 600) and an innerHeight of 700, on a held setting step with the sheet open.
    - Assert: the card's `maxHeight` is 120 px or more and no more than the space below the sheet, and it scrolls.
  - **Card cap, phone e2e at 390×667:** run the battery tutorial to a held USB step, then check that the checkbox and `.warn-badge` are uncovered.
- [ ] **Step 2: Implement.**
  - Add the CSS media steps and aria-labels.
  - Cap the card in `TutorialCard`.
  - In `tapPin`, after each tap, poll `done() || note changed || view changed`. If a note appeared and the view didn't change, throw `` `tap on ${pin} was refused: "${noteText}"` ``.
- [ ] **Step 3:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`, then commit: `ui: top bar stays one row from 760 px, phone tutorial card fits below the sheet; e2e: tapPin reports refused taps`.

### Task 4: Chinese text review

**Files:**
- Modify: Chinese strings only, in `src/i18n/*.ts`, `src/i18n/checks/*.ts` and `src/i18n/parts.zh.ts`
- Notes: write the doubtful-points list to the task report, and the controller copies it to the round's notes

- [ ] **Step 1:** Read `GLOSSARY.md` and every Chinese string. Fix only clear faults:
  - wrong or inconsistent terms against the glossary
  - grammar errors
  - mistranslations that change meaning
  - stray English that `strayEnglish` doesn't catch
  - spacing against `zhGap`'s rule

  Don't touch English. Don't restyle sentences that are correct.
- [ ] **Step 2:** For each fix, update any test that pins that exact Chinese string, and only those tests.
- [ ] **Step 3:** Run `npm test && npm run build && npx playwright test --project=zh`, then commit: `i18n: Chinese review fixes`.
