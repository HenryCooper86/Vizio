#!/usr/bin/env python3
"""Makes the 3D tab's MuJoCo Menagerie robots from a Menagerie checkout.

Not part of the site: run it by hand to regenerate src/sim3d/model-<name>/
(the MJCF, the meshes and the LICENSE; each folder's *_scene.xml is Vizio's
own and is left alone).

    python3 -I convert_menagerie.py <menagerie checkout> <src/sim3d>

Needs numpy, trimesh and pyfqmr. What it changes, and nothing else:

  * every visual mesh is simplified (quadric edge collapse) to its share of
    the robot's triangle budget and written as binary STL; collision meshes
    are copied as they are;
  * the OP3 and the Go2 lose their free joint and are lifted, so the body is
    held in the air as on a test stand (the 3D tab follows servo positions
    and has no balance controller); the links hinged on that body are
    excluded from colliding with it, as MuJoCo did by itself while it was free;
  * the Go2's twelve torque motors become position actuators (gains are this
    project's; the force limits are the motors' own torque limits).

Bodies, joints, joint ranges, masses and inertias are the models' own.
"""
import re
import shutil
from xml.etree import ElementTree
import sys
from pathlib import Path

import numpy as np
import pyfqmr
import trimesh

COMMIT = "370c43965323c0944b433b202aac5058b5f907a9"  # mujoco_menagerie, the checkout this was last run on

# name -> (menagerie folder, MJCF file, output folder, triangle budget for the visual meshes)
ROBOTS = {
    "op3": ("robotis_op3", "op3.xml", "model-op3", 60_000),
    "go2": ("unitree_go2", "go2.xml", "model-go2", 60_000),
    "so101": ("robotstudio_so101", "so101.xml", "model-so101", 60_000),
    "lowcost": ("low_cost_robot_arm", "low_cost_robot_arm.xml", "model-lowcost", 50_000),
}
MIN_TRIANGLES = 300


def once(text, old, new):
    assert text.count(old) == 1, f"expected exactly one {old!r}, found {text.count(old)}"
    return text.replace(old, new)


def held(xml, base):
    """A body with no joint is part of the world, and MuJoCo only skips parent-child contacts when the
    parent can move: so the links hinged on the held body are excluded from colliding with it, as they
    were while it was free."""
    root = ElementTree.fromstring(xml)
    body = next(b for b in root.iter("body") if b.get("name") == base)
    children = [b.get("name") for b in body.findall("body")]
    assert children and all(children), children
    lines = "".join(f'    <exclude body1="{base}" body2="{c}"/>\n' for c in children)
    return once(xml, "  <actuator>\n", f"  <contact>\n{lines}  </contact>\n\n  <actuator>\n")


def edit_op3(xml):
    xml = once(xml, '<body name="body_link" pos="0 0 0.3">', '<body name="body_link" pos="0 0 0.36">')
    xml = once(xml, "      <freejoint/>\n", "")
    return held(xml, "body_link")


def edit_go2(xml):
    xml = once(xml, '<body name="base" pos="0 0 0.445" childclass="go2">', '<body name="base" pos="0 0 0.5" childclass="go2">')
    xml = once(xml, "      <freejoint/>\n", "")
    # The home keyframe is for the free body's 19 coordinates; without the free joint it no longer fits.
    xml, n = re.subn(r"\n  <keyframe>.*?</keyframe>\n", "\n", xml, flags=re.S)
    assert n == 1
    force = {"abduction": "23.7", "hip": "23.7", "knee": "45.43"}

    def position(m):
        cls, name, joint = m.group(1), m.group(2), m.group(3)
        return f'<position name="{name}" joint="{joint}" kp="60" kv="3" inheritrange="1" forcerange="-{force[cls]} {force[cls]}"/>'

    xml, n = re.subn(r'<motor class="(\w+)" name="(\w+)" joint="(\w+)"/>', position, xml)
    assert n == 12, n
    xml, n = re.subn(r'(<mesh file="\w+)\.obj"/>', r'\1.stl"/>', xml)
    assert n == 16, n
    return held(xml, "base")


EDITS = {"op3": edit_op3, "go2": edit_go2}


def read_obj(path):
    """Positions and triangles only (fan-split polygons); materials, normals and UVs are not needed."""
    vertices, faces = [], []
    for line in path.read_text(errors="replace").splitlines():
        if line.startswith("v "):
            vertices.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("f "):
            idx = [int(t.split("/")[0]) for t in line.split()[1:]]
            idx = [i - 1 if i > 0 else len(vertices) + i for i in idx]
            faces.extend([idx[0], idx[k], idx[k + 1]] for k in range(1, len(idx) - 1))
    return np.asarray(vertices, dtype=np.float64), np.asarray(faces, dtype=np.int64)


