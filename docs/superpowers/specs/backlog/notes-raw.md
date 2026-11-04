# Backlog notes, raw (collected 2026-11-04)

## A. v1 maker round (ledger .superpowers/sdd/2026-11-02-vizio-maker/progress.md; HANDOFF.md there)

- Task 1: minor (deferred): ops/ deploy script/README/nginx still reference AI relay — owned by Task 20
- Task 2: minor (deferred): isFigure skips figures with missing source (compiler-only guard); `cap as never` cast in catalog.test.ts; `volts: LOGIC` naming in arduino-uno.ts; no board-total 200 mA figure; 5V-fed-directly vs regulator budget when usb off
- Task 3: minor (deferred → folded into Task 4 fix): numeric limits for non-Uno parts only toBeDefined()
- Task 3: minor (deferred): tied GNDs all required (R7 covers); SG90 one-unit warning (R8); GY-521 SDA/SCL tolerant5V true; lm2596Pins `as const` casts; packVolts silent alkaline fallback; ESP32 3V3 budget larger off-USB than on
- Ruling R17: apply data-review Minors 9, 11, 12, 14, 16, 17, 18, 19 (comments, labels, citations, LM2596 2 V headroom); park 13 (ESP32 USB 5V ≈4.7 V — would make SG90 on ESP32 nag), 15 (Pi software PWM — keep hardware-only, cautious), 20 (level shifter swapped rails — model gap) — cost if wrong: small missed/extra warnings as noted.
- Task 4: minor (deferred): LM2596 pinned figures only at default outVolts; L298N 7.5 V assumes VIH ≤5 V; Uno VIN-powered 3V3 not counted against 5V budget
- Task 5: minor (deferred): parseDesign keeps self-wires and duplicate wire pairs with different ids (addWire blocks both) — untrusted share links; no tests for 500-part/2000-wire caps or known-key settings reset; inf/nan var names swapped in schema.test.ts; unknown-type error echoes 40 chars of file text (UI must render as text)
- Task 5: minor (deferred): fix round dropped the direct-Infinity x and numeric-root (`5`) parseDesign rejection cases from schema.test.ts
- Task 6: minor (deferred): cycle test doesn't exercise two rails each powering the other; VIN-powered board + external 5V on 5v counted as source (conflict untested); L298N special case reads previous-pass vs voltage (bounded, deterministic)
- Task 7: minor (deferred): R2 flags an io on a net already driven by a real output (rare); two inputs on one bad io → near-duplicate warnings; long renamed part names may push fix over 160 chars
- Task 8: minor (deferred): no dedicated R23 test; GROUPS one/many identical strings ("to a motor"); tooLow sources[0] fallback; todo wires may be empty for a fully unwired part (copy test assumes wires.length>0)
- Task 9: minor (deferred): RED captured retroactively; untested board-to-board from ordering, non-board row ordering, power-in-only wire typing; d.prices NaN would flow into totals (parseDesign/setPrice guard it)
- Task 10: minor (deferred): ENA/ENB jumpers → no speed control (comment); gnd1/gnd2 choice comment. Pin ids proven by runChecks [] (a bad pin id would leave an unfinished todo).
- Task 11: minor (deferred): record written but index write fails → ok:false while record exists; redundant final loop in prefix test
- Task 12: minor (deferred): leftover console.log in share.test.ts (test-output noise); cap overshoot ≤ one chunk (comment); invalid UTF-8 on first chunk skips reader.cancel(); truncate parseDesign message in decodeShare (~200 chars)
- Task 13: minor (deferred): no partsListCsv formula test; r.type written raw (enum); `.trim()` on message; crypto.randomUUID needs secure context (site is HTTPS/localhost — same as design commands); CRLF only checked via split; no 5,000,000 boundary test
- Task 14: minor (deferred): drawer focus management (focus search on open, Escape closes, restore focus); library h3 without h2; body overflow-x hidden masks overflow (check in browser at Task 21)
- Task 15: minor (deferred, final triage): router O(n²) re-run every drag frame (8 ms @40 wires, 167 ms @150, 361 ms with heavy overlap) — cheap path while dragging; dropPoint nudges only 20 px (creates overlap); load() hides a failed outgoing save; "Saving…" shown during drag after edit; wheel zoom mid-drag jumps part; new-part center stale after resize; flush on visibilitychange for mobile Safari; zoom % not aria-live
- Task 16: minor (deferred): pending ring ≈ focus ring; window Escape cancels pending wire even when reverting a field; stale pending pin after undo; pointer-drag test lacks undo-disabled check; aria-pressed on every pin is noisy
- Task 16: minor (deferred): draft commit on unmount during a press on another part cancels that first drag
- Task 17: minor (deferred): Reset revert+run ordering; separator onUp doesn't release capture explicitly; redundant role=region; free pins listed in physical order (D13 first)
- Task 18: minor (deferred, final triage): decode race — banner over blank placeholder and a dialog open during decode can be overridden into a stuck read-only view; Library add buttons enabled in read-only; Escape in rename field closes dialog (use preventDefault) and onClose runs twice; delete-flow focus management; "Link copied" live region mounted with its text; hash not cleared when leaving shared view via dialog/decode error; injected store prop only reaches useDesign; encodeShare rejection unhandled; read-only tests don't prove no save via timers/pagehide/unmount; delete-current/Escape/focus untested
- Task 19: minor (deferred, final triage): lazy-load export modules (react-dom/server pushes main chunk to ~627 kB; keep window.open synchronous for summary); Escape stopPropagation synthetic-only; no summary test for "No problems found." / empty parts list
- Task 20: minor (deferred, final triage): runbook disables relay before `nginx -t` validates new config — stage+test config first, add "if nginx -t fails, restore and stop"; step 1 titled "Tag" but tags nothing; step 5 mixes laptop/server commands in one block; loose `assertNotIn('node')`
- Ruling R35: keep SG90 825 mA (R8/R14) and surface the trade-off to the owner (Arduino's own Sweep wiring becomes a "problem") rather than change it unilaterally — owner's call.
- Post-review fix review (controller, by reading review-f64cc20..d9e3b62.diff): Approved. Conflict exits all go through load(); failed save keeps dirty; caps cover library add, duplicate, pointer and keyboard wires. Minor (parked): opening another design or pasting a link while conflicted still drops the kept edits silently (contradicts the status text) — small follow-up after the browser run.
- Browser test minors (parked): parts added from the library stack with a 20 px offset (deferred earlier; six adds are near-unreadable until dragged apart); shared view opens at 100 % rather than fit-to-content, so on a phone only one part is visible; three consecutive automated pin drags once didn't register (not reproducible in two retries of four drags each — likely the automation tool's drag timing, not the app).
- Parked minors cleared: 824fb3d (series packs, part placement, refit on shared view, conflict rescue; tests + build green on the owner's machine). Skipped with reasons: runbook order already fixed in R34 wave; AREF wiring is flagged on purpose (I4); two wording items too vague without the reviewer's text; export lazy-load risks popup blocking.

HANDOFF parked list:
2. Parked minors to consider after the browser run (see the final re-review lines in progress.md): series battery packs reported as a short; supply-on-reserved-pin fix text; motor on a sink-only board rail wording; board-to-board warning names first victim only; lazy-load export modules (bundle ~627 kB); plus the long deferred-minor list triaged as "can wait".

## B. Ports and RDK boards round (2026-11-03)

Task 1: minor (deferred): usb-c/csi-15 PORT_TYPE_LABEL wording is the implementer's own; revisit with Task 10 copy
Task 1: minor (deferred): catalog tests don't check unique line names per port or unique cable type ids (add when Task 10 fills CABLE_TYPES)
Task 2: minor (deferred): searchParts/CATALOG iteration don't consult the test override (correct for prod; later fixture tests must know)
Task 2: minor (deferred): v1 fixture built by mutating a v2 sample rather than literal JSON
Task 2: minor (deferred): `void s; void l2;` in schema.test.ts duplicate-id case — drop from destructuring
Task 3: minor (deferred): commands.test "addCable allows a plug that does not fit" duplicates "joins two free ports" with a garbled comment
Task 3: minor (deferred): isPortLine repeats pinExists' lookup + resolvePins (one helper returning the pin)
Task 3: minor (deferred): limit test pads cables with nonexistent parts (relies on check order)
Task 4: minor (deferred): no tests for cable ignore cases (missing part/port, unmatched line) or wires-then-cables ordering on one net
Task 4: minor (deferred): infos.find per cable end (O(parts)); fine at cap
Task 5: minor (deferred): bridge fix names the catalog part even when a bridging part is already placed (harmless); onA free-port branch untested; port todo fix wording vague
Task 5: minor (deferred): no-power fix says "Plug a power supply into <port>" even when that port is cabled to an unpowered source
Task 6: minor (deferred): Diagram usedPorts memo deps include design.parts needlessly; visual.test.ts imports design/commands twice
Task 7: minor (deferred): wiring.test "port to pin is refused" drag assertion is vacuous (status already set by keyboard case)
Task 7: minor (deferred): two ports on the same part — keyboard says vague "Couldn't add that cable.", drag says nothing
Task 7: minor (deferred): every cable is tabbable before parts (tab order front-loaded); focus lost after deleting a cable (same as wires)
Task 8: minor (deferred): no test for parseDesign price sanitising with cable type ids; SelectionCard shows nothing for a cable with a missing end; findPort/portLabel duplicated across partsList, CableView, PinTable
Task 10: minor (deferred): pi-camera-ribbon priceUsd 1 borrowed from the Standard–Mini cable (not reachable yet: only csi-15 port is the camera, in box) — revisit when another csi-15 part lands (Task 15)
Task 10: minor (deferred): cable names differ from Raspberry Pi's terms ("Standard–Standard", "Standard–Mini 200 mm"); long name shows as the diagram label
Task 10: minor (deferred): pinCapability !p.port filter untested; obstacleCar test duplicates an existing assertion
Task 11: minor (deferred): budget comment should say which source is X5-scoped; BOARD_DRAW derivation inconsistent with the 500 mA budget; line()/headerPins duplicated from raspberry-pi-5.ts (shared helper at whole-branch review); MANUAL source unused
Task 12: minor (deferred): description says 2GB or 4GB while price is the 2GB board; no committed power test for the untied VBUS power-in shape; BOARD_DRAW method differs from X5
Task 13: minor (deferred): no-power fix suggests "battery or regulator" for a 12 V input no catalog part can supply; ±5% DC estimate narrow; description vs priced SKU; U112 jumper not modelled
Task 13: minor (deferred): mixed firm+estimated victims make the whole sentence "may"; limitOf uses exact own===3.3 compare (float drift risk); RDK 3.46 V withstand figure not used for 3.3 V victims
Task 14: minor (deferred): note SIP 20 W figure beside the 5.5 A draw estimate; note SW6 routes chip pins (device tree picks function)
Task 14: minor (deferred): power-wrong-place says "a pin the board uses itself" for a supply on a switched-off pin; switchedOff() only tries one setting at a time
Task 15: minor (deferred): single-port line helper and doc constants copied across camera files
Task 16: minor (deferred): adapter comment should quote the sheet's "RDK X3 platform" sentence and why the "exclusively" warning overrides it; "Helpers ⇒ adapter" heuristic; adapter-on-X3-Module fix could say "use CAM0"; negative test loose
Task 17: minor (deferred): powerWrongPlace designSupply may suggest a placed PoE module's 5V; PoE module unpowered fix doesn't name the placed module
Task 17: minor (deferred): camera↔camera cable gives no warning; a board with "Powered by USB" on counts as powered even when its USB-C is cabled to another board
Task 18: minor (deferred): price is a discontinued Waveshare kit listing (with adapter board); Tx on a non-UART pin unchecked (engine: pin-capability checks inputs only — affects every UART sensor; whole-branch review); unconnected PWM gives no todo though V2.5 says ground it
Task 19: minor (deferred): DC-jack-powered adapter leaves a permanent DC+/DC− todo; adapter RX output gap (Task 18)
Task 19: minor (deferred): bus-servo too-much-current warning names the adapter in its fix but doesn't highlight it; a/an helper would say "an USB…
Tasks 20–22: review ❌ — 2 Important (Pico AGND pin 33 not tied to GND → false missing-ground; Nano A6/A7 suggested first for a digital signal); fix round 1 sent (FIX_BASE b9d19f5) + minor 1 (S3 price trace)
Tasks 20–22: minor (deferred): Nano A6/A7 used as digital inputs still not flagged (type/rule gap)
Task 23: minor (deferred): "camera" search includes the X3 Camera Adapter (name contains "camera"), locked in by test
Final: parked — camera+adapter two todos and camera "Power <board> first" match v1's downstream-todo pattern (Minor). LD19 PWM edge label 79% exempt (Minor). ESP32 UART modelled on fixed GPIO1/3 so the bus adapter on IO18 warns though ESP32 can route UARTs (pre-existing model; follow-up). X5 + PoE module with usb off still says "no power" (pre-existing).

## C. Follow-ups round (2026-11-04)

Task 1: minor (deferred): snapshot guard is JSON-based (blind to undefined/function values); headers.ts `supply` name includes GND; Pi 5 `as number` cast; findPort lives in src/ui but tables import it
Task 2: minor (deferred): label-over-pin drag half is vacuous in jsdom (attribute assertion carries it); stray parts[3] assertion; label backing width estimated
Task 3: minor (deferred): freePins has() gate should be per-capability (latent); test name says GPIO34 but wires IO35; two tests don't assert warning count; stray comment line; pin card doesn't mention routable serial (follow-up)
Task 4: minor (deferred): unpowered-S100 fix doesn't mention the DC jack (owner approved changing it now); plug-end labelled "jack"
Task 4: minor (deferred): "take the wire off" copy when it's a cable (two-sources-tied fix)
Task 5: minor (deferred): test name says "one todo" but asserts two; GMSL warning names one channel's line with the shared 700 mA budget (docs say 550 mA per channel); 550 mA/channel and 2.4 A jack caps unmodelled (re-check with D457); no test of an over-budget draw on the plugged supply; any cable in the jack hands over (S100 jack ↔ board jack turns GMSL off silently); stand-in test parts to replace in Task 6

Task 6: minor (deferred): dead-end "Plug it into a … instead" fixes for sockets nothing in the catalog has (rule-level follow-up)
Task 6: minor (deferred): no explicit test that the test-3 parts list omits pi-5-camera-cable for the Yahboom camera
Final review leftovers: pin card showing routable serial; per-channel GMSL caps; D457 targeted copy; snapshot serialiser; findPort location

## D. Seeed round

- unfinished.ts suppliersThrough/withSocket match port types exactly, not through cableTypeFor: a D457 in the wrong socket gets "Plug GMSL (FAKRA) into the free socket of an Intel RealSense Depth Camera D457 that has power".
- plug-fit: D457 on Pi 5 fix "Plug it into a FAKRA connector (C-code, blue) instead" — no catalog part has that socket; D457↔D457 says "A FAKRA connector … can't connect to a FAKRA connector …".
