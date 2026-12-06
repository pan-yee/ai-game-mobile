"""
Headless Blender 4.5 v4.0.0 Commercial Asset Pipeline for 《战国烽火录 3D》.
Generates UV-unwrapped, stylized-textured, vertex-AO-baked, and keyframe-animated
PBR .glb models for all core heroes, rival Boss, and the Qin Palace Citadel:
  - public/assets/models/keep-qin.glb      (UV-mapped glazed tiles + weathered stone brick + carved red pillars)
  - public/assets/models/hero-baiqi.glb    (UV-mapped Qin lamellar armor + Gallop/Attack glTF AnimationClips)
  - public/assets/models/hero-sunbin.glb   (UV-mapped Qi brocade robe + Gallop/Attack glTF AnimationClips)
  - public/assets/models/hero-limu.glb     (UV-mapped Zhao frontier armor + Gallop/Attack glTF AnimationClips)
  - public/assets/models/boss-general.glb  (UV-mapped iron warlord armor + Gallop/Attack glTF AnimationClips)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "models"))
os.makedirs(MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24


def make_packed_image(name, size, pixel_fn):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    buf = [0.0] * (size * size * 4)
    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            r, g, b = pixel_fn(u, v, x, y)
            idx = (y * size + x) * 4
            buf[idx] = max(0.0, min(1.0, r))
            buf[idx + 1] = max(0.0, min(1.0, g))
            buf[idx + 2] = max(0.0, min(1.0, b))
            buf[idx + 3] = 1.0
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def hash2(x, y):
    n = math.sin(x * 127.1 + y * 311.7) * 43758.5453123
    return n - math.floor(n)


def make_textured_pbr(name, img, roughness=0.78, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_solid_pbr(name, rgba, roughness=0.72, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def build_stone_brick_img():
    def px(u, v, x, y):
        rows, cols = 10, 5
        ry = v * rows
        row = int(ry)
        rx = u * cols + (0.5 if row % 2 else 0.0)
        sx = rx - math.floor(rx)
        sy = ry - math.floor(ry)
        mortar = 1.0 if (sx < 0.055 or sx > 0.945 or sy < 0.08 or sy > 0.92) else 0.0
        tile_var = (hash2(int(rx), row) - 0.5) * 0.14
        grain = (hash2(x * 0.7, y * 0.7) - 0.5) * 0.06
        base = 0.52 + tile_var + grain - mortar * 0.24
        return (base * 1.04, base * 1.00, base * 0.93)
    return make_packed_image("QinBrickTex", 128, px)


def build_roof_tile_img():
    def px(u, v, x, y):
        ribs = 18
        rx = (u * ribs) % 1.0
        rib = math.sin(rx * math.pi) ** 1.35
        row_lap = 1.0 if ((v * 8.0) % 1.0) < 0.09 else 0.0
        grain = (hash2(x, y) - 0.5) * 0.035
        base = 0.14 + rib * 0.17 - row_lap * 0.07 + grain
        return (base * 0.78, base * 1.02, base * 1.24)
    return make_packed_image("QinRoofTileTex", 128, px)


def build_lamellar_armor_img(base_rgb, trim_rgb):
    def px(u, v, x, y):
        rows, cols = 12, 8
        sy = (v * rows) % 1.0
        sx = (u * cols + (0.5 if int(v * rows) % 2 else 0.0)) % 1.0
        border = 1.0 if (sy < 0.12 or sx < 0.08 or sx > 0.92) else 0.0
        rivet = 1.0 if (abs(sx - 0.5) < 0.09 and abs(sy - 0.55) < 0.12) else 0.0
        shade = 0.84 + 0.22 * math.sin(sy * math.pi)
        r = base_rgb[0] * shade * (1.0 - border * 0.42) + rivet * (trim_rgb[0] - base_rgb[0]) * 0.85
        g = base_rgb[1] * shade * (1.0 - border * 0.42) + rivet * (trim_rgb[1] - base_rgb[1]) * 0.85
        b = base_rgb[2] * shade * (1.0 - border * 0.42) + rivet * (trim_rgb[2] - base_rgb[2]) * 0.85
        return (r, g, b)
    return make_packed_image(f"ArmorTex_{int(base_rgb[0]*99)}_{int(base_rgb[2]*99)}", 128, px)


def build_fabric_cloak_img(base_rgb, border_rgb):
    def px(u, v, x, y):
        weave = (math.sin(u * 160.0) * math.sin(v * 160.0)) * 0.025
        hem = 1.0 if (v > 0.84 and v < 0.93) or (u < 0.08 or u > 0.92) else 0.0
        r = base_rgb[0] * (1.0 - hem) + border_rgb[0] * hem + weave
        g = base_rgb[1] * (1.0 - hem) + border_rgb[1] * hem + weave
        b = base_rgb[2] * (1.0 - hem) + border_rgb[2] * hem + weave
        return (r, g, b)
    return make_packed_image(f"CloakTex_{int(base_rgb[0]*99)}_{int(base_rgb[2]*99)}", 128, px)


def box_project_uvs(obj, scale=0.65):
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (co.y * scale, co.z * scale)
            else:
                uv_layer[li].uv = (co.x * scale, co.z * scale)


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
    box_project_uvs(obj, 1.4)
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
    box_project_uvs(obj, 1.2)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_box(name, loc, scale, rot=(0, 0, 0), mat=None, bevel=0.0, uv_scale=0.65):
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
    box_project_uvs(obj, uv_scale)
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


def bake_raytraced_vertex_ao(objs, max_height=2.6):
    """Fast scene-aware vertex AO combining upward hemisphere + raycast crevice occlusion."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    dirs = [
        Vector((0, 0, 1)), Vector((0.6, 0, 0.8)).normalized(), Vector((-0.6, 0, 0.8)).normalized(),
        Vector((0, 0.6, 0.8)).normalized(), Vector((0, -0.6, 0.8)).normalized(),
        Vector((0.7, 0.7, 0.35)).normalized(), Vector((-0.7, -0.7, 0.35)).normalized(),
    ]
    for obj in objs:
        if obj.type != 'MESH':
            continue
        mesh = obj.data
        ca = mesh.color_attributes.get("Color") or mesh.color_attributes.new(name="Color", type='BYTE_COLOR', domain='CORNER')
        mesh.color_attributes.active_color = ca
        mw = obj.matrix_world
        nm = mw.to_3x3().inverted_safe().transposed()
        v_ao = {}
        for v in mesh.vertices:
            wp = mw @ v.co
            wn = (nm @ v.normal).normalized()
            hits = 0
            for d in dirs:
                if d.dot(wn) < -0.1:
                    continue
                origin = wp + wn * 0.025
                hit, _, _, _, _, _ = bpy.context.scene.ray_cast(depsgraph, origin, d, distance=0.85)
                if hit:
                    hits += 1
            ray_occ = 1.0 - (hits / len(dirs)) * 0.42
            h = max(0.0, min(1.0, wp.z / max_height))
            ao = max(0.56, min(1.0, ray_occ * (0.74 + 0.26 * (h ** 0.55))))
            v_ao[v.index] = (ao, ao * 0.99, ao * 0.97, 1.0)
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                ca.data[li].color = v_ao[mesh.loops[li].vertex_index]


