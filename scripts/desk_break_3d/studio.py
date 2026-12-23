"""Blender 4.5. Run with -- OUTPUT [preview|save|render|plate|coast-preview|coast]"""

import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from desk import add_desk
from foliage import add_plant
from shapes import material, box, color, mesh, woven
from stretch import add_athlete


args = sys.argv[sys.argv.index('--')+1:]
folder = Path(args[0]).resolve()
folder.mkdir(exist_ok=True, parents=True)
mode = args[1] if len(args)>1 else 'preview'
coast = mode in ('coast-preview', 'coast')
plate = mode == 'plate' or coast
frames = 123 if coast else 180
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 14 if mode == 'preview' else 20
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 2
scene.cycles.sample_clamp_indirect = 5
scene.cycles.seed = 3
scene.render.use_persistent_data = True
scene.render.resolution_x, scene.render.resolution_y = (1200 if coast else 960,600)
scene.render.fps = 24
scene.render.resolution_percentage = 80 if mode == 'preview' else 100
scene.frame_start, scene.frame_end = 1,frames
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -.58
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.image_settings.compression=15
scene.render.film_transparent=False
config = bpy.context.preferences.addons['cycles'].preferences
for backend in ('OPTIX','CUDA','METAL','HIP'):
    try:
        config.compute_device_type=backend
        config.get_devices()
    except TypeError:
        continue
    if any(d.type==backend for d in config.devices):
        for d in config.devices:
            d.use = d.type==backend
        scene.cycles.device='GPU'
        scene.cycles.denoiser='OPENIMAGEDENOISE'
        scene.cycles.denoising_use_gpu=True
        break


def group(name):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[name]


def light(name, kind, loc, target, size, energy, tint):
    data = bpy.data.lights.new(name,kind)
    data.energy, data.color = energy, tint
    if kind=='SUN':
        data.angle = size
    else:
        data.shape, data.size = 'DISK', size
    o = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    if coast:
        o.visible_glossy=False


def curtain(side, anchor):
    linen = woven(material('Muslin', 'cfc5af', .83), 210, .52, .0008)
    nodes,links=linen.node_tree.nodes,linen.node_tree.links
    diffuse=nodes['Principled BSDF']
    transmit=nodes.new('ShaderNodeBsdfTranslucent')
    transmit.inputs[0].default_value=color('e4d9c9')
    mix=nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value=.36
    links.new(diffuse.outputs[0],mix.inputs[1])
    links.new(transmit.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes['Material Output'].inputs['Surface'])
    verts,faces=[],[]
    for i in range(161):
        t=i/160
        a=t*math.tau*7.5+.74*math.sin(t*14)
        for j in range(18):
            v=j/17
            x=anchor-side*(t*(.56+.122*(1-v))+.021*math.sin(v*6+t))
            y=.872+.065*math.cos(a+.65*v)+.027*math.sin(5*v+3*t)+.012*math.cos(2*a)
            verts.append((x,y,.012+v*2.96+.028*math.sin(a)*(1-v)))
            k=len(verts)-1
            if i and j:
                faces.append((k-19,k-1,k,k-18))
    panel=mesh('Curtain',verts,faces,linen,subd=1)
    panel.shape_key_add(name='Rest')
    wind=panel.shape_key_add(name='Breeze')
    for p in wind.data:
        z=p.co.z
        p.co.x+=side*.048*math.sin(2.3*z+.5)*(1-z/3)
        p.co.y-=.15*(1-z/3)**2
    for f in range(0,frames+1,6):
        wind.value=.5+.49*math.sin(math.tau*f/frames+side)
        wind.keyframe_insert(data_path='value',frame=f+1)


