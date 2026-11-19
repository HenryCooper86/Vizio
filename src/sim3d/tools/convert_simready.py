"""Makes the 3D view's SimReady robots (rulings R168) from their makers' USD packages.

  python convert_simready.py <robot> <package dir> <out dir> [epsilon]

<robot> is one of the keys of ROBOTS below. Each package is downloaded at the
revision named there (https://huggingface.co/datasets/<repo>/tree/<revision>).
Writes, beside the other models in src/sim3d:

  model-<dir>/<name>.xml        the robot: bodies, revolute joints, position actuators
  model-<dir>/assets/*.stl      each link's visual mesh, one file per colour, simplified

Read from the USD stage, never typed in: every body and its mass, centre of
mass and inertia; every revolute joint, its frames, axis and limits; the
joint order (the Isaac robot schema's list, which is the bus-ID order); each
joint's home angle (its drive's authored target); the drive's stiffness,
damping and torque limit; the joint's armature and friction where authored;
each mesh and the colour its material sets (UsdPreviewSurface diffuseColor,
followed through the material's interface).

This project's own, said in each XML's header: the meshes are simplified
within an error bound (`epsilon`, a squared distance in m²: about 1 mm on
the arms, about 8 mm on the 959,000-triangle Asimov 1); gravity compensation on every body (a robot's own
controller holds it up; the view shows where the servos put it); the contact
rule (links collide only with what a scene puts in reach, never with each
other or the floor); and, for a package whose drives are torque-only (the
Asimov 1's stiffness and damping are 0), position gains made from the joint's
authored equivalent inertia: critically damped at FOLLOW_HZ, the authored
torque limit kept.

UsdPhysics angular drive gains are per degree (N·m/deg, N·m·s/deg); MuJoCo's
are per radian, so each is multiplied by 180/π.

Needs usd-core, numpy and pyfqmr; none of them is a dependency of the site.
"""

import math
import os
import struct
import sys

import numpy as np
import pyfqmr
from pxr import Gf, Usd, UsdGeom, UsdPhysics, UsdShade

KEEP_WHOLE = 1000  # a part of at most this many triangles is not simplified (this project's)
FOLLOW_HZ = 4.0  # torque-only drives: the natural frequency the made-up gains follow at (this project's)
PER_RAD = 180.0 / math.pi