def build_flowing_cloak(mat):
    mesh = bpy.data.meshes.new("CloakMesh")
    obj = bpy.data.objects.new("HeroCloak", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    cols, rows = 7, 7
    verts = []
    for r in range(rows):
        t = r / (rows - 1)
        width = 0.28 + t * 0.24
        y_pos = 0.14 + t * 0.68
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
            f = bm.faces.new((verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c]))
            uvs = [(c / (cols - 1), r / (rows - 1)), ((c + 1) / (cols - 1), r / (rows - 1)),
                   ((c + 1) / (cols - 1), (r + 1) / (rows - 1)), (c / (cols - 1), (r + 1) / (rows - 1))]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()
    solid = obj.modifiers.new("Solidify", type='SOLIDIFY')
    solid.thickness = 0.025
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=solid.name)
    shade_smooth(obj)
    obj.data.materials.append(mat)
    # Pivot at shoulders for wind flutter animation
    saved = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = Vector((0.0, 0.14, 1.66))
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR', center='MEDIAN')
    bpy.context.scene.cursor.location = saved
    return obj


def add_keyframe_clips(objs_by_name):
    """Embed genuine glTF NLA AnimationClips: Gallop (24f loop) and Attack (16f swing)."""
    def push_clip(clip_name, frame_end, key_fn):
        for name, obj in objs_by_name.items():
            if not obj.animation_data:
                obj.animation_data_create()
            action = bpy.data.actions.new(name=f"{clip_name}_{name}")
            obj.animation_data.action = action
            key_fn(name, obj, frame_end)
            if not action.slots:
                obj.animation_data.action = None
                bpy.data.actions.remove(action)
                continue
            slot = action.slots[0]
            track = obj.animation_data.nla_tracks.new()
            track.name = clip_name
            strip = track.strips.new(clip_name, 1, action)
            strip.action_slot = slot
            strip.action_frame_start = 1
            strip.action_frame_end = frame_end
            obj.animation_data.action = None

    def gallop_keys(name, obj, end_f):
        base_loc = obj.location.copy()
        for f in (1, 7, 13, 19, 25):
            phase = ((f - 1) / 24.0) * math.tau
            if name in ("LegFL", "LegBR"):
                obj.rotation_euler = Euler((math.sin(phase) * 0.42, 0, 0), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)
            elif name in ("LegFR", "LegBL"):
                obj.rotation_euler = Euler((-math.sin(phase) * 0.42, 0, 0), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)
            elif name == "HorseBody":
                obj.location = (base_loc.x, base_loc.y, base_loc.z + abs(math.sin(phase)) * 0.065)
                obj.rotation_euler = Euler((math.cos(phase) * 0.045, 0, 0), 'XYZ')
                obj.keyframe_insert("location", frame=f)
                obj.keyframe_insert("rotation_euler", frame=f)
            elif name == "HeroRider":
                obj.location = (base_loc.x, base_loc.y, base_loc.z + abs(math.sin(phase)) * 0.075)
                obj.keyframe_insert("location", frame=f)
            elif name == "HeroCloak":
                obj.rotation_euler = Euler((0.12 + math.sin(phase) * 0.14, 0, math.cos(phase) * 0.06), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)
            elif name == "WeaponArm":
                obj.rotation_euler = Euler((math.sin(phase) * 0.10, 0, 0), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)

    def attack_keys(name, obj, end_f):
        for f, ang, twist in ((1, 0.0, 0.0), (5, -0.75, -0.18), (10, 1.05, 0.24), (17, 0.0, 0.0)):
            if name == "WeaponArm":
                obj.rotation_euler = Euler((ang, 0, twist * 0.5), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)
            elif name == "HeroRider":
                obj.rotation_euler = Euler((ang * 0.14, 0, twist), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)
            elif name == "HeroCloak":
                obj.rotation_euler = Euler((0.22 + abs(ang) * 0.25, 0, -twist), 'XYZ')
                obj.keyframe_insert("rotation_euler", frame=f)

    push_clip("Gallop", 25, gallop_keys)
    push_clip("Attack", 17, attack_keys)


