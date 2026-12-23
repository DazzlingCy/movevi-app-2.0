"""Build the two MOVEVI athletes with the MPFB Blender extension.

Requires Blender 4.5+, MPFB 2.0.18 enabled, and the extracted CC0 system assets
from https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html.
Download 09.asf, 09_01.amc, 09_07.amc, 113.asf and 113_23.amc from
https://mocap.cs.cmu.edu/subjects/{subject}/{filename} into the motion directory.

Use the straight-on portrait sheet derived from the approved two-character concept.
blender --background --offline-mode --disable-autoexec --python scripts/build-run-scene-characters.py -- system-assets-dir motion-dir portrait-sheet.png output-dir
"""

import importlib
import math
import re
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_scene_athlete_art import apply_running_kit, paint_face, rig_bob, sculpt_face, shade_hair
from run_scene_mocap import read_motion


FPS = 30
FORWARD = Vector((0, -1, 0))
UP = Vector((0, 0, 1))
RIGHT = Vector((1, 0, 0))


def basis_before_rotation(bone):
    rest = bone.bone.matrix_local
    if bone.parent:
        return bone.parent.matrix @ bone.parent.bone.matrix_local.inverted() @ rest
    return rest


def orient(bone, rotation):
    before = basis_before_rotation(bone).to_quaternion()
    bone.rotation_quaternion = before.inverted() @ rotation
    bpy.context.view_layer.update()


def bend_chain(upper, lower, target, pole):
    origin = upper.head.copy()
    axis = target - origin
    minimum = abs(upper.length - lower.length) + .004
    height = max(minimum, min(axis.length, upper.length + lower.length - .003))
    axis.normalize()
    bend = pole - axis * pole.dot(axis)
    bend.normalize()
    along = (upper.length ** 2 - lower.length ** 2 + height ** 2) / (2 * height)
    offset = math.sqrt(max(0, upper.length ** 2 - along ** 2))
    knee = origin + axis * along + bend * offset
    for bone, direction in ((upper, knee - origin), (lower, origin + axis * height - knee)):
        previous = basis_before_rotation(bone).to_quaternion()
        aim = (previous @ Vector((0, 1, 0))).rotation_difference(direction)
        orient(bone, aim @ previous)


def ease_between(start, end, value):
    t = min(1, max(0, (value - start) / (end - start)))
    return t * t * (3 - 2 * t)


# The frame ranges trim the lead-in and lead-out from the original performances.
# The uphill clip adapts a separate running take to the scene's grade.
CAPTURES = {
    "Stretch": ("113_23", 20, 920, 7.5),
    "Run": ("09_07", 30, 120, .84),
    "Climb": ("09_01", 16, 104, .92),
}


def body_frame(side, up):
    side = side.normalized()
    back = up.cross(side).normalized()
    return Matrix((side, back, side.cross(back))).transposed().to_quaternion()


def aim_bone(bone, direction):
    basis = basis_before_rotation(bone).to_quaternion()
    orient(bone, (basis @ Vector((0, 1, 0))).rotation_difference(direction) @ basis)


def prepare_capture(folder, name):
    trial, start, end, duration = CAPTURES[name]
    source = read_motion(folder, trial)[start:end + 1]
    stretch = name == "Stretch"
    root_start = source[0]["root"].copy()
    drift = source[-1]["root"] - root_start
    drift.z = 0
    if stretch:
        across = sum((pose["lhipjoint"] - pose["rhipjoint"] for pose in source), Vector())
        forward = across.cross(UP)
        drift.zero()
    else:
        forward = drift
    yaw = math.atan2(forward.x, -forward.y)
    align = Quaternion(UP, -yaw)
    root_start.z = 0
    for idx, pose in enumerate(source):
        origin = root_start + drift * (idx / (len(source) - 1))
        for joint, point in pose.items():
            pose[joint] = align @ (point - origin)

    # Close the cycle by fading out differences between equivalent phases.
    # Stretching uses a full return to rest with a brief settle at the seam.
    difference = {joint: source[-1][joint] - point for joint, point in source[0].items()}
    frames = round(duration * FPS)
    for frame in range(frames + 1):
        progress = frame / frames
        if stretch:
            progress = ease_between(0, .14, progress) * progress + ease_between(.88, 1, progress) * (1 - progress)
        position = progress * (len(source) - 1)
        first = int(position)
        second = min(first + 1, len(source) - 1)
        correction = ease_between(.76, 1, progress)
        yield {
            joint: point.lerp(source[second][joint], position - first) - difference[joint] * correction
            for joint, point in source[first].items()
        }


