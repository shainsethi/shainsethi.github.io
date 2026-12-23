# Shain as a character: head from Blender Studio's CC0 stylised head, everything else sculpted here. Soles at z 0, 3 high, facing -y
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils.bvhtree import BVHTree
src, out = sys.argv[-2:]; bpy.ops.wm.read_factory_settings(use_empty=True); rng = np.random.default_rng(7)
def lin(h): h = h.lstrip('#'); return [((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))]
MAT = {}
def mat(name, colour, rough=.8, glow=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*lin(colour), 1); b.inputs['Roughness'].default_value = rough
    if glow: b.inputs['Emission Color'].default_value = (*lin(colour), 1); b.inputs['Emission Strength'].default_value = glow
    MAT[name] = m; return m
for a in (('skin', '#ffffff', .55), ('hair', '#141113', .6), ('navy', '#1d2447', .62), ('cream', '#e9dac6', .9), ('taupe', '#a99f8e', .85), ('tee', '#121216', .85), ('denim', '#46506a', .88), ('white', '#f4f4f2', .5), ('blue', '#1f2de6', .38), ('dark', '#17181d', .5), ('eye', '#ffffff', .12), ('glow', '#5b86ff', .4, 3)): mat(*a)

# ---------- head
K = 2.83; HX = A(0, .03, 1.932)
with bpy.data.libraries.load(src) as (a, b): b.objects = ['GEO-head_stylized']
head = b.objects[0]; bpy.context.scene.collection.objects.link(head); head.matrix_world.identity(); head.name = 'head'; me = head.data
P0 = np.array([v.co[:] for v in me.vertices]); print('head local', P0.min(0), P0.max(0)); P = P0.copy()
if abs(P0[:, 0].mean()) > .5: P0 -= A(2.083, 0, .556); P = P0.copy()
sx = np.sign(P0[:, 0]); ax = np.abs(P0[:, 0]); x, y, z = P0.T
def pull(c, r, d, pair=True):
    """move the skin round a point, softly, on both sides"""
    global P
    for s in ((1, -1) if pair else (1,)):
        w = np.clip(1 - np.linalg.norm((P0 - A(c[0] * s, c[1], c[2])) / (r if hasattr(r, '__len__') else 1), axis=1) / (1 if hasattr(r, '__len__') else r), 0, 1); w = w * w * (3 - 2 * w); P += w[:, None] * A(d[0] * s, d[1], d[2])
