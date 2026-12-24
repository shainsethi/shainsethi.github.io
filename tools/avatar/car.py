# his car by night, sculpted with the same helpers: an open-wheel racer of his own make. Needle nose, wings front and back, a hoop round the seat, glowing edges. Front looks to -y (the reader), wheels on 0. Units are his: he is 3 high
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
bpy.ops.wm.read_factory_settings(use_empty=True); out = sys.argv[-1]; MAT = {}
for n, c, r, m in (('body', '#2f43ff', .24, .2), ('white', '#eef1ff', .35, 0), ('trim', '#141726', .45, .3), ('tyre', '#0c0e16', .8, 0), ('light', '#5ff0c4', .4, 0), ('tail', '#ff5a5f', .4, 0)):
    q = bpy.data.materials.new(n); q.use_nodes = True; b = q.node_tree.nodes['Principled BSDF']; h = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]; b.inputs['Base Color'].default_value = [*[x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in h], 1]; b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m; MAT[n] = q
half = lambda f: (lambda P: f(np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)))
FW, RW = (1.1, -1.95, .5), (1.12, 1.72, .57) # wheels: front, back
box_ = lambda P, w, top, low, e, y0, y1: np.maximum((((np.abs(P[:, 0]) / w) ** e + (np.abs(P[:, 2] - (top + low) / 2) / ((top - low) / 2)) ** e) ** (1 / e) - 1) * np.minimum(w, (top - low) / 2) * .8, np.maximum(y0 - P[:, 1], P[:, 1] - y1))
YS = [-3.3, -2.9, -2.2, -1.5, -.8, 0, .8, 1.6, 2.4]
def tub(P): # needle nose, then the seat, then a narrow tail
    y = P[:, 1]; return box_(P, lut(y, YS, [.13, .19, .26, .37, .55, .66, .6, .36, .15]), lut(y, YS, [.42, .5, .64, .83, 1.02, 1.08, 1.12, .92, .66]), lut(y, YS, [.3, .3, .3, .26, .2, .18, .18, .24, .4]), 2.8, -3.28, 2.4)
def cover(P): # air box behind his head, running down to the tail as a fin
    y = P[:, 1]; d = box_(P, lut(y, [.7, 1.1, 1.7, 2.35], [.36, .3, .17, .06]), lut(y, [.7, 1., 1.5, 2.35], [1.78, 1.76, 1.5, 1.05]), lut(y, [.7, 2.35], [.7, .6]), 2.5, .72, 2.35); return uni(d, both(np.abs(P[:, 0]) - .024, np.maximum(np.maximum(1.2 - y, y - 2.3), np.maximum(P[:, 2] - lut(y, [1.2, 1.6, 2.3], [1.7, 1.72, 1.5]), .7 - P[:, 2])), .01), .05)
def pod(P):
    y = P[:, 1]; q = P - np.stack([lut(y, [-.6, .3, 1.0, 1.7], [.82, .84, .68, .34]), y * 0, y * 0], 1); return box_(q, lut(y, [-.6, .2, 1.0, 1.7], [.36, .38, .3, .14]), lut(y, [-.6, 0, 1.0, 1.7], [.9, .92, .74, .5]), lut(y, [-.6, 1.7], [.36, .24]), 3.4, -.62, 1.7)
hole = lambda P: uni(rbox(P, (0, -.08, 1.1), (.5, .62, .52), .24), rbox(P, (0, -.62, 1.28), (.4, .3, .4), .18), .1)
def body(P):
    d = uni(uni(tub(P), pod(P), .07), cover(P), .07); d = sub(d, hole(P), .04); d = sub(d, rbox(P, (.86, -.66, .66), (.25, .2, .16), .08), .03); return sub(d, disc(P, (0, .7, 1.5), 1, .17, .14, .03), .02)
solid('body', half(body), (-1.4, -3.4, .1), (1.4, 2.5, 1.9), MAT['body'], 12000, .02)
# wings: thin, a little hollow, higher at the back
def blade(P, y, z, w, l, lift, t=.028, sweep=0): u = P[:, 1] - y - sweep * np.abs(P[:, 0]); return both(np.abs(P[:, 2] - z - lift * (u / l + .5) ** 2 * l) - t * .8, np.maximum(np.abs(u) - l / 2, np.abs(P[:, 0]) - w), .02)
def frontwing(P): return many([blade(P, -3.22, .2, 1.3, .3, .3, sweep=.12), blade(P, -2.98, .3, 1.28, .22, .6, sweep=.12), rbox(P, (0, -3.12, .29), (.13, .16, .09), .04)], .01)
def halo(P): # a hoop round the seat on one strut
    q = P - A(0, -.12, 1.5) - np.stack([P[:, 0] * 0, P[:, 0] * 0, -.09 * ss(0, .9, P[:, 1])], 1); r = np.sqrt((q[:, 0] / .74) ** 2 + (q[:, 1] / .98) ** 2); ring = np.sqrt(((r - 1) * .8) ** 2 + q[:, 2] ** 2) - .052; return many([both(ring, P[:, 1] - .62, .02), cone(P, (0, -1.09, 1.48), (0, -1.3, .86), .045, .06), cone(P, (.5, .6, 1.42), (.4, .74, 1.0), .055, .07)], .04)
