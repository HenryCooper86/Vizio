import {
  createProject,
  createStarterProject,
  makeComponent,
  makeNote,
  makeVehicle,
} from "./projects";
import { createId } from "./id";
import {
  mountDefinition,
  mountPlacement2d,
  mountPose3d,
} from "../assets/interactions";
import { showcaseScenes } from "../spatial/showcase";
import { helmetReview } from "./helmetReview";
import type { Project, ComponentAsset } from "./types";
export const TEMPLATES = [
  {
    id: "adas",
    name: "Urban ADAS",
    description: "A 360° perception stack for city driving.",
    vehicle: "car",
  },
  {
    id: "delivery",
    name: "Delivery drone",
    description: "Navigation, sensing, and flight control.",
    vehicle: "drone",
  },
  {
    id: "motorcycle",
    name: "Connected motorcycle",
    description: "Rider assistance and an electric drivetrain.",
    vehicle: "motorcycle",
  },
  {
    id: "helmet",
    name: "Smart motorcycle helmet",
    description:
      "Ride recording brief, linked requirements and engineering gaps.",
    vehicle: null,
    component: "motorcyclehelmet",
  },
  {
    id: "cyclehelmet",
    name: "Smart bicycle helmet",
    description: "Lightweight camera and proximity concept.",
    vehicle: null,
    component: "bicyclehelmet",
  },
  {
    id: "horizonmono",
    name: "Horizon Mono 6 ADAS",
    description: "Journey 6B smart camera and illustrative sensing layout.",
    vehicle: "car",
  },
  {
    id: "horizonsuperdrive",
    name: "Horizon SuperDrive",
    description: "Journey 6P assisted-driving concept with generic sensors.",
    vehicle: "suv",
  },
  {
    id: "tour",
    name: "Feature tour",
    description: "Every Vizio capability in one guided concept.",
    vehicle: "car",
  },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];
export function createTemplate(id: TemplateId): Project {
  if (id === "tour") return createTourTemplate();
  if (id === "horizonmono" || id === "horizonsuperdrive")
    return createHorizonTemplate(id === "horizonsuperdrive");
  if (id === "adas") return createStarterProject();
  if (id === "helmet" || id === "cyclehelmet")
    return createHelmetTemplate(id === "cyclehelmet");
  const drone = id === "delivery";
  const p = createProject(drone ? "Delivery drone" : "Connected motorcycle");
  p.vehicle = makeVehicle(drone ? "drone" : "motorcycle");
  const assets: ComponentAsset[] = drone
    ? [
        "compactgnss",
        "microcamera",
        "tof",
        "flightcontroller",
        "compactbattery",
      ]
    : ["radar", "ivi", "gnss", "battery", "motor", "headlamp"];
  p.items = assets.map((asset, n) => ({
    ...makeComponent(asset, {
      x: 420 + (n % 2) * 180,
      y: 150 + Math.floor(n / 2) * 145,
    }),
    pose3d: {
      x: n % 2 ? 0.65 : -0.65,
      y: drone ? 0.3 : 0.9,
      z: (Math.floor(n / 2) - 1) * 1.2,
      rx: 0,
      ry: 0,
      rz: 0,
      scale: drone ? 1 : 0.8,
    },
  }));
  p.items.push({
    ...makeNote({ x: 100, y: 330 }),
    text: drone
      ? "Last-mile delivery\n\nNavigation and proximity sensing for a lightweight autonomous platform."
      : "Connected rider\n\nForward awareness, navigation, and electric propulsion.",
  });
  const ecu =
    p.items.find(
      (i) =>
        i.kind === "component" &&
        (i.asset === "ecu" || i.asset === "flightcontroller"),
    ) ?? p.items[1];
  p.connections = p.items
    .filter((i) => i.kind === "component" && i.id !== ecu.id)
    .slice(0, 3)
    .map((i) => ({
      id: createId(),
      source: i.id,
      target: ecu.id,
      kind: "data" as const,
      label: "",
      arrow: true,
      color: "#8499AB",
    }));
  return p;
}

