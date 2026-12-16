"""Reimport the delivered binary meshes and render paired Cycles inspection views.

Run with blender --background --python-exit-code 1 --python verify_renders.py.
Optional names following -- select individual stations.
"""

import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ("etch-chamber-fdc", "pecvd-chamber-doe", "bridge-hardware")
BRIDGE_ROLES = {
    "generac": ("Generac_PM820", (.62, -1, .68)),
    "usc": ("USC_Picking_Bin", (.48, -1, .56)),
    "vindeep": ("Vindeep_Calibration_Bench", (.33, -1, .42)),
    "larsen": ("LT_Weld_Crawler", (.79, -1, .49)),
    "banco": ("Banco_Brazing_Fixture", (.72, -1, .78)),
}


def softbox(name, position, target, power, width, height, color):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.shape, data.size, data.size_y = power, "RECTANGLE", width, height
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


def frame(camera, meshes, direction, aspect):
    bpy.context.view_layer.update()
    rotation = (-direction).to_track_quat("-Z","Y")
    u, v = rotation @ Vector((1,0,0)), rotation @ Vector((0,1,0))
    us, vs, ds = [], [], []
    # Actual vertices prevent empty corners of an oblique bounds box adding margins.
    for obj in meshes:
        transform = obj.matrix_world
        for vertex in obj.data.vertices:
            point = transform @ vertex.co
            us.append(point.dot(u))
            vs.append(point.dot(v))
            ds.append(point.dot(direction))
    center = (u * ((max(us)+min(us))*.5) + v * ((max(vs)+min(vs))*.5)
              + direction * ((max(ds)+min(ds))*.5))
    camera.location = center+direction*22
    camera.rotation_euler = rotation.to_euler()
    camera.data.ortho_scale = 1.15*max(max(us)-min(us),(max(vs)-min(vs))*aspect)


def use_gpu(scene):
    preferences = bpy.context.preferences.addons["cycles"].preferences
    try:
        preferences.compute_device_type = "CUDA"
        preferences.refresh_devices()
        devices = [device for device in preferences.devices if device.type == "CUDA"]
    except (RuntimeError, TypeError):
        devices = []
    if devices:
        for device in preferences.devices:
            device.use = device in devices
        scene.cycles.device = "GPU"


def render_pair(name, studio=False, selected_role=None, large_output=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "media" / (name+".glb")))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type=="MESH"]
    movable = [obj for obj in bpy.context.scene.objects if "explode" in obj]
    if not meshes or not movable:
        raise RuntimeError("Missing selectable geometry or exploded travel in "+name)
    scene = bpy.context.scene
    scene.render.engine = os.getenv("PROCESS_LAB_STILL_ENGINE", "CYCLES")
    full_resolution = studio or name != "bridge-hardware"
    samples = int(os.getenv("PROCESS_LAB_RENDER_SAMPLES", "32" if full_resolution else "18"))
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = samples
        if full_resolution:
            use_gpu(scene)
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 5
    else:
        scene.eevee.taa_render_samples = samples
    scene.render.resolution_x, scene.render.resolution_y = (
        (7680, 4320) if large_output else (3840, 2160) if full_resolution else (1000, 760)
    )
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Neutral industrial light tent")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value, bg.inputs[1].default_value = ((.50,.57,.68,1),.48)
    bpy.ops.mesh.primitive_plane_add(size=300, location=(0,0,-.011))
    floor = bpy.data.materials.new("Charcoal photo sweep")
    floor.diffuse_color = (.027,.044,.059,1)
    if selected_role == "banco":
        floor.use_nodes = True
        shader = floor.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (.034,.048,.067,1)
        shader.inputs["Roughness"].default_value = .63
    bpy.context.object.data.materials.append(floor)
    softbox("Long key",(-4,-5,7),(0,0,1.5),1100,5,7,(.95,.97,1))
    softbox("Silver rim",(3,4,7),(0,0,2),1400,3,6,(.77,.86,1))
    softbox("Warm bounce",(5,-3,3.4),(0,0,1.8),600,4,5,(1,.86,.70))
    softbox("Top strip",(-1,3,8),(0,0,1),950,5,2,(1,.95,.86))
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    scene.camera = camera
    direction = Vector((.40,-1,.35) if name!="bridge-hardware" else (.25,-1,.74)).normalized()
    output = ROOT / "artifacts-qa"
    output.mkdir(exist_ok=True)
    if studio:
        scene.render.image_settings.file_format = "JPEG"
        scene.render.image_settings.quality = 96
        stations = {role: bpy.data.objects[group_name] for role, (group_name, _) in BRIDGE_ROLES.items()}
        for role, (_, direction) in BRIDGE_ROLES.items():
            if selected_role and role != selected_role:
                continue
            root = stations[role]
            for other in stations.values():
                for child in other.children_recursive:
                    child.hide_render = other != root
            root.location = (0, 0, 0)
            detail = [obj for obj in root.children_recursive if obj.type == "MESH"]
            for state in (("studio",) if large_output else ("studio", "exploded")):
                if state == "exploded":
                    for obj in root.children_recursive:
                        if "explode" in obj:
                            x, y, z = obj.get("inspectionTravel", obj["explode"])
                            obj.location += Vector((x, -z, y))
                frame(camera, detail, Vector(direction).normalized(), 16 / 9)
                scene.render.filepath = str(Path(large_output).resolve() if large_output else
                                            output / f"bridge-{role}-{state}.jpg")
                bpy.ops.render.render(write_still=True)
        return
    for state in ("closed", "exploded"):
        if state == "exploded":
            for obj in movable:
                # Three.js x/y/z -> Blender x/-z/y. Parenting compounds travel.
                x,y,z = obj.get("inspectionTravel", obj["explode"])
                obj.location += Vector((x,-z,y))
        frame(camera,meshes,direction,scene.render.resolution_x/scene.render.resolution_y)
        scene.render.filepath = str(output / f"{name}-{state}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    names = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else ASSETS
    if names[0:1] == ["banco-studio"]:
        if len(names) > 2:
            raise ValueError("Pass at most one output path for the 8K Banco render")
        render_pair("bridge-hardware", studio=True, selected_role="banco",
                    large_output=names[1] if len(names)==2 else None)
        sys.exit(0)
    for name in names:
        if name == "bridge-studio":
            render_pair("bridge-hardware", studio=True)
            continue
        if name not in ASSETS:
            raise ValueError(f"Unknown station {name}")
        render_pair(name)
