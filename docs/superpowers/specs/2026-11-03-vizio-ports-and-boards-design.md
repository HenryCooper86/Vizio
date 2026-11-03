# Ports, cables and more boards: design

Status: draft for the owner's approval
Date: 2026-11-03
Builds on `2026-11-02-vizio-maker-design.md` (the v1 design). Everything there still holds unless this document changes it.

## Why

Vizio v1 is live with 16 parts. The owner wants it to cover the boards they actually build with, starting with **D-Robotics' RDK boards and their accessories**. D-Robotics' official accessories are mostly cameras and power, which plug in by **ribbon cable, USB-C or a header** rather than by single pins. So Vizio has to learn a second way of connecting things. While we're at it, we're adding the parts people commonly pair with RDK boards, plus three popular small boards.

The v1 design listed "the automotive/Horizon/D-Robotics catalogs" as out of scope. The owner has brought **D-Robotics' maker boards** back in. Vehicles stay out.

## Success

This round is done when the owner can:

1. Put an **RDK X5** on the diagram, plug the **X5 RS800W camera** into its camera socket and the **X5 power adapter** into its power port with cables, and see no warnings.
2. Plug a camera into a socket its ribbon doesn't fit and get a warning that names the fix. Then add the bridging part and see the warning clear. Where the D-Robotics documents show the **X3 camera adapter** is needed, it is that adapter. Which camera and socket pairs need it is a fact from the documents, not something this design assumes.
3. Plug a 5 V power adapter into the **RDK S100** and get a warning that the S100 needs 12–20 V.
4. Wire an **LD19 LiDAR** to an RDK board's UART pins, and wire **STS3215 bus servos** through their bus adapter, with the existing pin and power warnings working on both.
5. Open any design saved or shared before this change and see it unchanged.

## Goals

- **Ports and cables:** a new way to connect parts, alongside pin wires.
- **New boards:** RDK X3, RDK X3 Module, RDK X5, RDK S100, Raspberry Pi Pico 2, ESP32-S3 and Arduino Nano.
- **D-Robotics accessories:** everything on the official accessories page except the cases.
- **Companion parts:** the LD19 LiDAR, Feetech STS3215 bus servos with a bus adapter, and a Raspberry Pi camera.
- **New warnings** for cables that don't fit and power adapters that don't suit their board.

## Non-goals

- **Cases and enclosures.** The owner said no.
- **Accessories beyond the nine on the official page.** At the time of writing, the "Official RDK Accessories" tab lists exactly nine items. That's seven parts once the two cases are left out, and all seven are in the table below. Anything D-Robotics adds later waits for another round.
- **Ports nothing plugs into.** HDMI, Ethernet, audio, M.2 and similar are not drawn unless a catalog part plugs into them. This keeps boxes readable. *Claude's call.*
- **Data over cables.** Vizio doesn't check camera drivers, USB protocols, bandwidth or software support. It only checks that the plug fits, that the board supports that accessory, and power.
- **Partner accessories** from D-Robotics' "Partner Accessories" tab.
- **Generic USB devices**, such as a webcam or a USB LiDAR. These can come in a later round.

## Anti-goals

The same anti-goals as v1 apply, and two of them matter most here:

- **Too big or confusing again.** A board with 40 pins and several ports must still read clearly. If a port list makes a box unreadable, show fewer ports, not a smaller font.
- **Wrong data.** Every pin, port and figure comes from the maker's own documents, with the source recorded. D-Robotics often shows pinouts only as images. Copying from those images is fine; guessing is not. **If a part's pins or ports can't be sourced, that part waits for a later round.** It does not ship with guesses. Estimates follow the v1 rule: allowed for a single figure, marked `estimate`, and worded "about" or "may".

## Ports and cables

The owner chose **thick cables between sockets** (option A from the mockups).

### What the maker sees

- A part can have **ports** as well as pins. A port is a socket drawn on the **bottom edge** of the part's box. It's a small labelled pill, such as "CAM 0", "USB-C power", "PoE" or "Bus", outlined in the colour of its port type.
- The maker connects two ports by **dragging from one socket to the other**, exactly like drawing a wire. The same keyboard way of connecting two pins must also work for ports.
- The result is a **cable**, drawn as a thick, soft line in the port type's colour with a thin core. It is clearly different from the thin pin wires. A small label on the cable names it (for example "MIPI ribbon" or "USB-C"). The label is the builder's call; it can be hidden when space is tight.
- **A port takes one cable.** An empty port is drawn with a dashed outline.
- Ports and cables can't connect to pins. Dragging from a port to a pin does nothing, the same as an impossible wire today.
- Selecting a port shows what it is ("CAM 0 · 22-pin MIPI CSI camera socket"). Selecting a cable shows both ends and the cable's name.
- Cables work like wires in undo and redo, in delete (deleting a part removes its cables), duplicate, share links and exports.

