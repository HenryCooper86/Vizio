# Vizio: browser smoke test and hands-on tutorial

Date: 2026-11-07. Base: main at 17e5286 (RMB store deployed).

## Why

Two gaps, one round.

1. Every one of the 945 tests runs in jsdom. Nothing opens the built app in a real browser, so a broken bundle, a lazy chunk that fails to load, a canvas/PNG export that only fails for real, or a drag that only works in jsdom could reach `main` and the server unnoticed.
2. A first-time maker lands on the example obstacle car with no guidance. The core idea (place real parts, wire real pins, read a warning that explains the fix, leave with a pin table) is not obvious from a finished example.

The tutorial's path is also the smoke test's main path, so the two are built together: if the tutorial breaks in a real browser, CI fails.

## Decisions the owner made (2026-11-07)

1. **Hands-on first build.** The tutorial has the maker build something, step by step, and each step moves on when they've done it. Not a read-only tour of the example, not a written guide.
2. **Offered, not forced.** A first visit shows a small "New here?" offer over the example car. Dismissing it is remembered. The tutorial can always be started again from a Help button in the top bar.
3. **Smoke test in CI on every push** (and pull request), against a fresh production build. Not after deploy against the live site, and not only on demand. A local `npm run smoke` is still needed so it can be run and debugged before pushing.

## Goals

- A maker who has never seen Vizio can, in about two minutes, add a board and a sensor, wire them, see a warning, follow its fix, and open the pin table.
- CI fails if the built app doesn't load, if that tutorial path can't be completed with real pointer input, or if the core outputs (save, exports, share link) are broken in a real browser.

## Non-goals

- No smoke test against the live site and no deploy-script change (decision 3).
- One browser: Chromium. No Firefox/WebKit matrix, no screenshot comparison.
- No phone layout work. The tutorial must be usable at the existing narrow breakpoint (≤759 px), but making the app good on phones is its own later round.
- No translation. Tutorial copy is English, like the rest of the UI.
- No change to checks, rules, warning copy, part data or the design schema.
- No second tutorial (motors, power, ports/cables). One path only.

## Anti-goals (failure even if it "works")

- **The tutorial states wrong pin facts.** Pin names, part names and the warning it describes must come from the catalog and from `runChecks`, not from hand-typed copy that can drift. Wrong pin data is the worst bug this app can have.
- It touches the maker's existing designs (the example car or anything they made).
- It nags: shows the offer again after it was dismissed or finished, or reappears on every visit.
- It blocks editing: a modal that captures focus, swallows clicks or keys the app needs (Escape cancels a pending wire, Delete removes a selection, Ctrl+Z undoes).
- It appears on a shared (read-only) link.
- The smoke test is flaky. A smoke test that fails at random gets ignored; it must wait on app state, never on fixed sleeps.

## The tutorial

### Offer and entry points

- **Offer:** on any normal startup (not a share link) where the tutorial hasn't been dismissed or finished in this browser, show a small non-modal card: "New to Vizio? Build your first wiring in about 2 minutes." with **Start** and **No thanks**. Both buttons record the choice so the offer never shows again in this browser. Closing the card any other way counts as "No thanks". *(Claude's call, after the builder check: "first visit" can't be told apart reliably, because startup writes the example car into the store itself and a store with designs but no `last` pointer also opens the example. So the rule is just "not yet answered". Makers who used the app before this release see the offer once too. That's harmless, and it tells them the tutorial exists.)* The decision whether to show the offer is made once per boot, before startup writes anything, and must survive the boot initializer running twice under StrictMode.
- **Blocked storage:** if the flag can't be read or written, the offer shows on each startup and the app otherwise works. That's accepted.
- **Help button:** a new top-bar button (Help/question icon, accessible name "Tutorial") starts the tutorial at any time, whatever was dismissed before. Disabled on a read-only shared design, with the existing read-only reason.
- **Not on share links:** a design opened from `#d=` never shows the offer.
- The remembered choice lives in localStorage under the existing `vizio-maker-v1:` prefix. Reads and writes are wrapped so that blocked storage only means the offer may show again; the app must not break.

### What Start does