ROBOTS = {
    "asimov-1": dict(
        repo="Menlo/asimov-1-simready-usd", revision="091c4726c8b8bf8899683e31cc241c296754aa26", licence="CC BY 4.0",
        title="Asimov 1 by Menlo Research", usd="asimov_1/simready_usd/asimov_1.usd", variants={"Physics": "PhysX"},
        dir="model-asimov", name="asimov_1", epsilon=6e-5, gains="inertia", held=True,
    ),
    "franka-fr3": dict(
        repo="frankarobotics/simready-assets", revision="62be7165d9c893130d35acc023ab8e7297622051", licence="CC BY 4.0",
        title="FR3 v2.1 by Franka Robotics GmbH", usd="fr3v2_1/simready_usd/fr3v2_1.usda", variants={"ControlMode": "position", "PhysX": "Enabled"},
        dir="model-fr3", name="fr3v2_1", epsilon=1e-6, gains="drive", held=False,
    ),
    "fanuc-crx10ia": dict(
        repo="FANUC-CORPORATION/SimReady-Assets", revision="cedea1f1a598d1da8745635ee9d5ac291b89df64", licence="Apache-2.0",
        title="CRX-10iA by FANUC", usd="crx10ia/simready_usd/crx10ia.usd", variants={"PhysX": "Enabled"},
        dir="model-crx10ia", name="crx10ia", epsilon=1e-6, gains="drive", held=False,
    ),
    # DEEP Robotics' quadrupeds (R172), all from one dataset. A CC BY 4.0 submission; each package keeps its
    # source's BSD 3-Clause notice (SOURCE_LICENSE.txt, Copyright (c) 2024, DeepRoboticsLab), which ships beside the model.
    "deep-lite3": dict(
        repo="deeproboticslab/simready-assets", revision="f2eb1409e132797a927726a9ab614eff9b9a9830", licence="CC BY 4.0",
        title="Lite3 by DEEP Robotics", usd="Lite3/simready_usd/Lite3.usd", variants={"Physics": "PhysX"},
        dir="model-lite3", name="lite3", epsilon=6e-5, drop=0.008, gains="drive", held=True,
    ),
    "deep-x30": dict(
        repo="deeproboticslab/simready-assets", revision="f2eb1409e132797a927726a9ab614eff9b9a9830", licence="CC BY 4.0",
        title="X30 by DEEP Robotics", usd="X30/simready_usd/X30.usd", variants={"Physics": "physx"},
        dir="model-x30", name="x30", epsilon=6e-5, drop=0.012, gains="drive", held=True,
    ),
    "deep-m20": dict(
        repo="deeproboticslab/simready-assets", revision="f2eb1409e132797a927726a9ab614eff9b9a9830", licence="CC BY 4.0",
        title="M20 by DEEP Robotics", usd="M20/simready_usd/M20.usd", variants={"Physics": "physx"},
        dir="model-m20", name="m20", epsilon=1e-6, gains="drive", held=True,
    ),
    # More arms (R172).
    "franka-fr3-duo": dict(
        repo="frankarobotics/simready-assets", revision="3d74c388b5d3dd5581ed4f4ff6f77fd8a4558bcf", licence="CC BY 4.0",
        title="FR3 Duo by Franka Robotics GmbH", usd="fr3_duo/simready_usd/fr3_duo.usda", variants={"ControlMode": "position", "PhysX": "Enabled"},
        dir="model-fr3duo", name="fr3_duo", epsilon=4e-6, gains="drive", held=False, raised=1.0,
    ),
    "fanuc-crx5ia": dict(
        repo="FANUC-CORPORATION/SimReady-Assets", revision="cedea1f1a598d1da8745635ee9d5ac291b89df64", licence="Apache-2.0",
        title="CRX-5iA by FANUC", usd="crx5ia/simready_usd/crx5ia.usd", variants={"PhysX": "Enabled"},
        dir="model-crx5ia", name="crx5ia", epsilon=1e-6, gains="drive", held=False,
    ),
    "fanuc-crx20ial": dict(
        repo="FANUC-CORPORATION/SimReady-Assets", revision="cedea1f1a598d1da8745635ee9d5ac291b89df64", licence="Apache-2.0",
        title="CRX-20iA/L by FANUC", usd="crx20ia_l/simready_usd/crx20ia_l.usd", variants={"PhysX": "Enabled"},
        dir="model-crx20ial", name="crx20ia_l", epsilon=1e-6, gains="drive", held=False,
    ),
    # AgiBot's G2 with the omnipicker gripper: a two-armed upper body on a wheeled base. Its body, head, arm and
    # gripper drives are joints here (24); the base's steering and wheel joints and the grippers' passive
    # linkage joints (no position drive of their own) are welded at their zero (`weld`, `weld_passive`).
    "agibot-g2": dict(
        repo="agibot-assets/simready-assets", revision="b0628c2800bb1d64559489d6b2b8643b0d502fcc", licence="Apache-2.0",
        title="G2 (omnipicker) by AgiBot", usd="g2_omnipicker/simready_usd/g2_omnipicker.usda", variants={"Physics": "physx"},
        dir="model-g2", name="g2_omnipicker", epsilon=2e-6, gains="drive", held=False, weld="chassis", weld_passive=True, balance=True,
    ),
    "comau-s18": dict(
        repo="Comau/S18-17", revision="248209fbe5d1bb891026f5afa55241fb472ac3e1", licence="CC BY 4.0",
        title="S18 1.7 by Comau", usd="S18-17/simready_usd/S18-17.usda", variants={"Physics": "physics"},
        dir="model-s18", name="comau_s18", epsilon=1e-6, gains="drive", held=False,
    ),
}

KEY, SRC, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
R = dict(ROBOTS[KEY])
if len(sys.argv) > 4:
    R["epsilon"] = float(sys.argv[4])  # a simplification error other than the robot's own