def set_hand_pose(hand, fingers, pose, side, stretch):
    palm = (pose[side + "hand"] - pose[side + "wrist"]).normalized()
    forearm = (pose[side + "wrist"] - pose[side + "humerus"]).normalized()
    aim_bone(hand, palm.lerp(forearm, .45 if stretch else .7))
    for finger, axis, angle in fingers:
        finger.rotation_quaternion = Quaternion(axis, angle * (.20 if stretch else 1))


def finger_curl(bone, bones, kind, segment, side):
    suffix = "." + side
    across = (bones["index1" + suffix].bone.head_local - bones["pinky1" + suffix].bone.head_local).normalized()
    middle = bones["middle1" + suffix].bone
    forward = (middle.tail_local - middle.head_local).normalized()
    inward = forward.cross(across).normalized() * (1 if side == "L" else -1)
    direction = (bone.bone.tail_local - bone.bone.head_local).normalized()
    curl = inward - .50 * across if kind == "thumb" else inward
    axis = bone.bone.matrix_local.to_quaternion().inverted() @ direction.cross(curl).normalized()
    angle = (.48, .86, .58)[segment - 1] * (.46 if kind == "thumb" else 1)
    return bone, axis, angle


def bake_clip(rig, name, captures):
    stretch = name == "Stretch"
    climb = name == "Climb"
    grade = .14 if climb else 0
    poses = list(prepare_capture(captures, name))
    action = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = action
    bones = rig.pose.bones
    fingers = {side: [] for side in "lr"}
    for bone in bones:
        bone.rotation_mode = "QUATERNION"
        match = re.fullmatch(r"(thumb|index|middle|ring|pinky)([1-4])\\.([LR])", bone.name)
        if match:
            kind, segment, side = match.groups()
            fingers[side.lower()].append(finger_curl(bone, bones, kind, int(segment), side))

    reference = poses[0]
    source_leg = (reference["lfemur"] - reference["lhipjoint"]).length + (reference["ltibia"] - reference["lfemur"]).length
    scale = (bones["thigh.L"].length + bones["shin.L"].length) / source_leg
    middle = sum((pose["root"] for pose in poses), Vector()) / len(poses)
    foot_floor = min(pose[side + "toes"].z for pose in poses for side in "lr")
    stride_scale = .73 if climb else .84
    tilt = Quaternion(RIGHT, math.atan(grade))
    previous_pose = {}

    for frame, pose in enumerate(poses):
        for bone in bones:
            bone.rotation_quaternion = Quaternion()
        offset = (pose["root"] - middle) * scale
        offset.x *= .8
        offset.y *= .3 if stretch else stride_scale
        offset.z = offset.z * .83 - (.012 if stretch else .043)
        root = bones["root"]
        root.location = root.bone.matrix_local.to_quaternion().inverted() @ offset
        bpy.context.view_layer.update()

        pelvis = body_frame(pose["lhipjoint"] - pose["rhipjoint"], pose["lowerback"] - pose["root"])
        shoulders = pose["lclavicle"] - pose["rclavicle"]
        torso = body_frame(shoulders, pose["thorax"] - pose["lowerback"])
        chest = body_frame(shoulders, pose["upperneck"] - pose["upperback"])
        for part, rotation in (("hips", Quaternion().slerp(pelvis, .78)), ("spine", torso), ("chest", chest)):
            bone = bones[part]
            orient(bone, tilt @ rotation @ bone.bone.matrix_local.to_quaternion())
        aim_bone(bones["neck"], pose["upperneck"] - pose["lowerneck"])
        aim_bone(bones["head"], pose["head"] - pose["upperneck"])

        # A small, delayed follow-through uses the measured head movement.
        delayed = poses[(frame - 3) % (len(poses) - 1)]
        head_travel = (pose["head"] - pose["upperneck"]) - (delayed["head"] - delayed["upperneck"])
        for side, sign in (("L", 1), ("R", -1)):
            if hair := bones.get(f"hair.{side}"):
                hair.rotation_quaternion = (
                    Quaternion(RIGHT, head_travel.y * .065)
                    @ Quaternion(UP, head_travel.x * .045 + sign * offset.z * .65)
                )

        for side, sign in (("l", 1), ("r", -1)):
            suffix = "." + side.upper()
            thigh, shin, foot = (bones[part + suffix] for part in ("thigh", "shin", "foot"))
            ankle = foot.bone.head_local.copy()
            foot_rotation = foot.bone.matrix_local.to_quaternion()
            captured_ankle = pose[side + "tibia"]
            if stretch:
                ankle.x += sign * .025
            else:
                ankle.x += (captured_ankle.x - middle.x) * scale * .32 - sign * .035
                ankle.y += (captured_ankle.y - middle.y) * scale * stride_scale
                source_foot = pose[side + "foot"] - captured_ankle
                # Set the lowest point of the shoe on the grade at contact.
                # Preserve the captured toe clearance for the swing phase.
                rest_axis = foot.bone.tail_local - foot.bone.head_local
                pitch = (
                    math.atan2(source_foot.z, -source_foot.y)
                    - math.atan2(rest_axis.z, -rest_axis.y)
                )
                roll_off = Quaternion(RIGHT, -pitch - math.atan(grade))
                toe = roll_off @ Vector((0, -.16, -ankle.z))
                heel = roll_off @ Vector((0, .055, -ankle.z))
                clearance = max(0, (pose[side + "toes"].z - foot_floor) * scale - .016)
                # A lifted toe at heel strike follows the heel's clearance.
                contact = min(clearance, max(0, (captured_ankle.z - foot_floor) * scale - ankle.z + .008)) if pitch > 0 else clearance
                ankle.z = contact - grade * ankle.y - min(toe.z + grade * toe.y, heel.z + grade * heel.y)
                foot_rotation = roll_off @ foot_rotation

            knee_direction = (pose[side + "femur"] - pose[side + "hipjoint"]).normalized()
            knee_pole = FORWARD.lerp(knee_direction, .64)
            bend_chain(thigh, shin, ankle, knee_pole)
            orient(foot, foot_rotation)

            upper, lower, hand = (bones[part + suffix] for part in ("upper_arm", "forearm", "hand"))
            aim_bone(upper, tilt @ (pose[side + "humerus"] - pose[side + "clavicle"]))
            aim_bone(lower, tilt @ (pose[side + "wrist"] - pose[side + "humerus"]))
            set_hand_pose(hand, fingers[side], pose, side, stretch)

        root.keyframe_insert(data_path="location", frame=frame)
        for bone in bones:
            if bone.name == "root":
                continue
            rotation = bone.rotation_quaternion.copy()
            if bone.name in previous_pose:
                rotation.make_compatible(previous_pose[bone.name])
            bone.rotation_quaternion = rotation
            previous_pose[bone.name] = rotation
            bone.keyframe_insert(data_path="rotation_quaternion", frame=frame)

    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, action)
    track.mute = True


