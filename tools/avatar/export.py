# bones, soft weights, baked shading, a blink; one mesh per material, written as avatar.glb
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import json
out = sys.argv[-1]; J = json.load(open(out + '/joints.json')); S, E, Wr, Kn = (np.array(J[k]) for k in 'SEWK'); sc = bpy.context.scene; ob = {o.name: o for o in sc.objects if o.type == 'MESH'}
BOARD = (); nameof = lambda o: o.name.split('.')[0]
# shading: how much sky each point sees
w = bpy.data.worlds.new('ao'); sc.world = w; w.light_settings.distance = .32; sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; bpy.ops.object.select_all(action='DESELECT')
for n, o in ob.items():
    if nameof(o) == 'eye' or nameof(o) in ('shine', 'strip'): continue
    o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = o.data.color_attributes['AO']; o.select_set(True); bpy.context.view_layer.objects.active = o
MASK = ('mask',); FACE = ('head', 'locks', 'cap', 'brows', 'eye', 'shine')
def light(which, without):
    for n, o in ob.items(): o.hide_render = nameof(o) in without; o.select_set(which(nameof(o)) and 'AO' in o.data.color_attributes)
    bpy.context.view_layer.objects.active = next(o for o in ob.values() if o.select_get()); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
light(lambda n: n in MASK, FACE); light(lambda n: n not in MASK, MASK)
deep = {'suit': (.46, .42, .5), 'mask': (.5, .44, .5), 'skin': (.52, .27, .21), 'hand': (.52, .27, .21), 'cream': (.42, .33, .28), 'hair': (.35, .33, .36)}
for n, o in ob.items():
    if 'AO' not in o.data.color_attributes: continue
    at = o.data.color_attributes['AO']; c = np.zeros(len(at.data) * 4, np.float32); at.data.foreach_get('color', c); c = c.reshape(-1, 4); v = np.clip(c[:, :1] * 1.12, 0, 1); lo = np.array(deep.get(o.data.materials[0].name, (.3, .3, .36)), np.float32); c[:, :3] = lo + (1 - lo) * v ** 1.15; c[:, 3] = 1; at.data.foreach_set('color', c.ravel())
# bones all point up with no turn of their own, so on the page a bone's rotation is a turn about the plain x, y and z
B = {'hips': ((0, 0, .98), None), 'spine': ((0, .01, 1.2), 'hips'), 'chest': ((0, .01, 1.45), 'spine'), 'neck': ((0, .02, 1.84), 'chest'), 'head': ((0, .0, 1.97), 'neck')}
for s, k in ((1, 'L'), (-1, 'R')):
    m = lambda p: (p[0] * s, p[1], p[2]); B |= {'armU' + k: (m(S), 'chest'), 'armL' + k: (m(E), 'armU' + k), 'hand' + k: (m(Wr), 'armL' + k), 'legU' + k: ((.16 * s, .015, .93), 'hips'), 'legL' + k: (m(Kn), 'legU' + k), 'foot' + k: ((.195 * s, .04, .2), 'legL' + k)}
