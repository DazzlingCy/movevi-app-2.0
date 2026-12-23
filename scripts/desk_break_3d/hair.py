"""Swept dark hair and tied-up lengths, in the head's local coordinates."""

from math import sin, cos, tau, pi
from random import Random

import bpy
from mathutils import Vector

from shapes import material, mesh, oval, place


def add_hair(head):
    rng = Random(3941)
    rand = rng.uniform
    palette = []
    for name, rgb, rough in [('Roots', '150f10', .53), ('Walnut', '221817', .46),
                             ('Chestnut', '33201b', .44), ('Copper', '50302a', .48)]:
        m = material(name, rgb, rough)
        bsdf = m.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Specular IOR Level'].default_value = .26
        bsdf.inputs['Sheen Weight'].default_value = .075
        palette.append(m)

    # Every strand follows a geodesic on the scalp towards the elastic.
    pole = Vector((0, -.72, .694)).normalized()
    up = Vector((0, pole.z, -pole.y))
    right = Vector((1, 0, 0))
    origin = Vector((0, .011, .214))

    def scalp(a, t, lift=0):
        edge = 1.79 + .32*max(0, sin(a)) + .06*cos(4*a)
        phase = (.11*sin(a*2-.6) + .044*cos(a*7))*sin(pi*t)
        az = a + phase + .18*(1-t)
        ray = pole*cos(edge*t) + (right*cos(az) + up*sin(az))*sin(edge*t)
        ridges = .0011*sin(15*a+.3) + .0008*cos(26*a)
        return origin + Vector((.089*ray.x,.109*ray.y,.111*ray.z)) + ray*(lift+ridges*sin(pi*t))

    verts, faces = [scalp(0,0)], []
    n = 96
    for j in range(1,19):
        for i in range(n):
            verts.append(scalp(tau*i/n, j/18))
            k = 1+(j-1)*n+i
            nxt = 1+(j-1)*n+(i+1)%n
            faces.append((0,k,nxt) if j==1 else (k-n,k,nxt,nxt-n))
    # Tuck the cut edge into the skull.
    for i in range(n):
        verts.append(scalp(tau*i/n,1.022,-.034))
        k=1+18*n+i
        nxt=1+18*n+(i+1)%n
        faces.append((k-n,k,nxt,nxt-n))
    mesh('Hairline',verts,faces,palette[0],head,1)

    data = bpy.data.curves.new('Swept lengths', 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = .001
    data.bevel_resolution = 1
    data.resolution_u = 2
    for m in palette:
        data.materials.append(m)
    place_obj = bpy.data.objects.new('Fine hair', data)
    bpy.context.collection.objects.link(place_obj)
    place(place_obj, 'Fine hair', (0,0,0), parent=head)

    def lock(points, width, index):
        curve = data.splines.new('NURBS')
        curve.points.add(len(points)-1)
        curve.order_u = 3
        curve.use_endpoint_u = True
        curve.material_index = index
        for j,(point,xyz) in enumerate(zip(curve.points, points)):
            point.co = (*xyz,1)
            point.radius = width*(.075+.925*sin(pi*j/(len(points)-1))**.45)

    for i in range(310):
        a = tau*i/310+rand(-.013,.013)
        w = rand(1.1,2.2) if i%3==0 else rand(.24,.87)
        h = rand(.008,.015) if i%16==0 else rand(.001,.005)
        flow = rand(-.028,.028)
        lock([scalp(a+flow*sin(6*t),t,h*sin(pi*t)-.004*t**12)
              for t in (j/12 for j in range(13))], w, rng.choice([0,1,1,1,2]))

    # Fold a ponytail back over itself, keeping the centre filled and off-axis.
    tie = scalp(0,0) + pole*.008
    knot = tie+pole*.043+Vector((.004,0,.002))
    oval('Underwrap',tie,(.048,.045,.047),palette[0],head)
    oval('Tucked ends',knot,(.056,.047,.047),palette[0],head)
    for i in range(165):
        a = tau*i/165
        skew = .014*cos(3*a)+.007*sin(5*a)
        span = .063+rand(-.003,.004)+.004*sin(a*5)
        if i%13==0:
            span += .013
        points=[]
        for j in range(13):
            t = j*pi/12
            theta = a+.26*sin(t)+.15*cos(4*a+t)
            side = right*cos(theta)+up*sin(theta)
            points.append(knot + side*(span*sin(t)) + pole*(.059+skew)*cos(t)
                          + right*(.018*cos(t)-.006))
        lock(points,rand(1.5,3.5) if i%3==0 else rand(.24,1.2),rng.choice([0,1,1,2]))
    # Sideways lengths tuck the base of the knot into the crown.
    for i in range(74):
        spread=rand(.048,.061)
        offset=rand(-.024,.008)
        slope=rand(-.02,.017)
        lock([knot + pole*(offset+slope*sin(t)) +
              right*spread*cos(t)+up*(spread+.008*cos(t))*sin(t)
              for t in (-pi+.33+j*.24 for j in range(12))],
             rand(.4,1.9),rng.choice([0,0,1,2]))
    for i in range(53):
        a = rand(0,tau)
        twist = rand(.77,2.5)
        rise = rand(.025,.066)
        lock([knot + pole*(.047+.023*sin(pi*t)-.043*t)
              + right*(rise*cos(a+t*twist)) + up*(rise*sin(a+t*twist))
              for t in (j/10 for j in range(11))],rand(.18,.54),rng.choice([1,2,3]))

    # Uneven wisps at the temples and nape catch the window light.
    for s in (-1,1):
        for j in range(14):
            x = rand(.079,.088)
            y = rand(.012,.044)
            end = rand(.092,.156)
            lock([(s*.067,y,.24),(s*x,y,.204),(s*(x+.003),y+.013,.176),
                  (s*(x+.009),y+.012,end+.027),(s*x,y+.007,end)],
                 rand(.24,.88),rng.choice([1,2,3]))
        for j in range(12):
            x = rand(.028,.062)
            end = rand(.057,.099)
            lock([(s*x,-.055,.19),(s*(x+.01),-.071,.144),
                  (s*x,-.057,.119),(s*(x-.007),-.051,end+.02),
                  (s*(x+.005),-.056,end)],rand(.19,.52),rng.choice([0,1,2]))
