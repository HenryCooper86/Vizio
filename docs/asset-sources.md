# Expanded hardware catalog

Verified against official pages on October 9, 2026. The 40 additions bring Vizio to 55 component assets and seven vehicle bases. All artwork is original SVG and procedural geometry; no vendor product photographs or CAD files are bundled.

## Collections

- **Automotive:** the 15 existing parts. Existing saved asset IDs and sizes remain valid.
- **Compact & wearable:** 13 generic concept assets: full-face, open-face and bicycle helmets; compact lidar, mmWave radar, micro camera, stereo camera, ToF, thermal camera, IMU, GNSS, flight controller and LiPo battery.
- **D-Robotics ecosystem:** 27 named board, camera and accessory entries. Manufacturer/brand labels distinguish D-Robotics from documented Waveshare accessories. Generic sensors are not presented as D-Robotics-made or certified compatible hardware.

## Sources

| Source | Catalog coverage |
| --- | --- |
| [RDK X5 official page](https://developer.d-robotics.cc/en/rdkx5) | X5 development board, Module, Carrier Board and IMU accessory |
| [RDK X3 official page](https://en.d-robotics.cc/rdkx3) | X3 board and Module |
| [RDK S100 official page](https://en.d-robotics.cc/rdks100) | S100/S100P, camera/MCU expansion, enclosure, GMSL and MIPI camera concepts |
| [Official accessories](https://en.d-robotics.cc/accessories) | X5 RS800W camera, PoE, case and adapter; X3 RS400W/RS800W cameras, ribbon adapter and case |
| [RDK accessory guide](https://developer.d-robotics.cc/rdk_x_doc/en/Quick_start/accessory) | Stereo Camera Module, GS130W/GS130WI and Waveshare OV5647/IMX219/IMX477 cameras |
| [RDK full accessory list](https://d-robotics.github.io/rdk_doc/en/Quick_start/accessory/) | Waveshare attribution for X5 PoE accessory |
| [RDK Studio](https://developer.d-robotics.cc/en/rdkstudio), [NodeHub](https://developer.d-robotics.cc/en/nodehub) | Development-tool resource links in the D-Robotics collection |

## Representation limits

This is a curated visualization catalog of the documented hardware above, not an exhaustive live inventory of every partner SKU, software package or future release. Product names identify reference products; connector positions, meshes and most model envelopes are illustrative. The X5 board uses its published 100 × 80 mm plan dimensions. Users can scale and position every placed component. Sensor coverage is conceptual and does not encode certified range or safety performance. Automotive is a use-case collection, not a qualification claim.

New IDs round-trip through JSON with schema version 2. Older documents continue to load. Older Vizio builds cannot read new asset IDs, so use the updated app when transferring the expanded projects.
