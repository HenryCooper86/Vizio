# Triage B: ports and RDK boards round (2026-11-03) notes

> **Superseded (2026-11-08):** the OPEN rows in this table were cleared by the 2026-11-04 backlog round. Only the OWNER-DECISION rows still stand.

Checked against `main` at ff0b24d (2026-11-04). Each `;`-separated piece of a note is its own row. A qualifier that isn't an issue on its own ("fine at cap", "harmless") stays in the row it qualifies. The process notes in the Tasks 20–22 line ("review ❌", "fix round 1 sent") are not rows.

How the rows were checked:
- **Behaviour probes:** a throwaway test (since deleted) ran `runChecks` on the scenarios marked "probe".
- **Mutation probes:** in a scratch copy of `src`, the code was changed and the full suite (642 tests) re-run. The suite still passed with the `onA` branch removed from plugFit.ts:88, and again with both `!p.port` filters removed from pinCapability.ts:148 and :159.

Out of scope here: section C (follow-ups notes), section D (Seeed notes), and moving `findPort` out of `src/ui`.

| id | note | status | evidence | proposed fix | changes saved designs? | size | area |
|---|---|---|---|---|---|---|---|
| B1 | T1: usb-c/csi-15 `PORT_TYPE_LABEL` wording was the implementer's own; revisit with T10 copy | FIXED | src/parts/ports.ts:23-25 and :52-55. Since 21c77bf (T10) the labels follow quoted Raspberry Pi doc wording ("USB-C port", "15-pin … CSI connector"). | — | — | — | parts-data |
| B2 | T1: catalog tests don't check unique line names per port | OPEN | src/parts/catalog.test.ts:3376-3430 has no such check. It holds today only because every line goes through `portLine` (ports.ts:411-427, id `${port}-${line}`) and pin ids are unique (catalog.test.ts:99). But `extra` may override `id`. | In the "ports" describe, assert that every line pin's id is `${port.id}-${port.line}`, or that (port.id, line) pairs are unique. | no | S | tests |
| B3 | T1: catalog tests don't check unique cable type ids | FIXED | src/parts/catalog.test.ts:3432-3435 "cable type ids are unique" | — | — | — | tests |
| B4 | T2: `searchParts`/`CATALOG` iteration ignores the test override (later fixture tests must know) | OPEN | src/parts/catalog.ts:83-106. `allParts()` now exists and plugFit.ts:46,105 and unfinished.ts:112,206 use it. But `searchParts` (catalog.ts:102), `partsList` (src/tables/partsList.ts:22), `batteriesFor` (src/checks/rules/shared.ts:86) and Library.tsx:20 still read `CATALOG` only. Nothing says so where tests set the override. | Add to the `setTestParts` comment (catalog.ts:83) that only `getPart`/`allParts` see test parts, and that `searchParts`, `partsList` and `batteriesFor` don't. | no | S | tests |
| B5 | T2: v1 fixture built by mutating a v2 sample, not literal JSON | OBSOLETE | Literal version-1 JSON now exists: src/design/v1Designs.fixture.json, parsed in src/design/v1Designs.test.ts:33-36, and the literal `V1_PI5_DESIGN` in src/design/oldDesigns.test.ts:19ff. The mutated case at src/design/schema.test.ts:96-106 is still there but redundant. | — | — | — | tests |
| B6 | T2: `void s; void l2;` in schema.test duplicate-id case | OPEN | src/design/schema.test.ts:116-120 | Drop `s, l2` from that case's destructuring and remove the `void` line. | no | S | tests |
| B7 | T3: commands.test "addCable allows a plug that does not fit" duplicates "joins two free ports", garbled comment | OPEN | src/design/commands.test.ts:239-243 has the same rig and the same supply↔load USB-C call as :193-200. Its comment at :241 is garbled. | Use a csi-22 port (test-board cam0) to a csi-15 port (test-camera), assert `cableTypeFor(...)` is undefined and the cable is added, and rewrite the comment. | no | S | tests |
| B8 | T3: `isPortLine` repeats `pinExists`' lookup + `resolvePins` | OPEN | src/design/commands.ts:94-105, called at :118-119 | One `findPinDef(d, ref)` that returns the `PinDef` or undefined. `addWire` refuses when it is missing or has `.port`. | no | S | design-schema |
| B9 | T3: limit test pads cables with nonexistent parts (relies on check order) | OPEN | src/design/commands.test.ts:223-237 pads with `pad-a-${i}`/`pad-b-${i}` parts that don't exist. It passes only because `addCable` checks the new ends' ports before the cap (commands.ts:155-161). | Pad with cables between real test-hub ports, as schema.test.ts:135-140 does, so the design is valid. | no | S | tests |
| B10 | T4: no tests for cable ignore cases (missing part/port, unmatched line) or wires-then-cables order on one net | OPEN | src/checks/nets.ts:99-135 (ignore paths) and :184-191 (wireIds order). nets.test.ts:369-431 has none of these. The only wire+cable test, :415-428, puts them on different nets. Assertions that mix wires and cables sort first (ports.test.ts:548). | In nets.test "cables": a cable to a missing part, one to a missing port, and one with a line on only one side add nothing. A net with a wire and a cable lists `wireIds` as [wire…, cable…]. | no | M | tests |
| B11 | T4: `infos.find` per cable end, O(parts); fine at cap | OPEN | src/checks/nets.ts:99-102 (`lineDefs`) and :113-116 (`takes`) each call `infos.find` per end | Build `const byId = new Map(infos.map(p => [p.id, p]))` once and look ends up in it. Low value. | no | S | checks |
| B12 | T5: bridge fix names the catalog part even when a bridging part is already placed (harmless) | OPEN | src/checks/rules/plugFit.ts:82-84. Probe: Pi camera straight into an RDK X3 with an X3 Camera Adapter already placed still says "Put the RDK X3 Camera Adapter between them." | When a placed part of `bridge.id` has both fitting ports free, name it ("Put RDK X3 Camera Adapter 2 between them") with `partName`. | yes (fix text) | S | checks |
| B13 | T5: onA free-port branch untested | OPEN | src/checks/rules/plugFit.ts:86-88. Every "instead, like" test has the accessory as `cable.a` (ports.test.ts:58-72, :441-449, :685-694). Mutation probe: replacing the `onA` branch with `undefined` leaves all 642 tests passing. | Add a plug-fit test with the board end first, e.g. `cable([mod,"cam1"],[cam,"cam"])` on RDK X3 Module with a Pi camera. Expect "…like RDK X3 Module's CAM0." (probe output). | no | S | tests |
| B14 | T5: port todo fix wording vague | OPEN | src/checks/rules/unfinished.ts:239 "Plug a cable into ${label}, from a part with a matching socket." Probe: the PoE module and the X3 adapter get exactly this. | Name the port type and a target, e.g. "Plug it into an RDK X5's PoE header" (from `worksWith`, or catalog parts with a cable type that fits). See judgement list. | yes (fix text) | S | checks |
| B15 | T5: no-power fix says "Plug a power supply into <port>" even when the port is cabled to an unpowered source | FIXED | src/checks/rules/unfinished.ts:158-192 walks plugged feeds to "Power X first" / "Connect X's port first". Tests: src/checks/ports.test.ts:751-766 and :1454-1481. | — | — | — | checks |
| B16 | T6: Diagram `usedPorts` memo deps include `design.parts` | FIXED | src/ui/Diagram.tsx:512 deps are `[design.cables]` | — | — | — | ui |
| B17 | T6: visual.test.ts imports design/commands twice | OPEN | src/export/visual.test.ts:2 and :4 | Merge them into one `import { addCable, addPart, renameDesign, renamePart } from "../design/commands"`. | no | S | tests |
| B18 | T7: wiring.test "port to pin is refused" drag assertion is vacuous | OPEN | src/ui/wiring.test.tsx:750. `status()` already holds the message from the keyboard case at :737. The `data-target` checks at :743 and :748 are real, but the drag's own message is never checked. | Split the drag half into its own test, or reset the status (e.g. Escape → "Cable cancelled.") before each drag and assert the message after each `pointerUp`. | no | S | tests |
| B19 | T7: two ports on the same part — keyboard says vague "Couldn't add that cable.", drag says nothing | OPEN | src/ui/Diagram.tsx:432-434 (keyboard). In the drag path, :357-366 has no branch for the same part, so it is silent. | Add `SAME_PART_MESSAGE` ("A cable joins two different parts.") and use it in `cablePorts` and in the drag branch when `from.ref.part === to.ref.part`. | no | S | ui |
| B20 | T7: every cable is tabbable before parts (front-loaded tab order) | FIXED | Since f3511ce cables have `tabindex="-1"`. Test: src/ui/wiring.test.tsx:782-794. | — | — | — | ui |
| B21 | T7: focus lost after deleting a cable (same as wires) | OPEN | src/ui/Diagram.tsx:238-250 (Delete key → `onSelect(null)`) and src/ui/SelectionCard.tsx:219-221 (card button). Neither moves focus, so it falls to `<body>`. | After a delete from the card or the key, focus the diagram `<svg>` (or the first end's port button) so keyboard users keep their place. Do the same for wires. | no | S | ui |
| B22 | T8: no test for `parseDesign` price sanitising with cable type ids | OPEN | src/design/schema.ts:125-128 keeps `cableTypeById` keys. schema.test.ts has no `prices` case. | schema.test: `prices: { "pi-5-camera-cable": 2, "warp-core": 9 }` loads as `{ "pi-5-camera-cable": 2 }`. | no | S | tests |
| B23 | T8: SelectionCard shows nothing for a cable with a missing end | OPEN | src/ui/SelectionCard.tsx:205-208 returns null when `cableShape` is null. Unreachable today: `parseDesign` rejects such cables (schema.test.ts:122-123) and `deletePart` removes them. | Render the card from `portName` (it already falls back to `ref.port`) with the name "Cable" when `shape` is null, or drop the note as unreachable. | no | S | ui |
| B24 | T8: `findPort` duplicated across partsList, CableView, PinTable | FIXED | One helper, src/ui/ports.ts:6-14 (d2ceee8). Used at src/tables/partsList.ts:42, src/ui/CableView.tsx:25,33, src/tables/pinTable.ts:82 and src/ui/SelectionCard.tsx:191. | — | — | — | ui |
| B25 | T8: `portLabel` duplicated | OPEN | src/tables/pinTable.ts:85-88 `portLabel` and :91-95 `cableName` duplicate src/ui/CableView.tsx:24-27 `portName` and :41 (cable name). The fallbacks differ slightly. | Export one `portName` and one `cableName(d, a, b)` beside `findPort`, and use them in pinTable and CableView. | no | S | ui |
| B26 | T10: pi-camera-ribbon priceUsd 1 borrowed from Standard–Mini | FIXED | src/parts/ports.ts:162-164: $0, "no price of its own" (7d582fe). | — | — | — | parts-data |
| B27 | T10: revisit when another csi-15 part lands | OWNER-DECISION | Other csi-15 parts have landed (X3 Module CAM0/CAM2, X3 adapter 15PIN, Yahboom camera), and the $0 line is now reachable. It is deliberate and locked in: src/parts/ports.ts:162-164, and src/checks/ports.test.ts:451-471 ("that cable only ships in a box, so it has no price of its own"). | — | — | — | parts-data |
| B28 | T10: cable names differ from Raspberry Pi's terms | OPEN | "Standard–Mini camera cable" (src/parts/ports.ts:170) matches. "Standard camera cable" (:160) does not match Raspberry Pi's "Standard-Standard camera cable", quoted at :79-80. | Rename `pi-camera-ribbon` to "Standard–Standard camera cable" (see judgement list). | yes (parts-list/pin-table/label text) | S | parts-data |
| B29 | T10: long cable name shows as the diagram label | FIXED | Short names since 7d582fe (src/parts/ports.ts:160,170). Labels sit above the boxes on a backing since 16b8f7f. | — | — | — | parts-data |
| B30 | T10: `pinCapability` `!p.port` filter untested | OPEN | src/checks/rules/pinCapability.ts:146-161. Mutation probe: with both `!p.port` filters removed, all 642 tests pass. Header supply pins come before port lines, so `find` never reaches a port line. | A test with a board whose only fitting supply is a port line, e.g. a fixture part with a header 5V pin and a USB-C VBUS line, where the fix must not name VBUS. | no | S | tests |
| B31 | T10: obstacleCar test duplicates an assertion | OPEN | src/examples/obstacleCar.test.ts:10-12 and :16 both run `expect(runChecks(obstacleCar())).toEqual([])` | Delete the first `it` (lines 10-12). | no | S | tests |
| B32 | T11: X5 budget comment should say which source is X5-scoped | OPEN | src/parts/defs/rdk-x5.ts:62-69 doesn't say the 40-pin page is "written for all RDK boards". rdk-x3.ts:75-77 and rdk-x3-module.ts:80-82 do. | Mark the 40-pin quote as all-RDK and the hardware introduction as X5 scope, as the X3 files do. | no | S | parts-data |
| B33 | T11: X5 `BOARD_DRAW` derivation inconsistent with the 500 mA budget | OPEN | src/parts/defs/rdk-x5.ts:74-82 subtracts "40Pin … 1A @ 5V" (1,000 mA), but the rail budget used is 500 mA (:70). | Product call: recompute with the budgets actually used, or keep 1,500 mA and say why the larger interface figures are subtracted (see judgement list). | yes if value changes | S | parts-data |
| B34 | T11: `line()`/headerPins duplicated from raspberry-pi-5.ts | FIXED | src/parts/defs/rdk-x5.ts:1-2,135-156,190-211 use the shared src/parts/headers.ts:27 and src/parts/ports.ts:411 (d2ceee8). | — | — | — | parts-data |
| B35 | T11: X5 `MANUAL` source unused | OPEN | src/parts/defs/rdk-x5.ts:28-29 is listed in `sources` (:244) but backs no figure or quote. | Cite what it supports in a comment, or drop it from `sources`. | no | S | parts-data |
| B36 | T12: X3 description says "2GB or 4GB" while the price is the 2GB board | OPEN | src/parts/defs/rdk-x3.ts:217 vs :230 (Waveshare 2GB, :37-41). The X5 has the same pattern: rdk-x5.ts:219 "4GB or 8GB" vs :232 (4GB). | Add "The price is the 2GB board." to both descriptions, as rdk-x3-module.ts:249 does. | no | S | parts-data |
| B37 | T12: no committed power test for the untied VBUS power-in shape | FIXED | src/checks/ports.test.ts:976-993 powers `rdk-x3` with usb on and off through its VBUS power-in by cable. :859-912 checks X5↔X3 VBUS nets. | — | — | — | tests |
| B38 | T12: X3 `BOARD_DRAW` method differs from the X5's | OPEN | src/parts/defs/rdk-x3.ts:88-93 uses the FAQ's 2 A minimum. src/parts/defs/rdk-x5.ts:74-82 subtracts interface figures from the 5 A adapter. | Pick one method for both and say it in each comment (see judgement list and lookups). | yes if a value changes | S | parts-data |
| B39 | T13: X3 Module no-power fix suggests "battery or regulator" for a 12 V input no catalog part can supply by wire | OPEN | src/checks/rules/unfinished.ts:100-103. Probe: X3 Module with supply off gives "…or wire DC+ to a battery or regulator." The 12 V supply exists but connects only by a dc-6025 cable, and the Module's DC input is pins (rdk-x3-module.ts:180-205). | When no catalog battery fits, use the supply wording `suppliesFix` uses: "…or wire DC+ to a supply of about 11.4–12.6 V". See judgement list for the port option. | yes (fix text) | S | checks |
| B40 | T13: X3 Module ±5 % DC estimate is narrow | OPEN | src/parts/defs/rdk-x3-module.ts:93-102 (11.4–12.6 V, estimate) | Needs a documented range or an owner call (see judgement list and lookups). | yes if changed | S | parts-data |
| B41 | T13: X3 Module description vs priced SKU | OPEN | src/parts/defs/rdk-x3-module.ts:249 says "any RAM, eMMC or wireless option", but the price (:49-55, :268) is SKU 24839, 2GB/32GB with wireless. | End the description with "The price is the 2GB, 32GB eMMC wireless module (RDK X3 MD 102032) with the carrier." | no | S | parts-data |
| B42 | T13: U112 jumper not modelled | OPEN | src/parts/defs/rdk-x3-module.ts:161-167 documents U112, but the header 5V is always power-out. | Add a boolean setting "U112 jumper fitted" (default off). When on, the 5V pins become a power-rail with powersPart and the board's input figures. | no (default off) | M | parts-data |
| B43 | T13: mixed firm+estimated victims make the whole sentence "may" | OPEN | src/checks/rules/voltageMismatch.ts:167 (`victims.some(estimate)`), :176 and :187 | Name the victims in two clauses: "…into A, which can't take X, and B, which may not". Keep `estimate` true when any victim is an estimate. | yes (warning text) | S | checks |
| B44 | T13: `limitOf` uses exact `own===3.3` compare (float drift risk) | FIXED | src/checks/rules/voltageMismatch.ts:40-46 now uses the `LOW_CLASS = 2.5` threshold (:33; 9cca701) | — | — | — | checks |
| B45 | T13: RDK 3.46 V withstand figure not used for 3.3 V victims | OWNER-DECISION | src/checks/rules/voltageMismatch.ts:26-31 and 9cca701 ("keep the firm 3.6 V limit for every 3.3 V-class pin"). It only matters for a signal between 3.46 and 3.6 V, e.g. an HC-SR04 Echo whose VCC is on an LM2596 set to about 3.5 V. | — | — | — | checks |
| B46 | T14: note the SIP 20 W figure beside the 5.5 A draw estimate | FIXED | src/parts/defs/rdk-s100.ts:115-117 | — | — | — | parts-data |
| B47 | T14: note that SW6 routes chip pins (the device tree picks the function) | FIXED | src/parts/defs/rdk-s100.ts:149-155. The setting help (:418) says the same. | — | — | — | parts-data |
| B48 | T14: power-wrong-place says "a pin the board uses itself" for a supply on a switched-off pin | OPEN | src/checks/rules/powerWrongPlace.ts:234-241. Probe: an AA pack's + on S100 pin 8 gives "…UART2_TX (pin 8, off), a pin the board uses itself." | Move `switchedOff` (pinCapability.ts:173) to shared.ts. In `signalPin`, call a switched-off pin "a signal pin that isn't connected while “40PIN switch (SW6)” is set to …". | yes (warning text) | S | checks |
| B49 | T14: `switchedOff()` only tries one setting at a time | OPEN | src/checks/rules/pinCapability.ts:183-198. Latent: S100 SW6's two levers act on disjoint pins (3/5/8/10 vs 12/35/38/40). | Leave as is until a part needs two settings at once, but note the limit in the doc comment (:168-172). | no | S | checks |
| B50 | T15: single-port line helper copied across camera files | FIXED | src/parts/ports.ts:411-427 `portLine`, used by every camera file (e.g. rdk-x5-camera-rs800w.ts:1,82-86) (d2ceee8) | — | — | — | parts-data |
| B51 | T15: doc constants copied across camera files | OPEN | `DOCS`, `DOWNLOADS`, `ACCESSORIES`, `FX`, `PI_POWER_DOC` and the 250 mA `DRAW` are repeated in src/parts/defs/rdk-x5-camera-rs800w.ts:9-36, rdk-x3-camera-rs400w.ts:9-33, rdk-x3-camera-rs800w.ts:9-35 and rdk-stereo-camera.ts:9-32 | Move the shared D-Robotics URLs and the camera draw figure into one module (e.g. src/parts/defs/rdk-camera-docs.ts) and import them. | no | M | parts-data |
| B52 | T16: adapter comment should quote the sheet's "RDK X3 platform" sentence and why the "exclusively" warning overrides it | OPEN | src/parts/defs/rdk-x3-camera-adapter.ts:43-52 quotes "exclusively with the RDK X[3]" but not the "platform" sentence, and doesn't say why the X3 Module is excluded | Quote the sentence from the sheet and add one line on why `worksWith: ["rdk-x3"]` follows "exclusively" (needs the sheet, see lookups). | no | S | parts-data |
| B53 | T16: "Helpers ⇒ adapter" heuristic | OPEN | src/checks/rules/plugFit.ts:177-182. The S100 camera board is also Helpers, though not an adapter; unreachable today because only the S100 has its port type. | Add an optional `noun` (e.g. "an adapter", "a camera board") to `PartDef`, use it in the fix, and fall back to the current rule. | no | S | checks |
| B54 | T16: adapter-on-X3-Module fix could say "use CAM0" | OPEN | src/checks/rules/plugFit.ts:186; src/checks/ports.test.ts:696-712 expects "Use it with RDK X3, or pick an adapter made for RDK X3 Module." | When the board has a free port that takes the adapter's far-side camera directly (the Module's CAM0/CAM2), say "…or plug the camera straight into RDK X3 Module's CAM0". | yes (fix text) | S | checks |
| B55 | T16: negative test loose | OPEN | src/checks/ports.test.ts:666-684 only asserts `not.toMatch(/Adapter/)` | Assert the exact fix for each case ("Use it with RDK X5, or pick a camera made for RDK X3." etc.). | no | S | tests |
| B56 | T17: power-wrong-place `designSupply` may suggest a placed PoE module's 5V | OPEN | src/checks/rules/powerWrongPlace.ts:129-146 has no required-port check (shared.ts:89 `batteriesFor` has one). Probe: HC-SR04 on an Uno's 3.3V, with an unmounted PoE module placed first, gives "Move this wire to RDK X5 PoE Module's 5V, which gives 5 V." | Skip candidate parts that have a required port with no cable (or any required port, as `batteriesFor` does). | yes (fix text) | S | checks |
| B57 | T17: the unpowered-X5 fix doesn't name the placed PoE module | OPEN | src/checks/rules/unfinished.ts:100-103. Probe: X5 with usb off and a PoE module mounted gives "Turn on “Powered by USB” …, or wire 5V (pin 2) to a battery or regulator." | In `powerFix`, prefer an unwired power-out pin of a placed part that fits (as `designSupply` does, minus B56's case): "…or wire RDK X5 PoE Module's 5V to 5V (pin 2)." | yes (fix text) | S | checks |
| B58 | T17: camera↔camera cable gives no warning | FIXED | Since 4487c55 each camera gets a todo pointing to a board: src/checks/ports.test.ts:768-791 | — | — | — | checks |
| B59 | T17: a board with "Powered by USB" on counts as powered even when its USB-C is cabled to another board | OWNER-DECISION | src/checks/ports.test.ts:857-858 and :891-892 ("one mistake, one warning"), and :909-910 asserting `poweredParts` follows the setting. The plug-fit warning (plugFit.ts:169-170) carries the mistake. | — | — | — | checks |
| B60 | T18: LD19 price is a discontinued Waveshare kit listing (with adapter board) | OPEN | src/parts/defs/ld19-lidar.ts:13-18 and :52 ($96, SKU 22098, "discontinued", includes USB adapter board) | Replace with a current listing for the bare LD19 and cite it (needs lookup). | yes (price) | S | parts-data |
| B61 | T18: Tx on a non-UART pin unchecked (pin-capability checks inputs only) | FIXED | c6cddfa: `needs: ["uart-rx"]` at src/parts/defs/ld19-lidar.ts:67. Test: src/checks/signal.test.ts:743. | — | — | — | checks |
| B62 | T18: unconnected PWM gives no todo though datasheet V2.5 says ground it | OPEN | src/parts/defs/ld19-lidar.ts:69-84: PWM not `required`, though the comment quotes "the PWM pin must be grounded". Probe: LD19 with Tx, GND and P5V wired and PWM free gives no warnings. | Mark PWM `required: true`. A wire to GND or to a PWM pin both clear it (see judgement list). | yes (new todo) | S | parts-data |
| B63 | T19: a DC-jack-powered adapter leaves a permanent DC+/DC− todo | OPEN | src/parts/defs/bus-servo-adapter.ts:82-101 (DC+/DC− required, jack not modelled). The todo shows at src/checks/ports.test.ts:1483-1513. | Product call (see judgement list). | depends on option | M | parts-data |
| B64 | T19: adapter RX output gap (from T18) | FIXED | c6cddfa. Test: src/checks/ports.test.ts:1264 "the adapter's RX on a pin that isn't a serial RX warns". | — | — | — | checks |
| B65 | T19: bus-servo too-much-current warning names the adapter in its fix but doesn't highlight it | OPEN | src/checks/rules/tooMuchCurrent.ts:230 `parts: partsOf([src, ...loads])`. src/checks/ports.test.ts:1297 expects `[bat, ...servos]`. | When the fix names a feed part (the adapter), add it to `parts`. | yes (highlighted parts) | S | checks |
| B66 | T19: a/an helper would say "an USB…" | OPEN | src/checks/rules/unfinished.ts:106-108 `/^([AEIOU]\|…)/`. Latent: no catalog name starts with "U". | Treat `^U[A-Z]` (and `^Uni`/`^Use`) as "a". | no | S | checks |
| B67 | T20–22: Pico AGND (pin 33) not tied to GND → false missing-ground | FIXED | src/parts/defs/pi-pico-2.ts:113-119 and :206 (410c13b). Test: src/checks/power.test.ts:376. | — | — | — | parts-data |
| B68 | T20–22: Nano A6/A7 suggested first for a digital signal | FIXED | src/checks/rules/shared.ts:157-165 (`LAST`) and :201 (410c13b). Test: src/checks/signal.test.ts:413. | — | — | — | checks |
| B69 | T20–22: S3 price trace (minor 1) | OPEN | src/parts/defs/esp32-s3-devkitc-1.ts:234-237 now traces "DigiKey UK's £11.23" (410c13b), but no URL is in `sources` (:238), and it prices the N8R8 board, not the N16R8 the part is. | Add the listing URL to `sources` (or a `PRICE` constant), and find an N16R8 price if one exists (see lookups). | no unless price changes | S | parts-data |
| B70 | T20–22: Nano A6/A7 used as digital inputs not flagged | OPEN | src/parts/defs/arduino-nano.ts:91-95 (A6/A7 caps `["analog"]`). No rule checks an output into them. Probe: HC-SR04 Echo on Nano A6 gives no warnings. | In pin-capability, warn when a part's `output` (or a board io that drives an input) lands on a board pin with `analog` but no `out` capability: "A6 can only read analog voltages". | yes (new warning) | M | checks |
| B71 | T23: "camera" search includes the X3 Camera Adapter, locked in by test | OWNER-DECISION | src/parts/catalog.test.ts:2540-2553 names it deliberately, and since the follow-ups round also the S100 camera board ("not cameras, but their names and keywords say 'camera'"). | — | — | — | parts-data |
| B72 | Final: camera+adapter two todos and camera "Power <board> first" match v1's downstream-todo pattern | OWNER-DECISION | 4487c55 ("Its fix points to the unpowered board, to the adapter's empty side…"). Tests: src/checks/ports.test.ts:594-621 and :751-766. | — | — | — | checks |
| B73 | Final: LD19 PWM edge label exempt at 79 % | OWNER-DECISION | src/ui/layout.test.ts:154-157 explains it (fixed 20 px columns as in v1, HC-SR04 Echo at 82 %). Exemption at :166. | — | — | — | ui |
| B74 | Final: ESP32 UART modelled on fixed GPIO1/3, so the bus adapter on IO18 warns | FIXED | dd86de4 and 1348db6. Test: src/checks/signal.test.ts:819 "a bus servo adapter on ESP32 IO18/IO19 gives no serial warning". | — | — | — | parts-data |
| B75 | Final: X5 + PoE module with usb off still says "no power" | OWNER-DECISION | Vizio needs the module's 5V/GND drawn as wires. This is documented in the part description, src/parts/defs/rdk-x5-poe-module.ts:54 ("in Vizio, draw its 5V to pin 2 or 4"), and in :30-39. Mounted and wired, it powers the X5 with usb on or off (src/checks/ports.test.ts:1154-1174). The vague fix text is B57. | — | — | — | parts-data |

