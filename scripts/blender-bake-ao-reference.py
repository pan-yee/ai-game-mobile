"""Bake ray-traced ambient occlusion to PNG using Blender 4.5 LTS.

Prepare a .blend with the target mesh active, applied scale, and a non-overlapping
UV unwrap. Leave nearby walls, eaves, and stairs render-visible as occluders.
From PowerShell 5.1, run this from the repository root:

    & 'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe' -b keep.blend --python-exit-code 1 --python scripts/blender-bake-ao-reference.py -- --output keep-ao.png --size 1024 --samples 64

Treat the PNG as linear data. Multiply it into a copy of the artist's albedo
in linear space, or sample it at mesh corners for a vertex-color workflow.
The script only writes the PNG and does not save changes to the .blend.
The browser scene generates its own textures and vertex colors at runtime.
"""

import argparse
from pathlib import Path
import sys

import bpy


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--size", type=int, default=1024)
    parser.add_argument("--samples", type=int, default=64)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.output.suffix.lower() != ".png" or args.size < 1 or args.samples < 1:
        parser.error("--output must be a PNG path and --size and --samples must be positive")

    target = bpy.context.view_layer.objects.active
    if not target or target.type != "MESH" or not target.data.uv_layers.active:
        parser.error("The input file needs an active mesh with a UV unwrap")
    if target.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = args.samples
    scene.render.bake.margin = 12
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.use_clear = True
    scene.render.bake.target = "IMAGE_TEXTURES"

    image = bpy.data.images.new("Architectural AO", args.size, args.size, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    # A single bake material covers every face, including empty material slots.
    bake_material = bpy.data.materials.new("AO bake target")
    bake_material.use_nodes = True
    node = bake_material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    bake_material.node_tree.nodes.active = node
    target.data.materials.clear()
    target.data.materials.append(bake_material)
    for polygon in target.data.polygons:
        polygon.material_index = 0

    bpy.ops.object.bake(type="AO")
    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    image.filepath_raw = str(output)
    image.file_format = "PNG"
    image.save()


if __name__ == "__main__":
    main()
