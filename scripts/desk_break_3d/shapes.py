"""Small modeling helpers for the desk break film. Distances in metres."""

from math import cos, sin, tau
import bpy
from mathutils import Vector


def color(html):
    return tuple((v / 255 / 12.92 if v <= 10 else ((v / 255 + .055) / 1.055) ** 2.4)
                 for v in bytes.fromhex(html)) + (1.,)


def material(name, html, roughness=.54, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = color(html)
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = m.diffuse_color
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    if glow:
        shader.inputs['Emission Color'].default_value = m.diffuse_color
        shader.inputs['Emission Strength'].default_value = glow
    return m


def woven(m, scale, variation, depth):
    """Local weave coordinates keep the grain locked to moving garments."""
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes['Principled BSDF']
    shader.inputs['Sheen Weight'].default_value = .18
    coords = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 2.0
    links.new(coords.outputs['Object'], noise.inputs[0])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .27
    bump.inputs['Distance'].default_value = depth
    links.new(noise.outputs[0], bump.inputs['Height'])
    links.new(bump.outputs[0], shader.inputs['Normal'])
    ramp = nodes.new('ShaderNodeValToRGB')
    for stop, multiplier in zip(ramp.color_ramp.elements, (1 - variation, 1 + variation)):
        stop.color = tuple(c*multiplier for c in m.diffuse_color[:3])+(1.,)
    links.new(noise.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], shader.inputs['Base Color'])
    return m


def place(ob, name, pos, m=None, parent=None):
    ob.name = name
    ob.parent = parent
    ob.location = pos
    if m:
        ob.data.materials.append(m)
    return ob


def pivot(name, pos=(0,0,0), parent=None):
    ob = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(ob)
    ob.empty_display_type = 'SPHERE'
    ob.empty_display_size = .025
    return place(ob, name, pos, None, parent)


def box(name, pos, dims, m, bevel=0, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = place(bpy.context.object, name, pos, m, parent)
    for v in ob.data.vertices:
        v.co = Vector(tuple(v.co[k] * dims[k] for k in range(3)))
    if bevel:
        mod = ob.modifiers.new('Soft edges', 'BEVEL')
        mod.width, mod.segments, mod.harden_normals = bevel, 3, True
        ob.modifiers.new('Flat faces', 'WEIGHTED_NORMAL')
    return ob


def oval(name, pos, radii, m, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=18, radius=1)
    ob = place(bpy.context.object, name, pos, m, parent)
    ob.scale = radii
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def mesh(name, verts, faces, m, parent=None, subd=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    place(ob, name, (0,0,0), m, parent)
    if subd:
        mod = ob.modifiers.new('Surface', 'SUBSURF')
        mod.levels = mod.render_levels = subd
        for p in data.polygons:
            p.use_smooth = True
    return ob


def loft(name, rings, m, parent=None, n=32, subd=2):
    # z, width radius, depth radius, optional x, y
    verts, faces = [], []
    for ring in rings:
        z, a, b, x, y = (*ring, 0, 0)[:5]
        for j in range(n):
            t = tau * j / n
            verts.append((x + a*cos(t), y + b*sin(t), z))
    for i in range(len(rings)-1):
        for j in range(n):
            a = n*i+j
            b = n*i+(j+1)%n
            faces.append((a, b, b+n, a+n))
    faces += [tuple(reversed(range(n))), tuple(range(len(verts)-n,len(verts)))]
    return mesh(name, verts, faces, m, parent, subd)


def stroke(name, points, width, m, parent=None, taper=False):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 8
    data.bevel_depth = width
    data.bevel_resolution = 3
    data.use_fill_caps = True
    spline = data.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for j, (p, v) in enumerate(zip(spline.bezier_points, points)):
        p.co = v
        p.handle_left_type = p.handle_right_type = 'AUTO'
        if taper and j in (0, len(points)-1):
            p.radius = .12
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    return place(ob, name, (0,0,0), m, parent)