def load(path):
    """A mesh's vertices and triangles, with coincident vertices joined so edges can be collapsed."""
    if path.suffix.lower() == ".obj":
        v, f = read_obj(path)
    else:
        mesh = trimesh.load(path, force="mesh", process=False)
        v, f = np.asarray(mesh.vertices, dtype=np.float64), np.asarray(mesh.faces, dtype=np.int64)
    span = float(np.ptp(v, axis=0).max()) or 1.0
    keys = np.round(v / (span * 1e-6)).astype(np.int64)
    _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    v, f = v[first], inverse.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return v, f


def simplify(vertices, faces, target):
    """Edge collapse down to `target` triangles; CAD exports full of open edges need the looser passes."""
    for border, aggressiveness in ((True, 5), (False, 5), (False, 9)):
        if len(faces) <= target * 1.15:
            break
        s = pyfqmr.Simplify()
        s.setMesh(vertices, faces)
        s.simplify_mesh(target_count=target, aggressiveness=aggressiveness, preserve_border=border, verbose=False)
        v, f, _ = s.getMesh()
        vertices, faces = np.asarray(v), np.asarray(f)
    if len(faces) > target * 1.3:
        vertices, faces = cluster(vertices, faces, target)
    return vertices, faces


def cluster(vertices, faces, target):
    """Vertex clustering on a grid, the cell found by bisection: for meshes of many small loose pieces
    (screws, connector pins) that edge collapse can't thin."""
    lo_corner = vertices.min(axis=0)
    span = float(np.ptp(vertices, axis=0).max())

    def at(cell):
        keys = np.floor((vertices - lo_corner) / cell).astype(np.int64)
        uniq, inverse = np.unique(keys, axis=0, return_inverse=True)
        inverse = inverse.reshape(-1)
        counts = np.bincount(inverse, minlength=len(uniq)).astype(np.float64)
        v = np.stack([np.bincount(inverse, weights=vertices[:, k], minlength=len(uniq)) / counts for k in range(3)], axis=1)
        f = inverse[faces]
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        f = f[np.unique(np.sort(f, axis=1), axis=0, return_index=True)[1]]
        return v, f

    lo, hi = span / 2000, span / 4
    best = at(hi)
    for _ in range(18):
        mid = (lo * hi) ** 0.5
        v, f = at(mid)
        if len(f) > target:
            lo = mid
        else:
            hi, best = mid, (v, f)
    return best


def convert(name, menagerie, out_root):
    folder, mjcf, out_name, budget = ROBOTS[name]
    src = menagerie / folder
    out = out_root / out_name
    assets = out / "assets"
    if assets.exists():
        shutil.rmtree(assets)
    assets.mkdir(parents=True)

    xml = (src / mjcf).read_text()
    xml = EDITS.get(name, lambda x: x)(xml)
    header = (
        f"<!-- {folder}/{mjcf} from MuJoCo Menagerie ({COMMIT[:7]}), changed for Vizio by\n"
        "     src/sim3d/tools/convert_menagerie.py (see its header for what changed). Do not edit by hand. -->\n"
    )
    (out / mjcf).write_text(header + xml)
    shutil.copy(src / "LICENSE", out / "LICENSE")

    visual = sorted(p for p in (src / "assets").iterdir() if p.suffix.lower() in (".stl", ".obj"))
    loaded = [(p, *load(p)) for p in visual]
    total = sum(len(f) for _, _, f in loaded)
    kept = 0
    for p, v, f in loaded:
        target = max(MIN_TRIANGLES, round(budget * len(f) / total))
        v2, f2 = simplify(v, f, target)
        trimesh.Trimesh(vertices=v2, faces=f2, process=False).export(assets / (p.stem + ".stl"), file_type="stl")
        kept += len(f2)
    for sub in sorted(p for p in (src / "assets").iterdir() if p.is_dir()):
        shutil.copytree(sub, assets / sub.name)
    size = sum(p.stat().st_size for p in assets.rglob("*") if p.is_file())
    print(f"{name}: {len(loaded)} visual meshes, {total} -> {kept} triangles, assets {size / 1e6:.2f} MB")


def main():
    menagerie, out_root = Path(sys.argv[1]), Path(sys.argv[2])
    for name in sys.argv[3:] or ROBOTS:
        convert(name, menagerie, out_root)


if __name__ == "__main__":
    main()