stage = Usd.Stage.Open(os.path.join(SRC, R["usd"]))
assert UsdGeom.GetStageUpAxis(stage) == "Z" and abs(UsdGeom.GetStageMetersPerUnit(stage) - 1) < 1e-9
root = stage.GetDefaultPrim()
for vs, choice in R["variants"].items():
    assert choice in root.GetVariantSets().GetVariantSet(vs).GetVariantNames(), (vs, choice)
    root.GetVariantSets().GetVariantSet(vs).SetVariantSelection(choice)
T = Usd.TimeCode.Default()
ALL = lambda p: Usd.PrimRange(p, Usd.TraverseInstanceProxies())


def world(prim):
    return np.array(UsdGeom.Xformable(prim).ComputeLocalToWorldTransform(T))  # row vectors: p_world = p_local @ M


def rigid(m):
    """The matrix without scale or shear: a robot's bodies are rigid."""
    u, _, vt = np.linalg.svd(m[:3, :3])
    out = np.eye(4)
    out[:3, :3] = u @ vt
    out[3, :3] = m[3, :3]
    return out


def frame(pos, rot):
    """A row-vector transform (Gf's convention: p_out = p_in @ M) from a position and a quaternion."""
    q = Gf.Quatd(float(rot.GetReal()), Gf.Vec3d(*[float(x) for x in rot.GetImaginary()]))
    m = np.array(Gf.Matrix4d().SetRotate(q))
    m[3, :3] = pos
    return m


def quat(m):
    q = Gf.Matrix4d(*[float(x) for x in m.flatten()]).ExtractRotationQuat()
    return (q.GetReal(), *q.GetImaginary())


fmt = lambda xs: " ".join(f"{0.0 if abs(x) < 5e-7 else x:.6g}" for x in xs)

bodies = [p for p in ALL(root) if p.HasAPI(UsdPhysics.RigidBodyAPI)]
paths = {b.GetPath() for b in bodies}
pose = {b.GetPath(): rigid(world(b)) for b in bodies}

# ---- joints: the revolute ones, with what their drives author
WELDED = []  # the names of revolute joints fixed at their zero
joints = {}  # child body path -> joint
fixed = {}  # child body path -> (parent, the child's frame in the parent's): a body welded to another (a quadruped's foot)
for p in ALL(root):
    if p.IsA(UsdPhysics.FixedJoint):
        j = UsdPhysics.Joint(p)
        t0s, t1s = j.GetBody0Rel().GetTargets(), j.GetBody1Rel().GetTargets()
        # A fixed joint with one body pins the base to the world: the base is held anyway.
        if len(t0s) == 1 and len(t1s) == 1 and t0s[0] in paths and t1s[0] in paths:
            f0 = frame(j.GetLocalPos0Attr().Get(), j.GetLocalRot0Attr().Get())
            f1 = frame(j.GetLocalPos1Attr().Get(), j.GetLocalRot1Attr().Get())
            fixed[t1s[0]] = (t0s[0], np.linalg.inv(f1) @ f0)
        continue
    if not p.IsA(UsdPhysics.RevoluteJoint):
        continue
    j, r = UsdPhysics.Joint(p), UsdPhysics.RevoluteJoint(p)
    parent, child = j.GetBody0Rel().GetTargets()[0], j.GetBody1Rel().GetTargets()[0]
    assert parent in paths and child in paths, p.GetPath()
    # A joint this robot's entry welds (a mobile base's wheels), or one with no position drive of its
    # own where the entry says so (a gripper's passive linkage): fixed at its zero.
    passive = not (p.GetAttribute("drive:angular:physics:stiffness").Get() or 0) > 0
    if (R.get("weld") and R["weld"] in p.GetName()) or (R.get("weld_passive") and passive):
        f0 = frame(j.GetLocalPos0Attr().Get(), j.GetLocalRot0Attr().Get())
        f1 = frame(j.GetLocalPos1Attr().Get(), j.GetLocalRot1Attr().Get())
        fixed[child] = (parent, np.linalg.inv(f1) @ f0)
        WELDED.append(p.GetName())
        continue
    unit = {"X": (1, 0, 0), "Y": (0, 1, 0), "Z": (0, 0, 1)}[r.GetAxisAttr().Get()]
    t0 = frame(j.GetLocalPos0Attr().Get(), j.GetLocalRot0Attr().Get())  # the joint frame in the parent's
    t1 = frame(j.GetLocalPos1Attr().Get(), j.GetLocalRot1Attr().Get())  # and in the child's
    get = lambda name: p.GetAttribute(name).Get()
    joints[child] = dict(
        name=p.GetName(),
        parent=parent,
        # The child's frame in the parent's at the joint's zero, where the two joint frames are one:
        # p_parent = p_joint @ t0 and p_child = p_joint @ t1, so p_parent = p_child @ inv(t1) @ t0.
        rel=np.linalg.inv(t1) @ t0,
        pos=np.array(j.GetLocalPos1Attr().Get()),
        pos0=np.array(j.GetLocalPos0Attr().Get()),
        axis=np.array(unit, dtype=float) @ t1[:3, :3],
        # A wheel's joint has no limits (±inf): it turns freely, and its target is kept within one turn.
        free=not math.isfinite(r.GetLowerLimitAttr().Get()) or not math.isfinite(r.GetUpperLimitAttr().Get()),
        lower=math.radians(r.GetLowerLimitAttr().Get()) if math.isfinite(r.GetLowerLimitAttr().Get()) else -math.pi,
        upper=math.radians(r.GetUpperLimitAttr().Get()) if math.isfinite(r.GetUpperLimitAttr().Get()) else math.pi,
        child=child,
        home=math.radians(get("drive:angular:physics:targetPosition") or 0.0),
        stiffness=get("drive:angular:physics:stiffness") or 0.0,
        damping=get("drive:angular:physics:damping") or 0.0,
        max_force=get("drive:angular:physics:maxForce"),
        armature=get("physxJoint:armature") or 0.0,
        friction=get("physxJoint:jointFriction") or 0.0,
        inertia=get("physics:JointEquivalentInertia"),
    )

