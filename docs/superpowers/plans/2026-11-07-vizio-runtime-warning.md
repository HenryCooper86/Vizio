# Vizio Battery Runtime Warning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a to-finish note when a battery lasts under 30 minutes at typical draw, in English and Chinese. The Power tab marks the same runtime.

**Architecture:**
- A tenth check rule, `short-runtime`, reads the `powerBudget` blocks that the Power tab shows. That way the note and the tab can't disagree.
- It skips a battery that `too-much-current` already flags.
- Its copy lives in a Chinese/English message module, like the other rules.
- The Power tab marks a runtime under the same threshold.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-07-vizio-runtime-warning-design.md` (read it in full).

## Global Constraints

- **Existing output is unchanged.** No change to any existing warning, the example's warning list, or English text elsewhere. Every existing test passes unchanged. The one exception is a test that asserts the exact rule list or the rule count; if one changes, the report names it.
- **Threshold.** `SHORT_RUNTIME_MIN = 30`, compared against `SupplyBlock.runtimeMin`, which is already rounded like the tab. A rounded 25 warns and 30 doesn't. A `runtimeMin` of 0 warns and says "under 5 minutes" / 「不到 5 分钟」.
- **Shape.** Rule id `short-runtime`, severity `todo`. It goes at the end of `RULE_ORDER` and in `RULES`. `estimate` is `block.estimate`.
- **One warning per mistake.** Skip a battery when a `too-much-current` warning from the same context has that battery in its `parts`.
- **Chinese wording** follows the existing checks pattern: the glossary, full-width punctuation, every figure passed in as a parameter, and the hedge guard (about → 约).
- **Commits** follow the `area: what changed` style, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A battery with no typical draw** (`runtimeMin` absent) gets no note. *(Task 1 test.)*
2. **Two batteries in one design**, one short and one fine, give exactly one note, naming the short one. *(Task 1 test.)*
3. **A maker raising the capacity setting** past the threshold makes the note go away, and the Power tab's mark goes with it. *(Task 2 test.)*
4. **Switching language** re-renders the note in Chinese with the same minutes. *(Task 1 test.)*
5. **Shared supply blocks** (several supplies on one net) get no note. *(Task 1 test.)*

---

### Task 1: The short-runtime rule, in both languages

**Files:**
- Create: `src/checks/rules/shortRuntime.ts`, `src/i18n/checks/shortRuntime.ts`, `src/i18n/checks/shortRuntime.test.ts`
- Modify:
  - `src/checks/index.ts` (`RULES`)
  - `src/checks/types.ts` (`RULE_ORDER`, and the comments "only unfinished is todo" and "(1–9)")
  - `src/i18n/checks/fixtures.ts` (new fixtures)
  - `docs/rulings-2026-11-02.md` (R66: the threshold, its unit, and the skip rule)

**Interfaces:**
- Consumes:
  - `powerBudget(design, lang)` and `SupplyBlock` from `src/tables/powerBudget.ts`. Batteries are blocks with `capacityMah` and `usablePct`, and the block's `supplies[0]` is the battery's part id.
  - the `too-much-current` rule from `src/checks/rules/tooMuchCurrent.ts`
  - `pick` and `Lang` from `src/i18n/lang.ts`
- Produces:
  - `export const SHORT_RUNTIME_MIN = 30;`
  - the rule as a `Rule` registered in `RULES`
  - message module `shortRuntimeMessages: Record<Lang, ShortRuntimeMessages>` with at least `what(battery, minutes)`, `why(capacityMah, usablePct, typicalMa, estimate)`, and `fix(hasCapacitySetting)`. When `minutes` is 0, `what` says under 5 minutes.

- [ ] **Step 1: Write failing tests.** Build fixtures whose loads stay within the pack's current budget, so `too-much-current` stays quiet. Read each fixture's actual `runtimeMin` from `powerBudget` in the test, then:
  - Short pack (e.g. the 2S LiPo with capacity set low): exactly one `short-runtime` to-do. Its `what` names the battery and the minutes, and those equal the block's `runtimeMin`. `parts` includes the battery and its loads, and `estimate` equals `block.estimate`.
  - Boundaries: a rounded 25 warns, 30 doesn't. 0 warns with "under 5 minutes".
  - Skip: a supply that also trips `too-much-current` gets no runtime note.
  - No note for:
    - the example car
    - every existing fixture in `fixtures.ts`
    - a battery with no typical draw (Review Focus 1)
    - a shared block (Review Focus 5)
  - Two batteries in one design: one note, for the short one (Review Focus 2).
  - Chinese:
    - `runChecks(d, "zh")` gives the same id, parts and severity
    - every figure is carried through
    - no stray English
    - the hedge guard holds
    - direct samples for every message function, following `src/i18n/checks/messageTests.ts`
  - The warning list in the App, switched to Chinese, shows the Chinese note with the same minutes (Review Focus 4).
- [ ] **Step 2:** Run `npx vitest run src/i18n/checks/shortRuntime.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS, with every existing checks test unchanged.
- [ ] **Step 5: Commit.** `checks: a to-finish note when a battery lasts under 30 minutes`.

### Task 2: Power tab mark and docs

**Files:**
- Modify: `src/ui/PowerBudget.tsx`, the tables messages (`src/i18n/tables.ts`) for the mark's accessible label, `README.md` ("What the checks do"), `CHANGELOG.md`, `CLAUDE.md` (rule count 9 → 10)
- Test: a case in the existing PowerBudget UI test file, or a new `src/ui/powerMark.test.tsx`

**Interfaces:**
- Consumes: `SHORT_RUNTIME_MIN` (Task 1).

- [ ] **Step 1: Write failing tests.**
  - The Power tab shows a warning mark beside the runtime line when `runtimeMin < SHORT_RUNTIME_MIN`. Its accessible label is "Runs out in under 30 minutes" / 「不到 30 分钟就会耗尽」.
  - There is no mark at 30 minutes or above.
  - Raising the battery's capacity setting in the App past the threshold removes both the mark and the warning note (Review Focus 3).
- [ ] **Step 2:** Implement. Docs:
  - README: one sentence in the checks section.
  - CHANGELOG: an "Added" line.
  - CLAUDE.md: "nine" rules becomes "ten".
- [ ] **Step 3:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`. Expected: all pass. Commit: `ui: the Power tab marks a short runtime; docs`.
