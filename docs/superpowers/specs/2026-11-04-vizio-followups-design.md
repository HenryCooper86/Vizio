# Follow-ups after the ports and boards round: design

Status: draft for the owner's approval
Date: 2026-11-04
Builds on `2026-11-03-vizio-ports-and-boards-design.md` and `2026-11-02-vizio-maker-design.md`. Everything there still holds unless this document changes it.

## Why

The ports and boards round went live on 2026-11-04 with five items left over. The owner asked to deal with all of them:

1. The RDK S100 has no camera path.
2. No catalog part can power the S100, so success test 3 from the last round could only be shown on a stand-in board.
3. The ESP32 boards accept serial (UART) only on their two default pins, although the chip can route serial to most pins. That gives false warnings, for example the Bus Servo Adapter on ESP32 IO18.
4. Cable labels are drawn under the part boxes, so a box can hide them.
5. The new part files repeat the same helper code.

## Success

This round is done when the owner can:

1. Put an **RDK S100** on the diagram and power it with the **12 V supply** through its DC jack using a cable, with no warnings.
2. Plug the **X5 Power Adapter**'s USB-C into the S100's DC jack and get a "doesn't fit" warning. This is the real version of last round's success test 3.
3. Mount the **RDK S100 Camera Expansion Board** on the S100, plug an **IMX219** camera into one of its ribbon sockets and a **RealSense D457** into its GMSL connector, power the camera board as its documents require, and see no warnings.
4. Attach GMSL cameras whose total 12 V draw is more than the S100 can feed through the camera connector, with no supply on the camera board, and get a warning that explains the fix: plug a 12 V supply into the camera board. If one D457 stays under that limit, the test uses enough GMSL cameras to go over it, or the D457's documented draw if that is already over it.
5. Wire the **Bus Servo Adapter** to an ESP32 DevKitC or ESP32-S3 on non-default pins (for example IO18/IO19) and get no serial warning. Pins the chip can't route serial to still warn.
6. See every cable label in full on a crowded diagram. No part box covers it.
7. Open any design saved before this round and see it unchanged: same parts, positions, wires, cables, settings and warnings. That includes S100 designs made since 2026-11-04.

## Goals

- **Parts:**
  - the RDK S100 Camera Expansion Board
  - an IMX219 camera module, the variant D-Robotics lists for the S100
  - the Intel RealSense D457
  - a 12 V power supply
- **Ports:** a DC power socket on the S100, and the camera-board connectors.
- **ESP32 serial:** a model that matches what the chip can route.
- **Diagram:** cable labels drawn above part boxes.
- **Code:** shared helpers for port lines and 40-pin headers, with no visible change.

## Non-goals

- The other S100 cameras (SC230AI, SC132GS, the other GMSL cameras) and the camera board's "12L" variant. The owner chose the IMX219 and the D457.
- The S100's MCU expansion board (J23).
- Routing cables around boxes. Only the labels move.
- Changing serial pins on boards other than the ESP32 and ESP32-S3. The Pico, the Arduinos and the RDK boards have fixed pins or pin sets, and stay as they are.
- Driver or software support for any camera, as in the last round.

## Anti-goals

- **Old designs change.** The `v1Designs` test and its fixture must keep passing. S100 designs saved since this round's deploy must keep their DC+/DC− wires and warnings.
- **Wrong data.** The same rule as before: every figure comes from the maker's documents with its source, estimates are marked, and nothing is guessed. If a part can't be sourced, it waits.
- **The ESP32 change silences a real mistake.** A pin the chip cannot use for serial must still warn: input-only pins, flash pins and reserved pins.

## Decisions

### Parts and ports

