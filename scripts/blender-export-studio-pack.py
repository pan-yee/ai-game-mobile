"""
Headless Blender 4.5 commercial asset pack builder for 《战国烽火录 3D》.
Sculpts, bakes vertex AO, and exports 4 compact PBR .glb models:
  - public/assets/models/hero-sunbin.glb   (Qi Strategist Sun Bin on white steed)
  - public/assets/models/hero-limu.glb     (Zhao Frontier General Li Mu on steppe steed)
  - public/assets/models/boss-general.glb  (Towering Rival Siege Commander Boss)
  - public/assets/models/keep-qin.glb      (Multi-tiered Warring States Qin Citadel)
All units face +Z in Three.js (-Y in Blender) with hooves/base resting at y = 0.
"""
import math
import os
import runpy
import bpy
import bmesh
from mathutils import Vector, Euler

MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "models"))
os.makedirs(MODELS_DIR, exist_ok=True)
bake_vertex_ao = runpy.run_path(os.path.join(os.path.dirname(__file__),
                                           "blender-export-hero-assets.py"))["bake_vertex_ao"]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, rgba, roughness=0.68, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = max(0.78, min(0.90, roughness))
    bsdf.inputs["Metallic"].default_value = min(0.75, metallic) if metallic >= 0.55 else 0.0
    return mat


