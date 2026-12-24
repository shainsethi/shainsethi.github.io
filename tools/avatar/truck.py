# truck 118, his by day: an open pickup, short nose, big wheels, parcels in the bed. Same units and seat as the night car; front looks to -y, wheels on 0
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
bpy.ops.wm.read_factory_settings(use_empty=True); out = sys.argv[-1]; MAT = {}
for n, c, r, m in (('body', '#ff6251', .32, .05), ('bed', '#fff4e8', .5, 0), ('trim', '#232a40', .55, .1), ('tyre', '#171a24', .85, 0), ('crate', '#d59a62', .75, 0), ('light', '#fff3cf', .4, 0), ('tail', '#ff3b3b', .4, 0)):
    q = bpy.data.materials.new(n); q.use_nodes = True; b = q.node_tree.nodes['Principled BSDF']; h = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]; b.inputs['Base Color'].default_value = [*[x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in h], 1]; b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m; MAT[n] = q
half = lambda f: (lambda P: f(np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)))
R, FW, RW = .56, (.98, -1.6, .56), (.98, 1.62, .56) # wheels
def fender(P, W): return both(ell(P, (W[0] - .06, W[1], W[2] + .1), (.33, .92, .72)), .34 - P[:, 2], .04)
def body(P):
    d = many([rbox(P, (0, -1.68, 1.02), (.76, .84, .38), .26), rbox(P, (0, -.02, .94), (.98, .88, .46), .2), rbox(P, (0, 0, .66), (.86, 2.4, .2), .1)], .1); d = uni(d, uni(fender(P, FW), fender(P, RW)), .08)
    d = sub(d, uni(disc(P, (1.12, FW[1], FW[2]), 0, R + .1, .42, .04), disc(P, (1.12, RW[1], RW[2]), 0, R + .1, .42, .04)), .03); return sub(d, rbox(P, (0, 0, 1.46), (.74, .64, .66), .16), .04)
solid('body', half(body), (-1.5, -2.8, .2), (1.5, 2.75, 1.7), MAT['body'], 8000, .024)
bed = lambda P: many([sub(rbox(P, (0, 1.76, 1.08), (.98, .92, .4), .08), rbox(P, (0, 1.76, 1.42), (.86, .8, .52), .05), .02), both(np.abs(body(P)) - .016, np.maximum(np.abs(P[:, 2] - 1.02) - .05, np.maximum(P[:, 1] - .8, .5 - P[:, 0])), .004)], 0)
solid('bed', half(bed), (-1.5, -2.8, .6), (1.5, 2.8, 1.6), MAT['bed'], 4000, .02)
BOX = [((-.38, 1.42, 1.32), (.42, .4, .4), 0), ((.44, 1.5, 1.22), (.34, .46, .3), 0), ((.14, 2.22, 1.18), (.56, .28, .26), 0), ((-.34, 1.42, 1.98), (.3, .28, .25), 18)]
solid('crates', lambda P: many([rbox(P, c, h, .05, rot('z', a)) for c, h, a in BOX]), (-1.1, .8, .8), (1.1, 2.7, 2.4), MAT['crate'], 1500, .022)
solid('tape', lambda P: many([rbox(P, c, (h[0] + .014, .06, h[2] + .014), .03, rot('z', a)) for c, h, a in BOX]), (-1.1, .8, .8), (1.1, 2.7, 2.4), MAT['bed'], 1200, .018)
def hoop(P, pts, r): return path(P, pts, [r] * len(pts), .03)
trim = lambda P: many([rbox(P, (0, 0, .5), (.8, 2.45, .1), .05), rbox(P, (0, -2.6, .62), (1.0, .11, .13), .07), rbox(P, (0, 2.72, .62), (.96, .09, .11), .06), rbox(P, (0, -2.5, 1.02), (.3, .05, .19), .04), rbox(P, (0, .52, 1.2), (.56, .12, .42), .1), hoop(P, [(.84, .76, 1.2), (.82, .76, 2.02), (.62, .76, 2.22), (0, .76, 2.22)], .07), hoop(P, [(.86, -.86, 1.3), (.78, -.66, 1.86), (.66, -.62, 1.93), (0, -.62, 1.93)], .045), rbox(P, (1.08, -.74, 1.56), (.12, .05, .13), .04), cone(P, (.84, -.8, 1.46), (1.04, -.74, 1.52), .025), both(np.abs(disc(P, (0, -.46, 1.36), 1, .25, .02, .01)) - .01, np.abs(np.linalg.norm(P[:, [0, 2]] - A(0, 1.36), axis=1) - .25) - .04, .01)], 0)
solid('trim', half(trim), (-1.5, -2.85, .3), (1.5, 2.95, 2.4), MAT['trim'], 5000, .02)
solid('light', half(lambda P: many([disc(P, (.52, -2.5, 1.1), 1, .17, .07, .04), disc(P, (.42, .68, 2.36), 1, .12, .08, .03), disc(P, (0, .68, 2.36), 1, .12, .08, .03)])), (-1, -2.7, .8), (1, .9, 2.6), MAT['light'], 1200, .018)
solid('tail', half(lambda P: rbox(P, (.8, 2.68, 1.02), (.1, .04, .15), .03)), (-1.1, 2.55, .8), (1.1, 2.8, 1.3), MAT['tail'], 300, .015)
def wheel(name, r, w):
    def tyre(P): a = np.arctan2(P[:, 2], P[:, 1]); return sub(disc(P, (0, 0, 0), 0, r + .018 * np.sign(np.sin(a * 18 + np.sign(P[:, 0]) * .8)), w, .08), disc(P, (0, 0, 0), 0, r * .6, w + .1, .02), .02)
    t = solid(name, tyre, (-w - .05, -r - .06, -r - .06), (w + .05, r + .06, r + .06), MAT['tyre'], 1300, .02)
    def hub(P): a = np.arctan2(P[:, 2], P[:, 1]); d = disc(P, (0, 0, 0), 0, r * .6, w * .72, .03); hole = np.linalg.norm(np.stack([np.linalg.norm(P[:, 1:], axis=1) - r * .38, (((a / (2 * np.pi / 6)) % 1) - .5) * (2 * np.pi / 6) * r * .38], 1), axis=1) - .06; return uni(sub(d, hole, .01), disc(P, (0, 0, 0), 0, r * .16, w * .95, .03), .02)
    h = solid(name + 'hub', hub, (-w - .05, -r, -r), (w + .05, r, r), MAT['bed'], 1000, .02); return [t, h]
for name, W in (('front', FW), ('back', RW)):
    ps = wheel(name, R, .25); bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in ps]; bpy.context.view_layer.objects.active = ps[0]; bpy.ops.object.join(); o = ps[0]
    for s, k in ((1, 'L'), (-1, 'R')): c = bpy.data.objects.new('wheel_' + name + k, o.data); c.location = (W[0] * s, W[1], W[2]); bpy.context.scene.collection.objects.link(c)
    bpy.data.objects.remove(o)
print('TRIS', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects})
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=out + '/rawtruck.glb', export_format='GLB', export_yup=True, export_animations=False, export_lights=False, export_cameras=False)