# The bus-ID order: the robot schema's joint list, revolute joints only.
order = None
for p in ALL(root):
    rel = p.GetRelationship("isaac:physics:robotJoints")
    if rel and rel.GetTargets():
        order = [t.name for t in rel.GetTargets()]
        break
by_name = {j["name"]: j for j in joints.values()}
order = [n for n in (order or sorted(by_name)) if n in by_name]
assert sorted(order) == sorted(by_name), (order, sorted(by_name))

# Check the stage against the joints: each joint's origin is one point seen from its parent and its
# child, and the child is turned from its zero pose only about the joint's axis (the stage may draw a
# joint turned: the FR3 is drawn at its home pose). The angle the stage draws each joint at is printed.
stage_angle = {}
for child, j in joints.items():
    o0 = np.append(j["pos0"], 1) @ pose[j["parent"]]
    o1 = np.append(j["pos"], 1) @ pose[child]
    assert np.allclose(o0, o1, atol=2e-3), (j["name"], o0, o1)
    at_zero = j["rel"] @ pose[j["parent"]]
    # pose = turn @ at_zero (row vectors): the turn acts in the child's own frame, about the joint's axis there.
    turn = pose[child][:3, :3] @ np.linalg.inv(at_zero[:3, :3])
    axis_w = j["axis"]
    rot = Gf.Matrix4d(*[float(x) for x in np.pad(turn, ((0, 1), (0, 1))).flatten()])
    rot.SetRow(3, Gf.Vec4d(0, 0, 0, 1))
    r = rot.ExtractRotation()
    # Gf gives the angle in degrees.
    angle = 0.0 if r.GetAngle() < 1e-6 else math.radians(r.GetAngle()) * float(np.sign(np.dot(np.array(r.GetAxis()), axis_w)))
    angle = math.atan2(math.sin(angle), math.cos(angle))
    assert r.GetAngle() < 0.05 or abs(abs(np.dot(np.array(r.GetAxis()), axis_w)) - 1) < 2e-3, (j["name"], r.GetAxis(), axis_w)
    stage_angle[j["name"]] = angle

# ---- gains