### Port types and cable types

*Claude's call on the model*. The builder can reshape it, but it must keep these behaviours:

- Every port has a **port type**, such as `usb-c`, `usb-a`, `csi-15`, `csi-22`, `csi-24`, `gmsl`, `poe-header`, `dc-barrel` or `feetech-bus`. The exact list comes from the parts' documents.
- A **cable type** names the pair of port types it joins (for example 15-pin to 22-pin camera ribbon, or USB-C to USB-C) and its approximate price. It also says whether the cable normally **comes in the box** with one of the parts. Cameras ship with a ribbon, and power adapters have their cable attached.
- A cable between two ports is **fine** when some cable type joins those two port types. Otherwise, the **plug doesn't fit**, and that's a warning (below).
- **Which cable types exist (Claude's call):** only cables a part's maker ships in the box or sells as an official accessory, plus plain USB cables. Examples are Raspberry Pi's own camera cables (including the 15-pin to 22-pin one for the Pi 5), the ribbons that ship with D-Robotics cameras, and USB-C to USB-C. Generic third-party ribbons and converter cables are not cable types. So where a maker sells an adapter board for a pair of sockets, the fix is that adapter, not a generic cable. A cable type that exists but doesn't come in the box is fine: it's not a warning, just a line on the parts list.
- Each port lists the **conductors it carries that matter for checks**, which in practice means power and ground. For example, a USB-C power port carries 5 V and GND, and a camera socket carries the 3.3 V the camera draws. A cable joins the matching conductors of its two ports. That way, **power through cables feeds the existing power, current and ground checks** without new rule logic. *Claude's call.*
- Plugging a **power adapter** into a board's power port counts as powering the board.
- **Boards without an adapter in the catalog (Claude's call):** every board gets the same kind of on/off setting the v1 boards have. It's "Powered by USB" where the board runs from USB, and "Powered by its own supply" where it doesn't (such as the S100 on 12–20 V DC, or the X3 Module's carrier). It defaults to on, as in v1. This way, every new board can reach zero warnings without a power part we haven't sourced. When the setting is on and an adapter is also plugged in, the board is powered either way. The adapter warnings still check the adapter.
- **Empty ports (Claude's call):** an empty port on a board is never a warning. Boards have spare sockets. An accessory whose only way to work is its cable, such as a camera or the PoE module, gets the existing soft "not finished yet" warning while its port is empty. Its port is marked `required`, like a required pin.

### Parts list and pin table

- **Pin table:** cables are listed as rows after the wires, or in their own group. Each row shows From (part + port), To (part + port) and the cable's name. Exact placement is the builder's call.
- **Parts list:** a cable that **doesn't** come in the box is listed as a line item with its approximate price. A cable that does come in the box isn't listed.

### New warnings

These use the same format as v1: what's wrong, why it matters, how to fix it, and a link to highlight the parts involved. They never block anything.

1. **Plug doesn't fit.** No cable type joins these two ports. The fix names the part that bridges them when one exists in the catalog (for example "add the RDK X3 Camera Adapter between them"). Otherwise it says which port to use instead.
2. **Accessory not supported by this board.** Some accessories fit the socket but the maker says they don't work with that board, such as an X5-only camera on another board. This only fires where the maker's documents say so. *Claude's call.*
3. **Power adapter doesn't suit the board.** The adapter's voltage is outside the board's input range (for example a 5 V adapter on the S100's 12–20 V input), or its current is below what the board needs. The current check is worded with "may" when the board's need is an estimate.

Existing rules carry over through the conductors. For example, too many bus servos on one adapter's supply triggers the existing too-much-current warning.

## Parts in this round

Categories stay as they are (Boards, Motors, Drivers, Sensors, Power, Helpers). Every part gets its own icon and its kind's colour, following the visual design that's already live. *Claude's call* on where each part goes, as listed below.

| Group | Parts |
|---|---|
| Boards | RDK X3, RDK X3 Module (on its carrier board), RDK X5, RDK S100, Raspberry Pi Pico 2, ESP32-S3 DevKitC-1, Arduino Nano (classic, ATmega328P) |
| Sensors | RDK X5 Camera RS800W, RDK X3 Camera RS400W, RDK X3 Camera RS800W, RDK Stereo Camera Module, Raspberry Pi Camera Module 3, LD19 LiDAR; plus the S100's MIPI and GMSL cameras if their documents give enough detail (see "Facts") |
| Motors | Feetech STS3215 bus servo |
| Drivers | A bus servo adapter board for the STS3215 (the builder picks the most common one with a published pinout, for example Waveshare's Bus Servo Adapter) |
| Power | RDK X5 Power Adapter, RDK X5 PoE Module |
| Helpers | RDK X3 Camera Adapter (24-pin to 15-pin) |

The owner named the RDK boards (X3, X3 Module, X5, S100) and the D-Robotics accessories. The owner agreed to the companions Claude suggested: the LiDAR, bus servos, Pi camera, Pico 2, ESP32-S3 and Nano. The exact variants are Claude's picks: Pi Camera Module 3, ESP32-S3 DevKitC-1, Nano classic, LD19 and STS3215. Each part's description must state its exact variant.

### What each board needs

- **The 40-pin header**, with every pin, the same way the Raspberry Pi 5 does it: logic level, 5 V tolerance, capabilities (PWM, I²C, UART) and current limits. RDK X3 and X5 use a Raspberry Pi–style header with 3.3 V logic. The X3 Module's carrier can switch between 1.8 V and 3.3 V. Model it as a setting, with 3.3 V (the documented default) as the default.
- **The RDK S100's 16-pin MCU header** as well as its 40-pin header. It's the part meant for real-time motor control.
- **Ports:** the power input and any socket a catalog part plugs into. That means camera sockets, the PoE header on the X5, and USB-C or barrel power as documented. On the existing boards, add the Raspberry Pi 5's two camera sockets and its USB-C power port. The Arduino Uno and ESP32 DevKitC get their USB port only if a catalog part plugs into it. *Claude's call.*
- **Power figures:** the input voltage range and current need, so the power-adapter warning can work. For example, the D-Robotics docs give the RDK X3 "a power adapter supporting 5V/3A", the S100 "12-20V DC", and the X3 header "1A @ 3.3V/1A @ 5V".

### Facts and sources

- **D-Robotics:** the documentation centre (`https://developer.d-robotics.cc/rdk_doc_center/en` and the GitHub-hosted `rdk_doc`) and the product pages (`/rdkx3`, `/rdkx5`, `/rdks100`, `/accessories`). The old `rdk_doc` X3 pages were archived on 10 June 2026. Prefer the new resource centre when it differs, and record which one was used.
- **Others:** Raspberry Pi, Espressif, Arduino, Feetech, LDROBOT and Waveshare datasheets and official pinouts.
- **Every figure records its source, per figure.** The v1 rules apply.
- **Data review:** before release, a second reviewer checks every new board's pins and every power figure against its source, as v1 did for the boards.

## Saving and compatibility

- Designs get a new **schema version (2)** with a list of cables. Version-1 designs, saved or shared, open with no cables. The loader must keep accepting version 1.
- **"Unchanged" means** the same parts, positions, wires, settings, prices and warnings. Boxes that gain ports, such as the Raspberry Pi 5, grow at the bottom edge to fit them. That's accepted: the box's top-left corner and pins stay put, so wires don't move. Old designs aren't laid out again. *Claude's call.*
- **One mistake, one warning:** a supply's voltage problem must not show up twice, once from the new adapter rule and once from v1's "power into the wrong place" through the conductors. The builder makes sure only the clearer warning shows. Builder's choice which one.
- Share links and JSON exports carry cables. A version-2 link opened in a copy of Vizio from before this change doesn't need to work, but nothing must crash.
- The limits stay: at most 200 parts and 600 wires. Cables get their own limit, with **200 as Claude's call**.

## Order of work

*Claude's call.* Each stage leaves the app working and can ship on its own.

1. **Ports and cables** on the existing boards, plus the Raspberry Pi Camera Module 3 and its cable. This proves the mechanism and the warnings on parts we already know well.
2. **D-Robotics boards:** X3, X3 Module, X5 and S100.
3. **D-Robotics accessories:** cameras, the camera adapter, the power adapter and the PoE module.
4. **Companions:** the LD19, the STS3215 with its bus adapter, the Pico 2, the ESP32-S3 and the Nano.

## Left to the builder

- The exact port and cable data model, as long as it keeps the behaviours above.
- How ports are laid out along the bottom edge, and box widths, within the anti-goal on readability.
- Cable colours per port type. They must stay distinguishable from wire colours and from each other, and not rely on colour alone.
- How cables are routed on the diagram.
- Test strategy. As in v1, pin data, port data and the new warnings deserve the most tests.