EYE = A(.044, -.0915, .172); ER = .0385
low = ss(.17, .03, z) # a young adult's face: a little longer below the eyes, a smaller skull, round cheeks, a soft jaw
P[:, 2] -= low * 0.0064; P[:, 2] -= ss(.2, .33, z) * .016
P[:, 0] *= 1 - 0.014 * ss(.13, .09, z) * ss(.0, .06, z) + 0.004 * ss(.06, .035, z) * ss(-.0, .03, z)
pull((.078, -.05, .05), .05, (0.001, -.002, 0.0008)); pull((0, -.135, .035), .05, (0, -0.0032, 0.002), False); pull((.075, -.1, .11), .045, (0.0054, -0.0042, .003)); pull((.04, -.115, .035), .045, (0.0032, -.002, .001)); pull((.045, -.13, .205), .035, (0, -0.0012, 0.0004))
nose = np.exp(-((x / .03) ** 2 + ((z - .125) / .035) ** 2)) * ss(-.12, -.145, y); P[:, 0] -= x * 0.312 * nose; pull((0, -.165, .15), .035, (0, 0.0044, .0), False); P[:, 2] += nose * 0.003
lips = np.exp(-((x / .045) ** 2 + ((z - .083) / .018) ** 2)) * ss(-.09, -.12, y); P[:, 2] += (.083 - z) * .22 * lips; P[:, 1] += lips * .003
pull((.036, -.135, .083), .026, (.0125, .0035, .0145)); pull((.036, -.135, .083), .024, (.002, 0, .003), False); pull((.062, -.115, .1), .035, (.002, -.005, .004)) # the smile, a little higher on one side
ear = ss(.108, .125, ax) * ss(.24, .2, z) * ss(.08, .11, z); P[:, 0] -= sx * (ax - .11) * .35 * ear
eye_w = np.max([ss(.062, .036, np.linalg.norm((P0 - EYE * A(s, 1, 1)), axis=1)) for s in (1, -1)], axis=0); ec = np.stack([sx * EYE[0], np.full_like(x, EYE[1]), np.full_like(x, EYE[2])], 1); P += eye_w[:, None] * (P0 - ec) * 0.30
pull((.044, -.125, .193), (.036, .04, .02), (0, -.002, -0.0006)); pull((.044, -.125, .152), (.034, .04, .016), (0, -.001, .0028)) # open, friendly lids
W = P * K + HX
me.vertices.foreach_set('co', W.astype(np.float32).ravel()); me.update(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.clear(); me.materials.append(MAT['skin'])
bvh = BVHTree.FromPolygons([tuple(map(float, v)) for v in W], [tuple(p.vertices) for p in me.polygons]); toW = lambda p: np.array(p) * K + HX
# its skin, painted from the position of every texel
N = 1024; uv = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * N - .5; me.calc_loop_triangles(); pos = np.zeros((N, N, 3), np.float32); has = np.zeros((N, N), bool)
for t in me.loop_triangles:
    a, b, c = uv[list(t.loops)]; lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0); hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2, N); D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(D) < 1e-9: continue
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); u = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / D; v = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / D; ok = (u >= -.08) & (v >= -.08) & (u + v <= 1.08); q = P0[list(t.vertices)]
    pos[gy[ok], gx[ok]] = q[0] + u[ok][:, None] * (q[1] - q[0]) + v[ok][:, None] * (q[2] - q[0]); has[gy[ok], gx[ok]] = True
q = pos.reshape(-1, 3); X, Y, Z = q.T; AX = np.abs(X); col = np.tile(A(*lin('#e9b48a')), (len(q), 1)); tint = lambda c, h, m: c + (A(*lin(h)) - c) * np.clip(m, 0, 1)[:, None]
g = lambda cx, cz, rx, rz: np.exp(-(((AX - cx) / rx) ** 2 + ((Z - cz) / rz) ** 2)) * ss(0, -.06, Y)
col = tint(col, '#f2c6a0', g(0, .235, .07, .035) * .7 + g(0, .15, .011, .03) * .8); col = tint(col, '#e0694f', g(.07, .121, .026, .019) * 0.62 + g(0, .118, .017, .012) * .55); col = tint(col, '#b9694b', ss(.118, .135, AX) * .4); col = tint(col, '#c98a66', g(.044, .172, .036, .024) * .16)
lip = ss(1.15, .75, (X / .0335) ** 2 + ((Z - .082) / .0115) ** 2) * ss(-.1, -.12, Y); col = tint(col, '#c4675a', lip * .8); col = tint(col, '#5b2a26', lip * np.exp(-((Z - .0835) / .0016) ** 2) * .9)
e = np.min([np.linalg.norm(q - EYE * A(s, 1, 1), axis=1) for s in (1, -1)], axis=0); col = tint(col, '#1d1214', np.where(Z > .174, ss(ER * 1.17, ER * 1.09, e), .6 * ss(ER * 1.08, ER * 1.02, e)) * ss(.0375, .031, np.abs(AX - .044)))
rng.random((N // 2, N // 2)) # keeps the hair locks where they are: they draw from the same sequence
col = tint(col, '#1b1719', ss(.258, .272, Z + .55 * np.maximum(0, Y + .115)) * np.where((AX > .122) & (Z < .215), 0, 1)) # scalp, hidden under the hair
col = col.reshape(N, N, 3)
for _ in range(6): # bleed past the seams
    pad = ~has; s = np.zeros_like(col); n = np.zeros((N, N)); 
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): r = np.roll(has, (dy, dx), (0, 1)); s += np.roll(col, (dy, dx), (0, 1)) * r[..., None]; n += r
    f = pad & (n > 0); col[f] = s[f] / n[f][:, None]; has |= f
srgb = np.where(col <= .0031308, col * 12.92, 1.055 * np.maximum(col, 0) ** (1 / 2.4) - .055); img = bpy.data.images.new('skin', N, N); img.pixels.foreach_set(np.concatenate([np.clip(srgb, 0, 1), np.ones((N, N, 1))], 2).astype(np.float32).ravel()); img.filepath_raw = out + '/skin.png'; img.file_format = 'PNG'; img.save(); img.pack()
nt = MAT['skin'].node_tree; tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; nt.links.new(tx.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])

