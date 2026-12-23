"""
Path-traces the cutaway house: one room per agent, and the workshop under the street.

    python scripts/art/house.py <out-dir> <room> [scale] [samples]

Rooms: roof, research, code, games, qa, door, bench, cellar. Needs the `bpy` wheel.
"""
import math
import random
import sys

import bpy

out, room = sys.argv[1], sys.argv[2]
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 160

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(room)
W, H, D = 9.0, 3.3, 3.6  # a room: wide, high, deep


def material(name, colour, rough=0.6, emit=None, strength=0.0, metal=0.0):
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


CYAN, RED, AMBER, WHITE = (0.02, 0.62, 1.0), (1.0, 0.03, 0.03), (1.0, 0.33, 0.05), (1.0, 0.75, 0.5)
concrete = material("concrete", (0.10, 0.085, 0.085), 0.85)
dark = material("dark", (0.012, 0.014, 0.018), 0.45)
wood = material("wood", (0.13, 0.045, 0.018), 0.45)
steel = material("steel", (0.25, 0.27, 0.3), 0.35, metal=1)
cloth = material("cloth", (0.16, 0.012, 0.015), 0.9)
shell = material("shell", (0.32, 0.33, 0.36), 0.28)
glass = material("glass", (0.004, 0.006, 0.009), 0.08)
leaf = material("leaf", (0.015, 0.10, 0.035), 0.6)
glow = lambda c, s: material("glow", (0, 0, 0), 1, c, s)


def add(o, mat, bevel=0.0):
    o.data.materials.append(mat)
    if bevel:
        m = o.modifiers.new("b", "BEVEL")
        m.width, m.segments = bevel, 3
    return o


