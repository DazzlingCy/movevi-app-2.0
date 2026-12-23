"""An overhead side stretch, modeled and keyed in local joint coordinates."""

from math import cos, sin, tau, radians
import bpy
from shapes import material, pivot, stroke, loft, oval, box, woven
from hair import add_hair


def join_tights(pieces):
    """Unify the garment at the hips before animating the balance pivot."""
    bpy.ops.object.select_all(action='DESELECT')
    for piece in pieces:
        piece.select_set(True)
    garment = pieces[-1]
    bpy.context.view_layer.objects.active = garment
    bpy.ops.object.join()
    garment.modifiers.clear()
    garment.data.remesh_voxel_size = .009
    bpy.ops.object.voxel_remesh()
    relax = garment.modifiers.new('Blend panels', 'SMOOTH')
    relax.factor, relax.iterations = .68, 14
    polish = garment.modifiers.new('Finish', 'SUBSURF')
    polish.levels = polish.render_levels = 1
    for p in garment.data.polygons:
        p.use_smooth = True


def add_athlete(x, y, frames):
    skin = material('Warm skin', 'cf8660', .52)
    skin.node_tree.nodes['Principled BSDF'].inputs['Subsurface Weight'].default_value = .065
    knit = woven(material('Heather • jersey', 'aaa297', .72), 235, .81, .0014)
    piping = material('Seams', '928d86', .64)
    waist = woven(material('Graphite • tights', '20262d', .67), 305, .35, .001)
    seam = material('Ocean stitch', '38515a')
    hair = material('Espresso', '20171b', .42)
    band = material('Ivory', 'ffe2b9')
    gold = material('Brass', 'dfac60', .32, .65)
    hips = pivot('01 • Balance', (x,y,0))
    spine = pivot('02 • Waist', (0,0,1.085), hips)
    rib = pivot('03 • Chest', (0,0,.175), spine)
    head = pivot('04 • Head', (0,0,.157), rib)
    arms = pivot('05 • Reach', (0,0,.121), rib)

    legs = []
    for s in (-1,1):
        legs.append(loft('Leg', [(.045,.031,.034,.158*s),(.18,.037,.038,.154*s),
                     (.29,.053,.055,.143*s,-.015),(.37,.051,.053,.133*s),
                     (.45,.046,.049,.126*s,.019),(.5,.049,.056,.124*s,.019),
                     (.61,.063,.071,.113*s,.014),(.71,.086,.085,.1*s,.006),
                     (.80,.094,.108,.091*s,-.011),(.87,.094,.124,.086*s,-.009),
                     (.926,.088,.113,.084*s,-.006),(.981,.068,.08,.078*s)], waist, hips))
        oval('Sock', (.158*s,.048,.043), (.045,.113,.044), band, hips)
    seat = loft('Tights', [(.79,.09,.046),(.827,.156,.09,0,-.008),
                (.876,.178,.112,0,-.01),(.938,.173,.118,0,-.005),
                (1.004,.148,.094),(1.048,.139,.093),(1.058,.137,.09)], waist, hips)
    join_tights([*legs, seat])
    stroke('Contour', [(-.163,-.016,.957),(-.125,-.089,.948),(-.075,-.118,.932),
                       (0,-.124,.926),(.075,-.118,.932),(.125,-.089,.948),
                       (.163,-.016,.957)], .0012, seam, hips, True)
    loft('Core', [(-.07,.133,.078),(-.038,.138,.09),(.019,.121,.082),
                  (.092,.124,.087),(.14,.133,.09)], skin, spine)
    # Thin folded sweatshirt. Curved ridges follow the drape from shoulder to hem.
    top=loft('Sweatshirt', [
        (-.054,.161,.117,0,-.007),(-.046,.166,.118,0,-.007),
        (-.024,.16,.112,0,-.007),(.003,.162,.115,0,-.005),
        (.009,.166,.115,0,-.004),(.021,.178,.124,0,-.006),
        (.042,.169,.119,0,-.01),(.060,.162,.118,0,-.01),
        (.079,.157,.116,0,-.009),(.085,.161,.119,0,-.008),
        (.097,.154,.114,0,-.008),(.121,.16,.116,0,-.01),
        (.16,.172,.12,0,-.009),(.19,.177,.119,0,-.004),
        (.235,.183,.117),(.26,.187,.111),
        (.292,.187,.107),(.309,.177,.097),(.332,.156,.084),
        (.345,.126,.071),(.354,.088,.064),(.36,.052,.052)], knit, spine,n=80)
    for i,v in enumerate(top.data.vertices):
        a=tau*(i%80)/80
        z=v.co.z
        t=max(0.,min(1.,(.34-z)/.3))
        tuck = .004*sin(9*a-10*z+sin(23*z))+.002*sin(21*a+6*z)
        v.co.x += cos(a)*tuck*(t+.3)
        v.co.y += sin(a)*tuck*(t+.4)
        v.co.z += (.015*sin(2*a+z*7)+.011*cos(5*a+2*z)-.018*cos(a))*t
        if .018<z<.25:
            v.co.y+=sin(a)*.007*sin(80*z+4*sin(a*2.5)+sin(14*a))*(.25+abs(cos(a)))
    # As the body leans, the lifted side of the jersey stretches while
    # the other side bunches. Keep the shoulder line fixed to the spine.
    top.shape_key_add(name='Neutral')
    drape = top.shape_key_add(name='Side tension')
    drape.slider_min = -1
    for point in drape.data:
        x, y, z = point.co
        weight = max(0., min(1., (.27-z)/.29))
        point.co.z += x*weight*(.119 + .028*sin(45*z))
        point.co.x -= .013*weight
        point.co.y += x*y*.24*weight*sin(79*z+2*x)
    for s in (-1,1):
        stroke('Shoulder seam', [(s*.154,-.069,.163),(s*.137,-.081,.224),
                                 (s*.107,-.085,.288),(s*.065,-.056,.348)], .0017, piping, spine, True)
    loft('Neck', [(.145,.074,.063),(.186,.054,.049),(.232,.046,.045,0,.003),
                  (.292,.054,.054,0,.019)], skin, rib)
    loft('Collar', [(.166,.11,.072),(.178,.087,.068),(.197,.067,.058),
                    (.2,.061,.055)], knit, rib)
    loft('Head', [(.08,.029,.038,0,.065),(.09,.044,.06,0,.056),
                  (.125,.067,.082,0,.04),(.19,.079,.094,0,.028),
                  (.244,.081,.092,0,.02),(.292,.059,.066,0,.015),(.31,.01,.02)], skin, head)

    add_hair(head)
    for s in (-1,1):
        oval('Ear', (s*.076,.012,.163),(.015,.018,.026), skin, head)
        oval('Stud', (s*.087,.005,.146),(.005,.005,.005), gold, head)

    for s in (-1,1):
        # One continuous skin mesh per arm, with the bend of each elbow modeled in.
        def arm_ring(z, radius, lateral, depth=0):
            reach = .025*max(0.,sin(tau*z/1.08))**2 if s==-1 else 0.
            return (z,radius,radius*.95,s*(lateral+reach),depth)
        loft('Arm', [arm_ring(z,r,a,d) for z,r,a,d in (
             (.063,.039,.178,.014),(.11,.046,.19,.022),(.20,.038,.212,.039),
             (.261,.032,.221,.047),(.29,.031,.219,.051),(.32,.036,.207,.053),
             (.374,.034,.178,.052),(.432,.027,.14,.048),(.51,.021,.084,.04),
             (.539,.02,.064,.037),(.551,.021,.057,.034))],skin,arms)
        # Rolled sleeves bunch at the elbows and narrow just below the forearm.
        sleeve=loft('Sleeve', [arm_ring(z,r,a,d) for z,r,a,d in (
              (-.085,.038,.125,0),(-.066,.065,.142,0),(-.027,.079,.152,0),
              (.018,.081,.164,.002),(.041,.079,.167,.005),(.085,.068,.181,.013),
              (.12,.064,.194,.022),(.146,.057,.201,.028),(.155,.066,.205,.03),
              (.18,.067,.211,.033),(.187,.06,.214,.034),(.20,.054,.214,.039),
              (.21,.061,.217,.042),(.235,.056,.22,.044),(.248,.051,.222,.046),
              (.257,.056,.224,.048),(.272,.055,.224,.049),(.284,.049,.223,.05),
              (.29,.051,.221,.051),(.305,.051,.216,.052),(.312,.044,.213,.053),
              (.325,.047,.207,.053),(.339,.048,.199,.053),(.344,.043,.196,.053),
              (.352,.041,.192,.052),(.371,.041,.181,.052),(.376,.04,.178,.052))],
              knit,arms,n=56)
        for i,v in enumerate(sleeve.data.vertices):
            a=tau*(i%56)/56
            z=v.co.z
            bunch = max(0., 1-abs(z-.214)/.15)
            fold = (.0027*sin(5*a+8*z+s)+.002*sin(11*a-14*z+s))*(.6+bunch)
            v.co.x+=cos(a)*fold
            v.co.y+=sin(a)*fold
            v.co.z += .012*sin(2*a+15*z+s) + .017*bunch*cos(a-17*z+s) + s*.017*z
            if z > .34:
                v.co.z += s*.33*(v.co.x-s*.187)
        oval('Palm', (s*.042,.037+s*.009,.557),(.046,.021,.024),skin,arms).rotation_euler.y=s*.55
        for i in range(4):
            z=.551+i*.012
            stroke('Finger', [(s*.042,.035+s*.011,z-.007),
                   (s*.013,.036+s*.011,z),(-s*(.036-i*.003),.045+s*.011,z-.003),
                   (-s*.051,.046+s*.011,z-.012)],.0067,skin,arms)
        stroke('Thumb', [(s*.064,.031,.548),(s*.042,.014,.547),
                          (s*.013,.013,.541)],.01,skin,arms)
    bracelet = pivot('Sports watch', (-.096,.038,.49), arms)
    bracelet.rotation_euler.y=.64
    loft('Band', [(-.016,.025,.024),(-.014,.027,.026),(.014,.026,.024),
                  (.016,.024,.023)], waist, bracelet)
    box('Watch', (0,-.024,0),(.027,.012,.033), gold,.005,bracelet)
    box('Face', (0,-.031,0),(.024,.003,.03), hair,.001,bracelet)

    # Periodic keyed rotations around anatomical pivots. Feet stay rooted on the mat.
    for f in range(0,frames+1,3):
        t = tau*f/frames
        # Linger gently at full extension, then release weight towards the other side.
        sway = (sin(t+.3) + .065*sin(3*(t+.3))) / .935
        breath = sin(2*t-.25)
        hips.rotation_euler.z = radians(-8)
        spine.rotation_euler = (radians(-1.5+breath), radians(9.0*sway), radians(-3*sway))
        rib.rotation_euler = (radians(-1.5), radians(2.5*sin(t+.2)), radians(-2*sway))
        head.rotation_euler = (radians(5+3.4*breath), radians(3-2*sin(t+.07)), radians(-2-8*cos(t)))
        arms.rotation_euler = (radians(-4+3.7*breath), radians(5.2*sin(t+.14)), radians(-5+3*sin(t)))
        arms.location.z = .133+.005*breath
        drape.value = .95*sway
        drape.keyframe_insert(data_path='value',frame=f+1)
        for joint in (spine,rib,head,arms):
            joint.keyframe_insert(data_path='rotation_euler',frame=f+1)
        arms.keyframe_insert(data_path='location',frame=f+1)
    for joint in (spine,rib,head,arms):
        for curve in joint.animation_data.action.fcurves:
            curve.modifiers.new('CYCLES')
            for key in curve.keyframe_points:
                key.interpolation = 'LINEAR'
