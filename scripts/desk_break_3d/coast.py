"""Morning at the open terrace. All motion closes on frame 1 + frames."""
from math import cos, exp, sin, tau
from random import Random

import bpy

from desk import add_desk
from foliage import add_plant
from shapes import box, color, material, mesh, woven


def ramp(nodes, stops):
    node = nodes.new('ShaderNodeValToRGB')
    elements = node.color_ramp.elements
    for i, (t, rgb) in enumerate(stops):
        stop = elements[i] if i < 2 else elements.new(t)
        stop.position = t
        stop.color = (*rgb, 1)
    return node


def seascape(frames):
    # The sky spans 70 metres. Give the sea a long, low-angle reflection.
    mat = material('Marine air', 'bbe8fc')
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    uv = nodes.new('ShaderNodeTexCoord')
    separate = nodes.new('ShaderNodeSeparateXYZ')
    links.new(uv.outputs['Generated'], separate.inputs[0])
    gradient = ramp(nodes, [
        (0, (.97,.41,.18)), (.31, (1.32,.54,.15)), (.39, (.97,.47,.25)),
        (.5, (.23,.46,.62)), (.64, (.041,.19,.35)), (1, (.035,.11,.19))])
    links.new(separate.outputs['Z'], gradient.inputs[0])
    # Wispy clouds lit from below.
    stretch = nodes.new('ShaderNodeVectorMath')
    stretch.operation='MULTIPLY'
    stretch.inputs[1].default_value=(1,.4,6)
    links.new(uv.outputs['Generated'],stretch.inputs[0])
    clouds=nodes.new('ShaderNodeTexNoise')
    clouds.inputs['Scale'].default_value=7.6
    clouds.inputs['Detail'].default_value=5.3
    clouds.inputs['Distortion'].default_value=.48
    links.new(stretch.outputs[0],clouds.inputs[0])
    mask=ramp(nodes,[(.495,(0,0,0)),(.68,(.75,.75,.75))])
    links.new(clouds.outputs[0],mask.inputs[0])
    atmosphere=nodes.new('ShaderNodeMixRGB')
    atmosphere.inputs[2].default_value=(1.35,.78,.49,1)
    links.new(mask.outputs[0],atmosphere.inputs[0])
    links.new(gradient.outputs[0],atmosphere.inputs[1])
    sun = nodes.new('ShaderNodeVectorMath')
    sun.operation = 'DISTANCE'
    sun.inputs[1].default_value = (.507, .5, .401)
    links.new(uv.outputs['Generated'], sun.inputs[0])
    halo = ramp(nodes, [
        (0,(22,13,6)), (.011,(17,10,4)), (.014,(3.7,1.7,.4)),
        (.045,(1.45,.52,.09)), (.11,(.42,.12,.02)), (.28,(0,0,0))])
    links.new(sun.outputs['Value'], halo.inputs[0])
    sky = nodes.new('ShaderNodeVectorMath')
    sky.operation = 'ADD'
    links.new(atmosphere.outputs[0], sky.inputs[0])
    links.new(halo.outputs[0], sky.inputs[1])
    glow = nodes.new('ShaderNodeEmission')
    glow.inputs['Strength'].default_value = 2.12
    links.new(sky.outputs[0], glow.inputs[0])
    links.new(glow.outputs[0], nodes['Material Output'].inputs[0])
    backdrop = mesh('Horizon', [(-35,100,-20),(35,100,-20),(35,100,50),(-35,100,50)], [(0,1,2,3)], mat)
    backdrop.visible_shadow = backdrop.visible_diffuse = False

    # Distant peninsulas at three depths with progressively stronger haze.
    rng = Random(91)
    for i, (distance, peak, height, hue) in enumerate([
        (88, -.195, .058, 'bf8b74'), (76, .274, .088, 'bc8874'),
        (59, -.26, .093, '536374'), (43, .316, .079, '3b5966')]):
        vertices, faces = [], []
        for j in range(401):
            x = j/500 - .4
            ridges = .85 + .15*sin(76*x+i) + .078*sin(148*x) + rng.uniform(-.048,.048)
            z = height * ridges * exp(-((x-peak)/.152)**2)
            vertices.extend([(distance*x, distance, -5), (distance*x, distance, -1.56+z*distance)])
            if j:
                k = 2*j
                faces.append((k-2,k,k+1,k-1))
        hills = mesh('Headland', vertices, faces, material('Mist', hue, glow=1.6))
        hills.visible_shadow = False

    # Long waves and capillary ripples share the same wind, with circular
    # noise coordinates to keep both slope and speed continuous at the cut.
    sea = material('Aegean', '23607c', .055, .56)
    nodes, links = sea.node_tree.nodes, sea.node_tree.links
    shader = nodes['Principled BSDF']
    shader.inputs['Emission Color'].default_value = color('337083')
    shader.inputs['Emission Strength'].default_value = .55
    uv = nodes.new('ShaderNodeTexCoord')
    scale = nodes.new('ShaderNodeVectorMath')
    scale.operation='MULTIPLY'
    scale.inputs[1].default_value=(.7,1.65,1)
    links.new(uv.outputs['Object'], scale.inputs[0])
    shift = nodes.new('ShaderNodeVectorMath')
    shift.operation='ADD'
    links.new(scale.outputs[0], shift.inputs[0])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value=1.18
    noise.inputs['Detail'].default_value=2.2
    links.new(shift.outputs[0],noise.inputs[0])
    for f in range(frames+1):
        phi=tau*f/frames
        shift.inputs[1].default_value=(.23*sin(phi), .55*cos(phi), .63*sin(phi))
        shift.inputs[1].keyframe_insert('default_value',frame=f+1)
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value=.078
    links.new(noise.outputs[0],bump.inputs['Height'])
    links.new(bump.outputs[0],shader.inputs['Normal'])
    mesh('Sea',[(-40,2,-.98),(40,2,-.98),(40,99,-.98),(-40,99,-.98)],[(0,1,2,3)],sea)