## OPEN items that need a product call

- **B12, placed bridge.**
  - (a) Name the placed part ("Put RDK X3 Camera Adapter 2 between them").
  - (b) Keep the catalog name. It is harmless, and the adapter's own todos already point at it.
- **B14, unplugged required port todo.** Three options for what the fix names:
  - (a) A `worksWith` board ("Plug it into an RDK X5's PoE header").
  - (b) A placed part with a free socket that fits.
  - (c) Only the socket type ("into a 24-pin CSI camera connector").
- **B21, focus after delete.** Move focus to:
  - (a) the diagram canvas;
  - (b) the deleted cable's first end;
  - (c) the selected part's button.
  - Whichever is picked, wires should do the same.
- **B23.**
  - (a) Render a fallback card.
  - (b) Close the note as unreachable.
- **B28.**
  - (a) Use Raspberry Pi's exact "Standard–Standard camera cable", 9 characters longer on the diagram.
  - (b) Keep the shorter "Standard camera cable" (7d582fe chose short names).
- **B33/B38, board draw estimates.**
  - (a) Recompute the X5 with the 500/800 mA budgets actually used. That gives about 2,900–3,000 mA, so more too-much-current warnings on externally fed X5 rails.
  - (b) Keep 1,500 mA and explain why the larger figures are subtracted.
  - (c) Use one method for both boards: the maker's minimum adapter rating if the X5 has one (lookup), else the subtraction method for both.