Start creates a **new, saved design** named "My first robot" and opens it. The design the maker was on is saved and untouched and stays reachable from Designs. *(Claude's call: the maker keeps what they built, and the example stays one click away.)*

- **Name:** "My first robot". If a stored design already has that name, use "My first robot 2", "3" and so on. *(Claude's call: there is no naming convention for new designs today. `copyName` only covers copies.)*
- **How:** today "New design" lives inline in `DesignsDialog` (`newDesign()`, `store.saveDesign`, then open, with refusals for unsaved edits and conflicts). Extract that path into something App and the dialog both use, instead of writing a second one. If the open is refused (unsaved edits that can't be saved, or another tab's conflict), the tutorial doesn't start, and its card gives the same reason the Designs dialog would, with no "Open anyway". The maker sorts the problem out in the top bar and presses Start again. If the store is full or failing, the card says so the same way.
- **Which design is the tutorial's:** the tutorial remembers its design's id (in localStorage, with the done/dismissed flag). "Left the tutorial design" means the open design's id is no longer that id, however it happened. No per-path hooks are needed.
- **Reload mid-tutorial:** if the app starts on the tutorial design and the tutorial wasn't finished or skipped, it resumes at the step the design implies. Steps come from the design, so nothing more needs storing.

### The steps

The parts are the **Arduino Uno R3** (`arduino-uno-r3`) and the **HC-SR04 ultrasonic sensor** (`hc-sr04`). These were chosen because, run through the real checks on 2026-11-07, they give exactly the sequence below with no other warnings:

| Design state | `runChecks` result |
|---|---|
| Uno + HC-SR04, no wires | one `unfinished` todo for the HC-SR04 |
| + VCC→5V, TRIG→D9, ECHO→D10 | one `unfinished` todo: "HC-SR04 ultrasonic sensor still needs: GND." fix "Wire GND to a GND pin." |
| + GND→GND (any Uno ground: `gnd1`/`gnd2`/`gnd3`) | no warnings |

Steps (the copy is a draft; pin and part names in it must be read from the catalog):

1. **Add the board.** "Open Parts and add an Arduino Uno R3." Points at the Parts button, then (once the library is open) the Uno tile. Done when the design has an Uno.
2. **Add the sensor.** "Open Parts again and add the HC-SR04 ultrasonic sensor. It measures distance with sound." The library drawer closes after each add, so this step points at the Parts button again, then at the HC-SR04 tile once the drawer is open. The tutorial never opens the drawer itself. Done when the design has an HC-SR04.
3. **First wire.** "Wire the sensor's VCC to the Uno's 5V: drag from one pin to the other. (Keyboard: focus a pin, press Enter, then the other pin.)" Highlights both pins. Done when a wire joins HC-SR04 `vcc` and Uno `5v`.
4. **Signal wires.** "Wire TRIG to D9 and ECHO to D10." Highlights the pins. Done when both of those wires exist.
5. **Read the warning.** "Vizio noticed something: the sensor's GND isn't wired. Every warning says what's wrong, why, and how to fix it. Do the fix." Points at the warnings panel and the HC-SR04's GND pin. The sentence about GND is built from the live `unfinished` warning, not hard-coded. Done when HC-SR04 `gnd` is wired to any Uno ground and the warnings list is empty.
6. **The pin table.** "No warnings. The Pin table is your wiring as a list to follow at the bench." Points at the pin table: the panel on wide screens, where it's already showing, and the Pin table tab at ≤759 px, selecting nothing for the maker. This card has a **Next** button and moves on only when it's pressed. *(Claude's call, after the builder check: the pin table is shown by default at every width, so "done when opened" would complete at once and teach nothing.)*
7. **Finish.** "That's it. Next: Export a parts list, Share a read-only link, or open the example car from Designs." One **Finish** button. Finishing records the tutorial as done.

Every card shows "Step N of 6" (the finish card isn't counted) and a **Skip tutorial** link. Skipping ends the tutorial, keeps the design, and records it as dismissed.

**Steps follow the design, not a script.** The current step is the first of steps 1–5 whose condition isn't met in the current design. Undo, deleting a part, or deleting a wire moves the tutorial back to the step that now applies; doing things out of order moves it forward. Step 6 starts once 1–5 are all met. Pressing its Next moves to the finish card, which stays even if the maker then changes the design. Before Next is pressed, if a change un-meets steps 1–5, the tutorial goes back to the step that applies. *(Claude's call: this replaces a Back button, which has no meaning when steps advance on what's in the design.)*

**A wrong wire.** If the maker wires a sensor pin to some other Uno pin, the step stays where it is; the card adds one line saying which pin the wire went to and that they can select it and press Delete, or Undo. Any warning the checks raise shows as usual. *(Claude's call: strict target pins keep the copy and the final "no warnings" state true.)*

**Leaving the tutorial design.** Opening another design, a share link, or deleting the tutorial design ends the tutorial quietly (no "done" or "dismissed" record, so the offer rules are unchanged). Coming back to the tutorial design through Designs doesn't resume it in that session. Only a fresh startup on it does, as above. The Help button restarts the tutorial, with a new design.

**Duplicates.** If the maker adds a second Uno or HC-SR04, the step conditions accept any one of them; highlighting picks the first.

### How it looks and behaves

- A small card, anchored near what it points at on wide screens, docked at the bottom of the screen at ≤759 px. A highlight ring on the target (button, tile, pin, panel, tab). If the target is off-screen in the diagram, the step may fit or pan the view (builder's choice, and it must not count as a design change or an undo step).
- **Non-modal.** The app stays fully usable. The card never takes focus by itself except when it first opens from Start or Help. It doesn't handle Escape (Escape keeps its existing meanings). Its buttons are reachable by Tab.
- Step changes are announced politely (one live region; don't double up with the diagram's announcer in a way that reads twice).
- Respects reduced motion. Works in light and dark, using the existing tokens.

### Tests (jsdom, in the existing suite)

- The step logic as a pure function of the design (and whether step 6's Next was pressed), covering out-of-order, undo, duplicates and the wrong-wire hint.
- **The scripted design goes through `runChecks`** at each step and asserts the table above. If a rule or the Uno/HC-SR04 data ever changes so the tutorial would describe a warning that doesn't happen, this test fails.
- Copy builds pin and part names from the catalog (a test that the names shown equal the catalog's labels).
- Offer rules: shown until answered, not after dismiss/finish, not on share links, once per boot under StrictMode, and storage that throws doesn't break the app.
- Start never modifies the design that was open. A refused Start (unsaved edits, conflict) leaves everything as it was.
- Reload resumes on the tutorial design, and leaving it ends the tutorial.

## The smoke test

- **Tool:** Playwright (`@playwright/test`), Chromium only, as a dev dependency. Tests live in a top-level `e2e/` folder. Vitest's default include would pick up `*.spec.ts` there, so vitest must exclude `e2e/`.
- **Target:** the production build served by `vite preview` (the same files Nginx serves). The site sends no Content-Security-Policy header (checked `ops/nginx-vizio.conf`), so preview behaves like the server here.
- **`npm run smoke`:** builds if needed, serves, runs. Works locally on the owner's Mac and in CI.
- **CI:** a step after "Type-check and build" in `.github/workflows/ci.yml`: install Chromium with its system deps, run the smoke tests against the build that step made. Actions stay pinned by commit SHA as they are now. Keep a failed run's Playwright trace as an artifact. Target well under 2 minutes added.
- **Every test fails on** any uncaught page error, any `console.error`, or any failed request to the app's own origin.
- **Fixed viewport** 1280×800, so parts land in predictable places. Drags target pins through the existing `[data-pin="<partId>:<pinId>"]` attributes and the parts' `[data-part]` ids, read from the page. Each drag runs from one pin's on-screen centre to the other's, using Playwright's real mouse. *(Claude's call.)*
- **Share link:** the context grants `clipboard-read`/`clipboard-write`. The test presses Share, reads the link from the clipboard, and opens it in a new page. *(Claude's call.)* The fallback bar (when the clipboard fails) stays covered by the existing jsdom tests.
- **Versions:** pin `@playwright/test` to an exact version. No browser cache in CI at first. About 30–60 s for the Chromium install is accepted. Add a cache only if the job runs too long.

Scenarios:

1. **First visit:** fresh browser storage. The example car renders (parts and wires present), the tutorial offer shows. Lazy chunks load (open the Export menu).
2. **The tutorial, end to end, with real mouse drags** for every wire: Start → steps 1–7 → Finish. Asserts the GND warning appears at step 5, the warnings list is empty after the fix, and the pin table lists the four wires.
3. **Persistence:** reload after scenario 2. "My first robot" reopens with its four wires, and the offer doesn't show again.
4. **Exports in a real browser:** JSON backup, parts-list CSV and diagram PNG each download a non-empty file. The JSON parses and has the design's parts. The PNG starts with the PNG signature.
5. **Share link:** get the link the Share button gives, open it in a fresh page. It opens read-only (shared banner) with the same parts, and no tutorial offer.

## Docs

- README: a sentence on the tutorial and the Help button; how to run `npm run smoke`.
- CLAUDE.md commands: `npm run smoke` (and that it needs `npx playwright install chromium` once).
- CONTRIBUTING: run the smoke test before a pull request that touches the UI.
- CHANGELOG entry.

## Left to the builder

- Card positioning and the highlight implementation (no new runtime dependency for it is preferred; a small hand-rolled overlay is fine).
- Exact copy, within the rules above and the existing voice (plain, short, explains why).
- How the tutorial finds its targets (data attributes or refs).
- The Playwright config details, port, retries (at most 1 in CI, 0 locally), and whether `npm run smoke` rebuilds every time.
- Which Help/question icon from lucide-react.