def shade_smooth(obj):
    if obj.type != 'MESH':
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_ellipsoid(name, loc, scale, rot=(0, 0, 0), mat=None, segs=12, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = Euler(rot, 'XYZ')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    shade_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_tapered_cyl(name, loc, r1, r2, depth, rot=(0, 0, 0), verts=10, mat=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = Euler(rot, 'XYZ')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    shade_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_box(name, loc, scale, rot=(0, 0, 0), mat=None, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = Euler(rot, 'XYZ')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", type='BEVEL')
        mod.width = bevel
        mod.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def join_objects(name, objs, pivot=(0.0, 0.0, 0.0)):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    saved = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = Vector(pivot)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR', center='MEDIAN')
    bpy.context.scene.cursor.location = saved
    return res


def build_flowing_cloak(mat, width_base=0.28, length=0.68, top_z=1.66):
    mesh = bpy.data.meshes.new("CloakMesh")
    obj = bpy.data.objects.new("HeroCloak", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    cols, rows = 7, 7
    verts = []
    for r in range(rows):
        t = r / (rows - 1)
        width = width_base + t * 0.24
        y_pos = 0.14 + t * length
        z_pos = top_z - t * 0.88 + 0.08 * math.sin(t * math.pi)
        row_v = []
        for c in range(cols):
            u = c / (cols - 1) - 0.5
            x_pos = u * width * 2.0
            ripple = 0.045 * math.sin(u * math.pi * 3.0 + t * 2.2) * t
            arch = -0.05 * (u * 2.0) ** 2 * (1.0 - 0.3 * t)
            row_v.append(bm.verts.new((x_pos, y_pos + ripple, z_pos + arch)))
        verts.append(row_v)
    for r in range(rows - 1):
        for c in range(cols - 1):
            bm.faces.new((verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c]))
    bm.to_mesh(mesh)
    bm.free()
    solid = obj.modifiers.new("Solidify", type='SOLIDIFY')
    solid.thickness = 0.025
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=solid.name)
    shade_smooth(obj)
    obj.data.materials.append(mat)
    return obj


def export_glb(filename):
    out_path = os.path.join(MODELS_DIR, filename)
    bpy.context.view_layer.update()
    bake_vertex_ao([o for o in bpy.context.scene.objects if o.type == 'MESH'])
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=False,
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=True,
        export_normals=True,
        export_tangents=False,
        export_texcoords=False,
    )
    kb = os.path.getsize(out_path) / 1024.0
    tris = sum(len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == 'MESH')
    print(f"EXPORTED_GLB: {filename} ({kb:.1f} KB, ~{tris} tris)")


def build_mounted_hero(kind):
    clear_scene()
    if kind == "sunbin":
        coat = (0.86, 0.84, 0.80, 1.0)
        mane = (0.62, 0.58, 0.52, 1.0)
        armor = (0.14, 0.31, 0.56, 1.0)
        trim = (0.88, 0.70, 0.28, 1.0)
        cloak_col = (0.10, 0.24, 0.48, 1.0)
        scale_mul = 1.0
    elif kind == "limu":
        coat = (0.58, 0.56, 0.52, 1.0)
        mane = (0.16, 0.16, 0.18, 1.0)
        armor = (0.12, 0.38, 0.44, 1.0)
        trim = (0.80, 0.66, 0.34, 1.0)
        cloak_col = (0.14, 0.36, 0.42, 1.0)
        scale_mul = 1.02
    else:  # boss-general
        coat = (0.13, 0.11, 0.11, 1.0)
        mane = (0.05, 0.04, 0.04, 1.0)
        armor = (0.20, 0.13, 0.14, 1.0)
        trim = (0.78, 0.44, 0.18, 1.0)
        cloak_col = (0.42, 0.08, 0.08, 1.0)
        scale_mul = 1.18

    m_horse = make_pbr_mat("HorseCoat", coat, roughness=0.72)
    m_mane = make_pbr_mat("HorseMane", mane, roughness=0.84)
    m_hoof = make_pbr_mat("Hoof", (0.10, 0.09, 0.09, 1.0), roughness=0.65)
    m_armor = make_pbr_mat("Armor", armor, roughness=0.52, metallic=0.45 if kind != "sunbin" else 0.12)
    m_gold = make_pbr_mat("TrimGold", trim, roughness=0.32, metallic=0.78)
    m_cloak = make_pbr_mat("Cloak", cloak_col, roughness=0.80)
    m_skin = make_pbr_mat("Skin", (0.78, 0.58, 0.45, 1.0), roughness=0.70)
    m_steel = make_pbr_mat("Steel", (0.76, 0.80, 0.86, 1.0), roughness=0.28, metallic=0.86)
    m_wood = make_pbr_mat("Wood", (0.32, 0.19, 0.10, 1.0), roughness=0.75)
    m_feather = make_pbr_mat("Feather", (0.94, 0.92, 0.86, 1.0), roughness=0.76)

    body_parts = [
        add_ellipsoid("HChest", (0.0, -0.26, 0.96), (0.31, 0.36, 0.31), (0.08, 0, 0), m_horse, 12, 8),
        add_ellipsoid("HMid",   (0.0,  0.04, 0.92), (0.28, 0.34, 0.27), (0, 0, 0), m_horse, 12, 8),
        add_ellipsoid("HRump",  (0.0,  0.34, 0.95), (0.31, 0.34, 0.30), (-0.08, 0, 0), m_horse, 12, 8),
        add_tapered_cyl("HNeck",(0.0, -0.52, 1.28), 0.21, 0.13, 0.56, (-0.52, 0, 0), 10, m_horse),
        add_ellipsoid("HHead",  (0.0, -0.74, 1.48), (0.125, 0.24, 0.13), (0.55, 0, 0), m_horse, 10, 8),
        add_tapered_cyl("HSnout",(0.0,-0.88, 1.38), 0.095, 0.068, 0.24, (1.12, 0, 0), 8, m_horse),
        add_tapered_cyl("HEarL",(-0.07,-0.66,1.63), 0.032, 0.008, 0.13, (-0.18, 0.12, 0), 6, m_horse),
        add_tapered_cyl("HEarR",( 0.07,-0.66,1.63), 0.032, 0.008, 0.13, (-0.18,-0.12, 0), 6, m_horse),
        add_ellipsoid("HMane",  (0.0, -0.44, 1.36), (0.055, 0.26, 0.16), (-0.55, 0, 0), m_mane, 8, 6),
        add_tapered_cyl("HTail",(0.0,  0.64, 0.80), 0.09, 0.03, 0.52, (0.38, 0, 0), 8, m_mane),
        add_ellipsoid("HBard",  (0.0, -0.42, 0.95), (0.33, 0.24, 0.26), (0.12, 0, 0), m_armor, 10, 8),
        add_box("HBardTrim",    (0.0, -0.58, 0.96), (0.34, 0.08, 0.14), (0.2, 0, 0), m_gold, 0.015),
        add_box("HSaddlePad",   (0.0,  0.04, 1.13), (0.64, 0.54, 0.14), (0, 0, 0), m_cloak, 0.03),
        add_box("HSaddleGold",  (0.0,  0.04, 1.07), (0.67, 0.57, 0.04), (0, 0, 0), m_gold, 0.01),
    ]
    join_objects("HorseBody", body_parts, pivot=(0, 0, 0.95))

    for lname, lx, ly in [("LegFL", -0.20, -0.34), ("LegFR", 0.20, -0.34), ("LegBL", -0.20, 0.34), ("LegBR", 0.20, 0.34)]:
        lparts = [
            add_tapered_cyl(lname + "_u", (lx, ly, 0.56), 0.085, 0.062, 0.42, (0, 0, 0), 8, m_horse),
            add_tapered_cyl(lname + "_l", (lx, ly, 0.22), 0.058, 0.048, 0.34, (0, 0, 0), 8, m_horse),
            add_tapered_cyl(lname + "_h", (lx, ly, 0.04), 0.056, 0.062, 0.09, (0, 0, 0), 8, m_hoof),
        ]
        join_objects(lname, lparts, pivot=(lx, ly, 0.76))

    rider_parts = [
        add_tapered_cyl("GTorso", (0.0, 0.03, 1.48), 0.24, 0.19, 0.50, (0, 0, 0), 10, m_armor),
        add_box("GChest",         (0.0, -0.10, 1.54), (0.35, 0.14, 0.33), (0.05, 0, 0), m_armor, 0.025),
        add_ellipsoid("GHeart",   (0.0, -0.18, 1.56), (0.10, 0.04, 0.10), (0, 0, 0), m_gold, 10, 6),
        add_box("GBelt",          (0.0, 0.02, 1.28), (0.45, 0.30, 0.09), (0, 0, 0), m_gold, 0.015),
        add_ellipsoid("GPauldL",  (-0.28, 0.02, 1.66), (0.15, 0.16, 0.11), (0, 0.35, 0), m_armor, 10, 6),
        add_ellipsoid("GPauldR",  ( 0.28, 0.02, 1.66), (0.15, 0.16, 0.11), (0,-0.35, 0), m_armor, 10, 6),
        add_tapered_cyl("GArmL",  (-0.24, -0.18, 1.45), 0.068, 0.055, 0.38, (0.95, 0.22, 0), 8, m_armor),
        add_ellipsoid("GHead",    (0.0, 0.01, 1.88), (0.145, 0.155, 0.165), (0, 0, 0), m_skin, 10, 8),
    ]
    if kind == "sunbin":
        # Scholar-strategist silk crown + bamboo scroll on left side
        rider_parts += [
            add_box("CrownBase", (0.0, 0.02, 2.02), (0.20, 0.22, 0.16), (0, 0, 0), m_armor, 0.02),
            add_box("CrownPin",  (0.0, 0.02, 2.06), (0.34, 0.03, 0.03), (0, 0, 0), m_gold, 0.005),
            add_tapered_cyl("Scroll", (-0.28, -0.34, 1.44), 0.042, 0.042, 0.34, (0.2, 0.4, 0.3), 8, m_gold),
        ]
    elif kind == "limu":
        # Frontier fur-rimmed war helm + tall twin crane feathers + quiver
        rider_parts += [
            add_ellipsoid("GHelm", (0.0, 0.02, 1.94), (0.165, 0.175, 0.145), (0, 0, 0), m_armor, 10, 8),
            add_box("GHelmRim",    (0.0, -0.02, 1.90), (0.34, 0.35, 0.07), (0, 0, 0), m_feather, 0.02),
            add_tapered_cyl("GCrest", (0.0, 0.03, 2.13), 0.05, 0.025, 0.16, (0, 0, 0), 8, m_gold),
            add_ellipsoid("GPlume", (0.0, 0.18, 2.24), (0.05, 0.25, 0.09), (-0.45, 0, 0), m_feather, 8, 6),
        ]
    else:
        # Boss: towering horned iron war-helm + giant bronze tower shield on left arm
        rider_parts += [
            add_ellipsoid("BHelm", (0.0, 0.02, 1.95), (0.18, 0.19, 0.16), (0, 0, 0), m_armor, 10, 8),
            add_tapered_cyl("BHornL", (-0.20, -0.02, 2.10), 0.05, 0.01, 0.32, (0.1, 0.55, 0), 8, m_gold),
            add_tapered_cyl("BHornR", ( 0.20, -0.02, 2.10), 0.05, 0.01, 0.32, (0.1,-0.55, 0), 8, m_gold),
            add_box("BShield", (-0.42, -0.22, 1.44), (0.08, 0.54, 0.72), (0, 0.18, 0.25), m_armor, 0.02),
            add_box("BShieldBoss", (-0.46, -0.24, 1.44), (0.05, 0.22, 0.28), (0, 0.18, 0.25), m_gold, 0.015),
        ]
    join_objects("HeroRider", rider_parts, pivot=(0, 0, 1.48))

    build_flowing_cloak(m_cloak)

    if kind == "sunbin":
        wparts = [
            add_tapered_cyl("GArmR", (0.30, -0.08, 1.50), 0.068, 0.055, 0.36, (0.65, -0.18, 0), 8, m_armor),
            add_tapered_cyl("FanHandle", (0.36, -0.28, 1.62), 0.02, 0.02, 0.34, (0.3, 0, 0), 6, m_gold),
            add_ellipsoid("FanPlume", (0.38, -0.34, 1.92), (0.04, 0.26, 0.22), (0.2, 0, 0), m_feather, 10, 6),
        ]
    elif kind == "limu":
        wparts = [
            add_tapered_cyl("GArmR", (0.32, -0.06, 1.50), 0.07, 0.058, 0.36, (0.55, -0.18, 0), 8, m_armor),
            add_tapered_cyl("LanceShaft", (0.38, -0.28, 1.68), 0.025, 0.02, 2.35, (0.28, 0.06, 0), 8, m_wood),
            add_tapered_cyl("LanceTip", (0.46, -0.58, 2.82), 0.055, 0.004, 0.46, (0.28, 0.06, 0), 6, m_steel),
            add_ellipsoid("LanceTassel", (0.43, -0.45, 2.46), (0.06, 0.14, 0.10), (0.5, 0, 0), m_cloak, 8, 6),
        ]
    else:
        wparts = [
            add_tapered_cyl("GArmR", (0.34, -0.06, 1.50), 0.08, 0.065, 0.38, (0.55, -0.18, 0), 8, m_armor),
            add_tapered_cyl("AxeShaft", (0.40, -0.26, 1.62), 0.032, 0.028, 1.95, (0.22, 0.08, 0), 8, m_wood),
            add_box("AxeBlade", (0.44, -0.52, 2.38), (0.045, 0.42, 0.32), (0.22, 0.08, 0), m_steel, 0.012),
            add_box("AxeCollar", (0.42, -0.42, 2.38), (0.10, 0.10, 0.14), (0.22, 0.08, 0), m_gold, 0.01),
        ]
    join_objects("WeaponArm", wparts, pivot=(0.30, 0.02, 1.60))

    if scale_mul != 1.0:
        for o in bpy.context.scene.objects:
            if o.type == 'MESH':
                o.scale = (scale_mul, scale_mul, scale_mul)
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    fname = "boss-general.glb" if kind == "boss" else f"hero-{kind}.glb"
    export_glb(fname)


def build_curved_roof(name, width, depth, base_z, ridge_h, mat_tile, mat_gold):
    mesh = bpy.data.meshes.new(name + "Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    cols, rows = 9, 9
    verts = []
    for r in range(rows):
        v = r / (rows - 1) - 0.5
        row_v = []
        for c in range(cols):
            u = c / (cols - 1) - 0.5
            x = u * width
            y = v * depth
            # Classic Chinese concave hip-and-gable roof with upturned corners (飞檐起翘)
            dist = max(abs(u) * 2.0, abs(v) * 2.0)
            ridge_t = max(0.0, 1.0 - max(abs(u) * 2.0 - 0.25, abs(v) * 2.0) / 0.85)
            slope = (1.0 - dist) ** 1.35 * ridge_h
            corner_lift = 0.22 * (abs(u) * 2.0) ** 2.2 * (abs(v) * 2.0) ** 2.2
            z = base_z + slope + corner_lift
            row_v.append(bm.verts.new((x, y, z)))
        verts.append(row_v)
    for r in range(rows - 1):
        for c in range(cols - 1):
            bm.faces.new((verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c]))
    bm.to_mesh(mesh)
    bm.free()
    solid = obj.modifiers.new("Solidify", type='SOLIDIFY')
    solid.thickness = 0.11
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=solid.name)
    shade_smooth(obj)
    obj.data.materials.append(mat_tile)

    # Golden main ridge beam + upturned Chiwen dragon finials (鸱吻)
    ridge = add_box(name + "_Ridge", (0, 0, base_z + ridge_h + 0.08), (width * 0.44, 0.16, 0.16), (0, 0, 0), mat_gold, 0.02)
    finL = add_tapered_cyl(name + "_FinL", (-width * 0.24, 0, base_z + ridge_h + 0.22), 0.10, 0.03, 0.34, (0, -0.3, 0), 6, mat_gold)
    finR = add_tapered_cyl(name + "_FinR", ( width * 0.24, 0, base_z + ridge_h + 0.22), 0.10, 0.03, 0.34, (0,  0.3, 0), 6, mat_gold)
    return join_objects(name, [obj, ridge, finL, finR], pivot=(0, 0, base_z))