- **B39, X3 Module no-power fix.**
  - (a) Reword it to "a supply of about 11.4–12.6 V".
  - (b) Make the Module's DC jack a `dc-6025` port so the catalog 12 V supply plugs in. This needs the jack size (lookup) and changes saved X3 Module designs' boxes.
  - (c) Leave it.
- **B40, X3 Module input range.**
  - (a) Keep 12 V ± 5 %.
  - (b) Widen to the buck converters' 4–24 V (rdk-x3-module.ts:97-99 says that's the converters', not the board's).
  - (c) Find a documented carrier range.
- **B42, U112 jumper.**
  - (a) Add a setting.
  - (b) Leave it documented only. Feeding the header 5V then never powers the module, which is right for the default.
- **B43, mixed firm and estimated victims.**
  - (a) Split the wording into two clauses.
  - (b) Keep the cautious "may" for all.
- **B53.**
  - (a) Add an explicit noun field.
  - (b) Keep the heuristic and add a test pinning it.
- **B56/B57, PoE module as a supply in fixes.**
  - (a) Exclude parts with an empty required port.
  - (b) Exclude any part with a required port, as `batteriesFor` does. A mounted PoE module is then never suggested.
- **B62, LD19 PWM.** Make it required, which adds a todo to saved LD19 designs that leave PWM free, or keep it optional. The datasheet says it "must be grounded" when not driven. The description already tells makers to ground it.
- **B63, Bus Servo Adapter DC jack.**
  - (a) A setting "Powered through its DC jack", default off. It satisfies DC+/DC−, but the servo current check then has no supply to test.
  - (b) Model the jack as a port with a sourced supply that fits. This needs the jack size and a supply (lookup).
  - (c) Keep the todo: in Vizio, a supply must be drawn.
