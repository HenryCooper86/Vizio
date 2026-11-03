import type { Figure, PartDef } from "../types";

// LDROBOT's LD19 datasheet, V2.5 (2022-04-21), the newest revision. LDROBOT
// no longer hosts it (its site now lists only the STL series); this is the
// copy Botland publishes for the sensor.
const DATASHEET =
  "https://botland.com.pl/img/art/inne/21991_Karta%20katalogowa.pdf";
// LDROBOT's own GitHub repository for the LD19: datasheet V1.0 and the
// Raspberry Pi manual, which says how LDROBOT wires it to a board.
const REPO = "https://github.com/ldrobotSensorTeam/ld19";
const DATASHEET_V1 = `${REPO}/blob/master/datasheet/LDROBOT_LD19_Datasheet_V1.0.pdf`;
const PI_MANUAL = `${REPO}/blob/master/SBC_ROS_SDK/doc/LDRobot_LD19_Raspbian_User_manual_V2.3.pdf`;
// Waveshare, an LDROBOT distributor: its wiki repeats the pin table, and its
// shop sells the LD19 with a USB adapter board and cables (SKU 22098) at
// $95.99. The listing is marked discontinued in favour of the D500 kit, a
// different sensor (5,000 Hz, 290 mA).
const WIKI = "https://www.waveshare.com/wiki/DTOF_LIDAR_LD19";
const PRICE = "https://www.waveshare.com/dtof-lidar-ld19.htm";

// "Input voltage 4.5V 5V 5.5V" (datasheet, 2.1), and on the pin table "P5V
// Power Positive pole supply 4.5V 5V 5.5V" (3.1).
const P5V_MIN: Figure = { value: 4.5, source: DATASHEET };
const P5V_MAX: Figure = { value: 5.5, source: DATASHEET };
// "Starting current mA - 300 -" against "Working current mA - 180 -"
// (datasheet, 2.1). The start-up figure is the worst case the datasheet
// gives; it has no maximum column for either.
const P5V_DRAW: Figure = { value: 300, source: DATASHEET };
// "UART high level V 2.9 3.3 3.5" (datasheet, 2.1); "Tx Output LiDAR data
// output 0V 3.3V 3.5V" (3.1).
const TX_LOGIC: Figure = { value: 3.3, source: DATASHEET };
// "PWM high level V 3.0 3.3 3.5" (datasheet, 2.1). Revision 2.3 "Updated the
// maximal PWM high level" to 3.5 V (V1.0 gave 5.0 V), so it isn't 5 V
// tolerant.
const PWM_LOGIC: Figure = { value: 3.3, source: DATASHEET };

export const ld19Lidar: PartDef = {
  id: "ld19-lidar",
  name: "LD19 LiDAR",
  category: "Sensors",
  description:
    "The LDROBOT LD19 360° DTOF laser scanner (12 m), on its 4-pin ZH1.5 connector. Tx sends 3.3 V UART data (230400 baud) to the board's RX. Wire PWM to GND unless a 20–50 kHz PWM signal sets the motor speed.",
  keywords: [
    "lidar",
    "ldrobot",
    "ld19",
    "laser",
    "scanner",
    "uart",
    "ros",
    "dtof",
  ],
  priceUsd: 96, // Waveshare, $95.99 (see PRICE)
  sources: [DATASHEET, DATASHEET_V1, PI_MANUAL, WIKI, PRICE],
  // The datasheet's order: "1 Tx, 2 PWM, 3 GND, 4 P5V" (3.1).
  pins: [
    // One-way UART: "LD19 starts sending measurement data as soon as the
    // rotation is stabilized, without sending any commands" (datasheet,
    // 3.1). LDROBOT wires it to "BCM15(RXD)" on a Pi (Pi manual).
    {
      id: "tx",
      label: "Tx",
      kind: "output",
      group: "header",
      side: "bottom",
      logic: TX_LOGIC,
      required: true,
      needs: ["uart-rx"],
    },
    // Motor speed. "When the PWM pin is grounded, the internal speed
    // regulation is available by default, at the speed of 10Hz"; external
    // control needs "Input PWM frequency of 20-50K", and "When external
    // speed control is not used, the PWM pin must be grounded" (datasheet,
    // 3.1). LDROBOT wires it to "BCM18(pwm0)" on a Pi (Pi manual). Optional:
    // grounding it is just as right as driving it.
    {
      id: "pwm",
      label: "PWM",
      kind: "input",
      group: "header",
      side: "bottom",
      logic: PWM_LOGIC,
      tolerant5V: false,
      needs: ["pwm"],
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "bottom",
      required: true,
    },
    {
      id: "p5v",
      label: "P5V",
      kind: "power-in",
      group: "header",
      side: "bottom",
      minInVolts: P5V_MIN,
      maxInVolts: P5V_MAX,
      drawMa: P5V_DRAW,
      required: true,
    },
  ],
};
