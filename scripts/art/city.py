"""
Models and path-traces the city: Stockholm across the water at the end of dusk.

    python scripts/art/city.py <out-dir> far|near [scale]

Needs the `bpy` wheel (Blender as a module). Every building is generated from a
fixed seed; the landmarks are simplified by hand. Film is transparent where the
sky would be, so the page can move the layers apart.
"""
import math
import random
import sys

import bpy

out, layer = sys.argv[1], sys.argv[2]
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 96

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(9)


def material(name, colour, rough=0.7, emit=None, strength=0.0, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


WALL = [material(f"wall{i}", c, 0.85) for i, c in enumerate([(0.05, 0.022, 0.018), (0.035, 0.025, 0.026), (0.06, 0.03, 0.018), (0.02, 0.026, 0.032)])]
ROOF = material("roof", (0.012, 0.016, 0.02), 0.45)
COPPER = material("copper", (0.03, 0.075, 0.065), 0.5)
GOLD = material("gold", (0.8, 0.4, 0.08), 0.3, (1, 0.45, 0.1), 0.6, 0.8)
WARM = material("warm", (0, 0, 0), 1, (1.0, 0.25, 0.04), 1.5)
PALE = material("pale", (0, 0, 0), 1, (1.0, 0.42, 0.12), 1.7)
CYAN = material("cyan", (0, 0, 0), 1, (0.03, 0.6, 0.9), 2)
RED = material("red", (0, 0, 0), 1, (1.0, 0.03, 0.03), 14)

boxes = {}


def quad(mat, verts):
    v, f = boxes.setdefault(mat.name, ([], []))
    n = len(v)
    v.extend(verts)
    f.append(tuple(range(n, n + len(verts))))


def box(mat, x, y, z, w, d, h):
    a, b, c, e = x - w / 2, x + w / 2, y - d / 2, y + d / 2
    p = [(a, c, z), (b, c, z), (b, e, z), (a, e, z), (a, c, z + h), (b, c, z + h), (b, e, z + h), (a, e, z + h)]
    for i in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)):
        quad(mat, [p[k] for k in i])


def gable(mat, x, y, z, w, d, h):
    a, b, c, e = x - w / 2 - 0.02, x + w / 2 + 0.02, y - d / 2 - 0.03, y + d / 2 + 0.03
    quad(mat, [(a, c, z), (b, c, z), (b, y, z + h), (a, y, z + h)])
    quad(mat, [(b, e, z), (a, e, z), (a, y, z + h), (b, y, z + h)])
    quad(mat, [(a, e, z), (a, c, z), (a, y, z + h)])
    quad(mat, [(b, c, z), (b, e, z), (b, y, z + h)])


def cone(mat, x, y, z, r1, r2, h, n=16):
    ring = lambda r, zz: [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), zz) for i in range(n)]
    a, b = ring(r1, z), ring(r2, z + h)
    for i in range(n):
        j = (i + 1) % n
        quad(mat, [a[i], a[j], b[j], b[i]])
    quad(mat, b)


def windows(x, front, z, w, h, lit, step=0.16, tall=0.09):
    cols = int((w - 0.1) / step)
    rows = int((h - 0.1) / 0.24)
    for r in range(rows):
        run = rnd.random() < 0.06
        for c in range(cols):
            if rnd.random() < lit or run:
                wx = x - w / 2 + 0.1 + (c + 0.5) * ((w - 0.2) / max(cols, 1))
                wz = z + 0.12 + r * 0.24
                m = CYAN if rnd.random() < 0.05 else PALE if rnd.random() < 0.4 else WARM
                quad(m, [(wx - 0.03, front - 0.004, wz), (wx + 0.03, front - 0.004, wz), (wx + 0.03, front - 0.004, wz + tall), (wx - 0.03, front - 0.004, wz + tall)])


HAZE = {}


def hazy(m, row):
    """The further back a row stands, the more of the dusk hangs in front of it."""
    if not row:
        return m
    name = f"{m.name}-{row}"
    if name not in HAZE:
        c = m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value
        HAZE[name] = material(name, c[:3], 0.8, (1, 0.10, 0.07), 0.022 * row)
    return HAZE[name]


def house(x, y, w, d, h, lit, z=0.0, haze=0):
    wall = hazy(rnd.choice(WALL), haze)
    ROOF, COPPER = hazy(globals()["ROOF"], haze), hazy(globals()["COPPER"], haze)
    box(wall, x, y, z, w, d, h)
    windows(x, y - d / 2, z, w, h, lit)
    top = z + h
    kind = rnd.random()
    if kind < 0.62:
        gable(COPPER if rnd.random() < 0.3 else ROOF, x, y, top, w, d, 0.18 + rnd.random() * 0.22)
        for _ in range(rnd.randint(0, 3)):
            box(wall, x + (rnd.random() - 0.5) * w * 0.8, y, top + 0.05, 0.07, 0.07, 0.36)
    else:
        box(ROOF, x, y, top, w * 1.02, d * 1.02, 0.05)
        if rnd.random() < 0.6:
            box(wall, x + (rnd.random() - 0.5) * w * 0.4, y, top, w * 0.35, d * 0.5, 0.2)
        if rnd.random() < 0.4:
            cone(ROOF, x + w * 0.2, y, top, 0.008, 0.004, 0.7, 5)


