# Expanded hardware catalog

Verified against official pages on October 9, 2026. The 51 additions bring Vizio to 66 component assets and seven vehicle bases. All artwork is original SVG, procedural geometry, or Blender-authored models and renders; no vendor product photographs or CAD files are bundled.

## Collections

- **Automotive:** the 15 existing parts. Existing saved asset IDs and sizes remain valid.
- **Compact & wearable:** 13 generic concept assets: full-face, open-face and bicycle helmets; compact lidar, mmWave radar, micro camera, stereo camera, ToF, thermal camera, IMU, GNSS, flight controller and LiPo battery.
- **D-Robotics ecosystem:** 27 named board, camera and accessory entries. Manufacturer/brand labels distinguish D-Robotics from documented Waveshare accessories. Generic sensors are not presented as D-Robotics-made or certified compatible hardware.
- **Horizon Robotics:** 11 product references: Journey 2/3/5, Journey 6B/E/M/P, Journey 6E/M SiP modules, Matrix 6 domain controller reference design and the Mono 6 smart-camera solution. All model envelopes are approximate illustrations.

## Sources

| Source                                                                                                            | Catalog coverage                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [RDK X5 official page](https://developer.d-robotics.cc/en/rdkx5)                                                  | X5 development board, Module, Carrier Board and IMU accessory                              |
| [RDK X3 official page](https://en.d-robotics.cc/rdkx3)                                                            | X3 board and Module                                                                        |
| [RDK S100 official page](https://en.d-robotics.cc/rdks100)                                                        | S100/S100P, camera/MCU expansion, enclosure, GMSL and MIPI camera concepts                 |
| [Official accessories](https://en.d-robotics.cc/accessories)                                                      | X5 RS800W camera, PoE, case and adapter; X3 RS400W/RS800W cameras, ribbon adapter and case |
| [RDK accessory guide](https://developer.d-robotics.cc/rdk_x_doc/en/Quick_start/accessory)                         | Stereo Camera Module, GS130W/GS130WI and Waveshare OV5647/IMX219/IMX477 cameras            |
| [RDK full accessory list](https://d-robotics.github.io/rdk_doc/en/Quick_start/accessory/)                         | Waveshare attribution for X5 PoE accessory                                                 |
| [RDK Studio](https://developer.d-robotics.cc/en/rdkstudio), [NodeHub](https://developer.d-robotics.cc/en/nodehub) | Development-tool resource links in the D-Robotics collection                               |
| [Horizon Journey series](https://www.horizon.auto/en/solutions/horizon-journey?tp=4)                              | Journey 2, 3 and 5                                                                         |
| [Horizon Journey 6 series](https://www.horizon.auto/en/solutions/horizon-journey/horizon-journey6?tp=1)           | Journey 6B/E/M/P, 6E/M SiP minimum systems and Matrix 6 reference design                   |
| [Horizon Mono](https://www.horizon.auto/en/solutions/horizon-mono)                                                | Mono 6 smart-camera solution based on Journey 6B                                           |
| [Horizon SuperDrive](https://www.horizon.auto/en/solutions/horizon-superdrive)                                    | HSD assisted-driving solution based on Journey 6P                                          |

## Horizon solution templates

The Mono 6 ADAS and SuperDrive starters demonstrate product roles on a vehicle. Added cameras are generic placeholders; counts, positions and concept-input connections are illustrative and do not represent an official BOM or electrical design. Journey 6P is shown as a compute package, not a complete standalone controller. Mono 6 includes integrated processing, so its template does not add a separate Journey 6B package. Matrix 6 is a reference design, not a certified retail controller. No lidar or radar is attributed to Horizon Robotics.

## Representation limits

This is a curated visualization catalog of the documented hardware above, not an exhaustive live inventory of every partner SKU, software package or future release. Product names identify reference products; connector positions, meshes and most model envelopes are illustrative. The X5 board uses its published 100 × 80 mm plan dimensions. Users can scale and position every placed component. Sensor coverage is conceptual and does not encode certified range or safety performance. Automotive is a use-case collection, not a qualification claim.

New IDs round-trip through JSON with schema version 2. Older documents continue to load. Older Vizio builds cannot read new asset IDs, so use the updated app when transferring the expanded projects.
