# Expanded hardware catalog

Verified against official pages on October 9, 2026. The 51 additions bring Vizio to 66 component assets and seven vehicle bases. All artwork is original SVG, procedural geometry, or Blender-authored models and renders; no vendor product photographs or CAD files are bundled.

On October 10, 2026 the vehicle collection grew to ten bases with original bicycle, electric-scooter, and cargo-tricycle assets: 2D technical illustrations (top and side), procedural 3D models, and named mount points (handlebar, front fork / steering stem, rear rack, deck, cargo bed). See [Polished third-party reference models](#polished-third-party-reference-models) before importing any external artwork.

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

## Polished third-party reference models

Reviewed October 10, 2026 while adding the light-electric-vehicle bases. Vizio bundles only original artwork, so these curated external libraries are visual references and upgrade candidates — not bundled assets. Anything adopted later must be re-authored in Blender following the existing `generated/manifest.json` pipeline (original Vizio geometry, +Y up, −Z forward, material finishes named `paint`/`glass`/`rubber`/`metal`/`dark`/`lamp`), or licensed CC0 and cleared in this document first.

### 3D models

| Source                                                                                          | Coverage                                                       | License                                          |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------ |
| [Poly Pizza](https://poly.pizza/search/bicycle) (also [scooter](https://poly.pizza/search/scooter), [trike](https://poly.pizza/search/trike)) | Low-poly bicycle, scooter, and tricycle models, much of it inherited from Google Poly | Mostly CC0/CC-BY, stated per model; GLB downloads |
| [Sketchfab tricycle tag](https://sketchfab.com/tags/tricycle) (also [kickscooter](https://sketchfab.com/tags/kickscooter), [electric-scooter](https://sketchfab.com/tags/electric-scooter)) | Cargo trikes with flatbeds, street-food carts, e-scooters including rigged off-road models | Filter Downloadable + CC0/CC-BY; GLTF/GLB exports |
| [Kenney transport kits](https://kenney.nl/assets)                                               | City Kit and Car Kit vehicles in OBJ/FBX/glTF                 | CC0, no attribution required                     |
| [Meshy free bicycle models](https://meshy.ai)                                                   | 180+ bicycle meshes in GLB/FBX/OBJ                             | Site license, check per model                    |
| [CGTrader trike models](https://www.cgtrader.com/3d-models?keywords=trike)                      | 300+ trikes, free and paid                                     | Royalty-free per-model licenses                  |

### 2D vector references

| Source                                   | Coverage                                                     | License                                   |
| ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------- |
| [SVG Silh](https://svgsilh.com)          | ~195 bicycle silhouettes                                     | CC0                                       |
| [FreeSVG](https://freesvg.org)           | Bicycle illustrations including side and top CAD-style figures | Public domain / CC0                       |
| [Vecteezy](https://www.vecteezy.com)     | Bicycle top-view vectors and vehicle top/side sets           | Royalty-free with attribution on free tier |

## Horizon solution templates


The Mono 6 ADAS and SuperDrive starters demonstrate product roles on a vehicle. Added cameras are generic placeholders; counts, positions and concept-input connections are illustrative and do not represent an official BOM or electrical design. Journey 6P is shown as a compute package, not a complete standalone controller. Mono 6 includes integrated processing, so its template does not add a separate Journey 6B package. Matrix 6 is a reference design, not a certified retail controller. No lidar or radar is attributed to Horizon Robotics.

## Representation limits

This is a curated visualization catalog of the documented hardware above, not an exhaustive live inventory of every partner SKU, software package or future release. Product names identify reference products; connector positions, meshes and most model envelopes are illustrative. The X5 board uses its published 100 × 80 mm plan dimensions. Users can scale and position every placed component. Sensor coverage is conceptual and does not encode certified range or safety performance. Automotive is a use-case collection, not a qualification claim.

New IDs round-trip through JSON with schema version 2. Older documents continue to load. Older Vizio builds cannot read new asset IDs, so use the updated app when transferring the expanded projects.