def city_hall(x, y, k=1.0):
    brick = WALL[2]
    box(brick, x + 1.6 * k, y, 0, 3.0 * k, 0.8, 0.9 * k)
    windows(x + 1.6 * k, y - 0.4, 0, 3.0 * k, 0.9 * k, 0.55)
    gable(COPPER, x + 1.6 * k, y, 0.9 * k, 3.0 * k, 0.8, 0.22 * k)
    box(brick, x, y, 0, 0.62 * k, 0.62 * k, 3.1 * k)
    windows(x, y - 0.31 * k, 0.4, 0.62 * k, 2.4 * k, 0.15)
    box(COPPER, x, y, 3.1 * k, 0.5 * k, 0.5 * k, 0.12 * k)
    for dx in (-0.17, 0, 0.17):
        for dy in (-0.17, 0.17):
            box(brick, x + dx * k, y + dy * k, 3.2 * k, 0.05, 0.05, 0.32 * k)
    cone(COPPER, x, y, 3.5 * k, 0.24 * k, 0.12 * k, 0.28 * k)
    cone(GOLD, x, y, 3.78 * k, 0.02, 0.012, 0.42 * k, 6)
    for dx in (-0.07, 0, 0.07):
        cone(GOLD, x + dx * k, y, (4.14 if dx else 4.2) * k, 0.012, 0.045 * k, 0.05 * k, 8)


def spire(x, y, base, tip, w):
    box(WALL[2], x, y, 0, w, w, base)
    windows(x, y - w / 2, base * 0.55, w, base * 0.4, 0.4)
    cone(ROOF, x, y, base, w * 0.62, 0.012, tip, 8)
    cone(GOLD, x, y, base + tip - 0.02, 0.01, 0.01, 0.16, 5)


def lattice_spire(x, y, base, tip, w):
    """Riddarholmen's open cast-iron spire."""
    box(WALL[2], x, y, 0, w, w, base)
    windows(x, y - w / 2, base * 0.5, w, base * 0.4, 0.35)
    for i in range(8):
        a = i * math.pi / 4
        for t in range(9):
            r0, r1 = w * 0.55 * (1 - t / 9), w * 0.55 * (1 - (t + 1) / 9)
            z0, z1 = base + tip * t / 9, base + tip * (t + 1) / 9
            p, q = (x + r0 * math.cos(a), y + r0 * math.sin(a)), (x + r1 * math.cos(a), y + r1 * math.sin(a))
            quad(ROOF, [(p[0] - 0.012, p[1], z0), (p[0] + 0.012, p[1], z0), (q[0] + 0.01, q[1], z1), (q[0] - 0.01, q[1], z1)])
    for t in range(1, 9):
        cone(ROOF, x, y, base + tip * t / 9, w * 0.55 * (1 - t / 9) + 0.01, w * 0.55 * (1 - t / 9) + 0.01, 0.02, 8)
    cone(GOLD, x, y, base + tip, 0.01, 0.006, 0.2, 5)


def kaknas(x, y, k):
    box(WALL[3], x, y, 0, 0.42 * k, 0.42 * k, 3.9 * k)
    for i in range(3):
        box(WALL[3], x, y, (3.0 + i * 0.34) * k, 0.86 * k, 0.86 * k, 0.24 * k)
        box(PALE, x, y, (3.08 + i * 0.34) * k, 0.87 * k, 0.87 * k, 0.05 * k)
    cone(ROOF, x, y, 4.0 * k, 0.05 * k, 0.012, 1.3 * k, 8)
    box(RED, x, y, 5.3 * k, 0.045, 0.045, 0.045)
    box(RED, x, y, 4.6 * k, 0.05, 0.05, 0.03)


def globe(x, y, r):
    n, m = 28, 14
    mat = material("globe", (0.25, 0.22, 0.24), 0.6, (0.5, 0.08, 0.08), 0.25)
    pt = lambda i, j: (x + r * math.sin(math.pi * j / m) * math.cos(2 * math.pi * i / n), y + r * math.sin(math.pi * j / m) * math.sin(2 * math.pi * i / n), r * 0.75 + r * math.cos(math.pi * j / m))
    for j in range(m):
        for i in range(n):
            quad(mat, [pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j)])


def flush():
    mats = {m.name: m for m in bpy.data.materials}
    for name, (v, f) in boxes.items():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(v, [], f)
        mesh.materials.append(mats[name])
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))


def area(loc, rot, size, colour, power):
    light = bpy.data.lights.new("a", "AREA")
    light.size, light.color, light.energy = size, colour, power
    o = bpy.data.objects.new("a", light)
    o.location, o.rotation_euler = loc, rot
    bpy.context.collection.objects.link(o)


