"""Render transparent frames from the athlete GLBs for the scene WebP loops.

blender --background --disable-autoexec --python scripts/render-run-scene-motion.py -- model-dir frames-dir desk-break weekend-at-home incline-training

Encode the stretch at 20 fps and the other clips at 30 fps with:
ffmpeg -framerate FPS -i frames-dir/SCENE/%04d.png -c:v libwebp_anim -q:v 86 -pix_fmt yuva420p -loop 0 athlete-SCENE.webp
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


# The character's ground origin is at (106, 218) in the 212 × 236 frame.
SCENES = {
    "desk-break": ("athlete-woman", "Stretch", .02, 96, 20),
    "weekend-at-home": ("athlete-man", "Run", 1.06, 95, 30),
    "incline-training": ("athlete-woman", "Climb", 1.10, 95, 30),
}


def select_clip(rig, name):
    tracks = rig.animation_data.nla_tracks
    for track in tracks:
        for strip in track.strips:
            if name in (track.name, strip.name, strip.action.name):
                rig.animation_data.action = None
                for other in tracks:
                    other.mute = other != track
                return strip.frame_start, strip.frame_end
    action = bpy.data.actions.get(name)
    if not action:
        raise ValueError(f"Missing {name} animation on {rig.name}")
    for track in tracks:
        track.mute = True
    rig.animation_data.action = action
    return tuple(action.frame_range)


def area(name, location, target, power, color, size):
    light = bpy.data.lights.new(name, "AREA")
    light.energy, light.color, light.shape, light.size = power, color, "DISK", size
    obj = bpy.data.objects.new(name, light)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()


def render(model_dir, frames_dir, mode, sample):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action, do_unlink=True)
    model, clip, yaw, height, fps = SCENES[mode]
    scene = bpy.context.scene
    scene.render.fps = fps
    bpy.ops.import_scene.gltf(filepath=str(model_dir / f"{model}.glb"))
    rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
    bounds = [
        (obj.matrix_world @ Vector(point)).z
        for obj in rig.children if obj.type == "MESH"
        for point in obj.bound_box
    ]
    unit = (max(bounds) - min(bounds)) / height
    floor = min(bounds)
    rig.rotation_mode = "QUATERNION"
    rig.rotation_quaternion = Quaternion((0, 0, 1), yaw) @ rig.rotation_quaternion
    start, end = select_clip(rig, clip)

    lens = bpy.data.cameras.new("Orthographic character")
    lens.type = "ORTHO"
    lens.ortho_scale = 118 * unit
    camera = bpy.data.objects.new(lens.name, lens)
    scene.collection.objects.link(camera)
    target = Vector((0, 0, floor + 50 * unit))
    camera.location = target + Vector((0, -5, 0))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera
    stage_center = Vector((0, 0, floor + 55 * unit))
    area("Soft key", (-1.9, -3.0, 3.8), stage_center, 390, (1, .90, .80), 3.0)
    area("Frontal fill", (1.8, -2.3, 2.1), stage_center, 170, (.83, .90, 1), 3.3)
    area("Warm rim", (1.35, 1.8, 3.2), stage_center, 265, (1, .82, .65), 2.4)
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 16
    scene.render.resolution_x, scene.render.resolution_y = 212, 236
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -.2

    # Omit the duplicate last pose so the loop does not pause at the seam.
    count = max(1, round(end - start))
    if sample:
        count = 1
    folder = frames_dir / mode
    folder.mkdir(parents=True, exist_ok=True)
    for index in range(count):
        time = start + ((end - start) * .43 if sample else (end - start) * index / count)
        base = math.floor(time)
        scene.frame_set(base, subframe=time - base)
        scene.render.filepath = str(folder / f"{index:04d}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    models, frames, *modes = sys.argv[sys.argv.index("--") + 1:]
    sample = "--sample" in modes
    for mode in (mode for mode in modes if mode in SCENES):
        render(Path(models), Path(frames), mode, sample)
