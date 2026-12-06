"""
Headless Blender 4.5 commercial asset builder for 《战国烽火录 3D》.
Sculpts and exports a clean, compact, PBR-shaded mounted Warring States General
(public/assets/models/hero-baiqi.glb) with named articulated sub-meshes matching
the Three.js hero rig (facing +Z, hooves resting at y = 0, total height ~2.55).
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "models", "hero-baiqi.glb"))
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bake_vertex_ao(objects):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from math import cos, pi, sin, sqrt

    vertices, triangles, meshes = [], [], []
    for obj in objects:
        mesh = obj.data
        mesh.calc_loop_triangles()
        offset = len(vertices)
        vertices.extend(obj.matrix_world @ vertex.co for vertex in mesh.vertices)
        triangles.extend(tuple(offset + index for index in face.vertices) for face in mesh.loop_triangles)
        meshes.append((obj, offset))
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    samples = 32
    for obj, offset in meshes:
        mesh = obj.data
        colors = mesh.color_attributes.new(name="VertexAO", type='BYTE_COLOR', domain='POINT')
        normals = obj.matrix_world.to_3x3().inverted().transposed()
        for index, vertex in enumerate(mesh.vertices):
            normal = (normals @ vertex.normal).normalized()
            tangent = normal.orthogonal().normalized()
            bitangent = normal.cross(tangent)
            origin = vertices[offset + index] + normal * 0.006
            occlusion = 0.0
            for ray in range(samples):
                radial = (ray + 0.5) / samples
                angle = ray * pi * (3 - sqrt(5))
                direction = normal * sqrt(1 - radial) + sqrt(radial) * (tangent * cos(angle) + bitangent * sin(angle))
                hit_distance = tree.ray_cast(origin, direction, 0.65)[3]
                if hit_distance is not None:
                    occlusion += 1 - hit_distance / 0.65
            shade = 1 - 0.55 * occlusion / samples
            colors.data[index].color = (shade, shade, shade, 1)
        mesh.color_attributes.active_color = colors


def make_pbr_mat(name, rgba, roughness=0.55, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = max(0.78, min(0.90, roughness))
    bsdf.inputs["Metallic"].default_value = min(0.75, metallic) if metallic >= 0.55 else 0.0
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def shade_smooth(obj):
    if obj.type != 'MESH':
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def apply_subsurf(obj, levels=1):
    mod = obj.modifiers.new(name="Subsurf", type='SUBSURF')
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_smooth(obj)


def add_ellipsoid(name, loc, scale, rot=(0, 0, 0), mat=None, segs=12, rings=8, subsurf=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = Euler(rot, 'XYZ')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if subsurf > 0:
        apply_subsurf(obj, subsurf)
    else:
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
    # Shift origin to requested pivot
    saved = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = Vector(pivot)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR', center='MEDIAN')
    bpy.context.scene.cursor.location = saved
    return res


def build_flowing_cloak(mat):
    mesh = bpy.data.meshes.new("CloakMesh")
    obj = bpy.data.objects.new("HeroCloak", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    cols, rows = 7, 7
    verts = []
    # Blender coords: +Y is forward? We build in Blender +Z up, -Y forward -> glTF exports +Y up, +Z forward!
    # Wait: Blender glTF exporter maps Blender (X, Y, Z) -> glTF (X, Z, -Y).
    # So to face +Z in Three.js, build facing -Y in Blender!
    for r in range(rows):
        t = r / (rows - 1)
        width = 0.28 + t * 0.24
        y_pos = 0.14 + t * 0.68  # flows backward (+Y in Blender = -Z in Three.js)
        z_pos = 1.66 - t * 0.88 + 0.08 * math.sin(t * math.pi)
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


def build_hero_baiqi():
    clear_scene()
    # Materials (rich commercial Warring States Qin palette: dark chestnut warhorse, lacquered obsidian lamellar armor, burnished gold trim, crimson cloak)
    m_horse = make_pbr_mat("WarhorseCoat", (0.24, 0.10, 0.06, 1.0), roughness=0.62, metallic=0.04)
    m_mane = make_pbr_mat("HorseMane", (0.06, 0.04, 0.04, 1.0), roughness=0.78)
    m_hoof = make_pbr_mat("HorseHoof", (0.08, 0.07, 0.07, 1.0), roughness=0.55)
    m_barding = make_pbr_mat("QinBarding", (0.10, 0.10, 0.12, 1.0), roughness=0.42, metallic=0.58)
    m_gold = make_pbr_mat("QinGold", (0.86, 0.65, 0.22, 1.0), roughness=0.28, metallic=0.84)
    m_crimson = make_pbr_mat("QinCrimson", (0.58, 0.08, 0.06, 1.0), roughness=0.72)
    m_skin = make_pbr_mat("HeroSkin", (0.78, 0.57, 0.43, 1.0), roughness=0.66)
    m_steel = make_pbr_mat("HalberdSteel", (0.76, 0.80, 0.86, 1.0), roughness=0.24, metallic=0.90)
    m_wood = make_pbr_mat("HalberdShaft", (0.28, 0.15, 0.08, 1.0), roughness=0.68)

    # Note on Blender -> glTF axis mapping:
    # Blender (X, Y, Z) -> Three.js (X, Z, -Y).
    # So facing +Z in Three.js means facing -Y in Blender, and +Z in Blender is +Y up in Three.js!

    # 1. Sculpted Warhorse Body + Neck + Head + Barding + Saddle
    body_parts = [
        # Barrel chest & muscular rump
        add_ellipsoid("HChest", (0.0, -0.26, 0.96), (0.31, 0.36, 0.31), (0.08, 0, 0), m_horse, segs=14, rings=10),
        add_ellipsoid("HMid",   (0.0,  0.04, 0.92), (0.28, 0.34, 0.27), (0, 0, 0), m_horse, segs=14, rings=10),
        add_ellipsoid("HRump",  (0.0,  0.34, 0.95), (0.31, 0.34, 0.30), (-0.08, 0, 0), m_horse, segs=14, rings=10),
        # Arched muscular neck & sculpted head facing -Y
        add_tapered_cyl("HNeck", (0.0, -0.52, 1.28), 0.21, 0.13, 0.56, (-0.52, 0, 0), 12, m_horse),
        add_ellipsoid("HHead",   (0.0, -0.74, 1.48), (0.125, 0.24, 0.13), (0.55, 0, 0), m_horse, segs=12, rings=8),
        add_tapered_cyl("HSnout",(0.0, -0.88, 1.38), 0.095, 0.068, 0.24, (1.12, 0, 0), 10, m_horse),
        # Ears & mane ridge
        add_tapered_cyl("HEarL", (-0.07, -0.66, 1.63), 0.032, 0.008, 0.13, (-0.18, 0.12, 0), 6, m_horse),
        add_tapered_cyl("HEarR", ( 0.07, -0.66, 1.63), 0.032, 0.008, 0.13, (-0.18, -0.12, 0), 6, m_horse),
        add_ellipsoid("HMane",   (0.0, -0.44, 1.36), (0.055, 0.26, 0.16), (-0.55, 0, 0), m_mane, segs=8, rings=6),
        add_tapered_cyl("HTail", (0.0,  0.64, 0.80), 0.09, 0.03, 0.52, (0.38, 0, 0), 8, m_mane),
        # Ornate Qin horse barding (chestplate + gold rim + chamfron face armor + crimson saddle blanket)
        add_ellipsoid("HBardChest", (0.0, -0.42, 0.95), (0.33, 0.24, 0.26), (0.12, 0, 0), m_barding, segs=12, rings=8),
        add_box("HBardTrim", (0.0, -0.58, 0.96), (0.34, 0.08, 0.14), (0.2, 0, 0), m_gold, bevel=0.015),
        add_box("HChamfron", (0.0, -0.81, 1.48), (0.11, 0.24, 0.05), (0.58, 0, 0), m_gold, bevel=0.01),
        add_box("HSaddlePad",(0.0,  0.04, 1.13), (0.64, 0.54, 0.14), (0, 0, 0), m_crimson, bevel=0.03),
        add_box("HSaddleGold",(0.0, 0.04, 1.07), (0.67, 0.57, 0.04), (0, 0, 0), m_gold, bevel=0.01),
        add_box("HSaddleBack",(0.0, 0.26, 1.24), (0.34, 0.08, 0.16), (-0.25, 0, 0), m_gold, bevel=0.015),
    ]
    horse_body = join_objects("HorseBody", body_parts, pivot=(0, 0, 0.95))

    # 2. Articulated Horse Legs (pivoted at hip/shoulder for galloping animation)
    leg_specs = [
        ("LegFL", -0.20, -0.34),
        ("LegFR",  0.20, -0.34),
        ("LegBL", -0.20,  0.34),
        ("LegBR",  0.20,  0.34),
    ]
    for lname, lx, ly in leg_specs:
        lparts = [
            add_tapered_cyl(lname + "_u", (lx, ly, 0.56), 0.085, 0.062, 0.42, (0, 0, 0), 8, m_horse),
            add_tapered_cyl(lname + "_l", (lx, ly, 0.22), 0.058, 0.048, 0.34, (0, 0, 0), 8, m_horse),
            add_tapered_cyl(lname + "_h", (lx, ly, 0.04), 0.056, 0.062, 0.09, (0, 0, 0), 8, m_hoof),
        ]
        join_objects(lname, lparts, pivot=(lx, ly, 0.76))

    # 3. Sculpted Armored Qin General Bai Qi (Lamellar cuirass, layered pauldrons, crested helmet, armored thighs)
    rider_parts = [
        # Torso & Qin lamellar armor
        add_tapered_cyl("GTorso", (0.0, 0.03, 1.48), 0.23, 0.19, 0.48, (0, 0, 0), 10, m_barding),
        add_box("GChestPlate",    (0.0, -0.10, 1.54), (0.34, 0.14, 0.32), (0.05, 0, 0), m_barding, bevel=0.025),
        add_ellipsoid("GHeartMirror", (0.0, -0.18, 1.56), (0.10, 0.04, 0.10), (0, 0, 0), m_gold, segs=10, rings=6),
        add_box("GBelt",          (0.0, 0.02, 1.28), (0.44, 0.30, 0.09), (0, 0, 0), m_gold, bevel=0.015),
        add_box("GTassetsL",      (-0.22, -0.02, 1.15), (0.14, 0.24, 0.28), (0, 0.18, 0), m_barding, bevel=0.015),
        add_box("GTassetsR",      ( 0.22, -0.02, 1.15), (0.14, 0.24, 0.28), (0, -0.18, 0), m_barding, bevel=0.015),
        # Sculpted tiered Qin shoulder pauldrons
        add_ellipsoid("GPauldronL", (-0.27, 0.02, 1.66), (0.14, 0.16, 0.11), (0, 0.35, 0), m_barding, segs=10, rings=6),
        add_ellipsoid("GPauldronR", ( 0.27, 0.02, 1.66), (0.14, 0.16, 0.11), (0, -0.35, 0), m_barding, segs=10, rings=6),
        add_ellipsoid("GPauldronTrimL", (-0.30, 0.02, 1.61), (0.12, 0.14, 0.03), (0, 0.35, 0), m_gold, segs=10, rings=6),
        add_ellipsoid("GPauldronTrimR", ( 0.30, 0.02, 1.61), (0.12, 0.14, 0.03), (0, -0.35, 0), m_gold, segs=10, rings=6),
        # Left rein arm
        add_tapered_cyl("GArmL", (-0.24, -0.18, 1.45), 0.068, 0.055, 0.38, (0.95, 0.22, 0), 8, m_barding),
        # Sculpted head, Qin topknot war-helm & sweeping crimson plumes
        add_ellipsoid("GHead",   (0.0, 0.01, 1.88), (0.145, 0.155, 0.165), (0, 0, 0), m_skin, segs=12, rings=8),
        add_ellipsoid("GHelm",   (0.0, 0.02, 1.94), (0.165, 0.175, 0.145), (0, 0, 0), m_barding, segs=12, rings=8),
        add_box("GHelmBrow",     (0.0, -0.12, 1.93), (0.28, 0.08, 0.05), (0.15, 0, 0), m_gold, bevel=0.01),
        add_tapered_cyl("GHelmCrest", (0.0, 0.03, 2.13), 0.055, 0.028, 0.16, (0, 0, 0), 8, m_gold),
        add_ellipsoid("GPlume1", (0.0, 0.16, 2.22), (0.055, 0.24, 0.095), (-0.42, 0, 0), m_crimson, segs=10, rings=6),
        add_ellipsoid("GPlume2", (0.0, 0.30, 2.08), (0.045, 0.18, 0.075), (-0.95, 0, 0), m_crimson, segs=8, rings=6),
    ]
    join_objects("HeroRider", rider_parts, pivot=(0, 0, 1.48))

    # 4. Flowing Sculpted Crimson War Cloak
    build_flowing_cloak(m_crimson)

    # 5. Articulated Right Weapon Arm + Ornate Qin Halberd (方天画戟 / 秦戟)
    weapon_parts = [
        add_tapered_cyl("GArmR",    (0.32, -0.06, 1.50), 0.07, 0.058, 0.36, (0.55, -0.18, 0), 8, m_barding),
        add_tapered_cyl("HShaft",   (0.38, -0.26, 1.62), 0.026, 0.022, 2.15, (0.22, 0.08, 0), 8, m_wood),
        add_tapered_cyl("HSpearTip",(0.45, -0.48, 2.66), 0.058, 0.004, 0.42, (0.22, 0.08, 0), 6, m_steel),
        add_box("HGeBlade",         (0.42, -0.60, 2.40), (0.028, 0.32, 0.12), (0.35, 0.08, 0), m_steel, bevel=0.008),
        add_box("HGoldCollar",      (0.43, -0.44, 2.44), (0.075, 0.075, 0.09), (0.22, 0.08, 0), m_gold, bevel=0.01),
        add_ellipsoid("HTassel",    (0.41, -0.34, 2.30), (0.055, 0.11, 0.09), (0.5, 0, 0), m_crimson, segs=8, rings=6),
    ]
    join_objects("WeaponArm", weapon_parts, pivot=(0.30, 0.02, 1.60))

    # Export compact binary glTF (.glb) with Y-up standard
    bpy.context.view_layer.update()
    bake_vertex_ao([obj for obj in bpy.context.scene.objects if obj.type == 'MESH'])
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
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
    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    total_tris = sum(len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == 'MESH')
    print(f"EXPORTED_GLB: {OUT_PATH} ({size_kb:.1f} KB, ~{total_tris} tris)")


if __name__ == "__main__":
    build_hero_baiqi()