def gains(j):
    if R["gains"] == "drive" and j["stiffness"] > 0:
        return j["stiffness"] * PER_RAD, j["damping"] * PER_RAD
    # No authored position gain (a torque-only drive, or a wheel's velocity drive): this project's own,
    # critically damped at FOLLOW_HZ on the joint's authored equivalent inertia, or, where the package
    # gives none, on the turned body's largest authored moment of inertia.
    inertia = j["inertia"]
    if not inertia or inertia <= 0:
        inertia = max(UsdPhysics.MassAPI(stage.GetPrimAtPath(j["child"])).GetDiagonalInertiaAttr().Get())
    assert inertia and inertia > 0, (j["name"], "no authored inertia")
    w = 2 * math.pi * FOLLOW_HZ
    return inertia * w * w, 2 * inertia * w


OWN_GAINS = [j["name"] for j in joints.values() if not (R["gains"] == "drive" and j["stiffness"] > 0)]


# ---- meshes: each link's visual meshes in the link's frame, grouped by colour

def colour_of(prim):
    mat, _ = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()
    if not mat:
        return None
    for sh in Usd.PrimRange(mat.GetPrim()):
        s = UsdShade.Shader(sh)
        if not s or s.GetIdAttr().Get() != "UsdPreviewSurface":
            continue
        inp = s.GetInput("diffuseColor")
        if not inp:
            continue
        if inp.HasConnectedSource():
            src, name, _ = inp.GetConnectedSource()
            sp = src.GetPrim()
            v = UsdShade.Material(sp).GetInput(name).Get() if sp.IsA(UsdShade.Material) else UsdShade.Shader(sp).GetInput(name).Get() if UsdShade.Shader(sp).GetInput(name) else None
        else:
            v = inp.Get()
        if v is not None:
            return tuple(float(x) for x in v)
    # No preview shader in reach: the material's own interface colour (the X30's materials give only that).
    own = UsdShade.Material(mat.GetPrim()).GetInput("diffuseColor")
    v = own.Get() if own else None
    return tuple(float(x) for x in v) if v is not None else None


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


def owner(prim):
    """The rigid body a mesh moves with: its nearest ancestor that is one."""
    p = prim
    while p and p.GetPath() not in paths:
        p = p.GetParent()
    return p.GetPath() if p else None


GREY = (0.6, 0.6, 0.6)
parts = {}  # (body, colour) -> [(vertices, faces)]
unbound = 0
for prim in ALL(root):
    if prim.GetTypeName() != "Mesh" or "collision" in str(prim.GetPath()).lower() or UsdGeom.Imageable(prim).ComputeVisibility(T) == "invisible":
        continue
    if UsdGeom.Imageable(prim).ComputePurpose() in ("guide", "proxy"):
        continue
    body = owner(prim)
    if body is None:
        continue
    mesh = UsdGeom.Mesh(prim)
    pts, faces, face_of = triangles(mesh)
    if not len(faces):
        continue
    to_body = world(prim) @ np.linalg.inv(pose[body])
    pts = (np.c_[pts, np.ones(len(pts))] @ to_body)[:, :3]
    base = colour_of(prim)
    groups = [(colour_of(s.GetPrim()) or base, np.isin(face_of, np.array(s.GetIndicesAttr().Get()))) for s in UsdGeom.Subset.GetAllGeomSubsets(mesh)]
    covered = np.zeros(len(faces), bool)
    for _, m in groups:
        covered |= m
    if (~covered).any():
        groups.append((base, ~covered))
    for col, m in groups:
        if col is None:
            unbound += int(m.sum())
            col = GREY
        key = (body, tuple(round(c, 2) for c in col))
        f = faces[m]
        used, inv = np.unique(f, return_inverse=True)
        parts.setdefault(key, []).append((pts[used], inv.reshape(-1, 3)))

total = sum(len(f) for vs in parts.values() for _, f in vs)
assert total, "no visual meshes"
os.makedirs(os.path.join(OUT, "assets"), exist_ok=True)
HEADER = f"{R['title']}, {R['licence']}, simplified for Vizio".encode()[:80].ljust(80, b" ")


