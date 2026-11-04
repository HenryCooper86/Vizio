# Clearing the backlog of parked notes: design

Status: draft for the owner's approval
Date: 2026-11-04
Builds on every earlier Vizio design. Everything there still holds unless this document changes it.

## Why

Each build round parked small review notes "for later". The owner asked to finish all of them before anything else:
- the four items left from the follow-ups and Seeed rounds;
- every older note.

The notes were checked against `main` at ff0b24d. The tables are in `docs/superpowers/specs/backlog/`:

| File | Round | Open | Fixed or gone | Owner decision |
|---|---|---|---|---|
| `triage-A.md` | v1 maker | 64 | 29 | 11 |
| `triage-B.md` | ports and RDK boards | 47 | 21 | 7 |

`notes-raw.md` holds sections C (follow-ups) and D (Seeed). All of C and D is open, apart from what the follow-ups' final fix wave already did.

## Success

This round is done when:
- every OPEN row in `triage-A.md` and `triage-B.md`, and every item in sections C and D, is fixed, or closed by a decision below;
- each one appears in the round's ledger with the commit that fixed or closed it.

## Anti-goals

- **Old designs change without saying so.** A fix may change what a saved design shows only when its row says "changes saved designs: yes", or a decision below says so. Every other change leaves `v1Designs`, `oldDesigns` and the pin snapshot unchanged. Where expected warnings change, the task updates the expectations deliberately and lists each change in its report.
- **Wrong data.** As before:
  - Every figure comes from a maker's document, with its source.
  - Estimates are marked.
  - Nothing is guessed.
  - A lookup that finds nothing falls back to the decision's "if no document" branch.
- **Owner decisions reopened.** Rows marked OWNER-DECISION stay as they are. Examples: the SG90 825 mA estimate (R35), and ESP32 USB 5 V.

## Decisions on the follow-ups and Seeed items (approved in chat, 2026-11-04)

1. **D457 in the wrong place.** Fixes that name a socket must name one the catalog has.
   - A D457 cabled to anything but a GMSL socket gets "Plug it into a GMSL mini-Fakra connector, like RDK S100 Camera Expansion Board's GMSL 1". The same applies when no catalog part has the D457's own socket type.
   - Two parts with the same port type that no cable joins don't get "X can't connect to X". They get "No cable joins two <type>s".
   - The "has no power" fix matches sockets through `cableTypeFor`. The only wording that may change is for parts whose socket is joined by a cable between different types. The task lists every other change, and there should be none.
2. **Unpowered S100.** The fix mentions the DC jack first: "Plug a 12 V supply into its DC jack, turn on …, or wire DC+ …".
3. **Two power sources.** When the joining link is a cable, the fix says "take the cable out" instead of "take the wire off".
4. **Camera board power.**
   - The over-700 mA warning names the shared feed ("RDK S100 Camera Expansion Board's GMSL 12 V feed"), not GMSL 1.
   - The documented 550 mA per GMSL socket becomes a per-socket limit, checked against the camera on that socket. A test camera proves it.
   - A test covers too much draw on the board's own 12 V supply.
5. **Pin card.** ESP32 pins with `routable` serial show "serial TX/RX (any pin)". GPIO34–39 show "serial RX (any pin)".
6. **Code.**
   - `findPort` moves out of `src/ui`.
   - The pin snapshot's serialiser records undefined and function values, so the guard can see them.
   - The section C code notes are fixed.

## Decisions on the older product calls (Claude's calls, for the owner to check)

| Row | Decision |
|---|---|
| A5 | No new rule. No catalog part draws real current from io pins, so a 200 mA chip-total check could never fire. Cite the ATmega328P limit in a comment in arduino-uno.ts, saying why it isn't checked. |
| A19 | Count the Uno's 3.3 V loads against its 5 V budget when it runs from VIN. Done generally: a power pin can say it is fed from another rail (`fedFrom`), and too-much-current adds its load to that rail's. The figure is an estimate from the cited schematic. |
| A27 | Warn when a board powered through VIN or its jack also gets an outside supply on its 5 V pin. Cite Arduino's own warning. If no maker document says so, pin today's quiet behaviour with a test instead. |
| A30 | One warning per input-only pin, listing every input on it. |
| A31 | Keep users' part names whole in warnings. The 160-character limit is for the catalog's own copy, so tests check it with catalog names only. A test pins that a long user name is shown whole. |
| A60 | Opening another design while the save is failing stops the open, keeps the edits, and shows the save error. |
| A75 | Free pins stay in the board's physical order, as the pin table is. Close. |
| A88, A103, A108 | Load the export code on demand. The summary window opens at the click, so popups aren't blocked; its content is written once the code has loaded. A test proves the window opens synchronously. |
| A106 | The motor-on-board-rail warning names the supply actually on the rail when the rail is fed from outside. |
| B12 | The bridge fix names a bridge already on the diagram, if there is one ("Put RDK X3 Camera Adapter 2 between them"). Otherwise it names the catalog part. |
| B14 | An empty required port's fix names a board from `worksWith`. With no list, it names the catalog parts whose socket fits. If there are none, it names the socket type. |
| B21 | After deleting a cable or a wire, focus moves to the first end's part. |
| B23 | A cable with a missing end shows a small card: "This cable's other end is gone", with Delete. |
| B28 | Keep the short cable names. Close. |
| B33, B38 | Both RDK boards use one method for their own draw: the maker's recommended adapter rating minus the budgets the board gives out. Both stay estimates. If the X5's adapter rating can't be found, keep today's figures and explain the method in a comment. |
| B39 | Look up the X3 Module carrier's DC jack. If it takes a 6.0 × 2.5 mm plug, make it a `dc-6025` port tied to DC+/DC−, so the 12 V supply plugs in. Otherwise the fix says "a supply of about 11.4–12.6 V". |
| B40 | Look up a documented input range for the carrier. If none is found, keep 12 V ± 5 % as an estimate. |
| B42 | Add a setting for the U112 jumper, with the documented default. Default behaviour is unchanged. |
| B43 | Split mixed firm and estimated victims into two clauses ("will" for firm, "may" for estimated). |
| B53 | Keep the "Helpers → adapter" wording rule, and pin it with a test. |
| B56, B57 | A part with an empty required port is never suggested as a supply. The unpowered-X5 fix names a mounted PoE module. |
| B62 | The LD19's PWM line becomes required, with the todo "Ground PWM if you don't drive it", per the datasheet. Saved LD19 designs with PWM free gain this todo. |
| B63 | Look up the Bus Servo Adapter's DC jack. If a sourced catalog supply fits it, model the jack as a port tied to DC+/DC−. Otherwise keep the todo, and make its fix say a supply must be drawn. |
| B70 | A Nano A6 or A7 wired as a digital pin is a problem warning ("A6 is analog input only"). |

Every other OPEN row follows its "proposed fix" column.

## Order of work

*Claude's call.*
1. Code tidying with no behaviour change, and the missing tests on stable code.
2. Parts data and lookups.
3. Check behaviour.
4. Warning copy.
5. The pin card and the cable UI.
6. The older UI, storage and export notes.

Each stage ships on its own.
