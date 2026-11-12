"""Makes the Comau N-220-27 model the 3D view loads (rulings R158).

Reads Comau's SimReady USD package (https://huggingface.co/datasets/Comau/N220-27,
CC BY 4.0) and writes a MuJoCo model beside the SO-ARM100's:

  model-comau/comau_n220.xml      the arm: seven bodies, six hinges, six position actuators
  model-comau/assets/*.stl        each link's visual mesh, one file per material, simplified

Nothing of the robot is typed in by hand: body poses, joint frames, axes and
limits, masses, centres of mass and inertias are read from the USD stage. The
meshes are simplified (the package has about 600,000 triangles; a web page
cannot ship that) and nothing else about them is changed. What is this
project's own is listed in the XML's header comment: the actuator gains, the
armature, gravity compensation, and which things the links collide with.

Run (needs usd-core, numpy and pyfqmr; none of them is a dependency of the site):

  python convert_comau.py <dir with n-220-27.usd> <out dir> [triangles]
"""

import math
import os
import struct
import sys

import numpy as np
import pyfqmr
from pxr import Gf, Usd, UsdGeom, UsdPhysics, UsdShade

SRC, OUT = sys.argv[1], sys.argv[2]
BUDGET = int(sys.argv[3]) if len(sys.argv) > 3 else 42000

# Colours for Comau's three finishes, by the name of the bound material. The
# package's materials are MDL shaders a browser cannot run; these are plain
# stand-ins for them.
FINISH = [("red", "0.78 0.09 0.10 1"), ("black", "0.10 0.10 0.11 1"), ("gray", "0.62 0.64 0.66 1"), ("grey", "0.62 0.64 0.66 1")]
FALLBACK = "0.62 0.64 0.66 1"

stage = Usd.Stage.Open(os.path.join(SRC, "n-220-27.usd"))
assert UsdGeom.GetStageUpAxis(stage) == "Z" and abs(UsdGeom.GetStageMetersPerUnit(stage) - 1) < 1e-9
root = stage.GetDefaultPrim()
T = Usd.TimeCode.Default()


def world(prim):
    return np.array(UsdGeom.Xformable(prim).ComputeLocalToWorldTransform(T))  # row vectors: p_world = p_local @ M


def rigid(m):
    """The matrix without scale or shear: the bodies of a robot are rigid."""
    r = m[:3, :3]
    u, _, vt = np.linalg.svd(r)
    out = np.eye(4)
    out[:3, :3] = u @ vt
    out[3, :3] = m[3, :3]
    return out


def quat(m):
    q = Gf.Matrix4d(*[float(x) for x in m.flatten()]).ExtractRotationQuat()
    w, (x, y, z) = q.GetReal(), q.GetImaginary()
    return w, x, y, z


def rotate(q, v):
    return np.array(Gf.Rotation(q).TransformDir(Gf.Vec3d(*v)))


fmt = lambda xs: " ".join(f"{0.0 if abs(x) < 5e-7 else x:.6g}" for x in xs)

bodies = [p for p in Usd.PrimRange(root) if p.HasAPI(UsdPhysics.RigidBodyAPI)]
pose = {p.GetPath(): rigid(world(p)) for p in bodies}
joints = {}
for p in Usd.PrimRange(root):
    if p.GetTypeName() != "PhysicsRevoluteJoint":
        continue
    j = UsdPhysics.Joint(p)
    r = UsdPhysics.RevoluteJoint(p)
    parent, child = j.GetBody0Rel().GetTargets()[0], j.GetBody1Rel().GetTargets()[0]
    unit = {"X": (1, 0, 0), "Y": (0, 1, 0), "Z": (0, 0, 1)}[r.GetAxisAttr().Get()]
    # The two joint frames must be one frame in the stage's pose, or the stage is not at the joints' zero.
    a0 = rotate(j.GetLocalRot0Attr().Get(), unit) @ pose[parent][:3, :3]
    a1 = rotate(j.GetLocalRot1Attr().Get(), unit) @ pose[child][:3, :3]
    p0 = np.append(np.array(j.GetLocalPos0Attr().Get()), 1) @ pose[parent]
    p1 = np.append(np.array(j.GetLocalPos1Attr().Get()), 1) @ pose[child]
    assert np.allclose(a0, a1, atol=2e-3) and np.allclose(p0, p1, atol=2e-3), (p.GetName(), a0, a1, p0, p1)
    joints[child] = dict(
        name=p.GetName(),
        parent=parent,
        pos=np.array(j.GetLocalPos1Attr().Get()),
        axis=rotate(j.GetLocalRot1Attr().Get(), unit),
        lower=math.radians(r.GetLowerLimitAttr().Get()),
        upper=math.radians(r.GetUpperLimitAttr().Get()),
    )

