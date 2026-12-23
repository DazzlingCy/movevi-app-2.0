"""Model and paint the running kit for the approved MOVEVI characters."""

import bmesh
import bpy
import numpy as np
from mathutils import Vector


def smoothstep(start, end, value):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def sculpt_face(body, targets, folder, female):
    details = [
        ("head/head-scale-vert-incr", .23),
        ("head/head-scale-horiz-incr", .20 if female else .15),
        ("eyes/l-eye-scale-incr", .29 if female else .21),
        ("eyes/r-eye-scale-incr", .29 if female else .21),
        ("cheek/l-cheek-volume-incr", .19),
        ("cheek/r-cheek-volume-incr", .19),
        ("nose/nose-scale-depth-decr", .21),
        ("mouth/mouth-angles-up", .28 if female else .23),
        ("chin/chin-width-decr" if female else "chin/chin-width-incr", .15),
    ]
    for target, weight in details:
        targets.load_target(body, str(folder / f"{target}.target.gz"), weight=weight)
    bpy.context.view_layer.update()


def image_pixels(image):
    width, height = image.size
    data = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(height, width, 4)


def input_image(material):
    shader = material.node_tree.nodes.get("Principled BSDF")
    return shader.inputs["Base Color"].links[0].from_node.image


def paint_face(body, eyes, portrait, female):
    """Blend the approved portrait colours into the mesh's existing skin UVs."""
    skin = input_image(body.data.materials[0])
    pixels = image_pixels(skin)
    height, width = pixels.shape[:2]
    photo = image_pixels(portrait)[::-1, :, :3]
    ref_height, ref_width = photo.shape[:2]
    ref_x, ref_eye, ref_eye_gap, ref_lips = (
        (485, 382, 84, 535) if female else (1336, 366, 82, 527)
    )
    ref_x, ref_eye_gap = (value * ref_width / 1774 for value in (ref_x, ref_eye_gap))
    ref_eye, ref_lips = (value * ref_height / 887 for value in (ref_eye, ref_lips))
    eye_vertices = [eyes.matrix_world @ vertex.co for vertex in eyes.data.vertices]
    eye_z = (min(point.z for point in eye_vertices) + max(point.z for point in eye_vertices)) / 2
    eye_x = np.mean([abs(point.x) for point in eye_vertices])
    lips = body.vertex_groups.get("lips")
    lip_vertices = [
        body.matrix_world @ vertex.co for vertex in body.data.vertices
        if abs(vertex.co.x) < .017 and any(group.group == lips.index for group in vertex.groups)
    ]
    if not lip_vertices:
        raise ValueError("Missing mouth landmarks on the athlete mesh")
    lip_z = float(np.median([point.z for point in lip_vertices]))
    y_scale = (ref_lips - ref_eye) / (eye_z - lip_z)
    x_scale = ref_eye_gap / eye_x

    mesh = body.data
    mesh.calc_loop_triangles()
    skin_uv = mesh.uv_layers.active.data
    face_range = float(ref_height) / y_scale
    for triangle in mesh.loop_triangles:
        front = -triangle.normal.y
        if front < .10:
            continue
        points = np.array([tuple(body.matrix_world @ mesh.vertices[index].co) for index in triangle.vertices])
        if points[:, 2].min() > eye_z + face_range * .24 or points[:, 2].max() < lip_z - face_range * .16:
            continue
        uv = np.array([tuple(skin_uv[index].uv) for index in triangle.loops]) * (width - 1, height - 1)
        u0, v0 = np.maximum(0, np.floor(uv.min(axis=0))).astype(int)
        u1, v1 = np.minimum((width - 1, height - 1), np.ceil(uv.max(axis=0))).astype(int)
        if u1 < u0 or v1 < v0:
            continue
        a, b = (uv[1:] - uv[0])
        determinant = a[0] * b[1] - a[1] * b[0]
        if abs(determinant) < 1e-8:
            continue
        v, u = np.mgrid[v0:v1 + 1, u0:u1 + 1]
        du, dv = u - uv[0, 0], v - uv[0, 1]
        w1 = (du * b[1] - dv * b[0]) / determinant
        w2 = (dv * a[0] - du * a[1]) / determinant
        inside = (w1 >= -.014) & (w2 >= -.014) & (w1 + w2 <= 1.014)
        position = points[0] + w1[..., None] * (points[1] - points[0]) + w2[..., None] * (points[2] - points[0])
        x, z = position[..., 0], position[..., 2]
        column, row = ref_x + x_scale * x, ref_eye - y_scale * (z - eye_z)
        # Mesh eyes, brows, and lashes remain separate. Avoid baking a second
        # eye or stray hair onto the skin when it is seen in profile.
        side = np.abs(x) / eye_x
        height_ratio = row / ref_height
        eye_clearance = np.hypot((side - 1) / .52, (row - ref_eye) / (ref_height * .048))
        paint = (
            .67 * inside * smoothstep(.18, .72, front)
            * (1 - smoothstep(1.68, 2.13, side))
            * smoothstep(.239, .325, height_ratio)
            * (1 - smoothstep(.685, .744, height_ratio))
            * smoothstep(.78, 1.53, eye_clearance)
        )
        sampled = photo[
            np.clip(row.round().astype(int), 0, ref_height - 1),
            np.clip(column.round().astype(int), 0, ref_width - 1),
        ]
        warm = np.clip(sampled * (.95, .99, 1.035), 0, 1)
        existing = pixels[v, u, :3]
        pixels[v, u, :3] = existing + paint[..., None] * (warm - existing)
    skin.pixels.foreach_set(pixels.ravel())
    skin.update()


