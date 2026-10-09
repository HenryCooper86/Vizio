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
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];
export function createTemplate(id: TemplateId): Project {
  if (id === "adas") return createStarterProject();
  const drone = id === "delivery";
  const p = createProject(drone ? "Delivery drone" : "Connected motorcycle");
  p.vehicle = makeVehicle(drone ? "drone" : "motorcycle");
  const assets: ComponentAsset[] = drone
    ? ["gnss", "camera", "ultrasonic", "ecu", "battery"]
    : ["radar", "ivi", "gnss", "battery", "motor", "headlamp"];
  p.items = assets.map((asset, n) => ({
    ...makeComponent(asset, {
      x: 420 + (n % 2) * 180,
      y: 150 + Math.floor(n / 2) * 145,
    }),
    pose3d: {
      x: n % 2 ? 0.65 : -0.65,
      y: drone ? 0.5 : 0.9,
      z: (Math.floor(n / 2) - 1) * 1.2,
      rx: 0,
      ry: 0,
      rz: 0,
      scale: 0.8,
    },
  }));
  p.items.push({
    ...makeNote({ x: 100, y: 330 }),
    text: drone
      ? "Last-mile delivery\n\nNavigation and proximity sensing for a lightweight autonomous platform."
      : "Connected rider\n\nForward awareness, navigation, and electric propulsion.",
  });
  const ecu =
    p.items.find((i) => i.kind === "component" && i.asset === "ecu") ??
    p.items[1];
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
