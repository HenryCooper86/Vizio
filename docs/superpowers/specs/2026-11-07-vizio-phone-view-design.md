# Vizio: phone view

Date: 2026-11-07. Base: main at 25207dd (tutorial and smoke test deployed).

## Why

Hobby makers look things up on their phones at the bench: which pin goes where, what a warning says, what to buy. Today Vizio is built for a desktop. Below 760 px it stacks a fixed 320 px diagram strip over the tables. There's no pinch-zoom. Wiring means dragging between pins about 16 px across, and a one-finger drag that starts on a part moves it, even when the maker only meant to scroll the view. The top bar wraps into two rows.

## Decisions the owner made (2026-11-07)

1. **Check at the bench, plus light edits.** On a phone a maker can open designs and share links, pan and pinch-zoom the diagram, and read warnings, the pin table, the parts list and the power budget. They can also make the edits that work well by touch: add, move, rename and delete parts, wire by tapping one pin and then the other, undo and redo, export and share. Big wiring jobs stay comfortable on a desktop, and that's fine.
2. The owner asked for this round and the Chinese interface to be worked through to the end. Each round is pushed to `main` and deployed once it passes its final review.

## Goals

- At 360–480 px wide (the "phone" range) every screen fits: no sideways page scrolling, nothing cut off, and every control can be tapped.
- On the diagram, one finger pans and two fingers pinch-zoom around the fingers.
- Tapping a pin, then another pin, makes a wire. Tapping a port, then another port, makes a cable.
- The pin table reads well on a phone: one entry per wire, nothing to scroll sideways.
- The tutorial still works by touch.

## Non-goals