# ---- meshes: each link's visual mesh in the link's own frame, split by material


def triangles(mesh):
    pts = np.array(mesh.GetPointsAttr().Get(), dtype=np.float64)
    counts = np.array(mesh.GetFaceVertexCountsAttr().Get())
    idx = np.array(mesh.GetFaceVertexIndicesAttr().Get())
    faces, face_of, at = [], [], 0
    for f, n in enumerate(counts):
        for k in range(1, n - 1):
            faces.append((idx[at], idx[at + k], idx[at + k + 1]))
            face_of.append(f)
        at += n
    return pts, np.array(faces), np.array(face_of)


def finish(prim):
    mat, _ = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()
    name = mat.GetPrim().GetName().lower() if mat else ""
    for key, rgba in FINISH:
        if key in name:
            return key.replace("grey", "gray"), rgba
    return "gray", FALLBACK


parts = []  # (body path, finish, rgba, vertices in the body frame, faces)
for body in bodies:
    for prim in Usd.PrimRange(body, Usd.TraverseInstanceProxies()):
        if prim.GetTypeName() != "Mesh" or "/collisions/" in str(prim.GetPath()):
            continue
        mesh = UsdGeom.Mesh(prim)
        pts, faces, face_of = triangles(mesh)
        to_body = world(prim) @ np.linalg.inv(pose[body.GetPath()])
        pts = (np.c_[pts, np.ones(len(pts))] @ to_body)[:, :3]
        subsets = UsdGeom.Subset.GetAllGeomSubsets(mesh)
        groups = [(finish(s.GetPrim()), np.isin(face_of, np.array(s.GetIndicesAttr().Get()))) for s in subsets]
        covered = np.zeros(len(faces), bool)
        for _, mask in groups:
            covered |= mask
        if (~covered).any():
            groups.append((finish(prim), ~covered))
        by_finish = {}
        for (key, rgba), mask in groups:
            by_finish.setdefault((key, rgba), np.zeros(len(faces), bool))
            by_finish[(key, rgba)] |= mask
        for (key, rgba), mask in by_finish.items():
            f = faces[mask]
            used, inv = np.unique(f, return_inverse=True)
            parts.append((body.GetPath(), key, rgba, pts[used], inv.reshape(-1, 3)))

total = sum(len(f) for *_, f in parts)
os.makedirs(os.path.join(OUT, "assets"), exist_ok=True)


def write_stl(path, v, f):
    tri = v[f]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    length = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.divide(n, length, out=np.zeros_like(n), where=length > 0)
    with open(path, "wb") as out:
        out.write(b"Comau N-220-27, CC BY 4.0, simplified for Vizio".ljust(80, b" "))
        out.write(struct.pack("<I", len(f)))
        for i in range(len(f)):
            out.write(struct.pack("<12fH", *n[i], *tri[i].flatten(), 0))


files = {}  # body path -> [(file, rgba)]
shipped = 0
for body, key, rgba, v, f in parts:
    want = max(300, round(BUDGET * len(f) / total))
    if len(f) > want:
        s = pyfqmr.Simplify()
        s.setMesh(v, f)
        s.simplify_mesh(target_count=want, aggressiveness=5, preserve_border=True, verbose=False)
        v, f, _ = s.getMesh()
    name = f"{body.name}_{key}.stl"
    write_stl(os.path.join(OUT, "assets", name), np.asarray(v, dtype=np.float32), np.asarray(f))
    files.setdefault(body, []).append((name, rgba))
    shipped += len(f)

# ---- the MJCF

# This project's own, not Comau's: the gains that make each joint follow its
# target (stiff and critically damped for the link inertia beyond it), and a
# rotor armature that keeps the light flange stable at this timestep.
GAINS = {  # joint: (kp N·m/rad, kv N·m·s/rad, armature kg·m²)
    "joint_1": (2.0e6, 1.2e5, 50),
    "joint_2": (2.0e6, 1.2e5, 50),
    "joint_3": (1.0e6, 5.0e4, 30),
    "joint_4": (1.5e5, 5.0e3, 5),
    "joint_5": (6.0e4, 1.6e3, 2),
    "joint_6": (4.0e3, 1.3e2, 1),
}