def surface(name, color, roughness):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return material


def finish_material(obj, roughness, cutout=None):
    material = obj.data.materials[0]
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = roughness
    alpha = shader.inputs["Alpha"]
    if not alpha.is_linked:
        return
    source = alpha.links[0].from_socket
    links.remove(alpha.links[0])
    if cutout is not None:
        threshold = nodes.new("ShaderNodeMath")
        threshold.operation = "GREATER_THAN"
        threshold.inputs[1].default_value = cutout
        links.new(source, threshold.inputs[0])
        links.new(threshold.outputs[0], alpha)


def grade_skin(body):
    finish_material(body, .61)
    shader = body.data.materials[0].node_tree.nodes.get("Principled BSDF")
    image = shader.inputs["Base Color"].links[0].from_node.image
    image.scale(1024, 1024)
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgba = pixels.reshape((-1, 4))
    rgb = rgba[:, :3]
    lightness = rgb @ np.array([.29, .59, .12])
    # Preserve the painted features while softening their contrast under the key light.
    rgb[:] = np.clip(.70 * rgb + .30 * lightness[:, None], 0, 1)
    rgba[:, 3] = 1
    image.pixels.foreach_set(pixels)
    image.update()


def rename_skeleton(rig):
    names = {
        "Root": "root", "pelvis": "hips",
        "spine_01": "spine", "spine_03": "chest", "neck_01": "neck",
    }
    for side in "lr":
        suffix = "." + side.upper()
        for source, target in (("upperarm", "upper_arm"), ("lowerarm", "forearm"),
                               ("hand", "hand"), ("thigh", "thigh"),
                               ("calf", "shin"), ("foot", "foot")):
            names[source + "_" + side] = target + suffix
        for kind in ("thumb", "index", "middle", "ring", "pinky"):
            for index in range(1, 4):
                names[f"{kind}_{index:02d}_{side}"] = f"{kind}{index}{suffix}"
    for original, name in names.items():
        rig.data.bones[original].name = name