# ---------- eyes: rings that match the pupil and the iris, so their edges are crisp
r = ER * 1.30 * K * .985; rings = [0, .111, .222, .249, .26, .366, .476, .565, .593, .609, .75, .95, 1.2, 1.5, 1.9, 2.4]; cols = ['#050304'] * 4 + ['#3a1d0f', '#6b3a1c', '#9a5b2b', '#74411f', '#1f0e09', '#e9e4e0'] + ['#f3f0ed'] * 6
def eyeball(s):
    c = toW(EYE * A(s, 1, 1)); look = np.array([s * .05, -1, -.02]); look /= np.linalg.norm(look); u = np.cross(look, [0, 0, 1]); u /= np.linalg.norm(u); v = np.cross(u, look); V, F, C = [c + look * r], [], [cols[0]]; n = 32
    for i, a in enumerate(rings[1:], 1):
        for j in range(n): t = 2 * math.pi * j / n; V.append(c + r * (look * math.cos(a) + (u * math.cos(t) + v * math.sin(t)) * math.sin(a))); C.append(cols[i])
    F += [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)] + [(1 + (i - 1) * n + j, 1 + i * n + j, 1 + i * n + (j + 1) % n, 1 + (i - 1) * n + (j + 1) % n) for i in range(1, len(rings) - 1) for j in range(n)]
    o = fix(new('eye' + ('.L' if s > 0 else '.R'), V, F, MAT['eye'])); ca = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.array([[*lin(h), 1] for h in C], np.float32).ravel())
    spots = []
    for a, t, w in ((.34, 2.3, 0.19), (.38, 5.5, 0.09)):
        d = look * math.cos(a) + (u * math.cos(t) + v * math.sin(t)) * math.sin(a); e1 = np.cross(d, [0, 0, 1]); e1 /= np.linalg.norm(e1); e2 = np.cross(e1, d); spots.append((np.array([c + d * r * 1.012] + [c + (d + (e1 * math.cos(k) + e2 * math.sin(k)) * w) / np.linalg.norm(d + (e1 * math.cos(k) + e2 * math.sin(k)) * w) * r * 1.012 for k in np.linspace(0, 2 * math.pi, 14, endpoint=False)]), [(0, 1 + k, 1 + (k + 1) % 14) for k in range(14)]))
    sp = fix(new('shine' + ('.L' if s > 0 else '.R'), *join(spots), MAT['shine'])); return o, sp
mat('shine', '#ffffff', .3, 1.2); [eyeball(s) for s in (1, -1)]
en = MAT['eye'].node_tree; vc = en.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; en.links.new(vc.outputs[0], en.nodes['Principled BSDF'].inputs['Base Color'])