def shade_hair(hair, female):
    image = input_image(hair.data.materials[0])
    pixels = image_pixels(image)
    value = pixels[:, :, :3] @ np.array([.27, .62, .11], dtype=np.float32)
    # Preserve the volume and strands already painted into the source hair.
    tint = (.265, .164, .127) if female else (.118, .091, .087)
    light = np.clip(.28 + 1.18 * value, .24, 1.25)
    pixels[:, :, :3] = light[..., None] * tint
    image.pixels.foreach_set(pixels.ravel())
    image.update()


def parts_by_height(mesh):
    parent = list(range(len(mesh.vertices)))

    def root(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    for edge in mesh.edges:
        a, b = edge.vertices
        parent[root(a)] = root(b)
    top = {}
    for vertex in mesh.vertices:
        part = root(vertex.index)
        top[part] = max(vertex.co.z, top.get(part, vertex.co.z))
    cutoff = max(top.values()) * .78
    return {vertex.index for vertex in mesh.vertices if top[root(vertex.index)] > cutoff}


def crop_suit(suit, hem, cuff=None, part=None):
    mesh = bmesh.new()
    mesh.from_mesh(suit.data)
    mesh.verts.ensure_lookup_table()
    top = parts_by_height(suit.data)
    if part is not None:
        removed = [vertex for vertex in mesh.verts if (vertex.index in top) != (part == "top")]
        bmesh.ops.delete(mesh, geom=removed, context="VERTS")

    planes = [((0, 0, hem), (0, 0, 1))]
    if cuff:
        for side in (-1, 1):
            planes.append(((side * cuff, 0, 0), (-side, 0, 0)))
    for origin, normal in planes:
        bmesh.ops.bisect_plane(
            mesh, geom=list(mesh.verts) + list(mesh.edges) + list(mesh.faces),
            dist=.00001, plane_co=origin, plane_no=normal, clear_inner=True,
        )
    mesh.to_mesh(suit.data)
    mesh.free()
    suit.data.update()


def unmask(body, cloth, keep_masked):
    mask_name = "Delete." + cloth.name.rsplit(".", 1)[-1]
    groups = body.vertex_groups.get(mask_name)
    if groups is None:
        raise ValueError(f"Missing skin mask for {cloth.name}")
    groups.remove([vertex.index for vertex in body.data.vertices if not keep_masked(vertex.co)])


def apply_running_kit(body, rig, jersey, shoes, leggings, female, surface):
    knee = rig.data.bones["calf_l"].head_local.z
    hip = rig.data.bones["pelvis"].head_local.z
    elbow = rig.data.bones["lowerarm_l"].head_local.x
    hem = knee + (hip - knee) * (.54 if female else .22)
    cuff = elbow + .026 if female else None
    if female:
        top = parts_by_height(jersey.data)
        jacket_hem = min(jersey.data.vertices[index].co.z for index in top)
        unmask(body, jersey, lambda point: point.z > jacket_hem + .012 and abs(point.x) < cuff - .010)
        crop_suit(jersey, jacket_hem, cuff=cuff, part="top")
    else:
        unmask(body, jersey, lambda point: point.z > hem + .014)
        crop_suit(jersey, hem)
    mesh = jersey.data
    jersey_parts = parts_by_height(mesh)
    mesh.materials.clear()
    for material in (
        surface("Lavender ripstop" if female else "Deep teal running jersey",
                (.357, .235, .55) if female else (.031, .105, .126), .79),
        surface("Stretch panels", (.447, .337, .633) if female else (.071, .147, .17), .87),
        surface("Graphite shorts", (.077, .064, .093) if female else (.096, .087, .100), .89),
        surface("Shorts hem trim", (.241, .193, .282) if female else (.157, .155, .180), .80),
        surface("Running jacket zip", (.192, .132, .285), .66),
    ):
        mesh.materials.append(material)

    for face in mesh.polygons:
        x, y, z = face.center
        is_top = female or face.vertices[0] in jersey_parts
        if not is_top:
            face.material_index = 3 if z < hem + .015 else 2
        elif female and abs(x) < .011 and y < -.065:
            face.material_index = 4
        elif (cuff and abs(x) > cuff - .013) or (.102 < abs(x) < .145 and z < hip + .33):
            face.material_index = 1
        else:
            face.material_index = 0

    if leggings is not None:
        ankle = rig.data.bones["foot_l"].head_local.z
        leggings_hem = ankle + (knee - ankle) * .43
        unmask(body, leggings, lambda point: leggings_hem + .016 < point.z < hip)
        crop_suit(leggings, leggings_hem, part="legs")
        leggings.data.materials.clear()
        for material in (
            surface("Slate compression tights", (.063, .057, .076), .86),
            surface("Graphite overshorts", (.106, .095, .127), .87),
            surface("Shorts binding", (.235, .205, .285), .83),
        ):
            leggings.data.materials.append(material)
        for face in leggings.data.polygons:
            z = face.center.z
            face.material_index = 2 if hem - .014 < z < hem + .006 else int(z >= hem)
        for vertex in leggings.data.vertices:
            x, y, z = vertex.co
            fullness = float(smoothstep(hem - .020, hem + .014, z) * (1 - smoothstep(hip - .030, hip + .025, z)))
            if fullness:
                leg_x = .085 if x > 0 else -.085
                vertex.co.x += (x - leg_x) * .15 * fullness
                vertex.co.y += (y + .010) * .14 * fullness

    shoes.data.materials.clear()
    for material in (
        surface("Ivory trainer mesh", (.77, .71, .61), .82),
        surface("Foam outsole", (.66, .62, .54), .9),
        surface("Cream running socks", (.73, .68, .59), .89),
    ):
        shoes.data.materials.append(material)
    ground = min(vertex.co.z for vertex in shoes.data.vertices)
    for face in shoes.data.polygons:
        height = face.center.z - ground
        face.material_index = 1 if height < .025 else (2 if height > .113 else 0)


def rig_bob(rig, hair):
    head = rig.data.bones["head"].head_local.copy()
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for suffix, sign in (("L", 1), ("R", -1)):
        bone = rig.data.edit_bones.new(f"hair.{suffix}")
        bone.parent = rig.data.edit_bones["head"]
        bone.head = head + Vector((sign * .045, .015, .080))
        bone.tail = head + Vector((sign * .055, .025, -.035))
    bpy.ops.object.mode_set(mode="OBJECT")
    sides = [hair.vertex_groups.new(name=f"hair.{side}") for side in ("L", "R")]
    scalp = hair.vertex_groups.get("head") or hair.vertex_groups.new(name="head")
    into_rig = rig.matrix_world.inverted() @ hair.matrix_world
    for vertex in hair.data.vertices:
        point = into_rig @ vertex.co
        # Sweep the fringe to the sides so the eyes stay visible as she turns.
        fringe = float((1 - smoothstep(-.084, -.057, point.y))
                       * (1 - smoothstep(.024, .049, abs(point.x)))
                       * (1 - smoothstep(head.z + .048, head.z + .099, point.z)))
        if fringe > .001:
            point.x += (.010 if point.x > 0 else -.010) * fringe
            point.z += .025 * fringe
            vertex.co = into_rig.inverted() @ point
        influence = .61 * (1 - smoothstep(head.z - .035, head.z + .056, point.z))
        influence *= smoothstep(.023, .054, abs(point.x))
        if influence > .001:
            group = sides[0 if point.x > 0 else 1]
            group.add([vertex.index], float(influence), "REPLACE")
            scalp.add([vertex.index], 1 - float(influence), "REPLACE")