- No native app, install prompt, offline mode or service worker.
- No new features. Everything a phone does here, the desktop already does.
- No landscape-specific layout. It just mustn't break.
- No change to the checks, part data, design schema or exports.
- No translation (that's the next round). New copy is English, written so it's easy to translate later: whole sentences, no text glued together from pieces.

## Anti-goals (failure even if it "works")

- **A tap wires a pin the maker didn't mean.** Wrong pin data is the worst bug this app can have. A tap that lands between two pins must never pick one by guesswork.
- **The desktop changes.** Mouse and keyboard behaviour, layout above 759 px, and every existing test stay as they are. The phone changes apply only at ≤759 px or to touch input.
- **Pinch-zoom zooms the whole page** instead of the diagram, or a pan gesture scrolls the page.
- **Scrolling moves things.** A one-finger drag that was meant to pan must not move a part or start a wire.
- **Sideways page scroll** at 360 px anywhere, including with the drawer, cards, the tutorial or the shared-link banner open.

## The design

### Layout (≤759 px; phone refinements at ≤480 px)

- **Top bar: one row.** Parts, the design name (shortened with an ellipsis), Undo, Redo, Fit, Export, and a **More** (⋯) menu holding Designs, Share and Tutorial. Export is the existing Export menu component, shown icon-only, so its tests stand unchanged. Saving status shows as a small icon. Its full text stays available to screen readers and on tap. The zoom +/−/100% buttons are hidden at ≤759 px, since pinch replaces them, while Fit stays. Above 759 px the top bar is unchanged. *(Claude's call after the builder check: Export stays its own menu rather than being nested inside More.)*
- **Diagram:** `min(60svh, 560px)` tall instead of a fixed 320 px. The page scrolls below it to the tables. The canvas already has `touch-action: none`, so gestures on it never scroll or zoom the page.
- **Bottom panel:** keeps its tabs (Pin table, Parts list, Power).
  - At ≤480 px the **pin table** becomes a list, one entry per wire: "Arduino Uno R3 · D9 → HC-SR04 ultrasonic sensor · Trig", with the wire type (Signal, Power, Ground and so on) as a tag. The data is the same `pinTable()` rows. Only the presentation changes.
  - The **parts list** and **power** tables scroll sideways inside their own panel, never the page.
- **Selection card:** at ≤759 px it becomes a sheet along the bottom of the diagram. It's full width, at most 50% of the diagram's height, and scrolls inside. That way it doesn't cover the top-right of a small diagram. Its close button and actions are at least 44×44 px.
- **Parts library drawer:** full width at ≤480 px. Today it's `min(300px, 86vw)`. Tiles stay in two columns.
- **Warnings badge and list, shared-link banner, notices, the share-link popover, the Designs dialog and the Export menu:** they fit at 360 px and their controls are at least 44 px tall.
- **Tutorial card:** it already docks at the bottom. With the drawer full width at ≤480 px, the existing rule (the card goes behind the drawer when less than 240 px is left) already applies.

### Touch on the diagram

All of this applies to `pointerType === "touch"` only, at any width, so tablets get it too. Mouse and pen behave exactly as today. Layout changes follow width (≤759 px), and 44 px targets follow `@media (pointer: coarse)` as well as ≤759 px. *(Claude's call after the builder check: a touch laptop loses finger drag-to-wire but keeps the mouse.)*

- **Selecting on touch:** a target (part, wire, cable, pin, port, empty canvas) is acted on only when the finger lifts without moving, so it's a tap. Today the mouse selects on pointer-down. On touch that would pop the selection card up in the middle of a scroll. *(Claude's call.)*

- **One finger on empty canvas:** pan. A tap with no movement clears the selection, as a click does today.
- **Two fingers:** pinch-zoom around the midpoint between the fingers, and pan as the midpoint moves. Clamp to the existing zoom limits. When one finger lifts, the remaining finger carries on panning, with no jump. A second finger arriving mid-gesture cancels whatever the first finger had started (a part move, a draft wire), and the design stays unchanged.
- **One finger on a part:**
  - A tap selects it.
  - A drag moves it only if that part was already selected when the finger touched down (read before anything changes the selection). Otherwise the drag pans and selects nothing. *(Claude's call: this stops scrolling from moving parts by accident. Tap, then drag, is a common pattern for this.)*
  - A move is one undo step, as today.
- **Pins and ports:**
  - **Tap a pin:** it becomes the start of a pending wire, the same `pending` state the keyboard's Enter sets today, drawn highlighted. No card opens: a full-width sheet would cover half the diagram just as the maker looks for the second pin. Instead, a one-line **hint strip** at the top of the diagram names the pin and gives the next step: "Arduino Uno R3 · D9 — tap the other pin". It has two buttons, **Details**, which opens the pin card and keeps the pending state, and **Cancel**.
  - **Tap a second pin:** the wire is made (`addWire`, one undo step) and the wire card opens, showing both ends by name, so the maker sees exactly what they wired.
  - **What clears the pending state:**
    - tapping the same pin again
    - the hint's Cancel
    - tapping anything that isn't a pin or port (empty canvas, a part, a wire, a cable), which then does its normal tap action
    - Undo or Redo
    - opening the drawer, More, Designs or Export
    - the open design changing
    - a second tap that fails (duplicate wire, cap reached, same-part or busy cable, or mixing a pin and a port). This shows the existing message, as the keyboard path does.

    A stale pending pin must never wire on a later tap.
  - **Ports:** the same, making a cable.
  - **Read-only:** a tap selects, with no pending state.
- **Dragging from a pin on touch pans.** It doesn't draft a wire, because on touch a drag means "scroll" and pins are dense. *(Claude's call: tap-tap is the touch way to wire.)*
- **Hitting a pin with a finger:** pins are 20 design px apart, so at a typical fitted zoom of 0.5 to 0.7 they sit 10 to 14 screen px apart, smaller than a fingertip.
  - Take the nearest pin or port centre to the touch point, measured in screen px. It is picked only if it's within **22 px** and the next-nearest is at least **8 px** farther away than it, so there's a clear winner.
  - Otherwise the tap is **ambiguous**. If anything is within 22 px, the diagram zooms in 2× around the touch point (clamped to the existing maximum) and the hint says "Zoomed in — tap the pin you want." Nothing is picked and nothing else changes. If nothing is within 22 px, it's an ordinary canvas tap.
  - Every pick is visible before anything is wired: the first pin shows in the hint strip, and the result shows in the wire card. Undo is one tap away.

  *(Claude's call after the builder check: the first draft's "exactly one within 22 px" rule refused almost every tap at normal zoom. The clear-winner rule plus zoom-on-ambiguity never guesses between two close pins, and stays usable.)*
- **Library tiles' descriptions:** on desktop these are tooltips, which don't exist on touch. The part card doesn't show the description today, so add the part's catalog `description` to the part card, at every width.

### Tutorial copy on touch

The wiring steps (3–5) say "drag from one pin to the other (Keyboard: …)" today. When the last pointer used was touch, they say "Tap the sensor's VCC, then the Uno's 5V." The names still come from the catalog. This uses the same `tourCopy` options pattern as `libraryShown`, with a new `touch?: boolean`.

"Last pointer used" comes from a small shared tracker. A `pointerdown` listener on `window` (capture phase) records the last `pointerType`. Before any input, it starts from `matchMedia("(pointer: coarse)")`. It's exposed as a hook. *(Claude's call.)*

## Tests

- jsdom tests through the Diagram, with pointer events carrying `pointerType: "touch"`:
  - tap-tap wiring creates one wire, as one undo step, and opens the wire card
  - tapping the same pin, empty canvas, a part, or Undo cancels the pending wire, and a later pin tap starts fresh instead of wiring from the stale pin
  - a drag starting on a pin pans and makes no wire
  - a drag on an unselected part pans; a drag on a selected part moves it
  - pinch changes the zoom about the midpoint
  - a second finger cancels a move, leaving the design unchanged
  - mouse pointers keep today's behaviour (the existing tests stand untouched)
- Nearest-pin resolution as a pure function:
  - a clear winner within 22 px with the runner-up ≥ 8 px farther gives that pin
  - a close runner-up gives "ambiguous"
  - nothing within 22 px gives "none"
  - at a higher zoom the same physical tap becomes a clear winner
  - in the Diagram, an ambiguous tap zooms in 2× around the touch point and wires nothing
- Layout:
  - The ≤480 px pin table renders one list entry per `pinTable()` row, with both ends' names.
  - The top-bar More menu holds Designs, Share, Export and Tutorial at ≤759 px, and the desktop top bar is unchanged.
- **Smoke test (Playwright),** a new phone project using Chromium's mobile emulation (390×844, `hasTouch`, `isMobile`):
  1. The example opens with no sideways scroll (`scrollWidth <= innerWidth`), including with the drawer, the selection card and the More menu open.
  2. Add an Uno and an HC-SR04 through the drawer, then wire VCC→5V with two `touchscreen.tap`s on the pin centres. One wire appears and the wire card names both ends.
  3. The pin table shows the wire as a list entry.
  4. A share link opens read-only on the phone viewport.

  The desktop smoke project stays as it is.

## Left to the builder

- How the More menu is built (reuse the Export menu's pattern).
- The hint's exact placement (top of the diagram is suggested) and its live-region wiring. Don't double-announce alongside the diagram's existing announcer.
- Gesture state-machine structure inside `Diagram.tsx`. If it grows, a small `touch.ts` helper next to it is fine.
- Whether the 44 px targets come from a `@media (pointer: coarse)` block, the ≤759 px block, or both.