def voile(side, frames):
    fabric = woven(material('Ivory voile','eedfcf',.78),190,.35,.0004)
    nodes,links = fabric.node_tree.nodes, fabric.node_tree.links
    through = nodes.new('ShaderNodeBsdfTranslucent')
    through.inputs[0].default_value=color('fff1da')
    mix = nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value=.53
    links.new(nodes['Principled BSDF'].outputs[0],mix.inputs[1])
    links.new(through.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes['Material Output'].inputs[0])
    vertices,faces=[],[]
    for u in range(105):
        t=u/104
        for j in range(33):
            v=j/32
            a=33*t+.71*sin(t*11+v)
            x=side*(1.91-t*(.83 if side<0 else .55)-.14*t*(1-v))
            y=.85+.067*cos(a+v)+.02*cos(2*a)-.31*t*sin(v*3.7)
            vertices.append((x,y,.04+v*2.85))
            k=len(vertices)-1
            if u and j:
                faces.append((k-34,k-1,k,k-33))
    cloth=mesh('Sea breeze',vertices,faces,fabric,subd=1)
    cloth.shape_key_add(name='Hanging')
    for n in range(2):
        key=cloth.shape_key_add(name=('Lift','Billow')[n])
        key.slider_min=-1
        for i,p in enumerate(key.data):
            weight=(i//33/104)**1.7 * (1-i%33/32)
            wave=sin(3*p.co.z+1.3*side+n*tau/4+2*weight)
            p.co.x+=.17*wave*weight
            p.co.y+=.23*wave*weight
        for f in range(frames+1):
            key.value=sin(tau*f/frames+n*tau/4+side)
            key.keyframe_insert('value',frame=f+1)


def morning(group, light, frames):
    group('01 | Coast')
    seascape(frames)
    group('02 | Terrace')
    oak=material('Oiled walnut','73422a')
    trim=material('Bronze','372b25',.31,.53)
    box('Floor',(0,-2,-.06),(8,7,.12),oak)
    box('Wall',(-1.94,1.1,1.6),(1.55,.21,3.2),material('Clay','ab967e'))
    for x in (-1.11,-.60,1.58):
        box('Sliding sash',(x,1.05,1.6),(.043,.125,3.2),trim,.004)
        box('Window bead',(x-.025,.991,1.6),(.01,.018,3.2),oak,.002)
    for side in (-1,1):
        voile(side,frames)
    group('03 | Home office')
    desk=add_desk(-.91,-.1)
    desk.rotation_euler.z=-.23
    add_plant(-1.31,.19,0,1.57)
    add_plant(-1.11,-2.21,0,1.29)
    group('04 | Light and camera')
    light('Sun','SUN',(.28,8,1.85),(0,0,1.25),.055,8.2,(1,.58,.29))
    light('Window','AREA',(.35,2.2,2.12),(-.6,0,1.3),2.2,350,(1,.68,.38))
    light('Sky','AREA',(-1,-2.7,2.9),(-.6,0,1.25),3.5,44,(.48,.75,1))
