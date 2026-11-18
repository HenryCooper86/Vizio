// Binary STL (R165): an 80-byte header, a triangle count, then per triangle
// its normal, three corners and a zero attribute word, little-endian. The
// case's meshes are in millimetres, which is what slicers assume.

/** A triangle mesh: corners as x, y, z triples, and three corner indices a triangle. */
export type TriMesh = { positions: Float32Array | number[]; indices: Uint32Array | number[] };

export function binaryStl(mesh: TriMesh, header = "Vizio case"): ArrayBuffer {
  const { positions: p, indices: ix } = mesh;
  const count = Math.floor(ix.length / 3);
  const buf = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buf);
  const head = new TextEncoder().encode(header.slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head);
  view.setUint32(80, count, true);
  let o = 84;
  for (let t = 0; t < count; t++) {
    const a = ix[t * 3] * 3;
    const b = ix[t * 3 + 1] * 3;
    const c = ix[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const v of [nx, ny, nz, p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]]) {
      view.setFloat32(o, v, true);
      o += 4;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}