def build_keep_qin():
    clear_scene()
    m_stone = make_pbr_mat("QinStone", (0.48, 0.46, 0.43, 1.0), roughness=0.92)
    m_stone_dark = make_pbr_mat("QinStoneDark", (0.32, 0.31, 0.30, 1.0), roughness=0.94)
    m_wood = make_pbr_mat("PalaceTimber", (0.44, 0.14, 0.10, 1.0), roughness=0.72)
    m_wall = make_pbr_mat("PalacePlaster", (0.78, 0.72, 0.62, 1.0), roughness=0.86)
    m_roof = make_pbr_mat("GlazedTile", (0.14, 0.20, 0.26, 1.0), roughness=0.58, metallic=0.14)
    m_gold = make_pbr_mat("ImperialGold", (0.86, 0.66, 0.22, 1.0), roughness=0.30, metallic=0.82)
    m_drum = make_pbr_mat("WarDrum", (0.68, 0.56, 0.38, 1.0), roughness=0.76)

    parts = [
        # Two-tiered monumental stone plinth & grand front stairs (facing -Y in Blender -> +Z in Three.js)
        add_box("PlinthBase", (0, 0, 0.45), (5.2, 4.6, 0.90), (0, 0, 0), m_stone_dark, 0.05),
        add_box("PlinthTop",  (0, 0, 1.08), (4.7, 4.1, 0.44), (0, 0, 0), m_stone, 0.04),
        add_box("Stair1", (0, -2.55, 0.22), (1.7, 0.65, 0.44), (0, 0, 0), m_stone, 0.02),
        add_box("Stair2", (0, -2.28, 0.52), (1.6, 0.55, 0.42), (0, 0, 0), m_stone, 0.02),
        add_box("Stair3", (0, -2.02, 0.82), (1.5, 0.50, 0.42), (0, 0, 0), m_stone, 0.02),
        add_box("StairRailL", (-0.88, -2.30, 0.72), (0.16, 1.25, 0.55), (0.38, 0, 0), m_stone_dark, 0.02),
        add_box("StairRailR", ( 0.88, -2.30, 0.72), (0.16, 1.25, 0.55), (0.38, 0, 0), m_stone_dark, 0.02),
        # Lower palace hall core & colonnade pillars
        add_box("HallCore", (0, 0.05, 1.95), (3.4, 2.5, 1.35), (0, 0, 0), m_wall, 0.03),
        add_box("MainDoor", (0, -1.21, 1.82), (1.05, 0.08, 1.05), (0, 0, 0), m_wood, 0.02),
        add_box("DoorPlaque", (0, -1.26, 2.48), (1.15, 0.10, 0.34), (0, 0, 0), m_gold, 0.02),
        # Upper clerestory hall
        add_box("UpperHall", (0, 0.05, 3.12), (2.4, 1.7, 0.88), (0, 0, 0), m_wood, 0.03),
        # Two courtyard war drums flanking entrance
        add_tapered_cyl("DrumL", (-1.85, -1.45, 1.56), 0.28, 0.28, 0.40, (0, 1.57, 0), 10, m_drum),
        add_tapered_cyl("DrumR", ( 1.85, -1.45, 1.56), 0.28, 0.28, 0.40, (0, 1.57, 0), 10, m_drum),
    ]
    # Red palace pillars & stone battlements around the plinth
    for px in (-1.95, -0.95, 0.95, 1.95):
        for py in (-1.55, 1.55):
            parts.append(add_tapered_cyl(f"Pillar_{px}_{py}", (px, py, 1.95), 0.10, 0.09, 1.32, (0, 0, 0), 8, m_wood))
    for i in range(-4, 5):
        if abs(i) <= 1:
            parts.append(add_box(f"MerlonB_{i}", (i * 0.54, 2.02, 1.44), (0.34, 0.18, 0.32), (0, 0, 0), m_stone_dark, 0.015))
        else:
            parts.append(add_box(f"MerlonF_{i}", (i * 0.54, -2.02, 1.44), (0.34, 0.18, 0.32), (0, 0, 0), m_stone_dark, 0.015))
            parts.append(add_box(f"MerlonB_{i}", (i * 0.54,  2.02, 1.44), (0.34, 0.18, 0.32), (0, 0, 0), m_stone_dark, 0.015))
    for j in range(-3, 4):
        parts.append(add_box(f"MerlonL_{j}", (-2.30, j * 0.56, 1.44), (0.18, 0.34, 0.32), (0, 0, 0), m_stone_dark, 0.015))
        parts.append(add_box(f"MerlonR_{j}", ( 2.30, j * 0.56, 1.44), (0.18, 0.34, 0.32), (0, 0, 0), m_stone_dark, 0.015))

    join_objects("KeepCitadelBody", parts, pivot=(0, 0, 0))
    build_curved_roof("KeepLowerRoof", 4.65, 3.65, 2.55, 0.65, m_roof, m_gold)
    build_curved_roof("KeepUpperRoof", 3.45, 2.60, 3.46, 0.86, m_roof, m_gold)
    export_glb("keep-qin.glb")


if __name__ == "__main__":
    build_mounted_hero("sunbin")
    build_mounted_hero("limu")
    build_mounted_hero("boss")
    build_keep_qin()
