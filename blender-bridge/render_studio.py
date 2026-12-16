"""Render native 7680 by 4320 photographs from the distributed Process Lab meshes.

Run with Blender in background mode and select all studies or pass study names after --.
"""

from pathlib import Path
import argparse
import os
import subprocess
import sys

import bpy
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
from verify_renders import frame, softbox

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "studio"
STUDIES = {
    "etch": ("etch-chamber-fdc", None, (1.0, -2.1, .92)),
    "deposition": ("pecvd-chamber-doe", None, (.88, -2.2, 1.07)),
    "generac": ("bridge-hardware", "Generac_PM820", (.95, -1.6, 1.05)),
    "usc": ("bridge-hardware", "USC_Picking_Bin", (.65, -1.8, 1.18)),
    "vindeep": ("bridge-hardware", "Vindeep_Calibration_Bench", (.50, -2, .62)),
    "larsen": ("bridge-hardware", "LT_Weld_Crawler", (1.12, -1.8, 1.25)),
    "banco": ("bridge-hardware", "Banco_Brazing_Fixture", (1.2, -1.6, 1.45)),
}


def finish_surfaces():
    for material in bpy.data.materials:
        if not material.use_nodes:
            continue
        tree = material.node_tree
        shader = next((node for node in tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
        if shader is None or shader.inputs["Alpha"].default_value < .96:
            continue
        roughness = shader.inputs["Roughness"].default_value
        metallic = shader.inputs["Metallic"].default_value
        coords = tree.nodes.new("ShaderNodeTexCoord")
        stretch = tree.nodes.new("ShaderNodeVectorMath")
        stretch.operation = "MULTIPLY"
        stretch.inputs[1].default_value = (18, 155, 145) if metallic > .65 else (75, 75, 75)
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 2.4
        noise.inputs["Detail"].default_value = 2.0
        tree.links.new(coords.outputs["Object"], stretch.inputs[0])
        tree.links.new(stretch.outputs["Vector"], noise.inputs["Vector"])
        variation = tree.nodes.new("ShaderNodeMapRange")
        variation.inputs["To Min"].default_value = max(.13, roughness-.065)
        variation.inputs["To Max"].default_value = min(.95, roughness+.11)
        tree.links.new(noise.outputs["Fac"], variation.inputs["Value"])
        tree.links.new(variation.outputs["Result"], shader.inputs["Roughness"])
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .20 if metallic > .65 else .14
        bump.inputs["Distance"].default_value = .004
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])


def set_stage():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.eevee.shadow_pool_size = '512'
    scene.eevee.shadow_resolution_scale = .48
    scene.render.resolution_x = 7680
    scene.render.resolution_y = 4320
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 94
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Neutral studio environment")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs[0].default_value = (.34,.42,.55,1)
    background.inputs[1].default_value = .34

    bpy.ops.mesh.primitive_plane_add(size=42,location=(0,0,-.084))
    floor = bpy.context.object
    floor.name = "Slate photography sweep"
    matte = bpy.data.materials.new("Matte charcoal slate")
    matte.use_nodes = True
    shader = matte.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (.036,.052,.070,1)
    shader.inputs["Roughness"].default_value = .67
    floor.data.materials.append(matte)
    softbox("Large neutral key",(-3.9,-4.5,6.4),(0,0,.8),1550,5.1,7.0,(.98,.99,1))
    softbox("Cool back edge",(3.4,4.2,6.2),(0,0,1.4),1900,2.1,6.2,(.73,.86,1))
    softbox("Warm side strip",(4.9,-1.3,4.1),(0,0,.95),1050,3.0,4.5,(1,.82,.65))
    softbox("Gentle face fill",(-.9,-5,2.7),(0,0,.9),310,4.0,5.0,(.88,.94,1))
    bpy.data.lights["Gentle face fill"].use_shadow = False
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    scene.camera = camera
    return scene, camera, floor


def render_tiles(scene, camera, output):
    """Render sensor-sized quadrants at full pixel density, with a crop margin."""
    width, height, padding = 3840, 2160, 32
    tile_dir = ROOT / ".runtime" / "studio-tiles" / output.stem
    tile_dir.mkdir(parents=True, exist_ok=True)
    location = camera.location.copy()
    rotation = camera.rotation_euler.to_quaternion()
    canvas_width = camera.data.ortho_scale
    canvas_height = canvas_width * 9 / 16
    scene.render.resolution_x = width + 2 * padding
    scene.render.resolution_y = height + 2 * padding
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    camera.data.ortho_scale = canvas_width * (width + 2 * padding) / (2 * width)
    for row in range(2):
        for column in range(2):
            center = Vector(((column-.5)*canvas_width/2, (.5-row)*canvas_height/2, 0))
            camera.location = location + rotation @ center
            scene.render.filepath = str(tile_dir / f"{row}-{column}.png")
            bpy.ops.render.render(write_still=True)
    subprocess.run([
        os.environ.get("PROCESS_LAB_STITCH_PYTHON", "python"),
        str(Path(__file__).with_name("studio_images.py")), str(tile_dir), str(output),
    ], check=True)


def render_study(study, poses, tiled=False):
    asset, assembly, direction = STUDIES[study]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "media" / (asset+".glb")))
    if assembly:
        root = bpy.data.objects[assembly]
        keep = set(root.children_recursive)
        for obj in bpy.context.scene.objects:
            obj.hide_render = obj.type == "MESH" and obj not in keep
        root.location = (0,0,0)
        hardware = list(keep)
    else:
        hardware = list(bpy.context.scene.objects)
    meshes = [obj for obj in hardware if obj.type == "MESH"]
    finish_surfaces()
    scene, camera, floor = set_stage()
    bpy.context.view_layer.update()
    bottom = min((obj.matrix_world @ Vector(corner)).z for obj in meshes for corner in obj.bound_box)
    floor.location.z = bottom - .005
    for pose in poses:
        if pose == "exploded":
            for obj in hardware:
                if "explode" in obj:
                    x, y, z = obj.get("inspectionTravel", obj["explode"])
                    obj.location += Vector((x,-z,y))
        camera_view = Vector(direction).normalized()
        if pose == "exploded" and not assembly:
            camera_view = Vector((1.0,-2.5,.78)).normalized()
            floor.scale = (4,4,1)
        frame(camera, meshes, camera_view, 16/9)
        output = OUTPUT / f"{study}-{pose}-8k.jpg"
        if tiled:
            render_tiles(scene, camera, output)
        else:
            scene.render.filepath = str(output)
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tiles", action="store_true")
    parser.add_argument("--pose", choices=("assembled", "exploded"))
    parser.add_argument("studies", nargs="*", metavar="study")
    arguments = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    OUTPUT.mkdir(exist_ok=True)
    poses = (arguments.pose,) if arguments.pose else ("assembled", "exploded")
    for study in arguments.studies or STUDIES:
        if study not in STUDIES:
            parser.error(f"Unknown study: {study}")
        render_study(study, poses, arguments.tiles)
