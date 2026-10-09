import {
  createProject,
  createStarterProject,
  makeComponent,
  makeNote,
  makeVehicle,
} from "./projects";
import { createId } from "./id";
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
    description: "Compact perception and rider electronics.",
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
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];
export function createTemplate(id: TemplateId): Project {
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
  p.items = [
    base,
    ...parts,
    {
      ...makeNote({ x: 100, y: 185 }),
      text: "Wearable perception concept\n\nMicro camera, compact radar and inertial sensing. Arrange the electronics in 2D or 3D.",
      width: 230,
      height: 190,
    },
  ];
  return p;
}