# ---------- hair
top = W[P0[:, 2] > .2]; C = np.array([0, (top[:, 1].min() + top[:, 1].max()) / 2, HX[2] + .185 * K]); R = np.array([np.abs(top[:, 0]).max(), (top[:, 1].max() - top[:, 1].min()) / 2, top[:, 2].max() - C[2]]); print('skull', C, R)
def dirn(az, el): a, e = math.radians(az), math.radians(el); return np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
def on(d, h): d = d / np.linalg.norm(d); return C + d * (1 / np.linalg.norm(d / R) + h)
away = lambda p: (np.array(p) - C) / R
def lock(a, b, w, t, lift=(.02, .1, .04), side=0, rings=11):
    d0, d1 = dirn(*a), dirn(*b); pts = []
    for k, h in zip(np.linspace(0, 1, 5), np.interp(np.linspace(0, 1, 5), [0, .45, 1], lift)): d = d0 * (1 - k) + d1 * k; s = np.cross(d1 - d0, d); pts.append(on(d + s / (np.linalg.norm(s) + 1e-9) * side * math.sin(math.pi * k), h))
    return sweep(pts, away, w, t, rings, 12, .42)
H = []
J = lambda s: rng.normal(0, s)
for az in range(70, 291, 20): H.append(lock((180, 74), (az + J(3), -24 + J(4) if 110 < az < 250 else -8 + J(3)), .125, .06, (.03, .085, .03), J(.05))) # back and sides, long
for az in range(60, 301, 24): H.append(lock((180 + J(8), 80), (az + J(4), 14 + J(5)), .12, .06, (.05, .13, .075), J(.08)))
for az in (-84, -70, 70, 84): H.append(lock((az * .8, 62), (az, -13 + J(3)), .075, .05, (.05, .10, .035), J(.05))) # over the temples
part = (18, 72)
for az, el, w, l, sd in ((-70, -3, .1, .1, .2), (-55, 6, .115, .13, .24), (-37, 2, .1, .155, .3), (-24, 11, .11, .15, .26), (-10, 8, .075, .165, .3), (-1, 19, .075, .13, .2)): H.append(lock((part[0] - 5, part[1] + J(3)), (az, el), w, .055, (.05, l + .02, .05), sd)) # the fringe falls to one side
for az, el, w, l, sd in ((-46, -2, .04, .16, .3), (-30, 3, .035, .185, .36), (-15, 1, .035, .19, .38), (3, 12, .032, .17, .3), (-62, 0, .035, .14, .25)): H.append(lock((part[0] - 8, part[1]), (az, el), w, .028, (.06, l + .02, .06), sd))
for az, el, w, l, sd in ((27, 24, .07, .13, -.12), (42, 12, .1, .13, -.2), (58, 4, .1, .115, -.2), (70, -3, .085, .095, -.15), (35, 8, .035, .16, -.24), (50, -1, .035, .145, -.2)): H.append(lock((part[0] + 7, part[1] + J(3)), (az, el), w, .05, (.05, l + .02, .055), sd))
for a, b, w, l, s in (((170, 66), (-60, 40), .12, .17, .12), ((175, 70), (-28, 44), .12, .2, .1), ((180, 72), (4, 50), .11, .2, .05), ((185, 70), (36, 44), .12, .19, -.1), ((190, 66), (66, 38), .12, .16, -.12), ((150, 60), (-100, 40), .12, .15, .1), ((210, 60), (100, 40), .12, .15, -.1)): H.append(lock(a, b, w, .07, (.06, l, .1), s)) # volume on top
for a, b, l, s in (((-10, 74), (-46, 34), .22, .2), ((20, 76), (20, 40), .24, -.1), ((40, 70), (58, 34), .2, -.2), ((-60, 70), (-84, 30), .19, .15), ((180, 80), (150, 45), .19, .1), ((200, 78), (225, 40), .18, -.1), ((5, 78), (-14, 48), .25, .25)): H.append(lock(a, b, .05, .032, (.1, l, .15), s)) # loose ends
fix(new('locks', *join(H), MAT['hair']))
def cap(P): return both(ell(P, C, R + .04), -((P - A(0, -.35, 2.70)) @ A(0, .64, .768)), .05)
solid('cap', cap, C - R - .1, C + R + .1, MAT['hair'], 1500, .02)
br = []
for s, up in ((1, 0.0016), (-1, 0)): # brows lie on the skin
    for k, (dz, w, a, b) in enumerate(((0, .0068, 0, .85), (.0018, .0062, .22, 1), (-.0012, .0058, .03, .65))):
        pts = []
        for t in np.linspace(a, b, 5):
            lx = mixf(0.0187, 0.0734, t); lz = np.interp(t, [0, .55, 1], [0.2067, 0.2137, 0.2025]) + dz + up * t ** .7; h = toW((s * lx, -.3, lz)); loc = bvh.ray_cast(Vector(map(float, h)), Vector((0, 1, 0)))[0]; pts.append(np.array(loc) + A(0, -.008, 0))
        br.append(sweep(pts, lambda p: (0, -1, .15), w * K, .0055 * K, 9, 8, .1, (.3, 1)))
