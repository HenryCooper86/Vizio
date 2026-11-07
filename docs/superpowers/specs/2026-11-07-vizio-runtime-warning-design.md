# Vizio: battery runtime warning

Date: 2026-11-07. Base: main at e2d8113.

## Why

The Power tab already works out how long each battery lasts. But a maker only sees it if they open that tab. A robot whose pack lasts ten minutes is a planning mistake as real as a missing ground, so it should appear where the other warnings do. The power budget round (2026-11-06) kept warnings unchanged on purpose and said a later round might turn the budget into one. This is that round.

## Decisions the owner made (2026-11-07)

1. **The trigger.** Warn when a battery's runtime at the design's typical draw is **under 30 minutes**.
2. **The severity.** It's a **to-finish note** (severity `todo`), shown with the other notes and not counted as a wiring problem. The wiring is right; the pack is just small for what it runs.
3. **Release.** Pre-approved as before: after the final review passes, push, then deploy.

## What it says

One warning per battery supply whose Power-tab runtime (`SupplyBlock.runtimeMin`) is under 30 minutes. The warning has three parts, in English and Chinese:

- **What:** "<battery> lasts about N minutes at typical draw." N is the block's `runtimeMin`, which is already rounded the way the Power tab rounds it: to 5 minutes below an hour. When it's 0, say "under 5 minutes", as the tab does. *(Claude's call after the builder check.)*
- **Why:** "Its <capacity> mAh (<usable>% usable) is spread across <typical> mA of typical draw." Plus a short note that the figure assumes everything draws its typical current all the time, so real runtime is often longer.
- **Fix:** use a pack with more capacity (more mAh) at the same voltage, or run fewer loads from this pack. It never suggests another kind of battery: a 2S LiPo in place of 4×AA would over-volt 6 V parts (SG90, TT motors), and the runtime model doesn't use a pack's current rating. When the pack's capacity is a setting, also point at it: "If your pack is bigger, set its capacity in its settings."

How it uses the data:
- **Figures** come from the power budget's block for that supply: runtime, capacity, usable fraction and typical mA. Nothing is recomputed differently.
- **Estimates:** when the block's figures are estimates (`estimate`), the text says "about" and the warning is marked `estimate: true`. The existing star and footnote then apply.
- **Highlighting:** `parts` is the battery plus the block's loads, and `wires` are the wires on the battery's + net and on the rails parts in its block make (a buck's OUT+), never the − or ground, like the existing current rule.

## Rules

- **Where the number comes from.** Use the same `powerBudget` blocks the Power tab shows, so the tab and the warning can never disagree.
  - A battery appears in a block with `runtimeMin` defined.
  - Shared blocks, where several supplies feed one net, have no runtime today, so they get no warning.
  - `runtimeMin` absent (no typical draw) means no warning.
- **One mistake, one warning.** If the `too-much-current` rule already warns for that supply, skip the runtime note. The overload is the bigger mistake, and its fix (a bigger supply) covers both.
  - The rule's helper `overloads` (in `tooMuchCurrent.ts`) gives each warning with the part whose supply it flags. Skip the battery when that part is the battery itself or a part inside its block (an LM2596 the pack feeds, overloaded by an RDK X3). An overload on another supply that only shares a load with the pack (a USB Uno's 5V also on the L298N's +5V) doesn't skip it: the pack's runtime is unchanged. The block's `overPeak` can't be used: the two follow motor current differently. *(Claude's call after the builder check.)*
- **Placement.** The rule is the tenth in `RULES`, id `short-runtime`, placed at the end of `RULE_ORDER`. Since it's a to-do, it sorts after the problems anyway.
- **Threshold.** A named constant `SHORT_RUNTIME_MIN = 30`, compared against the rounded `runtimeMin`, so the tab and the note always agree. Log the ruling as R66 in `docs/rulings-2026-11-02.md`.
- **Power tab.** A runtime under the threshold is marked in the tab too (a small warning mark beside the runtime line, coloured as a to-do like the warnings panel's to-finish items, with an accessible label and a matching tooltip), so the two places agree.
- **Unchanged:** the bundled example (about 180 minutes) and the tutorial (no battery).

## Known effects

- **Default AA packs almost never get this note.** An AA pack within its rated current (1,000 mA alkaline, 2,000 mA NiMH) lasts well over 30 minutes at the default 1,700 mAh. Any heavier load already trips `too-much-current`, which takes precedence. So the note mostly appears for small LiPo packs, or packs whose capacity the maker set low. That's the physics, not a gap. *(Claude's call after the builder check.)*

The RDK X5 and S100 typical currents are heavy-load estimates, so their runtimes read short. A battery-powered RDK board will often get this note. It is marked as an estimate, and the why says real runtime is often longer. That's acceptable: the estimate is the best figure Vizio has, and the owner already knows about it from the power budget round.

## Anti-goals

- **Disagreement.** The warning and the Power tab must never show different runtimes.
- **False certainty.** A runtime built from estimates must never read as exact.
- **Breaking existing behaviour.** No change to any existing warning, the example's warning list, or English text elsewhere.
- **Two notes for one supply.** No double warning for a supply the current rule already flags.

## Tests

- **The rule.** Use a fixture with a small pack whose loads stay within its current budget, so `too-much-current` stays quiet. Good candidates:
  - the 2S LiPo (5,000 mA budget) with its capacity set low
  - a 4×AA pack with its capacity setting set low

  Check the real `runtimeMin` from `powerBudget` and pick values that land under 30. Assert:
  - one `short-runtime` to-do
  - its minutes equal the block's `runtimeMin`
  - English and Chinese text, with facts carried through and no stray English
  - the estimate flag
- **Boundaries:**
  - a rounded runtime of 25 minutes warns
  - 30 minutes doesn't
  - 0 minutes warns, saying "under 5 minutes"
  - a design whose supply also trips `too-much-current` gets no runtime note
- **No new warnings elsewhere.** The example car and every existing rule fixture gain no new warning, except ones built for this rule.
- **The Power tab.** It shows the mark when runtime is under 30 minutes and not otherwise.
- **Chinese.** The new message module follows the checks pattern: direct samples, the hedge guard, and fixture tests.

## Also update

- `src/checks/types.ts`: the comments saying "only unfinished is todo" and "(1–9)".

## Left to the builder

- The exact copy, within the decisions above and the house voice.
- How the rule reads the power budget without a circular import. If `powerBudget` and the checks would import each other, move the shared walk to where both can use it.
- The Power tab mark's look.