children = {}
for child, j in joints.items():
    children.setdefault(j["parent"], []).append(child)
base = next(b.GetPath() for b in bodies if b.GetPath() not in joints)

lines = []


def inertial(prim):
    api = UsdPhysics.MassAPI(prim)
    mass = api.GetMassAttr().Get()
    com = api.GetCenterOfMassAttr().Get()
    diag = api.GetDiagonalInertiaAttr().Get()
    axes = api.GetPrincipalAxesAttr().Get()
    assert mass and com is not None and diag is not None and all(x > 0 for x in diag), prim.GetPath()
    q = (axes.GetReal(), *axes.GetImaginary()) if axes is not None else (1, 0, 0, 0)
    return f'<inertial pos="{fmt(com)}" quat="{fmt(q)}" mass="{mass:.6g}" diaginertia="{fmt(diag)}"/>'


def emit(path, depth):
    pad = "  " * depth
    prim = stage.GetPrimAtPath(path)
    j = joints.get(path)
    rel = pose[path] @ np.linalg.inv(pose[j["parent"]]) if j else pose[path]
    lines.append(f'{pad}<body name="{path.name}" pos="{fmt(rel[3, :3])}" quat="{fmt(quat(rel))}" gravcomp="1">')
    lines.append(f"{pad}  {inertial(prim)}")
    if j:
        _, _, arm = GAINS[j["name"]]
        lines.append(
            f'{pad}  <joint name="{j["name"]}" pos="{fmt(j["pos"])}" axis="{fmt(j["axis"])}" range="{j["lower"]:.6g} {j["upper"]:.6g}" armature="{arm}"/>'
        )
    for name, rgba in files.get(path, []):
        lines.append(f'{pad}  <geom type="mesh" mesh="{name[:-4]}" rgba="{rgba}"/>')
    for child in children.get(path, []):
        emit(child, depth + 1)
    lines.append(f"{pad}</body>")


emit(base, 2)
meshes = "\n".join(f'    <mesh name="{n[:-4]}" file="{n}"/>' for fs in files.values() for n, _ in fs)
acts = "\n".join(
    f'    <position name="{j["name"]}" joint="{j["name"]}" kp="{GAINS[j["name"]][0]:g}" kv="{GAINS[j["name"]][1]:g}" inheritrange="1"/>'
    for j in sorted(joints.values(), key=lambda j: j["name"])
)
xml = f"""<!--
  Comau N-220-27, from Comau's SimReady USD package
  (https://huggingface.co/datasets/Comau/N220-27, revision 23af882), licensed
  CC BY 4.0. Made by src/sim3d/tools/convert_comau.py; do not edit by hand.

  Comau's, read from the USD stage: the seven bodies and their poses, the six
  joints with their frames, axes and limits, each body's mass, centre of mass
  and inertia, and the shape of every link.
  Changed: the link meshes are simplified to {shipped} triangles in all (the
  package has {total}), and its three finishes are drawn as plain colours.
  This project's own: the position actuators and their gains, the joints'
  armature, gravity compensation on every body (an industrial arm's drives
  hold it up), and the contact rule: the links do not collide with one
  another or with the floor, and they do collide with what a scene puts in
  reach (anything whose contype has bit 2), each link as the convex hull of
  its meshes. They make the arm follow a target; they are not Comau's drive
  data, and nothing here says how fast or how strong the real robot is.
-->
<mujoco model="comau_n220_27">
  <compiler angle="radian" meshdir="assets" autolimits="true"/>
  <option integrator="implicitfast"/>
  <default>
    <geom contype="0" conaffinity="2" group="2"/>
    <joint limited="true"/>
  </default>
  <asset>
{meshes}
  </asset>
  <worldbody>
{chr(10).join(lines)}
  </worldbody>
  <actuator>
{acts}
  </actuator>
</mujoco>
"""
with open(os.path.join(OUT, "comau_n220.xml"), "w") as out:
    out.write(xml)
size = sum(os.path.getsize(os.path.join(OUT, "assets", n)) for fs in files.values() for n, _ in fs)
print(f"{len(bodies)} bodies, {len(joints)} joints, {total} -> {shipped} triangles, {size / 1e6:.2f} MB of STL in {sum(len(v) for v in files.values())} files")
for j in sorted(joints.values(), key=lambda j: j["name"]):
    print(j["name"], "range", round(math.degrees(j["lower"]), 2), round(math.degrees(j["upper"]), 2), "axis", fmt(j["axis"]))