fix(new('brows', *join(br), MAT['hair']))

# ---------- body
S, E, Wr = (.385, .0, 1.665), (.56, .02, 1.36), (.685, -.06, 1.075)
def torso(P, g=0):
    z = P[:, 2]; w = lut(z, [.95, 1.1, 1.3, 1.5, 1.66, 1.76, 1.84, 1.95], [.285, .29, .31, .345, .365, .32, .2, .13]) + g; d = lut(z, [.95, 1.1, 1.3, 1.5, 1.66, 1.78, 1.86, 1.95], [.195, .205, .215, .225, .22, .19, .15, .12]) + g
    e = 2.4; q = (np.abs(P[:, 0] / w) ** e + np.abs((P[:, 1] - .015) / d) ** e) ** (1 / e); return (q - 1) * np.minimum(w, d) * .92
def sleeve(P, r=(.15, .13, .118)):
    P = P * A(1, 1, 1); a = many([cone(P, S, E, r[0], r[1]), cone(P, E, Wr, r[1], r[2])], .03); t = ((P - A(*E)) @ (A(*Wr) - A(*E))) / .1; t2 = P[:, 2]; ang = np.arctan2(P[:, 1], P[:, 0] - .6)
    f = np.sin(t2 * 62 + np.sin(ang * 2 + 1) * 1.6) * .0075 * np.exp(-((t2 - 1.36) / .1) ** 2) + np.sin(t2 * 85 + np.cos(ang * 2) * 1.4) * .007 * ss(1.26, 1.14, t2); return a + f
half = lambda f: (lambda P: f(np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)))
def jacket(P):
    x, y, z = P.T; f = np.sin(z * 30 + x * 14 + np.sin(x * 9) * 1.5) * .006 * ss(1.45, 1.1, z); body = both(torso(P, .062) + f, np.maximum(z - 1.86, 1.0 - z + .015 * np.cos(x * 8)), .03); body = uni(body, sleeve(P), .06)
    hem = both(torso(P, .055), np.abs(z - 1.0) - .045, .015); body = uni(body, hem, .012); return body
opening = lambda P: np.maximum(np.abs(P[:, 0]) - lut(P[:, 2], [.95, 1.2, 1.45, 1.62, 1.75, 1.86], [.125, .12, .135, .175, .235, .26]), P[:, 1])
def shell(P): return sub(sub(jacket(P), torso(P, .012), .012), opening(P), .018)
def wristcut(P): return ((P - A(*Wr)) @ ((A(*Wr) - A(*E)) / np.linalg.norm(A(*Wr) - A(*E)))) - .0
def collar(P): return path(P, [(.215, -.225, 1.62), (.262, -.17, 1.73), (.30, -.03, 1.80), (.235, .17, 1.835), (0, .24, 1.83)], [.016, .026, .032, .034, .034], .05)
def navy(P): return uni(both(shell(P), wristcut(P), .02), collar(P), .035)
solid('jacket', half(navy), (-.9, -.36, .9), (.9, .36, 1.95), MAT['navy'], 6500)
ax_ = (A(*Wr) - A(*E)) / np.linalg.norm(A(*Wr) - A(*E))
def cuff(P): q = P - A(*Wr); t = q @ ax_; r = np.linalg.norm(q - t[:, None] * ax_, axis=1); return both(r - .1 + .004 * np.cos(t * 160), np.abs(t - .012) - .04, .02)
solid('cuff', cuff, (.5, -.25, .92), (.88, .15, 1.2), MAT['navy'], 500, mirror=True)
def facing(P): return both(both(shell(P) - .006, opening(P) - .042, .006), np.minimum(1.72 - P[:, 2], P[:, 2] - .99) * -1, .01)
solid('facing', half(facing), (-.4, -.36, .92), (.4, .1, 1.9), MAT['taupe'], 1800, .009)
def stripes(P):
    z = P[:, 2] + .06 * (np.abs(P[:, 0]) - .2); chest = both(shell(P) - .005, np.minimum(np.abs(z - 1.485), np.abs(z - 1.43)) - .0125, .004); chest = np.maximum(chest, -(opening(P) - .045))
    return chest