def box(mat, x, y, z, w, d, h, bevel=0.012, rot=(0, 0, 0)):
    """Centred on x, y; standing on z."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + h / 2), rotation=rot)
    o = bpy.context.object
    o.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return add(o, mat, bevel)


def tube(mat, x, y, z, r, h, rot=(0, 0, 0), n=32, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=h, location=(x, y, z + h / 2), rotation=rot)
    bpy.ops.object.shade_smooth_by_angle(angle=0.6)
    return add(bpy.context.object, mat)


def ball(mat, x, y, z, r, squash=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=40, ring_count=20)
    o = bpy.context.object
    o.scale = (1, 1, squash)
    bpy.ops.object.shade_smooth()
    return add(o, mat)


def lamp(x, y, z, size, colour, power, rot=(0, 0, 0)):
    light = bpy.data.lights.new("l", "AREA")
    light.size, light.color, light.energy = size, colour, power
    o = bpy.data.objects.new("l", light)
    o.location, o.rotation_euler = (x, y, z), rot
    bpy.context.collection.objects.link(o)


def screen(x, y, z, w, h, colour, strength=2.2, turn=0.0, rows=0):
    """A monitor with lines of light on it."""
    box(dark, x, y, z, w + 0.06, 0.05, h + 0.06, 0.015, (0, 0, turn))
    fx, fy = x + math.sin(turn) * 0.03, y - math.cos(turn) * 0.03
    box(material("s", (0, 0, 0), 0.4, tuple(c * 0.10 + 0.002 for c in colour), strength), fx, fy, z + 0.03, w, 0.006, h, 0, (0, 0, turn))
    for i in range(rows):
        lw = w * (0.18 + rnd.random() * 0.6)
        off = -w / 2 + 0.05 + lw / 2 + w * 0.08 * rnd.randint(0, 2)
        off = min(off, w / 2 - lw / 2 - 0.03)
        c = colour if rnd.random() < 0.7 else (AMBER if rnd.random() < 0.6 else WHITE)
        box(glow(c, strength * 1.6), fx + math.cos(turn) * off, fy + math.sin(turn) * off - 0.004, z + 0.03 + h * (0.9 - i * 0.82 / rows), lw, 0.004, h * 0.32 / rows, 0, (0, 0, turn))


def desk(x, y, w=2.0, z=0.0):
    box(wood, x, y, z + 0.74, w, 0.8, 0.05)
    for sx in (-1, 1):
        box(steel, x + sx * (w / 2 - 0.08), y, z, 0.04, 0.7, 0.74)


def robot(x, y, z, colour, turn=0.0, k=1.0):
    """One of the crew: a round, one-eyed machine on four short legs."""
    c, s = math.cos(turn), math.sin(turn)
    at = lambda dx, dy: (x + (c * dx - s * dy) * k, y + (s * dx + c * dy) * k)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = at(sx * 0.3, sy * 0.24)
            tube(steel, px, py, z + 0.02, 0.045 * k, 0.36 * k)
            ball(dark, px, py, z + 0.05 * k, 0.085 * k, 0.7)
            ball(shell, px, py, z + 0.36 * k, 0.1 * k)
    ball(shell, x, y, z + 0.58 * k, 0.4 * k, 0.72)
    hx, hy = at(0, -0.06)
    ball(shell, hx, hy, z + 0.92 * k, 0.27 * k, 0.86)
    ex, ey = at(0, -0.27)
    ball(dark, ex, ey, z + 0.93 * k, 0.125 * k)
    ix, iy = at(0, -0.365)
    ball(glow(colour, 9), ix, iy, z + 0.93 * k, 0.062 * k)
    for sx in (-1, 1):
        ax, ay = at(sx * 0.16, 0.05)
        tube(steel, ax, ay, z + 1.1 * k, 0.012 * k, 0.24 * k)
        ball(glow(colour, 5), ax, ay, z + 1.35 * k, 0.022 * k)
        px, py = at(sx * 0.42, -0.2)
        tube(steel, px, py, z + 0.5 * k, 0.035 * k, 0.42 * k, (math.radians(62), 0, turn))
    bx, by = at(0, -0.385)
    box(glow(colour, 3.5), bx, by, z + 0.52 * k, 0.2 * k, 0.02, 0.025 * k, 0, (0, 0, turn))


def person(x, y, z, k=1.0):
    """The one human: a coat, seen against the light."""
    coat, skin, hair = material("coat", (0.03, 0.036, 0.05), 0.8), material("skin", (0.42, 0.2, 0.13), 0.6), material("hair", (0.05, 0.028, 0.014), 0.8)
    for sx in (-1, 1):
        tube(dark, x + sx * 0.085 * k, y, z, 0.05 * k, 0.8 * k, r2=0.08 * k)
        ball(dark, x + sx * 0.09 * k, y - 0.04, z + 0.04 * k, 0.08 * k, 0.55)
        ball(coat, x + sx * 0.19 * k, y, z + 1.36 * k, 0.085 * k)
        # hands in the coat's pockets
        tube(coat, x + sx * 0.245 * k, y, z + 0.98 * k, 0.05 * k, 0.4 * k, (0, -sx * 0.16, 0), r2=0.065 * k)
        tube(coat, x + sx * 0.235 * k, y - 0.06, z + 0.78 * k, 0.045 * k, 0.28 * k, (-0.35, sx * 0.3, 0), r2=0.055 * k)
    tube(coat, x, y, z + 0.5 * k, 0.24 * k, 0.6 * k, r2=0.18 * k)
    tube(coat, x, y, z + 1.09 * k, 0.18 * k, 0.33 * k, r2=0.15 * k)
    ball(coat, x, y, z + 1.4 * k, 0.17 * k, 0.55)
    tube(cloth, x, y, z + 1.45 * k, 0.09 * k, 0.08 * k)
    ball(skin, x, y, z + 1.66 * k, 0.1 * k, 1.22)
    ball(hair, x, y + 0.02, z + 1.71 * k, 0.108 * k, 1.05)


def shelves(x, y, w, h, z=0.0, kind="books"):
    n = max(2, int(h / 0.45))
    box(dark, x, y + 0.14, z, w, 0.03, h)
    for i in range(n + 1):
        box(wood, x, y, z + i * h / n, w, 0.3, 0.03)
    for i in range(n):
        px = x - w / 2 + 0.05
        while px < x + w / 2 - 0.08:
            b = 0.03 + rnd.random() * 0.05 if kind == "books" else 0.16 + rnd.random() * 0.2
            bh = (0.2 + rnd.random() * 0.13) if kind == "books" else 0.12 + rnd.random() * 0.18
            tone = rnd.choice([(0.2, 0.015, 0.015), (0.02, 0.07, 0.09), (0.16, 0.09, 0.03), (0.05, 0.05, 0.06), (0.25, 0.2, 0.15)])
            if rnd.random() < 0.88:
                box(material("i", tone, 0.7), px + b / 2, y, z + i * h / n + 0.03, b * 0.92, 0.2, bh, 0.006)
            px += b
    return n


def rack(x, y, h=2.2, w=0.7):
    box(dark, x, y, 0, w, 0.6, h, 0.02)
    for i in range(int(h / 0.11) - 1):
        z = 0.1 + i * 0.11
        box(steel, x, y - 0.305, z, w * 0.88, 0.01, 0.08, 0.004)
        for j in range(5):
            if rnd.random() < 0.7:
                box(glow(rnd.choice([CYAN, CYAN, AMBER, RED]), 7), x - w * 0.34 + j * 0.05, y - 0.314, z + 0.035, 0.018, 0.006, 0.012, 0)


def shellroom(colour, wall=concrete, window=False):
    box(wall, 0, D / 2, 0, W, 0.1, H, 0)
    box(wall, -W / 2 - 0.05, 0, 0, 0.1, D, H, 0)
    box(wall, W / 2 + 0.05, 0, 0, 0.1, D, H, 0)
    box(material("floor", (0.05, 0.03, 0.025), 0.22), 0, 0, -0.1, W, D, 0.1, 0)
    box(wall, 0, 0, H, W, D, 0.1, 0)
    # beams and ducts
    for bx in (-3, 0, 3):
        box(dark, bx, 0, H - 0.18, 0.14, D, 0.18)
    tube(steel, 0, 1.2, H - 0.42, 0.13, W, (0, math.pi / 2, 0)).location = (0, 1.25, H - 0.38)


def pendant(x, y, colour, power=60, drop=0.75):
    tube(dark, x, y, H - drop, 0.008, drop)
    tube(dark, x, y, H - drop - 0.14, 0.2, 0.16, r2=0.04)
    ball(glow(colour, 14), x, y, H - drop - 0.13, 0.055)
    lamp(x, y, H - drop - 0.2, 0.25, colour, power)


def plant(x, y, k=1.0):
    tube(material("pot", (0.2, 0.05, 0.02), 0.8), x, y, 0, 0.14 * k, 0.28 * k, r2=0.19 * k)
    for i in range(16):
        a, t = rnd.random() * 6.28, 0.3 + rnd.random() * 0.7
        r = 0.32 * t * k
        ball(leaf, x + r * math.cos(a), y + r * math.sin(a) * 0.7, (0.4 + rnd.random() * 0.75) * k, 0.085 * k, 0.45)


size = (1500, 600)
eye, aim, lens = (0, -11.2, 1.8), (0, 0, 1.52), 45
exposure = {"roof": 0.7, "qa": 0.55, "code": 1.3, "games": 1.5}.get(room, 1.35)

if room == "roof":
    # The human, his rules on the lit board, and the city's glow behind.
    box(concrete, 0, 0, -0.4, 40, 3.4, 0.4, 0)
    box(concrete, 0, 1.5, 0, 40, 0.18, 0.34)
    person(-0.6, 0.2, 0, 1.08)
    box(dark, -3.2, 0.4, 0, 1.3, 1.2, 1.5)
    box(steel, -3.2, 0.4, 1.5, 1.4, 1.3, 0.06)
    box(material("door", (0.1, 0.012, 0.012), 0.5), -3.0, -0.21, 0, 0.62, 0.02, 1.3)
    ball(glow(AMBER, 20), -3.0, -0.27, 1.4, 0.05)
    lamp(-3.0, -0.6, 1.4, 0.2, AMBER, 26)
    for x, h in ((3.0, 2.7), (3.6, 1.9)):
        tube(steel, x, 0.6, 0, 0.03, h, r2=0.012)
        for i in range(3):
            box(steel, x, 0.6, h * (0.6 + i * 0.13), 0.7 - i * 0.16, 0.015, 0.015, 0)
        ball(glow(RED, 24), x, 0.6, h + 0.02, 0.035)
    tube(steel, 2.0, 0.5, 0, 0.05, 0.5)
    ball(shell, 2.0, 0.5, 0.72, 0.42, 0.45)
    for x in (4.6, -5.0, -5.5):
        tube(dark, x, 0.5, 0, 0.12, 0.7)
    lamp(0, 14, 3, 18, (1, 0.14, 0.05), 5200, (math.radians(-88), 0, 0))
    lamp(-4, -8, 6, 6, (0.1, 0.45, 0.65), 420, (math.radians(50), 0, math.radians(-20)))
elif room == "research":
    shellroom(CYAN)
    shelves(-2.9, 1.45, 2.9, 2.5)
    shelves(3.3, 1.45, 1.9, 2.5)
    desk(0.4, 0.5, 2.6)
    screen(-0.25, 0.72, 0.9, 0.95, 0.56, CYAN, rows=9, turn=0.12)
    screen(0.85, 0.75, 0.9, 0.95, 0.56, CYAN, rows=9, turn=-0.1)
    for i in range(7):
        box(material("p", (0.5, 0.42, 0.33), 0.9), -0.75 + rnd.random() * 0.12, 0.25, 0.79 + i * 0.035, 0.3, 0.38, 0.03, 0.004, (0, 0, rnd.random() * 0.4))
    robot(-0.9, -0.75, 0, CYAN, 0.45)
    pendant(-2.4, -0.1, AMBER, 95)
    pendant(2.2, 0.0, AMBER, 80)
    plant(3.9, -0.6)
    for i in range(5):
        box(material("p", (0.4, 0.33, 0.25), 0.9), -3.2 + i * 0.07, -0.5, i * 0.06, 0.4, 0.3, 0.055, 0.004, (0, 0, rnd.random()))
elif room == "code":
    shellroom(CYAN)
    desk(-0.3, 0.7, 3.6)
    for x, t in ((-1.5, 0.22), (-0.3, 0.0), (0.9, -0.22)):
        screen(x, 0.95 - abs(t) * 0.5, 0.92, 1.08, 0.64, CYAN, 2.6, t, 12)
    screen(-0.3, 1.1, 1.72, 1.9, 0.62, AMBER, 1.6, 0, 8)
    robot(-0.3, -0.35, 0, AMBER, 2.75)
    rack(3.1, 1.2)
    rack(3.85, 1.2)
    rack(-3.9, 1.2)
    box(glow(CYAN, 5), 0, 1.7, 0.03, W * 0.96, 0.02, 0.025, 0)
    lamp(0, 0.2, H - 0.3, 1.5, (0.2, 0.55, 0.9), 60)
    pendant(2.1, -0.4, AMBER, 45)
    box(cloth, -3.0, 0.3, 0, 0.9, 0.8, 0.42, 0.12)
elif room == "games":
    shellroom(RED)
    for i, (x, c) in enumerate(((-3.6, RED), (-2.7, AMBER), (-1.8, CYAN))):
        box(material("cab", (0.10, 0.01, 0.014) if i != 1 else (0.01, 0.05, 0.07), 0.35), x, 1.15, 0, 0.74, 0.7, 1.95, 0.05)
        screen(x, 0.8, 1.02, 0.54, 0.46, c, 3.0, 0, 5)
        box(glow(c, 5), x, 0.79, 1.72, 0.56, 0.02, 0.12, 0)
        box(dark, x, 0.68, 0.84, 0.66, 0.34, 0.07)
    screen(1.3, 1.4, 1.15, 2.9, 1.4, RED, 2.0, 0, 0)
    for i in range(26):
        gx, gz = rnd.randint(-8, 8) * 0.16, rnd.randint(0, 7) * 0.16
        box(glow(rnd.choice([RED, AMBER, CYAN, AMBER]), 3.6), 1.3 + gx, 1.35, 1.27 + gz, 0.13, 0.01, 0.13, 0.01)
    box(cloth, 1.3, 0.1, 0, 2.3, 0.85, 0.42, 0.14)
    box(cloth, 1.3, -0.3, 0.3, 2.3, 0.22, 0.4, 0.1)
    robot(0.75, -0.95, 0, RED, 0.35)
    robot(2.35, -1.0, 0, AMBER, -0.4, 0.62)
    lamp(-2.7, -0.2, H - 0.3, 1.0, (1, 0.12, 0.08), 90)
    lamp(3.4, -0.2, H - 0.3, 0.8, AMBER, 60)
    plant(3.95, 0.9, 1.1)
elif room == "qa":
    shellroom(WHITE, material("tile", (0.24, 0.25, 0.27), 0.35))
    box(steel, 0, 0.7, 0.84, 5.2, 0.85, 0.05)
    for x in (-2.5, 0, 2.5):
        box(steel, x, 0.7, 0, 0.06, 0.7, 0.84)
    # the same page on a row of screens, wide to narrow
    for x, w, h in ((-1.95, 1.25, 0.78), (-0.75, 0.82, 0.6), (0.0, 0.42, 0.62), (0.5, 0.3, 0.56), (0.92, 0.24, 0.48)):
        screen(x, 0.95, 0.94, w, h, CYAN if x < 0.4 else AMBER, 2.4, 0, 6)
    robot(-0.55, -0.6, 0, CYAN, 0.15)
    tube(steel, 1.9, 0.6, 0.89, 0.02, 0.62)
    ball(glow((0.1, 1.0, 0.35), 9), 1.9, 0.6, 1.72, 0.1)
    ball(glow(RED, 0.8), 1.9, 0.6, 1.48, 0.1)
    for x in (-3.2, -1.1, 1.1, 3.2):
        box(glow((0.75, 0.9, 1.0), 6), x, 0.4, H - 0.24, 1.3, 0.12, 0.04, 0)
        lamp(x, 0.4, H - 0.3, 1.1, (0.75, 0.9, 1.0), 42)
    shelves(3.6, 1.45, 1.4, 2.2, kind="kit")
    box(shell, -3.7, 1.2, 0, 1.1, 0.8, 1.9, 0.05)
    box(glass, -3.7, 0.79, 0.7, 0.8, 0.02, 0.9, 0.02)
elif room == "door":
    # Street level: the gate everything leaves through.
    shellroom(AMBER)
    box(steel, 0.6, 1.5, 0, 2.7, 0.2, 2.75, 0.03)
    box(dark, 0.6, 1.4, 0.08, 2.4, 0.1, 2.5, 0.02)
    for i in range(9):
        box(steel, 0.6, 1.34, 0.12 + i * 0.27, 2.3, 0.03, 0.22, 0.02)
    box(glow((0.1, 1.0, 0.35), 8), 0.6, 1.38, 2.83, 1.2, 0.03, 0.09, 0)
    lamp(0.6, 0.9, 2.75, 0.8, (0.1, 1.0, 0.35), 40)
    for i, x in enumerate((-3.6, -2.9, -3.3, 3.2, 3.8)):
        box(material("crate", (0.17, 0.08, 0.03), 0.8), x, 0.7 + (i % 2) * 0.3, 0.62 if i == 2 else 0, 0.62, 0.6, 0.6, 0.02)
        box(glow(CYAN, 5), x, 0.39 + (i % 2) * 0.3, (0.62 if i == 2 else 0) + 0.4, 0.2, 0.01, 0.04, 0)
    robot(-1.5, -0.3, 0, (0.1, 1.0, 0.35), 0.3, 1.12)
    pendant(-3.0, -0.4, AMBER, 90)
    pendant(3.2, -0.4, AMBER, 90)
elif room == "bench":
    # Below the street: a long vault with a bench. The games hang in front of it on the page.
    size, H, D, W = (2000, 1100), 6.2, 9.0, 16.0
    brick = material("brick", (0.10, 0.03, 0.022), 0.85)
    box(brick, 0, D / 2, 0, W, 0.2, H, 0)
    box(material("wet", (0.02, 0.018, 0.02), 0.12), 0, 0, -0.1, W, 20, 0.1, 0)
    for i in range(5):
        y = -4 + i * 2.1
        for sx in (-1, 1):
            box(brick, sx * 5.6, y, 0, 0.9, 0.7, 3.4, 0.03)
            box(steel, sx * 5.6, y, 0.0, 1.0, 0.8, 0.12)
        for a in range(17):
            t = math.pi * a / 16
            box(brick, 5.6 * math.cos(t), y, 3.3 + 2.4 * math.sin(t), 0.8, 0.7, 0.5, 0.02, (0, -t + math.pi / 2, 0))
    for sx in (-1, 1):
        for i in range(4):
            y = -3 + i * 2.1
            ball(glow(AMBER, 12), sx * 5.0, y, 2.9, 0.09)
            lamp(sx * 4.8, y, 2.9, 0.3, AMBER, 75, (0, sx * 0.9, 0))
        shelves(sx * 3.2, 4.0, 3.0, 2.4, kind="kit")
    box(glow(CYAN, 2.2), 0, 4.3, 3.0, 4.8, 0.04, 0.05, 0)
    lamp(0, 3.6, 3.0, 3, CYAN, 190, (math.radians(30), 0, 0))
    desk(0, 2.8, 4.6)
    robot(1.0, 1.2, 0, RED, 0.3)
    for sx in (-0.7, 0.7):
        box(steel, sx, -2, 0, 0.07, 18, 0.06, 0.01)
    eye, aim, lens, exposure = (0, -13.5, 2.3), (0, 0, 2.45), 34, 1.0
elif room == "cellar":
    # Rock: what the experiment wall is set into.
    size = (1600, 1000)
    rock = material("rock", (0.05, 0.03, 0.03), 0.75)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=260, y_subdivisions=160, size=1, location=(0, 2, 2), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.object
    o.scale = (20, 13, 1)
    add(o, rock)
    bpy.ops.object.shade_smooth()
    for kind, sz, st in (("CLOUDS", 2.2, 1.6), ("VORONOI", 1.1, 0.5), ("CLOUDS", 0.22, 0.12)):
        tx = bpy.data.textures.new(kind, kind)
        tx.noise_scale = sz
        dm = o.modifiers.new("d", "DISPLACE")
        dm.texture, dm.strength, dm.texture_coords = tx, st, "GLOBAL"
    lamp(-7, -3, 8, 1.5, (1, 0.14, 0.04), 1700, (math.radians(50), math.radians(-35), 0))
    lamp(7, -3, -3, 1.5, (0.02, 0.5, 0.8), 1300, (math.radians(120), math.radians(35), 0))
    eye, aim, lens = (0, -14, 2), (0, 0, 2), 38

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.01, 0.02, 0.03, 1)
if room not in ("roof", "cellar"):
    lamp(0, -7, 5.5, 5, (0.25, 0.5, 0.7), 120, (math.radians(55), 0, 0))

cam = bpy.data.cameras.new("c")
cam.lens = lens
cam_o = bpy.data.objects.new("c", cam)
bpy.context.collection.objects.link(cam_o)
cam_o.location = eye
cam_o.rotation_euler = (math.atan2(aim[1] - eye[1], eye[2] - aim[2]), 0, 0)
scene.camera = cam_o
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 7
scene.cycles.sample_clamp_indirect = 4
scene.render.film_transparent = room == "roof"
scene.render.resolution_x, scene.render.resolution_y = (int(v * scale) for v in size)
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Punchy"
scene.view_settings.exposure = exposure
scene.render.filepath = f"{out}/room-{room}.png"
bpy.ops.render.render(write_still=True)