def write_stl(path, v, f):
    tri = v[f]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    length = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.divide(n, length, out=np.zeros_like(n), where=length > 0)
    with open(path, "wb") as out:
        out.write(HEADER)
        out.write(struct.pack("<I", len(f)))
        for i in range(len(f)):
            out.write(struct.pack("<12fH", *n[i], *tri[i].flatten(), 0))


def weld(vertices, faces, tol=1e-6):
    """One vertex for each point: CAD exports repeat a vertex per triangle, which edge collapse can't merge across."""
    keys = np.round(vertices / tol).astype(np.int64)
    _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    f = inverse.reshape(-1)[faces]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return vertices[first], f


def drop_small(vertices, faces, least):
    """Leave out loose pieces (connected components) smaller than `least` metres across: screws and
    clips a 1,000,000-triangle CAD model is full of, which no error bound can thin."""
    label = np.arange(len(vertices))
    while True:
        low = label[faces].min(axis=1)
        new = label.copy()
        for k in range(3):
            np.minimum.at(new, faces[:, k], low)
        new = new[new]  # jump to the label's own label
        if np.array_equal(new, label):
            break
        label = new
    used = np.unique(faces)
    lo = np.full((len(vertices), 3), np.inf)
    hi = np.full((len(vertices), 3), -np.inf)
    np.minimum.at(lo, label[used], vertices[used])
    np.maximum.at(hi, label[used], vertices[used])
    size = np.linalg.norm(hi - lo, axis=1)
    keep = size[label[faces[:, 0]]] >= least
    return faces[keep] if keep.any() else faces


def simplify(vertices, faces, epsilon):
    """Error-bounded edge collapse, the vertices welded first: a vertex goes only while the surface moves
    less than about sqrt(epsilon) metres, so a smooth shell keeps its shape and fine detail goes first.
    Neither a triangle target nor vertex clustering: both crushed a CAD link's thin shell into shards (R168)."""
    vertices, faces = weld(np.asarray(vertices, dtype=np.float64), np.asarray(faces))
    if R.get("drop"):
        faces = drop_small(vertices, faces, R["drop"])
    s = pyfqmr.Simplify()
    s.setMesh(vertices, faces)
    s.simplify_mesh_lossless(verbose=False, epsilon=epsilon, max_iterations=100)
    v, f, _ = s.getMesh()
    return np.asarray(v), np.asarray(f)


files = {}  # body -> [(mesh name, rgba)]
shipped, counter = 0, {}
for (body, col), pieces in parts.items():
    v = np.concatenate([p[0] for p in pieces])
    offsets = np.cumsum([0] + [len(p[0]) for p in pieces[:-1]])
    f = np.concatenate([p[1] + o for p, o in zip(pieces, offsets)])
    before = len(f)
    # A small part (a printed label: the FR3's axis numbers, arrows and marks) is kept as it is, only welded:
    # it gives the error bound little to keep, so simplifying can delete it whole, and it costs little.
    pts_used = v[np.unique(f)]
    is_flat = np.linalg.svd(pts_used - pts_used.mean(axis=0), compute_uv=False)[-1] < 1e-5 * max(1, len(pts_used)) ** 0.5
    keep = is_flat or len(f) <= KEEP_WHOLE
    v, f = weld(np.asarray(v, dtype=np.float64), np.asarray(f)) if keep else simplify(v, f, R["epsilon"])
    if os.environ.get("VIZIO_PARTS"):
        print(f"  part {body.name} {col} {before} -> {len(f)}")
    if not len(f):
        continue
    n = counter[body.name] = counter.get(body.name, 0) + 1
    name = f"{body.name}_{n}"
    v = np.asarray(v, dtype=np.float32)
    write_stl(os.path.join(OUT, "assets", f"{name}.stl"), v, np.asarray(f))
    # A flat part (a printed label: the FR3's axis numbers) has no convex hull, so it never collides: drawn only.
    used = v[np.unique(np.asarray(f))].astype(np.float64)
    flat = np.linalg.svd(used - used.mean(axis=0), compute_uv=False)[-1] < 1e-5 * max(1, len(used)) ** 0.5
    files.setdefault(body, []).append((name, f"{col[0]:.3g} {col[1]:.3g} {col[2]:.3g} 1", bool(flat)))
    shipped += len(f)