solid('stripes', half(stripes), (-.78, -.36, 1.36), (.78, .36, 1.54), MAT['taupe'], 2400, .0065)
def hoodie(P):
    x, y, z = P.T; d = torso(P) + np.sin(z * 34 + np.sin(x * 12) * 1.2) * .004 * ss(1.35, 1.1, z); d = both(d, np.maximum(z - 1.8, .965 - z), .03); d = sub(d, ell(P, (0, -.17, 1.80), (.17, .24, .19)), .02); pocket = both(torso(P, .022), np.maximum(np.abs(z - 1.16) - .085, np.abs(x) - lut(z, [1.07, 1.25], [.17, .115])), .012); d = uni(d, pocket, .006)
    return uni(d, both(torso(P, .012), np.abs(z - .965) - .035, .012), .008)
solid('hoodie', hoodie, (-.45, -.34, .88), (.45, .34, 1.9), MAT['cream'], 3200)
def hood(P):
    big = path(P, [(.02, -.262, 1.60), (.11, -.245, 1.70), (.215, -.15, 1.815), (.25, .03, 1.89), (.165, .19, 1.92), (0, .245, 1.925)], [.04, .06, .078, .092, .108, .115], .05); bag = ell(P, (0, .265, 1.79), (.2, .115, .19)); big = uni(big, bag, .06)
    lip = path(P, [(.012, -.262, 1.66), (.085, -.235, 1.765), (.17, -.135, 1.88), (.195, .03, 1.965), (.12, .165, 2.0), (0, .205, 2.005)], [.028, .034, .04, .046, .05, .052], .03); return uni(big, lip, .014) + np.sin(P[:, 0] * 30 + P[:, 2] * 24) * .0025
solid('hood', half(hood), (-.42, -.38, 1.5), (.42, .45, 2.12), MAT['cream'], 3400, .01)
solid('cords', half(lambda P: many([path(P, [(.05, -.285, 1.665), (.062, -.283, 1.56), (.066, -.262, 1.42), (.07, -.255, 1.33)], [.0115] * 4, 0), cone(P, (.07, -.255, 1.335), (.071, -.255, 1.29), .017)])), (-.1, -.33, 1.24), (.1, -.2, 1.72), MAT['white'], 700, .0055)
solid('tee', lambda P: both(both(cone(P * A(1, .95, 1), (0, 0, 1.6), (0, .0, 2.0), .215, .198), P[:, 2] - 1.835 - .12 * P[:, 1], .02), 1.6 - P[:, 2], .02), (-.27, -.27, 1.55), (.27, .27, 1.95), MAT['tee'], 700, .012)
Hp, Kn, An = (.15, .015, .96), (.175, -.012, .565), (.19, .03, .2)
def leg(P):
    x, y, z = P.T; a = np.arctan2(y, x - .18); d = many([cone(P, Hp, Kn, .168, .142), cone(P, Kn, An, .142, .138)], .04)
    return d + np.sin(z * 70 + np.sin(a * 2) * 1.5) * .009 * ss(.42, .24, z) + np.sin(z * 55 + np.cos(a + 1) * 2) * .006 * np.exp(-((z - .58) / .09) ** 2)