def export_glb(filename, max_height=2.6, with_animations=False):
    out_path = os.path.join(MODELS_DIR, filename)
    bpy.context.view_layer.update()
    bake_raytraced_vertex_ao([o for o in bpy.context.scene.objects if o.type == 'MESH'], max_height=max_height)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=False,
        export_yup=True,
        export_apply=False if with_animations else True,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=True,
        export_normals=True,
        export_tangents=False,
        export_texcoords=True,
        export_animations=with_animations,
        export_nla_strips=with_animations,
        export_nla_strips_merged_animation_name="Gallop",
    )
    kb = os.path.getsize(out_path) / 1024.0
    tris = sum(len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == 'MESH')
    print(f"EXPORTED_V4_GLB: {filename} ({kb:.1f} KB, ~{tris} tris, anim={with_animations})")


def build_hero(kind):
    clear_scene()
    presets = {
        "baiqi":  ((0.24, 0.10, 0.06, 1), (0.06, 0.04, 0.04, 1), (0.14, 0.14, 0.16), (0.86, 0.65, 0.22), (0.58, 0.08, 0.06), 1.0),
        "sunbin": ((0.84, 0.82, 0.78, 1), (0.58, 0.54, 0.48, 1), (0.15, 0.34, 0.60), (0.88, 0.72, 0.28), (0.12, 0.26, 0.50), 1.0),
        "limu":   ((0.56, 0.54, 0.50, 1), (0.15, 0.15, 0.17, 1), (0.13, 0.39, 0.45), (0.82, 0.67, 0.34), (0.14, 0.36, 0.42), 1.02),
        "boss":   ((0.14, 0.11, 0.11, 1), (0.05, 0.04, 0.04, 1), (0.24, 0.14, 0.15), (0.82, 0.48, 0.20), (0.46, 0.08, 0.08), 1.18),
    }
    coat, mane, armor_rgb, trim_rgb, cloak_rgb, sc = presets[kind]
    m_horse = make_solid_pbr("HorseCoat", coat, roughness=0.72)
    m_mane = make_solid_pbr("HorseMane", mane, roughness=0.86)
    m_hoof = make_solid_pbr("Hoof", (0.09, 0.08, 0.08, 1), roughness=0.68)
    m_armor = make_textured_pbr("LamellarArmor", build_lamellar_armor_img(armor_rgb, trim_rgb), roughness=0.58, metallic=0.36 if kind != "sunbin" else 0.08)
    m_cloak = make_textured_pbr("EmbroideredCloak", build_fabric_cloak_img(cloak_rgb, trim_rgb), roughness=0.82)
    m_gold = make_solid_pbr("TrimGold", (*trim_rgb, 1.0), roughness=0.34, metallic=0.72)
    m_skin = make_solid_pbr("Skin", (0.78, 0.58, 0.45, 1.0), roughness=0.72)
    m_steel = make_solid_pbr("Steel", (0.74, 0.78, 0.84, 1.0), roughness=0.30, metallic=0.80)
    m_wood = make_solid_pbr("Wood", (0.32, 0.19, 0.10, 1.0), roughness=0.78)
    m_feather = make_solid_pbr("Feather", (0.94, 0.92, 0.86, 1.0), roughness=0.78)

    objs = {}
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
    objs["HorseBody"] = join_objects("HorseBody", body_parts, pivot=(0, 0, 0.95))

    for lname, lx, ly in [("LegFL", -0.20, -0.34), ("LegFR", 0.20, -0.34), ("LegBL", -0.20, 0.34), ("LegBR", 0.20, 0.34)]:
        lparts = [
            add_tapered_cyl(lname + "_u", (lx, ly, 0.56), 0.085, 0.062, 0.42, (0, 0, 0), 8, m_horse),
            add_tapered_cyl(lname + "_l", (lx, ly, 0.22), 0.058, 0.048, 0.34, (0, 0, 0), 8, m_horse),
            add_tapered_cyl(lname + "_h", (lx, ly, 0.04), 0.056, 0.062, 0.09, (0, 0, 0), 8, m_hoof),
        ]
        objs[lname] = join_objects(lname, lparts, pivot=(lx, ly, 0.76))

    rider_parts = [
        add_tapered_cyl("GTorso", (0.0, 0.03, 1.48), 0.24, 0.19, 0.50, (0, 0, 0), 10, m_armor),
        add_box("GChest",         (0.0, -0.10, 1.54), (0.35, 0.14, 0.33), (0.05, 0, 0), m_armor, 0.025, 1.6),
        add_ellipsoid("GHeart",   (0.0, -0.18, 1.56), (0.10, 0.04, 0.10), (0, 0, 0), m_gold, 10, 6),
        add_box("GBelt",          (0.0, 0.02, 1.28), (0.45, 0.30, 0.09), (0, 0, 0), m_gold, 0.015),
        add_ellipsoid("GPauldL",  (-0.28, 0.02, 1.66), (0.15, 0.16, 0.11), (0, 0.35, 0), m_armor, 10, 6),
        add_ellipsoid("GPauldR",  ( 0.28, 0.02, 1.66), (0.15, 0.16, 0.11), (0,-0.35, 0), m_armor, 10, 6),
        add_tapered_cyl("GArmL",  (-0.24, -0.18, 1.45), 0.068, 0.055, 0.38, (0.95, 0.22, 0), 8, m_armor),
        add_ellipsoid("GHead",    (0.0, 0.01, 1.88), (0.145, 0.155, 0.165), (0, 0, 0), m_skin, 10, 8),
    ]
    if kind == "baiqi":
        rider_parts += [
            add_ellipsoid("GHelm", (0.0, 0.02, 1.94), (0.165, 0.175, 0.145), (0, 0, 0), m_armor, 10, 8),
            add_box("GHelmBrow",   (0.0, -0.12, 1.93), (0.28, 0.08, 0.05), (0.15, 0, 0), m_gold, 0.01),
            add_tapered_cyl("GCrest", (0.0, 0.03, 2.13), 0.055, 0.028, 0.16, (0, 0, 0), 8, m_gold),
            add_ellipsoid("GPlume", (0.0, 0.18, 2.22), (0.055, 0.25, 0.095), (-0.42, 0, 0), m_cloak, 10, 6),
        ]
    elif kind == "sunbin":
        rider_parts += [
            add_box("CrownBase", (0.0, 0.02, 2.02), (0.20, 0.22, 0.16), (0, 0, 0), m_armor, 0.02),
            add_box("CrownPin",  (0.0, 0.02, 2.06), (0.34, 0.03, 0.03), (0, 0, 0), m_gold, 0.005),
            add_tapered_cyl("Scroll", (-0.28, -0.34, 1.44), 0.042, 0.042, 0.34, (0.2, 0.4, 0.3), 8, m_gold),
        ]
    elif kind == "limu":
        rider_parts += [
            add_ellipsoid("GHelm", (0.0, 0.02, 1.94), (0.165, 0.175, 0.145), (0, 0, 0), m_armor, 10, 8),
            add_box("GHelmRim",    (0.0, -0.02, 1.90), (0.34, 0.35, 0.07), (0, 0, 0), m_feather, 0.02),
            add_tapered_cyl("GCrest", (0.0, 0.03, 2.13), 0.05, 0.025, 0.16, (0, 0, 0), 8, m_gold),
            add_ellipsoid("GPlume", (0.0, 0.18, 2.24), (0.05, 0.25, 0.09), (-0.45, 0, 0), m_feather, 8, 6),
        ]
    else:
        rider_parts += [
            add_ellipsoid("BHelm", (0.0, 0.02, 1.95), (0.18, 0.19, 0.16), (0, 0, 0), m_armor, 10, 8),
            add_tapered_cyl("BHornL", (-0.20, -0.02, 2.10), 0.05, 0.01, 0.32, (0.1, 0.55, 0), 8, m_gold),
            add_tapered_cyl("BHornR", ( 0.20, -0.02, 2.10), 0.05, 0.01, 0.32, (0.1,-0.55, 0), 8, m_gold),
            add_box("BShield", (-0.42, -0.22, 1.44), (0.08, 0.54, 0.72), (0, 0.18, 0.25), m_armor, 0.02, 1.5),
            add_box("BShieldBoss", (-0.46, -0.24, 1.44), (0.05, 0.22, 0.28), (0, 0.18, 0.25), m_gold, 0.015),
        ]
    objs["HeroRider"] = join_objects("HeroRider", rider_parts, pivot=(0, 0, 1.48))
    objs["HeroCloak"] = build_flowing_cloak(m_cloak)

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
    elif kind == "boss":
        wparts = [
            add_tapered_cyl("GArmR", (0.34, -0.06, 1.50), 0.08, 0.065, 0.38, (0.55, -0.18, 0), 8, m_armor),
            add_tapered_cyl("AxeShaft", (0.40, -0.26, 1.62), 0.032, 0.028, 1.95, (0.22, 0.08, 0), 8, m_wood),
            add_box("AxeBlade", (0.44, -0.52, 2.38), (0.045, 0.42, 0.32), (0.22, 0.08, 0), m_steel, 0.012),
            add_box("AxeCollar", (0.42, -0.42, 2.38), (0.10, 0.10, 0.14), (0.22, 0.08, 0), m_gold, 0.01),
        ]
    else:
        wparts = [
            add_tapered_cyl("GArmR",    (0.32, -0.06, 1.50), 0.07, 0.058, 0.36, (0.55, -0.18, 0), 8, m_armor),
            add_tapered_cyl("HShaft",   (0.38, -0.26, 1.62), 0.026, 0.022, 2.15, (0.22, 0.08, 0), 8, m_wood),
            add_tapered_cyl("HSpearTip",(0.45, -0.48, 2.66), 0.058, 0.004, 0.42, (0.22, 0.08, 0), 6, m_steel),
            add_box("HGeBlade",         (0.42, -0.60, 2.40), (0.028, 0.32, 0.12), (0.35, 0.08, 0), m_steel, 0.008),
            add_box("HGoldCollar",      (0.43, -0.44, 2.44), (0.075, 0.075, 0.09), (0.22, 0.08, 0), m_gold, 0.01),
            add_ellipsoid("HTassel",    (0.41, -0.34, 2.30), (0.055, 0.11, 0.09), (0.5, 0, 0), m_cloak, 8, 6),
        ]
    objs["WeaponArm"] = join_objects("WeaponArm", wparts, pivot=(0.30, 0.02, 1.60))

    if sc != 1.0:
        for o in objs.values():
            o.scale = (sc, sc, sc)
            o.location = o.location * sc
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    add_keyframe_clips(objs)
    fname = "boss-general.glb" if kind == "boss" else f"hero-{kind}.glb"
    export_glb(fname, max_height=2.6 * sc, with_animations=True)