def export_athlete(services, assets, captures, portrait, output, female):
    human, targets, exporter = services
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    bpy.context.scene.render.fps = FPS
    preset = targets.get_default_macro_info_dict()
    preset.update(gender=.06 if female else .94, age=.34, muscle=.57 if female else .62,
                  weight=.41 if female else .46, proportions=.55,
                  race={"asian": 1.0, "african": 0.0, "caucasian": 0.0})
    body = human.create_human(macro_detail_dict=preset)
    target_folder = Path(importlib.import_module(targets.__module__).__file__).parents[1] / "data/targets"
    sculpt_face(body, targets, target_folder, female)
    rig = human.add_builtin_rig(body, "game_engine")
    rig.name = "Athlete"
    skin = "young_asian_female" if female else "young_asian_male"
    human.set_character_skin(str(assets / "skins" / skin / f"{skin}.mhmat"), body, skin_type="GAMEENGINE")
    grade_skin(body)

    def attach(directory, name, category):
        mesh = assets / directory / name / f"{name}.mhclo"
        return human.add_mhclo_asset(str(mesh), body, asset_type=category,
                                     material_type="GAMEENGINE", subdiv_levels=0)

    eyes = attach("eyes", "high-poly", "Eyes")
    eye_texture = bpy.data.images.load(str(assets / "eyes/materials/brown_eye.png"), check_existing=True)
    eye_material = eyes.data.materials[0]
    eye_shader = eye_material.node_tree.nodes.get("Principled BSDF")
    eye_shader.inputs["Base Color"].links[0].from_node.image = eye_texture
    finish_material(eyes, .34)
    brows = attach("eyebrows", "eyebrow005" if female else "eyebrow009", "Eyebrows")
    lashes = attach("eyelashes", "eyelashes01", "Eyelashes")
    hair = attach("hair", "bob02" if female else "short02", "Hair")
    finish_material(brows, .78, .43)
    finish_material(lashes, .78, .43)
    finish_material(hair, .68, .32)
    shade_hair(hair, female)
    clothing = attach("clothes", "male_casualsuit05" if female else "male_casualsuit04", "Clothes")
    leggings = attach("clothes", "female_sportsuit01", "Clothes") if female else None
    shoes = attach("clothes", "shoes02", "Clothes")
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    apply_running_kit(body, rig, clothing, shoes, leggings, female, surface)
    exporter.bake_modifiers_remove_helpers(body, bake_masks=True, remove_helpers=True)
    paint_face(body, eyes, portrait, female)
    rename_skeleton(rig)
    if female:
        rig_bob(rig, hair)

    resized = {}
    for mesh in rig.children:
        if mesh.type != "MESH":
            continue
        for polygon in mesh.data.polygons:
            polygon.use_smooth = True
        for material in mesh.data.materials:
            if not material or not material.use_nodes:
                continue
            for node in material.node_tree.nodes:
                if node.type != "TEX_IMAGE" or node.image is None:
                    continue
                image = node.image
                if image in resized:
                    node.image = resized[image]
                    continue
                width, height = image.size
                maximum = 1024 if mesh == body else 512
                if max(width, height) > maximum:
                    ratio = maximum / max(width, height)
                    width, height = round(width * ratio), round(height * ratio)
                    image.scale(width, height)
                    pixels = np.empty(len(image.pixels), dtype=np.float32)
                    image.pixels.foreach_get(pixels)
                    texture = bpy.data.images.new(f"{image.name} Web", width, height, alpha=True)
                    texture.colorspace_settings.name = image.colorspace_settings.name
                    texture.pixels.foreach_set(pixels)
                    texture.update()
                    texture.pack()
                    resized[image] = texture
                    node.image = texture
                else:
                    image.pack()

    for name in (("Stretch", "Climb") if female else ("Run",)):
        bake_clip(rig, name, captures)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(0)
    bpy.ops.export_scene.gltf(
        filepath=str(output), export_format="GLB", export_animation_mode="NLA_TRACKS",
        export_morph=False, export_skins=True, export_image_format="JPEG", export_jpeg_quality=90,
    )


if __name__ == "__main__":
    assets, captures, portrait_path, target = map(Path, sys.argv[sys.argv.index("--") + 1:])
    package = next((key for key in bpy.context.preferences.addons.keys() if key.split(".")[-1] == "mpfb"), None)
    if not package:
        raise RuntimeError("Enable the MPFB Blender extension before running the asset build")
    services = tuple(getattr(importlib.import_module(f"{package}.services.{name.lower()}"), name)
                     for name in ("HumanService", "TargetService", "ExportService"))
    target.mkdir(parents=True, exist_ok=True)
    portrait = bpy.data.images.load(str(portrait_path))
    export_athlete(services, assets, captures, portrait, target / "athlete-woman.glb", True)
    export_athlete(services, assets, captures, portrait, target / "athlete-man.glb", False)
