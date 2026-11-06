import type { Figure } from "./types";

// Source documents and figures that several camera files cite. Each file keeps
// its own account of why the figure applies to its camera.

/** D-Robotics' rdk_x_doc site, built from these source files. */
export const RDK_X_DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
export const RDK_X_DOWNLOADS = `${RDK_X_DOCS}/01_Quick_start/download.md`;
export const RDK_ACCESSORIES = "https://en.d-robotics.cc/accessories";

/** The ECB's euro reference rates, for prices converted from euros. */
export const ECB_FX =
  "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html";

/** Raspberry Pi's power documentation: "Camera Module | 250 mA". */
export const PI_POWER_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc";

/** An estimate: the Raspberry Pi camera module's typical draw, 250 mA. */
export const CAMERA_DRAW: Figure = { value: 250, source: PI_POWER_DOC, estimate: true };

/**
 * An estimate: the same table's "typical current draw" for a Raspberry Pi
 * camera module, 250 mA, used as the camera's typical figure too. None of the
 * D-Robotics or Yahboom camera documents print an operating current (rulings R52).
 */
export const CAMERA_TYPICAL: Figure = {
  value: 250,
  source: PI_POWER_DOC,
  estimate: true,
};
