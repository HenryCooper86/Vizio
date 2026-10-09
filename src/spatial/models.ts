import * as T from "three";
import type { ComponentAsset, VehicleAsset } from "../model/types";
const dark = "#263e50",
  glass = "#547f99",
  metal = "#9cadb8";
function material(color: string, transparent = false) {
  return new T.MeshStandardMaterial({
    color,
    roughness: 0.48,
    metalness: 0.22,
    transparent,
    opacity: transparent ? 0.25 : 1,
  });
}
function mesh(
  g: T.Group,
  geometry: T.BufferGeometry,
  color: string,
  x = 0,
  y = 0,
  z = 0,
) {
  const m = new T.Mesh(geometry, material(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
function box(
  g: T.Group,
  w: number,
  h: number,
  d: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
) {
  return mesh(g, new T.BoxGeometry(w, h, d), color, x, y, z);
}
function sphere(g: T.Group, r: number, color: string, x = 0, y = 0, z = 0) {
  return mesh(g, new T.SphereGeometry(r, 20, 12), color, x, y, z);
}
function cylinder(
  g: T.Group,
  r: number,
  h: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
) {
  return mesh(g, new T.CylinderGeometry(r, r, h, 24), color, x, y, z);
}
function beam(
  g: T.Group,
  a: T.Vector3,
  b: T.Vector3,
  r: number,
  color: string,
) {
  const m = cylinder(g, r, a.distanceTo(b), color);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  return m;
}
function wheel(g: T.Group, x: number, z: number, r = 0.36, y = r) {
  const tire = cylinder(g, r, 0.24, dark, x, y, z);
  tire.rotation.z = Math.PI / 2;
  const rim = cylinder(g, r * 0.64, 0.25, metal, x, y, z);
  rim.rotation.z = Math.PI / 2;
  for (let n = 0; n < 5; n++) {
    const spoke = box(g, 0.26, 0.045, r * 1.05, "#dce5eb", x, y, z);
    spoke.rotation.x = (n * Math.PI) / 5;
  }
}
function slopedCabin(g: T.Group, width: number, h: number, color: string) {
  const b = width * 0.44,
    t = width * 0.36;
  const points = [
    [-b, 0, -1.18],
    [b, 0, -1.18],
    [b, 0, 1.32],
    [-b, 0, 1.32],
    [-t, h, -0.65],
    [t, h, -0.65],
    [t, h, 0.82],
    [-t, h, 0.82],
  ];
  const faces = [
    [0, 4, 5, 1],
    [1, 5, 6, 2],
    [2, 6, 7, 3],
    [3, 7, 4, 0],
    [4, 7, 6, 5],
  ];
  faces.forEach((face, n) => {
    const data = [face[0], face[1], face[2], face[0], face[2], face[3]].flatMap(
      (i) => points[i],
    );
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(data, 3));
    geometry.computeVertexNormals();
    const m = mesh(g, geometry, n === 4 ? color : glass, 0, 1.02, 0);
    (m.material as T.MeshStandardMaterial).side = T.DoubleSide;
  });
  for (const x of [-1, 1]) {
    beam(
      g,
      new T.Vector3(x * b, 1.02, -1.18),
      new T.Vector3(x * t, 1.02 + h, -0.65),
      0.035,
      color,
    );
    beam(
      g,
      new T.Vector3(x * b, 1.02, 1.32),
      new T.Vector3(x * t, 1.02 + h, 0.82),
      0.035,
      color,
    );
    beam(
      g,
      new T.Vector3(x * b, 1.02, 0.15),
      new T.Vector3(x * t, 1.02 + h, 0.15),
      0.035,
      color,
    );
    box(g, 0.18, 0.12, 0.3, dark, x * (width / 2 + 0.09), 1.11, -0.76);
  }
}
export function vehicleModel(asset: VehicleAsset, color: string): T.Group {
  const g = new T.Group();
  if (asset === "drone") {
    const body = sphere(g, 0.46, color, 0, 0.45, 0);
    body.scale.set(1, 0.45, 1.3);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        beam(
          g,
          new T.Vector3(0, 0.42, 0),
          new T.Vector3(x * 1.12, 0.42, z * 1.12),
          0.09,
          dark,
        );
        cylinder(g, 0.14, 0.25, metal, x * 1.12, 0.5, z * 1.12);
        const rotor = mesh(
          g,
          new T.TorusGeometry(0.43, 0.027, 8, 40),
          dark,
          x * 1.12,
          0.65,
          z * 1.12,
        );
        rotor.rotation.x = Math.PI / 2;
        box(g, 0.82, 0.035, 0.085, dark, x * 1.12, 0.65, z * 1.12);
        box(g, 0.06, 0.38, 0.5, metal, x * 0.4, 0.2, 0);
      }
    sphere(g, 0.13, glass, 0, 0.38, -0.54);
    return g;
  }
  if (asset === "airplane") {
    const fuselage = mesh(
      g,
      new T.CapsuleGeometry(0.32, 3.65, 6, 20),
      color,
      0,
      0.85,
      0,
    );
    fuselage.rotation.x = Math.PI / 2;
    const cockpit = sphere(g, 0.3, glass, 0, 0.98, -1.4);
    cockpit.scale.set(0.86, 0.7, 1.8);
    const wing = new T.Shape();
    wing.moveTo(-2.7, 0.5);
    wing.lineTo(-0.35, -0.65);
    wing.lineTo(0.35, -0.65);
    wing.lineTo(2.7, 0.5);
    wing.lineTo(2.7, 0.88);
    wing.lineTo(0.2, 0.42);
    wing.lineTo(-0.2, 0.42);
    wing.lineTo(-2.7, 0.88);
    wing.closePath();
    const wingMesh = mesh(
      g,
      new T.ExtrudeGeometry(wing, { depth: 0.08, bevelEnabled: false }),
      color,
      0,
      0.8,
      0,
    );
    wingMesh.rotation.x = Math.PI / 2;
    box(g, 1.7, 0.09, 0.42, color, 0, 1, 1.75);
    const tail = box(g, 0.08, 0.72, 0.7, color, 0, 1.25, 1.75);
    tail.rotation.x = -0.18;
    for (const x of [-0.7, 0.7]) {
      const engine = cylinder(g, 0.18, 0.7, dark, x, 0.62, 0.2);
      engine.rotation.x = Math.PI / 2;
      wheel(g, x, 0.65, 0.12, 0.25);
    }
    wheel(g, 0, -1.45, 0.1, 0.25);
    return g;
  }
  if (asset === "motorcycle") {
    wheel(g, 0, -1.05, 0.37);
    wheel(g, 0, 1.05, 0.37);
    beam(
      g,
      new T.Vector3(0, 0.4, 1.05),
      new T.Vector3(0, 0.9, -0.6),
      0.07,
      color,
    );
    beam(
      g,
      new T.Vector3(0, 0.4, -1.05),
      new T.Vector3(0, 1.3, -0.75),
      0.05,
      metal,
    );
    const tank = sphere(g, 0.35, color, 0, 1.02, -0.25);
    tank.scale.set(0.7, 0.7, 1.2);
    box(g, 0.48, 0.13, 0.65, dark, 0, 1, 0.5);
    box(g, 0.42, 0.4, 0.48, dark, 0, 0.58, 0.1);
    box(g, 0.85, 0.06, 0.06, metal, 0, 1.3, -0.75);
    sphere(g, 0.14, "#fff1ba", 0, 1.08, -0.86);
    return g;
  }
  const truck = asset === "truck",
    van = asset === "van",
    suv = asset === "suv";
  const w = suv || van || truck ? 2.1 : 1.95,
    l = truck ? 5.1 : van ? 4.7 : 4.3;
  box(g, w, 0.58, l, color, 0, 0.73, 0);
  if (truck) {
    box(g, w * 0.98, 1.65, 2.7, color, 0, 1.63, 0.9);
    box(g, w * 0.94, 1.12, 1.55, color, 0, 1.55, -1.65);
    box(g, w * 0.86, 0.65, 0.035, glass, 0, 1.68, -2.44);
  } else if (!van) {
    slopedCabin(g, w, suv ? 0.86 : 0.67, color);
  } else {
    const h = 1.2;
    const cabin = box(
      g,
      w * 0.88,
      h,
      van ? 3.35 : 2.3,
      color,
      0,
      1.02 + h / 2,
      van ? 0.2 : 0.12,
    );
    const front = box(
      g,
      w * 0.81,
      h * 0.74,
      0.045,
      glass,
      0,
      1.06 + h / 2,
      van ? -1.49 : -1.06,
    );
    front.rotation.x = -0.18;
    box(g, w * 0.82, h * 0.66, 0.04, glass, 0, 1.07 + h / 2, van ? 1.9 : 1.29);
    for (const x of [-1, 1]) {
      box(
        g,
        0.035,
        h * 0.64,
        van ? 2.8 : 1.96,
        glass,
        x * w * 0.445,
        1.09 + h / 2,
        van ? 0.22 : 0.12,
      );
      box(g, 0.04, h, 0.065, color, x * w * 0.45, 1.06 + h / 2, 0.16);
      box(g, 0.18, 0.12, 0.3, dark, x * (w / 2 + 0.09), 1.11, -0.76);
    }
    cabin.castShadow = true;
  }
  for (const x of [-1, 1])
    for (const z of [-l * 0.32, l * 0.32]) wheel(g, x * (w / 2 - 0.06), z);
  for (const x of [-1, 1]) {
    box(g, 0.5, 0.14, 0.045, "#fff2c7", x * w * 0.31, 0.89, -l / 2 - 0.025);
    box(g, 0.43, 0.13, 0.045, "#d46154", x * w * 0.32, 0.87, l / 2 + 0.025);
  }
  box(g, w * 0.62, 0.21, 0.035, dark, 0, 0.53, -l / 2 - 0.03);
  return g;
}
export function componentModel(asset: ComponentAsset, color: string): T.Group {
  const g = new T.Group();
  if (asset === "lidar") {
    cylinder(g, 0.23, 0.32, color);
    cylinder(g, 0.235, 0.11, dark, 0, 0.04, 0);
    cylinder(g, 0.24, 0.045, metal, 0, 0.18, 0);
  } else if (asset === "camera" || asset === "thermal") {
    box(g, 0.36, 0.24, 0.28, color);
    const lens = cylinder(g, 0.105, 0.12, dark, 0, 0, -0.2);
    lens.rotation.x = Math.PI / 2;
    const front = cylinder(
      g,
      0.073,
      0.13,
      asset === "thermal" ? "#e48937" : glass,
      0,
      0,
      -0.215,
    );
    front.rotation.x = Math.PI / 2;
  } else if (asset === "radar") {
    box(g, 0.42, 0.3, 0.12, color);
    box(g, 0.31, 0.22, 0.018, glass, 0, 0, -0.07);
  } else if (asset === "ultrasonic") {
    const c = cylinder(g, 0.13, 0.17, color);
    c.rotation.x = Math.PI / 2;
    const cap = cylinder(g, 0.08, 0.18, metal);
    cap.rotation.x = Math.PI / 2;
  } else if (asset === "gnss") {
    const dome = sphere(g, 0.2, color);
    dome.scale.y = 0.5;
    cylinder(g, 0.22, 0.035, dark, 0, -0.08, 0);
  } else if (asset === "wheel") {
    wheel(g, 0, 0, 0.3, 0);
  } else if (asset === "mirror") {
    box(g, 0.42, 0.25, 0.09, color);
    box(g, 0.35, 0.19, 0.012, glass, 0, 0, -0.05);
    box(g, 0.22, 0.04, 0.045, dark, 0.27, -0.07, 0);
  } else if (asset === "ivi") {
    box(g, 0.68, 0.4, 0.07, dark);
    box(g, 0.59, 0.31, 0.015, color, 0, 0, -0.045);
    for (let i = 0; i < 3; i++)
      box(g, 0.13, 0.06, 0.017, "#d8eef5", -0.18 + i * 0.18, -0.06, -0.052);
  } else if (asset === "headlamp") {
    box(g, 0.52, 0.22, 0.18, color);
    box(g, 0.45, 0.15, 0.025, "#fff2ce", 0, 0, -0.105);
  } else if (asset === "chargeport") {
    box(g, 0.27, 0.35, 0.1, color);
    const c = cylinder(g, 0.09, 0.11, dark, 0, 0.035, 0);
    c.rotation.x = Math.PI / 2;
  } else if (asset === "motor") {
    const c = cylinder(g, 0.25, 0.5, color);
    c.rotation.z = Math.PI / 2;
    const axle = cylinder(g, 0.06, 0.7, metal);
    axle.rotation.z = Math.PI / 2;
  } else {
    const battery = asset === "battery";
    box(g, battery ? 0.74 : 0.52, 0.22, battery ? 0.5 : 0.4, color);
    for (let n = 0; n < 5; n++)
      box(g, 0.035, 0.045, 0.36, metal, -0.2 + n * 0.1, 0.13, 0);
    box(g, 0.09, 0.12, 0.1, "#e48937", 0.19, 0.13, -0.17);
  }
  return g;
}
export function disposeObject(object: T.Object3D) {
  object.traverse((node) => {
    const m = node as T.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material)
      (Array.isArray(m.material) ? m.material : [m.material]).forEach(
        (material) => material.dispose(),
      );
  });
}
