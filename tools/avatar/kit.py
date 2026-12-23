# sculpting helpers: shapes as distance functions, turned into meshes with smooth normals; swept clumps for hair
import bpy, numpy as np, math
from mathutils import Vector
try: import openvdb as vdb
except ImportError: import pyopenvdb as vdb
A = lambda *v: np.array(v, np.float32)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mixf(a, b, t): return a + (b - a) * t
def uni(a, b, k=0.0):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def many(ds, k=0.0):
    d = ds[0]
    for e in ds[1:]: d = uni(d, e, k)
    return d
def sub(a, b, k=0.0): return -uni(-a, b, k)
def both(a, b, k=0.0): return -uni(-a, -b, k)
def cone(P, a, b, r1, r2=None):
    a, b = A(*a), A(*b); r2 = r1 if r2 is None else r2; ab = b - a; t = np.clip((P - a) @ ab / (ab @ ab), 0, 1); return np.linalg.norm(P - a - t[:, None] * ab, axis=1) - mixf(r1, r2, t)
def path(P, pts, rs, k): return many([cone(P, pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)], k)
def rot(ax, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); return {'x': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), 'y': np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]), 'z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[ax].astype(np.float32)
def rbox(P, c, h, r, R=None):
    p = P - A(*c); p = p @ R if R is not None else p; q = np.abs(p) - A(*h) + r; return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
def ell(P, c, r):
    p = P - A(*c); r = A(*r); k0 = np.linalg.norm(p / r, axis=1); k1 = np.linalg.norm(p / (r * r), axis=1); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def disc(P, c, ax, r, h, e): # a rounded cylinder along an axis
    p = P - A(*c); u = p[:, ax]; o = [i for i in range(3) if i != ax]; q = np.stack([np.linalg.norm(p[:, o], axis=1) - r + e, np.abs(u) - h + e], 1); return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - e
def lut(z, zs, vs): return np.interp(z, zs, vs).astype(np.float32)

def new(name, verts, faces, mat, normals=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces]); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if normals is not None: me.normals_split_custom_set_from_vertices([tuple(map(float, n)) for n in normals])
    return o
def grad(f, P, e=.003):
    g = np.stack([f(P + A(*d) * e) - f(P - A(*d) * e) for d in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], 1); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
def solid(name, f, lo, hi, mat, tris, vox=.011, mirror=False):
    """a mesh of the surface f = 0 inside the box, reduced to about `tris` triangles; normals come from f itself, so folds stay smooth"""
    lo, hi = A(*lo), A(*hi); n = np.ceil((hi - lo) / vox).astype(int) + 1; ax = [lo[i] + vox * np.arange(n[i], dtype=np.float32) for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); d = np.concatenate([f(p) for p in np.array_split(P, max(1, len(P) // 400000))]).reshape(n).astype(np.float32)
    g = vdb.FloatGrid(1.0); g.copyFromArray(d); v, q = g.convertToQuads(isovalue=0.0)
    if not len(v): raise RuntimeError(name + ' is empty')
    v = v * vox + lo; o = new(name, v, q, mat); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / (2 * len(q))); bpy.context.view_layer.objects.active = o
    dg = bpy.context.evaluated_depsgraph_get(); em = o.evaluated_get(dg).to_mesh(); vs = np.array([x.co[:] for x in em.vertices], np.float32); fs = [list(p.vertices) for p in em.polygons]; bpy.data.objects.remove(o)
    N = grad(f, vs); a, b, c = (vs[[x[i] for x in fs]] for i in (0, 1, 2)); face = np.cross(b - a, c - a); flip = (face * N[[x[0] for x in fs]]).sum(1).mean() < 0
    if flip: fs = [x[::-1] for x in fs]
    out = [new(name, vs, fs, mat, N)]
    if mirror: out.append(new(name + '.R', vs * A(-1, 1, 1), [x[::-1] for x in fs], mat, N * A(-1, 1, 1)))
    return out if mirror else out[0]

def bez(ps, n):
    """a smooth curve through the points"""
    ps = np.array(ps, float); ps = np.vstack([2 * ps[0] - ps[1], ps, 2 * ps[-1] - ps[-2]]); out = []; m = len(ps) - 3
    for t in np.linspace(0, m - 1e-6, n):
        i = int(t); u = t - i; a, b, c, d = ps[i:i + 4]; out.append(.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return np.array(out)
def sweep(pts, out, width, thick, rings=12, seg=12, lobes=.16, taper=(.35, 1.0)):
    """a lock of hair: a flat tube that swells, then runs to a point, with soft grooves on its outer side. out(p) is the direction away from the head"""
    C = bez(pts, rings); V, F = [], []
    for i, c in enumerate(C):
        t = i / (rings - 1); d = C[min(i + 1, rings - 1)] - C[max(i - 1, 0)]; d /= np.linalg.norm(d) + 1e-9; n = np.array(out(c), float); n -= d * (n @ d); n /= np.linalg.norm(n) + 1e-9; s = np.cross(d, n)
        r = (.3 + .7 * min(1, t / taper[0]) ** .6) if t < taper[0] else max(.02, 1 - ((t - taper[0]) / (1 - taper[0])) ** 1.7) ** .8
        for j in range(seg):
            a = 2 * math.pi * j / seg; groove = 1 - lobes * (0.5 + .5 * math.cos(3 * a * 1.0 + math.pi)) * max(0, math.sin(a)); V.append(c + s * math.cos(a) * width * r + n * math.sin(a) * thick * r * groove)
    for i in range(rings - 1):
        for j in range(seg): a, b = i * seg + j, i * seg + (j + 1) % seg; F.append((a, b, b + seg, a + seg))
    F += [tuple(range(seg))[::-1], tuple(range((rings - 1) * seg, rings * seg))]; return np.array(V), F
def join(parts):
    V, F, k = [], [], 0
    for v, f in parts: V.append(v); F += [tuple(i + k for i in x) for x in f]; k += len(v)
    return np.vstack(V), F
def fix(o):
    import bmesh; b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free(); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); return o