def build_uv_curved_roof(name, width, depth, base_z, ridge_h, mat_tile, mat_gold):
    mesh = bpy.data.meshes.new(name + "Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    cols, rows = 9, 9
    verts = []
    for r in range(rows):
        v = r / (rows - 1) - 0.5
        row_v = []
        for c in range(cols):
            u = c / (cols - 1) - 0.5
            x = u * width
            y = v * depth
            dist = max(abs(u) * 2.0, abs(v) * 2.0)
            slope = (1.0 - dist) ** 1.35 * ridge_h
            corner_lift = 0.24 * (abs(u) * 2.0) ** 2.2 * (abs(v) * 2.0) ** 2.2
            z = base_z + slope + corner_lift
            row_v.append(bm.verts.new((x, y, z)))
        verts.append(row_v)
    for r in range(rows - 1):
        for c in range(cols - 1):
            f = bm.faces.new((verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c]))
            uvs = [(c / (cols - 1) * 2.2, r / (rows - 1) * 1.6),
                   ((c + 1) / (cols - 1) * 2.2, r / (rows - 1) * 1.6),
                   ((c + 1) / (cols - 1) * 2.2, (r + 1) / (rows - 1) * 1.6),
                   (c / (cols - 1) * 2.2, (r + 1) / (rows - 1) * 1.6)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()
    solid = obj.modifiers.new("Solidify", type='SOLIDIFY')
    solid.thickness = 0.11
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=solid.name)
    shade_smooth(obj)
    obj.data.materials.append(mat_tile)

    ridge = add_box(name + "_Ridge", (0, 0, base_z + ridge_h + 0.08), (width * 0.44, 0.16, 0.16), (0, 0, 0), mat_gold, 0.02)
    finL = add_tapered_cyl(name + "_FinL", (-width * 0.24, 0, base_z + ridge_h + 0.22), 0.10, 0.03, 0.34, (0, -0.3, 0), 6, mat_gold)
    finR = add_tapered_cyl(name + "_FinR", ( width * 0.24, 0, base_z + ridge_h + 0.22), 0.10, 0.03, 0.34, (0,  0.3, 0), 6, mat_gold)
    return join_objects(name, [obj, ridge, finL, finR], pivot=(0, 0, base_z))