function createHelmetTemplate(cycling: boolean): Project {
  const p = createProject(
    cycling ? "Smart bicycle helmet" : "Smart motorcycle helmet",
  );
  p.vehicle = null;
  const base = makeComponent(cycling ? "bicyclehelmet" : "motorcyclehelmet", {
    x: 420,
    y: 260,
  });
  base.width = cycling ? 290 : 320;
  base.height = cycling ? 220 : 290;
  base.color = cycling ? "#39A58C" : "#CCD7E1";
  base.pose3d = {
    x: 0,
    y: cycling ? 0.085 : 0.145,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    scale: 1,
  };
  const specs: {
    asset: ComponentAsset;
    x: number;
    y: number;
    pose: [number, number, number];
  }[] = [
    {
      asset: "microcamera",
      x: 730,
      y: 365,
      pose: [cycling ? 0.126 : 0.146, cycling ? 0.11 : 0.12, -0.03],
    },
    {
      asset: "compactradar",
      x: 340,
      y: 360,
      pose: [0, cycling ? 0.07 : 0.09, 0.16],
    },
    { asset: "imu", x: 505, y: 215, pose: [0, cycling ? 0.173 : 0.293, 0] },
    { asset: "compactbattery", x: 475, y: 570, pose: [-0.21, 0.025, 0.04] },
  ];
  const parts = specs.map(({ asset, x, y, pose }) => ({
    ...makeComponent(asset, { x, y }),
    pose3d: {
      x: pose[0],
      y: pose[1],
      z: pose[2],
      rx: 0,
      ry: 0,
      rz: 0,
      scale: 1,
    },
  }));
  // Bind the electronics to helmet mounts so both views derive from the host.
  const mountByAsset: Record<string, string> = {
    microcamera: "front",
    compactradar: "rear",
    imu: "top",
    compactbattery: "left",
  };
  for (const part of parts) {
    const mount = mountDefinition(
      { asset: cycling ? "bicyclehelmet" : "motorcyclehelmet" },
      mountByAsset[part.asset],
    );
    if (!mount) continue;
    part.mount = { hostId: base.id, mountId: mount.id };
    Object.assign(
      part,
      mountPlacement2d(base, part, "component", mount, part.mount),
    );
    part.pose3d = mountPose3d(
      base.pose3d!,
      part.pose3d?.scale ?? 1,
      mount,
      part.mount,
    );
  }
  p.items = [
    base,
    ...parts,
    {
      ...makeNote({ x: 100, y: 185 }),
      text: cycling
        ? "Wearable perception concept\n\nMicro camera, compact radar and inertial sensing. Arrange the electronics in 2D or 3D."
        : "Ride recording concept\n\nCapture → processing → storage → retrieval. Open Brief for requirements and unknowns. Radar and IMU remain optional.",
      width: 230,
      height: 190,
    },
  ];
  const camera = parts.find((i) => i.asset === "microcamera")!;
  const radar = parts.find((i) => i.asset === "compactradar")!;
  const battery = parts.find((i) => i.asset === "compactbattery")!;
  p.connections = [camera, radar].map((part) => ({
    id: createId(),
    source: battery.id,
    target: part.id,
    kind: "power" as const,
    technology: "12 V DC",
    label: "",
    arrow: true,
    color: "#8499AB",
  }));
  if (!cycling) p.review = helmetReview(p);
  return p;
}

function createHorizonTemplate(superDrive: boolean): Project {
  const p = createProject(
    superDrive ? "Horizon SuperDrive concept" : "Horizon Mono 6 ADAS concept",
  );
  p.vehicle = makeVehicle(superDrive ? "suv" : "car");
  const main = makeComponent(superDrive ? "horizonjourney6p" : "horizonmono6", {
    x: superDrive ? 760 : 505,
    y: superDrive ? 355 : 240,
  });
  main.pose3d = {
    x: 0,
    y: superDrive ? 1.58 : 1.32,
    z: superDrive ? 0 : -0.7,
    rx: 0,
    ry: 0,
    rz: 0,
    scale: 1,
  };
  const sensors = [
    {
      label: "Generic left camera",
      x: 350,
      y: 300,
      pose: [-1.04, 1.1, -0.3],
      rotation: -90,
    },
    {
      label: "Generic right camera",
      x: 665,
      y: 300,
      pose: [1.04, 1.1, -0.3],
      rotation: 90,
    },
    {
      label: "Generic rear camera",
      x: 510,
      y: 610,
      pose: [0, 0.95, 2.18],
      rotation: 180,
    },
    ...(superDrive
      ? [
          {
            label: "Generic front camera",
            x: 510,
            y: 100,
            pose: [0, 1.3, -0.75],
            rotation: 0,
          },
        ]
      : []),
  ].map(({ label, x, y, pose, rotation }) => ({
    ...makeComponent("camera", { x, y }),
    label,
    rotation,
    pose3d: {
      x: pose[0],
      y: pose[1],
      z: pose[2],
      rx: 0,
      ry: rotation ? -rotation : 0,
      rz: 0,
      scale: 1,
    },
  }));
  p.items = [main, ...sensors];
  p.connections = sensors.map((sensor) => ({
    id: createId(),
    source: sensor.id,
    target: main.id,
    kind: "data" as const,
    technology: "GMSL2",
    label: "Concept input",
    arrow: true,
    color: "#8499AB",
  }));
  p.items.push({
    ...makeNote({ x: 65, y: 155 }),
    label: superDrive
      ? "SuperDrive solution reference"
      : "Mono 6 solution reference",
    width: 260,
    height: 295,
    text: superDrive
      ? "Horizon SuperDrive (HSD)\n\nAssisted-driving solution based on Journey 6P.\n\nIllustrative layout, not an official BOM. Cameras are generic placeholders. Positions, connections and dimensions are conceptual.\n\nOfficial reference: horizon.auto/en/solutions/horizon-superdrive"
      : "Horizon Mono 6\n\nSmart-camera ADAS solution based on Journey 6B. Processing is integrated in the Mono 6 reference module.\n\nIllustrative layout, not an official BOM. Additional cameras are generic placeholders.\n\nOfficial reference: horizon.auto/en/solutions/horizon-mono",
  });
  return p;
}