- **B70, Nano A6/A7 used digitally.**
  - (a) A new pin-capability warning (problem).
  - (b) A softer warning.
  - (c) Leave it, since the description says "A6 and A7 are analog inputs only".

## Items that need a maker's document looked up

- **B32:** D-Robotics `40pin_define.md` (rdk_x_doc). Check whether the "3.3V output supports a maximum of 800mA, and the 5V output … 500mA" sentence sits in an all-boards block or an X5 DocScope block.
- **B33/B38:** any D-Robotics figure for the RDK X5's own current or minimum adapter (an FAQ "at least 5V …A" line like the X3's), so both boards' `BOARD_DRAW` can use one method. Both values stay marked `estimate`.
- **B39:** the RDK X3 MD carrier's DC jack (J31, DC-470-2-1GP) barrel size, from the carrier brief or schematic. Also whether the catalog 12 V supply's 6.0 × 2.5 mm plug fits it.
- **B40:** a documented input voltage range for the RDK X3 MD carrier (carrier brief, schematic, or D-Robotics FAQ). Until then 11.4–12.6 V stays an estimate.
- **B52:** the RDK X3 Camera Adapter sheet (V1.1.0, EN and CN). Find the exact "RDK X3 platform" sentence to quote beside the "exclusively" line.
- **B60:** a current, non-discontinued price for the bare LD19 from LDROBOT or an authorised distributor, without the USB adapter board.
- **B63:** the Bus Servo Adapter (A)'s DC jack size (Waveshare wiki or schematic, "DC5521"), and a sourced supply that fits it, if option (b) is chosen.
- **B69:** a citable price for the ESP32-S3-DevKitC-1-N16R8 (Espressif store or a distributor) with its URL. If only the N8R8 price exists, cite that URL and keep the comment saying so.
- **B27 (not OPEN):** if the owner ever wants the $0 "Standard camera cable" line replaced, a listing that sells a Standard–Standard ribbon alone.