arms = lambda P: many([cone(P, a, b, .024) for a, b in (((.2, -2.2, .56), (1., -1.97, .62)), ((.25, -1.6, .66), (1., -1.93, .62)), ((.2, -2.2, .34), (1., -1.97, .36)), ((.3, -1.6, .34), (1., -1.93, .36)), ((.2, 1.45, .74), (1., 1.7, .7)), ((.12, 2.1, .66), (1., 1.74, .7)), ((.2, 1.4, .36), (1., 1.7, .4)), ((.12, 2.1, .42), (1., 1.74, .4)))])
trim = lambda P: many([both(rbox(P, (0, .3, .17), (1.14, 1.5, .035), .03), np.abs(P[:, 0]) - lut(P[:, 1], [-1.2, -.8, .9, 1.3, 1.8], [.6, 1.12, 1.12, .84, .8]), .02), frontwing(P), arms(P), halo(P), rbox(P, (0, 1.95, .34), (.5, .4, .13), .04, rot('x', 12)), blade(P, 2.62, 1.42, .97, .4, .35), cone(P, (.07, 2.2, .7), (.07, 2.62, 1.42), .035), rbox(P, (0, .5, 1.15), (.4, .1, .4), .08, rot('x', 10)), cone(P, (.55, -.75, 1.02), (.84, -.8, 1.12), .02), disc(P, (0, .74, 1.5), 1, .16, .05, .02)], .008)
solid('trim', half(trim), (-1.45, -3.5, .1), (1.45, 3.0, 1.75), MAT['trim'], 9000, .018)
# the light colour on the painted parts: end plates, upper flap, mirrors, nose tip
plates = lambda P: many([rbox(P, (1.3, -2.92, .33), (.026, .3, .17), .024), rbox(P, (.98, 2.62, 1.36), (.028, .36, .4), .026), blade(P, 2.8, 1.63, .97, .22, .7), rbox(P, (.88, -.8, 1.14), (.12, .06, .07), .04), both(np.abs(body(P)) - .016, P[:, 1] + 2.86, .004), both(np.abs(body(P)) - .016, np.maximum(np.maximum(np.abs(P[:, 0]) - .1, np.abs(np.abs(P[:, 0]) - .06) - .035), np.maximum(P[:, 1] + 1.15, .5 - P[:, 2])), .004)], .004)
solid('white', half(plates), (-1.45, -3.45, .1), (1.45, 3.05, 1.85), MAT['white'], 7000, .016)
edge = lambda P: both(np.abs(body(P)) - .018, np.maximum(np.abs(P[:, 2] - lut(P[:, 1], [-.5, .4, 1.6], [.8, .8, .5])) - .022, np.maximum(np.maximum(-.42 - P[:, 1], P[:, 1] - 1.5), .5 - np.abs(P[:, 0]))), .004)
def sign(P): p = P - A(1.012, 2.62, 1.36); q = np.abs(p[:, 1]); L = lambda a, b: cone(np.stack([p[:, 0], q, p[:, 2]], 1), a, b, .022); return many([L((0, .12, .12), (0, .24, 0)), L((0, .12, -.12), (0, .24, 0)), cone(p, (0, -.045, -.15), (0, .045, .15), .022)])
solid('light', half(lambda P: many([edge(P), rbox(P, (0, .05, .125), (1.13, .82, .016), .012), sign(P), rbox(P * A(1, 1, 1), (.75, -3.24, .235), (.5, .02, .02), .015, rot('z', 7))], 0)), (-1.45, -3.5, .08), (1.45, 3.05, 1.7), MAT['light'], 6000, .015)
solid('tail', half(lambda P: many([rbox(P, (0, 2.42, .56), (.075, .05, .12), .025), rbox(P, (.985, 2.985, 1.36), (.03, .014, .3), .012)], 0)), (-1.2, 2.2, .3), (1.2, 3.05, 1.8), MAT['tail'], 900, .014)
def wheel(name, r, w):
    t = solid(name, lambda P: sub(disc(P, (0, 0, 0), 0, r, w, .09), disc(P, (0, 0, 0), 0, r * .6, w + .1, .02), .02), (-w - .05, -r - .05, -r - .05), (w + .05, r + .05, r + .05), MAT['tyre'], 900, .024)
    def spokes(P): a = np.arctan2(P[:, 2], P[:, 1]); return many([disc(P, (0, 0, 0), 0, r * .17, w * .9, .03), both(disc(P, (0, 0, 0), 0, r * .62, w * .7, .02), np.abs(((a / (2 * np.pi / 5)) % 1) - .5) * (2 * np.pi / 5) * np.linalg.norm(P[:, 1:], axis=1) - .055 * r / .46, .01)], .02)
    h = solid(name + 'hub', spokes, (-w - .05, -r, -r), (w + .05, r, r), MAT['white'], 900, .02); g = solid(name + 'ring', lambda P: np.maximum(np.abs(np.linalg.norm(P[:, 1:], axis=1) - r * .64) - .017, np.abs(P[:, 0]) - w - .012), (-w - .05, -r, -r), (w + .05, r, r), MAT['light'], 700, .017)
    return [t, h, g]
for name, W, r, w in (('front', FW, .5, .2), ('back', RW, .57, .27)):
    ps = wheel(name, r, w); bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in ps]; bpy.context.view_layer.objects.active = ps[0]; bpy.ops.object.join(); o = ps[0]
    for s, k in ((1, 'L'), (-1, 'R')): c = bpy.data.objects.new('wheel_' + name + k, o.data); c.location = (W[0] * s, W[1], W[2]); bpy.context.scene.collection.objects.link(c)
    bpy.data.objects.remove(o)
print('TRIS', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects})
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=out + '/rawcar.glb', export_format='GLB', export_yup=True, export_animations=False, export_lights=False, export_cameras=False)