world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes["Background"]
coord, sep, ramp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
nt.links.new(coord.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs["Z"], ramp.inputs[0])
nt.links.new(ramp.outputs[0], bg.inputs[0])
stops = ramp.color_ramp.elements
stops[0].position, stops[0].color = 0.0, (0.55, 0.075, 0.02, 1)
stops[1].position, stops[1].color = 0.7, (0.002, 0.012, 0.02, 1)
for at, c in ((0.07, (0.24, 0.018, 0.022, 1)), (0.2, (0.05, 0.012, 0.026, 1)), (0.4, (0.006, 0.02, 0.032, 1))):
    stops.new(at).color = c
bg.inputs[1].default_value = 1.0

cam = bpy.data.cameras.new("c")
cam_o = bpy.data.objects.new("c", cam)
bpy.context.collection.objects.link(cam_o)
scene.camera = cam_o

if layer == "far":
    for row, (y, lo, hi, lit) in enumerate([(9, 1.2, 2.5, 0.10), (6.5, 0.9, 1.9, 0.15), (4, 0.6, 1.5, 0.22), (2, 0.45, 1.1, 0.32)]):
        x = -22.0
        while x < 22:
            w = 0.7 + rnd.random() * 1.1
            hill = 0.7 * math.exp(-((x + 6) / 4) ** 2) + 0.5 * math.exp(-((x - 9) / 3) ** 2)
            house(x + w / 2, y + rnd.random() * 0.4, w, 0.9, lo + rnd.random() * (hi - lo) + hill * (row < 3), lit, haze=3 - row)
            x += w + rnd.random() * 0.12
    box(WALL[3], 0, 1.2, -0.3, 60, 0.5, 0.42)
    city_hall(3.1, 1.2, 1.12)
    lattice_spire(-1.6, 3.0, 2.0, 2.2, 0.5)
    spire(-4.4, 4.4, 2.3, 2.5, 0.55)
    spire(8.1, 4.6, 2.0, 1.9, 0.5)
    spire(-9.6, 3.6, 1.9, 1.6, 0.45)
    kaknas(11.2, 8.5, 1.05)
    globe(-12.4, 8.5, 1.9)
    for i in range(90):
        x = -20 + i * 40 / 89 + rnd.random() * 0.1
        box(PALE if i % 3 else WARM, x, 0.9, 0.14, 0.035, 0.035, 0.05)
    # the water
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -30, 0))
    water = bpy.context.object
    water.scale = (120, 62, 1)
    m = material("water", (0.002, 0.008, 0.012), 0.04)
    b = m.node_tree.nodes["Principled BSDF"]
    tex, mp, bump, geo = (m.node_tree.nodes.new(f"ShaderNode{n}") for n in ("TexNoise", "Mapping", "Bump", "NewGeometry"))
    m.node_tree.links.new(geo.outputs["Position"], mp.inputs[0])
    mp.inputs["Scale"].default_value = (0.9, 3.2, 1)
    m.node_tree.links.new(mp.outputs[0], tex.inputs["Vector"])
    tex.inputs["Scale"].default_value, tex.inputs["Detail"].default_value = 1.7, 5
    m.node_tree.links.new(tex.outputs[0], bump.inputs["Height"])
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.35, 0.1
    m.node_tree.links.new(bump.outputs[0], b.inputs["Normal"])
    water.data.materials.append(m)
    flush()
    cam.lens = 40
    cam_o.location = (0.4, -19, 2.3)
    cam_o.rotation_euler = (math.radians(90.5), 0, 0)
    size = (2200, 1000)
    area((0, 30, 9), (math.radians(-75), 0, 0), 30, (1, 0.16, 0.05), 5200)
    area((-10, -14, 14), (math.radians(35), 0, 0), 20, (0.12, 0.45, 0.6), 4200)
else:
    # Rooftops close by: chimneys, dormers and aerials against the light.
    x = -7.5
    while x < 7.5:
        w = 1.5 + rnd.random() * 1.4
        h = 1.2 + rnd.random() * 1.1
        house(x + w / 2, rnd.random() * 0.8, w, 1.7, h, 0.13)
        for _ in range(2):
            ax = x + rnd.random() * w
            cone(ROOF, ax, 0.2, h, 0.011, 0.006, 0.9 + rnd.random() * 0.6, 5)
            box(ROOF, ax, 0.2, h + 0.75, 0.26, 0.012, 0.012)
            box(ROOF, ax, 0.2, h + 0.62, 0.18, 0.012, 0.012)
        cone(ROOF, x + w * 0.5, 0, h, 0.02, 0.012, 1.5, 6)
        box(RED, x + w * 0.5, 0, h + 1.5, 0.035, 0.035, 0.035)
        x += w + 0.02
    flush()
    cam.lens = 38
    cam_o.location = (0, -10, 2.9)
    cam_o.rotation_euler = (math.radians(86), 0, 0)
    size = (2200, 760)
    area((3, 16, 5), (math.radians(-80), 0, 0), 14, (1, 0.17, 0.05), 1900)
    area((-6, -9, 8), (math.radians(45), 0, 0), 8, (0.12, 0.5, 0.65), 900)

scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = (int(v * scale) for v in size)
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Punchy"
scene.view_settings.exposure = 0.6
scene.render.filepath = f"{out}/city-{layer}.png"
bpy.ops.render.render(write_still=True)