def room():
    wall = material('Mineral plaster','655d52',.82)
    trim = material('Anodised bronze','463b35',.38,.46)
    seal = material('Window gasket','1d1c1a')
    oak = material('Smoked oak','79503a')
    box('Floor',(0,-1,-.06),(12,10,.12),oak)
    box('West',(-2,-2,1.65),(.15,6.2,3.3),wall)
    box('Wall',(-1.56,1.12,1.65),(1.19,.2,3.3),wall)
    box('East',(2.6,1.1,1.65),(.96,.2,3.3),wall)
    box('Lintel',(.61,1.1,3.12),(3.55,.2,.6),wall)
    box('Parapet',(.53,1.1,.264),(3.2,.17,.53),wall)
    box('Sill',(.55,1.01,.555),(3.23,.42,.057),oak,.008)
    for x in (-.97,-.244,1.164,2.1):
        box('Window jamb',(x,1.107,1.705),(.048,.126,2.27),trim,.004)
        box('Glazing strip',(x,1.159,1.705),(.064,.018,2.27),seal,.003)
        box('Chamfer',(x+.02,1.038,1.705),(.003,.005,2.26),oak,.001)
    for z in (.61,2.46,2.8):
        box('Transom',(.57,1.114,z),(3.15,.093,.043),trim,.004)
    curtain(-1,-1.134)
    curtain(1,1.926)
    box('Mat',(.516,-.16,.012),(1.52,.666,.023),material('Mat','31524f'),.011)


def vista():
    # A distant photo plate on a plane perpendicular to the initial camera axis.
    # The lens supplies blur and the rig supplies real foreground parallax.
    source=Path(__file__).resolve().parents[2]/'public/images/cities/fullscreen/f7e83bac24cdea86b3e6.webp'
    img=bpy.data.images.load(str(source))
    img.pack()
    img.filepath='//'+source.name
    m=material('Toronto • late light','ffd7a4')
    nodes,links=m.node_tree.nodes,m.node_tree.links
    tex=nodes.new('ShaderNodeTexImage')
    tex.image=img
    tex.extension='EXTEND'
    coords=nodes.new('ShaderNodeTexCoord')
    uv=nodes.new('ShaderNodeSeparateXYZ')
    links.new(coords.outputs['Generated'],uv.inputs[0])
    xz=nodes.new('ShaderNodeCombineXYZ')
    links.new(uv.outputs['X'],xz.inputs['X'])
    links.new(uv.outputs['Z'],xz.inputs['Y'])
    links.new(xz.outputs[0],tex.inputs[0])
    # Cool the overhead light, preserving the warm horizon and soft sun bloom.
    tint=nodes.new('ShaderNodeValToRGB')
    stops=tint.color_ramp.elements
    stops[0].position=.48
    stops[0].color=(.5,.65,.74,1)
    stops[1].position=.976
    stops[1].color=(.23,.4,.55,1)
    stops.new(.757).color=(1,.91,.8,1)
    links.new(uv.outputs['Z'],tint.inputs[0])
    toning=nodes.new('ShaderNodeVectorMath')
    toning.operation='MULTIPLY'
    links.new(tex.outputs[0],toning.inputs[0])
    links.new(tint.outputs[0],toning.inputs[1])
    radius=nodes.new('ShaderNodeVectorMath')
    radius.operation='DISTANCE'
    links.new(xz.outputs[0],radius.inputs[0])
    radius.inputs[1].default_value=(.611,.762,0)
    flare=nodes.new('ShaderNodeValToRGB')
    stops=flare.color_ramp.elements
    stops[0].color=(25,12,3,1)
    stops[1].position=.27
    stops[1].color=(0,0,0,1)
    stops.new(.02).color=(3,.99,.24,1)
    stops.new(.065).color=(.68,.25,.058,1)
    stops.new(.145).color=(.17,.054,.019,1)
    links.new(radius.outputs['Value'],flare.inputs[0])
    sun=nodes.new('ShaderNodeVectorMath')
    sun.operation='ADD'
    links.new(toning.outputs[0],sun.inputs[0])
    links.new(flare.outputs[0],sun.inputs[1])
    glow=nodes.new('ShaderNodeEmission')
    glow.inputs['Strength'].default_value=2.65
    links.new(sun.outputs[0],glow.inputs[0])
    links.new(glow.outputs[0],nodes['Material Output'].inputs[0])
    w=9.45
    h=w*img.size[1]/img.size[0]
    skyline=mesh('Sunset skyline',[(-w/2,0,-h/2),(w/2,0,-h/2),(w/2,0,h/2),(-w/2,0,h/2)],[(0,1,2,3)],m)
    skyline.location=(-1.31,10.56,-1.664)
    skyline.rotation_euler.z=.21
    skyline.visible_shadow=False
    skyline.visible_diffuse=False
    skyline.visible_glossy=False


