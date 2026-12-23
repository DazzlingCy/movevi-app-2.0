"""Parametric study furniture. All dimensions are in metres."""

from math import cos, pi, radians, sin

import bpy


def add_desk(x, y, z=0):
    collection = bpy.context.collection

    def new(name, data, parent, xyz, angle=0):
        obj = bpy.data.objects.new(name, data)
        collection.objects.link(obj)
        obj.parent = parent
        obj.location = xyz
        obj.rotation_euler.z = radians(angle)
        if not data:
            obj.empty_display_size = .04
        return obj

    def paint(name, rgb, rough=.5, metal=0, glow=0):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        color = (*rgb, 1)
        mat.diffuse_color = color
        shader = mat.node_tree.nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = color
        shader.inputs['Roughness'].default_value = rough
        shader.inputs['Metallic'].default_value = metal
        if glow:
            shader.inputs['Emission Color'].default_value = color
            shader.inputs['Emission Strength'].default_value = glow
        return mat

    def mesh(parent, name, pos, verts, faces, mat, bevel=0, smooth=False):
        data = bpy.data.meshes.new(name)
        data.from_pydata(verts, [], faces)
        data.materials.append(mat)
        obj = new(name, data, parent, pos)
        if smooth or bevel:
            for poly in data.polygons:
                poly.use_smooth = True
        if bevel:
            edge = obj.modifiers.new('Rounded edges', 'BEVEL')
            edge.width = bevel
            edge.segments = 3
            edge.harden_normals = True
            obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
        return obj

    def box(parent, name, pos, size, mat, bevel=.002):
        a, b, c = (v / 2 for v in size)
        verts = [(u, v, h) for h in (-c, c)
                 for u, v in ((-a, -b), (a, -b), (a, b), (-a, b))]
        faces = [(3, 2, 1, 0), (4, 5, 6, 7)]
        faces.extend((k, (k+1) % 4, (k+1) % 4 + 4, k+4) for k in range(4))
        return mesh(parent, name, pos, verts, faces, mat, bevel)

    def turned(parent, name, pos, profile, mat):
        n = 40
        vertices = [(r*cos(i*2*pi/n), r*sin(i*2*pi/n), h)
                    for r, h in profile for i in range(n)]
        faces = []
        for j in range(len(profile)-1):
            for i in range(n):
                a, b = j*n+i, j*n+(i+1) % n
                faces.append((a, b, b+n, a+n))
        faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range(len(vertices)-n, len(vertices))))
        return mesh(parent, name, pos, vertices, faces, mat, smooth=True)

    oak = paint('Honey ash', (.63, .39, .20))
    tree = oak.node_tree
    uv = tree.nodes.new('ShaderNodeTexCoord')
    mapping = tree.nodes.new('ShaderNodeVectorMath')
    mapping.operation = 'MULTIPLY'
    mapping.inputs[1].default_value = (1.2, 30, 8)
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 4
    noise.inputs['Detail'].default_value = 2
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (.35, .16, .064, 1)
    ramp.color_ramp.elements[1].color = (.82, .56, .32, 1)
    tree.links.new(uv.outputs['Generated'], mapping.inputs[0])
    tree.links.new(mapping.outputs[0], noise.inputs['Vector'])
    tree.links.new(noise.outputs['Fac'], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], tree.nodes['Principled BSDF'].inputs['Base Color'])
    maple = paint('Maple', (.52, .292, .126))
    brass = paint('Old gold', (.67, .39, .142), .35, .78)
    coal = paint('Graphite', (.084, .098, .113), .31, .64)
    keys = paint('Charcoal keys', (.021, .026, .031))
    cream = paint('Chalk ceramic', (.86, .812, .73), .24)
    paper = paint('Book block', (.75, .657, .484))
    root = new('Home office', None, None, (x, y, z))
    top = new('Desktop accessories', None, root, (0, 0, .78))
    box(root, 'Ash desktop', (0, 0, .758), (1.48, .65, .044), oak, .014)
    box(root, 'Apron', (0, .018, .7), (1.34, .52, .078), maple, .008)
    for side in (-1, 1):
        for end in (-1, 1):
            leg = turned(root, 'Tapered leg', (.655*side, .25*end, 0),
                         [(.016, 0), (.019, .004), (.035, .72), (.03, .74)], maple)
            leg.rotation_euler = (end*.046, -side*.059, 0)
        box(root, 'Flush drawer', (.329*side, -.252, .699), (.652, .023, .073), oak, .005)
        box(root, 'Handle', (.329*side, -.268, .708), (.135, .018, .007), brass)

    # The whole lid is hinged so the angle and display can be edited together.
    laptop = new('Notebook', None, top, (-.035, -.055, .001), 14)
    box(laptop, 'Aluminium base', (0, 0, .007), (.361, .247, .014), coal, .006)
    box(laptop, 'Trackpad', (0, -.079, .0143), (.13, .068, .001), keys, .0004)
    box(laptop, 'Trackpad glass', (0, -.079, .0149), (.127, .065, .001), coal, .0003)
    key = box(laptop, 'Keycaps', (-.14, -.021, .015), (.016, .015, .003), keys, .001)
    for offset, count in [((1.25, 0, 0), 15), ((0, 1.3, 0), 6)]:
        mod = key.modifiers.new('Key spacing', 'ARRAY')
        mod.relative_offset_displace = offset
        mod.count = count
    lid = new('Hinge', None, laptop, (0, .117, .013))
    lid.rotation_euler.x = radians(-15)
    box(lid, 'Screen rim', (0, 0, .115), (.36, .009, .23), coal, .004)
    glass = paint('Smoked glass', (.012, .03, .042), .145, .32, .22)
    box(lid, 'Screen', (0, -.005, .116), (.347, .002, .21), glass, .0009)

    lamp = new('Mushroom lamp', None, top, (-.526, .118, 0))
    orange = paint('Burnished bronze', (.25, .14, .065), .34, .72)
    turned(lamp, 'Bell foot', (0, 0, 0),
           [(.089, 0), (.097, .006), (.097, .017), (.088, .029),
            (.059, .039), (.031, .055), (.016, .095), (.013, .23)], orange)
    turned(lamp, 'Stem', (0, 0, .081), [(.016, 0), (.016, .169)], brass)
    shade = [(.15, .224), (.157, .225), (.159, .23), (.158, .239)]
    shade.extend((.158*cos(i*pi/32), .239+.125*sin(i*pi/32)) for i in range(1, 16))
    turned(lamp, 'Lacquered dome', (0, 0, 0), shade, orange)
    turned(lamp, 'Opal diffuser', (0, 0, .2), [(.047, 0), (.132, .016), (.15, .024)],
           paint('Amber light', (1, .55, .205), glow=2.8))

    mug = new('Coffee', None, top, (.285, -.143, 0), -18)
    turned(mug, 'Porcelain cup', (0, 0, 0),
           [(.03, 0), (.037, .002), (.041, .01), (.046, .091), (.045, .094),
            (.042, .094), (.041, .092), (.036, .013)], cream)
    turned(mug, 'Espresso', (0, 0, .081), [(.04, 0), (.041, .002)],
           paint('Roast', (.055, .014, .006), .12))
    handle = bpy.data.curves.new('Porcelain handle', 'CURVE')
    handle.dimensions = '3D'
    handle.bevel_depth = .005
    handle.bevel_resolution = 3
    handle.materials.append(cream)
    arc = handle.splines.new('POLY')
    arc.points.add(24)
    for i, pt in enumerate(arc.points):
        t = i*pi/24
        pt.co = (.039+.036*sin(t), 0, .05+.028*cos(t), 1)
    new('Handle', handle, mug, (0, 0, 0))

    height = 0
    for w, d, h, angle, color in [
        (.263, .189, .036, -8, (.045, .156, .146)),
        (.242, .168, .031, 4, (.68, .405, .211)),
        (.224, .146, .022, -5, (.74, .686, .548)),
    ]:
        book = new('Monograph', None, top, (.49, .083, height), angle)
        cloth = paint('Linen cover', color)
        for dz in (.0015, h-.0015):
            box(book, 'Cover', (0, 0, dz), (w, d, .003), cloth, .001)
        box(book, 'Pages', (0, 0, h/2), (w-.008, d-.008, h-.006), paper, .001)
        box(book, 'Spine', (0, -.5*d+.002, h/2), (w, .006, h), cloth)
        box(book, 'Foil', (-.25*w, -.5*d-.001, h/2), (.058, .001, .003), brass, .0003)
        height += h
    return root