ar = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); sc.collection.objects.link(ar); bpy.context.view_layer.objects.active = ar; bpy.ops.object.mode_set(mode='EDIT')
for n, (h, p) in B.items(): b = ar.data.edit_bones.new(n); b.head = h; b.tail = (h[0], h[1], h[2] + .1); b.roll = 0; b.parent = ar.data.edit_bones[p] if p else None
bpy.ops.object.mode_set(mode='OBJECT')
def spine(z): a, b = ss(1.02, 1.2, z), ss(1.3, 1.5, z); return {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
def core(P): w = lut(P[:, 2], [.95, 1.2, 1.48, 1.62, 1.72, 1.84], [.262, .226, .30, .30, .26, .15]); d = lut(P[:, 2], [.95, 1.2, 1.5, 1.84], [.19, .165, .208, .14]); q = np.sqrt((P[:, 0] / w) ** 2 + (P[:, 1] / d) ** 2); return (q - 1) * np.minimum(w, d)
def weights(o, P):
    n, k = nameof(o), None; x, y, z = P.T; one = np.ones(len(P)); side = 'L' if P[:, 0].mean() > 0 else 'R'
    if n in ('eye', 'shine', 'locks', 'cap', 'brows', 'cups', 'pads', 'rings', 'band'): return {'head': one}
    if n in ('head', 'mask'): a = ss(1.85, 1.98, z + .6 * np.maximum(0, -.2 - y)); return {'chest': (1 - a) ** 2, 'neck': 2 * a * (1 - a), 'head': a * a}
    if n == 'hand': return {'hand' + side: one}
    if n == 'cuff': return {'armL' + side: one}
    if n in ('sole', 'upper', 'tabs', 'laces'): return {'foot' + side: one}
    if n == 'jeans':
        r = {}; a = ss(1.0, .82, z); l = ss(-.03, .03, x); kn = ss(.66, .48, z); r['hips'] = 1 - a
        for k, m in (('L', l), ('R', 1 - l)): r['legU' + k] = a * m * (1 - kn); r['legL' + k] = a * m * kn
        return r
    r = spine(z)
    if n == 'jacket':
        q = np.stack([np.abs(x), y, z], 1); dA = np.minimum(cone(q, S, E, .135), cone(q, E, Wr, .115)); a = ss(-.05, .07, core(q) - dA) * ss(.22, .36, np.abs(x)); d = (Wr - E) / np.linalg.norm(Wr - E); el = ss(-.08, .08, (q - E.astype(np.float32)) @ d.astype(np.float32))
        r = {k: v * (1 - a) for k, v in r.items()}
        for k, m in (('L', x > 0), ('R', x <= 0)): r['armU' + k] = a * m * (1 - el); r['armL' + k] = a * m * el
    return r
def blink(o, P): # the upper lid slides down over the eyeball
    K, HX = 2.83, np.array([0, .03, 1.932]); q = (P - HX) / K; out_ = q.copy(); ER = .0437
    for s in (1, -1):
        c = np.array([.044 * s, -.0915, .172]); d = q - c; e = np.linalg.norm(d, axis=1); front = ss(0, -.012, d[:, 1]); up = ss(-.012, .001, d[:, 2]); wt = ss(ER * 1.75, ER * 1.2, e) * front * up; a = -np.radians(45) * np.clip(1 - (d[:, 0] / (ER * 1.02)) ** 2, 0, 1) ** .7 * wt
        y, z = d[:, 1] * np.cos(a) + d[:, 2] * np.sin(a), d[:, 2] * np.cos(a) - d[:, 1] * np.sin(a)
        m = wt > 0; out_[m, 1] = c[1] + y[m]; out_[m, 2] = c[2] + z[m]
    return out_ * K + HX
groups = {}
for n, o in ob.items():
    o.hide_render = False; P = np.array([v.co[:] for v in o.data.vertices], np.float32)
    if nameof(o) in BOARD: groups.setdefault('board_' + o.data.materials[0].name, []).append(o); continue
    if n == 'head': o.shape_key_add(name='rest'); o.shape_key_add(name='blink').data.foreach_set('co', blink(o, P.astype(float)).astype(np.float32).ravel())
    r = weights(o, P); tot = np.maximum(sum(r.values()), 1e-6)
    for b, v in r.items():
        g = o.vertex_groups.new(name=b); v = np.asarray(v, float) / tot
        for q in np.unique(np.round(v, 2)):
            if q > .01: g.add(np.nonzero(np.round(v, 2) == q)[0].tolist(), float(q), 'REPLACE')
    if n == 'eye.L' or n == 'eye.R': pass
    groups.setdefault(o.data.materials[0].name, []).append(o)
for k, os_ in groups.items():
    for o in os_:
        a = o.data.color_attributes; keep = 'Col' if 'Col' in a else 'AO' if 'AO' in a else None
        if keep and keep != 'Tone': a[keep].name = 'Tone'
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in os_]; bpy.context.view_layer.objects.active = os_[0]
    if len(os_) > 1: bpy.ops.object.join()
    o = os_[0]; o.name = o.data.name = k
    if 'Tone' in o.data.color_attributes: o.data.color_attributes.active_color = o.data.color_attributes['Tone']; o.data.color_attributes.render_color_index = 0
    if not k.startswith('board_'): o.parent = ar; m = o.modifiers.new('rig', 'ARMATURE'); m.object = ar
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out + '/raw.glb', export_format='GLB', export_yup=True, export_apply=False, export_animations=False, export_morph=True, export_morph_normal=False, export_vertex_color='ACTIVE', export_image_format='WEBP', export_image_quality=88, export_tangents=False, export_lights=False, export_cameras=False, export_skins=True)
print('RAW', os.path.getsize(out + '/raw.glb') // 1024, 'KB')
