import * as T from "three";
import type { VehicleAsset } from "../model/types";
import {
  C,
  group,
  mesh,
  box,
  sphere,
  cyl,
  torus,
  beam,
  panel,
  line,
  wheel,
  finishModel,
  type RenderStyle,
} from "./modeling";
// Longitudinal sections produce a continuous shoulder and real wheel openings.
function coachwork(
  g: T.Group,
  color: string,
  w: number,
  l: number,
  axles: number[],
  belt = 0.98,
) {
  const positions: number[] = [],
    indices: number[] = [],
    rings = 97,
    sides = 10;
  for (let i = 0; i < rings; i++) {
    const z = (i / (rings - 1) - 0.5) * l,
      t = Math.abs(z) / (l / 2),
      width = (w / 2) * (1 - 0.19 * Math.pow(t, 6));
    const top = belt - 0.15 * Math.pow(t, 3),
      low = Math.max(
        0.3,
        ...axles.map((a) =>
          Math.abs(z - a) < 0.44
            ? 0.37 + Math.sqrt(0.44 ** 2 - (z - a) ** 2)
            : 0.3,
        ),
      );
    const ring = [
      [-width * 0.85, low],
      [width * 0.85, low],
      [width, low + 0.025],
      [width, top - 0.12],
      [width * 0.94, top - 0.03],
      [width * 0.65, top + 0.025],
      [-width * 0.65, top + 0.025],
      [-width * 0.94, top - 0.03],
      [-width, top - 0.12],
      [-width, low + 0.025],
    ];
    for (const [x, y] of ring) positions.push(x, y, z);
    if (i < rings - 1)
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j,
          b = i * sides + ((j + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
  }
  for (const i of [0, rings - 1])
    for (let j = 1; j < sides - 1; j++)
      indices.push(i * sides, i * sides + j, i * sides + j + 1);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  mesh(g, geo, color).name = "sculpted-body";
}
function curvedGlass(g: T.Group, corners: number[][], bulge: number[]) {
  const vertices: number[] = [],
    indices: number[] = [],
    steps = 12;
  const p = corners.map((a) => new T.Vector3(...a));
  for (let v = 0; v <= steps; v++)
    for (let u = 0; u <= steps; u++) {
      const a = u / steps,
        b = v / steps;
      const q = p[0].clone().lerp(p[1], a).lerp(p[3].clone().lerp(p[2], a), b);
      q.addScaledVector(
        new T.Vector3(...bulge),
        Math.sin(a * Math.PI) * Math.sin(b * Math.PI),
      );
      vertices.push(q.x, q.y, q.z);
      if (u < steps && v < steps) {
        const k = v * (steps + 1) + u;
        indices.push(
          k,
          k + 1,
          k + steps + 1,
          k + 1,
          k + steps + 2,
          k + steps + 1,
        );
      }
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(g, geometry, C.glass, 0, 0, 0, "glass");
}
function roadCar(g: T.Group, asset: VehicleAsset, color: string) {
  const suv = asset === "suv",
    van = asset === "van",
    truck = asset === "truck",
    w = truck ? 2.1 : van ? 2.05 : suv ? 2.0 : 1.9,
    l = truck ? 5.1 : van ? 4.7 : suv ? 4.5 : 4.3;
  const axles = truck ? [-1.7, 1.25, 1.95] : [-l * 0.31, l * 0.31];
  coachwork(g, color, w, l, axles, van || truck ? 1.04 : 0.96);
  box(g, w * 0.8, 0.11, l * 0.85, C.dark, 0, 0.29, 0, "dark");
  for (const x of [-1, 1])
    for (const z of axles) wheel(g, x * (w / 2 - 0.035), 0.365, z, 0.365, 0.24);
  if (truck) {
    box(g, w * 0.97, 1.55, 2.85, color, 0, 1.65, 0.98, "paint", 0.07);
    box(g, w * 0.94, 1.17, 1.55, color, 0, 1.52, -1.66, "paint", 0.12);
    panel(
      g,
      [
        [-0.86, 1.5, -2.452],
        [0.86, 1.5, -2.452],
        [0.82, 2.04, -2.452],
        [-0.82, 2.04, -2.452],
      ],
      C.glass,
      "glass",
    );
    for (const s of [-1, 1]) {
      panel(
        g,
        [
          [s * 0.995, 1.47, -2.28],
          [s * 0.995, 1.47, -1.13],
          [s * 0.995, 2.03, -1.13],
          [s * 0.995, 2.03, -2.26],
        ],
        C.glass,
        "glass",
      );
      box(g, 0.14, 0.1, 0.34, C.dark, s * 1.19, 1.64, -2.05, "dark");
      for (let z = -0.3; z < 2.3; z += 0.22)
        box(
          g,
          0.012,
          1.35,
          0.018,
          "#8a98a5",
          s * 1.025,
          1.66,
          z,
          "metal",
          0.003,
        );
      box(g, 0.17, 0.08, 1.2, C.dark, s * 1.06, 0.44, -1.55, "dark");
    }
    line(g, [
      [0, 0.95, 2.416],
      [0, 2.39, 2.416],
    ]);
    for (const x of [-0.44, 0.44])
      box(g, 0.025, 1.26, 0.025, C.metal, x, 1.67, 2.43, "metal");
  } else if (van) {
    box(g, w * 0.91, 1.3, 3.7, color, 0, 1.6, 0.22, "paint", 0.16);
    panel(
      g,
      [
        [-0.89, 1.18, -1.655],
        [0.89, 1.18, -1.655],
        [0.78, 2.09, -1.655],
        [-0.78, 2.09, -1.655],
      ],
      C.glass,
      "glass",
    );
    for (const s of [-1, 1]) {
      panel(
        g,
        [
          [s * 0.941, 1.25, -1.52],
          [s * 0.941, 1.25, -0.6],
          [s * 0.941, 2.03, -0.6],
          [s * 0.941, 2.06, -1.48],
        ],
        C.glass,
        "glass",
      );
      line(g, [
        [s * 0.94, 1.04, -0.48],
        [s * 0.94, 2.1, -0.48],
        [s * 0.94, 2.1, 1.48],
        [s * 0.94, 1.04, 1.48],
      ]);
      box(g, 0.035, 0.05, 0.18, C.dark, s * 0.955, 1.27, -0.35, "dark");
      box(g, 0.13, 0.17, 0.25, C.dark, s * 1.1, 1.33, -1.47, "dark");
      box(g, 0.025, 0.025, 2.1, C.metal, s * 0.96, 1.45, 0.78, "metal");
    }
    line(g, [
      [0, 1.04, 2.08],
      [0, 2.17, 2.08],
    ]);
  } else {
    const roof = suv ? 1.73 : 1.47,
      front = suv ? -0.64 : -0.42,
      rear = suv ? 0.91 : 0.66,
      back = suv ? 1.58 : 1.4,
      b = (0.86 * w) / 2,
      t = (0.69 * w) / 2;
    // Opaque glazing avoids transparent sorting artifacts while retaining studio reflections.
    curvedGlass(
      g,
      [
        [-b, 0.99, -1.24],
        [b, 0.99, -1.24],
        [t, roof - 0.035, front],
        [-t, roof - 0.035, front],
      ],
      [0, 0.035, -0.07],
    );
    curvedGlass(
      g,
      [
        [b, 0.99, back],
        [-b, 0.99, back],
        [-t, roof - 0.045, rear],
        [t, roof - 0.045, rear],
      ],
      [0, 0.03, 0.04],
    );
    box(
      g,
      t * 2 + 0.055,
      0.095,
      rear - front + 0.16,
      color,
      0,
      roof - 0.015,
      (front + rear) / 2,
      "paint",
      0.075,
    );
    for (const s of [-1, 1]) {
      panel(
        g,
        [
          [s * b, 1.005, -1.16],
          [s * b, 1.005, 0.06],
          [s * t, roof - 0.08, 0.06],
          [s * t, roof - 0.08, front + 0.07],
        ],
        C.glass,
        "glass",
      );
      panel(
        g,
        [
          [s * b, 1.005, 0.14],
          [s * b, 1.005, back - 0.1],
          [s * t, roof - 0.08, rear - 0.05],
          [s * t, roof - 0.08, 0.14],
        ],
        C.glass,
        "glass",
      );
      for (const [bottom, upper] of [
        [-1.24, front],
        [back, rear],
        [0.1, 0.1],
      ])
        beam(
          g,
          [s * b, 0.99, bottom],
          [s * t, roof, upper],
          bottom === 0.1 ? 0.04 : 0.035,
          bottom === 0.1 ? C.dark : color,
          bottom === 0.1 ? "dark" : "paint",
        );
      line(
        g,
        [
          [s * b, 1.0, -1.24],
          [s * b, 1.0, back],
        ],
        C.metal,
        0.012,
      );
      for (const z of [-0.28, 0.86])
        box(
          g,
          0.028,
          0.035,
          0.19,
          C.metal,
          s * w * 0.498,
          0.88,
          z,
          "metal",
          0.012,
        );
      line(
        g,
        [
          [s * w * 0.496, 0.87, 0.16],
          [s * w * 0.497, 0.49, 0.16],
          [s * w * 0.47, 0.37, 0.04],
        ],
        "#62717f",
        0.005,
      );
      beam(
        g,
        [s * b, 1.04, -0.97],
        [s * (w * 0.5 + 0.07), 1.05, -0.97],
        0.035,
        C.dark,
        "dark",
      );
      box(
        g,
        0.25,
        0.13,
        0.2,
        color,
        s * (w * 0.5 + 0.13),
        1.08,
        -1.0,
        "paint",
        0.06,
      );
      box(
        g,
        0.2,
        0.08,
        0.012,
        C.glass,
        s * (w * 0.5 + 0.13),
        1.08,
        -0.893,
        "glass",
        0.02,
      );
    }
    if (suv)
      for (const s of [-1, 1])
        beam(
          g,
          [s * 0.62, roof + 0.06, -0.63],
          [s * 0.62, roof + 0.06, 0.95],
          0.022,
          C.metal,
        );
    // Hood shut lines and bumpers follow the curved body instead of a box slab.
    for (const s of [-1, 1])
      line(
        g,
        [
          [s * 0.58, 0.951, -1.15],
          [s * 0.58, 0.914, -1.56],
          [s * 0.5, 0.833, -2.02],
        ],
        "#7b8791",
        0.005,
      );
  }
  const nose = -l / 2;
  box(g, w * 0.66, 0.19, 0.065, C.dark, 0, 0.52, nose - 0.006, "dark", 0.06);
  for (let n = -3; n <= 3; n++)
    box(
      g,
      0.018,
      0.12,
      0.074,
      C.metal,
      n * 0.12,
      0.52,
      nose - 0.012,
      "metal",
      0.004,
    );
  for (const s of [-1, 1]) {
    box(
      g,
      0.44,
      0.09,
      0.095,
      C.glass,
      s * w * 0.31,
      0.77,
      nose + 0.015,
      "glass",
      0.035,
    );
    box(
      g,
      0.36,
      0.028,
      0.01,
      C.lamp,
      s * w * 0.31,
      0.793,
      nose - 0.037,
      "lamp",
      0.012,
    );
    box(
      g,
      0.42,
      0.074,
      0.08,
      C.red,
      s * w * 0.32,
      0.79,
      l / 2 + 0.005,
      "lamp",
      0.025,
    );
    box(
      g,
      0.025,
      0.11,
      0.055,
      C.orange,
      s * w * 0.45,
      0.68,
      nose + 0.12,
      "lamp",
    );
  }
  box(g, 0.36, 0.11, 0.018, "#dce3e8", 0, 0.48, l / 2 + 0.016, "metal", 0.008);
  box(g, w * 0.74, 0.07, 0.12, C.dark, 0, 0.36, l / 2 - 0.015, "dark");
}
function motorcycle(g: T.Group, color: string) {
  wheel(g, 0, 0.37, -1.05, 0.37, 0.15);
  wheel(g, 0, 0.39, 1.04, 0.39, 0.2);
  for (const s of [-1, 1]) {
    beam(
      g,
      [s * 0.15, 0.39, 1.04],
      [s * 0.16, 0.6, 0.03],
      0.055,
      C.dark,
      "dark",
    );
    beam(g, [s * 0.09, 0.37, -1.05], [s * 0.09, 1.15, -0.65], 0.028, C.metal);
    beam(
      g,
      [s * 0.14, 0.59, 0.16],
      [s * 0.13, 1.02, -0.56],
      0.035,
      color,
      "paint",
    );
    beam(
      g,
      [s * 0.13, 1.02, -0.56],
      [s * 0.19, 0.86, 0.6],
      0.035,
      color,
      "paint",
    );
    beam(
      g,
      [s * 0.19, 0.86, 0.6],
      [s * 0.14, 0.59, 0.16],
      0.028,
      C.dark,
      "dark",
    );
    beam(g, [s * 0.08, 1.19, -0.65], [s * 0.4, 1.2, -0.73], 0.025, C.metal);
    box(g, 0.14, 0.047, 0.065, C.rubber, s * 0.39, 1.2, -0.73, "rubber");
    beam(
      g,
      [s * 0.33, 1.22, -0.72],
      [s * 0.42, 1.4, -0.69],
      0.011,
      C.dark,
      "dark",
    );
    box(g, 0.14, 0.08, 0.035, C.glass, s * 0.42, 1.41, -0.69, "glass");
  }
  const tank = sphere(g, 0.34, color, 0, 1.0, -0.2);
  tank.scale.set(0.78, 0.69, 1.25);
  cyl(g, 0.064, 0.012, C.metal, 0, 1.245, -0.2);
  box(g, 0.42, 0.09, 0.7, C.rubber, 0, 1.02, 0.46, "rubber", 0.045);
  box(g, 0.42, 0.34, 0.53, C.dark, 0, 0.62, 0.04, "dark", 0.07);
  for (let i = 0; i < 5; i++)
    box(
      g,
      0.47,
      0.015,
      0.35,
      C.metal,
      0,
      0.54 + i * 0.045,
      0.04,
      "metal",
      0.005,
    );
  const head = cyl(g, 0.125, 0.075, C.lamp, 0, 1.02, -0.8, "lamp");
  head.rotation.x = Math.PI / 2;
  const ring = torus(g, 0.127, 0.013, C.metal, 0, 1.02, -0.845);
  ring.rotation.x = 0;
  box(g, 0.26, 0.055, 0.08, C.red, 0, 1.0, 0.88, "lamp");
  beam(g, [0.25, 0.45, 0.1], [0.29, 0.48, 0.89], 0.065, C.metal);
  const fender = mesh(
    g,
    new T.TorusGeometry(0.43, 0.04, 8, 30, Math.PI * 0.7),
    color,
    0,
    0.39,
    1.04,
  );
  fender.rotation.y = Math.PI / 2;
  fender.rotation.z = 0.15 * Math.PI;
}
function airplane(g: T.Group, color: string) {
  const profile = [
    new T.Vector2(0, -2.5),
    new T.Vector2(0.16, -2.34),
    new T.Vector2(0.29, -1.91),
    new T.Vector2(0.33, -1.35),
    new T.Vector2(0.33, 0.85),
    new T.Vector2(0.24, 1.7),
    new T.Vector2(0.08, 2.25),
    new T.Vector2(0, 2.45),
  ];
  const body = mesh(
    g,
    new T.LatheGeometry(
      new T.SplineCurve(profile)
        .getPoints(80)
        .map((p) => new T.Vector2(Math.max(0, p.x), p.y)),
      40,
    ),
    color,
    0,
    0.89,
    0,
  );
  body.rotation.x = Math.PI / 2;
  // Swept wings have tapered thickness and clipped wing tips.
  for (const s of [-1, 1]) {
    panel(
      g,
      [
        [s * 0.2, 0.86, -0.57],
        [s * 2.65, 0.98, 0.75],
        [s * 2.78, 1.08, 1.03],
        [s * 2.55, 0.92, 1.12],
        [s * 0.3, 0.79, 0.64],
      ],
      color,
    );
    panel(
      g,
      [
        [s * 0.2, 0.81, -0.57],
        [s * 2.65, 0.945, 0.75],
        [s * 2.55, 0.89, 1.12],
        [s * 0.3, 0.76, 0.64],
      ],
      "#8d9ba8",
      "metal",
    );
    line(
      g,
      [
        [s * 0.48, 0.87, 0.29],
        [s * 2.36, 0.975, 0.97],
      ],
      "#687886",
      0.006,
    );
    panel(
      g,
      [
        [s * 0.12, 1.0, 1.65],
        [s * 1.03, 1.13, 2.06],
        [s * 1.02, 1.13, 2.26],
        [s * 0.13, 1.0, 2.05],
      ],
      color,
    );
    const engine = mesh(
      g,
      new T.CapsuleGeometry(0.19, 0.51, 8, 24),
      color,
      s * 0.97,
      0.58,
      0.27,
    );
    engine.rotation.x = Math.PI / 2;
    const inlet = cyl(g, 0.157, 0.03, C.dark, s * 0.97, 0.58, -0.15, "dark");
    inlet.rotation.x = Math.PI / 2;
    const rim = torus(g, 0.16, 0.018, C.metal, s * 0.97, 0.58, -0.17);
    rim.rotation.x = 0;
    for (let i = 0; i < 9; i++) {
      const a = (i * 2 * Math.PI) / 9;
      beam(
        g,
        [s * 0.97, 0.58, -0.18],
        [s * 0.97 + Math.sin(a) * 0.14, 0.58 + Math.cos(a) * 0.14, -0.18],
        0.007,
        C.metal,
      );
    }
    for (let z = -1.2; z < 1.3; z += 0.19) {
      const win = sphere(g, 0.038, C.glass, s * 0.316, 1.0, z, "glass");
      win.scale.set(0.16, 1, 1.5);
    }
    beam(g, [s * 0.55, 0.7, 0.65], [s * 0.55, 0.17, 0.65], 0.028, C.metal);
    wheel(g, s * 0.55, 0.13, 0.65, 0.13, 0.085);
  }
  const samples = new T.SplineCurve(profile).getPoints(80);
  for (const sign of [-1, 1]) {
    const vertices: number[] = [],
      indices: number[] = [],
      n = 12;
    for (let row = 0; row <= n; row++)
      for (let col = 0; col <= n; col++) {
        const z = -2.14 + (row / n) * 0.35;
        const k = Math.max(
          1,
          samples.findIndex((p) => p.y >= z),
        );
        const a = samples[k - 1],
          b = samples[k],
          r = T.MathUtils.lerp(a.x, b.x, (z - a.y) / (b.y - a.y)) + 0.004;
        const theta = sign * (0.025 + (col / n) * 0.93);
        vertices.push(Math.sin(theta) * r, 0.89 + Math.cos(theta) * r, z);
        if (row < n && col < n) {
          const q = row * (n + 1) + col;
          indices.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
        }
      }
    const windshield = new T.BufferGeometry();
    windshield.setAttribute(
      "position",
      new T.Float32BufferAttribute(vertices, 3),
    );
    windshield.setIndex(indices);
    windshield.computeVertexNormals();
    mesh(g, windshield, C.glass, 0, 0, 0, "glass");
  }
  panel(
    g,
    [
      [0, 1.03, 1.39],
      [0, 2.0, 1.99],
      [0, 2.02, 2.27],
      [0, 1.05, 2.28],
    ],
    color,
  );
  beam(g, [0, 0.66, -1.75], [0, 0.15, -1.75], 0.025, C.metal);
  wheel(g, 0, 0.12, -1.75, 0.12, 0.075);
}
function drone(g: T.Group, color: string) {
  box(g, 0.61, 0.21, 0.9, color, 0, 0.53, 0, "paint", 0.13);
  box(g, 0.42, 0.06, 0.52, C.dark, 0, 0.658, 0.1, "dark", 0.06);
  for (let n = 0; n < 5; n++)
    box(g, 0.27, 0.012, 0.014, C.metal, 0, 0.694, -0.03 + n * 0.065, "metal");
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      beam(
        g,
        [x * 0.22, 0.5, z * 0.25],
        [x * 1.08, 0.53, z * 1.04],
        0.063,
        C.dark,
        "dark",
      );
      cyl(g, 0.115, 0.18, C.dark, x * 1.08, 0.59, z * 1.04, "dark");
      cyl(g, 0.12, 0.022, C.metal, x * 1.08, 0.686, z * 1.04);
      cyl(g, 0.039, 0.09, C.metal, x * 1.08, 0.71, z * 1.04);
      const blade = box(
        g,
        0.82,
        0.016,
        0.063,
        C.rubber,
        x * 1.08,
        0.739,
        z * 1.04,
        "rubber",
        0.02,
      );
      blade.rotation.y = x * z * 0.48;
      const rotor = torus(
        g,
        0.45,
        0.012,
        C.dark,
        x * 1.08,
        0.73,
        z * 1.04,
        "dark",
      );
      rotor.rotation.x = Math.PI / 2;
      box(
        g,
        0.037,
        0.018,
        0.053,
        z < 0 ? C.red : "#67ac8d",
        x * 1.08,
        0.56,
        z * 1.17,
        "lamp",
      );
    }
  for (const s of [-1, 1]) {
    beam(g, [s * 0.24, 0.48, -0.2], [s * 0.37, 0.07, -0.27], 0.021, C.metal);
    beam(g, [s * 0.24, 0.48, 0.3], [s * 0.37, 0.07, 0.39], 0.021, C.metal);
    beam(
      g,
      [s * 0.37, 0.065, -0.46],
      [s * 0.37, 0.065, 0.52],
      0.025,
      C.dark,
      "dark",
    );
  }
  const gim = sphere(g, 0.15, C.dark, 0, 0.27, -0.36, "dark");
  gim.scale.set(1, 1, 0.9);
  const lens = cyl(g, 0.09, 0.06, C.glass, 0, 0.27, -0.505, "glass");
  lens.rotation.x = Math.PI / 2;
  torus(g, 0.093, 0.012, C.metal, 0, 0.27, -0.54);
}
export function vehicleModel(
  asset: VehicleAsset,
  color: string,
  style: RenderStyle = "realistic",
) {
  const g = group(style);
  g.name = `${asset}-${style}`;
  if (asset === "drone") drone(g, color);
  else if (asset === "airplane") airplane(g, color);
  else if (asset === "motorcycle") motorcycle(g, color);
  else roadCar(g, asset, color);
  return finishModel(g);
}