# ---- the MJCF

children = {}
for child, j in joints.items():
    children.setdefault(j["parent"], []).append(child)
for child, (parent, _) in fixed.items():
    children.setdefault(parent, []).append(child)
bases = [b.GetPath() for b in bodies if b.GetPath() not in joints and b.GetPath() not in fixed]
assert len(bases) == 1, bases
base = bases[0]


def inertial(prim):
    api = UsdPhysics.MassAPI(prim)
    mass, com, diag, axes = api.GetMassAttr().Get(), api.GetCenterOfMassAttr().Get(), api.GetDiagonalInertiaAttr().Get(), api.GetPrincipalAxesAttr().Get()
    ok = com is not None and diag is not None and all(math.isfinite(x) for x in com) and all(x > 0 for x in diag)
    if not ok and prim.GetPath() in fixed and mass and mass > 0:
        # A welded body whose package gives a mass but no centre or inertia (the Lite3's 20 g feet): a point mass at its origin.
        return f'<inertial pos="0 0 0" mass="{mass:.6g}" diaginertia="1e-8 1e-8 1e-8"/>'
    assert mass and mass > 0 and ok, (prim.GetPath(), mass, com, diag)
    q = (axes.GetReal(), *axes.GetImaginary()) if axes is not None else (1, 0, 0, 0)
    return f'<inertial pos="{fmt(com)}" quat="{fmt(q)}" mass="{mass:.6g}" diaginertia="{fmt(diag)}"/>'


lift = 0.0
if R["held"]:
    # Held on a stand with the feet just clear of the floor: the lowest point of the drawn robot, 5 cm up.
    zs = []
    for (body, _), pieces in parts.items():
        for v, _f in pieces:
            zs.append((np.c_[v, np.ones(len(v))] @ pose[body])[:, 2].min())
    lift = 0.05 - min(zs)

if R.get("raised"):
    # A unit made to be mounted on something (the FR3 Duo's mounting point is its origin): raised on a drawn stand.
    lift = R["raised"]

lines = []


def emit(path, depth):
    pad = "  " * depth
    prim = stage.GetPrimAtPath(path)
    j = joints.get(path)
    if j:
        rel = j["rel"]
    elif path in fixed:
        rel = fixed[path][1]
    else:
        rel = pose[path].copy()
        rel[3, 2] += lift
    lines.append(f'{pad}<body name="{path.name}" pos="{fmt(rel[3, :3])}" quat="{fmt(quat(rel))}" gravcomp="1">')
    lines.append(f"{pad}  {inertial(prim)}")
    if j:
        extra = (f' armature="{j["armature"]:.6g}"' if j["armature"] else "") + (f' frictionloss="{j["friction"]:.6g}"' if j["friction"] else "")
        limits = 'limited="false"' if j["free"] else f'range="{j["lower"]:.6g} {j["upper"]:.6g}"'
        lines.append(f'{pad}  <joint name="{j["name"]}" pos="{fmt(j["pos"])}" axis="{fmt(j["axis"])}" {limits}{extra}/>')
    for name, rgba, flat in files.get(path, []):
        drawn = ' contype="0" conaffinity="0"' if flat else ""
        lines.append(f'{pad}  <geom type="mesh" mesh="{name}" rgba="{rgba}"{drawn}/>')
    for child in children.get(path, []):
        emit(child, depth + 1)
    lines.append(f"{pad}</body>")


emit(base, 2)
# A flat mesh has no volume: MuJoCo takes it as a shell (the bodies' inertias are the USD's, never the meshes').
SHELL = ' inertia="shell"'
mesh_lines = "\n".join(f'    <mesh name="{n}" file="{n}.stl"{SHELL if fl else ""}/>' for fs in files.values() for n, _, fl in fs)
acts = []
for name in order:
    j = by_name[name]
    kp, kv = gains(j)
    force = f' forcerange="{-j["max_force"]:.6g} {j["max_force"]:.6g}"' if j["max_force"] else ""
    span = f'ctrlrange="{j["lower"]:.6g} {j["upper"]:.6g}"' if j["free"] else 'inheritrange="1"'
    acts.append(f'    <position name="{name}" joint="{name}" kp="{kp:.6g}" kv="{kv:.6g}"{force} {span}/>')