def build_uv_keep_qin():
    clear_scene()
    m_brick = make_textured_pbr("QinStoneBrick", build_stone_brick_img(), roughness=0.92)
    m_roof = make_textured_pbr("QinGlazedTiles", build_roof_tile_img(), roughness=0.62, metallic=0.10)
    m_wood = make_solid_pbr("PalaceTimber", (0.44, 0.14, 0.10, 1.0), roughness=0.74)
    m_wall = make_solid_pbr("PalacePlaster", (0.76, 0.69, 0.58, 1.0), roughness=0.88)
    m_gold = make_solid_pbr("ImperialGold", (0.86, 0.66, 0.22, 1.0), roughness=0.34, metallic=0.74)
    m_drum = make_solid_pbr("WarDrum", (0.68, 0.56, 0.38, 1.0), roughness=0.78)

    parts = [
        add_box("PlinthBase", (0, 0, 0.45), (5.2, 4.6, 0.90), (0, 0, 0), m_brick, 0.04, 0.55),
        add_box("PlinthTop",  (0, 0, 1.08), (4.7, 4.1, 0.44), (0, 0, 0), m_brick, 0.03, 0.60),
        add_box("Stair1", (0, -2.55, 0.22), (1.7, 0.65, 0.44), (0, 0, 0), m_brick, 0.02, 0.65),
        add_box("Stair2", (0, -2.28, 0.52), (1.6, 0.55, 0.42), (0, 0, 0), m_brick, 0.02, 0.65),
        add_box("Stair3", (0, -2.02, 0.82), (1.5, 0.50, 0.42), (0, 0, 0), m_brick, 0.02, 0.65),
        add_box("StairRailL", (-0.88, -2.30, 0.72), (0.16, 1.25, 0.55), (0.38, 0, 0), m_brick, 0.02, 0.65),
        add_box("StairRailR", ( 0.88, -2.30, 0.72), (0.16, 1.25, 0.55), (0.38, 0, 0), m_brick, 0.02, 0.65),
        add_box("HallCore", (0, 0.05, 1.95), (3.4, 2.5, 1.35), (0, 0, 0), m_wall, 0.03, 0.65),
        add_box("MainDoor", (0, -1.21, 1.82), (1.05, 0.08, 1.05), (0, 0, 0), m_wood, 0.02),
        add_box("DoorPlaque", (0, -1.26, 2.48), (1.15, 0.10, 0.34), (0, 0, 0), m_gold, 0.02),
        add_box("UpperHall", (0, 0.05, 3.12), (2.4, 1.7, 0.88), (0, 0, 0), m_wood, 0.03),
        add_tapered_cyl("DrumL", (-1.85, -1.45, 1.56), 0.28, 0.28, 0.40, (0, 1.57, 0), 10, m_drum),
        add_tapered_cyl("DrumR", ( 1.85, -1.45, 1.56), 0.28, 0.28, 0.40, (0, 1.57, 0), 10, m_drum),
    ]
    for px in (-1.95, -0.95, 0.95, 1.95):
        for py in (-1.55, 1.55):
            parts.append(add_tapered_cyl(f"Pillar_{px}_{py}", (px, py, 1.95), 0.10, 0.09, 1.32, (0, 0, 0), 8, m_wood))
    for i in range(-4, 5):
        if abs(i) <= 1:
            parts.append(add_box(f"MerlonB_{i}", (i * 0.54, 2.02, 1.44), (0.34, 0.18, 0.32), (0, 0, 0), m_brick, 0.015, 0.8))
        else:
            parts.append(add_box(f"MerlonF_{i}", (i * 0.54, -2.02, 1.44), (0.34, 0.18, 0.32), (0, 0, 0), m_brick, 0.015, 0.8))
            parts.append(add_box(f"MerlonB_{i}", (i * 0.54,  2.02, 1.44), (0.34, 0.18, 0.32), (0, 0, 0), m_brick, 0.015, 0.8))
    for j in range(-3, 4):
        parts.append(add_box(f"MerlonL_{j}", (-2.30, j * 0.56, 1.44), (0.18, 0.34, 0.32), (0, 0, 0), m_brick, 0.015, 0.8))
        parts.append(add_box(f"MerlonR_{j}", ( 2.30, j * 0.56, 1.44), (0.18, 0.34, 0.32), (0, 0, 0), m_brick, 0.015, 0.8))

    join_objects("KeepCitadelBody", parts, pivot=(0, 0, 0))
    build_uv_curved_roof("KeepLowerRoof", 4.65, 3.65, 2.55, 0.65, m_roof, m_gold)
    build_uv_curved_roof("KeepUpperRoof", 3.45, 2.60, 3.46, 0.86, m_roof, m_gold)
    export_glb("keep-qin.glb", max_height=4.5, with_animations=False)


if __name__ == "__main__":
    build_hero("baiqi")
    build_hero("sunbin")
    build_hero("limu")
    build_hero("boss")
    build_uv_keep_qin()