def jeans(P):
    z = P[:, 2]; d = uni(leg(P), both(torso(P, -.012), np.maximum(z - 1.08, .86 - z), .08), .05); d = both(d, .155 - z, .012); return uni(d, both(leg(P) - .008, np.abs(z - .185) - .028, .01), .006)
solid('jeans', half(jeans), (-.42, -.28, .1), (.42, .3, 1.12), MAT['denim'], 4000)
sole = lambda P: both(rbox(P * A(1, 1, 1), (.195, -.075, .05), (lut(P[:, 1], [-.36, -.2, .1, .22], [.105, .122, .105, .1]).mean() if 0 else .118, .285, .05), .045), ell(P, (.195, -.085, .05), (.135, .33, .3)), .02)
solid('sole', sole, (.02, -.42, -.03), (.37, .26, .14), MAT['white'], 700, .009, mirror=True)
upper = lambda P: both(many([ell(P, (.195, -.195, .115), (.108, .165, .088)), ell(P, (.195, .02, .14), (.1, .185, .12)), cone(P, (.195, .07, .15), (.195, .06, .235), .098, .088)], .07), .075 - P[:, 2], .012)
solid('upper', upper, (.04, -.42, .04), (.35, .26, .36), MAT['white'], 1500, .009, mirror=True)
solid('tabs', lambda P: many([both(upper(P) - .007, np.maximum(np.abs(P[:, 0] - .195) - .035, .1 - P[:, 1]), .006), both(both(upper(P) - .006, np.abs(P[:, 1] * .8 + P[:, 2] - .115) - .016, .004), P[:, 2] - .19, .004), both(sole(P) - .003, np.abs(P[:, 2] - .035) - .009, .003)]), (.03, -.42, .02), (.36, .27, .3), MAT['blue'], 1400, .0065, mirror=True)
solid('laces', lambda P: many([cone(P, (.14, -.09 - k * .045, .235 - k * .019), (.25, -.095 - k * .045, .235 - k * .019), .0125) for k in range(4)]), (.1, -.27, .14), (.29, -.04, .27), MAT['taupe'], 500, .0065, mirror=True)
def hand(P):
    d = (A(*Wr) - A(*E)); d = d / np.linalg.norm(d); o = A(*Wr) + d * .03; side = A(0, -1, 0); side = side - d * (side @ d); side = side / np.linalg.norm(side); inn = np.cross(d, side); inn = inn if inn[0] < 0 else -inn; at = lambda a, b, c: tuple(o + d * a + side * b + inn * c)
    palm = many([cone(P, at(0, 0, 0), at(.05, 0, 0), .052, .058), cone(P, at(.06, .032, .0), at(.105, .036, .008), .044, .036), cone(P, at(.06, -.03, .0), at(.1, -.034, .008), .042, .034)], .03); fs = []
    for k, (b, l) in enumerate(((.05, .92), (.018, 1.0), (-.015, .96), (-.046, .82))): fs.append(path(P, [at(.1, b, .004), at(.1 + .062 * l, b, .016), at(.1 + .083 * l, b * .95, .058), at(.1 + .045 * l, b * .9, .083)], [.0235, .0225, .021, .0185], .012))
    f = many(fs, .006); th = path(P, [at(.03, .045, .01), at(.075, .078, .034), at(.118, .072, .06)], [.028, .025, .021], .015); return uni(uni(palm, f, .014), th, .018)