scene.world=bpy.data.worlds.new('Daylight')
scene.world.color=(.032,.047,.081)
if coast:
    from coast import morning
    morning(group, light, frames)
else:
    group('01 | Studio')
    room()
    group('02 | Writing desk')
    add_desk(-.712,.338)
    group('03 | Strelitzia')
    add_plant(-1.526,.113,0,1.39)
    add_plant(1.671,-1.78,0,1.18)
    group('04 | Toronto')
    vista()
    if not plate:
        group('05 | Stretch')
        add_athlete(.548,-.16,frames)
    group('06 | Light and camera')
    light('Window sun','SUN',(.55,5,1.75),(0,0,1.25),.078,9.5,(1,.6,.29))
    light('Sunlit glass','AREA',(.94,.92,1.67),(.54,-.12,1.3),.64,240,(1,.45,.18))
    light('Cool fill','AREA',(-1,-2.3,2.8),(.55,0,1.22),3.5,31,(.55,.77,1))
    light('Sky','AREA',(-.5,.56,2.6),(.6,0,1.56),2.5,36,(.87,.92,1))
cam=bpy.data.cameras.new('Terrace 51 mm' if coast else 'Studio 64 mm')
camera=bpy.data.objects.new('Hero',cam)
bpy.context.collection.objects.link(camera)
target=Vector((.12,-.16,1.399))
cam.lens=64
cam.dof.use_dof=True
cam.dof.aperture_fstop=1.6 if plate else 2.2
cam.dof.aperture_blades=9
if coast:
    target = Vector((0,0,1.36))
    # Leave overscan on the sides for phones with shorter displays.
    cam.lens=51.2
    cam.shift_x=-.036
    cam.dof.aperture_fstop=3.0
for f in range(0,frames+1,1 if coast else 6):
    phase=math.tau*f/frames
    # Reduce parallax to match the locked-off live action camera.
    move = .32 if plate else 1.
    camera.location=(1.12+.085*move*math.sin(phase),-4.8-.08*move*math.cos(phase),1.33+.01*move*math.sin(phase))
    if coast:
        camera.location=(.07*math.sin(phase),-4.7+.055*math.cos(phase),1.24+.009*math.sin(phase))
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    cam.dof.focus_distance=(Vector((.548,-.16,1.65))-camera.location).length
    camera.keyframe_insert(data_path='location',frame=f+1)
    camera.keyframe_insert(data_path='rotation_euler',frame=f+1)
    cam.dof.keyframe_insert(data_path='focus_distance',frame=f+1)
scene.camera=camera
scene.use_nodes=True
tree=scene.node_tree
glow=tree.nodes.new('CompositorNodeGlare')
glow.glare_type='FOG_GLOW'
glow.quality='MEDIUM'
glow.inputs['Threshold'].default_value=1.8
glow.inputs['Strength'].default_value=.5
glow.inputs['Size'].default_value=.8
tree.links.new(tree.nodes['Render Layers'].outputs[0],glow.inputs[0])
tree.links.new(glow.outputs[0],tree.nodes['Composite'].inputs[0])
scene.render.filepath='//frames/studio-'
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
if mode in ('render', 'save', 'plate', 'coast'):
    for m in bpy.data.materials:
        if m.use_nodes and m.node_tree.nodes.get('Principled BSDF'):
            m.diffuse_color=m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.overlay.show_overlays=False
            view.shading.color_type='MATERIAL'
            view.region_3d.view_perspective='CAMERA'
            view.region_3d.view_camera_zoom=10
    project = 'Coast.blend' if coast else ('DeskRoom.blend' if plate else 'DeskBreak.blend')
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/project),compress=True)
    if mode in ('render', 'plate', 'coast'):
        bpy.ops.render.render(animation=True)
else:
    for f in ((1, frames//2) if coast else (1,46,136)):
        scene.frame_set(f)
        scene.render.filepath=str(folder/f'preview-{f}.png')
        bpy.ops.render.render(write_still=True)
