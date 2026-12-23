"""Read CMU's ASF skeletons and 120 Hz AMC motion samples for the asset build."""

import math
from dataclasses import dataclass

from mathutils import Quaternion, Vector


AXES = {
    "x": Vector((1, 0, 0)),
    "y": Vector((0, 1, 0)),
    "z": Vector((0, 0, 1)),
}
def rotation(axes, angles):
    result = Quaternion()
    for axis, degrees in zip(axes, angles):
        result = Quaternion(AXES[axis], math.radians(degrees)) @ result
    return result


@dataclass
class Segment:
    offset: Vector
    basis: Quaternion
    inverse_basis: Quaternion
    axes: tuple


def read_skeleton(path):
    segments = {}
    hierarchy = []
    section = None
    for line in path.read_text(encoding="ascii").splitlines():
        fields = line.split()
        if not fields or fields[0].startswith("#"):
            continue
        if fields[0].startswith(":"):
            section = fields[0]
            continue
        key, *values = fields
        if section == ":bonedata":
            if key == "begin":
                segment = {}
            elif key == "end":
                offset = Vector(map(float, segment["direction"])) * float(segment["length"][0])
                basis = rotation(segment["axis"][-1].lower(), map(float, segment["axis"][:3]))
                segments[segment["name"][0]] = Segment(
                    offset, basis, basis.inverted(), tuple(axis[-1] for axis in segment.get("dof", ())),
                )
            else:
                segment[key] = values
        elif section == ":hierarchy" and key not in {"begin", "end"}:
            hierarchy.extend((key, child) for child in values)
    return segments, hierarchy


def read_frames(path):
    frames = []
    for line in path.read_text(encoding="ascii").splitlines():
        fields = line.split()
        if not fields or fields[0].startswith(("#", ":")):
            continue
        name, *values = fields
        if name.isdecimal():
            frames.append({})
        else:
            frames[-1][name] = tuple(map(float, values))
    return frames


def read_motion(folder, trial):
    subject = trial.split("_")[0]
    segments, hierarchy = read_skeleton(folder / f"{subject}.asf")
    frames = []
    for channels in read_frames(folder / f"{trial}.amc"):
        root = channels["root"]
        ends = {"root": Vector(root[:3])}
        rotations = {"root": rotation("xyz", root[3:])}
        for parent, name in hierarchy:
            segment = segments[name]
            local = rotation(segment.axes, channels.get(name, ()))
            world = rotations[parent] @ segment.basis @ local @ segment.inverse_basis
            rotations[name] = world
            ends[name] = ends[parent] + world @ segment.offset
        frames.append({name: Vector((point.x, -point.z, point.y)) for name, point in ends.items()})
    return frames