/**
 * A guided concept that exercises the whole product: mounted sensors,
 * hardware-typed wiring with ports, advisory findings worth reading, saved
 * presentation scenes, and a narrating note pointing at each control.
 */
function createTourTemplate(): Project {
  const p = createProject("Feature tour");
  p.vehicle = makeVehicle("car", "top");
  const host = p.vehicle;
  const mounted: { asset: ComponentAsset; mountId: string }[] = [
    { asset: "lidar", mountId: "roof" },
    { asset: "camera", mountId: "windshield" },
    { asset: "thermal", mountId: "trunk" },
  ];
  const parts = mounted.map(({ asset, mountId }) => {
    const part = makeComponent(asset, { x: 0, y: 0 });
    const mount = mountDefinition({ asset: "car" }, mountId)!;
    part.mount = { hostId: host.id, mountId: mount.id };
    Object.assign(
      part,
      mountPlacement2d(host, part, host.view, mount, part.mount),
    );
    part.pose3d = mountPose3d(
      { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 },
      1,
      mount,
      part.mount,
    );
    return part;
  });
  const [lidar, camera, thermal] = parts;
  const battery = makeComponent("battery", { x: 140, y: 480 });
  const ecu = makeComponent("ecu", { x: 780, y: 470 });
  const gnss = makeComponent("gnss", { x: 420, y: 620 });
  p.items = [
    ...parts,
    battery,
    ecu,
    gnss,
    {
      ...makeNote({ x: 80, y: 120 }),
      label: "Guided tour",
      width: 300,
      height: 260,
      text: "Guided tour\n\n1. Select a mounted sensor — it follows the car; M mounts free parts.\n2. Properties shows the wiring: power, data, and ports with mediums.\n3. Prototype checks flag the unpowered GNSS and the unconnected lidar output on purpose.\n4. 3D → Present & record plays the saved showcase scenes.\n5. Export offers share links, bundles, summaries and CSV.",
    },
  ];
  p.connections = [
    {
      id: createId(),
      source: battery.id,
      target: ecu.id,
      kind: "power",
      technology: "12 V DC",
      sourcePort: "power-out",
      targetPort: "power-in",
      label: "Main supply",
      arrow: true,
      color: "#8499AB",
    },
    {
      id: createId(),
      source: battery.id,
      target: camera.id,
      kind: "power",
      technology: "12 V DC",
      label: "",
      arrow: true,
      color: "#8499AB",
    },
    {
      id: createId(),
      source: camera.id,
      target: ecu.id,
      kind: "data",
      technology: "MIPI CSI-2",
      sourcePort: "video",
      targetPort: "can",
      label: "Front video",
      arrow: true,
      color: "#8499AB",
    },
    {
      id: createId(),
      source: thermal.id,
      target: ecu.id,
      kind: "data",
      technology: "Ethernet",
      label: "",
      arrow: true,
      color: "#8499AB",
    },
  ];
  // GNSS stays unpowered and the lidar output stays unwired on purpose so
  // the advisory panel demonstrates itself on first open.
  p.presentation = { scenes: showcaseScenes(p) };
  if (p.presentation.scenes[0])
    p.presentation.scenes[0] = {
      ...p.presentation.scenes[0],
      name: "Tour overview",
      caption:
        "The full tour concept: platform, mounted sensors, power and data.",
    };
  return p;
}