homes = " ".join(f"{by_name[n]['home']:.6g}" for n in order)
gain_note = (
    "the drives' authored stiffness and damping, per degree in USD, made per radian (× 180/π)"
    + (f"; {', '.join(OWN_GAINS)} have no authored position gain (velocity drives), so theirs are this project's, critically damped at {FOLLOW_HZ:g} Hz on the turned body's authored inertia" if OWN_GAINS else "")
    if R["gains"] == "drive"
    else f"none: the package's drives are torque-only (stiffness and damping 0), so each joint's position gains are this project's: critically damped at {FOLLOW_HZ:g} Hz on the joint's authored equivalent inertia"
)
xml = f"""<!--
  {R['title']}, from its SimReady USD package
  (https://huggingface.co/datasets/{R['repo']}, revision {R['revision'][:7]}),
  licensed {R['licence']}. Made by src/sim3d/tools/convert_simready.py; do not edit by hand.

  Read from the USD stage: the {len(bodies)} bodies, their frames at every joint's zero,
  masses, centres of mass and inertias; the {len(joints)} revolute joints with their
  axes and limits, in the robot schema's order (bus ID n drives the nth); each
  joint's home angle (its drive's target) in the keyframe; each drive's torque
  limit{', armature and friction' if any(j['armature'] or j['friction'] for j in joints.values()) else ''}; every visual mesh and its material's colour.
  Position gains: {gain_note}.
  {('Welded at their zero (not joints here): ' + ', '.join(WELDED) + '.') if WELDED else ''}
  {"One body's authored inertia breaks the triangle inequality (A + B >= C), which MuJoCo refuses: its compiler's balanceinertia corrects it." if R.get("balance") else ''}
  Changed: the meshes are simplified to {shipped} triangles in all (the package
  has {total}), one file per link and colour.{' The robot is held on a stand: its base has no free joint and is lifted ' + f'{lift:.3f}' + ' m.' if R['held'] else ''}{' Its mounting point is raised ' + f'{lift:.2f}' + ' m, onto a stand the scene draws.' if R.get('raised') else ''}
  This project's own: gravity compensation on every body (a robot's own
  controller holds it up), and the contact rule: the links do not collide with
  one another or with the floor, only with what a scene puts in reach
  (anything whose contype has bit 2).
-->
<mujoco model="{R['name']}">
  <compiler angle="radian" meshdir="assets" autolimits="true"{' balanceinertia="true"' if R.get("balance") else ''}/>
  <option integrator="implicitfast"/>
  <default>
    <geom contype="0" conaffinity="2" group="2"/>
    <joint limited="true"/>
  </default>
  <asset>
{mesh_lines}
  </asset>
  <worldbody>
{chr(10).join(lines)}
  </worldbody>
  <actuator>
{chr(10).join(acts)}
  </actuator>
  <keyframe>
    <key name="home" qpos="{homes}" ctrl="{homes}"/>
  </keyframe>
</mujoco>
"""
with open(os.path.join(OUT, f"{R['name']}.xml"), "w") as out:
    out.write(xml)
size = sum(os.path.getsize(os.path.join(OUT, "assets", f"{n}.stl")) for fs in files.values() for n, _, _ in fs)
print(f"{KEY}: flat (drawn only): {sum(1 for fs in files.values() for *_, fl in fs if fl)}; {len(bodies)} bodies, {len(joints)} joints, {total} -> {shipped} triangles, {size / 1e6:.2f} MB in {sum(len(v) for v in files.values())} files, unbound triangles {unbound}, lift {lift:.3f}")
for i, name in enumerate(order, 1):
    j = by_name[name]
    kp, kv = gains(j)
    print(f"  {i:2d} {name:28s} range {math.degrees(j['lower']):8.2f} {math.degrees(j['upper']):8.2f}  home {math.degrees(j['home']):7.2f}  stage {math.degrees(stage_angle[name]):7.2f}  kp {kp:9.4g} kv {kv:8.4g} maxF {j['max_force']}")