mat('hand', '#dba67c', .6); solid('hand', hand, (.55, -.28, .72), (.9, .12, 1.14), MAT['hand'], 1700, .0065, mirror=True)
# ---------- headphones
EZ, EY = HX[2] + .150 * K, .055; X0 = .40
solid('cups', lambda P: uni(disc(P, (X0 + .035, EY, EZ), 0, .148, .043, .03), disc(P, (X0 + .08, EY, EZ), 0, .098, .02, .015), .012), (.3, -.15, EZ - .22), (.56, .26, EZ + .22), MAT['blue'], 1100, .009, mirror=True)
solid('pads', lambda P: disc(P, (X0 - .025, EY, EZ), 0, .135, .035, .03), (.3, -.15, EZ - .2), (.5, .26, EZ + .2), MAT['dark'], 500, .01, mirror=True)
solid('rings', lambda P: both(disc(P, (X0 + .098, EY, EZ), 0, .062, .009, .006), .036 - np.linalg.norm(P[:, 1:] - A(EY, EZ), axis=1), .003), (.45, -.05, EZ - .1), (.56, .16, EZ + .1), MAT['white'], 500, .005, mirror=True)
topz = C[2] + R[2] + .235; ring = []
for t in np.linspace(-.12, math.pi + .12, 33): # the band: a flat strap over the hair
    c, n = np.array([math.cos(t) * (X0 + .05), EY, EZ + .08 + math.sin(t) * (topz - EZ - .08)]), np.array([math.cos(t) * (topz - EZ), 0, math.sin(t) * X0]); n /= np.linalg.norm(n); w = .05 + .02 * max(0, math.sin(t)); ring.append([c + n * math.copysign(abs(math.sin(a)) ** .6, math.sin(a)) * .021 + np.array([0, 1, 0]) * math.copysign(abs(math.cos(a)) ** .6, math.cos(a)) * w for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)])
fix(new('band', [p for q in ring for p in q], [(i * 14 + j, i * 14 + (j + 1) % 14, (i + 1) * 14 + (j + 1) % 14, (i + 1) * 14 + j) for i in range(32) for j in range(14)], MAT['blue']))
# ---------- a skateboard, its own object: grip on maple, a light under it, two trucks and four wheels. The wheels stand on z -.305
def slab(z, h, inset=0): # a layer of the deck, with its nose and tail turned up
    def f(P): x, y, zz = P.T; return both(np.linalg.norm(np.stack([np.maximum(np.abs(x) - .68, 0), y], 1), axis=1) - .335 + inset, np.abs(zz - z - .13 * ss(.62, 1.02, np.abs(x))) - h, .012)
    return f
span = ((-1.1, -.4, -.14), (1.1, .4, .16)); solid('deck', slab(-.030, .015, .004), *span, MAT['dark'], 1700, .0095); solid('ply', slab(-.054, .029), *span, mat('wood', '#c88a52', .6), 1700, .0095); solid('strip', slab(-.088, .013, .014), *span, MAT['glow'], 1300, .0095)
corner = lambda P: np.abs(P) * A(1, 1, 0) + P * A(0, 0, 1) # one wheel makes four
solid('trucks', lambda P: (lambda q: many([rbox(q, (.5, 0, -.104), (.115, .1, .016), .01), cone(q, (.5, 0, -.11), (.5, 0, -.185), .062, .042), cone(q, (.5, 0, -.185), (.5, .17, -.205), .044, .026), cone(q, (.5, .1, -.205), (.5, .345, -.205), .016)], .02))(corner(P)), (-.68, -.4, -.27), (.68, .4, -.07), mat('steel', '#b4bac6', .32), 1800, .0085)
solid('wheels', lambda P: sub(disc(corner(P), (.5, .255, -.205), 1, .1, .062, .028), disc(corner(P), (.5, .33, -.205), 1, .05, .03, .008), .006), (-.64, -.36, -.33), (.64, .36, -.08), MAT['blue'], 2600, .0075)
solid('hubs', lambda P: disc(corner(P), (.5, .275, -.205), 1, .053, .03, .008), (-.6, -.34, -.28), (.6, .34, -.13), MAT['white'], 900, .0075)
tot = 0
for o in bpy.context.scene.objects: n = sum(len(p.vertices) - 2 for p in o.data.polygons); tot += n; print('PART', o.name, n)
import json; json.dump({'S': S, 'E': E, 'W': Wr, 'K': Kn}, open(out + '/joints.json', 'w')); print('TRIS', tot); bpy.ops.wm.save_as_mainfile(filepath=out + '/avatar.blend')
