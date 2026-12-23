"""A potted Strelitzia for the desk-break set. Dimensions are in metres."""

from math import cos, pi, sin, tau

import bpy
from mathutils import Quaternion, Vector


def _material(name, color, translucent=False):
    mat = bpy.data.materials.new("Strelitzia · " + name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = 0.45 if translucent else 0.74
    if translucent:
        # Warm light passes through the thin blade when the sun is behind it.
        back = nodes.new("ShaderNodeBsdfTranslucent")
        back.inputs["Color"].default_value = (*[v * 1.65 for v in color], 1)
        mix = nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = 0.23
        links.new(shader.outputs[0], mix.inputs[1])
        links.new(back.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], nodes.get("Material Output").inputs["Surface"])
    return mat


def add_plant(x, y, z, scale=1.0):
    collection = bpy.context.collection
    plant = bpy.data.objects.new("Strelitzia", None)
    collection.objects.link(plant)
    plant.location = x, y, z
    plant.scale = (scale,) * 3
    plant.empty_display_size = 0.08

    def attach(data, mat):
        obj = bpy.data.objects.new(data.name, data)
        collection.objects.link(obj)
        obj.parent = plant
        data.materials.append(mat)

    def surface(name, verts, faces, mat):
        data = bpy.data.meshes.new(name)
        data.from_pydata(verts, [], faces)
        data.update()
        for poly in data.polygons:
            poly.use_smooth = True
        attach(data, mat)

    # Recessed foot, fine fluting and a rolled lip around the pot.
    clay = _material("Oat stoneware", (0.69, 0.49, 0.33))
    soil = _material("Earth", (0.056, 0.031, 0.018))
    profile = [
        (0, 0), (0.121, 0), (0.124, 0.003), (0.124, 0.012),
        (0.136, 0.015), (0.143, 0.021), (0.146, 0.029), (0.148, 0.046),
        (0.165, 0.284), (0.165, 0.301), (0.163, 0.306),
        (0.158, 0.308), (0.151, 0.306), (0.149, 0.3),
        (0.147, 0.265), (0, 0.265),
    ]
    verts, faces = [], []
    segments = 240
    for ring, (radius, height) in enumerate(profile):
        for i in range(segments):
            a = tau * i / segments
            r = radius + (0.0013 * cos(48 * a) if ring in (7, 8) else 0)
            verts.append((r * cos(a), r * sin(a), height))
            if ring:
                j = (ring - 1) * segments + i
                k = (ring - 1) * segments + (i + 1) % segments
                faces.append((j, k, k + segments, j + segments))
    surface("Fluted planter", verts, faces, clay)
    top = [(0.149 * cos(i * tau / 64), 0.149 * sin(i * tau / 64), 0.28) for i in range(64)]
    surface("Potting soil", top, [tuple(range(64))], soil)

    def stalks(name, color):
        data = bpy.data.curves.new(name, "CURVE")
        data.dimensions = "3D"
        data.bevel_depth = 0.01
        data.bevel_resolution = 2
        data.use_fill_caps = True
        attach(data, _material(name, color))
        return data

    def strand(data, points, base, tip):
        spline = data.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for i, point in enumerate(points):
            spline.points[i].co = (*point, 1)
            spline.points[i].radius = base + (tip - base) * i / (len(points) - 1)

    stems = stalks("Petioles", (0.15, 0.24, 0.046))
    ribs = stalks("Midribs", (0.24, 0.37, 0.085))
    leaves = [_material("Leaf " + str(i), color, True) for i, color in enumerate([
        (0.042, 0.145, 0.052), (0.114, 0.265, 0.053), (0.065, 0.197, 0.063),
        (0.193, 0.345, 0.074), (0.035, 0.106, 0.034),
    ])]
    # Blade base and tip, arch, half-width, roll in radians and leaf colour.
    poses = [
        ((-0.04, 0.05, 1.01), (-0.15, 0.08, 1.46), 0.018, 0.094, -0.41, 1),
        ((0.08, 0.09, 0.95), (0.32, 0.16, 1.32), 0.042, 0.110, 0.88, 2),
        ((-0.17, 0.06, 0.85), (-0.45, 0.16, 1.12), 0.068, 0.112, 0.40, 0),
        ((0.18, 0.01, 0.79), (0.48, 0.08, 0.94), 0.083, 0.101, -0.58, 1),
        ((-0.14, -0.03, 0.67), (-0.46, -0.14, 0.73), 0.101, 0.096, -0.82, 2),
        ((0.02, -0.06, 0.80), (0.11, -0.20, 1.17), 0.030, 0.087, -0.24, 3),
        ((0.12, -0.08, 0.60), (0.39, -0.20, 0.62), 0.095, 0.098, 0.73, 0),
        ((-0.03, -0.11, 0.56), (-0.16, -0.31, 0.77), 0.067, 0.086, 0.13, 1),
        ((-0.09, 0.11, 0.55), (-0.33, 0.30, 0.51), 0.124, 0.083, 0.86, 4),
        ((0.03, -0.10, 0.49), (0.18, -0.30, 0.42), 0.109, 0.084, -0.21, 2),
    ]
    for index, (base, tip, arch, width, roll, shade) in enumerate(poses):
        base, tip = Vector(base), Vector(tip)
        root = Vector((base.x * 0.25, base.y * 0.29, 0.27))
        bend = Vector((0, 0, 4 * arch))
        control = base - (tip - base + bend).normalized() * (base.z - root.z) * 0.32
        strand(stems, [(1-t)**2 * root + 2*t*(1-t) * control + t*t * base
                       for t in (k / 20 for k in range(21))], 1.11, 0.47)
        verts, faces, spine = [], [], []
        rows, steps = 128, 20
        for row in range(rows + 1):
            t = row / rows
            center = base.lerp(tip, t) + bend * t * (1-t)
            tangent = (tip - base + bend * (1 - 2*t)).normalized()
            side = Vector((0, -1, 0)).cross(tangent).normalized()
            side.rotate(Quaternion(tangent, roll + 0.52 * (t - 0.5)))
            normal = tangent.cross(side)
            spread = width * max(0.002, sin(pi*t))**0.74 * (1.1 - 0.23*t)
            spine.append(center)
            for col in range(steps + 1):
                u = 2 * col / steps - 1
                wave = sin(t * 28 + index + 2*u) * 0.056
                fold = 0.27 * abs(u) - (0.19 + wave) * u*u
                # Ribs grow outwards from the midrib, interrupted by split edges.
                groove = .009*sin(188*t - abs(u)*13 + 3*sin(11*t + index))*abs(u)
                crest = sin(t*28+7*index+(1 if u>0 else -1))
                u *= 1 - .17*max(0, crest)**160 * abs(u)**5
                verts.append(center + spread * (u * side + (fold + groove) * normal))
                if col and row:
                    j = len(verts) - steps - 3
                    faces.append((j, j+steps+1, j+steps+2, j+1))
        surface("Bird of paradise blade", verts, faces, leaves[shade])
        strand(ribs, spine, 0.37, 0.014)
    return plant