- **12 V supply (Power).**
  - Prefer the power adapter D-Robotics recommends for the S100 ("70W (12V@5.5A) recommended for typical scenarios"), if it is sold separately and has a published rating.
  - Otherwise use a common 12 V barrel adapter sold for the S100 by a D-Robotics distributor, with its rating cited.
  - It has a new port type for a DC barrel plug, sized to the S100's jack. The camera board's 12 V jack takes the same plug if the documents show the same size. Otherwise there are two port types and two cable types.
  - It is `alwaysPowered`, with its rated voltage and current.
  - Its lead is attached, following the existing `usb-c-lead` pattern: a cable type that ships with the supply, priced at $0 because it isn't sold separately.
  - One supply has one lead. A design that powers both the S100 and the camera board uses two supply parts, and both appear on the parts list.
  - **If the camera board's jack is a different size from the S100's (Claude's call):**
    - Use a second, sourced supply that fits it, if one exists.
    - Otherwise, give the camera board a boolean setting "Powered by its own 12 V supply" that defaults to **off**, so the warning in success test 4 still fires until the maker says the board has a supply.
  - **Price (Claude's call):**
    - The S100's $600 is the kit "with its power supply". If a bare-board listing exists, the S100's price moves to it. That is a deliberate change: old designs keep their parts and warnings, and only the S100's approximate price differs. The supply then gets its own listed price.
    - If no bare-board listing exists, the S100 keeps the kit price, and the supply is $0 with a comment that it comes with the S100 kit. A second supply for the camera board then needs its own sourced price.
- **S100 DC jack.**
  - A port (the DC barrel socket) is added to the S100, and its power lines are tied to the existing DC+/DC− pins.
  - The pins stay, with the same ids, so saved wires keep working. *Claude's call.*
- **RDK S100 Camera Expansion Board (Helpers or Sensors; the builder picks Helpers if it reads better in the library).**
  - **Connector to the S100:** a port that plugs onto the S100's camera expansion connector (J25), modelled as a board-to-board port pair in the box. Its 3.3 V and 12 V lines come from the S100, with the budgets the S100 documents give (1700 mA at 3.3 V, 800 mA at 12 V).
  - **Ribbon sockets:** two 22-pin MIPI sockets.
    - The pinout is mirrored compared with the Raspberry Pi 5 (3.3 V on pin 1), so it needs its own port type unless the cable documents show the same ribbon fits both.
    - Each socket gives the documented 500 mA at 3.3 V, shared between the two sockets.
    - The documented 1.8 V/3.3 V switch is a setting only if a camera's logic level depends on it. Otherwise leave it out.
  - **GMSL connector:**
    - Modelled as one port that takes up to four GMSL cameras, or as four ports if that reads better. The builder decides from the connector (a 4-in-1 mini-Fakra).
    - Each GMSL camera draws up to its documented current at 12 V through the coax.
    - **When the board needs its own supply (Claude's call):** this is a current check, not a rule that any GMSL camera needs a jack.
      - The GMSL cameras' 12 V comes through the board from the S100's camera connector.
      - The budget is the camera board document's own threshold for when its jack is needed (700 mA). It is lower and more cautious than the S100's 800 mA J25 figure, and the conflict is recorded in a comment.
      - Above the budget, the existing too-much-current rule fires. Its fix for this case reads "plug a 12 V supply into the camera board", in the same targeted way the bus-servo fix names the adapter's DC+.
      - With a supply plugged into the board's jack, the cameras draw from that supply.
- **IMX219 camera (Sensors).** The variant D-Robotics names for the S100 camera board. It has one 22-pin ribbon port of the right type, `worksWith` the camera board, and its 3.3 V draw. Its ribbon is in the box.
- **RealSense D457 (Sensors).** It has one GMSL port with its documented 12 V draw, `worksWith` the camera board, and its coax cable as a cable type (in the box, or sold separately with a price, per the documents). Its USB-C is left out: it plugs into nothing in the catalog.

### ESP32 serial

- The ESP32 and ESP32-S3 can route a UART to most GPIOs through the GPIO matrix. Every GPIO the documents allow as a UART pin gets `uart-tx`/`uart-rx`.
  - For the ESP32, the input-only GPIOs 34–39 can only be RX, never TX.
  - Flash pins and reserved pins stay excluded.
- The default UART pins are still suggested first, and strapping pins still last. That is the existing `LAST` ordering, plus "default first" if the suggestion code needs it.

### Cable labels

- Labels are drawn in a layer above the part boxes, on a small white rounded backing, at the cable's midpoint. The cable lines stay below the boxes.
- The zoom threshold stays as it is.
- The SVG and PNG exports do the same.

### Shared helpers

- A `portLine(...)` helper in `src/parts/ports.ts` replaces the copies in about 10 part files.
- A shared 40-pin header builder serves the RDK X5, X3, X3 Module and S100 (and the Pi 5, if it fits without change).
- One `findPort` helper replaces the copies in `partsList`, `CableView`, `pinTable` and `SelectionCard`.
- **No behaviour change:** every existing test passes unchanged, including `v1Designs` and the pinned-figure tables.

## Order of work

*Claude's call.* Each stage ships on its own. A part that can't be sourced is deferred, and the success test that depends on it is reported as not met. The rest of the stage still ships.

1. The cable labels and the shared helpers. They touch no data, so the rest builds on clean helpers.
2. ESP32 serial pins.
3. The 12 V supply and the S100 DC jack.
4. The camera expansion board, the IMX219 and the D457.

## Left to the builder

- Port type names and colours, and the exact modelling of the GMSL connector, within the rules above.
- Label backing style.
- How the shared helpers are shaped.
