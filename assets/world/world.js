/*
  world.js - the page's one 3D world: seven sets on one floor, a camera that flies between them as the page scrolls.
  The page's HTML holds all the content; this only draws it. [data-stop] elements, in order, own the sets in `sets`.
  Reduced motion: every set stands finished, the camera cuts instead of flying, and it draws only when something changes.
  assets/vendor/three.min.js is three 0.188 bundled by esbuild with only the exports used here (T.* below).
*/
import * as T from '../vendor/three.min.js';

const breath = () => new Promise(go => setTimeout(go)); // building the world takes a while on a phone: in between the page may scroll and answer a tap

const html = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = innerWidth < 1024 || matchMedia('(pointer: coarse)').matches; // phone: a small graphics card, so less detail where nobody sees it
const root = document.querySelector('.world'), canvas = root.querySelector('canvas'), labelBox = root.querySelector('.world__labels');
const stops = [...document.querySelectorAll('[data-stop]')];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = k => k * k * (3 - 2 * k);
const damp = (a, b, rate, dt) => still ? b : mix(a, b, 1 - Math.exp(-rate * dt));
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; // the same scatter on every visit

/* distance fades into the page itself, whatever colour it has just there: the canvas is see-through */
T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #ifdef OPAQUE
    gl_FragColor *= 1. - fogFactor;
  #else
    gl_FragColor.a *= 1. - fogFactor;
  #endif
#endif`;
const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.debug.checkShaderErrors = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 1, 260), GAP = 64; camera.layers.enable(1); const PLACE = stops.map((_, j) => j * GAP), near_set = x => Math.max(0, Math.round(x / GAP)) % stops.length; let lap = 0, round = 0; // PLACE: where each set stands, round: where on the page the way back to the start ends
const env = new T.PMREMGenerator(renderer); scene.environment = env.fromScene(new T.RoomEnvironment(), 0.04).texture; env.dispose(); await breath();
scene.fog = new T.Fog(0xffffff, 40, 90);

/* ------------------------------------------------------------------ colour: every set has its own palette, by theme; C holds the one in use */
/* By day the floor is the page itself with soft shadows (grid 0) and keys only rise under the board; by night the keys stay and light shines up between them (glow). page may name a colour of the stylesheet, so the page and the world cannot disagree */
const DAY = { page: '#e2ebff', sunlit: '#fff4e4', bounce: '#d6e1ff', shadow: '#1a2a9c', plate: '#bccbff', grey: '#cedaff', line: '#8aa0ea', block: '#ffffff', accent: '#2433f0', path: '#2433f0', amber: '#ff9a1f', sun: 1.75, sky: 0.7, env: 0.36, rim: 0.08, glow: 0, lamp: 0, shade: 0.16, soft: 9, depth: 0.8, sunX: -13, sunY: 22, sunZ: 12 };
const NIGHT = { ...DAY, sunlit: '#fff6ea', shadow: '#010206', page: '#0f1114', bounce: '#c8cbe0', plate: '#1a1d31', grey: '#2a2e4a', line: '#59628f', block: '#dfe4ff', accent: '#4a5bff', path: '#4a5bff', amber: '#ffab2b', sun: 0.9, sky: 0.3, env: 0.2, rim: 0.3, glow: 1, lamp: 90, shade: 0.42, soft: 5, depth: 1 };
const WEST = { sunX: 13 }; // the text is on the right, so the shadows fall the other way
const LOOKS = {
  light: { base: DAY,
    migration: { page: '--work', bounce: '#ffd9d3', shadow: '#7a1f2c', plate: '#ff7566', grey: '#ffb5aa', line: '#ff9a8c', accent: '#f0443a', path: '#f0443a', amber: '#f0443a' },
    layers: { ...WEST, page: '--systems', bounce: '#c9ecf3', shadow: '#0b4a63', plate: '#a5dcea', grey: '#c6ebf3', line: '#58b4cc', accent: '#0a93b8', path: '#0a93b8' },
    city: { page: '--fleet', bounce: '#d3f0d9', shadow: '#1d4a3a', plate: '#8fd49b', grey: '#a9e2b0', line: '#c9d3df', block: '#ffffff', accent: '#2433f0', path: '#2f9e58', amber: '#ff5a4f', sun: 1.7, sky: 0.65, env: 0.3, shade: 0.2 },
    stairs: { ...WEST, page: '--experience', bounce: '#ffdcec', shadow: '#6b1846', plate: '#ffc3dd', grey: '#ffd6e8', line: '#f295c0', block: '#fff8fb', accent: '#d42374', path: '#d42374', sun: 1.45, shade: 0.2 },
    keyboard: { page: '--stack', bounce: '#ddd2ff', shadow: '#2c1470', plate: '#6a35f0', grey: '#ffffff', line: '#a48cf5', accent: '#6a35f0', path: '#6a35f0' },
    enterKey: { page: '--contact', plate: '#b3c3ff', grey: '#5a68ff', line: '#8d98ff', accent: '#2f3df2', amber: '#2f3df2' } },
  dark: { base: NIGHT,
    migration: { page: '--work', plate: '#4a2126', grey: '#5c2c31', line: '#a85a58', accent: '#ff7a6b', path: '#ff6a5c', amber: '#ff7a6b' },
    layers: { ...WEST, page: '--systems', plate: '#123340', grey: '#1b4656', line: '#3d8fa8', accent: '#1fb5dc', path: '#1fa9d0' },
    city: { page: '--fleet', bounce: '#a8d8b8', plate: '#1d4a35', grey: '#256045', line: '#39445c', block: '#dfe4ff', accent: '#4a5bff', path: '#35b56a', amber: '#ff6b61' },
    stairs: { ...WEST, page: '--experience', plate: '#3d1a30', grey: '#5a2646', line: '#a8527e', accent: '#e8458f', path: '#e0408a' },
    keyboard: { page: '--stack', plate: '#221748', grey: '#31245f', line: '#7a62d8', accent: '#8a63ff', path: '#7c55f5' },
    enterKey: { page: '--contact', plate: '#262c52', grey: '#3d49b8', line: '#6d78e0', accent: '#4453ff', amber: '#4453ff', path: '#5b6bff' } },
};
const HUES = ['page', 'block', 'plate', 'grey', 'line', 'accent', 'path', 'amber', 'sunlit', 'bounce', 'shadow'], LEVELS = ['sun', 'sky', 'env', 'rim', 'glow', 'lamp', 'shade', 'soft', 'depth', 'sunX', 'sunY', 'sunZ'];
const C = Object.fromEntries(HUES.map(k => [k, new T.Color()])), tone = {}; let palettes = [], used = null, making = -1; // making: the set being built, whose palette its parts keep
const palette = j => palettes[j < 0 ? stops.length : j], use = j => { if (used === j) return; used = j; for (const k of HUES) C[k].copy(palette(j)[k]); };
const between = (i, n, k) => { used = null; for (const h of HUES) C[h].copy(palette(i)[h]).lerp(palette(n)[h], k); for (const f of LEVELS) tone[f] = mix(palette(i)[f], palette(n)[f], k); };
const sun = new T.DirectionalLight(0xffffff, 1), sky = new T.HemisphereLight(0xffffff, 0xb9c2d4, 1), lamp = new T.PointLight('#ffd2a0', 0, 16, 1.6), rim = { value: 0 }, thin = { value: 1 }; // lamp: his own warm light, by night. rim: the light round his outline; thin: less of it when he is drawn small, a line finer than a pixel breaks up into white dots
sun.castShadow = true; sun.shadow.mapSize.setScalar(phone ? 1024 : 2048); sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 }); sun.shadow.camera.updateProjectionMatrix();
scene.add(sun, sun.target, sky, lamp);
const light = c => { // after between()
  sun.color.copy(C.sunlit); sky.groundColor.copy(C.bounce); sun.intensity = tone.sun; sky.intensity = tone.sky; scene.environmentIntensity = tone.env; rim.value = tone.rim; sun.shadow.radius = tone.soft; sun.shadow.intensity = tone.depth;
  sun.target.position.set(c.x, 0, c.z); sun.position.set(c.x + tone.sunX, tone.sunY, c.z + tone.sunZ);
  const him = trip.grip.position; lamp.intensity = (tone.lamp) * (1 - door.w * 0.85); lamp.position.set(him.x + 2.2, him.y + 5, him.z + 4.5);
};

const mats = [];
const mat = key => { const j = making, old = mats.find(m => m.userData.j === j && m.userData.key === key); if (old) return old; const m = new T.MeshStandardMaterial({ color: C[key], roughness: 0.38 }); m.userData = { j, key }; mats.push(m); return m; };
const painters = { all: [], push(f) { this.all.push([making, f]); } }; // run after a theme change, each with the palette of its set
function theme() {
  const mode = html.dataset.theme === 'dark' ? 'dark' : 'light', css = getComputedStyle(html);
  palettes = [...stops.map(el => el.dataset.stop), 'base'].map(k => ({ ...LOOKS[mode].base, ...LOOKS[mode][k] })).map(q => { const page = q.page.startsWith('--') ? css.getPropertyValue(q.page).trim() : q.page, out = { ...q, paper: page }; for (const k of HUES) out[k] = new T.Color(k === 'page' ? page : q[k]); return out; });
  used = null; for (const m of mats) { use(m.userData.j); m.color.copy(C[m.userData.key]); }
  for (const [j, f] of painters.all) { use(j); f(); }
}

/* ------------------------------------------------------------------ parts */
const put = (parent, geo, material, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
};
/* a box standing on y = 0; taper < 1 narrows its top, which makes it a keycap */
const boxes = new Map(); // the same block is built once and shared
const SAY = { start: [['Scroll', 'with me'], ['Scroll, I\u2019ll', 'show you around']], end: [['That\u2019s it.', 'Email me?'], ['That\u2019s the tour.', 'Email me?']] }; // his words on a narrow and on a wide screen
const box = (w, h, d, r = 0.08, taper = 1) => {
  const id = [w, h, d, r, taper].join(); if (boxes.has(id)) return boxes.get(id);
  const round_ = Math.min(r, h / 2.01), g = new T.RoundedBoxGeometry(w, h, d, phone ? (round_ < 0.05 ? 1 : 2) : 3, round_), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = mix(1, taper, p.getY(i) / h + 0.5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  boxes.set(id, g.translate(0, h / 2, 0)); return g;
};
/* a block with its own material, so it can light up: .on is the target, .glow follows it */
const lit = [];
const block = (parent, geo, x, y, z, from = 'block') => {
  const m = put(parent, geo, new T.MeshStandardMaterial({ roughness: 0.36 }), x, y, z);
  m.userData = { on: 0, glow: 0, from, y, j: making }; lit.push(m); return m;
};
const textures = [], uploads = new Set();
const decal = (parent, w, d, y, draw, px = 256) => {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * d / w);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y + 0.012; parent.add(m);
  m.userData.redraw = () => { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height); tex.needsUpdate = true; uploads.add(tex); dirty = true; };
  textures.push(m.userData.redraw); return m;
};
const logo = (parent, name, size, y) => {
  const img = new Image(); let ok = false;
  const d = decal(parent, size, size, y, (g, w, h) => { if (!ok) return; const k = Math.min(w / img.width, h / img.height); g.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k); });
  img.onload = () => { ok = true; d.userData.redraw(); }; img.src = `assets/icons/${name}.svg`;
  return d;
};
const word = (parent, text, w, d, y, colour, size = 0.6) => decal(parent, w, d, y, (g, cw, ch) => {
  g.fillStyle = colour(); g.font = `500 ${ch * size}px "IBM Plex Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cw / 2, ch * 0.54);
}, 512);
const wire = (parent, x0, x1, z = 0, y = 0.03) => put(parent, new T.BoxGeometry(x1 - x0, 0.06, 0.06), mat('line'), (x0 + x1) / 2, y, z);
/* an HTML label pinned to a point in a set: sharp at any size, in the page's own type */
const labels = [];
const label = (set, text, at, { show = () => true, key = false } = {}) => {
  const el = document.createElement('span'); el.className = key ? 'tag tag--key' : 'tag'; el.textContent = text; if (making >= 0) el.dataset.set = stops[making].dataset.stop; labelBox.append(el);
  const l = { el, set, at: typeof at === 'function' ? at : () => at, show }; labels.push(l); return l;
};
const V = (x, y, z) => new T.Vector3(x, y, z), tmp = V(0, 0, 0), dummy = new T.Object3D(), tint = new T.Color();
const many = (parent, geo, count, material = new T.MeshStandardMaterial({ roughness: 0.5 })) => {
  const m = new T.InstancedMesh(geo, material, count); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; parent.add(m); return m;
};
const place = (mesh, i, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) => {
  dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
};

/* ------------------------------------------------------------------ the sets
   each: group, view(p) -> where the camera looks (x, y, z), from (az, el in degrees) and how much it must hold (w, h);
   update({ p: scroll through the stop, a: arrival, t: seconds, dt }); enter(p, coming) when it comes into view; arrive(x) while the rider is on its way to it */
let paused = still, dirty = true, hovered = null;
const newSet = () => { const s = { group: new T.Group(), picks: [], update() {} }; s.group.visible = false; scene.add(s.group); return s; };

/* blocks that can be grabbed, thrown and knocked over; a few seconds later each one hops back to its place.
   shortcut: a block collides as an upright cylinder and lands on its feet, a physics engine if exact tumbling is ever needed */
function toys(meshes, ground, bump) {
  const bodies = meshes.map(m => {
    m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
    const o = { m, w, h, d, r: Math.min(w, d) / 2, tall: h, home: m.position.clone().setY(m.position.y + h / 2), c: null, v: V(0, 0, 0), spin: V(0, 0, 0), flat: m.quaternion.clone(), then: 'home', time: 0.8, wait: 4, state: 'home', age: 0, ...m.userData.toy }; // tall: its height as it lies now; wait: seconds until it goes home by itself
    o.c = o.home.clone(); if (!o.fixed) m.userData.body = o; return o;
  });
  const origin = meshes[0].parent.position, turned = new T.Object3D().quaternion, axis = V(0, 0, 0), aim = V(0, 0, 0), face = V(0, 0, 0), from = V(0, 0, 0), off = V(0, 0, 0); const upright = turned.clone(); let held = null;
  const stir = o => { for (const u of bodies) if (u !== o && u.state === 'home' && !u.fixed && Math.abs(u.c.y - u.tall / 2 - o.c.y - o.tall / 2) < 0.12 && Math.hypot(u.c.x - o.c.x, u.c.z - o.c.z) < (u.r + o.r) * 0.95) wake(u); }; // what stood on it falls
  const wake = o => { const slept = o.state === 'home' || o.state === 'slot'; o.age = 0; if (!slept) return; o.state = 'loose'; o.v.set(0, 0, 0); o.spin.set(0, 0, 0); stir(o); };
  const lying = o => { axis.set(0, 0, 1).applyQuaternion(o.m.quaternion); return turned.setFromUnitVectors(axis, aim.set(0, axis.y < 0 ? -1 : 1, 0)).multiply(o.m.quaternion); }; // the nearest way for a card to lie flat
  const roll = o => { o.spin.set(o.v.z, 0, -o.v.x).multiplyScalar(0.7); };
  const reach = out => { // the pointer, on a screen-facing plane through the block, and never under the floor
    ray.setFromCamera(cursor, camera); const { origin: a, direction: b } = ray.ray; a.sub(origin); const k = (face.dot(from) - face.dot(a)) / face.dot(b); out.copy(b).multiplyScalar(k).add(a); return out;
  };
  const hitting = (a, b) => {
    if (b.m.position.y < -2) return; // the gate, while it is under the floor
    const dx = b.c.x - a.c.x, dz = b.c.z - a.c.z, d = Math.hypot(dx, dz) || 0.001, side = a.r + b.r - d, dy = b.c.y - a.c.y, up = (a.tall + b.tall) / 2 - Math.abs(dy); if (side <= 0 || up <= 0) return;
    const free = b.state === 'loose', nx = dx / d, nz = dz / d, kick = !a.lie && b.lie && Math.hypot(a.v.x, a.v.z) > 2; // a cube sweeps cards away, it does not climb them
    if (up < side && up < 0.3 && !kick) { // one on top of the other
      const top = dy < 0 ? a : b; if (top !== held && top.state === 'loose') { top.on = true; top.c.y += up; if (top.v.y < 0) top.v.y *= -0.2; top.v.x *= 0.96; top.v.z *= 0.96; } return;
    }
    const hit = (a.v.x - b.v.x) * nx + (a.v.z - b.v.z) * nz; if (!free && b !== held && !b.fixed && hit > 0.7) wake(b);
    const moves = b.state === 'loose', share = a === held || (kick && moves) ? 0 : moves ? 0.5 : 1; a.c.x -= nx * side * share; a.c.z -= nz * side * share; if (moves) { b.c.x += nx * side * (1 - share); b.c.z += nz * side * (1 - share); }
    if (hit <= 0) return; const j = hit * (a === held ? 1.2 : moves ? 0.75 : 1.3);
    if (a !== held && !kick) { a.v.x -= nx * j; a.v.z -= nz * j; } if (moves) { b.v.x += nx * j; b.v.z += nz * j; b.v.y += Math.min(4, hit * 0.35); roll(b); }
  };
  return {
    bodies, wake, roll,
    send(o, home, flat, then, wait = 0, time = 1) { o.v.copy(o.c); o.home.copy(home); o.flat.copy(flat); o.then = then; o.time = time; o.age = -wait; o.state = 'back'; stir(o); }, // a flight to a new place
    nudge(x, z, vx, vz, y) { // whatever stands in the way of the traveller is pushed off; y: by one part of him, at that height
      const pace = Math.hypot(vx, vz); if (pace > 1.5) for (const o of bodies) {
        if (o.gone || o.fixed || (o.state !== 'home' && o.state !== 'loose') || (y === undefined ? o.c.y - o.tall / 2 > 1.2 : Math.abs(o.c.y - y) > o.tall / 2 + 0.4)) continue; const dx = o.c.x - x, dz = o.c.z - z, d = Math.hypot(dx, dz) || 0.01; if (d > o.r + (y === undefined ? 0.85 : 0.35)) continue;
        wake(o); const f = Math.min(pace, 13) * 0.75 / pace; o.v.set(vx * f + dx / d * 3, 2.5 + rnd() * 3, vz * f + dz / d * 3); roll(o);
      }
    },
    grab(m) { held = m.userData.body; wake(held); held.state = 'held'; camera.getWorldDirection(face); from.copy(held.c); off.set(0, 0, 0); off.subVectors(held.c, reach(aim)); },
    drop() { if (!held) return null; const to = reach(V(0, 0, 0)).add(off); held.state = 'loose'; held.flung = true; held.age = 0; held.v.clampLength(0, 24); roll(held); held = null; return to; }, // returns where the mouse was pulling it: ahead of the block in a quick flick,
    strike(x, y, z) { const o = bodies.find(o => o.state === 'loose' && o.flung && !o.lie && o.v.lengthSq() > 40 && Math.hypot(o.c.x - x, o.c.z - z) < o.r + 0.5 && o.c.y > y - 0.3 && o.c.y < y + 3.2); if (!o) return null; const v = o.v.clone(); o.flung = false; o.v.multiplyScalar(-0.3); o.v.y = 4; roll(o); return { v, y: o.c.y }; }, // a thrown block that hits the traveller; cards are too light
    solid(c, was, r, most) { // one part of the traveller against the blocks: he lies on them and stops at their sides. was: where it was a step ago. Pushed out by `most` at a time, and without gaining speed
      let on = false; for (const b of bodies) {
        if (b.gone || b.lie || b === held || (b.state !== 'home' && b.state !== 'loose')) continue; const dx = c.x - b.c.x, dz = c.z - b.c.z, d = Math.hypot(dx, dz) || 0.01, side = b.r + r - d, up = b.c.y + b.tall / 2 + r - c.y; if (side <= 0 || up <= 0 || c.y + r < b.c.y - b.tall / 2) continue;
        if (up < side || up < 0.3) { on = true; c.y = Math.max(c.y, was.y); const f = Math.min(up, most); c.y += f; was.y += f; } else { const nx = dx / d, nz = dz / d, into = Math.min(0, (c.x - was.x) * nx + (c.z - was.z) * nz), f = Math.min(side, most); c.x += nx * (f - into); c.z += nz * (f - into); was.x += nx * f; was.z += nz * f; }
      } return on;
    },
    hop(m) { const o = m.userData.body; wake(o); if (o.state === 'home') return; o.state = 'loose'; o.v.set(rnd() * 3 - 1.5, 7, rnd() * 3 - 1.5); roll(o); },
    move(dt) {
      const steps = Math.min(6, Math.ceil(dt / 0.017)), q = dt / steps;
      for (let n = 0; n < steps; n++) for (const o of bodies) {
        if (o.state === 'home' || o.state === 'slot') continue; const z0 = o.c.z;
        if (o === held) {
          reach(aim).add(off); const low = ground(aim.x, aim.z, o.c.y) + o.tall / 2; if (aim.y < low) { const { origin: a, direction: b } = ray.ray, k = (low - a.y) / b.y; if (k > 0) aim.copy(b).multiplyScalar(k).add(a); }
          axis.copy(o.c); o.c.lerp(aim, 1 - Math.exp(-22 * q)); axis.subVectors(o.c, axis).divideScalar(q); o.v.lerp(axis, 1 - Math.exp(-16 * q)); o.m.quaternion.slerp(o.lie ? upright : o.flat, 1 - Math.exp(-8 * q)); if (o.lie) o.tall = o.h; bump?.(o, z0);
        } else if (o.state === 'back') {
          o.age += q; if (o.age < 0) continue; const k = ease(clamp(o.age / o.time)); if (o.way) o.way(o, k); else { o.c.lerpVectors(o.v, o.home, k); o.c.y += Math.sin(Math.PI * k) * 1.6; } o.m.quaternion.slerp(o.flat, 1 - Math.exp(-9 * q));
          if (k === 1) { o.state = o.then; o.c.copy(o.home); o.m.quaternion.copy(o.flat); o.v.set(0, 0, 0); if (o.lie) o.tall = o.then === 'slot' ? o.h : o.d; }
          continue;
        } else {
          o.age += q; o.v.y -= 24 * q; o.c.addScaledVector(o.v, q);
          const turn = o.spin.length(); if (turn > 0.01) o.m.rotateOnWorldAxis(axis.copy(o.spin).divideScalar(turn), turn * q);
          o.m.updateMatrix(); const e = o.m.matrix.elements, half = (Math.abs(e[1]) * o.w + Math.abs(e[5]) * o.h + Math.abs(e[9]) * o.d) / 2, low = ground(o.c.x, o.c.z, o.c.y) + half; if (o.lie) o.tall = half * 2;
          if (o.c.y < low) { o.c.y = low; o.v.y = o.v.y < -1.5 ? o.v.y * -0.42 : 0; const f = Math.exp(-3.2 * q); o.v.x *= f; o.v.z *= f; roll(o); }
          const pace = Math.hypot(o.v.x, o.v.z), on = o.v.y === 0 || o.c.y < low + 0.05 || o.on; o.on = false;
          if (on && pace < 2.5) { o.spin.set(0, 0, 0); o.m.quaternion.slerp(o.lie ? lying(o) : o.flat, 1 - Math.exp(-9 * q)); }
          bump?.(o, z0); if (o.state !== 'loose') continue;
          if (o.lie) { if (on && pace < 0.3 && o.age > 0.5 && Math.abs(e[9]) > 0.995) { o.state = 'home'; o.flung = false; o.home.copy(o.c); o.v.set(0, 0, 0); continue; } } // a card stays where it lands
          else if (o.age > o.wait) { stir(o); o.state = 'back'; o.age = 0; o.v.copy(o.c); continue; }
        }
        for (const b of bodies) if (b !== o && b.state !== 'back' && b.state !== 'slot') hitting(o, b);
      }
      for (const o of bodies) { const rests = o.state === 'home' || o.state === 'slot'; if (rests && !o.was) continue; o.was = !rests; aim.set(0, o.h / 2, 0).applyQuaternion(o.m.quaternion); o.m.position.copy(o.c).sub(aim); } // a block's own origin is its foot
    },
  };
}

/* 1. the hero: one request at a time crosses the hospital platform */
function platform() {
  const s = newSet(), g = s.group;
  const names = { 1: ['AP', 'appointment-service'], 3: ['RE', 'record-service'], 5: ['BI', 'billing-service'], 7: ['WA', 'ward-service'], 9: ['NU', 'nursing-service'], 11: ['VC', 'video-consult-service'] };
  const pad = box(1.9, 0.7, 1.9, 0.12), next = block(g, pad, -8.6, 0, 0), gate = block(g, pad, -4.9, 0, 0);
  logo(next, 'nextjs', 1.05, 0.7); logo(gate, 'aws-api-gateway', 1.05, 0.7);
  put(g, box(7.3, 0.32, 4.5, 0.1), mat('plate'), 1.3, 0, 0);
  const capGeo = box(1.08, 0.86, 1.08, 0.13, 0.86), services = [];
  for (let i = 0; i < 14; i++) {
    const m = block(g, capGeo, 1.3 + (i % 5 - 2) * 1.32, 0.32, (Math.floor(i / 5) - 1) * 1.36); m.userData.dip = names[i] ? 0.12 : 0.34 + 0.09 * (i % 5) + 0.07 * Math.floor(i / 5);
    if (!names[i]) continue;
    const [code, name] = names[i];
    const text = word(m, code, 0.7, 0.42, 0.86, () => '#ffffff', 0.78); (text.userData.tint = () => text.material.color.set(m.userData.on ? '#ffffff' : '#0b0c0e'))(); // white in the texture, so nothing is painted again when it lights up
    m.userData.name = name; m.userData.click = () => send(m); services.push(m); s.picks.push(m);
  }
  const db = [0, 1, 2].map(i => block(g, new T.CylinderGeometry(1.15, 1.15, 0.56, 48).translate(0, 0.28, 0), 7.6, i * 0.64, 0)); db.forEach((m, i) => { m.userData.dip = [0.85, 0.5, 0.14][i]; });
  logo(db[2], 'postgres', 1.15, 0.56);
  wire(g, -7.65, -5.85); wire(g, -3.95, -2.35); wire(g, 4.95, 6.45);
  const above = (m, y) => () => tmp.copy(m.position).setY(m.position.y + y);
  s.seat = () => { const m = tall ? gate : db[2], o = m.userData.body; return o.state === 'home' ? { x: m.position.x, y: m.position.y + o.h, z: m.position.z, r: o.r, sit: 1 } : null; }; // where Shain sits, while it stands there
  s.words = { el: document.querySelector('#hero-h'), along: 0.905, down: 0.3, size: 1.12, turn: -0.55 };
  s.act = { node: () => s.words.tall ? trip.perch(0) : s.seat(), goal: () => 0, ready: () => !!s.words.tall || !!s.seat(), cloud: [3.1, 0], from: 1, get says() { return SAY.start[+(innerWidth >= 1024)]; } };
  /* loose blocks in the free corners, one small stack among them; u is to the right on the screen, v towards the reader. A small screen has no room for them */
  const extra = innerWidth < 1024 ? [] : [[-13, 1, 1.05, 'accent'], [-11.4, -1.4, 0.6], [-10.4, 0.3, 0.75, 'grey'], [-14.6, 3.2, 0.55], [-8.6, -2.6, 0.5, 'accent'], [9.6, 2.6, 0.95], [10.6, 2.6, 0.95, 'grey'], [10.1, 2.6, 0.95, 'accent', 0.95], [12.8, 1, 0.6], [12.2, -1.2, 0.8, 'accent'], [7.4, 1.6, 0.5, 'grey'], [14.4, 2.4, 0.5]]
    .map(([u, v, size, from, y = 0]) => { const m = block(g, box(size, size, size, 0.1 * size + 0.03), 0.91 * u - 0.41 * v, y, 0.41 * u + 0.91 * v, from); m.rotation.y = 0; return m; });
  const play = toys([next, gate, ...g.children.filter(m => m.geometry === capGeo), ...db, ...extra], (x, z) => s.ground(x, z));
  if (!still) s.picks = lit.filter(m => m.userData.body && m.parent === g); s.grab = play.grab; s.drop = play.drop; s.hop = play.hop; s.nudge = play.nudge; s.strike = play.strike; s.solid = play.solid; s.ground = (x, z) => Math.abs(x - 1.3) < 3.65 && Math.abs(z) < 2.25 ? 0.32 : 0;
  const pulse = put(g, box(0.26, 0.26, 0.26, 0.05), mat('accent')); pulse.visible = false;

  const nextService = (services, sent) => services[sent % services.length];

  let sent = 0, picked = null, route = [], at = 0, clock = 0;
  const light = (o, v) => [o].flat().forEach(m => { m.userData.on = v; m.children.forEach(c => c.userData.tint?.()); });
  const start = () => {
    [next, gate, ...services, ...db].forEach(o => light(o, 0));
    const svc = picked || nextService(services, sent++); picked = null; at = 0; clock = 0;
    route = [[next, 0.4], [[-7.6, -5.9], 0.55], [gate, 0.4], [[-3.9, -2.4], 0.5], [svc, 1], [[5, 6.4], 0.5], [db, 1.4]];
    light(next, 1);
  };
  const send = svc => { picked = svc; if (still) { services.forEach(o => light(o, 0)); light(svc, 1); picked = null; dirty = true; } else start(); };
  s.send = name => { const m = services.find(m => m.userData.name === name); if (m) send(m); };
  s.point = name => { hovered = services.find(m => m.userData.name === name) || null; dirty = true; };
  if (still) light(services[0], 1);
  s.view = () => tall ? { x: -0.6, y: 0.4, z: 0, az: -54, el: 36, w: 14.6, h: 11.6 } : { x: -0.4, y: 0.6, z: 0, az: -24, el: 31, w: 20.5, h: 8.6 }; // a tall screen looks along the path
  s.update = ({ dt }) => {
    if (still) return;
    play.move(dt);
    if (!route.length) { if (!paused) start(); return; }
    if (paused && at === route.length - 1) return; // a request already on its way arrives, then waits
    clock += dt;
    while (clock > route[at][1]) {
      clock -= route[at][1];
      if (++at === route.length) { start(); break; }
      if (typeof route[at][0][0] !== 'number') light(route[at][0], 1);
    }
    const [leg, time] = route[at], moving = typeof leg[0] === 'number';
    pulse.visible = moving; if (moving) pulse.position.set(mix(leg[0], leg[1], ease(clamp(clock / time))), 0.02, 0);
  };
  return s;
}

/* 2. the migration: the rider crashes into the stacks of legacy tables, they fly through the pipeline and lock into the wall.
   40 tables on the wall are a screen of 8 by 5. The blue cube knocks them off again, the key puts them back */
const PICTURES = [
  ['.......X', '......X.', 'X....X..', '.X..X...', '..XX....'],
  ['X.X.XXX.', 'X.X.X.X.', 'XXX.X.X.', '..X.X.X.', '..X.XXX.'],
  ['X.X.XXX.', 'X.X..X..', 'XXX..X..', 'X.X..X..', 'X.X.XXX.'],
  ['..X..X..', '..X..X..', '........', '.X....X.', '..XXXX..'],
];
function migration() {
  const nth = stops.findIndex(e => e.dataset.stop === 'migration');
  let struck = -9;
  const s = newSet(), g = s.group, N = 40, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches, side = V(1, 0, 0), foot = V(0, 0, 0);
  put(g, box(10.8, 4.9, 0.18, 0.08), mat('plate'), 7.6, 0, -0.75);
  const gate = [-1.5, 1.5].map(z => block(g, box(0.5, 3.5, 0.5, 0.1), -1, 0, z));
  const lintel = put(g, box(0.7, 0.6, 3.7, 0.12), mat('accent'), -1, 3.5, 0); let sunk = 0; const shore = { a: -99, b: 0 }; // sunk: the gate goes down once every table is through; shore: the floor under the edge of the text, x = a + b z
  const ok = block(g, box(1.5, 0.7, 1.5, 0.14, 0.86), 1.1, 0, 3.1); ok.userData.on = 1; s.last_ = ok;
  decal(ok, 0.8, 0.8, 0.7, (c, w) => { c.strokeStyle = '#fff'; c.lineWidth = w * 0.13; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(w * 0.2, w * 0.54); c.lineTo(w * 0.42, w * 0.74); c.lineTo(w * 0.82, w * 0.28); c.stroke(); });
  const seat = i => V(3.2 + (i % 8) * 1.26, 0.67 + Math.floor(i / 8) * 0.9, -0.5), pose = turn => { dummy.rotation.set(-Math.PI / 2, 0, turn); return dummy.quaternion.clone(); };
  /* a flight between the two sides goes through the gate */
  const way = (o, k) => {
    const a = o.v, b = o.home, q = 1 - k; if ((a.x + 1.4) * (b.x + 1.4) > 0) { o.c.lerpVectors(a, b, k); o.c.y += Math.sin(Math.PI * k) * Math.min(1.4, a.distanceTo(b) * 0.3); return; }
    const via = (c, d, m) => q * q * c + 2 * q * k * (2 * m - (c + d) / 2) + k * k * d; o.c.set(via(a.x, b.x, -1), via(a.y, b.y, 1.5), via(a.z, b.z, 0));
  };
  const tables = Array.from({ length: N }, (_, i) => {
    const m = block(g, box(1.12, 0.74, 0.14, 0.05), 0, 0, 0, 'grey'), pile = [[-9.2, 0.1], [-7.8, -1.3], [-7.7, 1.2], [-6.3, -0.1]][i % 4];
    m.userData.toy = { lie: true, r: 0.42, way, slot: i, want: false, face: 0, since: -9, after: i < 30 ? 0.22 + i * 0.0135 : 0.76, // after: how far the scroll is when it flies; the last ten wait for the approval
      stack: V(pile[0] + (rnd() - 0.5) * 0.16, 0.07 + Math.floor(i / 4) * 0.142, pile[1] + (rnd() - 0.5) * 0.16), lean: pose(rnd() * 0.5 - 0.25 + (i % 4)), spot: V(-9.5 + rnd() * 6.5, 0.07, rnd() * 7 - 2.6), rest: pose(rnd() * 6) }; return m;
  });
  const cube = block(g, box(0.9, 0.9, 0.9, 0.13), 8, 0, 4.6, 'accent'); cube.userData.toy = { r: 0.5, time: 1 };
  for (const m of [...gate, ok]) m.userData.toy = { fixed: true };
  let clock = 0, run = null, press = 0, full = 0, count = 0, approved = false; // run: a press on the key turns the camera to the wall
  const wave = (x, z) => pond.wave(x + g.position.x, z);
  const set = (o, at, turn, state) => { o.state = state; o.c.copy(at); o.home.copy(at); o.m.quaternion.copy(turn); o.v.set(0, 0, 0); o.tall = state === 'slot' ? o.h : o.lie ? o.d : o.h; o.was = true; };
  /* what the wall does to things: a thrown card takes the nearest free place, the cube knocks cards off */
  const bump = (o, z0) => {
    { const x = shore.a + shore.b * o.c.z + o.r; if (o.c.x < x && o.state === 'loose') { o.c.x = x; o.v.x = Math.max(1.2, -0.4 * o.v.x); } } // nothing comes to rest on the words
    if (o.c.z < -6.5 || o.c.z > 8) { o.c.z = clamp(o.c.z, -6.5, 8); o.v.z *= -0.4; }
    if (Math.abs(o.c.x - 7.6) > 5.6 || o.c.y - o.tall / 2 > 4.9) return;
    const front = z0 > -0.75, edge = front ? (o.lie ? -0.45 : 0.02) : (o.lie ? -1.05 : -1.3), speed = Math.abs(o.v.z);
    if (o.lie && o.flung && front && o.state === 'loose' && o.c.z < edge + 0.12) {
      const free = cards.filter(b => b === o || (b.state !== 'slot' && !(b.state === 'back' && b.then === 'slot'))).map(b => [b, seat(b.slot).distanceTo(o.c)]).sort((a, b) => a[1] - b[1])[0];
      if (free[1] < 2.6) { [o.slot, free[0].slot] = [free[0].slot, o.slot]; o.flung = false; play.send(o, seat(o.slot), upright, 'slot', 0, 0.2); wave(o.c.x, 0); return; }
    }
    if (front ? o.c.z >= edge : o.c.z <= edge) return; o.c.z = edge;
    if (!o.lie && front && speed > 3) knock(o.c.x, o.c.y, speed); if (o.state === 'loose') o.v.z *= -0.35;
  };
  const play = toys([...tables, cube, ...gate, ok], () => 0, bump), cards = tables.map(m => m.userData.body), ball = cube.userData.body, upright = ball.flat.clone();
  const knock = (x, y, speed) => {
    let some = false; for (const o of cards) {
      const dx = o.c.x - x, dy = o.c.y - y, d = Math.hypot(dx, dy); if (o.state !== 'slot' || d > 1.2 + speed * 0.14) continue; some = true;
      play.wake(o); o.flung = false; o.m.userData.glow = 1; o.v.set(dx * 1.4 + rnd() * 2 - 1, 2 + dy + rnd() * 4, 3.5 + rnd() * 5); o.spin.set(rnd() * 14 - 7, rnd() * 14 - 7, rnd() * 8 - 4);
    }
    if (some) wave(x, 0);
  };
  const crash = quiet => {
    s.hit = true; wave(-9.4, 0); set(ball, V(-10.3, 0.46, 0), upright, 'loose'); ball.home.set(8, 0.45, 4.6); ball.age = 1.5; ball.v.set(17, 3, 1.5); play.roll(ball);
    for (const o of cards) { o.state = 'loose'; o.age = 0; o.flung = false; o.m.userData.glow = 0.8; o.v.set(1 + rnd() * 6.5, 3 + rnd() * 6.5, o.c.z * 1.5 + rnd() * 9 - 4.5); o.spin.set(rnd() * 16 - 8, rnd() * 16 - 8, rnd() * 16 - 8); }
  };
  const stack = now => { s.hit = approved = false; run = null; set(ball, V(0, 0, 400), upright, 'slot'); for (const o of cards) { o.want = false; if (now) set(o, o.stack, o.lean, 'home'); else play.send(o, o.stack, o.lean, 'home', 0, 0.6); } };
  const up = (o, wait) => { if (o.state === 'slot' || o.state === 'held' || (o.state === 'back' && o.then === 'slot')) return; if (o.state === 'home' && o.c.x < -1.5) { o.spot.copy(o.c); o.rest.copy(o.m.quaternion); } play.send(o, seat(o.slot), upright, 'slot', wait, 1.1); };
  s.enter = (p, coming) => {
    there = -1; due = 0; stack(true); if (coming) return;
    crash(true); if (!still) for (let n = 0; n < 150; n++) play.move(0.017);
    set(ball, V(8, 0.45, 4.6), upright, 'home'); approved = p > 0.74;
    for (const o of cards) { o.want = still || p > o.after; if (o.want) set(o, seat(o.slot), upright, 'slot'); if (still) Object.assign(o.m.userData, { from: 'block', on: +(PICTURES[0][4 - Math.floor(o.slot / 8)][o.slot % 8] === 'X') }); } play.move(0.001);
  };
  /* he comes in feet first and the tables fly; then he swings up onto the gate and points every table through it. The last ten wait for a person: he jumps on the key */
  let there = -1, due = 0, yay = 0; let mark = null; const flies = o => o?.state === 'back' && o.age > 0 && o.then === 'slot', spot_ = V(0, 0, 0); // mark: the table he shows the way, right hand to left hand
  s.act = { first: p => p > 0.7 ? 2 : 0, goal: p => p > 0.72 || run !== null ? 2 : 1, next: (cur, g) => g, land: id => { there = id; if (id === 2) { press = 1; wave(1.1, 3.1); } },
    node: id => [{ x: -4.4, y: 0, z: 0.2 }, { x: -1, y: 4.1, z: 1.6, sit: 1, turn: 0.35 }, { x: 1.1, y: 0.7 + ok.position.y, z: 3.1, hop: 1, drop: 1, cheer: yay }][id],
    point: () => { if (!flies(mark)) mark = cards.filter(flies).sort((a, b) => a.age - b.age)[0]; return there === 1 && mark && spot_.set(-1 + (mark.c.x + 1) * 1.3 + g.position.x, Math.max(mark.c.y, 5.2 + Math.abs(mark.c.x + 1) * 0.12), mark.c.z + 2.6); } };
  s.arrive = x => { if (!s.hit && x > -10.3) crash(); else if (s.hit && x < -12.5) stack(false); };
  ok.userData.click = () => { if (still) return; if (!s.hit) crash(); run ??= 0; press = 1; [...cards].sort((a, b) => a.slot - b.slot).forEach((o, i) => up(o, 0.2 + i * 0.03)); };
  /* a click or a tap: a card on the floor flies to the wall, a card on the wall drops, the cube flies at the wall */
  s.hop = m => {
    const o = m.userData.body; if (o.lie) { if (o.state === 'slot') { play.wake(o); o.v.set(rnd() * 2 - 1, 3, 4); o.spin.set(-5, 0, 2); } else up(o, 0); return; }
    const goals = cards.filter(c => c.state === 'slot'), goal = goals.length ? goals[Math.floor(rnd() * goals.length)].c : V(7.6, 2.4, 0); play.wake(o); o.state = 'loose'; fling(o, goal.x, goal.y, Math.max(0.32, Math.abs(goal.x - o.c.x) / 22));
  };
  const fling = (o, x, y, T) => { o.v.set((x - o.c.x) / T, (y - o.c.y) / T + 12 * T, (-0.5 - o.c.z) / T); play.roll(o); }; // lands on that point of the wall after T seconds
  /* the mouse moves on a flat screen, so a throw is aimed for you: it goes to the part of the wall the block is heading for on the screen */
  let held = null; s.nudge = play.nudge; s.strike = play.strike; s.solid = play.solid; s.bump = bump; s.grab = m => { held = m.userData.body; play.grab(m); };
  s.drop = () => { const to = play.drop(); if (to) s.toss(held, to); };
  s.toss = (o, to) => { const speed = Math.max(o.v.length(), to.distanceTo(o.c) * 10); if (o.c.z < 0 || (speed < 4 && !(o.lie && o.c.y > 1))) return;
    const eye = camera.position, ex = eye.x - g.position.x, ax = to.x + o.v.x * 0.1, ay = to.y + o.v.y * 0.1, az = to.z + o.v.z * 0.1, k = (-0.5 - eye.z) / (az - eye.z), x = ex + (ax - ex) * k, y = eye.y + (ay - eye.y) * k;
    if (x > 1 && x < 14.2 && y > 0.2) fling(o, clamp(x, 2.8, 12.4), clamp(y, 0.5, 4.5), clamp(9 / speed, 0.2, 0.45));
  }; s.picks = still ? [] : [ok, cube, ...tables];
  label(s, mouse && !still ? 'Legacy tables: grab one and throw it' : 'Legacy tables', V(-6.6, 3.4, 0), { show: p => p < 0.55 && s.hit && run === null }); label(s, 'LangGraph pipeline', V(-1, 0.4, 2.7), { show: p => sunk < 0.1 && !(tall && p > 0.6) });
  label(s, 'Approve the mapping', V(1.1, 1.6, 3.1), { key: true, show: p => p < 0.68 && run === null }); const total = label(s, 'New schema', V(7.6, 5.6, -0.6), { show: p => p > 0.3 || run !== null });
  if (!still) label(s, mouse ? 'Throw me at the wall' : 'Tap me', () => tmp.copy(ball.c).setY(ball.c.y + 1.1), { key: true, show: p => (p > 0.8 || run !== null) && count > 11 && ball.state === 'home' });
  s.view = q => { const p = Math.max(q, run === null ? 0 : ease(run)); return { x: mix(tall ? -4.8 : -6.2, 3.9, ease(p)), y: mix(2, 2.4, p), z: 0, az: mix(-30, -12, p), el: mix(26, 17, p), w: mix(14.6, 18.4, ease(p)), h: 8.6 }; };
  s.update = ({ p, a: near, dt }) => {
    if (still) return; clock += dt; if (near === 1 && !s.hit && trip.landed(nth)) { crash(); struck = clock; }
    if (run !== null) run = Math.min(1, run + dt / 1.6);
    else if (near === 1 && s.hit && clock - struck > 0.7) { // he kicks them first, then they find their places
      due = p > 0.74 ? due + dt : 0; const yes = due > 0 && (there === 2 || due > 1.6); if (yes !== approved) { approved = yes; if (yes) press = 1; }
      let n = 0; for (const o of cards) { const want = p > o.after && (o.after < 0.75 || approved); if (want === o.want) continue; o.want = want; if (want) up(o, n++ * 0.03 + (o.after > 0.75 ? 0.15 : 0)); else if (o.state === 'slot' || o.state === 'back') play.send(o, o.spot, o.rest, 'home', n++ * 0.02, 0.9); }
    }
    play.move(dt);
    press = Math.max(0, press - dt * 2.4); ok.position.y = -0.24 * Math.max(Math.sin(Math.PI * press), hovered === ok ? 0.5 : 0);
    const seated = cards.filter(o => o.state === 'slot').length; if (seated !== count) { count = seated; total.el.textContent = count === N ? 'New schema' : `${count} ${count === 1 ? 'table' : 'tables'} mapped`; }
    full = count === N ? full + dt : 0; const picture = full > 0.8 ? PICTURES[Math.floor((full - 0.8) / 2.8) % PICTURES.length] : null; let through = false;
    for (const o of cards) {
      const u = o.m.userData, flying = o.state === 'back' && o.age > 0; through ||= flying;
      if (o.state !== 'slot') { u.on = +(flying || o.state === 'held' || hovered === o.m); u.from = flying && o.then === 'slot' && o.age > o.time / 2 ? 'block' : 'grey'; o.face = 0; o.since = -9; continue; }
      u.from = 'block'; const col = o.slot % 8, face = +(picture?.[4 - Math.floor(o.slot / 8)][col] === 'X'); if (face !== o.face) { o.face = face; o.since = clock + col * 0.05; }
      const k = clamp((clock - o.since) / 0.5), angle = Math.PI * ease(k); if (k > 0.5 || o.since < 0) u.on = o.face; if (k === 1 && !o.flips) continue; o.flips = k < 1; // each card turns over, a column after the other
      o.m.quaternion.setFromAxisAngle(side, k < 1 ? angle : 0); o.m.position.copy(o.c).sub(foot.set(0, o.h / 2, 0).applyQuaternion(o.m.quaternion)); o.m.position.z += Math.sin(angle) * 0.35;
    }
    gate.forEach(m => { m.userData.on = +(s.step === 1 || through); });
    yay = damp(yay, +(full > 0.3 && full < 4), 7, dt); const down = full > 0.5 && there !== 1; sunk = damp(sunk, +down, down ? 2.5 : 9, dt); for (const m of [...gate, lintel]) m.position.y = (m === lintel ? 3.5 : 0) - 4.4 * sunk;
    if (tall || flat) return; const on = y => { ray.setFromCamera(point.set((W >= 1600 ? 0.41 : 0.45) * 2 - 1, y), camera); const { origin: o, direction: d } = ray.ray; return { x: o.x - o.y / d.y * d.x - g.position.x, z: o.z - o.y / d.y * d.z }; }, A = on(-0.9), B = on(-0.2); shore.b = (B.x - A.x) / (B.z - A.z); shore.a = A.x - shore.b * A.z;
    if (near === 1 && s.hit) for (const o of cards) if (o.state === 'home' && o.c.x < shore.a + shore.b * o.c.z) { play.wake(o); o.v.set(3 + rnd() * 2.5, 3.5, 0); o.spin.set(0, 0, -6); }
  };
  return s;
}

/* 3. the hospital platform as an exploded view, every service straight above its own schema. A service can be thrown off its plate; the Terraform key puts back what is missing.
   On call: services fail one after another, a click restarts them, and the third one missed takes everything down */
function layers() {
  const s = newSet(), g = s.group, N = 14, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches; s.land = [8.3, 3.6]; // with the blocks beside it
  const spot = i => [(i % 5 - 2) * 1.5, (Math.floor(i / 5) - 1) * 1.5];
  const slab = box(8.4, 0.32, 5.2, 0.1), layer = () => { const l = new T.Group(); g.add(l); return l; };
  const tf = layer(), pg = layer(), svc = layer(), api = layer(), web = layer();
  put(tf, box(9.6, 0.24, 6.4, 0.1), mat('grey')); logo(tf, 'terraform', 1, 0.24).position.set(4, 0.26, 2.4);
  put(pg, slab, mat('plate')); put(svc, slab, mat('plate')); put(svc, new T.BoxGeometry(14, 0.05, 0.05), mat('line'), 0, 0.16, 0);
  const capGeo = box(1.15, 0.8, 1.15, 0.13, 0.86), tileGeo = box(1.15, 0.2, 1.15, 0.06), pad = box(1.9, 0.7, 1.9, 0.12);
  const caps = Array.from({ length: N }, (_, i) => { const [x, z] = spot(i), cap = block(g, capGeo, x, 0, z); logo(cap, 'nestjs', 0.5, 0.8); put(pg, tileGeo, mat('accent'), x, 0.32, z); cap.userData.toy = { wait: Infinity, floor: 0.32, slot: i }; return cap; });
  const cube = (l, icon, x) => { const m = block(l, pad, x, 0, 0); logo(m, icon, 1.05, 0.7); return m; };
  const front = [cube(api, 'aws-api-gateway', 0), cube(web, 'nextjs', 0)], wings = [cube(g, 'aws-s3', 6.2), cube(g, 'zoom', -6.2)]; for (const m of wings) m.userData.toy = { wait: Infinity, floor: 0 };
  const apply = block(g, box(1.7, 0.7, 1.7, 0.14, 0.86), -7.4, 0, 2.7); logo(apply, 'terraform', 0.95, 0.7); apply.userData.toy = { fixed: true };
  /* what a block lands on, and the stack's sides: a fallen block rolls away from under it */
  const over = (x, z, w, d) => Math.abs(x) < w && Math.abs(z) < d;
  const ground = (x, z, y) => over(x, z, 4.3, 2.7) && y > svc.position.y ? svc.position.y + 0.32 : over(x, z, 4.8, 3.2) ? 0.24 : 0;
  const bump = o => {
    if (o.state === 'held') return; if (Math.abs(o.c.x) > 9) { o.c.x = clamp(o.c.x, -9, 9); o.v.x *= -0.4; } if (o.c.z < -8 || o.c.z > 7) { o.c.z = clamp(o.c.z, -8, 7); o.v.z *= -0.4; }
    if (o.c.y > svc.position.y || !over(o.c.x, o.c.z, 5.5, 3.9)) return; const k = 5.5 - Math.abs(o.c.x) < 3.9 - Math.abs(o.c.z) ? 'x' : 'z', way = Math.sign(o.c[k]) || 1; o.v[k] = way * Math.max(3.4, way * o.v[k]);
  };
  const play = toys([...caps, ...wings, apply], ground, bump), all = [...caps, ...wings].map(m => m.userData.body), services = all.slice(0, N), flat = all[0].flat.clone(); for (const o of all) Object.assign(o, { lift: 0, fuse: 0 });
  const isUp = o => o.state === 'home' || (o.state === 'back' && o.then === 'home'), missing = () => all.filter(o => !isUp(o)).length;
  let game = null, said = '', duty = 0, touched = false, built = true, press = 0, best = 0; try { best = +localStorage.getItem('on-call') || 0; } catch {} // duty: 1 while the camera looks down on the services
  const wave = () => pond.wave(g.position.x, 0), tell = () => s.report?.({ on: !!game && !game.over, score: game?.score || 0, lives: game?.lives || 0, said });
  const rebuild = () => { let n = 0; for (const o of all) { o.fuse = 0; if (o.state === 'loose') play.send(o, o.home, flat, 'home', 0.1 + n++ * 0.06, 0.9); } return n; };
  const burst = (o, power) => { play.wake(o); o.state = 'loose'; o.fuse = 0; const d = Math.hypot(o.c.x, o.c.z) || 1; o.v.set(o.c.x / d * power + rnd() * 4 - 2, 6 + rnd() * 5, o.c.z / d * power + rnd() * 4 - 1); play.roll(o); };
  s.enter = (p, coming) => { built = !coming || still; for (const o of all) { o.state = 'home'; o.fuse = o.lift = 0; o.m.quaternion.copy(flat); o.m.visible = built; } };
  s.duty = on => {
    if (on) { said = ''; rebuild(); game = { score: 0, lives: 3, wait: 1.5, over: 0 }; } else { if (!game && !said) return; if (game && !game.over) rebuild(); said = ''; game = null; }
    tell();
  };
  apply.userData.click = () => { if (still || (game && !game.over)) return; press = 1; if (!rebuild()) services.forEach(o => { o.ping = 0.05 * (o.slot % 5) + 0.09 * Math.floor(o.slot / 5); }); }; // nothing missing: they only answer
  s.hop = m => {
    const o = m.userData.body; if (still) return; touched = true;
    if (game) { if (game.over || !o.fuse) return; o.fuse = 0; o.lift = 1.1; m.userData.glow = 1.6; game.score++; tell(); return; }
    play.wake(o); o.state = 'loose'; o.v.set(rnd() - 0.5, 7, rnd() - 0.5); o.spin.set(rnd() * 6 - 3, 0, rnd() * 6 - 3);
  };
  s.grab = m => { touched = true; play.grab(m); }; s.drop = play.drop; s.strike = play.strike; s.solid = play.solid; s.nudge = (...a) => { if (!game) play.nudge(...a); }; s.bump = bump; s.ground = (x, z, y) => over(x, z - web.position.z, 0.95, 0.95) && y > web.position.y + 0.3 ? web.position.y + 0.7 : over(x, z, 4.3, 2.7) && y > pg.position.y + 0.1 && y <= svc.position.y ? pg.position.y + 0.32 : ground(x, z, y); Object.defineProperty(s, 'busy', { get: () => !!game }); // in a round a press counts at once and nothing can be carried off
  s.picks = [...caps, ...(still ? [] : [...wings, apply])];
  label(s, 'One service, one schema', () => tmp.set(hovered.position.x, hovered.position.y + 1.9, hovered.position.z), { key: true, show: () => !game && touched && caps.includes(hovered) && hovered.userData.body.state === 'home' });
  const rods = many(g, new T.CylinderGeometry(0.03, 0.03, 1, 8).translate(0, 0.5, 0), N + 2, mat('line')), drops = many(g, box(0.2, 0.2, 0.2, 0.04), N, mat('accent')), call = put(g, box(0.34, 0.34, 0.34, 0.06), mat('accent')); let at = 0, to = null; // call: one request on its way from the page to a service
  const tag = (text, l, x, y) => label(s, text, () => tmp.set(x, l.position.y + y, 0), { show: p => p > 0.22 && !game }), nearest = services.reduce((a, b) => b.c.z - b.c.x > a.c.z - a.c.x ? b : a); // the one for the hint: clear of him
  tag('API Gateway, VPC Link', api, 3.4, 0.5);
  tag('A schema per service', pg, 2.3, -0.45);
  const plan = label(s, 'Terraform', () => tmp.set(-7.4, 1.6, 2.7), { key: true, show: () => !game }); let planned = 'Terraform';
  if (!still) {
    label(s, mouse ? 'Grab a service and throw it' : 'Tap a service', () => tmp.copy(nearest.c).setY(nearest.c.y + 1.3), { key: true, show: p => p < 0.22 && !touched && !game });
    label(s, mouse ? 'Failing: click to restart it' : 'Failing: tap to restart it', () => { const o = services.find(o => o.fuse) || services[0]; return tmp.copy(o.home).setY(o.home.y + 1.4); }, { key: true, show: () => !!game && !game.over && game.score < 2 && services.some(o => o.fuse) });
  }
  /* he lands in front, leaps onto the services, then hangs upside down on a line beside the tower */
  s.act = { first: p => p > 0.5 ? 2 : 0, goal: p => p < 0.04 ? 0 : p < 0.34 ? 1 : 2, node: id => [{ x: 1.4, y: 0, z: 4.2 }, { x: 3, y: svc.position.y + 0.32, z: 1.9 }, { x: -2.7, y: api.position.y + 0.55, z: 1.2, over: 1 }][id] };
  s.view = p => {
    const e = ease(clamp(p * 1.4)), a = { x: 0, y: mix(2.2, 5.6, e), z: 0, az: mix(-38, 24, p), el: mix(30, 20, p), w: mix(19, 15.6, e), h: mix(9, 15, e) }; if (duty < 0.001) return a;
    const b = { x: 0, y: svc.position.y + 1, z: -0.8, az: -12, el: 44, w: tall ? 9.6 : 12.5, h: tall ? 9 : 10.5 }, k = ease(duty); for (const f in a) a[f] = mix(a[f], b[f], k); return a;
  };
  s.update = ({ p, a: near, t, dt }) => {
    duty = still ? 0 : damp(duty, +!!game, 3.5, dt); const gap = mix(0.12, 2.3, ease(clamp(p * 1.4))), aside = ease(duty);
    pg.position.y = 0.24 + gap * 0.6; svc.position.y = pg.position.y + 0.52 + gap; api.position.y = svc.position.y + mix(1.2 + gap * 0.8, -0.2, aside); web.position.y = api.position.y + 0.75 + gap * 0.6 * (1 - aside); api.position.z = web.position.z = -4.6 * aside; // in a round the tower steps back, so no service hides behind it
    if (!built && near > 0.62) { built = true; all.forEach((o, i) => { o.m.visible = true; if (still || !pieces.on) { o.c.set(o.home.x, svc.position.y + 9 + rnd() * 3, o.home.z); play.send(o, o.home, flat, 'home', i * 0.045, 0.75); } else { o.c.copy(o.home); play.send(o, o.home, flat, 'home', 0, 0.02); } }); }
    if (game) {
      if (game.over) { game.over -= dt; if (game.over <= 0) { game = null; rebuild(); tell(); } }
      else {
        game.wait -= dt; const ready = services.filter(o => o.state === 'home' && !o.fuse);
        if (game.wait <= 0 && ready.length) { const o = ready[Math.floor(rnd() * ready.length)]; o.fuse = o.life = Math.max(1.05, 2.7 - game.score * 0.055); game.wait = Math.max(0.34, 1.25 - game.score * 0.034) * (0.75 + rnd() * 0.5); }
        for (const o of services) if (o.fuse && (o.fuse -= dt) <= 0) { burst(o, 6); if (--game.lives) { tell(); continue; } for (const u of all) if (u !== o) burst(u, 8); best = Math.max(best, game.score); try { localStorage.setItem('on-call', best); } catch {} said = `Outage after ${game.score} ${game.score === 1 ? 'restart' : 'restarts'}. Your best: ${best}`; game.over = 2.8; wave(); trip.leap(); tell(); break; }
      }
    }
    for (const o of all) {
      const u = o.m.userData, up = o.slot !== undefined && !game && (hovered === o.m || (s.step === 2 && Math.sin(t * 3 - o.slot * 0.55) > 0.2));
      if (o.ping !== undefined && (o.ping -= dt) < 0) { o.ping = undefined; o.lift = 0.7; u.glow = 1; }
      o.lift = damp(o.lift, up && !still ? 0.38 : 0, 9, dt); o.home.y = svc.position.y + o.floor + o.h / 2 + o.lift;
      if (o.state === 'home') { o.c.copy(o.home); if (o.fuse) { const k = 1 - o.fuse / o.life; o.c.x += Math.sin(t * 58 + o.slot) * 0.07 * k; o.c.y += Math.abs(Math.sin(t * 23 + o.slot)) * 0.12 * k; } o.was = true; }
      else if (o.state === 'loose' && o.age > 0.5 && o.v.lengthSq() < 0.5 && Math.hypot(o.c.x - o.home.x, o.c.z - o.home.z) < 0.6 && Math.abs(o.c.y - o.home.y) < 0.3) play.send(o, o.home, flat, 'home', 0, 0.2); // landed where it belongs
      u.from = o.fuse ? 'amber' : 'block'; u.on = +(up || o.state === 'held' || (o.state === 'back' && !still));
    }
    play.move(dt); front.forEach(m => { m.userData.on = +(s.step === 1 && !game); });
    const gone = missing(), text = still || (W < 1024 && !gone) ? 'Terraform' : `terraform apply: ${gone ? gone + ' to add' : 'no changes'}`; /* short on a phone: the long one covers its neighbour */ if (text !== planned) plan.el.textContent = planned = text;
    press = Math.max(0, press - dt * 2.4); apply.position.y = -0.24 * Math.max(Math.sin(Math.PI * press), hovered === apply ? 0.5 : 0); apply.userData.on = +(hovered === apply || (gone > 0 && !game && Math.sin(t * 5) > 0));
    at += dt / 1.5; if (at > 1 || !to) { at = 0; const live = services.filter(o => o.state === 'home'); to = live[Math.floor(rnd() * live.length)] || null; }
    call.visible = !!to && !game && !still && built; if (call.visible) { if (at < 0.3) call.position.set(0, mix(web.position.y, api.position.y + 0.7, at / 0.3), 0); else { const k = ease(clamp((at - 0.3) / 0.5)); call.position.set(to.home.x * k, mix(api.position.y, to.home.y + 0.3, k), to.home.z * k); if (k === 1) { if (to.state === 'home' && !to.hit) to.m.userData.glow = 1; to.hit = true; call.visible = false; } else to.hit = false; } }
    const y0 = pg.position.y + 0.5, h = Math.max(0.01, svc.position.y - y0);
    for (let i = 0; i < N; i++) { const [x, z] = spot(i), flows = gap > 0.6 && services[i].state === 'home' && !services[i].fuse ? 1 : 0.001; place(rods, i, x, y0, z, { sy: h }); place(drops, i, x, y0 + h * (1 - (t * 0.45 + i * 0.37) % 1), z, { sx: flows, sy: flows, sz: flows }); }
    const line = aside > 0.02 ? 0.001 : 1; place(rods, N, 0, svc.position.y + 0.3, 0, { sx: line, sz: line, sy: Math.max(0.01, api.position.y - svc.position.y - 0.3) }); place(rods, N + 1, 0, api.position.y + 0.7, 0, { sx: line, sz: line, sy: Math.max(0.01, web.position.y - api.position.y - 0.7) });
    rods.instanceMatrix.needsUpdate = drops.instanceMatrix.needsUpdate = true;
  };
  return s;
}

/* a truck, nose towards +x: its cargo box takes the colour of its state, the rest is one shape with painted corners */
const truckParts = () => {
  const at = [], normal = [], colour = [], index = [];
  const add = (geo, x, y, z, paint) => {
    const p = geo.attributes.position, n = geo.attributes.normal, base = at.length / 3, c = new T.Color(paint);
    for (let i = 0; i < p.count; i++) { at.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); normal.push(n.getX(i), n.getY(i), n.getZ(i)); colour.push(c.r, c.g, c.b); }
    for (const i of geo.index.array) index.push(i + base);
  };
  add(new T.BoxGeometry(0.15, 0.17, 0.21), 0.19, 0.135, 0, '#f4f6fb'); add(new T.BoxGeometry(0.012, 0.075, 0.17), 0.268, 0.165, 0, '#1b2030'); add(new T.BoxGeometry(0.07, 0.06, 0.214), 0.215, 0.168, 0, '#1b2030');
  add(new T.BoxGeometry(0.5, 0.035, 0.15), 0, 0.05, 0, '#2a2f3b'); for (const z of [-0.07, 0.07]) add(new T.BoxGeometry(0.012, 0.025, 0.035), 0.268, 0.085, z, '#ffc95c');
  for (const x of [-0.18, -0.09, 0.18]) add(new T.CylinderGeometry(0.04, 0.04, 0.225, 10).rotateX(Math.PI / 2), x, 0.04, 0, '#15171d');
  const cab = new T.BufferGeometry(); cab.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); cab.setAttribute('normal', new T.BufferAttribute(new Float32Array(normal), 3)); cab.setAttribute('color', new T.BufferAttribute(new Float32Array(colour), 3)); cab.setIndex(index);
  return { cargo: box(0.35, 0.22, 0.22, 0.018).clone().translate(-0.075, 0.068, 0), cab };
};

/* 4. the fleet: a small town with a few dozen of the vehicles, so the streets stay readable */
/* things for the town: one mesh each, made of painted parts. b: a block on its foot, rod: an upright cylinder */
const join = list => { const at = [], normal = [], colour = []; for (const [geo, paint] of list) { const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, c = new T.Color(paint); for (let i = 0; i < p.count; i++) { at.push(p.getX(i), p.getY(i), p.getZ(i)); normal.push(n.getX(i), n.getY(i), n.getZ(i)); colour.push(c.r, c.g, c.b); } } const g = new T.BufferGeometry(); for (const [k, v] of [['position', at], ['normal', normal], ['color', colour]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(v), 3)); return g; };
const b_ = (w, h, d, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y + h / 2, z), rod = (r1, r2, h, x = 0, y = 0, z = 0, n = 12) => new T.CylinderGeometry(r1, r2, h, n).translate(x, y + h / 2, z), tent = (w, h, x = 0, y = 0, z = 0) => { const g = new T.CylinderGeometry(0.02, w * 0.7071, h, 4).rotateY(Math.PI / 4).translate(x, y + h / 2, z).toNonIndexed(); g.computeVertexNormals(); return g; };
const WHITE = '#ffffff', CORAL = '#ff7466', COBALT = '#3f4dff', MINT = '#35d6a4', STEEL = '#aab6cc', DARK = '#2a3147', KRAFT = '#d9a066';
const treeParts = () => {
  const ball = (r, x, y, z) => new T.RoundedBoxGeometry(2, 2, 2, phone ? 2 : 3, 1).scale(r, r * 0.92, r).translate(x, y, z), cone = (r, h, y) => new T.CylinderGeometry(0.02, r, h, 9).translate(0, y, 0);
  return [join([[rod(0.052, 0.07, 0.42), '#8a5a3a'], [ball(0.3, 0, 0.66, 0), '#3fae5a'], [ball(0.2, 0.2, 0.52, 0.08), '#2f9a4c'], [ball(0.21, -0.17, 0.56, -0.1), '#54c06a'], [ball(0.17, 0.02, 0.9, 0.03), '#63cc78']]), join([[rod(0.045, 0.06, 0.25), '#7a4c30'], [cone(0.34, 0.46, 0.42), '#1f7f49'], [cone(0.27, 0.42, 0.68), '#279055'], [cone(0.19, 0.4, 0.94), '#34a364']])];
};
const townParts = () => ({
  depot: join([[b_(2.7, 0.8, 1.5, 0, 0, -0.55), WHITE], [b_(2.8, 0.1, 1.6, 0, 0.8, -0.55), CORAL], [b_(2.7, 0.1, 0.24, 0, 0, 0.32), STEEL], ...[-0.99, -0.33, 0.33, 0.99].flatMap(x => [[b_(0.48, 0.5, 0.04, x, 0.1, 0.21), COBALT], [b_(0.48, 0.02, 0.05, x, 0.26, 0.215), WHITE], [b_(0.48, 0.02, 0.05, x, 0.42, 0.215), WHITE]]), [b_(2.7, 0.04, 0.3, 0, 0.66, 0.34), CORAL], [b_(0.3, 0.14, 0.3, -1, 0.9, -1), STEEL], [b_(0.3, 0.14, 0.3, 1, 0.9, -1), STEEL],
    ...[[-1.15, 0, 0.8, 0.3], [-0.82, 0, 0.9, 0.24], [-1.1, 0.3, 0.8, 0.22], [1.1, 0, 0.85, 0.34], [1.12, 0.34, 0.83, 0.22], [0.74, 0, 0.95, 0.22]].flatMap(([x, y, z, k]) => [[b_(k, k, k, x, y, z), KRAFT], [b_(k + 0.01, k + 0.008, 0.05, x, y, z), WHITE]])]),
  station: join([[b_(2.1, 0.1, 1.15, 0, 0.95, 0.35), WHITE], [b_(2.16, 0.05, 1.21, 0, 0.97, 0.35), MINT], [rod(0.05, 0.05, 0.95, -0.85, 0, 0.35), STEEL], [rod(0.05, 0.05, 0.95, 0.85, 0, 0.35), STEEL], ...[-0.5, 0, 0.5].flatMap(x => [[b_(0.2, 0.46, 0.14, x, 0, 0.35), WHITE], [b_(0.13, 0.14, 0.02, x, 0.26, 0.43), MINT], [b_(0.24, 0.04, 0.24, x, 0, 0.35), DARK]]), [b_(1.5, 0.55, 0.7, 0.3, 0, -0.95), WHITE], [b_(1.6, 0.07, 0.8, 0.3, 0.55, -0.95), MINT], [b_(1.2, 0.26, 0.03, 0.3, 0.14, -0.59), '#7f95d8'], ...[-1, -0.33, 0.33, 1].map(x => [b_(0.03, 0.006, 0.5, x, 0, 1.15), WHITE])]),
  fair: join([[b_(1.5, 0.07, 0.8, 0, 0, -0.35), STEEL], ...[-0.24, 0.24].flatMap(z => [-1, 1].map(k => [new T.CylinderGeometry(0.035, 0.05, 1.5, 8).rotateZ(k * 0.4).translate(k * 0.29, 0.72, z - 0.35), WHITE])), ...[[-0.95, 1, COBALT], [0.9, 1.02, CORAL]].flatMap(([x, z, c]) => [[rod(0.03, 0.03, 0.3, x, 0, z), STEEL], [b_(0.5, 0.26, 0.5, x, 0, z), WHITE], [tent(0.66, 0.3, x, 0.26, z), c]])]),
  wheel: join([...[-0.13, 0.13].flatMap(z => [...Array.from({ length: 24 }, (_, i) => [new T.BoxGeometry(0.3, 0.045, 0.03).translate(0, 1.1, z).rotateZ(i * Math.PI / 12), i % 2 ? CORAL : WHITE]), ...[0, 1, 2, 3].map(i => [new T.BoxGeometry(2.2, 0.028, 0.02).translate(0, 0, z).rotateZ(i * Math.PI / 4), STEEL])]), [new T.CylinderGeometry(0.11, 0.11, 0.5, 14).rotateX(Math.PI / 2), COBALT]]),
  mill: join([[rod(0.05, 0.1, 3), '#aebbe0'], [b_(0.17, 0.16, 0.34, 0, 2.94, 0.05), '#aebbe0']]), blades: join([0, 1, 2].map(i => [new T.BoxGeometry(0.11, 1.15, 0.025).translate(0.02, 0.62, 0).rotateZ(i * Math.PI * 2 / 3), '#93a3dc']).concat([[new T.CylinderGeometry(0.075, 0.075, 0.12, 12).rotateX(Math.PI / 2), CORAL]])),
  boat: join([[box(0.7, 0.14, 0.26, 0.06).clone(), CORAL], [b_(0.5, 0.03, 0.18, 0, 0.13), WHITE], [rod(0.012, 0.014, 0.8, 0.04, 0.14), DARK], [new T.CylinderGeometry(0.01, 0.34, 0.62, 3).scale(1, 1, 0.05).translate(-0.12, 0.56, 0), WHITE]]),
  post: join([[rod(0.018, 0.026, 0.86), '#5b678c'], [b_(0.2, 0.025, 0.03, 0.08, 0.84), '#5b678c']]), cone: join([[b_(0.24, 0.03, 0.24), CORAL], [rod(0.025, 0.095, 0.3, 0, 0.03), CORAL], [rod(0.055, 0.073, 0.08, 0, 0.13), WHITE]]), parcel: join([[b_(0.3, 0.26, 0.3), KRAFT], [b_(0.306, 0.264, 0.06), WHITE]]),
  court: join([-1, 1].flatMap(k => [[rod(0.03, 0.03, 0.62, k * 1.28), DARK], [b_(0.03, 0.26, 0.4, k * 1.2, 0.56), WHITE], [rod(0.09, 0.09, 0.02, k * 1.08, 0.6), CORAL]])),
  fountain: join([[rod(0.55, 0.6, 0.14, 0, 0, 0, 24), WHITE], [rod(0.48, 0.48, 0.02, 0, 0.13, 0, 24), '#5cc4ff'], [rod(0.07, 0.1, 0.34, 0, 0.1), WHITE], [rod(0.2, 0.1, 0.06, 0, 0.42, 0, 18), WHITE], [rod(0.17, 0.17, 0.012, 0, 0.475, 0, 18), '#5cc4ff']]),
});
function city() {
  const me_ = () => trip.night ? 'Race car' : 'Truck 118', s = newSet(), g = s.group, N = 14, SIDE = 4, CELL = 6.5, PAD = 4.4, HALF = SIDE * CELL / 2, UP = 0.45, RIM = 3, SIZE = 1.7, ROAD = 0, K = 1.35, LANE = 0.42; // SIDE: blocks along one side, CELL: a block with its street, UP: the island stands above the floor, RIM: the green shore, SIZE: the other vehicles, ROAD: his street, K: the places are that much bigger than they were made, LANE: they keep to the right by so much
  const row = i => (i % SIDE) * CELL - HALF + CELL / 2, line = i => Math.floor(i / SIDE) * CELL - HALF + CELL / 2, PLACES = { 1: 'depot', 3: 'fair', 5: 'park', 6: 'lake', 9: 'court', 11: 'station', 14: 'park' }; // the other blocks have houses
  const painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), dusk = { value: 0 }; // everything with its own colours goes a little blue by night
  s.land = [HALF + RIM, HALF + RIM]; put(g, box((HALF + RIM) * 2, UP, (HALF + RIM) * 2, 0.2), mat('plate')); put(g, box(HALF * 2 + 2.1, 0.02, HALF * 2 + 2.1, 0.01), mat('line'), 0, UP, 0); // grass, and the streets on it
  const flat = new T.MeshStandardMaterial({ roughness: 0.6 }), marks = [], thin = box(1, 0.012, 1, 0.004);
  for (let r = 0; r <= SIDE; r++) for (let q = 0; q < SIDE; q++) for (let e = 0; e < 3; e++) { const u = q * CELL - HALF + 2 + e * 1.25, v = r * CELL - HALF; marks.push([u, v, 0.5, 0.055], [v, u, 0.055, 0.5]); }
  for (let i = 1; i < SIDE; i++) for (const k of [-1.25, 1.25]) for (let e = -2; e < 3; e++) marks.push([i * CELL - HALF + k, ROAD + e * 0.38, 0.36, 0.17]); // zebra crossings, on his street only
  const dash = many(g, thin, marks.length, flat); dash.castShadow = false; marks.forEach(([x, z, w, d], i) => place(dash, i, x, UP + 0.018, z, { sx: w, sz: d }));
  const pads = many(g, box(PAD, 0.08, PAD, 0.03), SIDE ** 2, mat('plate')); for (let i = 0; i < SIDE ** 2; i++) place(pads, i, row(i), UP, line(i));
  /* two houses to a block, across from each other, and lawn and trees on the other two corners: high at the back, small ones with a roof in front */
  const lots = [], groves = [], TINT = ['#ff7a6b', '#ff9d91'];
  for (let c = 0; c < SIDE ** 2; c++) { if (PLACES[c]) continue; const top_ = [[3.1, 1.7], [1.9, 0.7], [0.75, 0.6], [0.7, 0.55]][Math.floor(c / SIDE)], m = c % 2 ? 1 : -1; for (const q of c % 2 ? [0] : [0, 1]) lots.push({ x: row(c) + (q ? 1 : -1) * m * 1.02, z: line(c) + (q ? 0.98 : -0.98), w: 1.5 + rnd() * 0.35, d: 1.45 + rnd() * 0.3, h: top_[q] * (0.9 + rnd() * 0.25), at: rnd() * 0.5, paint: 'block', hop: 0, c, tint: TINT[(c + q) % 2] }); groves.push([row(c) + m * 1.15, line(c) - 1.1, c]); }
  const wall = new T.MeshStandardMaterial({ roughness: 0.5 }); wall.onBeforeCompile = sh => { // windows, whole ones only; by night some are lit
    sh.uniforms.dusk = dusk; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vUp, vBig; varying float vSeed;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBig = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vAt = position * vBig; vUp = normal; vSeed = float(gl_InstanceID);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dusk; varying vec3 vAt, vUp, vBig; varying float vSeed;').replace('#include <color_fragment>', `#include <color_fragment>
      float wide_ = abs(vUp.x) > .5 ? vBig.z : vBig.x; vec2 w_ = vec2((abs(vUp.x) > .5 ? vAt.z : vAt.x) / .23 + .5, (vAt.y - .1) / .27), f_ = abs(fract(w_) - .5), a_ = max(fwidth(w_), vec2(.001)), i_ = floor(w_), s_ = 1. - smoothstep(vec2(.27, .3) - a_, vec2(.27, .3) + a_, f_);
      float win_ = s_.x * s_.y * (1. - step(.6, abs(vUp.y))) * step(0., w_.y) * step((i_.y + 1.) * .27 + .1, vBig.y) * step(abs(i_.x * .23) + .1, wide_ * .5) * (1. - smoothstep(.35, .8, max(a_.x, a_.y))), lit_ = step(.52, fract(sin(dot(i_ + vSeed + floor(vUp.xz + .5) * 3., vec2(12.9898, 78.233))) * 43758.5453));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.3, .42, .8), vec3(.03, .05, .13), dusk), win_ * .85);`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += win_ * lit_ * dusk * vec3(1., .66, .42) * .85;'); };
  const homes = s.homes = many(g, box(1, 1, 1, 0.05), lots.length, wall), low = lots.filter(b => b.h < 0.95), high = lots.filter(b => b.h >= 0.95), roofs = many(g, tent(1, 1), low.length, new T.MeshStandardMaterial({ roughness: 0.6 })), vents = many(g, box(0.34, 0.14, 0.28, 0.03), high.length, mat('line'));
  /* the places */
  const parts = townParts(), props = [], thing = (key, x, z, y = 0.08, at = 0.2, big_ = K) => { const o = new T.Group(), m = new T.Mesh(parts[key], painted); m.castShadow = m.receiveShadow = true; o.add(m); o.position.set(x, UP + y, z); o.userData.at = at; o.userData.k = big_; g.add(o); props.push(o); return o; }, spot = key => { const i = +Object.keys(PLACES).find(i => PLACES[i] === key); return [row(i), line(i)]; };
  const more = (o, key, x, y, z) => { const m = new T.Mesh(parts[key], painted); m.position.set(x, y, z); m.castShadow = true; o.add(m); return m; };
  thing('depot', ...spot('depot')); thing('station', ...spot('station')); const fair = thing('fair', ...spot('fair')), wheel = more(fair, 'wheel', 0, 1.42, -0.35), court = thing('court', ...spot('court'));
  const cabins = many(fair, box(0.24, 0.24, 0.22, 0.05).clone().translate(0, -0.2, 0), 8); for (let i = 0; i < 8; i++) cabins.setColorAt(i, tint.set([CORAL, COBALT, MINT, WHITE][i % 4]));
  const MILLS = [-7, 6.2], mills = MILLS.map((x, i) => { const o = thing('mill', x, -HALF - 2, 0, 0.1 * i); return more(o, 'blades', 0, 3.02, 0.29); });
  const [px, pz] = spot('lake'), lake = new T.MeshStandardMaterial({ roughness: 0.12 }); put(g, box(3.9, 0.03, 3.6, 0.01), mat('block'), px, UP + 0.07, pz); put(g, box(3.64, 0.05, 3.34, 0.02), lake, px, UP + 0.07, pz); const boat = thing('boat', px, pz, 0.1);
  const [cx, cz] = spot('court'), lawn = decal(g, 2.7 * K, 1.7 * K, UP + 0.085, (c, w, h) => { const l = w * 0.012; c.fillStyle = '#ff8a7d'; c.fillRect(0, 0, w, h); c.fillStyle = '#6573ff'; c.fillRect(w * 0.06, h * 0.09, w * 0.88, h * 0.82); c.strokeStyle = '#ffffff'; c.lineWidth = l; c.strokeRect(w * 0.06, h * 0.09, w * 0.88, h * 0.82); c.beginPath(); c.moveTo(w / 2, h * 0.09); c.lineTo(w / 2, h * 0.91); c.moveTo(w * 0.6, h / 2); c.arc(w / 2, h / 2, w * 0.1, 0, 7); for (const k of [0, 1]) { c.moveTo(w * (k ? 0.94 : 0.06), h * 0.2); c.arc(w * (k ? 0.94 : 0.06), h / 2, h * 0.3, -Math.PI / 2, Math.PI / 2, !!k); } c.stroke(); }); lawn.position.x = cx; lawn.position.z = cz; lawn.receiveShadow = true;
  const roofText = (key, z, y, w, words) => { const [x, z0] = spot(key), m = decal(g, w * K, w * K * 0.28, UP + 0.08 + (y - 0.08) * K, (c, W_, H_) => { c.fillStyle = WHITE; c.font = `700 ${H_ * 0.8}px "IBM Plex Mono", monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(words, W_ / 2, H_ * 0.54); }); m.position.x = x; m.position.z = z0 + z * K; return m; }, signs = [roofText('depot', -0.45, 0.99, 1.9, 'DEPOT')];
  const parks = Object.keys(PLACES).filter(i => PLACES[i] === 'park').map(Number); for (const i of parks) thing('fountain', row(i), line(i), 0.08);
  /* a street lamp to every block, by night only: each one lights the ground under it */
  const lamps = Array.from({ length: SIDE ** 2 }, (_, c) => { const k = c % 2 ? 1 : -1; return [row(c) + k * 2.05, line(c) + 2.05, k]; }), posts = many(g, parts.post, lamps.length, painted), bulbs = many(g, box(0.13, 0.035, 0.09, 0.015), lamps.length, new T.MeshBasicMaterial()); bulbs.castShadow = false;
  const pool = document.createElement('canvas'); pool.width = pool.height = 64; { const c = pool.getContext('2d'), r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,214,170,.75)'); r.addColorStop(0.45, 'rgba(255,190,130,.26)'); r.addColorStop(1, 'rgba(255,180,120,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); }
  const pools = many(g, new T.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), lamps.length, new T.MeshBasicMaterial({ map: new T.CanvasTexture(pool), transparent: true, depthWrite: false, blending: 2 })); pools.castShadow = pools.receiveShadow = false;
  lamps.forEach(([x, z, k], i) => { place(posts, i, x, UP + 0.08, z, { ry: k > 0 ? 0 : Math.PI }); place(bulbs, i, x + k * 0.15, UP + 0.9, z); place(pools, i, x + k * 0.2, UP + 0.1, z); });
  painters.push(() => { const dark = html.dataset.theme === 'dark'; dusk.value = +dark; painted.color.set(dark ? '#8d9cc8' : '#ffffff'); lake.color.set(dark ? '#1f6fb8' : '#5cc4ff'); flat.color.set(dark ? '#8f9bc0' : '#ffffff'); bulbs.material.color.set(dark ? '#ffe3c2' : '#ffffff'); posts.visible = bulbs.visible = pools.visible = dark; lawn.material.color.set(dark ? '#6d78a8' : '#ffffff'); signs.forEach(m => m.material.color.set(dark ? '#c3cdf5' : '#ffffff')); roofs.material.color.set(dark ? '#8d9cc8' : '#ffffff'); cabins.material.color.set(dark ? '#c3cdf5' : '#ffffff'); });
  /* what stops a wheel: the houses and the places, as boxes */
  const [dx_, dz_] = spot('depot'), [sx_, sz_] = spot('station'), [fx_, fz_] = spot('fair'), walls = [...lots, ...[[dx_, dz_, 0, -0.45, 2.8, 1.8, 0.9], [sx_, sz_, 0.3, -0.95, 1.6, 0.8, 0.62], [sx_, sz_, 0, 0.35, 1.9, 0.3, 1.05], [fx_, fz_, 0, -0.35, 1.5, 0.8, 0.07], [px, pz, 0, 0, 2.8, 2.6, 0.04], ...parks.map(i => [row(i), line(i), 0, 0, 1.1, 1.1, 0.14])].map(([x, z, dx, dz, w, d, h]) => ({ x: x + dx * K, z: z + dz * K, w: w * K, d: d * K, h: h * K }))];
  s.ground = (x, z) => { if (Math.max(Math.abs(x), Math.abs(z)) > HALF + RIM) return 0; const u = ((x + HALF) % CELL + CELL) % CELL - CELL / 2, v = ((z + HALF) % CELL + CELL) % CELL - CELL / 2, on = Math.abs(u) < PAD / 2 && Math.abs(v) < PAD / 2 && Math.max(Math.abs(x), Math.abs(z)) < HALF; if (!on) return UP + 0.02; const b = walls.find(b => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2); return UP + 0.08 + (b ? b.h : 0); };
  /* the traffic */
  const truck = truckParts(), cars = many(g, truck.cargo, N), cabs = many(g, truck.cab, N, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  const park = (i, x, z, ry, size) => { const o = { ry, sx: size, sy: size, sz: size }; place(cars, i, x, UP + 0.02, z, o); place(cabs, i, x, UP + 0.02, z, o); };
  const fleet = Array.from({ length: N }, (_, i) => {
    const kind = i === 0 ? 'amber' : rnd() < 0.72 ? 'accent' : rnd() < 0.3 ? 'amber' : 'line', dir = rnd() < 0.5 ? 1 : -1;
    return { kind, dir, along: rnd() < 0.5, road: Math.floor(rnd() * (SIDE + 1)) * CELL - HALF, at: 0, speed: kind === 'accent' ? 0.7 + rnd() * 0.9 : 0, side: dir * (kind === 'accent' ? LANE : 0.79), ox: 0, oz: 0, x: 0, z: 0 };
  });
  for (const c of fleet) if (c.along && c.road === ROAD) c.road = CELL * (rnd() < 0.5 ? -1 : 1); // the street he takes is free
  const lanes = new Map(); // one lane, one speed and even gaps, so no truck drives through the one in front; parked ones keep off the crossings
  for (const c of fleet) { if (c === fleet[0]) continue; const id = [c.along, c.road, c.dir, c.kind === 'accent'].join(); if (!lanes.has(id)) lanes.set(id, []); lanes.get(id).push(c); }
  for (const lane of lanes.values()) lane.forEach((c, j) => { if (c.speed) { c.speed = lane[0].speed; c.at = (j + rnd() * 0.45) * HALF * 2 / lane.length; } else { const slot = (j * 3 + 2) % (SIDE * 2); c.at = Math.floor(slot / 2) * CELL + CELL * (slot % 2 ? 0.62 : 0.38); } });
  painters.push(() => { fleet.forEach((c, i) => cars.setColorAt(i, C[c.kind])); lots.forEach((b, i) => homes.setColorAt(i, C[b.paint])); low.forEach((b, i) => roofs.setColorAt(i, tint.set(b.tint))); for (const m of [cars, homes, roofs]) m.instanceColor.needsUpdate = true; });
  const says = { accent: 'moving', amber: 'idle, ignition on', line: 'parked' }, first = 'Truck 118: idle 4 min, ignition on'; fleet.forEach((c, i) => { c.userData = { says: i ? `Truck ${i < 118 ? i : i + 1}: ${says[c.kind]}` : first }; });
  /* cones and parcels on the road: he drives through them, the mouse can throw them, and they come back */
  const loose = still ? [] : [['cone', -4.4, -0.75], ['cone', 3.7, -0.8], ['parcel', 0.7, -0.85], ['parcel', 1.05, -0.7], ['parcel', 0.88, -0.78, 0.26]].map(([key, x, z, y = 0]) => put(g, parts[key], painted, x, UP + 0.02 + y, z)), play = loose.length ? toys(loose, (x, z) => s.ground(x, z)) : null; if (play) { s.grab = play.grab; s.drop = play.drop; s.hop = play.hop; }
  let who = fleet[0], told = first; const tagged = label(s, first, () => tmp.set(who.x, UP + (who === fleet[0] ? 3.75 * big() + 0.3 : 1.35), who.z), { key: true }), pole = put(g, new T.CylinderGeometry(0.02, 0.02, 0.6, 6), mat('amber'));
  s.pick = r => { // a loose thing under the pointer, else the vehicle nearest to it on the ground
    const toy = loose.length && ray.intersectObjects(loose, false)[0]?.object; if (toy) return toy; const { origin: o, direction: v } = r, k = (UP - o.y) / v.y; if (!(k > 0)) return null;
    const x = o.x + v.x * k - g.position.x, z = o.z + v.z * k; if (Math.hypot(me.x - x, me.z - z) < 1.1) return fleet[0]; /* the one to drive is easy to hit */ let best = null, d = 1;
    for (const c of fleet) { const q = Math.hypot(c.x - x, c.z - z); if (q < d) { d = q; best = c; } }
    return best;
  };
  /* where the trees stand: on the lawns, in the parks, by the lake, and in loose groups along the shore */
  const wood = []; for (const [x, z, c] of groves) for (const [dx, dz, k] of [[0, 0, 1.35]]) wood.push({ x: x + dx * (c % 2 ? -1 : 1), z: z + dz, y: 0.08, s: k, at: 0.2 });
  for (const i of parks) for (const [x, z] of [[-1.5, -1.5], [1.5, -1.45], [1.55, 1.5]]) wood.push({ x: row(i) + x, z: line(i) + z, y: 0.08, s: 1.3 + rnd() * 0.4, at: 0.1 });
  for (const [x, z] of [[-1.85, -1.8], [1.9, 1.75]]) wood.push({ x: px + x, z: pz + z, y: 0.08, s: 1.1, at: 0.2 });
  for (let e = 0; e < 4; e++) for (const u of [-0.94, -0.36, 0.26]) for (const n of u === -0.36 ? [0, 1] : [0]) { const a = u * (HALF + 1.6) + n * 0.85 + e * 0.5, v = HALF + 1.9 + (n ? 0.6 : 0), w = { x: e < 2 ? a : (e === 2 ? v : -v), z: e < 2 ? (e ? v : -v) : a, y: 0, s: n ? 1.2 : 1.7, at: 0.1 + n * 0.1 }; if (e || !MILLS.some(x => Math.abs(x - w.x) < 0.9)) wood.push(w); }
  const kinds_ = treeParts().map((geo, k) => { const list = wood.filter((w, i) => (i * 5 % 7 < 3) === !!k); return { list, mesh: many(g, geo, list.length, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })) }; }); painters.push(() => { for (const k of kinds_) k.mesh.material.color.set(html.dataset.theme === 'dark' ? '#9fc9c0' : '#ffffff'); });
  /* he drives across the town with the scroll; with the wheel taken it is the reader who drives: arrows or WASD, the camera behind him. Houses stop him and hop, other vehicles are pushed aside and drift back. Once driven, it stays where it was parked */
  s.keyTruck = fleet[0]; const across = p => mix(-8, 6.4, ease(p)), me = { x: across(0), z: ROAD + LANE, turn: 0, v: 0 }, keys = new Set(); let ride = 0, driving = false, mine = false, lean = 0, off = 0; const big = () => mix(0.52, 0.38, ease(ride)); // big: his size; a little larger while the whole town is in view. off: how far the camera has turned to get behind him
  s.drive = on => { driving = s.racing = on; keys.clear(); if (on) mine = true; }; // racing: he puts the helmet on
  s.enter = p => { mine = false; me.x = across(p); me.z = ROAD + LANE; me.turn = me.v = off = 0; };
  s.act = { goal: () => 0, node: () => ({ x: me.x, y: UP + 0.02 + (trip.night ? 0.75 : 0.92) * big(), z: me.z, size: big() / 0.74, sit: 1, car: 1, way: lean, face: me.turn + Math.PI / 2 }) };
  s.key = (code, down) => { const k = { ArrowUp: 'go', KeyW: 'go', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }[code]; if (k) keys[down ? 'add' : 'delete'](k); return !!k; };
  let bumped = false; const steer = dt => {
    const push = keys.has('go') - keys.has('back'), wheel = keys.has('left') - keys.has('right'), most = HALF + 0.7;
    me.v = driving ? mix(me.v, push > 0 ? (wheel ? 2.9 : trip.night ? 6 : 4.8) : push * 2.2, 1 - Math.exp(-(wheel && me.v > 2.9 ? 5 : push ? 1.6 : 2.4) * dt)) : 0; me.turn += wheel * clamp(Math.abs(me.v) / 1.1) * Math.sign(me.v) * 2.9 * dt; // he slows down for a bend
    const straight = wrap(Math.round(me.turn / (Math.PI / 2)) * Math.PI / 2 - me.turn); if (!wheel && Math.abs(me.v) > 0.4 && Math.abs(straight) < 0.6) { // with the wheel let go it lines up with the street, and finds the middle of it
      me.turn += straight * (1 - Math.exp(-4 * dt)); const k = Math.abs(Math.cos(me.turn)) > 0.7 ? 'z' : 'x', mid = clamp(Math.round((me[k] + HALF) / CELL), 0, SIDE) * CELL - HALF, d = mid - me[k]; if (Math.abs(d) < (bumped ? 2.6 : 1.9)) me[k] += clamp(d * 2.2, -1.6, 1.6) * clamp(Math.abs(me.v) / 1.5) * dt;
    }
    me.x = clamp(me.x + Math.cos(me.turn) * me.v * dt, -most, most); me.z = clamp(me.z - Math.sin(me.turn) * me.v * dt, -most, most);
    bumped = false; for (const b of walls) for (const k of trip.night ? [0.9, 0, -0.78] : [0.45, -0.45]) { // nose and tail, out of a house by the nearest wall
      const dx = me.x + Math.cos(me.turn) * k - b.x, dz = me.z - Math.sin(me.turn) * k - b.z, ix = b.w / 2 + 0.36 - Math.abs(dx), iz = b.d / 2 + 0.36 - Math.abs(dz); if (ix <= 0 || iz <= 0) continue;
      if (ix < iz) me.x += Math.sign(dx) * ix; else me.z += Math.sign(dz) * iz; bumped = true; const full = Math.abs(ix < iz ? Math.cos(me.turn) : Math.sin(me.turn)); if (full > 0.6 && Math.abs(me.v) > 1.5) b.hop = 1; me.v *= 1 - Math.min(1, 7 * full * full * dt); // along a wall he slides on
    }
    play?.nudge(me.x + Math.cos(me.turn) * (trip.night ? 0.9 : 0.45) * Math.sign(me.v), me.z - Math.sin(me.turn) * (trip.night ? 0.9 : 0.45) * Math.sign(me.v), Math.cos(me.turn) * me.v, -Math.sin(me.turn) * me.v, UP + 0.2);
  };
  const shove = () => { for (const c of fleet) { if (c === fleet[0]) continue; const dx = c.x - me.x, dz = c.z - me.z, d = Math.hypot(dx, dz); if (d < 1.6) { const f = (1.6 - d) / (d || 1) * 0.5; c.ox += dx * f; c.oz += dz * f; } } };
  let road = 0, was = 0, parked = 0; const from = p => mix(-42, 22, p); // road: the vehicles' own clock
  s.view = p => { const r = ease(ride), e = ease(p), f = tall ? 0.75 : Math.max(parked * 0.3, 0.3 * e); return { x: mix(mix(0, me.x, f), me.x + Math.cos(me.turn) * 0.8, r), y: 0.4, z: mix(mix(0, me.z, f), me.z - Math.sin(me.turn) * 0.8, r), az: from(p) + off * 180 / Math.PI, el: mix(mix(46, 36, p), 38, r), w: mix(tall ? mix(32, 14, e) : mix(34, 25, e), tall ? 7.5 : 9.5, r), h: mix(mix(20, tall ? 12 : 15, e), 6.2, r) }; };
  s.update = ({ p, a, t, dt }) => {
    ride = damp(ride, +driving, 3.5, dt); s.veil = tall ? 0 : Math.max(ride, clamp(p * 2.2 - 0.3)) * clamp(a * 2 - 1); parked = damp(parked, +mine, 2, dt); const turned = me.turn; if (driving) steer(dt); else if (mine) me.v = 0; else if (still) me.x = across(p); else { me.v = damp(me.v, clamp((across(p) - me.x) * 5, -6, 6), 5, dt); me.x += me.v * dt; } shove(); lean = damp(lean, clamp((turned - me.turn) / Math.max(dt, 0.001) * 0.5, -1, 1), 6, dt);
    off = driving ? off + wrap(Math.atan2(-Math.cos(me.turn), Math.sin(me.turn)) - from(p) * Math.PI / 180 - off) * (1 - Math.exp(-2.4 * dt)) : damp(wrap(off), 0, 2.4, dt);
    road += t - was; was = t; play?.move(dt); const rise = (at, k = 2) => Math.max(0.001, ease(clamp((a - at) * k)));
    const tops_ = b => Math.max(0.01, b.h * rise(b.at) * (1 + 0.4 * Math.sin((b.hop = damp(b.hop, 0, 4, dt)) * Math.PI * 3) * b.hop) * (s.step > 1 ? 1 + 0.45 * Math.sin(t * 3.2 - (b.c % SIDE) * 0.8 - Math.floor(b.c / SIDE) * 0.5) : 1)); // they grow on arrival, and dance to the easter egg
    lots.forEach((b, i) => { b.y = tops_(b); place(homes, i, b.x, UP + 0.08, b.z, { sx: b.w, sy: b.y, sz: b.d }); }); low.forEach((b, i) => { const k = rise(b.at); place(roofs, i, b.x, UP + 0.075 + b.y, b.z, { sx: (b.w + 0.14) * k, sy: 0.5 * k, sz: (b.d + 0.14) * k }); }); high.forEach((b, i) => { const k = rise(b.at); place(vents, i, b.x + b.w * 0.14, UP + 0.07 + b.y, b.z - b.d * 0.12, { sx: k, sy: k, sz: k }); });
    for (const o of props) o.scale.setScalar(rise(o.userData.at) * o.userData.k); const T_ = still ? 1.2 : t;
    wheel.rotation.z = T_ * 0.25; for (let i = 0; i < 8; i++) { const q = T_ * 0.25 + i * Math.PI / 4; place(cabins, i, Math.cos(q) * 1.1, 1.42 + Math.sin(q) * 1.1, -0.35); } cabins.instanceMatrix.needsUpdate = true; mills.forEach((m, i) => { m.rotation.z = -T_ * (0.9 + i * 0.13) - i; });
    boat.position.set(px + Math.cos(T_ * 0.2) * 0.62, UP + 0.12 + Math.sin(T_ * 1.6) * 0.012, pz + Math.sin(T_ * 0.2) * 0.62); boat.rotation.set(Math.sin(T_ * 1.3) * 0.06, -T_ * 0.2 - Math.PI / 2, 0); signs.forEach(m => { m.visible = a > 0.8; });
    for (const { list, mesh } of kinds_) { list.forEach((w, i) => { const k = rise(w.at) * w.s, close = Math.abs(me.v) > 0.8 && Math.hypot(w.x - me.x, w.z - me.z) < 0.95 ? 0.13 * Math.sin(t * 24) : 0; place(mesh, i, w.x, UP + w.y, w.z, { rx: close, ry: i * 1.7, rz: (still ? 0 : Math.sin(t * 1.3 + w.x + w.z * 0.7) * 0.03) + close, sx: k, sy: k, sz: k }); }); mesh.instanceMatrix.needsUpdate = true; } // they shake when he brushes past
    fleet.forEach((c, i) => {
      if (!i) { c.x = me.x; c.z = me.z; const own = trip.night ? car : lorry, other = trip.night ? lorry : car; other.g.visible = false; own.call(); if (own.g.parent !== g) g.add(own.g); own.g.visible = own.here; if (own.here) own.put(me.x, UP + 0.02, me.z, me.turn + Math.PI / 2, big(), t, dt); park(0, me.x, me.z, me.turn, own.here ? 0.001 : 3); return; }
      const d = ((c.at + c.dir * c.speed * road) % (HALF * 2) + HALF * 2) % (HALF * 2) - HALF; c.ox = damp(c.ox, 0, 0.8, dt); c.oz = damp(c.oz, 0, 0.8, dt); c.x = (c.along ? d : c.road - c.side) + c.ox; c.z = (c.along ? c.road + c.side : d) + c.oz;
      park(i, c.x, c.z, (c.along ? (c.dir > 0 ? 0 : Math.PI) : c.dir * -Math.PI / 2) + (c.ox + c.oz) * 1.5, SIZE * Math.max(0.001, ease(clamp((HALF - Math.abs(d)) / 0.6)))); // a street ends at the shore: there they grow and shrink
    });
    who = !driving && fleet.includes(hovered) ? hovered : fleet[0]; const says = who === fleet[0] && (driving || Math.abs(me.v) > 0.3) ? `${me_()}: ${Math.round(Math.abs(me.v) * (trip.night ? 20 : 12))} km/h` : trip.night && who === fleet[0] ? 'Race car: on call' : who.userData.says; if (says !== told) tagged.el.textContent = told = says;
    pole.visible = who !== fleet[0]; pole.position.set(who.x, UP + 0.7, who.z); homes.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = vents.instanceMatrix.needsUpdate = cars.instanceMatrix.needsUpdate = cabs.instanceMatrix.needsUpdate = true;
  };
  return s;
}

/* Shain as his own hero, sculpted in Blender (tools/avatar): one rigged model, 3 high, soles at 0, facing the reader. It arrives after the page; until then pose() does nothing.
   A jacket worn open, white sleeves, heavy sneakers, and a helmet with a dark glass front on which two lights are his eyes. All of it is painted here, from where every point is on the body */
const SIZE = 0.74, SUITS = [{ side: '#171430', trim: '#ffffff', glow: '#5ff0c4', sleeve: '#f6f6fb', lit: 0.45 }, { main: '#262c46', side: '#0c0e18', sleeve: '#4a5273', lit: 1.6 }];
/* the suit goes with the section: its colour by day, and by night the colour of the lines that glow on the black one */
const DYES = [['#3b4bff', '#8d98ff'], ['#ff7a33', '#ffa066'], ['#0e9dbd', '#5fdcf7'], ['#17a05c', '#5fe89c'], ['#ea3f95', '#ff8cc6'], ['#7440ff', '#b39cff'], ['#3b4bff', '#8d98ff']];
const DYE = `uniform vec3 main_, side_, trim_, glow_, sleeve_, mood; uniform float level, change, lit, blink, night; varying vec3 vP; float px, on_, glass_;
float line(float d, float w) { return 1. - smoothstep(w - px * .4, w + px, abs(d)); }
float in_(float d) { return 1. - smoothstep(-px, px, d); }
float seg(vec2 p, vec2 a, vec2 b) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
float slab(vec2 p, vec2 h, float r) { p = abs(p) - h + r; return length(max(p, 0.)) + min(max(p.x, p.y), 0.) - r; }
float code(vec2 q) { vec2 s = q; q.x = abs(q.x); return min(min(seg(q, vec2(.05, .042), vec2(.092, 0.)), seg(q, vec2(.05, -.042), vec2(.092, 0.))), seg(s, vec2(-.017, -.056), vec2(.017, .056))); } // </>
vec3 dye(vec3 p) {
  px = length(fwidth(p)) * .55; on_ = glass_ = 0.; float x = abs(p.x); vec3 c = main_;
#ifdef MASK
  vec2 q = vec2(atan(p.x, p.z) * .47, p.y - 2.4); float g = p.z > -.1 ? slab(q, vec2(.45, .185), .15) : 1.;
  c = mix(c, trim_, max(in_(max(x - .058, 2.62 - p.y + .5 * min(0., p.z))), line(x - .1, .012) * step(2.6, p.y)));
  float jaw = p.y - 2.11 - .07 * smoothstep(.25, -.3, p.z); c = mix(c, side_, in_(jaw)); c = mix(c, trim_, line(jaw - .02, .011) * step(.02, g));
  on_ = step(.3, p.z) * in_(min(slab(vec2(x - .05, p.y - 2.06), vec2(.032, .01), .009), slab(vec2(x, p.y - 2.025), vec2(.05, .01), .009)));
  c = mix(c, side_, in_(g - .02)); on_ = max(on_, line(g - .03, .0065) * (.35 + .65 * night));
  if (g < .012) {
    glass_ = in_(g); vec2 e = vec2(abs(q.x) - .15, q.y - .005); float open_ = max(.13, blink), d = slab(e, vec2(.052, .098 * open_), .046 * min(1., open_ * 1.6));
    d = mix(d, max(d, dot(e, vec2(-.46, .888)) - .04), mood.z); vec2 h = e + vec2(0., .035); d = mix(d, max(abs(length(h) - .07) - .021, -h.y - .004), mood.x); d = mix(d, min(seg(e, vec2(.055, .068), vec2(-.045, 0.)), seg(e, vec2(.055, -.068), vec2(-.045, 0.))) - .02, mood.y); // his eyes: calm, set on something (z), happy (x), hurt (y)
    c = mix(c, vec3(.012, .014, .035) + vec3(.03, .045, .1) * smoothstep(-.1, .2, q.y) + vec3(.05, .06, .1) * smoothstep(.02, .0, abs(q.x * .8 + q.y - .32) - .05), glass_); on_ = mix(on_, max(in_(d), mix(.28, .1, night) * smoothstep(.07, 0., d)), glass_);
  }
#else
  vec2 u = vec2(x - .35, p.y - 1.62); float arm = dot(u, vec2(.523, -.852)), off = dot(u, vec2(.852, .523));
  if (off > -.16 && arm > .0) { // sleeve, knitted cuff, glove
    c = mix(main_, sleeve_, in_(.02 - arm)); c = mix(c, side_, line(arm - .02, .007) * .5); float run = line(p.z - .01, .011) * step(0., off) * step(arm, .47); c = mix(c, main_, run * (1. - night)); on_ = run * night;
    c = mix(c, main_, in_(.505 - arm)); c = mix(c, trim_, max(line(arm - .53, .008), line(arm - .56, .008))); c = mix(c, side_, in_(.592 - arm)); on_ = max(on_, line(arm - .635, .008));
  } else if (p.y < .4) { // sneakers
    c = main_; c = mix(c, sleeve_, max(in_(.25 - p.z + .4 * max(0., p.y - .14)), in_(p.z + .1))); c = mix(c, trim_, line(dot(vec2(p.z - .06, p.y - .19), vec2(.55, .835)), .016) * step(-.05, p.z) * step(p.z, .2)); c = mix(c, side_, in_(.275 - p.y)); c = mix(c, main_, line(p.y - .325, .012));
    c = mix(c, sleeve_, in_(p.y - .1 - .02 * smoothstep(.2, .4, p.z))); float strip = line(p.y - .05, .015); c = mix(c, main_, strip); on_ = strip * night;
  } else if (p.y < .945) { // joggers
    c = mix(side_, sleeve_, .07); float two = max(line(p.z - .03, .009), line(p.z + .015, .009)) * step(.2, x); c = mix(c, main_, two * (1. - night)); on_ = two * night;
  } else {
    float gap = x - mix(mix(.062, .105, smoothstep(1., 1.5, p.y)), .2, smoothstep(1.55, 1.9, p.y));
    if (p.y < 1.052) { c = mix(side_, main_, max(line(p.y - .985, .009), line(p.y - 1.015, .009))); }
    else if (p.z > .03 && gap < .0) { c = side_; on_ = line(code(vec2(p.x, p.y - 1.43) / .92), .0125) ; }
    else {
      if (p.z > .03) { c = mix(c, trim_, line(gap - .014, .012)); c = mix(c, side_, line(seg(vec2(x, p.y), vec2(.185, 1.12), vec2(.235, 1.235)), .011)); vec2 b = vec2(p.x - .205, p.y - 1.5); float hex = max(abs(b.y), abs(b.x) * .866 + abs(b.y) * .5); c = mix(c, trim_, in_(hex - .042)); c = mix(c, main_, line(hex - .027, .005)); }
      else if (p.z < -.05) { vec2 b = vec2(p.x, p.y - 1.43); float hex = max(abs(b.y), x * .866 + abs(b.y) * .5) - .165; c = mix(c, side_, in_(hex)); on_ = max(line(hex - .004, .008), line(code(b / 1.3), .0125)); }
      c = mix(c, side_, in_(1.8 - p.y));
    }
  }
#endif
  return mix(c, glow_, on_);
}
`;
function figure(parent) {
  const me = new T.Group(), rig = new T.Group(), bone = {}, skins = {}, face = [], hood = [], night = { hair: '#2a2529', dark: '#2c2e37' }, rest = {}, near = {}, /* where a bone is on the body, and from its parent */ Q = () => dummy.quaternion.clone().identity(), qa = Q(), qb = Q(), qc = Q(), S = V(0, 0, 0), E = V(0, 0, 0), D = V(0, 0, 0), P = V(0, 0, 0), eu = dummy.rotation.clone(), level = { value: 9 }, change = { value: 0 }; let lids = null, hipY = 0, grown = 0, masked = 1; parent.add(me); me.add(rig);
  const [day_, dark_] = SUITS.map(q => Object.fromEntries(Object.entries(q).map(([k, c]) => [k, k === 'lit' ? c : new T.Color(c)]))), hues = DYES.map(q => q.map(c => new T.Color(c))), hue = [new T.Color(), new T.Color()], tint_ = new T.Color(), paint = { ...Object.fromEntries(['main_', 'side_', 'trim_', 'glow_', 'sleeve_'].map(k => [k, { value: new T.Color() }])), lit: { value: 0 }, night: { value: 0 }, mood: { value: V(0, 0, 0) }, blink: { value: 1 } };
  const suit_ = (k, i, n, way) => { // k: 0 the day suit, 1 the night suit; way: how far from section i to section n
    hue.forEach((c, e) => c.copy(hues[i][e]).lerp(hues[n][e], way)); paint.main_.value.copy(hue[0]).lerp(dark_.main, k); paint.side_.value.copy(day_.side).lerp(dark_.side, k); paint.trim_.value.copy(day_.trim).lerp(hue[1], k); paint.glow_.value.copy(day_.glow).lerp(hue[1], k); paint.sleeve_.value.copy(day_.sleeve).lerp(dark_.sleeve, k); paint.lit.value = mix(day_.lit, dark_.lit, k); paint.night.value = k; scarf.dye(tint_.copy(hue[0]).lerp(hue[1], k));
  };
  new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).load(new URL('shain.glb', import.meta.url).href, ({ scene: model }) => {
    model.traverse(o => { if (!o.isBone) return; bone[o.name] = o; near[o.name] = o.position.clone(); const v = rest[o.name] = o.position.clone(); for (let p = o.parent; p.isBone; p = p.parent) v.add(p.position); });
    model.traverse(o => {
      if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const m = o.material, k = m.name, suit = k === 'suit' || k === 'mask', hides = ['skin', 'hair', 'eye', 'shine'].includes(k) ? 1 : k === 'mask' ? -1 : 0; skins[k] = m; m.userData.day = m.color.clone(); if (hides) (hides > 0 ? face : hood).push(o); if (o.morphTargetInfluences) lids = o.morphTargetInfluences;
      const from = dummy.matrix.clone().makeTranslation(rest[o.skeleton.bones[0].name].x, rest[o.skeleton.bones[0].name].y, rest[o.skeleton.bones[0].name].z).multiply(o.skeleton.boneInverses[0]); // from the file's numbers to where the point is on the body
      m.defines = { ...m.defines, ...(k === 'mask' && { MASK: 1 }) }; m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, paint, { rim, thin, level, change, bodily: { value: from } }); sh.vertexShader = 'uniform mat4 bodily; varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (bodily * vec4(position, 1.)).xyz;');
        sh.fragmentShader = 'uniform float rim, thin;\n' + DYE + sh.fragmentShader.replace('#include <color_fragment>', (hides ? `if (vP.y ${hides > 0 ? '<' : '>'} level) discard;\n` : '') + (suit ? 'diffuseColor.rgb *= dye(vP);\n' : '') + '#include <color_fragment>').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + (k === 'mask' ? '\nroughnessFactor = mix(roughnessFactor, mix(.07, .3, night), glass_);' : '')).replace('#include <opaque_fragment>', (hides ? 'outgoingLight += vec3(.5, .7, 1.) * 3. * change * smoothstep(.05, 0., abs(vP.y - level));\n' : '') + (suit ? 'outgoingLight += glow_ * on_ * lit;\n' : '') + (k === 'eye' || k === 'shine' ? '' : 'outgoingLight += vec3(.6, .72, 1.) * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 4.) * (rim + .06) * thin;\n') + '#include <opaque_fragment>');
      }; m.customProgramCacheKey = () => k;
    });
    bone.head.scale.setScalar(1.14); scarf.neck.position.set(0, 0.4, -0.01); bone.chest.add(scarf.neck);
    const dress = () => { const dark = html.dataset.theme === 'dark'; for (const k in skins) if (night[k]) dark ? skins[k].color.set(night[k]) : skins[k].color.copy(skins[k].userData.day); }; painters.push(dress); dress();
    const show = () => { hipY = bone.hips.position.y; rig.add(model); dirty = true; }; renderer.compileAsync(model, camera, scene).then(show, show); // mask and face are both made ready first, so neither stops the page when it first shows
  });
  /* his scarf, by night: a ring round the neck and two tails that hang, lag behind him and stream out when he is fast */
  const scarf = (() => {
    const N = 9, at = [], col = [], idx = [], c = new T.Color(), blue = new T.Color('#8a8a9c'), tip = new T.Color('#ffffff'), ring = new T.BufferGeometry(), rp = [], ri = [];
    for (let a = 0; a <= 28; a++) for (let b = 0; b <= 8; b++) { const u = a / 28 * Math.PI * 2, w = b / 8 * Math.PI * 2, R = 0.205 + 0.07 * Math.cos(w); rp.push(Math.sin(u) * R, 0.095 * Math.sin(w) - 0.05 * Math.cos(u), Math.cos(u) * R * 0.98); if (a < 28 && b < 8) { const q = a * 9 + b; ri.push(q, q + 9, q + 1, q + 1, q + 9, q + 10); } }
    ring.setAttribute('position', new T.BufferAttribute(new Float32Array(rp), 3)); ring.setIndex(ri); ring.computeVertexNormals();
    for (let k = 0; k < 2; k++) for (let i = 0; i <= N; i++) { c.copy(i > N - 2 ? tip : blue); for (let e = 0; e < 2; e++) { at.push(0, 0, 0); col.push(c.r, c.g, c.b); } if (i < N) { const q = (k * (N + 1) + i) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
    const geo = new T.BufferGeometry(), P_ = new T.BufferAttribute(new Float32Array(at), 3); geo.setAttribute('position', P_); geo.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: 2 }), wool = new T.MeshStandardMaterial({ color: blue.clone(), roughness: 0.8 }), tails = new T.Mesh(geo, cloth), neck = new T.Mesh(ring, wool); for (const m of [tails, neck]) { m.castShadow = m.receiveShadow = true; m.visible = false; m.frustumCulled = false; } parent.add(tails);
    const dirs = [0, 1].map(() => Array.from({ length: N + 1 }, () => V(0, -1, 0))), root = V(0, 0, 0), was = V(0, 0, 0), v = V(0, 0, 0), want = V(0, 0, 0), side = V(0, 0, 0), back = V(0, 0, 0), p = V(0, 0, 0);
    return { neck, dye(c) { cloth.color.copy(c); wool.color.copy(c).multiplyScalar(0.4); }, blow(k, t, dt) { // k: 0 none, 1 all of it; after he has been put in his place
      tails.visible = neck.visible = k > 0.02 && grown > 0.6; if (!tails.visible) return; const s = me.scale.x * rig.scale.x, L = 0.15 * s * k; neck.scale.setScalar(Math.max(0.01, k)); bone.chest.getWorldQuaternion(qa); back.set(0, 0, -1).applyQuaternion(qa); side.set(1, 0, 0).applyQuaternion(qa); bone.chest.localToWorld(root.set(0, 0.36, -0.2));
      want.subVectors(root, was).divideScalar(Math.max(dt, 0.004)); was.copy(root); if (want.length() > 16) want.setLength(16); v.lerp(want, 1 - Math.exp(-9 * dt)); const fast = clamp(v.length() / 9);
      for (let q = 0; q < 2; q++) { p.copy(root).addScaledVector(side, (q ? 0.07 : -0.07) * s); for (let i = 0; i <= N; i++) {
        if (i) { const d = dirs[q][i], w = Math.sin(t * (2.2 + fast * 8) - i * 0.85 + q * 1.5) * (0.1 + (0.35 + 0.09 * i) * fast); want.copy(v).multiplyScalar(-0.3).clampLength(0, 1.7); want.y -= 0.75; want.addScaledVector(back, 0.42 - 0.03 * i).addScaledVector(side, w + (q ? 0.1 : -0.1)); want.y += w * fast; want.normalize(); d.lerp(want, 1 - Math.exp(-(15 - i) * dt)).normalize(); p.addScaledVector(d, L); if (p.y < 0.04) p.y = 0.04; }
        const h = (0.075 + 0.025 * i / N) * s * k; for (let e = 0; e < 2; e++) { const g = (e ? h : -h), n = (q * (N + 1) + i) * 2 + e; P_.setXYZ(n, p.x + side.x * g, p.y + side.y * g, p.z + side.z * g); } } }
      P_.needsUpdate = true; geo.computeVertexNormals(); } };
  })();
  const slerp = (o, x, y, z, k) => o.quaternion.slerp(qa.setFromEuler(eu.set(x, y, z, 'ZYX')), k);
  return { me, rig, bone, rest, get here() { return grown > 0.6; }, get grown() { return rig.scale.x; }, get masked() { return masked; }, suit: suit_, hue, scarf,
  /* his hands on two points of the world, elbows out: call it after pose(). how, howR: 0 to 1. A point out of reach is pointed at with a straight arm */
  hold(L, R, how, howR = how, far = 0) { // far: 1 on a line, then he reaches past his helmet, a little to the side of it
    if (!hipY || Math.max(how, howR) < 0.01) return; me.updateWorldMatrix(true, true); const big = me.scale.x * rig.scale.x; bone.chest.getWorldQuaternion(qa); qb.copy(qa).invert();
    for (const [k, s, to, w] of [['L', 1, L, how], ['R', -1, R, howR]]) {
      if (w < 0.01) continue; const long = 1 + 0.42 * far * w, A = 0.3494 * long, B = 0.3021 * long; for (const n of ['armL', 'hand']) bone[n + k].position.copy(near[n + k]).multiplyScalar(long); bone['armU' + k].getWorldPosition(S); D.subVectors(to, S).applyQuaternion(qb).divideScalar(big); const d = clamp(D.length(), 0.16, A + B - 0.004); D.normalize(); if (far) D.addScaledVector(P.set(s, 0, 0.3), 0.8 * far).normalize(); // in his chest's own axes
      const c = (A * A + d * d - B * B) / (2 * A * d); P.set(s, -0.55, -0.35); P.addScaledVector(D, -P.dot(D)).normalize(); E.copy(D).multiplyScalar(A * c).addScaledVector(P, A * Math.sqrt(Math.max(0, 1 - c * c))); // the elbow
      P.copy(D).multiplyScalar(d).sub(E).normalize(); E.normalize(); qc.setFromUnitVectors(S.set(0.195 * s, -0.29, -0.02).normalize(), E); P.applyQuaternion(qc.clone().invert()); bone['armU' + k].quaternion.slerp(qc, w);
      bone['armL' + k].quaternion.slerp(qc.setFromUnitVectors(S.set(0.14 * s, -0.255, 0.08).normalize(), P), w);
    }
  },
  /* where a line leaves his hand */
  wrist(k, out) { return bone['hand' + k].localToWorld(out.set(k === 'L' ? 0.03 : -0.03, -0.09, 0.03)); },
  /* go: 0 standing, 1 riding; way: -1 to 1, where to; air: 1 at the top of a jump; cheer: 1 with a fist up; beat: 1 while the song plays; eyes: 1 shut, below 0 wide open; sit: 1 on an edge, with his legs over it; squat: 1 on his heels, knees wide, one hand down; walk: 1 walking, step: how far through his stride, in radians; tuck: 1 knees up; trail: 1 legs hanging behind him, kick: 1 legs out in front; turnTo, lift: how far the head turns and rises to face the reader; mask: 1 on; drive: 1 with both hands on a wheel */
  pose({ go = 0, way = 0, air = 0, cheer = 0, beat = 0, eyes = 0, sit = 0, squat = 0, walk = 0, step = 0, tuck = 0, trail = 0, kick = 0, turnTo = 0, lift = 0, mask = 1, drive = 0, mood = [0, 0, 0], t = 0, dt = 1 }) {
    if (!hipY) return; grown = still ? 1 : Math.min(1, grown + dt * 1.6); rig.scale.setScalar(Math.max(0.001, ease(grown))); masked = still ? mask : clamp(masked + clamp(mask - masked, -dt / 0.45, dt / 0.45)); level.value = mix(1.875, 3.3, masked); change.value = +(masked > 0 && masked < 1); for (const o of face) o.visible = masked < 1; for (const o of hood) o.visible = masked > 0;
    const nod = Math.sin(t * 4.71), breath = Math.sin(t * 1.7), out = Math.max(go, air) * (1 - squat), calm = 1 - Math.max(out, squat), listen = beat * calm * (1 - cheer), crouch = go * 0.13 + air * 0.2 + Math.abs(nod) * 0.02 * beat, turn = way * go;
    const drop = 0.012 + (crouch * (1 - squat) + (0.44 - breath * 0.012) * squat) * (1 - sit) + walk * 0.05 * Math.abs(Math.sin(step)), lean = turn * 0.1 * go; bone.hips.position.set(lean - 0.03 * calm * (1 - sit), hipY - drop, -0.05 * out - 0.1 * squat); bone.hips.rotation.set(walk * 0.06, walk * 0.12 * Math.sin(step), 0);
    for (const n of ['armLL', 'armLR', 'handL', 'handR']) bone[n].position.copy(near[n]);
    for (const [k, s] of [['L', 1], ['R', -1]]) { // two-bone legs: the feet stay on the ground, the knees find their place
      const U = bone['legU' + k], N = bone['legL' + k], F = bone['foot' + k], dx = s * (0.195 + 0.22 * out + 0.13 * squat) - (s * 0.16 + bone.hips.position.x), dy = 0.93 - drop - 0.2 - walk * 0.17 * Math.max(0, Math.cos(step) * s) - tuck * (s === 1 ? 0.4 : 0.24), dz = -0.04 + (s === 1 ? 0.05 : -0.02) * calm + (s === 1 ? 0.14 : -0.06) * squat + walk * 0.36 * Math.sin(step) * s + tuck * 0.12 - (-0.015 + bone.hips.position.z);
      const A = 0.366, B = 0.368, D = Math.min(Math.hypot(dx, dy, dz), A + B - 0.001), side = Math.atan2(dx, dy), knee = Math.PI - Math.acos((A * A + B * B - D * D) / (2 * A * B)), hip = -Math.acos((A * A + D * D - B * B) / (2 * A * D)) - Math.atan2(dz, Math.hypot(dx, dy)), toe = s * (0.16 + 0.12 * out + 0.6 * squat);
      U.quaternion.setFromEuler(eu.set(hip, 0, side, 'ZYX')); N.quaternion.setFromEuler(eu.set(knee, 0, 0)); if (squat) U.quaternion.premultiply(qa.setFromAxisAngle(P.set(dx, -dy, dz).normalize(), -s * 0.95 * squat)); // knees apart
      F.quaternion.copy(U.quaternion).multiply(N.quaternion).invert().multiply(qa.setFromAxisAngle(P.set(0, 1, 0), toe));
      const w = Math.sin(t * 1.9 + s * 1.3); if (sit) { slerp(U, -1.5 + s * 0.05, s * 0.3, s * 0.12, sit); slerp(N, 1.12 + w * 0.26, 0, 0, sit); slerp(F, 0.3 - w * 0.1, s * 0.1, 0, sit); }
      if (trail) { slerp(U, 0.32 + s * 0.22, 0, s * 0.07, trail); slerp(N, 0.75 - s * 0.35, 0, 0, trail); slerp(F, 0.75, 0, 0, trail); }
      if (kick) { slerp(U, -1.0 - s * 0.2, 0, s * 0.16, kick); slerp(N, 0.5 - s * 0.3, 0, 0, kick); slerp(F, 0.5, 0, 0, kick); }
    }
    bone.spine.rotation.set(0.03 + out * 0.16 + sit * 0.1 + squat * 0.42, turn * 0.22, -turn * 0.1 + 0.02 * calm); bone.chest.rotation.set(breath * 0.012 + out * 0.06 + squat * 0.2, turn * 0.25, -0.03 * calm);
    const face_ = 1 - go * 0.6; bone.neck.rotation.set(-out * 0.08 - squat * 0.22 + nod * 0.05 * beat - lift * 0.22 * face_, turn * 0.2 + turnTo * 0.4 * calm + turnTo * 0.4 * squat, 0); bone.head.rotation.set(-out * 0.12 - squat * 0.34 + nod * 0.07 * beat - lift * 0.36 * face_, turn * 0.42 + turnTo * 0.6 * Math.max(calm, squat) + Math.sin(t * 0.43) * 0.06 * calm, 0.05 * calm + nod * 0.035 * beat);
    const arm = (k, s, up, fore, twist, bend) => { bone['armU' + k].rotation.set(fore, twist * s, up * s); bone['armL' + k].rotation.set(bend[0], 0, bend[1] * s); }, wave = Math.sin(t * 3.1) * 0.06 * go;
    const wheel_ = [-0.34, -0.82 + way * 0.16, -0.78, -0.34], wheelR = [-0.34, -0.82 - way * 0.16, -0.78, -0.34], lap = [-0.2, -0.32, -0.62, -0.5], down = [-0.62, -0.72, -0.12, -0.05], knee_ = [0.16, -0.62, -0.95, -0.3], to = (v, i, q) => mix(mix(v, lap[i], sit), q[i], squat), l = [mix(-0.3 + breath * 0.012, 0.62 + air * 0.5 + wave - turn * 0.12, out), mix(0.06, -0.15, out), mix(-0.32, -0.3, out), mix(-0.05, 0.1, out)].map((v, i) => mix(to(v, i, knee_), wheel_[i], drive)), swing = walk * 0.62 * Math.sin(step); arm('L', 1, l[0], l[1] + swing, 0, [l[2] - walk * 0.45, l[3]]);
    const up = [mix(-0.3 + breath * 0.012, 0.62 + air * 0.5 - wave + turn * 0.12, out), mix(0.02, -0.15, out), mix(-0.4, -0.3, out), mix(-0.05, 0.1, out)].map((v, i) => to(v, i, down)), ear = [1.42, -0.25, -0.35, 1.62], fist = [2.05 + nod * 0.05, -0.1, -0.1, -0.1], q = up.map((v, i) => mix(mix(mix(v, ear[i], listen * (1 - drive)), fist[i], cheer), wheelR[i], drive)); arm('R', -1, q[0], q[1] - swing, 0, [q[2] - walk * 0.45, q[3]]);
    const b = t % 4.3, shut = Math.max(0, eyes) || (t ? Math.max(0, 1 - Math.abs(b - 0.12) / 0.09, t % 11 > 10.6 ? 1 - Math.abs(t % 11 - 10.75) / 0.09 : 0) : 0); paint.blink.value = 1 - shut; paint.mood.value.lerp(P.set(...mood), 1 - Math.exp(-14 * dt)); if (lids) lids[0] = eyes < 0 ? eyes : shut;
  } };
}

/* 5. experience: a staircase read from the page's own list, the newest job on top: whose job, when, and what came of it. Shain climbs it from left to right with the scroll, oldest to newest; a step rises as he gets to it; the tools on it jump as he lands and can be thrown */
function stairs() {
  const s = newSet(), g = s.group, items = [...document.querySelectorAll('.roles > li')], N = items.length, WIDE = 3.3, RISE = 0.76, DEEP = 3.2, TALL = 1.72;
  const years = li => { const all = li.dataset.when.split(','), from = all[0].slice(0, 4), end = all.at(-1).split(':')[1]; if (end === 'now') return `${from} to now`; const [y, m] = end.split('-').map(Number), to = m === 1 ? y - 1 : y; return +from === to ? from : `${from} to ${to}`; };
  const plate = put(g, box(N * WIDE + 1.4, 0.3, DEEP + 1.4, 0.12), mat('plate')); let shore = 0; // the plate grows with the steps; shore: its right end
  const read = (li, q) => li.querySelector(q)?.textContent || '', tools = [];
  const steps = items.map((li, i) => {
    const high = (N - i) * RISE + 1.2, x = ((N - 1) / 2 - i) * WIDE, m = block(g, box(WIDE - 0.08, high, DEEP, 0.1), x, 0.3, 0);
    const face = decal(m, WIDE - 0.4, TALL, 0, (c, w, h) => { // white in the texture, so the material can turn it dark on a white step
      const line = (text, y, size, weight, family) => { c.font = `${weight} ${h * size}px "IBM Plex ${family}", sans-serif`; const wide = c.measureText(text).width; if (wide > w) c.font = `${weight} ${h * size * w / wide}px "IBM Plex ${family}", sans-serif`; c.fillText(text, 0, h * y); };
      c.fillStyle = '#fff'; c.textBaseline = 'alphabetic'; line(read(li, 'h3 b'), 0.17, 0.185, 600, 'Sans'); line(years(li), 0.33, 0.125, 500, 'Mono');
      const stat = read(li, '.stat b'); if (stat) { line(stat, 0.8, 0.44, 600, 'Sans'); line(read(li, '.stat span'), 0.96, 0.118, 500, 'Sans'); } else line(read(li, 'h3 span'), 0.56, 0.15, 500, 'Sans');
    }, 768); face.rotation.x = 0; face.position.set(0, high - TALL / 2 - 0.16, DEEP / 2 + 0.012);
    const icons = [...li.querySelectorAll('.more img')].map(e => e.getAttribute('src').split('/').pop().replace('.svg', ''));
    const go = () => { const [top, len] = tops[stops.findIndex(e => e.dataset.stop === 'stairs')]; scrollTo({ top: top + len * (1 - i / (N - 1)), behavior: still ? 'instant' : 'smooth' }); };
    m.userData.click = go; li.addEventListener('click', go); const step = { li, m, face, high, x, press: 0, rise: 0, tools: [] };
    icons.forEach((t, k) => { const key = block(g, box(0.58, 0.28, 0.58, 0.08, 0.9), x + (k - (icons.length - 1) / 2) * 0.62, 0.3 + high, 1.12); logo(key, t, 0.4, 0.28); key.userData.toy = { step }; tools.push(key); step.tools.push(key); }); return step;
  });
  const under = x => steps[N - 1 - Math.floor((x + N * WIDE / 2) / WIDE)], roof = q => 0.3 + q.high * q.m.scale.y - q.press * 0.14;
  const ground = (x, z, y) => { const q = Math.abs(z) < DEEP / 2 && x < shore && under(x); return q && y > roof(q) - 0.2 ? roof(q) : Math.abs(z) < DEEP / 2 + 0.7 && x > -N * WIDE / 2 - 0.7 && x < shore ? 0.3 : 0; };
  const bump = (o, z0) => { // a step is a wall to whatever is lower than its top
    if (o.c.z > 7) { o.c.z = 7; o.v.z *= -0.4; } if (o.state === 'held') return; const q = Math.abs(o.c.z) < DEEP / 2 + 0.2 && under(o.c.x); if (!q || o.c.y > roof(q) - 0.2) return;
    if (z0 > DEEP / 2 || o.c.z > 1) { o.c.z = DEEP / 2 + 0.21; o.v.z = Math.max(1, -0.4 * o.v.z); } else { o.c.x = q.x - WIDE / 2 - 0.3; o.v.x = -0.5 * Math.abs(o.v.x); }
  };
  const play = toys(tools, ground, bump); let ended = 0, behind = 0, fresh = false; s.enter = (p, coming) => { fresh = !coming; for (const q of steps) q.rise = 0; };
  s.picks = [...steps.map(q => q.m), ...(still ? [] : tools)]; s.grab = m => { m.userData.body.wait = 4; play.grab(m); }; s.drop = play.drop; s.nudge = play.nudge; s.strike = play.strike; s.solid = play.solid; s.ground = ground; s.bump = bump; s.hop = m => { m.userData.body.wait = 2; play.hop(m); };
  const land = (q, flow) => { q.press = 1; pond.wave(g.position.x + q.x, 2.4); if (flow < 5) for (const m of q.tools) { const o = m.userData.body; if (o.state !== 'home') continue; play.wake(o); o.wait = 1; o.v.set(rnd() - 0.5, 5 + rnd() * 2.5, rnd() * 0.6); o.spin.set(rnd() * 12 - 6, 0, rnd() * 12 - 6); } };
  const dark = new T.Color('#0b0c0e'), light = new T.Color('#ffffff');
  // f counts steps climbed: a pause on each one, then the jump
  const along = f => { const i = Math.min(N - 1, Math.floor(f)), q = f - i, A = steps[N - 1 - i], B = steps[Math.max(0, N - 2 - i)], k = still ? Math.round(q) : clamp((q - 0.22) / 0.56); return { x: mix(A.x, B.x, k), y: mix(A.high, B.high, k), air: still ? 0 : Math.sin(Math.PI * k) }; };
  /* he lands on the floor and leaps from step to step; two behind the reader he skips one. leaps: never on a line here */
  const FOOT = -N * WIDE / 2 - 1.75;
  s.act = { leaps: true, first: p => p > 0.03 ? 1 + Math.round(clamp(p) * (N - 1)) : 0, goal: p => 1 + Math.round(clamp(p) * (N - 1)), next: (cur, g) => Math.abs(g - cur) > 1 ? g : cur + Math.sign(g - cur), land: (id, flow) => { if (id) land(steps[N - id], flow); }, node: id => { if (!id) return { x: FOOT, y: 0, z: -0.35 }; const q = steps[N - id]; return { x: q.x, y: roof(q), z: -0.35, cheer: id === N ? ended : 0 }; } };
  s.view = p => { const q = along(clamp(p) * (N - 1)), near = tall || flat; const end = ease(clamp((p - 0.84) / 0.16)); return { x: q.x * (near ? 0.9 : 0.8) - 2 * (1 - ease(clamp(p / 0.12))) - behind, y: (near ? q.y + 0.1 : q.y * 0.6 + 0.9) + end * 0.9, z: 0, az: mix(-24, 10, p), el: 17, w: near ? 10.5 : 13.6, h: (near ? 7 : 8.8) + end * (near ? 1.6 : 3) }; }
  s.update = ({ p, a, t, dt }) => {
    const f = clamp(p) * (N - 1), now = N - 1 - Math.round(f); ended = damp(ended, +(p > 0.96), 6, dt); const him = trip.where(sets.indexOf(s)), gap = him === null ? 0 : along(clamp(p) * (N - 1)).x * 0.8 - him; behind = damp(behind, gap - clamp(gap, -5, 4), 7, dt); // behind: how far the camera holds back for him
    const his = him === null || a < 1 ? null : Math.min(N - 1, (him + N * WIDE / 2) / WIDE - 0.5), reach = (his === null ? f : Math.max(his, Math.min(f, his + 1))) + 0.7; /* one step ahead of him at most: more would stand behind the text */ let up = 0; steps.forEach((q, i) => { const want = +(a > 0.55 && N - 1 - i <= reach); q.gone = !want; q.rise = fresh || still ? want : damp(q.rise, want, 8, dt); up += q.rise; }); fresh = false;
    { const w = up * WIDE + 1.4; shore = w - 0.7 - N * WIDE / 2; plate.visible = up > 0.02; plate.scale.x = w / (N * WIDE + 1.4); plate.position.x = shore - w / 2; }
    steps.forEach((q, i) => {
      q.press = damp(q.press, 0, 7, dt); q.m.scale.y = Math.max(0.01, ease(q.rise)); q.m.visible = q.rise > 0.02; q.m.position.y = 0.3 - q.press * 0.14; q.m.userData.on = +(i === now || hovered === q.m); q.face.material.color.copy(dark).lerp(light, still ? q.m.userData.on : q.m.userData.glow);
      q.face.material.opacity = clamp(2.35 - Math.abs(i - N + 1 + f)); // names that would be cut off by the edge fade out first
      const open = i === now; if (q.li.classList.contains('is-on') !== open) q.li.classList.toggle('is-on', open);
    });
    for (const m of tools) { const o = m.userData.body; if (o.step.gone && o.state === 'loose' && !o.flung) play.send(o, o.home, o.flat, 'home', 0, 0.22); m.visible = o.state !== 'home' || o.step.rise > 0.3; o.home.y = roof(o.step) + o.h / 2; if (o.state === 'home') { o.c.copy(o.home); o.was = true; } m.userData.on = +(o.state === 'held' || hovered === m); }
    play.move(dt);
  };
  return s;
}

/* 6. the stack: 24 tools, 24 keys */
function keyboard() {
  const s = newSet(), g = s.group, tools = [...document.querySelectorAll('.tools [data-icon]')];
  put(g, box(12.4, 0.5, 5.1, 0.2), mat('plate')); let hue = C.accent; const under = decal(g, 25, 15, 0.075, (c, w, h) => { const ring = c.createRadialGradient(0, 0, h * 0.12, 0, 0, h * 0.5); for (const [at, a] of [[0, 1], [0.25, 0.75], [0.5, 0.32], [0.75, 0.08], [1, 0]]) ring.addColorStop(at, `rgba(${[hue.r, hue.g, hue.b].map(v => Math.round(255 * v ** (1 / 2.2)))}, ${a})`); c.setTransform(w / h, 0, 0, 1, w / 2, h / 2); c.fillStyle = ring; c.fillRect(-h, -h, h * 2, h * 2); c.setTransform(1, 0, 0, 1, 0, 0); }, 512); under.layers.set(1); /* light, so the contact shadows leave it out */ painters.push(() => { hue = C.accent.clone(); under.userData.redraw(); }); // the light under it
  s.ground = (x, z) => Math.abs(x) < 5.9 && Math.abs(z) < 2.2 ? 1.2 : Math.abs(x) < 6.2 && Math.abs(z) < 2.55 ? 0.5 : 0;
  let call = -1, asked = 0; const capGeo = box(1.34, 0.8, 1.34, 0.15, 0.84); // call: the key that was clicked
  const keys = tools.map((el, i) => {
    const m = block(g, capGeo, (i % 8 - 3.5) * 1.47, 0.42, (Math.floor(i / 8) - 1) * 1.47);
    logo(m, el.dataset.icon, 0.66, 0.8);
    s.picks.push(m); m.userData.click = () => { m.userData.hit = 1; call = i; }; label(s, el.textContent, () => tmp.copy(m.position).setY(m.position.y + 1.5), { key: true, show: () => hovered === m });
    return { m, at: rnd() * 0.45, from: 5 + rnd() * 5, turn: (rnd() - 0.5) * 3 };
  });
  /* he drops onto the keys and hops from one to the next, to any key you click, and to the last one at the end */
  const PATH = [17, 8, 1, 10, 19, 12, 3, 13, 22, 14, 5, 15, 7], topOf = m => ({ hop: 1, x: m.position.x, y: m.position.y + 0.8, z: m.position.z });
  s.act = { first: p => Math.round(clamp(p) * (PATH.length - 1)), goal: p => { if (Math.abs(p - asked) > 0.03) call = -1; if (call < 0) asked = p; return call < 0 ? Math.round(p * (PATH.length - 1)) : 100 + call; }, next: (cur, g) => g > 99 || cur > 99 || Math.abs(g - cur) > 2 ? g : cur + Math.sign(g - cur),
    land: id => { const m = keys[id > 99 ? id - 100 : PATH[id]].m; m.userData.hit = 1; }, node: id => topOf(keys[id > 99 ? id - 100 : PATH[id]].m) };
  s.view = p => ({ x: 0, y: tall ? 0.6 : 1.3, z: 0, az: mix(-28, 14, p), el: mix(38, 50, p), w: 15.2, h: tall ? 8.4 : 10.4 });
  s.update = ({ a, t, dt }) => keys.forEach(({ m, at, from, turn }, i) => {
    const e = still ? 1 : 1 - (1 - clamp((a - at) * 1.9)) ** 3, u = m.userData, wave = still ? 0 : Math.max(0, Math.sin(t * 1.6 - i % 8 * 0.45 - Math.floor(i / 8) * 0.6) - 0.86) * 1.6;
    u.hit = damp(u.hit || 0, 0, 5, dt); const under = s.foot && Math.abs(s.foot.x - m.position.x) < 0.74 && Math.abs(s.foot.z - m.position.z) < 0.74; u.press = damp(u.press || 0, hovered === m || under ? 1 : 0, 14, dt);
    m.position.y = 0.42 + (1 - e) * from - u.press * 0.2 - wave - u.hit * 0.2; m.rotation.set((1 - e) * turn, 0, (1 - e) * turn);
    u.on = +(under || (hovered === m && u.hit > 0.3));
  });
  return s;
}

/* 7. contact: the last keypad, its small keys read from the footer's links */
function enterKey() {
  const s = newSet(), g = s.group, links = [...document.querySelectorAll('.footer [data-key]')];
  put(g, box(10.6, 0.5, 5.6, 0.25), mat('plate')); s.ground = (x, z) => Math.abs(x) < 4.85 && Math.abs(z - 0.95) < 1.5 ? 1.7 : Math.abs(x) < 4.85 && Math.abs(z + 1.65) < 0.8 ? 1.3 : Math.abs(x) < 5.3 && Math.abs(z) < 2.8 ? 0.5 : 0;
  const key = (w, h, d, x, z, from, text, size, href) => {
    const m = block(g, box(w, h, d, 0.2, 0.9), x, 0.4, z, from);
    word(m, text, w * 0.8, w * 0.8 * size, h, () => from === 'accent' ? '#ffffff' : '#0b0c0e', 0.72);
    m.userData.click = () => { location.href = href; }; s.picks.push(m); return m;
  };
  const keys = links.map((a, i) => key(3.1, 0.9, 1.6, (i - 1) * 3.3, -1.65, 'block', a.textContent, 0.25, a.href)); keys.forEach((m, i) => { m.userData.dip = 0.2 + i * 0.12; });
  keys.push(key(9.7, 1.3, 3, 0, 0.95, 'accent', 'Email me \u21b5', 0.2, document.querySelector('#contact .btn').href));
  s.act = { goal: () => 0, node: () => ({ x: 3.95, y: keys.at(-1).position.y + 1.3, z: 2.42, sit: 1, turn: -0.3, size: 1.05 }), get says() { return SAY.end[+(innerWidth >= 1024)]; } };
  s.view = p => ({ x: 0, y: 1, z: 0, az: mix(-26, -12, p), el: 40, w: 12.6, h: 7.8 });
  s.update = ({ t, dt }) => keys.forEach((m, i) => { const u = m.userData, wave = still ? 0 : Math.max(0, Math.sin(t * 1.3 - i * 0.5) - 0.9) * 1.8; u.press = damp(u.press || 0, hovered === m || (s.foot && m === keys.at(-1)) ? 1 : 0, 12, dt); m.position.y = 0.4 - u.press * 0.28 - wave; });
  return s;
}

const build = { platform, migration, layers, city, stairs, keyboard, enterKey };
const sets = stops.map((el, j) => { making = j; return build[el.dataset.stop](); }); making = -1; await breath();
sets.forEach((s, i) => { s.group.position.x = PLACE[i]; });
const names = stops.map(e => document.querySelector(`.nav__links [href="#${e.id}"]`)?.textContent || 'Contact');
/* Shain as a rag doll: 14 balls joined by rods, in world units. Picked up by any part, thrown or knocked over he goes limp; a moment later he hops back to where he was.
   shortcut: shortest distances and a bend direction stand in for real joints, angle limits if a pose ever looks broken */
function ragdoll({ me, rig, bone, rest }) {
  const Q = () => dummy.quaternion.clone().identity(), balls = {}, rods = [], turn = {}, seen = {}, a = V(0, 0, 0), b = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), front = V(0, 0, 0), hips = V(0, 0, 0), chest = V(0, 0, 0), face = V(0, 0, 0), hold = V(0, 0, 0), pull = V(0, 0, 0), from = V(0, 0, 0), sweep = V(0, 0, 0), swing = Q(), was = Q(), base = Q();
  const ball = (name, x, y, z, r, on, w) => { balls[name] = { name, at: V(x, y, z), r, on, w, off: V(x, y, z).sub(rest[on]), c: V(0, 0, 0), was: V(0, 0, 0), v: V(0, 0, 0), spin: V(0, 0, 0), state: 'loose', tall: 0 }; };
  const join = (p, q, lo = 1, hi = lo, stiff = 1) => { const d = balls[p].at.distanceTo(balls[q].at); rods.push({ p: balls[p], q: balls[q], lo: d * lo, hi: d * hi, stiff }); }, apart = (p, q, d) => rods.push({ p: balls[p], q: balls[q], lo: d, hi: 99, stiff: 0.6 });
  for (const [k, s] of [['L', 1], ['R', -1]]) { ball('hip' + k, 0.16 * s, 0.93, -0.015, 0.17, 'hips', 0.5); ball('sh' + k, 0.35 * s, 1.62, 0, 0.17, 'chest', 0.7); ball('el' + k, 0.545 * s, 1.33, -0.02, 0.1, 'armU' + k, 1.3); ball('ha' + k, 0.73 * s, 0.97, 0.09, 0.1, 'armL' + k, 1.3); ball('kn' + k, 0.175 * s, 0.565, 0.012, 0.12, 'legU' + k, 1.1); ball('fo' + k, 0.195 * s, 0.12, 0.03, 0.12, 'legL' + k, 1.1); }
  ball('back', 0, 1.3, -0.16, 0.13, 'spine', 0.7); ball('hood', 0, 1.76, -0.14, 0.13, 'chest', 0.7); ball('head', 0, 2.5, 0.02, 0.53, 'head', 0.8);
  const core = ['hipL', 'hipR', 'shL', 'shR', 'back', 'hood']; core.forEach((p, i) => core.slice(i + 1).forEach(q => join(p, q))); join('head', 'back', 0.94, 1.03);
  for (const k of 'LR') { join('head', 'sh' + k, 0.98, 1.02); join('sh' + k, 'el' + k); join('el' + k, 'ha' + k); join('hip' + k, 'kn' + k); join('kn' + k, 'fo' + k); apart('sh' + k, 'ha' + k, 0.32); apart('hip' + k, 'fo' + k, 0.55); apart('sh' + k, 'kn' + k, 0.8); apart('head', 'fo' + k, 1.3); apart('head', 'ha' + k, 0.52); apart('head', 'kn' + k, 0.62); apart('back', 'el' + k, 0.42); apart('back', 'ha' + k, 0.3); }
  apart('knL', 'knR', 0.26); apart('foL', 'foR', 0.24); apart('haL', 'haR', 0.2);
  const firm = rods.length; for (const [k, j] of ['LR', 'RL']) { for (const p of ['el', 'ha']) for (const q of ['sh' + k, 'hip' + k, 'back']) join(q, p + k); for (const p of ['kn', 'fo']) for (const q of ['hip' + k, 'hip' + j, 'sh' + k]) join(q, p + k); } const muscles = rods.splice(firm); // soft, and like real ones they pull at both ends: nothing moves him but gravity, the hand and what he hits
  const all = Object.values(balls), mid = (o, p, q) => o.addVectors(balls[p].c, balls[q].c).multiplyScalar(0.5);
  let state = '', held = null, age = 0, calm = 0, size = 1, hard = 0, rang = 0, lain = 0, span = 1, edge = [-1, 1], home = { group: { position: V(0, 0, 0) } };
  const floor = (x, z, y) => home.ground?.(x - home.group.position.x, z, y) || 0;
  const fence = (c, v) => { const x = c.x - home.group.position.x; if (Math.abs(x) > 15) { c.x += clamp(x, -15, 15) - x; v.x *= -0.4; } if (c.z < -7 || c.z > 8) { c.z = clamp(c.z, -7, 8); v.z *= -0.4; } };
  /* the edges of the screen and of the text are walls, so he never flies out of sight */
  const rim = (c, v, r, h) => {
    const e = camera.projectionMatrix.elements, m = camera.matrixWorld, most = 14 * h; a.copy(c).applyMatrix4(camera.matrixWorldInverse); const far = -a.z; r *= 1.5;
    const dx = clamp(a.x, far * (e[8] + edge[0]) / e[0] + r, far * (e[8] + edge[1]) / e[0] - r) - a.x, high = a.y + r - far * (e[9] + 1 - 170 / H) / e[5], low = far * (e[9] - 1) / e[5] + r - a.y;
    if (dx) { b.setFromMatrixColumn(m, 0); const f = v.dot(b); c.addScaledVector(b, clamp(dx, -most, most)); if (f * dx < 0) v.addScaledVector(b, -1.55 * f); }
    if (high > 0) { c.y -= Math.min(high, most); if (v.y > 0) v.y *= -0.3; }
    if (low > 0) { b.setFromMatrixColumn(m, 2); const tilt = Math.max(0.2, b.y); b.setY(0).normalize(); const f = v.dot(b); c.addScaledVector(b, -Math.min(low / tilt, most)); if (f > 0) v.addScaledVector(b, -1.4 * f); }
  };
  /* which way his chest and his hips face */
  const frame = (out, p, q) => { mid(hips, 'hipL', 'hipR'); mid(chest, 'shL', 'shR'); up.subVectors(chest, hips).normalize(); side.subVectors(balls[p].c, balls[q].c); side.addScaledVector(up, -side.dot(up)).normalize(); front.crossVectors(side, up); dummy.matrix.makeBasis(side, up, front); return out.setFromRotationMatrix(dummy.matrix); };
  const reach = out => { ray.setFromCamera(cursor, camera); const { origin: o, direction: d } = ray.ray; return out.copy(d).multiplyScalar((face.dot(from) - face.dot(o)) / face.dot(d)).add(o); };
  const step = (h, t) => {
    const loose = state === 'held' || all.every(o => !o.low && !o.rests); let hit = 0; frame(base, 'shL', 'shR');
    if (loose) for (const [k, s] of [['L', 1], ['R', -1]]) { const w = Math.sin(t * 8) * 22 * s * h; balls['fo' + k].v.addScaledVector(front, w); balls['ha' + k].v.addScaledVector(front, -w); } // he kicks: one leg forwards, the other one back
    const drag = 1 - (held ? 1.6 : 0.25) * h; for (const o of all) { o.v.y -= 24 * h; o.v.multiplyScalar(drag); o.was.copy(o.c); o.c.addScaledVector(o.v, h); o.low = o.rests = false; }
    for (const { p, q, lo, stiff } of muscles) { a.subVectors(q.c, p.c); const d = a.length() || 0.001, f = ((d - lo * size) * (loose ? 0.02 : 0.003) + b.subVectors(q.v, p.v).dot(a) / d * h * 0.05) / d / (p.w + q.w); p.c.addScaledVector(a, f * p.w); q.c.addScaledVector(a, -f * q.w); }
    if (held) { b.subVectors(reach(pull).add(hold), held.was).multiplyScalar(1 - Math.exp(-32 * h)).clampLength(0, 23 * h); held.c.copy(held.was).add(b); held.c.y = Math.max(held.c.y, floor(held.c.x, held.c.z, held.c.y) + held.r * size); sweep.lerp(a.subVectors(held.c, held.was).divideScalar(h), 1 - Math.exp(-18 * h)); }
    else if (home.solid) { const x = home.group.position.x; for (const o of all) { o.c.x -= x; o.was.x -= x; o.rests = home.solid(o.c, o.was, o.r * size, 5 * h); o.c.x += x; o.was.x += x; } }
    for (let n = 0; n < 8; n++) {
      for (const { p, q, lo, hi, stiff } of rods) {
        a.subVectors(q.c, p.c); const d = a.length() || 0.001, want = clamp(d, lo * size, hi * size); if (d === want) continue; const u = p === held ? 0 : p.w, w = q === held ? 0 : q.w, f = (d - want) / d * stiff / (u + w); p.c.addScaledVector(a, f * u); q.c.addScaledVector(a, -f * w);
      }
      for (const k of 'LR') for (const [p, q, r, way] of [['hip', 'kn', 'fo', 1], ['sh', 'el', 'ha', -1]]) { // knees bend forwards, elbows backwards
        const o = balls[q + k], miss = 0.02 * size - way * (front.dot(o.c) - (front.dot(balls[p + k].c) + front.dot(balls[r + k].c)) / 2); if (miss > 0) for (const [u, f] of [[o, 0.5], [balls[p + k], -0.25], [balls[r + k], -0.25]]) if (u !== held) u.c.addScaledVector(front, way * miss * f);
      }
      for (const o of all) {
        const low = floor(o.c.x, o.c.z, o.c.y) + o.r * size; if (o.c.y >= low) continue;
        if (low - o.was.y > 0.45) { o.c.x = o.was.x; o.c.z = o.was.z; } else { o.c.y = low - o.was.y > 0.04 ? Math.min(low, Math.max(o.c.y, o.was.y + 3 * h)) : low; o.low = true; } // the side of a house, or the ground
      }
    }
    for (const o of all) {
      const fall = o.v.y; o.v.subVectors(o.c, o.was).divideScalar(h).clampLength(0, 30);
      if (o.low || o.rests) { const f = Math.exp(-7 * h); o.v.x *= f; o.v.z *= f; if (fall < -4) { o.v.y = -fall * 0.25; hit = Math.max(hit, -fall); } }
      fence(o.c, o.v); if (state === 'loose') rim(o.c, o.v, o.r * size, h); if (home.bump) { o.state = state; o.tall = o.r * size * 2; const x = home.group.position.x; o.c.x -= x; b.copy(o.c); home.bump(o, o.was.z); o.c.sub(b).clampLength(0, 6 * h).add(b); o.c.x += x; }
    }
    if (hit > 7) { hard = Math.max(hard, hit); if (t - rang > 0.5) { rang = t; pond.wave(hips.x, hips.z); } }
  };
  const aim = (name, parent, p, q) => { a.subVectors(balls[q].at, balls[p].at).normalize().applyQuaternion(turn[parent]); b.subVectors(balls[q].c, balls[p].c).normalize(); turn[name].copy(swing.setFromUnitVectors(a, b)).multiply(turn[parent]); };
  const dress = () => { // the bones follow the balls
    me.position.set(0, 0, 0); me.rotation.set(0, 0, 0); me.scale.setScalar(size); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    frame(turn.hips, 'hipL', 'hipR'); frame(turn.chest, 'shL', 'shR'); turn.spine.copy(turn.hips).slerp(turn.chest, 0.5);
    a.set(0, 1, 0).applyQuaternion(turn.chest); b.subVectors(balls.head.c, chest).normalize(); turn.head.copy(swing.setFromUnitVectors(a, b)).multiply(turn.chest); turn.neck.copy(turn.chest).slerp(turn.head, 0.5);
    for (const k of 'LR') { aim('armU' + k, 'chest', 'sh' + k, 'el' + k); aim('armL' + k, 'armU' + k, 'el' + k, 'ha' + k); aim('legU' + k, 'hips', 'hip' + k, 'kn' + k); aim('legL' + k, 'legU' + k, 'kn' + k, 'fo' + k); }
    for (const n in turn) { const o = bone[n]; o.quaternion.copy(o.parent.isBone ? was.copy(turn[o.parent.name]).invert() : was.identity()).multiply(turn[n]); }
    for (const k of 'LR') bone['foot' + k].quaternion.identity(); bone.hips.position.copy(hips).divideScalar(size).add(a.set(0, 0.05, 0.015).applyQuaternion(turn.hips));
  };
  for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'armUL', 'armLL', 'legUL', 'legLL', 'armUR', 'armLR', 'legUR', 'legLR']) turn[n] = Q(); for (const n in bone) seen[n] = Q();
  const hipsAt = V(0, 0, 0), hipsTo = Q();
  const rise = () => { me.updateWorldMatrix(true, true); for (const n in bone) seen[n].copy(bone[n].quaternion); bone.hips.getWorldPosition(hipsAt); bone.hips.getWorldQuaternion(hipsTo); state = 'up'; age = 0; span = -1; };
  return {
    get on() { return state !== ''; }, get down() { return state === 'held' || state === 'loose'; }, stop() { state = ''; held = null; bone.hips.quaternion.identity(); }, hips, turn, rise, along(d) { if (state === 'up') hipsAt.add(d); }, /* he gets up on the move */
    get eyes() { return state === 'held' ? -0.45 : state === 'loose' ? (hard > 9 && calm > 0.05 ? 1 : -0.35) : 0; }, // wide open in the air, shut after a hard landing
    fall(set, v, at) { // from the pose he is in; v: the push, strongest at the height `at`
      home = set; const i = sets.indexOf(set), side = sideOf(i), { cx, fw } = room(i); edge = [side === 'left' ? 2 * cx - fw + 0.1 : -1, side === 'right' ? 2 * cx + fw - 0.1 : 1]; me.updateWorldMatrix(true, true); size = me.scale.x * rig.scale.x; hard = calm = age = lain = 0; state = 'loose';
      for (const o of all) { bone[o.on].localToWorld(o.c.copy(o.off)); o.v.copy(v).multiplyScalar(at === undefined ? 1 : clamp(1.15 - Math.abs(o.c.y - at) / 2.4, 0.15, 1)); o.low = false; } frame(base, 'shL', 'shR');
    },
    grab() { ray.setFromCamera(cursor, camera); let best = 9; for (const o of all) { const d = ray.ray.distanceToPoint(o.c) - o.r * size; if (d < best) { best = d; held = o; } } if (held === balls.back) held = balls.hood; /* by the middle he would turn over */ state = 'held'; sweep.set(0, 0, 0); camera.getWorldDirection(face); from.copy(held.c); hold.set(0, 0, 0); hold.subVectors(held.c, reach(pull)); },
    drop() { // he flies on the way the hand was moving, turning head over heels. shortcut: 20 is as fast as the screen is wide enough for
      if (!held) return; state = 'loose'; age = calm = lain = 0; const go = V(0, 0, 0), mean = V(0, 0, 0), centre = V(0, 0, 0), x = home.group.position.x; for (const o of all) { mean.addScaledVector(o.v, 1 / all.length); centre.addScaledVector(o.c, 1 / all.length); }
      go.lerpVectors(mean, sweep, 0.6); const o = { c: hips.clone(), v: go.clone(), spin: V(0, 0, 0) }, to = reach(V(0, 0, 0)).add(hold); held = null; o.c.x -= x; to.x -= x; home.toss?.(o, to);
      if (o.v.equals(go)) { go.y += Math.hypot(go.x, go.z) * 0.18; const pace = go.length(); if (pace > 14) go.multiplyScalar((14 + 6 * Math.tanh((pace - 14) / 6)) / pace); } else go.copy(o.v); // Work aims him at its wall
      const turn = V(go.z, 0, -go.x).multiplyScalar(0.36); for (const q of all) q.v.sub(mean).multiplyScalar(0.5).add(go).add(a.subVectors(q.c, centre).cross(b.copy(turn).negate()));
    },
    frame(dt, t, late) { // after the pose for this moment is set. late: the page has moved on without him
      age += dt;
      if (state !== 'up') {
        const n = Math.min(6, Math.ceil(dt / 0.0085)); for (let i = 0; i < n; i++) step(dt / n, t + i * 0.008); dress(); const pace = balls.hipL.v.length();
        for (const k of ['hipL', 'head', 'foL', 'foR', 'haL', 'haR']) { const o = balls[k]; if (!held || o.v.length() > 9) home.nudge?.(o.c.x - home.group.position.x, o.c.z, o.v.x, o.v.z, o.c.y); }
        calm = state === 'loose' && pace < 1.4 ? calm + dt : 0; if (state === 'loose' && all.some(o => o.low || o.rests)) lain += dt; if (state === 'loose' && (late || calm > 0.7 || lain > 3 || age > 8)) rise(); return; // lain: how long he has been on the ground
      }
      if (span < 0) { me.updateWorldMatrix(true, true); span = bone.hips.getWorldPosition(a).distanceTo(hipsAt); }
      const k = clamp(age / clamp(0.65 + span * 0.05, 0.7, 1.2)), e = ease(k); if (k === 1) { state = ''; bone.hips.quaternion.identity(); return; }
      bone.hips.quaternion.identity(); me.scale.setScalar(mix(size, me.scale.x, e)); me.updateWorldMatrix(true, true); const root = bone.hips.parent; root.getWorldQuaternion(base).invert();
      bone.hips.getWorldPosition(a); b.subVectors(a, hipsAt).setY(0).normalize(); a.lerpVectors(hipsAt, a, k); a.y += 4 * k * (1 - k) * (0.8 + Math.min(span, 8) * 0.25); bone.hips.position.copy(root.worldToLocal(a)); bone.hips.getWorldQuaternion(was); swing.copy(hipsTo).slerp(was, ease(clamp(k * 1.7))); if (span > 2.5) swing.premultiply(was.setFromAxisAngle(b.set(b.z, 0, -b.x), Math.PI * 2 * ease(k))); bone.hips.quaternion.copy(base).multiply(swing); // a jump back, and from far away a flip
      for (const n in bone) if (n !== 'hips') bone[n].quaternion.copy(seen[n]).slerp(was.copy(bone[n].quaternion), e);
    },
  };
}

/* Shain takes the reader through the world: on a line from set to set, on foot inside them. The scroll says where he should be, but he has a clock of his own:
   between two sets he swings along with the camera, at his own pace, and a move that has begun is always finished. Only out of sight he takes a short cut */
const setOf = kind => sets[stops.findIndex(e => e.dataset.stop === kind)];
/* his two lines, one for each hand: 1 left, -1 right. A line shoots up in waves, pulls tight, bends behind him as he swings, and whips away when he lets go. Small lights run down it */
const ropes = (() => {
  const geo = new T.CylinderGeometry(1, 1, 1, 6, 44, true).translate(0, 0.5, 0), day = new T.Color(), v = V(0, 0, 0), acc = V(0, 0, 0), all = {};
  for (const h of [1, -1]) {
    const u = { a: { value: V(0, 0, 0) }, b: { value: V(0, 0, 0) }, bow: { value: V(0, 0, 0) }, span: { value: new T.Vector2() }, wave: { value: 0 }, wide: { value: 0 }, t: { value: 0 }, hue: { value: new T.Color() }, core: { value: new T.Color() } };
    const m = put(scene, geo, new T.ShaderMaterial({ uniforms: u, vertexShader: `uniform vec3 a, b, bow; uniform vec2 span; uniform float wave, wide, t; varying float along;
      vec3 way(float s) { vec3 d = b - a; float q = s * length(d); return a + d * s + bow * 4. * s * (1. - s) + normalize(cross(d, vec3(0., 0., 1.))) * wave * .42 * sin(q * 1.7 - t * 24.) * smoothstep(0., 2., q); }
      void main() { float s = mix(span.x, span.y, position.y); vec3 c = way(s), d = normalize(way(s + .01) - c), x = normalize(cross(d, vec3(0., 0., 1.))), y = cross(d, x); along = s * length(b - a); gl_Position = projectionMatrix * viewMatrix * vec4(c + (x * position.x + y * position.z) * wide, 1.); }`,
      fragmentShader: `uniform vec3 hue, core; uniform float t; varying float along; void main() { float k = fract(along * .2 + t * 1.3); gl_FragColor = vec4(mix(hue, core, smoothstep(0., .04, k) * smoothstep(.2, .08, k)), 1.);\n#include <colorspace_fragment>\n}` }));
    m.castShadow = m.receiveShadow = m.visible = false; m.frustumCulled = false; all[h] = { m, u, on: false, out: 0, gone: 1, mid: V(0, 0, 0), speed: V(0, 0, 0), pull: V(0, 0, 0) };
  }
  return { day, glint: all[1].u.core.value, clear() { for (const l of Object.values(all)) { l.on = false; l.gone = 1; } }, frame(h, on, from, to, wide, loose, t, dt) { // loose: how far it hangs to one side while no weight is on it
    const l = all[h], { u } = l, bow = u.bow.value, c = C.page, pale = clamp((c.r * 0.3 + c.g * 0.6 + c.b * 0.1) * 4 - 1);
    if (on) {
      const first = !l.on; if (first) { l.on = true; l.out = still ? 1 : 0; l.gone = 0; u.wave.value = still ? 0 : 0.8; bow.set(0, 0, 0); l.pull.set(0, 0, 0); } l.out = Math.min(1, l.out + dt / 0.17); u.a.value.copy(from); u.b.value.copy(to);
      v.addVectors(from, to).multiplyScalar(0.5); if (first) { l.mid.copy(v); l.speed.set(0, 0, 0); } acc.subVectors(v, l.mid).divideScalar(Math.max(dt, 0.004)); l.mid.copy(v); v.copy(acc).sub(l.speed).divideScalar(Math.max(dt, 0.004)).clampLength(0, 45); if (first) v.set(0, 0, 0); l.speed.copy(acc); // its middle comes after its ends
      if (!still) { const n = Math.ceil(dt / 0.012), q = dt / n; for (let i = 0; i < n; i++) { l.pull.addScaledVector(bow, -110 * q).addScaledVector(v, -0.55 * q); l.pull.x += loose * 110 * q; l.pull.multiplyScalar(Math.exp(-8 * q)); bow.addScaledVector(l.pull, q); } bow.clampLength(0, 1.3); } if (l.out === 1) u.wave.value = damp(u.wave.value, 0, 7, dt);
    } else { if (l.on) { l.on = false; l.gone = 0.001; } if (l.gone < 1) { l.gone = Math.min(1, l.gone + dt / 0.42); u.wave.value = damp(u.wave.value, 1, 6, dt); } }
    l.m.visible = l.gone < 1; if (!l.m.visible) return; u.span.value.set(on ? 0 : ease(l.gone) * ease(l.out), ease(l.out)); u.wide.value = wide; u.t.value = t; u.hue.value.setRGB(1, 1, 1).lerp(day, pale); u.core.value.copy(all[1].u.core.value);
  } };
})();
/* What he does in a set is its `act`, a few places and the way between them.
   node(id): a place, in the set's own units: x, y, z under his feet. sit: on an edge there (r: that far from the middle of a round one); over: upside down on a line; hop: he jumps there, even on the level; face: where he looks, else at the reader, turn: that far aside; go: 1 riding on something
   goal(p): the place he wants to be at, by the scroll; next(cur, goal): the one on the way there; first(p): where he lands; land(id): he has arrived; from: the side he comes from when the page opens */
/* what he drives through the town: truck 118 by day (tools/avatar/truck.py), his own car by night (car.py). Each is loaded only when its theme needs it. glows: with lights on the ground */
const vehicle = (file, { back, front, glows, paint }) => {
  const g = new T.Group(), wheels = [], was = V(0, 0, 0), size = { back, front }; g.visible = false; let asked = false, here = false, turnWas = 0, steer = 0, fast = 0;
  const glow = (w, l, colour, power) => { const m = new T.Mesh(new T.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: 2, uniforms: { c: { value: new T.Color(colour) }, k: { value: 0 } }, vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `uniform vec3 c; uniform float k; varying vec2 q; void main() { float x = abs(q.x - .5) * 2.; gl_FragColor = vec4(c, k * ${power}); }` })); g.add(m); return m; };
  const beam = glows && glow(5.2, 6.4, '#bff8e8', '.42 * smoothstep(0., .12, q.y) * (1. - q.y) * (1. - q.y) * smoothstep(1., .1, x / (.35 + .65 * q.y))'), under = glows && glow(4.4, 7, '#5ff0c4', '.38 * smoothstep(1., .2, length(vec2(x, abs(q.y - .5) * 2.)))'), trails = (glows ? [-1, 1] : []).map(k => { const m = glow(0.16, 1, '#ff6b61', 'q.y * q.y * smoothstep(1., .3, x)'); m.position.set(k * 0.98, 1.36, 0); return m; });
  if (glows) { beam.position.set(0, 0.1, 6.5); beam.rotation.y = Math.PI; under.position.y = 0.09; }
  return { g, get here() { return here; }, call() { if (asked) return; asked = true; new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).load(new URL(file, import.meta.url).href, ({ scene: m }) => {
      m.traverse(o => { if (o.name.startsWith('wheel_')) { const h = new T.Group(); h.position.copy(o.position); wheels.push({ o, h, r: o.name.includes('back') ? size.back : size.front, front: o.name.includes('front') }); } if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; const q = o.material; paint?.(q); if (q.name === 'light' || q.name === 'tail') { q.emissive.copy(q.color); q.emissiveIntensity = glows ? 1.5 : 0.35; o.castShadow = false; } });
      for (const w of wheels) { w.o.parent.add(w.h); w.o.position.set(0, 0, 0); w.h.add(w.o); w.q = w.o.quaternion.clone(); w.spin = 0; }
      const show = () => { g.add(m); here = true; dirty = true; }; renderer.compileAsync(m, camera, scene).then(show, show); }); },
    put(x, y, z, yaw, s, t, dt) { // where it is; wheels, steering and lights follow from the way it went
      const dx = x - was.x, dz = z - was.z, gone = clamp((dx * Math.sin(yaw) + dz * Math.cos(yaw)) / s, -2, 2), rate = clamp(wrap(yaw - turnWas) / Math.max(dt, 0.001), -4, 4); was.set(x, y, z); turnWas = yaw; g.position.set(x, y, z); g.rotation.y = yaw; g.scale.setScalar(s);
      steer = damp(steer, clamp(rate * 0.35, -0.5, 0.5), 8, dt); const push = fast; fast = damp(fast, clamp(Math.abs(gone) / Math.max(dt, 0.004) / 26), 5, dt); g.rotation.x = clamp((push - fast) * 2.2, -0.05, 0.05); g.rotation.z = -steer * 0.07; g.position.y += Math.sin(t * 31) * 0.008 * fast;
      for (const w of wheels) { w.spin = (w.spin + gone / w.r) % (Math.PI * 2); w.h.rotation.y = w.front ? steer : 0; w.o.rotation.set(w.spin, 0, 0); if (w.o.name.endsWith('R')) w.o.scale.x = -Math.abs(w.o.scale.x); }
      if (glows) { beam.material.uniforms.k.value = 0.65 + 0.35 * fast; under.material.uniforms.k.value = 1; } for (const m of trails) { const l = 0.4 + 7 * fast; m.scale.z = l; m.position.z = -3 - l / 2; m.material.uniforms.k.value = 0.85 * fast; }
    } };
};
const car = vehicle('car.glb', { back: 0.57, front: 0.5, glows: true, paint: q => { if (q.name === 'body') { q.color.set('#4456ff'); q.metalness = 0.1; q.envMapIntensity = 2.4; } if (q.name === 'trim') q.color.set('#262c48'); } }), lorry = vehicle('truck.glb', { back: 0.56, front: 0.56 });
const trip = (() => {
  const you = figure(scene), { me, rig, bone } = you, at = V(0, 0, 0), was = V(0, 0, 0), song = document.querySelector('.song'), kinds = stops.map(e => e.dataset.stop), v3 = V(0, 0, 0), low = V(0, 0, 0), grip = put(scene, new T.BoxGeometry(1.6, 3.1, 1.2).translate(0, 1.4, 0), mat('block')); grip.visible = false;
  const NUM = ['x', 'y', 'z', 's', 'sit', 'walk', 'tuck', 'air', 'go', 'way', 'cheer', 'pitch', 'roll', 'over', 'squat', 'kick', 'trail', 'web', 'car'], stance = () => ({ ...Object.fromEntries(NUM.map(k => [k, 0])), s: SIZE, yaw: 0, step: 0, words: 0, line: 0, hand: 1, A: V(0, 0, 0) });
  const ON = { ...stance(), B: V(0, 0, 0), next: 0 }, ACT = stance(), NOW = stance(), FROM = stance(), keep = (to, o) => { for (const k of NUM) to[k] = o[k]; to.yaw = o.yaw; to.step = o.step; to.words = o.words; to.line = o.line; to.hand = o.hand; to.A.copy(o.A); }; // on a line, on foot, as he is seen, and as he was when the move began
  let onFoot = false, mine = 0, cur = 0, to = null, part = 0, turn = 1, time = 1, quick = 0.22, settle = 9, jump = 9, dir = 1, way = 0, beat = 0, round = 0, pace = 0.016, facing = 0, fresh = true, doll = null, half = 10; // turn: how far he is between the two, 0 to 1; quick: the part of it he stays down before he takes off, less when the page is in a hurry; settle: seconds since he landed
  let clock = 0, sx = 0, u = 0, hand = -1, count = 0, run = 0, camX = null, posWas = null, wait = 0; const seen = camera.matrixWorldInverse.clone(), pan = [0, 0], along = o => { const e = camera.projectionMatrix.elements; v3.copy(o).applyMatrix4(seen); const d = -v3.z; v3.x += d * (e[8] - pan[0]) / e[0]; v3.y += d * (e[9] - pan[1]) / e[5]; v3.applyMatrix4(camera.matrixWorld); o.x = v3.x; o.y = v3.y; o.z = v3.z; }; // his swing hangs on the screen, so no turn of the camera shakes it. sx: where, -1 to 1 across it, u: how far through the swing, the first 0.7 on the line and the rest in the air
  const TOP = 3.12, PACE = 2.5, HOP = 0.95, limp = () => doll ||= ragdoll(you), down = () => !!doll?.down, setAt = () => near_set(at.x), here = () => sets[setAt()], turnTo = (a, b, k) => a + wrap(b - a) * k, late = (k, a, b) => ease(clamp((k - a) / (b - a)));
  /* a click: he jumps on a line; a second one in the air: he loses his hold; one on the floor: up again */
  grip.userData.click = () => { if (down()) doll.rise(); else if (jump > HOP) jump = 0; else if (!still && !doll?.on) { limp().fall(here(), v3.set(dir * 5, 3, 3), 99); jump = 9; } };
  if (!still) { grip.userData.body = true; if (matchMedia('(hover: hover) and (pointer: fine)').matches) sets.forEach((s, j) => label(s, 'Pick me up and throw me', () => tmp.set(grip.position.x - PLACE[j], grip.position.y - 0.35, grip.position.z + 0.6), { key: true, show: () => hovered === grip && !doll?.on && jump > HOP })); }
  /* ---- on foot */
  const look = (x, z) => wrap(Math.atan2(camera.position.x - x, camera.position.z - z) - round) * 0.7 + round;
  const place = (id, j = mine) => {
    const n = sets[j].act.node(id); if (!n) return null; const s = (n.size || 1) * SIZE, x = n.x + PLACE[j], yaw = (n.face ?? look(x, n.z)) + (n.turn || 0), out = n.r ? n.r - 0.2 * s : 0, o = { x, y: n.y, z: n.z, yaw, s, sit: +!!n.sit, words: +!!n.words, over: +!!n.over, hop: n.hop, drop: n.drop, go: n.go || 0, way: n.way || 0, cheer: n.cheer || 0, car: +!!n.car };
    if (n.sit) { o.x += Math.sin(yaw) * out; o.z += Math.cos(yaw) * out; o.y -= 0.8 * s; } return o;
  };
  const stay = A => { for (const f of ['x', 'y', 'z', 'yaw', 's', 'sit', 'words', 'over', 'go', 'way', 'cheer', 'car']) ACT[f] = A[f]; ACT.walk = ACT.tuck = ACT.air = ACT.pitch = ACT.roll = ACT.kick = ACT.trail = 0; ACT.squat = A.over * 0.8; ACT.web = ACT.line = A.over; ACT.hand = 0; ACT.A.set(A.x, A.y + 15, A.z); };
  /* one way between two places at k, 0 to 1; returns how long it takes. He walks on the level and leaps everything else, on a line if it is far or high */
  const move = (A, B, k) => {
    stay(A); const leaps = sets[mine].act.leaps, dx = B.x - A.x, dz = B.z - A.z, flat = Math.hypot(dx, dz), course = flat > 0.7 ? Math.atan2(dx, dz) : B.yaw; ACT.s = mix(A.s, B.s, ease(k)); ACT.go = mix(A.go, B.go, k); ACT.cheer = 0;
    if (!leaps && !A.sit && !B.sit && !A.over && !B.over && !B.hop && Math.abs(B.y - A.y) < 0.3 && flat > 0.5) {
      const e = mix(k, ease(k), 0.4); ACT.x = mix(A.x, B.x, e); ACT.y = mix(A.y, B.y, e); ACT.z = mix(A.z, B.z, e); ACT.walk = Math.min(1, Math.min(k, 1 - k) * flat * 2.5); ACT.step = e * flat / (1.44 * ACT.s) * Math.PI * 2; ACT.yaw = turnTo(turnTo(A.yaw, course, ease(clamp(k * flat))), B.yaw, ease(clamp(1 - (1 - k) * flat * 0.9))); return flat / PACE + 0.25;
    }
    const far = Math.hypot(flat, B.y - A.y), CROUCH = 0.2, j = clamp((k - CROUCH) / (1 - CROUCH)), bell = Math.sin(Math.PI * j), zip = !leaps && !B.drop && (far > 3.6 || B.y - A.y > 1.3 || B.over); // a dip first, then off
    ACT.x = mix(A.x, B.x, j); ACT.z = mix(A.z, B.z, j); ACT.y = mix(A.y, B.y, zip ? mix(j, ease(j), 0.5) : j) + 4 * j * (1 - j) * (0.45 + 0.11 * Math.min(far, 9) + (leaps ? 0.6 * Math.max(0, B.y - A.y - 1) : 0)); ACT.yaw = turnTo(turnTo(A.yaw, course, late(k, 0, 0.35)), B.yaw, late(k, 0.6, 1));
    ACT.sit = Math.max(A.sit * (1 - late(k, 0.05, 0.3)), B.sit * late(k, 0.62, 0.95)); ACT.over = mix(A.over, B.over, late(k, 0.3, 0.85)); ACT.squat = Math.max(0.55 * Math.sin(Math.PI * clamp(k / (CROUCH * 1.7))) * (1 - A.sit), 0.8 * ACT.over); ACT.air = bell * 0.8 * (1 - ACT.sit); ACT.tuck = bell * 0.55 * (1 - ACT.over); ACT.words = 0;
    ACT.line = +(zip && k > 0.08 && (B.over || k < 0.72)); ACT.web = zip ? Math.max(late(k, 0.04, 0.16) * (1 - late(k, 0.72, 0.82)), B.over * late(k, 0.04, 0.16)) : 0; ACT.hand = B.over && k > 0.7 ? 0 : Math.sin(course - B.yaw) > 0 ? -1 : 1; ACT.A.set(mix(A.x, B.x, 0.75), Math.max(A.y, B.y) + 13, B.z);
    return 0.72 + 0.05 * Math.min(far, 10);
  };
  /* a seat on the words of the page: `words` of a set is an element, where along and down it he sits, and how tall he is there on the screen (measure() finds that out). Near enough to the camera that he is his own size */
  const perch = j => {
    const q = sets[j].words; if (!q?.tall) return null; const b = q.el.getBoundingClientRect(), x = b.left + b.width * q.along, s = (q.size || 1) * SIZE;
    if (q.x === undefined || still || Math.abs(x - q.x) > W / 3) q.x = x; else q.x = damp(q.x, x, 9, pace); // the word under him changes length: he slides along
    ray.setFromCamera(point.set(q.x / W * 2 - 1, 1 - (b.top + b.height * q.down) / H * 2), camera); camera.getWorldDirection(v3); const o = ray.ray.at(TOP * s * H / (2 * Math.tan(camera.fov * Math.PI / 360) * q.tall) / v3.dot(ray.ray.direction), v3);
    return { x: o.x - PLACE[j], y: o.y, z: o.z, sit: 1, size: q.size || 1, face: Math.atan2(camera.position.x - o.x, camera.position.z - o.z), turn: q.turn, words: 1 };
  };
  const near_ = aim => { const far = (across(aim) - across(ON)) * dir; return far > Math.min(1.5 / half, 0.2) && far < Math.max(8 / half, 0.5); }; // he lets go in front of the place, not behind it
  const page = put(scene, new T.PlaneGeometry(5, 5), new T.ShadowMaterial({ depthWrite: false, opacity: 0 })); page.castShadow = false; page.visible = false; // his shadow on the words
  const calm = () => onFoot && turn === 1 && to === null && !doll?.on && jump > HOP, EDGE = () => 1 + 2.2 / half, across = o => v3.set(o.x, o.y + 1, o.z).project(camera).x;
  let dip = 0; const begin = (foot, seconds) => { dip = clamp(NOW.y, -0.8, 0); keep(FROM, NOW); onFoot = foot; turn = 0; time = seconds; };
  /* ---- on the line: a swing, and up on the way out of it. The free hand throws the next line while he still hangs on this one (REACH to SWAP_); its top comes towards him, passes over him and falls behind */
  let rise = 0; const under = (x, z) => { // how high the world is below him: the planet, and what stands on it while it is still flat
    const r = curl.round.value, mid = curl.mid.value, near = curl.near_.value, d = Math.hypot(x - mid, z), X = mid + (x - mid) / near, j = near_set(X); return (r < 0.0002 ? 0 : Math.sqrt(Math.max(0, 1 / r / r - d * d)) - 1 / r) + (sets[j].ground?.(X - PLACE[j], z / near, 99) || 0) * clamp(1 - door.w * 4); };
  const SWING = 0.7, LONG = 1.75, REACH = 0.46, SWAP_ = 0.74, HANDS = { 1: { w: 0, way: V(0, 1, 0), on: false }, [-1]: { w: 0, way: V(0, 1, 0), on: false } }; let twist = 0, loose = 0; const follow = (j, c, want, aim, dt) => {
    const speed = (c.x - camX) / Math.max(dt, 0.001), text = sideOf(j), to = aim ? across(aim) : ({ left: 0.36, right: -0.36 })[text] || 0, from = aim && Math.abs(to - sx) > 0.05 ? Math.sign(to - sx) : dir, goal = clamp(to - from * Math.min(3.6 / half, 0.3) * Math.max(run, +want), text === 'left' && !aim?.words ? 0.32 : -0.8, text === 'right' && !aim?.words ? -0.32 : 0.8), before = sx; // a little behind the reader, so he comes in from the side he was on, but not behind the words
    const heading = aim ? from : Math.abs(speed) > 3 ? speed : 0; if (u < SWING && heading && Math.sign(heading) !== dir) { dir = -dir; u = SWING - u; }
    sx += clamp((goal - sx) * 2.4, -1.15, 1.15) * dt; run = damp(run, want ? 1 : clamp(Math.abs(speed) / 10 + Math.abs(sx - before) / Math.max(dt, 0.001) * 2), 5, dt);
  }, swingBy = (j, k, c, want, aim, dt) => {
    follow(j, c, want, aim, dt);
    const past = u; if (run > 0.12 || u > SWING) u += dt / LONG * (u > SWING ? 1.05 : mix(0.55, 1, run)); else u = damp(u, SWING / 2, 2.5, dt); if (past < SWAP_ && u >= SWAP_) hand = -hand; if (u >= 1) { u -= 1; count++; } // nobody scrolls: he hangs there
    const s = clamp(u / SWING), w = clamp((u - SWING) / (1 - SWING)), fly = u > SWING, wide = Math.min(3.1, half * 0.3) * mix(0.12, 1, run), high = 1.5 * run, d = fly ? wide * Math.cos(Math.PI * w) : -wide * Math.cos(Math.PI * s), big = 1 + 0.3 * Math.sin(Math.PI * k);
    const e = camera.projectionMatrix.elements, m = camera.matrixWorld.elements, D = c.dist - 3, x = D * (sx + e[8]) / e[0] + d * dir + Math.sin(clock * 1.2) * 0.3 * (1 - run), y = D * (mix(tall ? -0.55 : -0.12, tall ? -0.12 : -0.12, door.w) + e[9]) / e[5] + (fly ? high * (1 + 1.35 * w * (1 - w)) : high * (1 - Math.sin(Math.PI * s))), put_ = (o, x, y, z) => o.set(m[0] * x + m[4] * y - m[8] * z + m[12], m[1] * x + m[5] * y - m[9] * z + m[13], m[2] * x + m[6] * y - m[10] * z + m[14]);
    put_(v3, x, y, D); ON.x = v3.x; ON.z = v3.z; { const low = under(v3.x, v3.z), need = Math.max(0, low + 1.4 - v3.y); rise = damp(rise, need, need > rise ? 16 : 4, dt); ON.y = Math.max(v3.y + rise, low + 0.5); } { const top = q => put_(q < 0 && u < SWAP_ ? ON.B : ON.A, x - d * dir + dir * 7 * (SWING / 2 - q) * mix(0.1, 1, run), D * (mix(tall ? -0.55 : -0.12, tall ? -0.12 : -0.12, door.w) + e[9]) / e[5] + high * 0.5 + Math.max(15, D * (tall ? 1.8 : 1.25) / e[5]), D + 1); top(u < SWAP_ ? u : u - 1); ON.next = +(u > REACH && u < SWAP_ && run > 0.12); if (ON.next) top(u - 1); }; ON.s = SIZE * big; { const cam = Math.atan2(m[8], m[10]), way = Math.atan2(Math.sin(dir * Math.PI / 2 - cam), Math.cos(dir * Math.PI / 2 - cam)), a = Math.abs(way), to = a < 1.12 ? a : 1.12 + clamp((a - 2.2) / 0.5) * (a - 1.12); facing = turnTo(facing, Math.sign(way) * to * mix(0.5, 1, run), 1 - Math.exp(-7 * dt)); ON.yaw = cam + facing; } // he looks where he flies; seen from the side, a little towards the camera
    const lean = run * dir * (fly ? mix(-0.42, 0.42, ease(w)) : 0.42 * Math.cos(Math.PI * s)); ON.pitch = lean * Math.sin(facing); ON.roll = -lean * Math.cos(facing); const front = ease(clamp(s * 1.7 - 0.55)) * run; ON.kick = fly ? front * (1 - ease(clamp(w * 2.5))) : front; ON.trail = (1 - ON.kick) * 1; ON.tuck = 0; ON.air = 0.55; ON.squat = 0;
    ON.line = ON.web = 1; loose = fly ? -dir * 0.8 * Math.sin(Math.PI * w) * run : 0; ON.hand = hand;
  };
  let ahead_ = true, night = false, dress = 0, flow = 0; // flow: how fast the camera goes by
  const SWAP = { x: 0, y: 0, z: 0, at: 0 }, bend = (o, k) => { const r = 1 - late(k, SWAP.at, 1); o.x += SWAP.x * r; o.y += SWAP.y * r; o.z += SWAP.z * r; return o; }, swap = (a, b, k) => { bend(a, k); SWAP.x = a.x - b.x; SWAP.y = a.y - b.y; SWAP.z = a.z - b.z; SWAP.at = k; }, off = A => { if (A && sets[mine].act.leaps) { if (to === null || part < 0.2) SWAP.off = A.y; else A.y = SWAP.off; } return A; }, straight = () => { SWAP.x = SWAP.y = SWAP.z = SWAP.at = 0; }; // another place while he is in the air: his way bends over to it // dress: 0 the day suit, 1 the night suit
  return { at, grip, perch, get words() { return onFoot && turn === 1 && !!ACT.words; }, where: m => you.here && !still && onFoot && mine === m && !down() ? at.x - PLACE[m] : null, landed: m => !you.here || (onFoot && mine === m && turn > 0.22), get way() { return way; }, get size() { return me.scale.x; }, get night() { return night; }, talks: out => you.here && calm() && ACT.sit > 0.95 && you.masked < 0.05 && sets[mine].act.says && bone.head.getWorldPosition(out) && sets[mine].act.says, leap() { if (!doll?.on) jump = 0; },
    grab() { if (!you.here) return; if (!down()) limp().fall(here(), v3.set(0, 0, 0)); jump = 9; doll.grab(); }, drop() { doll?.drop(); },
    aim(m, sx, sy) { // sx, sy: where on the screen it was picked up. a block thrown towards him on the screen is aimed for you: the mouse has no depth
      const o = m.userData.body; if (!o || o.lie || o.state !== 'loose' || down() || !you.here) return; const x = here().group.position.x, p = v3.copy(o.c); p.x += x; const q = p.clone().addScaledVector(o.v, 0.05).project(camera), goal = V(grip.position.x, grip.position.y + 1.4, grip.position.z), z = goal.clone().project(camera); p.project(camera);
      const r = W / H, ux = (q.x - p.x) * r, uy = q.y - p.y, wx = (z.x - p.x) * r, wy = z.y - p.y, a = Math.hypot(ux, uy), w = Math.hypot(wx, wy); const mx = (cursor.x - sx) * r, my = cursor.y - sy, gx = (z.x - sx) * r, gy = z.y - sy, towards = Math.max((ux * wx + uy * wy) / (a * w), (mx * gx + my * gy) / (Math.hypot(mx, my) * Math.hypot(gx, gy) || 1)); // the way it flies, or the way the hand went
      if (a < 0.02 || w < 0.05 || towards < (here().toss ? 0.99 : 0.9)) return; // where there is a wall to throw at, only a throw straight at him
      goal.x -= x; const T = clamp(goal.distanceTo(o.c) / 20, 0.22, 0.6); o.v.subVectors(goal, o.c).divideScalar(T); o.v.y += 12 * T; o.flung = true; o.age = 0;
    },
    frame(i, n, p, k, c, t, dt) {
      const dark = html.dataset.theme === 'dark'; if (dark !== night) { night = dark; if (fresh || still) dress = +dark; else if (onFoot && turn === 1 && !doll?.on && kinds[mine] === 'city') begin(true, 0.75); } dress = still ? +dark : clamp(dress + clamp(+dark - dress, -dt / 0.5, dt / 0.5)); you.suit(ease(dress), i, n, door.q); ropes.day.copy(you.hue[0]).multiplyScalar(0.55); ropes.glint.copy(you.hue[1]);
      if (t > 2.5 || still) (night ? car : lorry).call(); pace = dt; clock = t; round = orbit.a * Math.PI / 180; half = c.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect; beat = damp(beat, +!!(song && !song.paused), 4, dt); if (camX === null) camX = c.x;
      const j = k < 0.02 ? i : k > 0.97 ? n : -1, P0 = j === i ? p : 0, set = sets[j], open = j >= 0 && !!set.act && set.act.ready?.() !== false, rush = Math.abs(scrollY - pos) > H * 0.6, leaps = open && !!set.act.leaps; flow = damp(flow, Math.abs(c.x - camX) / Math.max(dt, 0.001), 12, dt); const want = open && (onFoot ? mine === j : !rush && flow < (leaps ? 26 : 7));
      if (doll?.on && !down()) doll.along(v3.set(onFoot ? 0 : c.x - camX, 0, 0)); // he gets up on the move
      if (still) { if (open) { onFoot = true; mine = j; cur = set.act.goal(P0); to = null; turn = 1; fresh = false; } }
      else {
        if (camX !== null && (onFoot ? ACT.words : turn > quick)) along(at); // on the page or on a line he goes with the camera
        const where = across(at); if (fresh || (Math.abs(where) > EDGE() + 0.05 && (onFoot || turn < 1 || down()) && !(onFoot && want && !doll?.on && sets[j].act.leaps))) { // out of sight: from there he comes in on a line
          doll?.stop(); jump = 9; const from = fresh ? sets[Math.max(0, j)].act?.from || -1 : Math.sign(where); sx = from * EDGE(); dir = -from; onFoot = false; turn = 1; to = null; u = 0.1; run = 1; facing = dir; ropes.clear(); fresh = !you.here; }
        if (onFoot && turn === 1 && !want && to === null && !doll?.on && settle > 0.25) { // off he goes; if his seat was pulled away, he falls
          if (mine === j && you.here) limp().fall(here(), v3.set(0, 1, 0)); const s = Math.sign(c.x + (k > 0 ? ((n - i + 7) % 7) * 9 : 0) - at.x); dir = posWas !== null && Math.abs(odo - posWas) > 0.5 ? Math.sign(odo - posWas) : s || 1; sx = clamp(across(at), -1, 1); u = 0; hand = dir > 0 ? -1 : 1; run = 1; count = Math.floor(Math.random() * 3); facing = wrap(NOW.yaw - c.az * Math.PI / 180); quick = Math.abs(c.x - camX) > 25 * dt ? 0.08 : 0.22; begin(false, 1.05); }
        if (onFoot && !want && !doll?.on && you.here) { if (to !== null) { if (part > 0.5) cur = to; to = null; } sx = clamp(across(at), -1, 1); u = 0; hand = dir > 0 ? -1 : 1; run = 1; facing = wrap(NOW.yaw - c.az * Math.PI / 180); quick = 0; begin(false, 0.8); } // the reader scrolls on while he is still in the air, or on his way to the next place: another line
        let aim = null; if (!onFoot && turn === 1 && want) { mine = j; cur = set.act.first?.(P0) ?? 0; aim = place(cur); }
        if (posWas !== null && Math.abs(odo - posWas) > 0.5) ahead_ = odo > posWas; if (!onFoot) swingBy(k > 0 && ahead_ ? n : i, k, c, want, aim, dt); wait = aim && turn === 1 ? wait + dt : 0; // from the start he keeps to the side that is free where he is going
        if (aim && !doll?.on && you.here && (Math.abs(across(aim) - across(ON)) < Math.max(9 / half, 0.6) || wait > 0.7)) { to = null; straight(); const far = Math.hypot(aim.x - ON.x, aim.y - ON.y, aim.z - ON.z); begin(true, clamp(0.6 + 0.035 * far, 0.7, 1.05) / mix(1, 1.6, clamp(flow / 12))); }
      }
      if (!onFoot && turn < quick && Math.abs(c.x - camX) > 25 * dt) quick = turn; // the reader speeds up: he does not stay behind
      camX = c.x; posWas = odo; settle += dt; jump += dt; const act = sets[mine].act, leaving = turn < 1 && !onFoot; if (leaving && (turn >= quick || FROM.words)) along(FROM); seen.copy(camera.matrixWorldInverse); pan[0] = camera.projectionMatrix.elements[8]; pan[1] = camera.projectionMatrix.elements[9]; 
      if (!doll?.on && turn < 1) { turn = Math.min(1, turn + dt / time); if (turn === 1 && onFoot) { settle = 0; act?.land?.(cur, flow); if (at.y < 0.5) pond.wave(at.x, at.z); } }
      /* the next step on foot. Two places behind the reader he hurries a little, or skips one */
      if (onFoot && act) {
        if (turn === 1 && want && !doll?.on && !still) {
          const g = act.goal(P0), hurry = act.leaps ? clamp(flow / 9) : 0; if (hurry && to !== null && to !== g && g !== cur && part < 0.6) { swap(place(to), place(g), part); to = g; } if (to === null && settle > 0.4 * (1 - hurry)) { const m = act.next ? act.next(cur, g) : cur + Math.sign(g - cur); if (m !== cur) { to = m; part = 0; straight(); } }
          if (to !== null) { const A = off(place(cur)), B = place(to); if (A && B) { part += dt / move(A, bend(B, part), part) * (act.leaps ? mix(1, tall ? 1.6 : 2.3, hurry) : Math.abs(g - to) > 1 ? 1.35 : 1); if (part >= 1) { const flew = ACT.walk < 0.01 && !B.sit && !B.over && Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) > 1; cur = to; to = null; if (flew) settle = 0; act.land?.(cur, flow); } } }
        } else if (to !== null && !doll?.on) { const A = place(cur), B = place(to); part += dt / (A && B ? move(A, B, part) : 1); if (part >= 1) { cur = to; to = null; act.land?.(cur, flow); } } // the reader is gone already: he still ends this one
        if (act.leaps && want && turn < 0.7) { const g = act.goal(P0); if (g !== cur) { swap(place(cur), place(g), turn); cur = g; } } // the step he comes down on may change on the way
        const A = off(place(cur)), B = to !== null && place(to); if (A) B ? move(A, bend(B, part), Math.min(part, 1)) : stay(turn < 1 ? bend(A, turn) : A);
        if (to === null && turn === 1) ACT.squat = Math.max(ACT.squat, (1 - late(settle, 0.2, 0.62)) * (1 - ACT.sit)); // he lands on his heels and gets up
      }
      /* between the two: from the way he was, to where he goes now */
      const TO = onFoot ? ACT : ON; if (turn === 1) keep(NOW, TO);
      else {
        const e = ease(turn), bell = Math.sin(Math.PI * turn); for (const f of NUM) NOW[f] = mix(FROM[f], TO[f], e); NOW.words = 0; NOW.step = TO.step; NOW.hand = TO.hand || FROM.hand; NOW.A.copy(ON.A); const far = Math.hypot(TO.x - FROM.x, TO.y - FROM.y, TO.z - FROM.z);
        if (onFoot) { // down from the line, turning over once if it is far enough
          for (const f of 'xz') NOW[f] = mix(FROM[f], TO[f], turn); NOW.y = mix(FROM.y, TO.y, turn) + 4 * turn * (1 - turn) * (0.5 + 0.09 * Math.min(far, 10)); NOW.yaw = turnTo(FROM.yaw, TO.yaw, late(turn, 0.35, 0.95)); NOW.pitch = mix(wrap(FROM.pitch), 0, e);
          NOW.sit = TO.sit * late(turn, 0.6, 0.96); NOW.over = TO.over * late(turn, 0.5, 0.95); NOW.tuck = bell * 0.75 * (1 - NOW.over); NOW.air = Math.max(bell * 0.7, FROM.air * (1 - turn)) * (1 - NOW.sit); NOW.kick = FROM.kick * (1 - late(turn, 0, 0.3)); NOW.trail = FROM.trail * (1 - late(turn, 0, 0.3)); NOW.squat = Math.max(TO.squat * late(turn, 0.5, 1), 0.85 * late(turn, 0.86, 1) * (1 - TO.sit) * (1 - TO.over)); NOW.web = Math.max(FROM.web * (1 - late(turn, 0, 0.12)), TO.over * late(turn, 0.3, 0.5)); NOW.line = +(TO.over > 0 && turn > 0.4); NOW.hand = TO.over && turn > 0.5 ? 0 : FROM.hand; if (TO.over) NOW.A.copy(TO.A);
        } else { // a dip, a line out of his hand, and up
          const g = late(turn, quick, 1); for (const f of 'xyz') NOW[f] = mix(FROM[f], TO[f], g); NOW.y += Math.sin(Math.PI * g) * 0.5; NOW.yaw = turnTo(FROM.yaw, TO.yaw, late(turn, 0.05, 0.6)); NOW.s = mix(FROM.s, TO.s, g); NOW.sit = FROM.sit * (1 - late(turn, 0.12, 0.42)); NOW.over = FROM.over * (1 - late(turn, 0.15, 0.6)); NOW.pitch = mix(wrap(FROM.pitch), TO.pitch, g); NOW.squat = Math.max(FROM.squat * (1 - turn), 0.6 * Math.sin(Math.PI * clamp(turn / 0.42)) * (1 - FROM.sit)) * (1 - FROM.over * 0.5); NOW.air = Math.max(TO.air * g, 0.6 * bell); NOW.trail = TO.trail * late(turn, 0.3, 0.7); NOW.kick = TO.kick * late(turn, 0.4, 0.9); NOW.web = late(turn, 0.02, 0.16); NOW.line = +(turn > 0.1); NOW.hand = TO.hand;
        }
      }
      if (!still && !onFoot || turn < 1) { const x = v3.set(NOW.x, NOW.y + 1, NOW.z).project(camera).x, most = 1 - 1.7 / half; if (Math.abs(x) > most && Math.abs(x) < 3) { const m = camera.matrixWorld.elements, d = (Math.sign(x) * most - x) * -tmp.set(NOW.x, NOW.y + 1, NOW.z).applyMatrix4(camera.matrixWorldInverse).z / camera.projectionMatrix.elements[0], q = onFoot ? 1 - late(turn, 0.6, 1) : fresh || Math.abs(sx) > 1 ? 0 : 1; NOW.x += m[0] * d * q; NOW.y += m[1] * d * q; NOW.z += m[2] * d * q; } } // in the air he never leaves the screen
      if (!still && !onFoot) { // the hill comes up while he takes off: he stays in front of it and soon of what stands on it, at the same place on the screen
        const R = 1 / Math.max(curl.round.value, 1e-5), high = R + mix(dip, 0.3, late(turn, 0, 0.2)), o = tmp.copy(camera.position), d = v3.set(NOW.x, NOW.y, NOW.z).sub(o); o.x -= curl.mid.value; o.y += R;
        const m = camera.matrixWorld.elements, deep = -(d.x * m[8] + d.y * m[9] + d.z * m[10]), a = d.lengthSq(), b = o.dot(d), root = b * b - a * (o.lengthSq() - high * high), hill = root > 0 ? (-b - Math.sqrt(root)) / a : 1, q = Math.min(hill > 0 ? hill : 1, mix(1, Math.min(1, (c.dist - 3) / deep), late(turn, 0.05, 0.4))); if (q > 0 && q < 1) { d.multiplyScalar(q).add(camera.position); NOW.x = d.x; NOW.y = d.y; NOW.z = d.z; }
      }
      /* put him there */
      const hopK = clamp(jump / HOP), hop = hopK < 1 ? Math.sin(Math.PI * hopK) : 0, seated = NOW.sit; me.position.set(NOW.x, NOW.y + hop * 1.3 * NOW.s / SIZE, NOW.z); me.rotation.y = NOW.yaw; me.scale.setScalar(NOW.s); at.copy(me.position); thin.value = mix(0.15, 1, clamp((1.55 * NOW.s * camera.projectionMatrix.elements[5] * canvas.height / camera.position.distanceTo(at) - 90) / 90)); if (camX !== null && was.x) way = damp(way, clamp((at.x - was.x) / Math.max(dt, 0.001) / 6, -1, 1), 8, dt); was.copy(at);
      const eye = tmp.subVectors(camera.position, me.position), aside = wrap(Math.atan2(eye.x, eye.z) - NOW.yaw), lift = Math.atan2(eye.y - 2.4 * NOW.s, Math.hypot(eye.x, eye.z)), side = NOW.hand === 1 ? 1 : NOW.hand === -1 ? -1 : 0, up = 1 - NOW.over;
      rig.rotation.set(NOW.pitch, hopK < 1 ? Math.PI * 2 * ease(hopK) * dir : 0, NOW.over * (Math.PI - 0.0001) + NOW.roll + twist * 0.22 * up); rig.position.set(0, 1.1, 0).sub(v3.set(0, 1.1, 0).applyQuaternion(rig.quaternion)); if (NOW.over) { rig.rotation.y += Math.sin(t * 0.7) * 0.4 * NOW.over; rig.position.y += Math.sin(t * 1.1) * 0.12 * NOW.over; }
      const settled = calm(), bare = settled && ACT.sit > 0.95 && !(ACT.car && sets[mine].racing); // the mask comes off when he sits down with the reader
      you.pose({ go: NOW.go, way: NOW.way, air: Math.max(NOW.air, hop * (1 - seated)), cheer: NOW.cheer, beat: beat * (1 - NOW.web) * (1 - NOW.squat), eyes: doll?.eyes || 0, sit: seated, squat: NOW.squat, walk: NOW.walk, step: NOW.step, tuck: Math.max(NOW.tuck, hop * 0.5 * (1 - seated)), trail: NOW.trail * up, kick: NOW.kick * up, turnTo: clamp(aside, -1.3, 1.3) * mix(0.55, 0.3, NOW.walk) * up, lift: lift * mix(1, -0.6, NOW.over), drive: NOW.car * NOW.sit, mood: [Math.max(NOW.cheer, +(settled && settle < 1.4), +(hovered === grip)) * !doll?.on, +!!doll?.on, +(!onFoot || to !== null)], mask: still ? +!ACT.sit : bare ? 0 : 1, t: still ? 0 : t, dt });
      const hopping = hopK < 0.75 && !seated && turn === 1, shot = hopping ? late(hopK, 0, 0.15) * (1 - late(hopK, 0.6, 0.75)) : NOW.web; if (hopping) NOW.A.set(at.x, at.y + 14, at.z);
      const over = NOW.over > 0.5, first = hopping ? 1 : side || 1, swings = turn === 1 && !onFoot && !hopping, point = settled && sets[mine].act.point?.(), wide = 0.03 * Math.max(1, c.dist / 42); // first: the hand he hangs by
      if (over) { const o = 0.55 * NOW.s; bone.hips.getWorldPosition(low); low.z += 0.34 * NOW.s; you.hold(v3.copy(low).setY(low.y + o * 0.55).clone(), low.clone().setY(low.y + o * 1.25), shot * NOW.over, shot * NOW.over); me.updateWorldMatrix(true, true); you.wrist('R', low); NOW.A.x = low.x; ropes.frame(1, !doll?.on, low, NOW.A, wide, 0, t, dt); ropes.frame(-1, false, low, low, wide, 0, t, dt); HANDS[1].on = true; }
      else if (you.here) {
        for (const h of [1, -1]) {
          const q = HANDS[h], main = h === first && shot > 0.01, goal = main ? NOW.A : swings && ON.next && h !== first ? ON.B : point && h === (point.x > at.x ? 1 : -1) ? point : null, w = main ? shot : +!!goal; q.w = still ? w : damp(q.w, w, w > q.w ? 15 : 9, dt);
          if (goal) { tmp.subVectors(goal, at); q.way.lerp(tmp, q.w < 0.08 ? 1 : 1 - Math.exp(-(goal === point ? 9 : 18) * dt)); q.to = goal; } q.on = !doll?.on && !!goal && goal !== point && q.w > 0.5 && (!main || (hopping ? hopK > 0.05 : !!NOW.line));
        }
        you.hold(v3.addVectors(at, HANDS[1].way).clone(), tmp.addVectors(at, HANDS[-1].way).clone(), HANDS[1].w, HANDS[-1].w, point ? 0 : 1); me.updateWorldMatrix(true, true);
        for (const h of [1, -1]) { you.wrist(h === 1 ? 'L' : 'R', low); ropes.frame(h, HANDS[h].on, low, HANDS[h].to || low, wide, swings ? loose : 0, t, dt); }
      } twist = damp(twist, over ? 0 : HANDS[1].on - HANDS[-1].on, 8, dt);
      if (!still && you.here && !doll?.on) { const s = here(), hit = s.strike?.(grip.position.x - s.group.position.x, grip.position.y, grip.position.z); if (hit) { limp().fall(s, hit.v.multiplyScalar(0.75).add(v3.set(0, 3, 0)), hit.y); jump = 9; } }
      if (doll?.on) doll.frame(dt, t, k > 0.03 && j < 0);
      { const there = settled && ACT.words; page.material.opacity = still ? 0.26 * there : damp(page.material.opacity, there ? 0.26 : 0, there ? 8 : 20, dt); page.visible = page.material.opacity > 0.01; if (page.visible && there) { page.material.color.copy(C.shadow); page.quaternion.copy(camera.quaternion); page.position.copy(at).addScaledVector(camera.getWorldDirection(v3), 0.55); } const high = at.y + 1; pond.hole.value.set(at.x - high * tone.sunX / tone.sunY, at.z - high * tone.sunZ / tone.sunY, page.material.opacity / 0.26); }
      if (you.here) { me.updateWorldMatrix(true, true); you.scarf.blow(1, still ? 0 : t, dt); }
      /* what he stands on */
      sets.forEach((s, m) => { const x = at.x - PLACE[m], lying = down(); s.foot = lying ? (s.group.visible && doll.hips.y > 0.9 ? { x: doll.hips.x - PLACE[m], z: doll.hips.z } : null) : s.group.visible && onFoot && m === mine && turn === 1 && !doll?.on && ACT.air < 0.25 && !ACT.words && !ACT.over ? { x, z: at.z } : null; });
      grip.scale.setScalar(NOW.s); if (down()) { grip.quaternion.copy(doll.turn.chest); grip.position.copy(doll.hips).add(v3.set(0, -0.95 * NOW.s, 0).applyQuaternion(grip.quaternion)); at.copy(doll.hips); } else { grip.quaternion.identity(); grip.position.copy(at); if (you.here) { bone.hips.getWorldPosition(v3); v3.y -= 0.9 * NOW.s; grip.position.copy(v3); } } grip.updateMatrixWorld();
    } };
})();
/* what he says at the start, in a cloud: balls on springs, drawn as one smooth body that melts together (a small ray march, only over the cloud), with the words in front, always turned to the reader. It can be pulled about; clicked or hit it bursts and gathers again; it bursts too when he sets off */
const cloud = (() => {
  let lines = sets[0].act.says, small = false, wide = 1; // small: narrower, and on his other side
  const balls = [[0, 0, 0, 0.7], [-0.7, 0.02, 0, 0.62], [0.72, 0.02, 0, 0.64], [-0.42, 0.42, -0.1, 0.5], [0.38, 0.52, -0.1, 0.56], [-1.3, -0.1, -0.05, 0.46], [1.34, -0.12, -0.05, 0.47], [-0.4, -0.2, 0, 0.52], [0.45, -0.2, 0, 0.53], [-1.74, -0.86, 0.1, 0.16], [-2.08, -1.12, 0.15, 0.1]]
    .map(([x, y, z, r], i) => ({ x, x0: x, y, z, r, k: 60 + (i * 37 % 11) * 5, c: V(0, 0, 0), v: V(0, 0, 0) }));
  const m = many(scene, new T.RoundedBoxGeometry(1, 1, 1, 3, 0.5), balls.length, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })), front = new T.Group(); scene.add(front); m.visible = front.visible = false; // the balls themselves only cast the shadow
  const seen = { ball: { value: balls.map(() => [0, 0, 0, 0]).flat() }, hi: { value: new T.Color() }, lo: { value: new T.Color() } }, skin = new T.MeshBasicMaterial({ transparent: true, depthWrite: false });
  skin.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, seen); sh.vertexShader = 'varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
    sh.fragmentShader = `uniform vec4 ball[${balls.length}]; uniform vec3 hi, lo; varying vec2 q; const float K = .075;
      void main() {
        float near = 9.; for (int i = 0; i < ${balls.length}; i++) near = min(near, length(q - ball[i].xy) - ball[i].w); if (near > .25) discard;
        float z = 2.4, best = 9.; vec3 n = vec3(0., 0., 1.);
        for (int s = 0; s < 30; s++) {
          float sum = 0.; vec3 g = vec3(0.); for (int i = 0; i < ${balls.length}; i++) { if (ball[i].w < .01) continue; vec3 d = vec3(q, z) - ball[i].xyz; float l = length(d), w = exp((ball[i].w - l) / K); sum += w; g += w * d / l; }
          float far = -K * log(max(sum, 1e-30)); if (far < best) { best = far; n = normalize(g); } if (far < .004 || z < -1.6) break; z -= far;
        }
        float light = dot(n, normalize(vec3(.25, .8, .55))) * .5 + .5; gl_FragColor = vec4(mix(lo, hi, smoothstep(.2, .72, light)), 1. - smoothstep(.004, .004 + fwidth(q.x) * 1.6, best)); if (gl_FragColor.a < .01) discard;
      }`;
  };
  const body = new T.Mesh(new T.PlaneGeometry(8, 6.4), skin); body.frustumCulled = false; front.add(body);
  painters.push(() => { const dark = html.dataset.theme === 'dark'; seen.hi.value.setRGB(...(dark ? [0.9, 0.92, 1] : [1, 1, 1])); seen.lo.value.setRGB(...(dark ? [0.5, 0.55, 0.76] : [0.75, 0.8, 0.92])); });
  const words = decal(front, 2.5, 1, 0, (c, w, h) => { c.setTransform(1 / wide, 0, 0, 1, w / 2 * (1 - 1 / wide), 0); c.fillStyle = '#0b0c0e'; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((l, i) => { c.font = `600 ${h * 0.29}px "IBM Plex Sans", sans-serif`; c.fillText(l, w / 2, h * (0.33 + i * 0.36)); }); }, 768), fit = () => { small = innerWidth < 1024; wide = small ? 0.72 : 1; for (const b of balls) b.x = small ? -b.x0 * wide : b.x0; words.scale.x = wide; }; fit(); words.rotation.x = 0; words.position.set(0.02, 0.1, 0.02); words.renderOrder = 2; words.material.opacity = 0; words.castShadow = false;
  const hit = put(scene, new T.BoxGeometry(3.1, 1.7, 0.9), mat('block')); hit.visible = false; hit.userData.body = !still; const head = V(0, 0, 0), at = V(0, 0, 0), v = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), back = V(0, 0, 0), goal = V(0, 0, 0), face = V(0, 0, 0), off = V(0, 0, 0); let held = false, shown = 0, wait = 0.7, fresh = true, size = 1;
  const reach = out => { ray.setFromCamera(cursor, camera); const { origin: o, direction: d } = ray.ray; return out.copy(d).multiplyScalar((face.dot(at) - face.dot(o)) / face.dot(d)).add(o); };
  const burst = (x, y) => { if (!shown) return; shown = 0; wait = 1.1; held = false; for (const b of balls) { b.v.addScaledVector(side, b.x * 9 + (x || 0) + rnd() * 6 - 3).addScaledVector(up, b.y * 9 + (y || 0) + rnd() * 6).addScaledVector(back, rnd() * 5); } };
  hit.userData.click = () => still || burst(0, 2);
  return { hit, get on() { return shown === 1; }, grab() { held = true; camera.getWorldDirection(face); off.subVectors(at, reach(goal)); }, drop() { held = false; },
    frame(dt, t) {
      let talks = trip.talks(head); if (talks && talks !== lines) { if (!still && (shown || words.material.opacity > 0.02)) talks = null; else { lines = talks; fit(); words.userData.redraw(); fresh = true; wait = 0.2; } } side.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1); back.setFromMatrixColumn(camera.matrixWorld, 2);
      if (!talks) { if (shown) burst(3, 3); wait = Math.max(wait, 0.35); } else if ((wait -= dt) <= 0 || still) shown = 1;
      if (talks) { size = clamp(trip.size / 0.83, 0.9, 1.2); const [cx, cy] = (sets[near_set(head.x)]?.words?.tall && sets[near_set(head.x)].act.cloud) || (small ? [-1.35, 1.75] : [2.55, 1.15]); goal.copy(head).addScaledVector(side, cx * size).addScaledVector(up, cy * size + Math.sin(t * 1.3) * 0.07); }
      if (fresh && talks) { at.copy(goal); for (const b of balls) b.c.copy(head); fresh = false; } if (fresh) return;
      if (held) reach(goal).add(off); const n = Math.min(6, Math.ceil(dt / 0.017)), h = dt / n; let loose = 0;
      for (let q = 0; q < n; q++) { // the cloud hangs on a slow spring, its balls on quick ones: it lags, wobbles and settles
        if (still) at.copy(goal); else { v.addScaledVector(tmp.subVectors(goal, at), (held ? 160 : 34) * h).multiplyScalar(1 - (held ? 16 : 6) * h); at.addScaledVector(v, h); }
        for (const b of balls) { tmp.copy(at).addScaledVector(side, b.x * size).addScaledVector(up, (b.y + Math.sin(t * 1.7 + b.k) * 0.03) * size).addScaledVector(back, b.z * size).sub(b.c); if (still) b.c.add(tmp); else { if (shown) b.v.addScaledVector(tmp, b.k * h); b.v.multiplyScalar(1 - (shown ? 7.5 : 2.5) * h); b.c.addScaledVector(b.v, h); } }
      }
      let most = 0; balls.forEach((b, i) => { b.s = still ? shown : damp(b.s || 0, shown, shown ? 7 : 5, dt); most = Math.max(most, b.s); const fast = Math.min(b.v.length() * 0.02, 0.25), d = Math.max(b.r * 2 * size * b.s, 0.0001); if (i < 9) loose = Math.max(loose, tmp.copy(at).addScaledVector(side, b.x * size).addScaledVector(up, b.y * size).sub(b.c).length()); place(m, i, b.c.x, b.c.y, b.c.z, { sx: d * (1 + fast), sy: d * (1 - fast * 0.5), sz: d }); }); m.instanceMatrix.needsUpdate = true;
      m.visible = most > 0.02; m.castShadow = !trip.words; front.visible = m.visible; front.position.copy(shown ? balls[0].c : at); balls.forEach((b, i) => { tmp.subVectors(b.c, front.position).divideScalar(size); const o = seen.ball.value; o[i * 4] = tmp.dot(side); o[i * 4 + 1] = tmp.dot(up); o[i * 4 + 2] = tmp.dot(back); o[i * 4 + 3] = b.r * b.s; }); front.quaternion.copy(camera.quaternion); front.scale.setScalar(size); words.material.opacity = still ? shown : damp(words.material.opacity, shown && loose < 0.55 ? 1 : 0, shown ? 9 : 30, dt);
      hit.position.copy(at); hit.quaternion.copy(camera.quaternion); hit.scale.set(size * wide, size, size); hit.updateMatrixWorld();
      if (shown && !still && !held) { const u = sets[near_set(at.x)], o = u?.strike?.(at.x - u.group.position.x, at.y - 1, at.z); if (o) burst(o.v.dot(side), o.v.dot(up)); }
    },
  };
})();

/* between two stops he stays in the middle and the world moves round him: the ground curls up into a small planet and rolls under him, the old set goes over the horizon, the next one comes up, and when he lands it is flat again.
   Nothing is copied: the real sets are drawn somewhere else for a moment. All of it hangs on k, how far the reader has scrolled, so it runs backwards just as well */
const door = { haste: 0, was: null, az: null, w: 0, q: 0, k: 0 }; // haste: 1 on a jump over several stops, w: how round the world is, q: 0 the old colours, 1 the new ones
const soft_ = (k, a, b) => { const x = clamp((k - a) / (b - a)); return x * x * x * (x * (6 * x - 15) + 10); };
const curl = { round: { value: 0 }, near_: { value: 1 }, mid: { value: 0 } }; // round: 1 / radius of the planet, near_: how much closer the sets stand on it, mid: what is on top
const CURL = `uniform float round_, near_, mid; vec3 curl(vec2 p) { p *= near_; float l = length(p), a = min(l * round_, 2.6); return round_ < .0002 || l < .0001 ? vec3(p.x, 0., p.y) : vec3(p.x / l * sin(a) / round_, (cos(a) - 1.) / round_, p.y / l * sin(a) / round_); }\n`;
const bent = sh => Object.assign(sh.uniforms, { round_: curl.round, near_: curl.near_, mid: curl.mid });
/* the floor in rings, close together where the planet's edge is seen: a smooth edge, and every layer of the floor has the same corners */
const disc = (() => { const RINGS = 120, g = new T.PlaneGeometry(1, 1, phone ? 80 : RINGS, phone ? 140 : 200), p = g.attributes.position; for (let v = 0; v < p.count; v++) { const n = (p.getX(v) + 0.5) * RINGS, r = n < 100 ? n * 0.95 : 95 + (n - 100) ** 1.8, a = (p.getY(v) + 0.5) * Math.PI * 2; p.setXYZ(v, r * Math.cos(a), r * Math.sin(a), 0); } g.computeBoundingSphere(); return g; })();
/* every set bends with the ground: its materials learn the same curve, and long flat things get enough corners for it */
const BEND = `uniform float round_, mid; vec3 bend_(vec3 p) { vec2 d = vec2(p.x - mid, p.z); float l = length(d), a = min(l * round_, 2.6), R = 1. / round_; vec2 n = l > .0001 ? d / l : vec2(0.); return vec3(mid + n.x * sin(a) * (R + p.y), cos(a) * (R + p.y) - R, n.y * sin(a) * (R + p.y)); }\n`;
const bends = new WeakSet(), bendable = m => { if (bends.has(m) || m.isShaderMaterial) return; bends.add(m); const key = m.customProgramCacheKey(), was = m.onBeforeCompile; m.customProgramCacheKey = () => key + 'bend'; m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); bent(sh);
  const at = 'vec4 b_ = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nb_ = instanceMatrix * b_;\n#endif\nb_ = modelMatrix * b_;'; sh.vertexShader = BEND + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\nif (round_ > .0002) { ${at} mvPosition = viewMatrix * vec4(bend_(b_.xyz), 1.); gl_Position = projectionMatrix * mvPosition; }`).replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0\nif (round_ > .0002) worldPosition = vec4(bend_(worldPosition.xyz), 1.);\n#endif'); }; };
const shadowOf = new T.MeshDepthMaterial({ depthPacking: 3201 }); bendable(shadowOf);
const cut = new Map(), finer = (g, most) => { // the longest side of a triangle in two, until all are short enough; the same shape is cut once
  if (cut.get(g)?.[most]) return cut.get(g)[most]; const src = g.index ? g.toNonIndexed() : g, names = Object.keys(src.attributes), size = names.map(n => src.attributes[n].itemSize), wide = size.reduce((a, n) => a + n, 0), count = src.attributes.position.count, P = names.slice(0, names.indexOf('position')).reduce((a, _, i) => a + size[i], 0), tri = wide * 3;
  let todo = new Float32Array(count * wide * 2), left = 0, done = new Float32Array(count * wide * 4), full = 0; const more = (a, need) => { if (a.length >= need) return a; const b = new Float32Array(Math.max(need, a.length * 2)); b.set(a); return b; };
  for (let i = 0; i < count; i++) names.forEach((n, a) => { for (let c = 0; c < size[a]; c++) todo[left++] = src.attributes[n].getComponent(i, c); });
  const t = new Float32Array(tri), far = (p, q) => Math.hypot(t[p + P] - t[q + P], t[p + P + 1] - t[q + P + 1], t[p + P + 2] - t[q + P + 2]);
  while (left) { left -= tri; for (let c = 0; c < tri; c++) t[c] = todo[left + c]; const ab = far(0, wide), bc = far(wide, wide * 2), ca = far(wide * 2, 0), long = Math.max(ab, bc, ca);
    if (long <= most) { done = more(done, full + tri); done.set(t, full); full += tri; continue; }
    const p = long === ab ? 0 : long === bc ? wide : wide * 2, q = (p + wide) % tri; todo = more(todo, left + tri * 2); // p, q: the two ends of the longest side
    for (let k = 0; k < 2; k++) { todo.set(t, left); const end = left + (k ? p : q); for (let c = 0; c < wide; c++) todo[end + c] = (t[p + c] + t[q + c]) / 2; left += tri; } }
  const out = new T.BufferGeometry(), n = full / wide; let from = 0; names.forEach((name, a) => { const v = new Float32Array(n * size[a]); for (let i = 0; i < n; i++) for (let c = 0; c < size[a]; c++) v[i * size[a] + c] = done[i * wide + from + c]; from += size[a]; out.setAttribute(name, new T.BufferAttribute(v, size[a])); });
  cut.set(g, { ...cut.get(g), [most]: out }); return out; };
for (const s of sets) { s.group.traverse(m => { if (!m.isMesh) return; [m.material].flat().forEach(bendable); m.customDepthMaterial = shadowOf; if (m.geometry.type === 'PlaneGeometry' && m.geometry.parameters.width > 12) return; m.geometry.computeBoundingBox(); const d = m.geometry.boundingBox.getSize(V(0, 0, 0)), long = Math.max(d.x, d.z); const flat_ = m.geometry.type === 'PlaneGeometry'; if (flat_) [m.material].flat().forEach(q => { q.polygonOffset = true; q.polygonOffsetFactor = q.polygonOffsetUnits = -2; }); // a label lies on its key, also round the bend
  if (long > (flat_ ? 0.9 : 1.6) && long < 60) m.geometry = finer(m.geometry, long > 20 ? 2.6 : flat_ ? 0.6 : 0.9); }); await breath(); } cut.clear();
const shrunk = (j, w, phone_ = tall ? 0.66 : 1) => mix(1, (stops[j].dataset.stop === 'city' ? 0.36 : j === 0 ? 0.62 : 0.74) * phone_, w); // how small a set is in flight
const pieces = (() => {
  const M4 = camera.matrixWorld.constructor, Q = camera.quaternion.constructor, B = new M4(), D = new M4(), E = new M4(), q = new Q(), at = V(0, 0, 0), size = V(1, 1, 1), axis = V(0, 0, 1), free_ = new Set();
  const show = (j, w) => { const r = curl.round.value, mid = curl.mid.value, s = shrunk(j, w), X = PLACE[j], glow = Math.max(1 - w * 1.4, 0.0001);
    D.compose(at.set(mid + (X - mid) * curl.near_.value, 0, 0), q.identity(), size.setScalar(s)).multiply(B.makeTranslation(-X, 0, 0)); let root = null;
    sets[j].group.traverseVisible(m => { if (!m.isMesh) return; if (w > 0.02) { if (m.frustumCulled) { m.frustumCulled = false; free_.add(m); } } else if (free_.delete(m)) m.frustumCulled = true; if (m.geometry.type === 'PlaneGeometry' && m.geometry.parameters.width > 12) m.matrixWorld.multiply(B.makeScale(glow, glow, 1)); m.matrixWorld.premultiply(D); // a glow on the floor stays behind
      if (r < 0.0002 || bends.has([m.material].flat()[0])) return; // the car he drives came later and does not bend: it tilts as a whole
      let top = m; while (top.parent && top.parent !== sets[j].group) top = top.parent; if (root !== top) { root = top; at.setFromMatrixPosition(top.matrixWorld).applyMatrix4(D); const l = Math.hypot(at.x - mid, at.z), a = l * r, nx = l ? (at.x - mid) / l : 0, nz = l ? at.z / l : 0, x = at.x, z = at.z; E.compose(at.set(mid + nx * Math.sin(a) / r, (Math.cos(a) - 1) / r, nz * Math.sin(a) / r), q.setFromAxisAngle(axis.set(nz, 0, -nx), a), size.setScalar(1)).multiply(B.makeTranslation(-x, 0, -z)); } m.matrixWorld.premultiply(E); }); };
  return {
    on: false,
    ready(i, n, k) { this.on = !still && k > 0 && k < 1 && n !== i && door.haste < 0.4; if (!this.on && free_.size) { for (const m of free_) m.frustumCulled = true; free_.clear(); } },
    before(i, n, k, c, dt) {
      const w = this.on ? door.w : 0; curl.round.value = w * (tall ? 0.072 : 0.043); curl.near_.value = mix(1, tall ? 0.33 : 0.47, w); curl.mid.value = c.x; back_.m.position.x = c.x; heaven.frame(i, n, k, w, dt); if (!this.on) return;
      if (sets[n].last_) sets[n].last_.scale.setScalar(Math.max(0.0001, ease(clamp((k - 0.74) / 0.2)))); scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; show(i, w); show(n, w); sets[n].last_?.scale.setScalar(1); }, // last_: what comes only when he is there
    pick(x, y) { if (door.w < 0.03) return null; let best = null, near = 1; for (const s of sets) if (s.group.visible) for (const m of s.picks) { if (!m.visible || !(m.userData.body || m.userData.click)) continue; const b = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere), r = curl.round.value, mid = curl.mid.value; at.copy(b.center).applyMatrix4(m.matrixWorld); const l = Math.hypot(at.x - mid, at.z), a = l * r, nx = l ? (at.x - mid) / l : 0, nz = l ? at.z / l : 0, R = 1 / r + at.y; at.set(mid + nx * Math.sin(a) * R, Math.cos(a) * R - 1 / r, nz * Math.sin(a) * R); const far = at.distanceTo(camera.position), size_ = b.radius * m.matrixWorld.getMaxScaleOnAxis() / (far * Math.tan(camera.fov * Math.PI / 360) * 2); at.project(camera); const q = Math.hypot(((at.x + 1) / 2 - x) * W / H, (at.y + 1) / 2 - y) / size_; if (q < near) { near = q; best = m; } } return best; },
    after() { if (this.on) scene.matrixWorldAutoUpdate = true; },
  };
})();
/* the colours of the field, the same for the ground and the grass: a deep root, a light tip, patches of both */
/* soft noise, looked up in a small picture: working it out for every pixel of the sky was most of the work in a flight */
const noise = { value: (() => { const c = document.createElement('canvas'), g = c.getContext('2d'), n = 256; c.width = c.height = n; const d = g.createImageData(n, n), grey = new Uint32Array(d.data.buffer); for (let q = 0; q < n * n; q++) { const v = Math.sin((q % n) * 127.1 + (n - 1 - Math.floor(q / n)) * 311.7) * 43758.5453; grey[q] = 0xff000000 + Math.floor((v - Math.floor(v)) * 256) * 0x10101; } g.putImageData(d, 0, 0); const x = new T.CanvasTexture(c); x.wrapS = x.wrapT = 1000; x.minFilter = 1006; x.generateMipmaps = false; return x; })() };
const HAZE = 'uniform sampler2D noise; float haze(vec2 p) { vec2 i = floor(p), f = fract(p); return textureLod(noise, (i + f * f * (3. - 2. * f) + .5) / 256., 0.).r; }';
const FIELD = `float dice(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } ${HAZE}
    float patch_(vec2 p) { return haze(p * .09 + 3.) * .65 + haze(p * .23) * .35; }
    vec3 rich(vec3 c) { return max(mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.22), 0.); }
    vec3 dusty(vec3 c) { return mix(vec3(.5), c / max(max(c.r, c.g), max(c.b, .001)), .44); }
    vec3 root(vec3 c, float q) { return light * mix(mix(vec3(.17, .35, .13), vec3(.24, .43, .17), q), mix(vec3(.007, .025, .02), vec3(.013, .04, .029), q), dark); }
    float shadow(vec2 p, float t) { return 1. - .2 * smoothstep(.42, .72, haze(p * .045 + vec2(-t * .035, t * .008))); } // the shadow of a cloud drifts over the grass
    vec3 tip(vec3 c, float q) { return light * mix(mix(vec3(.28, .48, .20), vec3(.41, .60, .29), q), mix(vec3(.028, .1, .062), vec3(.055, .17, .1), q), dark); }`;
/* the skin of the planet, only there while it is round. The next section's colour comes over the horizon and rolls across it */
const globe = put(scene, disc, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { round_: curl.round, near_: curl.near_, mid: curl.mid, noise, much: { value: 0 }, go: { value: 0 }, t: { value: 0 }, dark: { value: 0 }, pokes: { value: [] }, orb: { value: V(0, 1, 0) }, light: { value: V(1, 1, 1) }, one: { value: new T.Color() }, two: { value: new T.Color() }, me: { value: V(0, 0, 0) }, him: { value: V(0, 0, 0) } },
  vertexShader: CURL + 'varying vec3 n, v; varying vec2 land; void main() { land = vec2(position.x + mid, -position.y); vec3 p = curl(vec2(position.x, -position.y)); float a = min(length(position.xy) * near_ * round_, 2.6); vec2 d = position.xy / max(length(position.xy), .001); n = vec3(d.x * sin(a), cos(a), -d.y * sin(a)); vec4 q = vec4(p + n * .035 + vec3(mid, 0., 0.), 1.); v = cameraPosition - q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
  fragmentShader: `uniform vec3 one, two, orb, light; uniform float much, go, t, dark; varying vec3 n, v; varying vec2 land;
    ` + FIELD + `
    void main() { vec3 m = normalize(n), eye = normalize(v); float rim = pow(1. - max(0., dot(m, eye)), 2.5), edge = mix(1.7, -1.7, go), turned_ = smoothstep(-.09, .09, m.x - edge + (haze(land * .6) - .5) * .12); vec4 o = vec4(mix(root(one, patch_(land)), root(two, patch_(land)), turned_), 1.); o.rgb = mix(o.rgb, mix(tip(one, .5), tip(two, .5), turned_), .35 * rim); o.rgb *= shadow(land, t);
      gl_FragColor = vec4(o.rgb, o.a * much);\n#include <colorspace_fragment>\n}` })); globe.castShadow = globe.receiveShadow = false; globe.frustumCulled = false; globe.renderOrder = -3;
/* the meadow: every blade is moved on the graphics card. It grows when he takes off and sinks back when he lands, and leaves room for the two sets */
const meadow = (() => {
  const small = innerWidth < 1024, N = small ? 15000 : 46000, F = small ? 240 : 560, WIDE = small ? 46 : 74, BACK = small ? -26 : -44, DEEP = small ? 60 : 84, u = { ...globe.material.uniforms, grow: { value: 0 }, wide: { value: WIDE }, half_: { value: sets.map(() => new T.Vector2()) }, thick: { value: small ? 1.5 : 1 } }, g = new T.Group(); g.visible = false; scene.add(g);
  const COMMON = `uniform vec3 one, two, me, him, orb, light; uniform vec4 pokes[5]; uniform vec2 half_[7]; uniform float round_, near_, mid, t, go, dark, grow, wide, thick; varying vec3 tone_; varying vec2 at_;\n` + FIELD + `
    struct Spot { vec2 p; vec3 pos, up, x, z; float free, turned; };
    Spot spot(vec4 a) { Spot s; s.p = vec2(mid + mod(a.x - mid + wide, 2. * wide) - wide, a.y); vec2 d = s.p - vec2(mid, 0.); float l = max(length(d), .001), b = min(l * near_ * round_, 2.6); s.up = vec3(d.x / l * sin(b), cos(b), d.y / l * sin(b)); s.pos = vec3(s.up.x, s.up.y - 1., s.up.z) / round_ + vec3(mid, 0., 0.); s.x = normalize(vec3(1., 0., 0.) - s.up * s.up.x); s.z = cross(s.x, s.up);
      float raw = floor(s.p.x / 64. + .5), j = mod(raw + .5, 7.) - .5; vec2 q = abs(vec2(s.p.x - raw * 64., s.p.y)) - half_[int(j + .5)]; float off = length(max(q, 0.)) + min(max(q.x, q.y), 0.); s.free = step(a.w * 2.6, off) * mix(.55, 1., smoothstep(2., 11., off)) * smoothstep(wide, wide - 6., abs(d.x));
      float edge = mix(1.7, -1.7, go); s.turned = smoothstep(-.004, .004, s.up.x - edge + (a.z - .5) * .22); return s; }
    vec3 wind(vec2 p, float r) { float gust = haze(p * vec2(.075, .05) - vec2(t * .42, t * .1)); gust = smoothstep(.25, .85, gust); vec2 l = vec2(.85, .22) * (.1 + .62 * gust) + .07 * vec2(sin(t * 1.7 + r * 6.3), cos(t * 1.3 + r * 9.)); // long gusts, and every blade a little by itself
      vec2 d = p - me.xy; l += d / (length(d) + 1.6) * me.z * .95 * exp(-dot(d, d) * .06); d = p - him.xy; l += d / (length(d) + .6) * him.z * .55 * exp(-dot(d, d) * .05);
      for (int n = 0; n < 5; n++) { vec4 w = pokes[n]; vec2 e = p - w.xy; float age = t - w.z, k = length(e) - age * 9.; l += e / (length(e) + .3) * w.w * .9 * smoothstep(-.01, .15, age) * exp(-age * .9) * step(age, 4.) * exp(-k * k * .1); } return vec3(l, gust); }\n`;
  const field = (geo, count, vertex, fragment, more = {}) => { const m = new T.InstancedMesh(geo, new T.ShaderMaterial({ uniforms: u, side: 2, vertexShader: COMMON + vertex, fragmentShader: 'uniform float dark, t; varying vec3 tone_; varying vec2 at_;\n' + fragment, ...more }), count), a = m.instanceMatrix.array; let x = 0.5, z = 0.5; for (let n = 0; n < count; n++) { x = (x + 0.7548776662) % 1; z = (z + 0.5698402909) % 1; a.set([(x + (rnd() - 0.5) * 0.004) * 2 * WIDE, BACK + z * DEEP, rnd(), rnd()], n * 16); } m.frustumCulled = false; m.castShadow = m.receiveShadow = false; g.add(m); return m; };
  const blade = new T.PlaneGeometry(1, 1, 1, phone ? 2 : 4).translate(0, 0.5, 0);
  field(blade, N, `void main() { vec4 a = instanceMatrix[0]; Spot s = spot(a); float q = patch_(s.p), y = position.y, tall_ = mix(.36, .66, a.w) * mix(.75, 1.1, q) * grow * s.free; vec3 w = wind(s.p, a.w); vec2 l = w.xy * tall_; float bow = min(dot(w.xy, w.xy), 1.6);
      vec3 eye = normalize(cameraPosition - s.pos), side = normalize(cross(s.up, eye)); float yaw = (a.z - .5) * 1.7; side = side * cos(yaw) + cross(s.up, side) * sin(yaw);
      vec3 p = s.pos + s.up * tall_ * y * (1. - .3 * bow * y) + (s.x * l.x + s.z * l.y) * y * y + side * position.x * .105 * thick * smoothstep(.0, .55, s.free) * smoothstep(0., .4, grow) * (1. - y * y * .92) * mix(.8, 1.25, a.z);
      vec3 c = mix(one, two, s.turned); float near = him.z * exp(-dot(s.p - him.xy, s.p - him.xy) * .22); tone_ = mix(root(c, q), tip(c, clamp(q * .55 + a.w * .25 + w.z * .4, 0., 1.)), y * y * (.55 + .45 * y)) * (1. - .28 * near) * shadow(s.p, t); tone_ += y * y * mix(vec3(.14, .12, .02), vec3(.012, .045, .034), dark) * pow(max(dot(-eye, orb), 0.), 5.); at_ = vec2(0.); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    `void main() { gl_FragColor = vec4(tone_, 1.);\n#include <colorspace_fragment>\n}`);
  const head = new T.PlaneGeometry(2, 2);
  field(head, F, `void main() { vec4 a = instanceMatrix[0]; Spot s = spot(a); float q = patch_(s.p), up_ = mix(.5, .74, a.w) * mix(.8, 1.1, q) * grow * s.free; vec3 w = wind(s.p, a.w); vec3 p = s.pos + s.up * up_ * (1. - .25 * min(dot(w.xy, w.xy), 1.6)) + (s.x * w.x + s.z * w.y) * up_;
      p += dark * (s.up * (.5 + 1.3 * (.5 + .5 * sin(t * .35 + a.w * 40.))) + s.x * sin(t * .5 + a.z * 30.) * .6 + s.z * cos(t * .4 + a.w * 20.) * .6) * grow; // by night they have left the grass
      vec4 v = viewMatrix * vec4(p, 1.); float big = mix(.09, .14, a.z) * mix(smoothstep(.5, .56, haze(s.p * .3 + 20.)), 1., dark) * mix(1., 1.15, dark) * thick * smoothstep(.2, 1., grow) * s.free; v.xy += position.xy * big; at_ = position.xy; vec3 c = mix(one, two, s.turned); tone_ = dark > .5 ? mix(c, vec3(1., .95, .75), .62) * (.25 + .75 * smoothstep(.2, .9, .5 + .5 * sin(t * (.7 + a.z) + a.w * 50.))) : light * (a.z < .7 ? vec3(.88, .85, .78) : mix(dusty(c), vec3(.95, .9, .82), .6)); gl_Position = projectionMatrix * v; }`,
    `void main() { float r = length(at_), k = atan(at_.y, at_.x), e = fwidth(r); if (dark > .5) { float a = smoothstep(.16 + e, .16 - e, r) + .4 * exp(-r * 4.) * smoothstep(1., .6, r); gl_FragColor = vec4(tone_ * a, a); } else { float petal = .62 + .34 * abs(cos(k * 2.5)), a = smoothstep(petal + e, petal - e, r); if (a < .5) discard; gl_FragColor = vec4(mix(tone_ * mix(.82, 1., smoothstep(.2, .7, r)), vec3(.85, .55, .2), smoothstep(.27 + e, .27 - e, r)), 1.); }\n#include <colorspace_fragment>\n}`, { transparent: true, depthWrite: false });
  field(head, small ? 60 : 90, `void main() { vec4 a = instanceMatrix[0]; float age, life = 7., much = 1.; vec2 from; if (a.w > .92) { life = 15.; float n = t / life + a.z * 9., id = floor(n); age = fract(n) * life; from = vec2(mid + (dice(vec2(id, a.z)) - .6) * wide * 1.1, mix(-4., 26., dice(vec2(a.z, id + 3.)))); } else { vec4 w = pokes[int(a.w / .92 * 4.99)]; age = t - w.z; much = w.w; from = w.xy + (vec2(a.z, fract(a.z * 7.31)) - .5) * 3.4; }
      if (age < 0. || age > life || much < .05) { gl_Position = vec4(9.); return; } float lift = fract(a.z * 13.7); Spot s = spot(vec4(from, a.z, a.w)); vec3 p = s.pos + s.up * (.4 + age * (.28 + .42 * lift) + .25 * sin(age * 1.1 + lift * 20.)) + s.x * (age * (.75 + .5 * a.z) + .3 * sin(age * .9 + a.z * 30.)) + s.z * .5 * sin(age * .7 + lift * 9.);
      vec4 v = viewMatrix * vec4(p, 1.); float lean = .5 * sin(age * .8 + a.z * 12.); vec2 q = position.xy; v.xy += mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * q * mix(.15, .23, lift) * thick; at_ = q; tone_ = vec3(smoothstep(0., .6, age) * smoothstep(life, life * .55, age) * grow); gl_Position = projectionMatrix * v; }`,
    `void main() { float r = length(at_ - vec2(0., .25)), k = atan(at_.x, at_.y - .25), e = fwidth(r), a; vec3 c; if (dark > .5) { r = length(at_); a = smoothstep(.13 + e, .13 - e, r) + .45 * exp(-r * 4.) * smoothstep(1., .5, r); c = vec3(1., .9, .6); } else { float hair = smoothstep(.2, 1., abs(cos(k * 9.))); a = smoothstep(.7, .3, r) * (.3 + .4 * hair) + .3 * exp(-r * 7.); float stem = smoothstep(.035 + e, .035, abs(at_.x)) * step(-.7, at_.y) * step(at_.y, .25); a = max(a, stem * .55); c = mix(vec3(.93, .93, .9), vec3(.42, .3, .2), step(at_.y, -.5) * stem); } gl_FragColor = vec4(c, a * tone_.x);\n#include <colorspace_fragment>\n}`, { transparent: true, depthWrite: false });
  /* land: how far a set really reaches; the others keep a wide edge */
  return { g, frame(w) { g.visible = w > 0.4; if (g.visible) back_.u.half_.value.forEach((h, j) => { const own = sets[j].land, k = shrunk(j, w, own ? undefined : 1) / curl.near_.value, [x, z] = [[6.5, 5.2], [5, 1]][j] || [0, 0]; u.half_.value[j].set((own ? own[0] : h.x) * k + x, (own ? own[1] : h.y) * k + z); }); u.grow.value = ease(clamp((w - 0.4) / 0.5)); } };
})();
const mouse_ = matchMedia('(hover: hover) and (pointer: fine)').matches;
/* the sky round it. By day a blue sky, pale at the horizon, with the sun and a balloon: one day from Work to Stack, it comes up behind the mountains on the left and goes down behind those on the right, and the light goes with it. By night the moon does the same, under northern lights in the colours of the two sections, stars at three depths, shooting stars */
const heaven = (() => {
  const four = () => ({ x: 0, y: 0, z: 0, w: 0, set(x, y, z, w) { Object.assign(this, { x, y, z, w }); }, toArray(to, i) { to[i] = this.x; to[i + 1] = this.y; to[i + 2] = this.z; to[i + 3] = this.w; } });
  const u = { inv: { value: camera.matrixWorld.clone() }, heart: { value: V(0, 0, 0) }, right: { value: V(1, 0, 0) }, up: { value: V(0, 1, 0) }, R: { value: 1 }, noise, whole: { value: 0 }, much: { value: 0 }, roll: { value: 0 }, t: { value: 0 }, side: { value: 0 }, top: { value: 2 }, res: { value: new T.Vector2(1, 1) }, one: globe.material.uniforms.one, two: globe.material.uniforms.two, go: globe.material.uniforms.go, wish: { value: Object.assign(four(), { z: -99, w: 1 }) }, orb: { value: four() }, hour: { value: V(0, 0, 0) }, valley: { value: null }, moon: { value: null }, low: { value: 0 }, near: { value: innerWidth < 1024 ? 0.72 : 1 }, there: { value: 0 } };
  const photo = (file, done) => fetch(new URL(file, import.meta.url)).then(r => r.blob()).then(b => createImageBitmap(b, { premultiplyAlpha: 'premultiply' })).then(pic => { const x = new T.CanvasTexture(pic); x.flipY = false; done(x); renderer.initTexture(x); }).catch(() => {}); // unpacked beside the page, not by it; so its first row is at the bottom
  photo('valley.webp', x => { x.wrapS = 1002; x.premultiplyAlpha = true; u.valley.value = x; u.there.value = 1; }); // without the picture there is only sky
  { const plain = document.createElement('canvas'), g = plain.getContext('2d'); plain.width = plain.height = 2; g.fillStyle = '#b9bbc2'; g.fillRect(0, 0, 2, 2); u.moon.value = new T.CanvasTexture(plain); photo('moon.webp', x => { u.moon.value = x; }); } // and a plain moon
  const HEAD = `uniform vec3 heart, right, up, one, two, hour; // hour: how low the sun is, how far gone, and 0 morning to 1 evening
       uniform vec4 wish, orb; uniform vec2 res; uniform float R, whole, much, roll, t, side, top, go, low, near, there; uniform sampler2D valley, moon; varying vec3 far;
      float dice(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      ${HAZE}
      vec4 place(vec2 c, out vec2 v, out float water) { v = vec2((c.x - .5) * res.x / res.y, c.y - low) / near; vec4 p = texture2D(valley, vec2((v.x + (roll - 3.) * .075) / 3.4 + .5, .425 - v.y / .8)); water = smoothstep(.7, .76, p.a) * smoothstep(.86, .8, p.a) * step(v.y, -.012); return vec4(pow(p.rgb / max(p.a, .001), vec3(2.2)), smoothstep(0., .72, p.a) * there * smoothstep(.335, .31, v.y)); }
      void over(inout vec4 to, vec3 c, float a) { a = clamp(a, 0., 1.); to = vec4(mix(to.rgb, c, a / max(a + to.a * (1. - a), .0001)), a + to.a * (1. - a)); }
      void main() {
        vec3 ray = normalize(far - cameraPosition), to = heart - cameraPosition, p = ray * dot(to, ray) - to; float r = length(p) / R; if (whole > .5 && r < .97) discard; float a = atan(dot(p, right), dot(p, up)); vec2 c = gl_FragCoord.xy / res, s = c * vec2(res.x / res.y, 1.); // r: 1 at the edge of the planet, a: round it, 0 on top
        float words = side < 0. ? mix(1., smoothstep(.3, .52, c.x), -side) : mix(1., smoothstep(.7, .48, c.x), side); words *= smoothstep(top + .01, top - .2, c.y);
        vec3 tint = mix(one, two, smoothstep(-.5, .5, a + mix(1.4, -1.4, 1. - go))); vec4 o = vec4(tint, 0.); float d = max(r - 1., 0.);`;
  const END = 'gl_FragColor = vec4(o.rgb, o.a * much);\n#include <colorspace_fragment>\n}';
  const lay = body => { const m = put(scene, new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: 'uniform mat4 inv; varying vec3 far; void main() { gl_Position = vec4(position.xy, .99999, 1.); vec4 p = inv * vec4(position.xy, 1., 1.); far = p.xyz / p.w; }', fragmentShader: HEAD + body + END })); m.castShadow = m.receiveShadow = false; m.frustumCulled = false; m.renderOrder = -20; m.visible = false; return m; };
  const day = lay(`
        vec2 f = (c - orb.xy) * vec2(res.x / res.y, 1.); f.y *= 1. + .1 * hour.x; float l = length(f), q = l / orb.z, by = exp(-pow((c.x - orb.x) * 1.7, 2.)), high = smoothstep(0., .85, d);
        vec3 warm = mix(vec3(.94, .70, .66), vec3(.95, .62, .50), hour.z), pale = mix(mix(vec3(.70, .79, .85), vec3(.80, .77, .81), hour.x), vec3(.72, .69, .79), hour.y);
        vec3 low_ = mix(mix(vec3(.68, .78, .84), mix(vec3(.80, .75, .77), warm, .25 + .75 * by), hour.x), vec3(.74, .55, .60), hour.y), mid = mix(mix(vec3(.46, .66, .82), vec3(.56, .64, .77), hour.x), vec3(.46, .47, .64), hour.y), top_ = mix(mix(vec3(.22, .45, .70), vec3(.27, .42, .65), hour.x), vec3(.23, .30, .50), hour.y);
        vec3 air = mix(low_, mix(mid, top_, smoothstep(.3, .95, high)), smoothstep(0., .5 + .15 * hour.x, high)); air = mix(air, tint, .04 * exp(-d * 7.)); air = mix(air, pale, .45 * (1. - words)); // blue above, pale or warm at the horizon, and paler behind a heading
        float veil = smoothstep(.5, .85, haze(vec2(a * 3.2 + roll * .9, r * 9.)) * .6 + haze(vec2(a * 8. + roll * 1.4 + t * .015, r * 24.)) * .4); air = mix(air, mix(vec3(.86, .88, .88), mix(vec3(.96, .76, .72), vec3(.98, .72, .54), hour.z), hour.x * (.4 + .6 * by)), veil * (.35 + .15 * hour.x) * exp(-d * 1.6)); o = vec4(air, 1.); // thin high cloud, lit from below when the sun is low
        if (orb.w > .01) { vec3 glow = mix(vec3(1., .95, .84), mix(vec3(1., .74, .58), vec3(1., .66, .36), hour.z), hour.x); float bars = smoothstep(.5, .8, haze(vec2(c.x * 5. + t * .01, c.y * 70.))) * hour.x; // the sun: light first, a disc only when it is low enough to look at
          over(o, glow, (mix(.26, .42, hour.x) * exp(-l * 2.8) + mix(.34, .5, hour.x) * exp(-l * 8.)) * orb.w * (1. - hour.y)); over(o, mix(vec3(1., .97, .88), vec3(1., .80, .48), hour.x), mix(.75, .8, hour.x) * exp(-max(q - .8, 0.) * mix(1.7, 2.3, hour.x)) * orb.w);
          { vec2 to_ = f / max(l, .001); float beam = smoothstep(.38, .8, haze(to_ * 4.5 + t * .05 + 9.) * .55 + haze(to_ * 12. - t * .04 + 30.) * .45); over(o, mix(glow, vec3(1., .92, .74), .5), beam * smoothstep(.02, .12, l) * exp(-l * 2.4) * mix(.12, .6, hour.x) * (1. - .8 * hour.y) * orb.w); } // sunbeams
          vec3 disc_ = mix(vec3(1., .99, .94), mix(vec3(1., .64, .30), vec3(1., .94, .64), smoothstep(-1.1, .5, f.y / orb.z)), hour.x); over(o, disc_, smoothstep(mix(1.25, 1.05, hour.x), mix(.45, .9, hour.x), q) * (1. - .22 * bars) * orb.w); }
        { vec2 v; float water; vec4 p = place(c, v, water); float drift = haze(vec2(v.x * 2. - t * .03, v.y * 7. + 4.)), lum = dot(p.rgb, vec3(.3, .6, .1)); p.rgb *= .94 * (1. - .16 * smoothstep(.45, .8, drift) * (1. - water));
          { float rock = hour.x * (1. - .5 * hour.y) * smoothstep(.0, .09, v.y) * (.6 + .4 * by), sunny = smoothstep(.42, .68, lum); p.rgb = mix(p.rgb, mix(vec3(.60, .54, .74), mix(vec3(1.10, .74, .70), vec3(1.14, .72, .60), hour.z), sunny) * lum * 1.08, .72 * rock); } // pink light on the snow, violet in its shade
          p.rgb *= mix(mix(vec3(1.), mix(vec3(1.02, .92, .88), vec3(1.05, .90, .78), hour.z), hour.x), vec3(.70, .68, .86), hour.y); p.rgb = mix(p.rgb, mix(low_, mid, .3), water * .6 * hour.x);
          p.rgb += water * ((haze(vec2(v.x * 9. + t * .12, v.y * 95. - t * .22)) - .5) * .07 + mix(vec3(1., .9, .7), vec3(1., .62, .34), hour.x) * (.16 + .3 * hour.x) * (1. - hour.y) * exp(-pow((c.x - orb.x) * 5., 2.)) * smoothstep(.35, .8, haze(vec2(v.x * 12. - t * .1, v.y * 110. - t * .25))) * orb.w);
          p.rgb += vec3(.13, .07, .02) * (.35 + hour.x) * (1. - hour.y) * exp(-pow((c.x - orb.x) * 2.2, 2.)) * smoothstep(-.3, .12, v.y) * orb.w; p.rgb = mix(p.rgb, pale, .5 * (1. - words)); p.rgb = mix(p.rgb, mix(vec3(1., .97, .9), vec3(1., .80, .52), hour.x), (.75 * exp(-l * 13.) + .34 * exp(-l * 4.5)) * hour.x * (1. - hour.y) * orb.w); over(o, p.rgb, p.a); // and its light runs over their edge
          over(o, mix(vec3(.76, .81, .84), low_, .7 * hour.x), .42 * smoothstep(.42, .85, haze(vec2(v.x * 2.6 - t * .045, v.y * 11. + 9.))) * exp(-pow((v.y - .012) / .03, 2.)) * there); } // slow mist at the foot of the mountains
        o.rgb += (dice(gl_FragCoord.xy) - .5) * .008; // a little grain, or the soft colours show rings
`), night = lay(`
        vec2 m = (c - orb.xy) * vec2(res.x / res.y, 1.); m.y *= 1. + .07 * hour.x; float ml = length(m), shone = orb.w * (1. - hour.y); vec3 beam_ = mix(vec3(.62, .73, 1.), vec3(1., .62, .30), hour.x); // the moon: silver when it is high, amber when it is low
        { float up_ = max(c.y - low, 0.); over(o, mix(mix(vec3(.03, .045, .085), vec3(.17, .075, .10), hour.x), vec3(.05, .055, .16), smoothstep(0., .3, up_)), (.6 + .3 * hour.x) * exp(-up_ * 4.2) * mix(.45, 1., words)); } // the last light, or the first
        float dot_ = max(1., res.y / 1000.) / res.y, band = dot(s - vec2(res.x / res.y * .5, .62), normalize(vec2(-.42, 1.))), milk = exp(-band * band * 40.); over(o, mix(tint, vec3(.5, .55, 1.), .6), milk * .07 * haze(s * 6.) * words);
        for (int n = 0; n < 3; n++) { float f = float(n), z = n == 0 ? 7. : n == 1 ? 14. : 26.; vec2 q = (s + vec2(roll * (.34 - f * .11), 0.)) * z, id = floor(q), g = (fract(q) - .5 - (vec2(dice(id + f), dice(id + 7.3 + f)) - .5) * .84) / z; float w = dice(id + 3.1 + f), lit = pow(w, 6.), l = length(g) / dot_, big = n == 0 ? 1.1 + 1.1 * lit : n == 1 ? .95 : .72, wink = .75 + .25 * sin(t * (.7 + w * 2.2) + w * 60.); // sizes in pixels: a star is a point, never a disc
          float shine = smoothstep(big + .7, big - .5, l) * (n == 0 ? 1. : n == 1 ? .75 : .42 + milk * .3) + (n == 0 ? lit * (.4 * exp(-l * .28) + .8 * exp(-min(abs(g.x), abs(g.y)) / dot_ * 1.6) * exp(-l * .2)) : 0.);
          over(o, mix(vec3(1.), mix(tint, vec3(.7, .82, 1.), .6), dice(id + 9.) * .5), shine * step(n == 0 ? .55 : n == 1 ? .5 : .62 - milk * .3, w) * wink * mix(.25, 1., words) * (1. - orb.w * exp(-max(ml - orb.z, 0.) * 11.))); } // moonlight drowns the stars next to it
        for (int n = 0; n < 2; n++) { float f = float(n), x = a * (2.2 + f) + f * 2.3 + roll * (1.1 - f * .3), at = 1.1 + f * .17 + .07 * sin(x * 1.9 + t * .16) + .02 * sin(x * 5.3 - t * .24), q = r - at, fold = .5 + .3 * sin(a * 3.1 + f * 2.4 + roll * 1.3 + t * .09) + .2 * sin(a * 6.7 - f * 1.7 - t * .13), rays = .5 + .3 * haze(vec2(a * 34. + fold * 5., t * .22 + f * 9.)) + .2 * haze(vec2(a * 90. + fold * 9., t * .3)), foot = smoothstep(-.05, .05, q), veil = foot * exp(-max(q, 0.) * (5. - f)) * rays * smoothstep(.02, .9, fold);
          vec3 low = mix(tint, vec3(1.), .18), high = mix(tint, vec3(.42, .25, 1.), .6); over(o, mix(low, high, smoothstep(0., .22, q)), veil * (.95 - f * .4) * mix(.12, 1., words)); }
        for (int n = 0; n < 4; n++) { float f = float(n), beat = 3.1 + f * 1.7, id = floor(t / beat + f * .37), go_ = fract(t / beat + f * .37) * beat / 1.1; if (n == 3) go_ = (t - wish.z) / 1.1; if (go_ > 1. || go_ < 0.) continue; float wide = res.x / res.y; vec2 from = vec2((.12 + .8 * dice(vec2(id, f))) * wide, .72 + .3 * dice(vec2(id, f + 5.))), way = normalize(vec2(dice(vec2(id, f + 2.)) < .5 ? -1. : 1., -.34 - .3 * dice(vec2(id, f + 3.)))), v; if (n == 3) { from = wish.xy; way = normalize(vec2(wish.w, -.42)); } v = s - from - way * go_ * .62; float back = -dot(v, way), off = abs(dot(v, vec2(-way.y, way.x))), trail = .2 * smoothstep(0., .25, go_), tail = step(0., back) * smoothstep(trail, 0., back), thin = max(.0016 * tail, .7 / res.y); over(o, vec3(1.), (tail * smoothstep(thin * 2., thin * .3, off) + exp(-dot(v, v) * 60000.) + .35 * exp(-length(v) * 130.)) * smoothstep(1., .6, go_) * mix(.35, 1., words)); }
        { vec2 to_ = m / max(ml, .001); float past = max(ml - orb.z, 0.), beam = smoothstep(.38, .8, haze(to_ * 4.5 + t * .04 + 9.) * .55 + haze(to_ * 12. - t * .03 + 30.) * .45);
          over(o, beam_, (mix(.05, .16, hour.x) * exp(-ml * 3.4) + mix(.2, .4, hour.x) * exp(-past * 15.) + .16 * exp(-past * 60.)) * shone); over(o, beam_, beam * smoothstep(0., .1, past) * exp(-ml * 4.2) * mix(.03, .34, hour.x) * shone * mix(.4, 1., words)); // its glow, and soft beams while it is low
          vec3 skin = pow(texture2D(moon, m / orb.z * vec2(.497, -.497) + .5).rgb, vec3(2.2)) * mix(vec3(1.12, 1.13, 1.16), mix(vec3(1.12, .52, .20), vec3(1.25, .86, .50), smoothstep(-1., .7, m.y / orb.z)), hour.x); float px = 1.2 / res.y;
          over(o, skin, smoothstep(orb.z + px, orb.z - px, ml) * orb.w); } // the real one, from NASA's maps: see tools/moon
        { vec2 v; float water; vec4 p = place(c, v, water); float l = dot(p.rgb, vec3(.3, .6, .1)); vec3 k = mix(vec3(.002, .005, .01), vec3(.05, .066, .11), pow(l, 1.5)) + p.rgb * vec3(.006, .02, .014); k = mix(k, tint * .03 + vec3(.012, .018, .034), .3 * smoothstep(-.2, .12, v.y)); k += water * (tint * .022 + vec3(.04, .052, .08) * haze(vec2(v.x * 9. + t * .12, v.y * 95. - t * .22)) + beam_ * (1. - hour.y) * mix(.45, .6, hour.x) * exp(-pow((c.x - orb.x) * 7., 2.)) * smoothstep(.45, .8, haze(vec2(v.x * 12. - t * .1, v.y * 110. - t * .25))) * orb.w); 
          { float peak = smoothstep(.02, .12, v.y), snow = smoothstep(.66, .92, l) * peak; k *= mix(1., mix(.5, 1.1, snow), peak); k += beam_ * snow * (.018 + mix(.15, .24, hour.x) * exp(-ml * mix(2.6, 4.2, hour.x))) * shone * mix(.45, 1., words); // moonlight on the snow
            k += beam_ * (.17 * exp(-ml * 11.) * smoothstep(-orb.z * 1.6, orb.z, m.y) + .02 * exp(-ml * 4.)) * mix(.4, 1., hour.x) * shone; } over(o, k, p.a);
          over(o, tint * .035 + vec3(.028, .038, .062) + beam_ * .035 * exp(-ml * 3.) * shone, .45 * smoothstep(.42, .85, haze(vec2(v.x * 2.6 - t * .045, v.y * 11. + 9.))) * exp(-pow((v.y - .012) / .03, 2.)) * there); }
        over(o, tint, .035 * exp(-d * 16.));
`);
  const ARC = [[0.36, 0.09], [0.45, 0.31], [0.51, 0.36], [0.55, 0.36], [0.57, 0.29], [0.8, 0.03], [0.84, -0.12], [0.36, 0.09]]; // where the sun stands when he leaves each stop: across the screen, and above the foot of the mountains
  /* what flies there, modelled from painted parts */
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: 2, fog: false }), sky_ = () => { const g = new T.Group(); g.visible = false; scene.add(g); return g; }, solid = (g, list) => { const m = new T.Mesh(join(list), paint); m.frustumCulled = false; g.add(m); return m; };
  const gore = (n, all) => { const g = new T.PlaneGeometry(1, 1, 3, 22), p = g.attributes.position, end = 2.42; for (let v = 0; v < p.count; v++) { const along = 0.5 - p.getY(v), a = (n + p.getX(v) + 0.5) / all * Math.PI * 2, f = Math.min(along / 0.8, 1) * end, low = Math.max(along - 0.8, 0) / 0.2, puff = 1 + 0.035 * Math.cos(p.getX(v) * Math.PI) * Math.sin(Math.min(f, 2)), rad = (low ? mix(Math.sin(end), 0.25, low) : Math.sin(f)) * puff; p.setXYZ(v, Math.cos(a) * rad, low ? Math.cos(end) - low * 0.62 : Math.cos(f), Math.sin(a) * rad); } g.computeVertexNormals(); return g; };
  const HUE = ['#4c5cff', '#ff6a5c', '#22a9cc', '#3cb56b', '#e6448c', '#7d52f5', '#4c5cff'], balloon = j => { const g = sky_(), post = (x, z) => new T.CylinderGeometry(0.014, 0.014, 0.5, 5).translate(x, -1.6, z); solid(g, [...Array.from({ length: 12 }, (_, n) => [gore(n, 12), n % 3 === 0 ? '#ffffff' : n % 3 === 1 ? HUE[j] : '#' + new T.Color(HUE[j]).lerp(new T.Color('#ffffff'), 0.45).getHexString()]), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => [post(x * 0.17, z * 0.17), '#7a5a3c']), [box(0.44, 0.32, 0.44, 0.07).clone().translate(0, -2.14, 0), '#c08a55'], [box(0.48, 0.07, 0.48, 0.03).clone().translate(0, -1.85, 0), '#8a5f38']]); return g; };
  const balloons = [], inv = camera.projectionMatrix.clone(), to = V(0, 0, 0), way = V(0, 0, 0), seen = V(0, 0, 0), todo = [() => meadow.g, () => day, () => night, () => globe, ...[0, 1, 2, 3, 4, 5].map(j => () => balloons[j] ||= balloon(j))];
  const land = (x, y) => { const R = 1 / curl.round.value; seen.set(x * 2 - 1, y * 2 - 1, 0.5).unproject(camera).sub(camera.position).normalize(); way.copy(camera.position).sub(u.heart.value); const b = way.dot(seen), h = b * b - way.dot(way) + R * R; if (h <= 0) return null; way.addScaledVector(seen, -b - Math.sqrt(h)).divideScalar(R); const a = Math.acos(clamp(way.y, -1, 1)), l = Math.hypot(way.x, way.z) || 1, far = a * R / curl.near_.value; return [curl.mid.value + way.x / l * far, way.z / l * far]; }; // where a point of the screen is on the planet
  /* physics of the sky, in screen heights: what is thrown flies on, falls back to the planet if it is heavy, bounces off it, off the others, off him and off the edges, and after a while drifts home. Sun and moon only follow the hand, and glide back */
  const things = [], thing = (key, kind, r, heavy, bounce) => { let o = things.find(o => o.key === key); if (!o) things.push(o = { key, kind, r, heavy, bounce, x: 0, y: 0, vx: 0, vy: 0, turn: 0, spin: 0, age: 0, state: 'home', show: 0, seen: 0, hit: { userData: { body: true } } }), o.hit.sky = o; return o; }, core = { x: 0, y: 0, r: 0 }, him = { x: 0, y: 0, vx: 0, vy: 0, on: false }; let held = null, wide = 1, stamp = 0;
  const wake = o => { if (o.state === 'home' || o.state === 'back') { o.state = 'loose'; } o.age = 0; }, mouse_ = () => [(cursor.x + 1) / 2 * wide, (cursor.y + 1) / 2];
  const settle_ = (o, hx, hy, show, w) => { o.hx = hx * wide; o.hy = hy; o.show = o.state === 'home' || tall ? show : Math.max(show, clamp(w * 1.6 - 0.2)); o.seen = stamp; if (o.state === 'home') { o.x = o.hx; o.y = o.hy; } return o; };
  const fly = dt => { const live = things.filter(o => o.seen === stamp && o.show > 0.05); for (const o of things) if (o.seen !== stamp) { o.state = 'home'; o.vx = o.vy = o.spin = 0; if (held === o) held = null; }
    const steps = Math.max(1, Math.min(5, Math.ceil(dt / 0.012))), q = dt / steps; for (let n = 0; n < steps && dt > 0; n++) for (const o of live) { if (o.state !== 'home') { o.age += q; o.turn += o.spin * q;
        if (o === held) { const [mx, my] = mouse_(), ax = o.x, ay = o.y; o.x += (mx + o.dx - o.x) * (1 - Math.exp(-24 * q)); o.y += (my + o.dy - o.y) * (1 - Math.exp(-24 * q)); o.vx = mix(o.vx, (o.x - ax) / q, 1 - Math.exp(-18 * q)); o.vy = mix(o.vy, (o.y - ay) / q, 1 - Math.exp(-18 * q)); o.spin = -o.vx * 2; o.age = 0; }
        else if (o.state === 'loose') { const dx = core.x - o.x, dy = core.y - o.y, l = Math.hypot(dx, dy) || 1; o.vx += dx / l * o.heavy * q; o.vy += dy / l * o.heavy * q; const drag = Math.exp(-(o.kind === 'balloon' ? 1.1 : o.kind === 'plane' ? 0.7 : 0.25) * q); o.vx *= drag; o.vy *= drag; o.spin *= Math.exp(-0.5 * q); o.x += o.vx * q; o.y += o.vy * q; if (o.age > 5) { o.state = 'back'; o.age = 0; } }
        else { const f = 1 - Math.exp(-Math.min(3.2, o.age * 1.6) * q); o.x += (o.hx - o.x) * f; o.y += (o.hy - o.y) * f; o.turn += (Math.round(o.turn / 6.283) * 6.283 - o.turn) * f; o.spin *= 0.98; if (Math.hypot(o.hx - o.x, o.hy - o.y) < 0.004) { o.state = 'home'; o.turn = o.spin = o.vx = o.vy = 0; } }
        const dx = o.x - core.x, dy = o.y - core.y, l = Math.hypot(dx, dy) || 1, deep = core.r + o.r - l; if (deep > 0 && o.state !== 'back' && o.kind !== 'moon') { const nx = dx / l, ny = dy / l, into = o.vx * nx + o.vy * ny; o.x += nx * deep; o.y += ny * deep; if (into < 0) { o.vx -= nx * into * (1 + o.bounce); o.vy -= ny * into * (1 + o.bounce); o.spin = -(o.vx * ny - o.vy * nx) / o.r * 0.4; } }
        if (o.state === 'loose' && o !== held) { if (o.x < o.r && o.vx < 0 || o.x > wide - o.r && o.vx > 0) { o.vx *= -o.bounce; o.spin *= -0.6; } if (o.y > 1 - o.r && o.vy > 0) o.vy *= -o.bounce; } }
      const knock = (px, py, r, vx, vy, push) => { const dx = o.x - px, dy = o.y - py, l = Math.hypot(dx, dy) || 0.001, deep = o.r + r - l; if (deep <= 0) return 0; const nx = dx / l, ny = dy / l, into = (o.vx - vx) * nx + (o.vy - vy) * ny; if (o !== held && (into < 0 || deep > 0.004)) { wake(o); o.x += nx * deep * push; o.y += ny * deep * push; if (into < 0) { o.vx -= nx * into * 1.75 * push; o.vy -= ny * into * 1.75 * push; o.spin += (rnd() - 0.5) * 6; } } return into < 0 ? into : 0; };
      if (o.kind === 'moon') continue; if (him.on && o.state !== 'back') knock(him.x, him.y, 0.045, him.vx, him.vy, 1);
      if (o.state === 'loose' || o === held) for (const b of live) if (b !== o && b.kind !== 'moon' && b.state !== 'back') { const dx = b.x - o.x, dy = b.y - o.y, l = Math.hypot(dx, dy) || 0.001, deep = b.r + o.r - l; if (deep <= 0) continue; const nx = dx / l, ny = dy / l, into = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny; if (b !== held) { wake(b); b.x += nx * deep / 2; b.y += ny * deep / 2; } if (o !== held) { o.x -= nx * deep / 2; o.y -= ny * deep / 2; } if (into > 0) { const j = into * 0.95; if (b !== held) { b.vx += nx * j; b.vy += ny * j; b.spin += (rnd() - 0.5) * 8; } if (o !== held) { o.vx -= nx * j; o.vy -= ny * j; } } } } };
  const touch = { pick(x, y) { if (!globe.visible) return null; x *= wide; let best = null, near = 9; for (const o of things) { if (o.seen !== stamp || o.show < 0.4 || (o.kind === 'moon' && (u.hour.value.y > 0.5 || land(x / wide, y)))) continue; const l = Math.hypot(o.x - x, o.y - y) / (o.r + 0.012); if (l < 1 && l < near) { near = l; best = o.hit; } } return best; },
    grab(m) { held = m.sky; wake(held); held.state = 'loose'; const [x, y] = mouse_(); held.dx = held.x - x; held.dy = held.y - y; }, drop() { if (held) { const v = Math.hypot(held.vx, held.vy), most = 2.6; if (v > most) { held.vx *= most / v; held.vy *= most / v; } held.age = 0; if (held.kind === 'moon') held.state = 'back'; } held = null; }, hop(m) { const o = m.sky; if (o.kind === 'moon') return; wake(o); o.vx += (rnd() - 0.5) * 0.5; o.vy += 0.55; o.spin = (rnd() - 0.5) * 14; },
    puff(x, y) { if (!globe.visible) return; const at = land(x, y); if (at) { pond.wave(at[0], at[1], 1.4); return; } // on the planet: a wave in its skin
      x *= wide; for (const o of things) { if (o.seen !== stamp || o.kind === 'moon') continue; const dx = o.x - x, dy = o.y - y, l = Math.hypot(dx, dy) || 0.01; if (l < 0.5) { wake(o); const f = 0.7 * (1 - l / 0.5); o.vx += dx / l * f; o.vy += dy / l * f; o.spin += (rnd() - 0.5) * 6; } } u.wish.value.set(x, y, u.t.value, rnd() < 0.5 ? -1 : 1); } }; // a click on the empty sky: a gust of wind, and by night a shooting star from there
  return { touch, time: () => u.t.value, prepare() { const next = todo.shift(); if (next) renderer.compileAsync(next(), camera, scene).catch(() => {}); return !!next; }, // one thing a frame, before he flies for the first time
    frame(i, n, k, w, dt = 0) { stamp++; const dark = html.dataset.theme === 'dark', on = w > 0.004; globe.visible = on; if (!on) meadow.frame(0); day.visible = on && !dark; night.visible = on && dark; for (const g of balloons) if (g) g.visible = false; if (!on) { fly(0); return; } wide = W / H; const e = ease(k), R = 1 / curl.round.value, g = globe.material.uniforms, el = camera.matrixWorld.elements, b = back_.u, t = b.t.value;
    g.t.value = t; g.dark.value = +dark; seen.set(u.orb.value.x * 2 - 1, u.orb.value.y * 2 - 1, 0.5).unproject(camera).sub(camera.position).normalize(); g.orb.value.copy(seen); g.pokes.value = pond.waves; g.much.value = w; meadow.frame(w); g.go.value = soft_(k, 0.18, 0.82); g.one.value.copy(palette(i).path); g.two.value.copy(palette(n).path);
    u.inv.value.copy(inv.copy(camera.projectionMatrix).invert()).premultiply(camera.matrixWorld); u.heart.value.set(curl.mid.value, -R, 0); u.right.value.set(el[0], el[1], el[2]); u.up.value.set(el[4], el[5], el[6]); u.R.value = R; u.much.value = clamp((w - 0.25) / 0.6); u.whole.value = +(w > 0.99); /* whole: the planet hides what is behind it */ u.t.value = t; u.roll.value = i + e; u.side.value = b.side.value * Math.max(1 - soft_(k, 0.08, 0.2), soft_(k, 0.62, 0.78)); u.top.value = b.top.value; u.res.value.copy(b.res.value);
    /* a place in the sky: a round the planet, far from its middle; whatever is there makes room for the next heading */
    to.set(curl.mid.value, -R, 0).sub(camera.position); const deep = to.length(); to.divideScalar(deep); const next = tall ? 0 : ({ left: -1, right: 1 })[sideOf(n)] || 0, room_ = ease(clamp((k - 0.34) / 0.14)), come = ease(clamp((w - 0.3) / 0.6));
    const spot = (a, far) => { const sin = Math.min(0.98, far * R / deep); way.copy(u.up.value).multiplyScalar(Math.cos(a)).addScaledVector(u.right.value, Math.sin(a)); way.addScaledVector(to, -way.dot(to)).normalize().multiplyScalar(sin).addScaledVector(to, Math.sqrt(1 - sin * sin)); seen.copy(way).add(camera.position).project(camera); const x = (seen.x + 1) / 2, y = (seen.y + 1) / 2, text = next ? clamp((next < 0 ? 0.62 - x : x - 0.38) / 0.12) : clamp((y - 0.5) / 0.1); return [x, y, come * (1 - room_ * text)]; };
    /* the planet and he himself, as the things up there meet them */
    seen.copy(u.heart.value).project(camera); core.x = (seen.x + 1) / 2 * wide; core.y = (seen.y + 1) / 2; way.copy(u.up.value); way.addScaledVector(to, -way.dot(to)).normalize(); { const sin = Math.min(0.98, R / deep); way.multiplyScalar(sin).addScaledVector(to, Math.sqrt(1 - sin * sin)).add(camera.position).project(camera); core.r = Math.hypot((way.x + 1) / 2 * wide - core.x, (way.y + 1) / 2 - core.y); u.low.value = core.y + core.r + (tall ? 0.005 : 0.02); }
    seen.set(trip.at.x, trip.at.y + 1.1, trip.at.z).project(camera); { const x = (seen.x + 1) / 2 * wide, y = (seen.y + 1) / 2; if (dt > 0) { him.vx = him.on ? clamp((x - him.x) / dt, -1.5, 1.5) : 0; him.vy = him.on ? clamp((y - him.y) / dt, -1.5, 1.5) : 0; } him.x = x; him.y = y; him.on = w > 0.25; }
    const step = tall ? 0.66 : 1, small = tall ? 0.62 : 1, hang = (g, o, size, depth = 75) => { g.visible = o.show > 0.01; way.set(o.x / wide * 2 - 1, o.y * 2 - 1, 0.5).unproject(camera).sub(camera.position).normalize(); const straight = -(el[8] * way.x + el[9] * way.y + el[10] * way.z); g.position.copy(camera.position).addScaledVector(way, depth / straight); g.scale.setScalar(size * o.show * depth * Math.tan(camera.fov * Math.PI / 360) * 2 * small); }, list = [];
    /* sun or moon: one way across the sky for the whole page, clear of every heading. The light comes from where it really is, so whoever pulls it down makes the evening */
    { const s = i + e, m = Math.min(ARC.length - 2, Math.floor(s)), q = s - m, at = f => mix(ARC[m][f], ARC[m + 1][f], q), size = tall ? 0.72 : 1, base = u.low.value + (tall ? 0.05 : 0), o = settle_(thing('orb', 'moon', 0.05, 0.3, 0.6), tall ? 0.2 + (at(0) - 0.36) * 1.25 : at(0), Math.min(base + at(1) * size, 0.9 - 64 / H), come, w), up = (o.y - base) / size, h = u.hour.value, q_ = w < 0.1 ? 1 : 1 - Math.exp(-6 * dt);
      const low = 1 - soft_(up, 0.12, 0.38), gone = 1 - soft_(up, -0.12, 0.08); h.x += (low - h.x) * q_; h.y += (gone - h.y) * q_; h.z += (soft_(o.x / wide, 0.42, 0.66) - h.z) * q_; o.r = (dark ? mix(0.062, 0.1, h.x) : mix(0.034, 0.052, h.x)) * (tall ? 0.78 : 1); list.push(() => { u.orb.value.set(o.x / wide, o.y, o.r, o.show); });
      if (dark) g.light.value.set(1, 1, 1); else g.light.value.set(mix(mix(1, 0.98, h.x), 0.66, h.y), mix(mix(1, 0.95, h.x), 0.72, h.y), mix(mix(1, 0.92, h.x), 0.95, h.y)); }
    if (!dark) { const others = stops.map((_, j) => j).filter(j => j !== i && j !== n && j < 6); [next > 0 ? [-0.56, 1.27, 0.042, -0.2] : [0.56, 1.27, 0.042, 0.2]].forEach(([a, far, size, drift], m) => { const j = others[(i * 2 + m) % others.length], g = balloons[j] ||= balloon(j), [x, y, s] = spot((a - (e - 0.5) * drift * 2) * step, far + Math.sin(t * 0.5 + m * 2) * 0.008), o = settle_(thing('balloon' + j, 'balloon', size * 1.1 * small, -0.03, 0.55), x, y, s, w); o.r = size * 1.1 * small; list.push(() => { g.rotation.set(Math.sin(t * 0.4 + m) * 0.05, t * 0.1 + m, Math.sin(t * 0.5 + m * 3) * 0.05 - clamp(o.vx * 0.5, -0.7, 0.7) + Math.sin(o.turn) * 0.3); hang(g, o, size, 75 + m * 4); }); });
    }
    { const at = mouse_ && land((wantX + 1) / 2, (1 - wantY) / 2), me = g.me.value, q = 1 - Math.exp(-7 * dt); if (at) { if (me.z < 0.05) { me.x = at[0]; me.y = at[1]; } me.x += (at[0] - me.x) * q; me.y += (at[1] - me.y) * q; } me.z = damp(me.z, at ? 1 : 0, 5, dt); g.him.value.set(curl.mid.value + (trip.at.x - curl.mid.value) / curl.near_.value, trip.at.z / curl.near_.value, clamp(1.6 - trip.at.y * 0.12)); }
    fly(dt); for (const f of list) f();
} };
})();
/* the floor is the page itself, with shadows on it. wave() sends rings through the lines drawn on it (back), the mouse bends them */
const song_ = document.querySelector('.song'); // bass(): how hard the song hits now, 0 to 1
const pond = (() => {
  const plane = disc, lay = (material, order = 0) => { const o = put(scene, plane, material); o.rotation.x = -Math.PI / 2; o.castShadow = false; o.renderOrder = order; return o; }, waves = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: -99, w: 0, toArray(to, i) { to[i] = this.x; to[i + 1] = this.y; to[i + 2] = this.z; to[i + 3] = this.w; } })); let now = 0; // waves: x, z, when, how strong
  const lid = lay(new T.MeshBasicMaterial({ colorWrite: false }), -5), shade = lay(new T.ShadowMaterial({ depthWrite: false })), hole = { value: V(0, 0, 0) }; lid.receiveShadow = false; // lid: what sinks into the floor is gone. hole: x, z, how much. No shadow there: his own belongs on the words he sits on, not on the floor far behind them
  const bend = 'vec3 at_ = curl(vec2(position.x, -position.y)); transformed = vec3(at_.x, -at_.z, at_.y);\n'; lid.material.onBeforeCompile = sh => { bent(sh); sh.vertexShader = CURL + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bend); }; lid.frustumCulled = shade.frustumCulled = false;
  shade.material.onBeforeCompile = sh => { bent(sh); sh.uniforms.hole = hole; sh.vertexShader = 'varying vec2 spot;\n' + CURL + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n spot = (modelMatrix * vec4(position, 1.)).xz;' + bend); sh.fragmentShader = 'uniform vec3 hole; varying vec2 spot;\n' + sh.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.a *= 1. - hole.z * (1. - smoothstep(2., 3.4, distance(spot, hole.xy)));'); };
  return { hole, waves, mouse: V(0, 0, 0), flat: [lid, shade], wave(x, z, w = 0.7) { if (!still && !paused) { const q = waves.pop(); Object.assign(q, { x, y: z, z: now, w }); waves.unshift(q); } },
    frame(c, t) { now = t; lid.position.set(c.x, 0.004, 0); shade.position.set(c.x, 0.01, 0); shade.material.opacity = tone.shade; shade.material.color.copy(C.shadow); } };
})();

/* the text of a stop rises word by word when the camera lands */
document.querySelectorAll('.stop h2').forEach(h => {
  let n = 0;
  const wrap = node => [...node.childNodes].forEach(c => {
    if (c.nodeType === 1) return wrap(c);
    c.replaceWith(...c.textContent.split(/(\s+)/).filter(Boolean).map(w => {
      if (/^\s+$/.test(w)) return w;
      const o = document.createElement('span'), i = document.createElement('span'); o.className = 'rise'; o.style.setProperty('--n', n++); i.textContent = w; o.append(i); return o;
    }));
  });
  wrap(h);
});

/* ------------------------------------------------------------------ scroll -> where we are */
let W = 0, H = 0, tops = [], free = [], tall = false, flat = false, clear_ = 0, pos = scrollY; // tall: text above the set, flat: a phone on its side, text beside it
const bars = document.querySelector('.nav__bar'), sideways = matchMedia('(max-width: 1023px) and (min-aspect-ratio: 6/5)');
const hero_el = document.querySelector('.hero'), hero_text = hero_el.querySelector(':scope > .wrap'), round_el = document.querySelector('.round'); let odo = 0;
function measure() {
  const w = innerWidth, h = root.clientHeight; if (!w || !h) return; // printing, or a frame that is not shown: keep the last size
  hero_el.classList.remove('is-round'); // on the way back its words are fixed to the screen: measure them where they belong
  const resized = w !== W || h !== H, turned = tops.length && w !== W && locate(pos); W = w; H = h; flat = sideways.matches; tall = W < 1024 && !flat; // h is the screen without the browser's bars, so they can slide away without a resize
  tops = stops.map(e => { const r = e.getBoundingClientRect(); return [r.top + scrollY, Math.max(0, r.height - H)]; });
  round = !still && round_el?.offsetHeight ? document.documentElement.scrollHeight - H : 0; { const q = hero_text.getBoundingClientRect(); hero_el.style.setProperty('--y0', q.top + scrollY + 'px'); hero_el.style.setProperty('--x0', q.left + 'px'); hero_el.style.setProperty('--w0', q.width + 'px'); }
  free = stops.map((el, i) => { // the room under each stop's text, with the browser's bars showing
    const under = el.querySelector('.stop__copy, .hero__c').getBoundingClientRect().bottom - (el.querySelector('.stop__pin') || el).getBoundingClientRect().top + 12;
    const hint = i ? null : el.querySelector('.hero__hint'), foot = i ? i === stops.length - 1 ? document.querySelector('.footer').offsetHeight : 12 : tall && hint.offsetHeight ? labelBox.clientHeight - hint.getBoundingClientRect().top + el.getBoundingClientRect().top + 12 : (hint.offsetHeight || -8) + 20;
    const low = labelBox.clientHeight - foot, high = Math.min(under, low - H * 0.2); return { under, fh: (low - high) / H, cy: (low + high) / 2 / H - 0.5 };
  });
  sets.forEach((s, i) => { const q = s.words; if (!q) return; const b = q.el.getBoundingClientRect(), top = (stops[i].querySelector('.stop__pin') || stops[i]).getBoundingClientRect().top, room = b.top - top + b.height * q.down - bars.getBoundingClientRect().bottom - 4, tallest = Math.min(clamp(H * 0.224, 110, 236), room / 0.8); q.tall = tall || flat || tallest < 84 ? 0 : tallest; });
  clear_ = tall ? labelBox.clientHeight - document.querySelector('.duty').offsetHeight - 30 : H; // on a phone the on-call button stands over the set: no labels under it
  hero_el.classList.toggle('is-round', back_home);
  if (resized) { renderer.setSize(W, H, false); camera.aspect = W / H; } dirty = true;
  if (turned) { const [top, len] = tops[turned.i], next = tops[turned.i + 1] || [round]; pos = top + len * turned.p + (turned.k ? turned.k * (next[0] - top - len) : 0); scrollTo({ top: pos, behavior: 'instant' }); } // turning the phone keeps your place
}
/* i: the stop, p: 0 to 1 through it, k: 0 to 1 on the way to the next */
function locate(y) {
  for (let i = 0; i < tops.length; i++) {
    const [top, len] = tops[i];
    const end = i === tops.length - 1; if (y <= top + len || (end && !round)) return { i, p: len ? clamp((y - top) / len) : +(y >= top), k: 0 };
    const next = end ? round : tops[i + 1][0]; if (end) return { i, p: 1, k: clamp((y - top - len) / (next - top - len)) }; if (y < next) return { i, p: 1, k: (y - top - len) / (next - top - len) };
  }
}
/* the part of the screen a stop leaves free for its set: share of width and height, and the shift from the centre */
const sideOf = i => { const side = stops[i].dataset.side; return tall ? '' : flat && side !== 'right' ? 'left' : side; };
const room = i => {
  const side = sideOf(i);
  if (tall) return { fw: 0.94, cx: 0, ...free[i] };
  if (flat) return { fw: 0.46, fh: 0.76, cx: side === 'left' ? 0.25 : -0.25, cy: 0.09 };
  if (W >= 1600 && (side === 'left' || side === 'right')) return { fw: 0.6, fh: 0.8, cx: side === 'left' ? 0.185 : -0.22, cy: 0.03 };
  if (side === 'left') return { fw: 0.56, fh: 0.8, cx: 0.205, cy: 0.03 };
  if (side === 'right') return { fw: stops[i].dataset.stop === 'layers' ? 0.48 : 0.54, fh: 0.8, cx: -0.23, cy: 0.03 };
  return i ? { fw: 0.8, fh: 0.46, cx: 0, cy: 0.18 } : H < 820 ? { fw: 0.92, fh: 0.47, cx: 0, cy: 0.235 } : { fw: 0.92, fh: 0.56, cx: 0, cy: 0.2 };
};
const shot = (i, p) => {
  const v = sets[i].view(p), r = room(i), tan = Math.tan(camera.fov * Math.PI / 360);
  return { ...v, ...r, x: v.x + PLACE[i], dist: Math.max(v.h / (2 * tan * r.fh), v.w / (2 * tan * camera.aspect * r.fw)) };
};
/* where the floor ends, in screen height (-1 to 1): under the text on a centred stop and on a tall screen, nowhere else */
/* the steps beside a set: the scroll through the stop is split evenly between them */
const tales = stops.map(el => [...el.querySelectorAll('.how > div')]);
tales.forEach((rows, i) => rows.forEach((r, n) => r.addEventListener('click', () => scrollTo({ top: tops[i][0] + tops[i][1] * (n + 0.5) / rows.length, behavior: still ? 'instant' : 'smooth' }))));
const tell = (i, p) => {
  const rows = tales[i], n = Math.min(rows.length - 1, Math.floor(p * rows.length)); if (!rows.length || sets[i].step === n) return;
  sets[i].step = n; rows.forEach((r, j) => r.classList.toggle('is-on', j === n)); const list = rows[n].parentNode.style; list.setProperty('--y', rows[n].offsetTop + 'px'); list.setProperty('--k', (n + 1) / rows.length);
};
/* dragging the floor turns the view, all the way round if you like; scrolling on brings it back. a: degrees round the set, e: up and down, v: how fast it still turns */
const orbit = { w: 1, a: 0, e: 0, v: 0, home: false, from: null }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const swing = dt => {
  if (orbit.from?.on) return; if (still) orbit.v = 0; orbit.a = wrap((orbit.a + orbit.v * dt) * Math.PI / 180) * 180 / Math.PI; orbit.v = damp(orbit.v, 0, 2.4, dt);
  if (orbit.home) { orbit.v = 0; orbit.a = still ? 0 : damp(orbit.a, 0, 4.5, dt); orbit.e = still ? 0 : damp(orbit.e, 0, 4.5, dt); if (Math.abs(orbit.a) + Math.abs(orbit.e) < 0.05) { orbit.a = orbit.e = 0; orbit.home = false; } }
};
/* on the way to a set with another colour, that colour spreads over the page from under him; behind him it runs back in */
const wash = document.createElement('i'), bar = document.querySelector('meta[name="theme-color"]'); wash.className = 'wash'; root.before(wash); let paper = '', over = null;
painters.push(() => { paper = ''; });
const navBar = document.querySelector('.nav'), route = document.querySelector('.route'), hues = []; let hue = ''; painters.push(() => { hues.length = 0; });
const spill = (i, n, k) => {
  const a = palette(i).paper, b = palette(n).paper, above = !!sets[k > 0.5 ? n : i].words;
  if (a !== paper) { paper = a; html.style.setProperty('--page', a); } if (above !== over) { over = above; html.classList.toggle('is-over', above); }
  wash.style.visibility = a !== b && k > 0 ? 'visible' : 'hidden'; if (k > 0) { wash.style.backgroundColor = b; wash.style.opacity = door.q.toFixed(3); } const near_ = k > 0.5 ? b : a; if (bar.content !== near_) bar.content = near_;
  if (!hues.length && html.classList.contains('is-drawn')) for (const el of stops) hues.push(new T.Color(getComputedStyle(el).getPropertyValue('--accent').trim()));
  if (hues.length) { const h = '#' + tint.copy(hues[i]).lerp(hues[n], door.q).getHexString(); if (h !== hue) navBar.style.setProperty('--hue', hue = h); } route.go?.(i === stops.length - 1 && k > 0 ? tops[i][0] * (1 - ease(k)) : pos);
};
/* on the clean floor things also darken it where they touch it: the set seen from below, by nearness, blurred. Four small passes */
const ground = (() => {
  const S = 20, HIGH = 2.4, size = phone ? 256 : 512, target = () => new T.WebGLRenderTarget(size, size), a = target(), b = target(), eye = new T.OrthographicCamera(-S, S, S, -S, 0, HIGH); eye.rotation.x = Math.PI / 2;
  const near = new T.MeshDepthMaterial({ side: 2 }); near.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4(0., 0., 0., pow(1. - fragCoordZ, 1.6));'); };
  const blur = new T.ShaderMaterial({ depthTest: false, uniforms: { map: { value: null }, by: { value: new T.Vector2() } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D map; uniform vec2 by; varying vec2 u; void main() { float a = 0., w = 0.; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 15.); a += texture2D(map, u + by * float(i)).a * k; w += k; } gl_FragColor = vec4(0., 0., 0., a / w); }' });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), blur), room = new T.Scene(); quad.frustumCulled = false; room.add(quad);
  const out = put(scene, new T.PlaneGeometry(2 * S, 2 * S), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: a.texture }, dark: { value: new T.Color() }, much: { value: 0 } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D map; uniform vec3 dark; uniform float much; varying vec2 u; void main() { vec2 e = smoothstep(0., .12, u) * smoothstep(1., .88, u); gl_FragColor = vec4(dark, texture2D(map, vec2(u.x, 1. - u.y)).a * much * e.x * e.y);\n#include <colorspace_fragment>\n}' })); out.rotation.x = -Math.PI / 2; out.castShadow = out.receiveShadow = false; out.renderOrder = 1;
  const flat = [out, ...pond.flat];
  return { frame(c, rest) {
    const much = 0.5 * clamp(1 - door.w * 9); out.visible = much > 0; if (!much || rest) return; // in flight nobody sees it
    out.visible = false; const seen = flat.map(o => o.visible), back = scene.background; flat.forEach(o => { o.visible = false; }); eye.position.set(c.x, 0.015, c.z); out.position.set(c.x, 0.018, c.z);
    const fog = scene.fog; scene.fog = null; scene.overrideMaterial = near; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(a); renderer.clear(); renderer.render(scene, eye); scene.overrideMaterial = null; scene.fog = fog; flat.forEach((o, i) => { o.visible = seen[i]; });
    for (const r of [2.2, 1]) for (const [from, to, x, y] of [[a, b, r, 0], [b, a, 0, r]]) { blur.uniforms.map.value = from.texture; blur.uniforms.by.value.set(x / size, y / size); renderer.setRenderTarget(to); renderer.render(room, eye); }
    renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true; out.material.uniforms.dark.value.copy(C.shadow); out.material.uniforms.much.value = much; out.visible = true;
  } };
})();
/* ------------------------------------------------------------------ the background: drawn on the floor itself, in one piece; kind 1 is window light, 2 ripples, 3 the thin lines in use */
const BG = 3;
const back_ = {}; const back = (() => {
  const half = [[8.6, 3.4], [5.6, 3.2], [5.2, 3.6], [8.6, 8.6], [13, 2.4], [6.4, 2.8], [5.5, 3]], u = { t: { value: 0 }, kind: { value: BG }, res: { value: new T.Vector2() }, side: { value: 0 }, top: { value: 2 }, fog: { value: new T.Vector2() }, much: { value: 0 }, line: { value: new T.Color() }, dark: { value: new T.Color() }, hot: { value: new T.Color() }, round_: curl.round, near_: curl.near_, mid: curl.mid, lit: { value: 0 }, glow: { value: 0 }, loud: { value: 0 }, pokes: { value: pond.waves }, him: { value: V(0, 0, 0) }, mouse: { value: pond.mouse }, half: { value: half.map(h => new T.Vector2(...h)) }, rocks: { value: Array.from({ length: 28 }, () => new T.Vector3(0, 0, -99)) }, ping: { value: new T.Vector3(0, 0, -99) } };
  const m = put(scene, disc, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u,
    vertexShader: CURL + 'varying vec3 w; varying float far; void main() { vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; if (round_ > .0002) { vec3 c = curl(vec2(q.x - mid, q.z)); q.xyz = vec3(c.x + mid, c.y + q.y, c.z); } q = viewMatrix * q; far = -q.z; gl_Position = projectionMatrix * q; }',
    fragmentShader: `uniform float round_, t, kind, side, top, much, lit, glow, loud; uniform vec4 pokes[5]; uniform vec3 him, mouse; uniform vec2 res, fog, half_[7]; uniform vec3 rocks[28]; uniform vec3 line, dark, hot, ping; varying vec3 w; varying float far;
      float pane(vec2 p, vec2 h, float s) { vec2 d = abs(p) - h; return smoothstep(s, -s, max(d.x, d.y)); }
      void main() {
        float raw = max(floor(w.x / 64. + .5), 0.), j = mod(raw + .5, 7.) - .5; vec2 p = vec2(w.x - raw * 64., w.z), h = half_[int(j + .5)], c = gl_FragCoord.xy / res;
        float words = side < 0. ? mix(1., smoothstep(.3, .56, c.x), -side) : mix(1., smoothstep(.7, .44, c.x), side); words *= smoothstep(top + .01, top - .2, c.y);
        float keep = (1. - smoothstep(fog.x, fog.y, far)) * much; vec3 col = line; float a = 0.;
        if (kind < 1.5) {
          float turn = side > 0. ? 1. : -1., sway = sin(t * .22) * .35; vec2 q = vec2(p.x * turn, p.y + 1.); q = vec2(q.x * .86 + q.y * .5, q.y * .86 - q.x * .5); q.x += sway + q.y * .16; float glass = 0.;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) glass += pane(q - vec2(float(x) * 6.6, float(y) * 8.4), vec2(2.85, 3.75), .18 + .05 * abs(q.y));
          float near = exp(-dot(p, p) / 620.); col = mix(dark, vec3(1.), clamp(glass, 0., 1.)); a = mix(.1, lit, clamp(glass, 0., 1.)) * near;
        } else {
          vec2 d2 = abs(p) - h; float r = 1.6, d = length(max(d2 + r, 0.)) + min(max(d2.x + r, d2.y + r), 0.) - r; if (kind > 2.5) for (int n = 0; n < 4; n++) { vec3 k = rocks[int(j + .5) * 4 + n]; float q = length(p - k.xy) - k.z, m = clamp(.5 + .5 * (q - d) / 4., 0., 1.); d = mix(q, d, m) - 4. * m * (1. - m); } float v = d / 2.5 - t * .1, rings = 0., near = mouse.y * exp(-dot(w.xz - mouse.xz, w.xz - mouse.xz) * .06), under = him.z * exp(-dot(w.xz - him.xy, w.xz - him.xy) * .07);
          for (int n = 0; n < 5; n++) { vec4 o = pokes[n]; float age = t - o.z, g = distance(w.xz, o.xy) - age * 10., env = o.w * smoothstep(-.01, .12, age) * exp(-age * 1.15) * step(age, 4.), s = g / 1.9, e = fwidth(s); v += env * .55 * sin(g * .9) * exp(-g * g * .05); rings += env * (1. - smoothstep(e * .8, e * 2.2, .5 - abs(fract(s) - .5))) * smoothstep(.9, .1, g) * exp(min(g, 0.) * .3) * smoothstep(.6, .3, e); }
          v += near * .28 + loud * .3 * sin(d * .55 - t * 2.4) * exp(-max(d, 0.) / 16.); float f = fwidth(v), l = abs(fract(v) - .5);
          a = (1. - smoothstep(f * .7, f * 1.9, .5 - l)) * smoothstep(.55, .2, f) * smoothstep(-.1, .8, d) * exp(-max(d, 0.) / 11.) * .62;
          float ring = d - (t - ping.z) * 11., wave = exp(-ring * ring / 3.) * exp(-max(d, 0.) / 13.) * step(ping.z, t); float heat = clamp(wave * .8 + near * .9 + under + rings * 2. + loud * .55 * exp(-max(d, 0.) / 9.), 0., 1.); col = mix(line, hot, heat); a = min(1., a * (1. + wave * .5 + heat * .7) + rings * .85); float pool = glow * (.13 * exp(-max(d, 0.) / 8.) + .16 * under), all_ = a + pool * (1. - a); col = mix(hot, col, a / max(all_, .001)); a = all_;
        }
        if (round_ > .0002) a *= 1. - smoothstep(0., .012, round_); gl_FragColor = vec4(col, a * keep * words);
        #include <colorspace_fragment>
      }`.replace('half_[7]', 'half_[7]') })); u.half_ = u.half; delete u.half;
  m.rotation.x = -Math.PI / 2; m.position.set(GAP * (stops.length - 1) / 2, 0.008, 0); m.castShadow = m.receiveShadow = false; m.frustumCulled = false; m.layers.set(1); m.renderOrder = -1; let next = 1.5;
  back_.rocks = u.rocks.value; back_.u = u; back_.m = m; return t => {
    m.visible = curl.round.value < 0.012; u.kind.value = BG; // its lines have faded out in flight
    const { i, p, k } = locate(pos), sign = j => ({ left: -1, right: 1 })[sideOf(j)] || 0; if (t > next) { next = t + 5; u.ping.value.z = t; }
    u.t.value = still ? 0 : t; u.glow.value = tone.glow; u.loud.value = still ? 0 : damp(u.loud.value, song_?.bass?.() || 0, 9, 1 / 60); u.him.value.set(trip.at.x, trip.at.z, 0.55 * clamp(1.5 - trip.at.y * 0.5)); u.much.value = 1; u.side.value = tall ? 0 : mix(sign(i), sign((i + 1) % stops.length), ease(k)); { const top = j => sign(j) && !tall ? 1.4 : 1 - free[j].under / H; u.top.value = mix(top(i), top((i + 1) % stops.length), ease(k)); } u.res.value.set(renderer.domElement.width, renderer.domElement.height); u.fog.value.set(scene.fog.near, scene.fog.far); u.line.value.copy(C.line); u.dark.value.copy(C.shadow); u.hot.value.copy(C.path); const y = C.page.r * 0.3 + C.page.g * 0.5 + C.page.b * 0.2; u.lit.value = y > 0.75 ? 0.95 : y > 0.35 ? 0.3 : y > 0.1 ? 0.11 : 0.05;
  };
})();
/* one or two real things in every section, modelled from painted parts, in both themes. What would stand behind the text sinks away */
const yard = []; const garden = (() => {
  let visits = 0; fetch('https://shain.prajanova.com/api/visits').then(r => r.json()).then(v => { visits = +v.visits || 0; }).catch(() => {}); // api/visits.mjs, for the page on GitHub too; without an answer the laptop only types
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: 2 }), glow = new T.MeshBasicMaterial({ vertexColors: true }), dark = () => html.dataset.theme === 'dark'; painters.push(() => paint.color.set(dark() ? '#a9b4da' : '#ffffff'));
  const late = (x, a, b) => ease(clamp((x - a) / (b - a))), W_ = '#ffffff', INK = '#2a3147', STEEL_ = '#b9c4da', MINT_ = '#35d6a4', BLUE_ = '#3442f2', soft = (w, h, d, r, x = 0, y = 0, z = 0) => box(w, h, d, r).clone().translate(x, y, z), lying = (r, l, x = 0, y = 0, z = 0, n = 20) => new T.CylinderGeometry(r, r, l, n).rotateX(Math.PI / 2).translate(x, y, z);
  const add = (parent, list, x = 0, y = 0, z = 0, material = paint) => { const m = new T.Mesh(join(list), material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = material === paint; parent.add(m); return m; }, joint = (parent, x, y, z) => { const o = new T.Group(); o.position.set(x, y, z); parent.add(o); return o; };
  const screen = (parent, w, h, x, y, z, draw) => { const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w); const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map })); m.position.set(x, y, z); parent.add(m); const show = (...a) => { draw(c.getContext('2d'), c.width, c.height, ...a); map.needsUpdate = true; }; show(0); return show; };
  const slab = (c, x, y, w, h, r, fill) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  const MAKE = {
    /* Start: a laptop where code is being typed, under the number of visits once it is known */
    laptop(g) {
      add(g, [[soft(3.3, 0.16, 2.2, 0.06), '#dfe6ff'], ...Array.from({ length: 44 }, (_, i) => [b_(0.2, 0.035, 0.2, -1.25 + (i % 11) * 0.25, 0.16, -0.62 + Math.floor(i / 11) * 0.26), i % 13 === 5 ? BLUE_ : '#46527a']), [b_(1, 0.012, 0.55, 0, 0.16, 0.72), '#c5cff5']]);
      const lid = joint(g, 0, 0.14, -1.05); lid.rotation.x = -0.24; add(lid, [[soft(3.3, 2.15, 0.1, 0.045), '#dfe6ff'], [b_(3.1, 1.95, 0.012, 0, 0.1, 0.05), '#161b2e']]);
      const rows = [[0, 5, 3], [1, 3, 6, 2], [1, 7], [2, 4, 5], [2, 2, 8], [1, 3], [0, 2], [0, 4, 4], [1, 6, 3], [1, 2, 5, 3], [0, 2]], tones = ['#8d98ff', '#5ff0c4', '#ff9d91', '#dfe4ff'], all = rows.reduce((n, r) => n + r.slice(1).reduce((a, b) => a + b), 0);
      const show = screen(lid, 2.96, 1.78, 0, 1.08, 0.064, (c, w, h, typed) => { c.fillStyle = '#161b2e'; c.fillRect(0, 0, w, h); const top = visits ? 114 : 12; if (visits) { c.fillStyle = '#ffffff'; c.font = '600 66px "IBM Plex Sans", sans-serif'; c.fillText(visits.toLocaleString('en-US'), 14, 64); c.fillStyle = '#5ff0c4'; c.font = '500 30px "IBM Plex Sans", sans-serif'; c.fillText(visits === 1 ? 'visit' : 'visits', 16, 98); } let left = typed; rows.some((r, i) => { let x = 16 + r[0] * 16; const y = top + i * 13; if (y > h - 10) return true; for (const [n, k] of r.slice(1).entries()) { const m = Math.min(k, left); if (m > 0) slab(c, x, y, m * 11, 7, 3, tones[(i + n) % 4]); x += m * 11 + (m === k ? 7 : 0); left -= m; if (left <= 0) { slab(c, x + 1, y - 2, 4, 11, 1, '#ffffff'); return true; } } return false; }); });
      let was = -1, had = 0; return t => { const end = visits ? 26 : all /* under the number there is room for three rows */, n = Math.floor(t * 9) % (end + 24); if (n !== was || had !== visits) { was = n; had = visits; show(Math.min(n, end)); } };
    },
    /* Work: the old data in a filing cabinet, and the helper that reads it */
    cabinet(g) {
      const A = '#f0564a', P = '#ffb8ad'; add(g, [[soft(2, 3.5, 1.7, 0.08), P], ...[0, 2].flatMap(n => [[soft(1.76, 1, 0.12, 0.04, 0, 0.14 + n * 1.12, 0.86), A], [b_(0.62, 0.1, 0.12, 0, 0.42 + n * 1.12, 0.96), W_], [b_(0.7, 0.26, 0.03, 0, 0.7 + n * 1.12, 0.92), W_]]), [b_(1.76, 1, 0.03, 0, 1.26, 0.85), '#a8342c'], [b_(1.1, 0.12, 0.9, -0.3, 3.5, 0), W_], [b_(1, 0.12, 0.84, -0.26, 3.62, 0.04), '#ffd9d3'], [b_(1.06, 0.12, 0.8, -0.34, 3.74, 0), W_]]);
      const drawer = add(g, [[soft(1.76, 1, 0.12, 0.04), A], [b_(0.62, 0.1, 0.12, 0, 0.28, 0.1), W_], [b_(0.7, 0.26, 0.03, 0, 0.56, 0.065), W_], [b_(1.6, 0.7, 1.2, 0, 0.05, -0.66), '#d8463b'], ...Array.from({ length: 7 }, (_, i) => [b_(1.36, 0.36 + i % 3 * 0.06, 0.05, 0, 0.64, -0.2 - i * 0.15), i % 2 ? '#ffe3df' : W_]), ...[-0.4, 0.05, 0.4].map((x, i) => [b_(0.3, 0.1, 0.05, x, 1.02, -0.35 - i * 0.3), [BLUE_, MINT_, A][i]])], 0, 1.26, 0.86);
      return t => { drawer.position.z = 0.86 + 1.05 * ease(clamp(0.5 + 0.9 * Math.sin(t * 0.55))); };
    },
    robot(g) {
      const A = '#f0564a'; add(g, [[rod(0.5, 0.62, 0.24, 0, 0, 0, 24), INK], [rod(0.16, 0.16, 0.4, 0, 0.2), STEEL_], [soft(1.6, 1.4, 1.15, 0.26, 0, 0.55), W_], [soft(0.9, 0.62, 0.08, 0.04, 0, 0.92, 0.56), A], ...[0, 1, 2].map(i => [b_(0.6 - i * 0.14, 0.07, 0.03, -0.07 * i, 1.32 - i * 0.14, 0.645), W_]), [rod(0.18, 0.18, 0.2, 0, 1.92), STEEL_]]);
      const head = joint(g, 0, 2.06, 0); add(head, [[soft(1.7, 1.15, 1.2, 0.3), W_], [soft(1.36, 0.68, 0.1, 0.05, 0, 0.24, 0.57), INK], [new T.CylinderGeometry(0.2, 0.2, 1.94, 18).rotateZ(Math.PI / 2).translate(0, 0.56, 0), A], [rod(0.035, 0.035, 0.42, 0, 1.12), STEEL_], [soft(0.22, 0.22, 0.22, 0.1, 0, 1.5), A]]); const eyes = add(head, [-0.32, 0.32].map(x => [b_(0.22, 0.3, 0.03, x, -0.15), '#7dffdc']), 0, 0.58, 0.68, glow);
      const arm = (s, hold) => { const o = joint(g, s * 0.94, 1.72, 0.05); add(o, [[new T.CylinderGeometry(0.17, 0.17, 0.24, 16).rotateZ(Math.PI / 2), A], [soft(0.22, 0.95, 0.24, 0.1, s * 0.06, -0.95), W_], [soft(0.3, 0.26, 0.32, 0.1, s * 0.06, -1.14), A], ...(hold ? [[new T.BoxGeometry(0.95, 0.07, 0.66).translate(s * 0.02, -1.2, 0.3), '#ffd9d3'], [new T.BoxGeometry(0.5, 0.08, 0.1).translate(s * 0.02, -1.2, 0.22), A]] : [])]); return o; }, L = arm(-1, true), R = arm(1, false);
      return t => { head.rotation.y = Math.sin(t * 0.6) * 0.45; head.rotation.z = Math.sin(t * 0.9) * 0.05; const b = t % 3.7; eyes.scale.y = b < 0.14 ? 0.12 : 1; L.rotation.x = -1.05 + Math.sin(t * 0.8) * 0.18; const w = clamp(Math.sin(t * 0.5) * 3 - 1.6); R.rotation.z = w * (2.5 + Math.sin(t * 7) * 0.28); R.rotation.x = (1 - w) * Math.sin(t * 0.8) * 0.12; };
    },
    /* Systems: servers with a fan and blinking lights, and a stack of containers */
    rack(g) {
      const lights = []; add(g, [[soft(2.1, 3.9, 1.7, 0.08), '#a9dce9'], [b_(1.86, 3.6, 0.04, 0, 0.16, 0.84), INK], ...Array.from({ length: 6 }, (_, n) => [[b_(1.7, 0.46, 0.08, 0, 0.26 + n * 0.58, 0.86), n % 3 === 1 ? '#1495b8' : '#eaf8fc'], ...[0, 1, 2].map(k => [b_(0.62, 0.035, 0.02, -0.4, 0.36 + n * 0.58 + k * 0.1, 0.905), n % 3 === 1 ? '#bfe9f4' : '#7fb9ca'])]).flat(), [rod(0.62, 0.62, 0.14, 0, 3.9, 0, 26), '#7fc3d6'], [rod(0.54, 0.54, 0.02, 0, 4.04, 0, 26), INK]]);
      for (const k of [0, 1, 2]) lights.push(add(g, Array.from({ length: 6 }, (_, n) => [b_(0.12, 0.12, 0.03, 0.26 + ((n * 2 + k) % 3) * 0.2, 0.43 + n * 0.58, 0.905), (n + k) % 4 ? '#35e0b0' : '#4fd0f0']), 0, 0, 0, glow)); const fan = add(g, [0, 1, 2, 3].map(i => [new T.BoxGeometry(0.46, 0.03, 0.18).rotateX(0.35).translate(0.27, 0, 0).rotateY(i * Math.PI / 2), '#d5f1f8']).concat([[rod(0.1, 0.1, 0.06), W_]]), 0, 4.07, 0);
      return t => { fan.rotation.y = t * 5; lights.forEach((m, k) => { m.visible = still || Math.sin(t * (2.1 + k * 0.9) + k * 2 + g.position.x) > -0.45; }); };
    },
    /* Experience: a cup, and his books with the cap of his degrees */
    trophy(g) { const A = '#dd3a85', G = '#ffb48f'; const cup = joint(g, 0, 0, 0); add(cup, [[soft(1.5, 0.42, 1.5, 0.06), INK], [soft(1.1, 0.3, 1.1, 0.05, 0, 0.42), A], [b_(0.7, 0.16, 0.02, 0, 0.14, 0.76), G], [rod(0.15, 0.34, 0.75, 0, 0.72, 0, 24), G], [rod(0.92, 0.36, 1.3, 0, 1.42, 0, 32), G], [rod(1, 1, 0.13, 0, 2.7, 0, 32), '#ffcdb0'], [rod(0.86, 0.86, 0.02, 0, 2.82, 0, 32), '#c8734f'], ...[-1, 1].flatMap(k => [[b_(0.5, 0.14, 0.18, k * 1.12, 2.4), G], [b_(0.14, 0.8, 0.18, k * 1.32, 1.68), G], [b_(0.7, 0.14, 0.18, k * 0.96, 1.62), G]]), [rod(0.79, 0.66, 0.3, 0, 2.1, 0, 32), A]]); return t => { cup.rotation.y = Math.sin(t * 0.7) * 0.35; }; },
    books(g) { const book = (y, w, d, h, c, r) => [[b_(w, h, d), c], [b_(w - 0.1, h - 0.12, d, 0.08, 0.06, 0.02), W_], [b_(0.02, h + 0.004, d + 0.004, -w / 2, 0), c], [b_(0.3, h * 0.4, 0.03, -w * 0.2, h * 0.3, d / 2 + 0.01), c]].map(([q, p]) => [q.rotateY(r).translate(0, y, 0), p]); add(g, [...book(0, 2.7, 1.9, 0.46, '#dd3a85', 0.1), ...book(0.46, 2.5, 1.8, 0.4, BLUE_, -0.14), ...book(0.86, 2.3, 1.7, 0.44, '#ff9ec7', 0.06)]); const cap = joint(g, 0, 1.3, 0); add(cap, [[rod(0.6, 0.68, 0.46, 0, 0, 0, 26), INK], [b_(1.75, 0.09, 1.75, 0, 0.46).rotateY(0.6), '#39415f'], [rod(0.07, 0.07, 0.07, 0, 0.55), MINT_], [new T.BoxGeometry(0.95, 0.03, 0.05).translate(0.47, 0.58, 0).rotateY(-0.55), MINT_]]); const string = joint(cap, 0.79, 0.57, 0.48); add(string, [[b_(0.05, 0.55, 0.05, 0, -0.55), MINT_], [b_(0.13, 0.24, 0.13, 0, -0.76), MINT_]]); return t => { string.rotation.z = Math.sin(t * 1.8) * 0.16; string.rotation.x = Math.sin(t * 1.3) * 0.12; cap.position.y = 1.3 + Math.max(0, Math.sin(t * 0.9) - 0.7) * 0.8; }; },
    /* Stack: a toolbox, and the sign of the trade */
    toolbox(g) { const A = '#6a35f0', D_ = '#4a1fc0'; add(g, [[soft(3, 1.15, 1.5, 0.08), A], [b_(3.06, 0.13, 1.56, 0, 1.08), D_], [b_(2.76, 0.06, 1.28, 0, 1.17), '#2b1470'], [soft(0.44, 0.34, 0.1, 0.04, -0.85, 0.72, 0.77), W_], [soft(0.44, 0.34, 0.1, 0.04, 0.85, 0.72, 0.77), W_], [b_(0.14, 0.95, 0.24, -1.36, 1.15), D_], [b_(0.14, 0.95, 0.24, 1.36, 1.15), D_], [new T.CylinderGeometry(0.11, 0.11, 2.72, 14).rotateZ(Math.PI / 2).translate(0, 2.02, 0), W_],
      ...[[b_(0.2, 1.5, 0.1), STEEL_], [b_(0.52, 0.24, 0.12, 0, 1.45), STEEL_], [b_(0.17, 0.34, 0.12, -0.18, 1.66), STEEL_], [b_(0.17, 0.34, 0.12, 0.18, 1.66), STEEL_]].map(([q, p]) => [q.rotateZ(0.3).translate(-0.5, 0.9, 0.34), p]), ...[[rod(0.055, 0.055, 0.8), STEEL_], [rod(0.15, 0.13, 0.75, 0, 0.75, 0, 10), '#ff7466'], [rod(0.1, 0.14, 0.1, 0, 0.68), W_]].map(([q, p]) => [q.rotateZ(-0.16).translate(0.35, 0.9, 0.36), p]), ...[[b_(0.15, 1.5, 0.15), '#d9a066'], [soft(0.75, 0.32, 0.32, 0.06, 0.06, 1.45), INK]].map(([q, p]) => [q.rotateZ(-0.34).translate(0.75, 0.75, -0.34), p])]); },
    code(g) { const A = '#6a35f0', bar = (x, y, r, l, c) => [soft(l, 0.34, 0.5, 0.08).translate(0, -0.17, 0).rotateZ(r).translate(x, y, 0), c], o = joint(g, 0, 0.35, 0); add(o, [bar(-1.42, 1.56, 0.72, 1.25, A), bar(-1.42, 0.84, -0.72, 1.25, A), bar(0, 1.2, 1.25, 2.1, '#35d6a4'), bar(1.42, 1.56, -0.72, 1.25, A), bar(1.42, 0.84, 0.72, 1.25, A)]); return t => { o.position.y = 0.4 + Math.sin(t * 0.9) * 0.16; o.rotation.y = Math.sin(t * 0.5) * 0.3; }; },
    /* Contact: a letterbox that gets mail, and a paper plane */
    mailbox(g) {
      const A = BLUE_, half = new T.CylinderGeometry(0.72, 0.72, 2.2, 28).rotateX(Math.PI / 2).translate(0, 2.55, 0); add(g, [[b_(0.26, 1.8, 0.26), '#8a9be0'], [soft(1, 0.14, 1, 0.05), '#aab8f0'], [b_(1.44, 0.85, 2.2, 0, 1.7), A], [half, A], [b_(1.2, 0.72, 0.03, 0, 1.78, 1.1), '#141c8c'], [lying(0.6, 0.03, 0, 2.55, 1.1, 26), '#141c8c'], [b_(0.7, 0.2, 0.04, -0.74, 2.2, 0.2).rotateY(0), '#5a68ff']]);
      const door = joint(g, 0, 1.72, 1.12); add(door, [[b_(1.44, 0.85, 0.08), '#5a68ff'], [lying(0.72, 0.08, 0, 0.84, 0.04, 28), '#5a68ff'], [soft(0.3, 0.12, 0.12, 0.04, 0, 1.05, 0.1), W_]]); const flag = joint(g, 0.78, 2.3, 0.2); add(flag, [[b_(0.07, 1.05, 0.1), '#ff7466'], [b_(0.07, 0.36, 0.55, 0, 0.72, 0.28), '#ff7466']]);
      const post = add(g, [[soft(1.1, 0.74, 0.07, 0.03), W_], ...[-1, 1].map(k => [new T.BoxGeometry(0.66, 0.05, 0.03).rotateZ(k * -0.5).translate(k * 0.27, 0.52, 0.05), '#aab8f0']), [lying(0.1, 0.04, 0, 0.36, 0.05, 14), '#ff7466']], 0, 2, 0);
      return t => { const q = t % 7 / 7, open = Math.min(late(q, 0.1, 0.2), 1 - late(q, 0.5, 0.6)), go = late(q, 0.2, 0.45); door.rotation.x = open * 1.75; post.position.z = mix(3.6, 0.2, go); post.position.y = 2 + Math.sin(Math.PI * go) * 0.35 + (1 - go) * 0.5; post.scale.setScalar(q < 0.08 || q > 0.62 ? 0.001 : ease(clamp((q - 0.08) * 14))); flag.rotation.x = -1.5 * (1 - late(q, 0.58, 0.68) * (1 - late(q, 0.94, 1))); };
    },
    plane(g) { const o = joint(g, 0, 0, 0), geo = new T.BufferGeometry(), N = [0, 0, 1.5], L = [-1.05, 0.22, -1], R = [1.05, 0.22, -1], C0 = [-0.12, 0, -0.85], C1 = [0.12, 0, -0.85], K = [0, -0.5, -0.8]; geo.setAttribute('position', new T.BufferAttribute(new Float32Array([N, L, C0, N, C1, R, N, C0, K, N, K, C1].flat()), 3)); geo.computeVertexNormals(); add(o, [[geo, '#ffffff']]); return t => { const a = t * 0.42; o.position.set(Math.cos(a) * 2.4, 2.7 + Math.sin(a * 2) * 0.6, Math.sin(a) * 2.2); o.rotation.set(-Math.cos(a * 2) * 0.25, Math.atan2(-Math.sin(a) * 2.4, Math.cos(a) * 2.2), Math.sin(a) * 0.1 - 0.35); }; },
  };
  const SIZE_OF = { laptop: [2.2, 2.4], cabinet: [1.4, 3.8], robot: [1.4, 3.6], rack: [1.3, 4], trophy: [1.4, 2.9], books: [1.6, 2], toolbox: [1.8, 2.8], code: [2, 2.2], mailbox: [1.5, 3.4], plane: [2.4, 3.4] };
  /* per section: what, x, z, size, turn */
  const PLAN = [
    [['laptop', -9.9, -8.6, 1.05, 0.35]],
    [['cabinet', -6.6, -10.6, 1.05, 0.3], ['robot', -2.9, -8.6, 1.05, 0.15]],
    [['rack', -10.4, -9.4, 1, 0.1]],
    [], // the town has its own
    [['books', -14.6, -4.6, 1.1, 0.3], ['trophy', 14.2, -5.2, 1.1, -0.2]],
    [['code', -2.6, -5.6, 0.72, 0.1], ['toolbox', 3.6, -5.4, 0.78, -0.15]],
    [['mailbox', -11.4, -3.6, 1, 0.5], ['plane', 12.4, 4.2, 0.9, 0]],
  ];
  const unseen = new T.MeshBasicMaterial({ visible: false }), plots = [], items = PLAN.flatMap((list, j) => list.map(([name, x, z, s, r], n) => { const g = new T.Group(), move = MAKE[name](g), [wide, high] = SIZE_OF[name]; const shell = new T.Mesh(new T.BoxGeometry(wide * s * 1.45, high * s * 0.9, wide * s * 1.25).translate(0, high * s * 0.45, 0), unseen); shell.position.set(x, 0, z); shell.rotation.y = r; shell.add(g); g.visible = false; (plots[j] ||= (() => { const o = new T.Group(); scene.add(o); return o; })()).add(shell); back_.rocks[j * 4 + n].set(x, z, s * (name === 'plane' ? 0.1 : 1.3)); return { g, shell, move, j, x: x + j * GAP, z, s, wide: wide * s, high: high * s, seed: j * 1.7 + n * 2.3, show: 0 }; }));
  /* they are as solid as the blocks: thrown, they knock the section over, and him */
  if (!still) plots.forEach((group, j) => { const mine = items.filter(o => o.j === j), s = sets[j], push = s.nudge, play = toys(mine.map(o => o.shell), () => 0, o => { const pace = Math.hypot(o.v.x, o.v.z); if (pace > 2 && (o.knock ||= 0) < performance.now()) { o.knock = performance.now() + 160; push?.(o.c.x, o.c.z, o.v.x, o.v.z); } });
    play.bodies.forEach((b, n) => { b.wait = 6; mine[n].body = b; }); for (const f of ['nudge', 'strike', 'solid']) { const was = s[f]; s[f] = (...a) => { const r = was?.(...a); return r || play[f](...a); }; } yard.push({ j, group, play, picks: mine.map(o => o.shell), grab: play.grab, drop: play.drop, hop: play.hop }); });
  /* the text of each stop on the screen: nothing stands behind it */
  let size = '', boxes = []; const read = () => { boxes = stops.map((el, j) => { const pin = (el.querySelector('.stop__pin') || el).getBoundingClientRect(), copy = el.querySelector('.stop__copy, .hero__c'), column = ['left', 'right'].includes(sideOf(j)), range = document.createRange(), lines = []; for (const c of copy.children) { range.selectNodeContents(c); const q = range.getBoundingClientRect(); if (q.width) lines.push({ l: q.left, r: q.right, t: q.top - pin.top, b: q.bottom - pin.top }); } return column && lines.length ? [{ l: Math.min(...lines.map(q => q.l)), r: Math.max(...lines.map(q => q.r)), t: 0, b: H }] : lines; }); };
  const covered = (x, z, wide, high) => { if (!boxes[shown]) return false; tmp.set(x, 0, z).applyMatrix4(camera.matrixWorldInverse); const unit = H / 2 * camera.projectionMatrix.elements[5] / Math.max(1, -tmp.z); tmp.applyMatrix4(camera.projectionMatrix); const X = (tmp.x + 1) / 2 * W, Y = (1 - tmp.y) / 2 * H, r = wide * unit + (W < 1024 ? 8 : 32); return boxes[shown].some(b => X + r > b.l && X - r < b.r && Y - high * unit < b.b + 14 && Y > b.t); };
  return (t, dt) => {
    if (size !== W + 'x' + H) { size = W + 'x' + H; read(); }
    for (const y of yard) { y.group.position.x = PLACE[y.j]; if (y.j === shown) y.play.move(dt); }
    for (const o of items) { o.x = PLACE[o.j] + o.shell.position.x; const want = o.j === shown && ((o.body && o.body.state !== 'home') || !covered(o.x, o.shell.position.z, o.wide, o.high)); o.show = still ? +want : damp(o.show, +want, want ? 4 : 9, dt); o.g.visible = o.show > 0.01; if (o.body) o.body.gone = !o.g.visible; if (!o.g.visible) continue; const k = ease(clamp(o.show)); o.g.scale.setScalar(o.s * k); o.move?.(still ? 1.6 : t + o.seed); }
  };
})();
let veil = '0.00', leanX = 0, leanY = 0, wantX = 0, wantY = 0, shown = null, near = false;
const ray = new T.Raycaster(), point = new T.Vector2(), cursor = new T.Vector2();
let near__ = -1, back_home = false;
let turn_ = false;
function frame(t, dt) {
  let { i, p, k } = locate(pos);
  if (still && k) { if (k > 0.5) { i++; p = 0; } k = 0; }
  tell(i, k ? 1 : p);
  const e = ease(k), home_ = i === sets.length - 1 && k > 0, n = home_ ? 0 : Math.min(i + 1, sets.length - 1), finished = still && stops[i].dataset.stop !== 'stairs';
  if (finished) p = 1;
  { const x = (lap + +home_) * stops.length * GAP; if (PLACE[0] !== x) { PLACE[0] = x; sets[0].group.position.x = x; } if (home_ !== back_home) { back_home = home_; hero_el.classList.toggle('is-round', home_); html.classList.toggle('is-rounding', home_); } }
  sets.forEach((s, j) => { const on = j === i || (k > 0 && j === n); if (on && !s.group.visible) s.enter?.(j === i ? p : 0, j !== i); s.group.visible = on; });
  between(i, n, door.q);
  sets[i].update({ p, a: 1, t, dt }); pieces.ready(i, n, k); if (k > 0) sets[n].update({ p: 0, a: pieces.on ? 1 : k, t, dt });
  const A = shot(i, p), B = k > 0 ? shot(n, 0) : A, c = {};
  for (const key in A) c[key] = mix(A[key], B[key], e);
  { const pace = door.was === null ? 0 : Math.abs(odo - door.was) / Math.max(dt, 0.004) / H, hurry = clamp((pace - 2.6) / 1.4); door.was = odo; door.haste = still ? 0 : damp(door.haste, hurry, hurry > door.haste ? 30 : 2.2, dt); if (door.haste < 0.002) door.haste = 0; // a jump over several sections goes straight there
    const w = n !== i ? (1 - ease(door.haste)) * soft_(k, 0, 0.46) * (1 - soft_(k, 0.54, 1)) : 0; door.k = k; door.w = w; door.q = door.haste > 0.4 ? e : ease(clamp((k - 0.34) / 0.3));
    const [far_, el_, az_, y_] = [tall ? 46 : 38, 9, -8, tall ? 1 : 0.5];
    c.dist = mix(c.dist + Math.sin(Math.PI * e) * 5 * door.haste, far_, w); c.el = mix(c.el, el_, w); c.y = mix(c.y, y_, w); c.z = mix(c.z, 0, w); c.az = mix(c.az, az_, w);
    orbit.w = 1 - w; door.az = door.az === null || door.haste === 0 ? c.az : damp(door.az, c.az, mix(60, 3.2, door.haste), dt); if (door.haste > 0) c.az = mix(c.az, door.az, clamp(door.haste * 3)); } // on a jump the view turns once, slowly, not once for every section passed
  swing(dt); c.az += orbit.a * orbit.w; c.dist *= 1 + 0.3 * Math.abs(Math.sin(orbit.a * Math.PI / 180)) * orbit.w; c.el = clamp(c.el + orbit.e * orbit.w, mix(-1, 7, orbit.w), 78); leanX = damp(leanX, wantX, 4, dt); leanY = damp(leanY, wantY, 4, dt);
  const az = (c.az + leanX * 5) * Math.PI / 180, el = (c.el - leanY * 3) * Math.PI / 180;
  camera.position.set(c.x + c.dist * Math.sin(az) * Math.cos(el), c.y + c.dist * Math.sin(el), c.z + c.dist * Math.cos(az) * Math.cos(el));
  camera.lookAt(c.x, c.y, c.z); camera.setViewOffset(W, H, -c.cx * W, -c.cy * H, W, H); camera.updateMatrixWorld();
  scene.fog.near = c.dist + 10; scene.fog.far = c.dist + 44;
  const leave = clamp(k * 5), land = clamp(k * 5 - 4), aloft = k > 0 ? leave * (1 - land) : 0; // 1 while the camera is on its way
  trip.frame(i, n, p, k, c, t, dt); light(c); spill(i, n, k);
  between(i, n, door.q);
  ray.setFromCamera(cursor, camera); const far = -ray.ray.origin.y / ray.ray.direction.y; // the mouse, on the floor
  if (far > 0) ray.ray.at(far, tmp); pond.mouse.set(tmp.x, damp(pond.mouse.y, near && far > 0 && !paused && !still ? 0.9 : 0, 5, dt), tmp.z);
  { const v = Math.max((sets[i].veil || 0) * (1 - clamp(k * 6)), k > 0 ? (sets[n].veil || 0) * land : 0).toFixed(2); if (v !== veil) { veil = v; root.classList.toggle('is-veiled', v > 0); root.style.setProperty('--veil', v); } }
  pond.frame(c, t);
  const here = still ? i : Math.abs(scrollY - pos) > H * 0.7 ? -1 : k < 0.05 ? i : k > 0.86 ? n : -1; // no text while flying past
  const soon = still || here >= 0 ? -1 : k > 0 && k < 0.15 ? i : k > 0.76 && door.haste < 0.3 && Math.abs(scrollY - pos) < H * 0.7 ? n : -1; if (soon !== near__) { near__ = soon; stops.forEach((el, j) => el.classList.toggle('is-near', j === soon)); } // the heading stays a little after he leaves, and comes when he lands: the flight itself is free of words
  { const at = here >= 0 ? here : soon; html.classList.toggle('has-mail', at === 0 || at === stops.length - 1); } if (here !== shown) { shown = here; letGo(); if (stops[here]?.dataset.stop !== 'city') wheel(false); if (stops[here]?.dataset.stop !== 'layers') rack.duty(false); stops.forEach((el, j) => { el.classList.toggle('is-here', j === here); if (!j) el.classList.toggle('is-away', here !== 0); }); }
  for (const m of lit) { if (!m.parent.visible) continue; const u = m.userData; use(u.j); u.glow = damp(u.glow, u.on, 9, dt); const g = u.glow; m.material.color.copy(C[u.from]).lerp(C.line, u.dip || 0).lerp(C.block, Math.min(1, g * 2)).lerp(C.accent, Math.max(0, g * 2 - 1)); }
  if (sets[i].act?.says) cloud.frame(dt, t);
  for (const l of labels) {
    let on = sets[i] === l.set && k < 0.03 && l.show(p), x = 0;
    if (on) { // hidden once its point leaves the screen or goes behind the text
      const v = l.at(p); tmp.set(v.x + PLACE[i], v.y, v.z).project(camera); x = (tmp.x + 1) / 2 * W;
      const half = l.el.offsetWidth / 2 + 8, side = sideOf(i), edge = flat ? 0.48 : 0.43;
      on = x > (side === 'left' ? W * edge + half : 0) && x < (side === 'right' ? W * (1 - edge) - half : W) && !(stops[i].dataset.stop === 'layers' && (1 - tmp.y) / 2 * H > clear_); x = clamp(x, half, W - half);
    }
    if (on !== l.on) { l.on = on; l.el.classList.toggle('is-on', on); }
    if (!on) continue;
    l.el.style.transform = `translate(${x.toFixed(1)}px, ${((1 - tmp.y) / 2 * H).toFixed(1)}px) translate(-50%, -50%)`;
  }
  { between(i, n, door.q); back(t); garden(t, dt); } pieces.before(i, n, k, c, dt); { const odd = phone && !still && door.w < 0.02 && (turn_ = !turn_); ground.frame(c, odd); renderer.shadowMap.autoUpdate = phone && !still && door.w < 0.02 ? odd : true; renderer.render(scene, camera); renderer.shadowMap.autoUpdate = true; } pieces.after(); // a phone draws the two kinds of shadow in turn
}

/* ------------------------------------------------------------------ pointer: whatever is on screen can be touched, also between two stops; the page's own links win */
const pick = e => {
  if (e.target.closest?.('a, button, input, .nav, .how, .roles')) return null;
  point.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(point, camera);
  if (ray.intersectObject(trip.grip, false).length) return trip.grip; if (door.w > 0.03) return heaven.touch.pick((point.x + 1) / 2, (point.y + 1) / 2) || pieces.pick((point.x + 1) / 2, (point.y + 1) / 2); if (cloud.on && ray.intersectObject(cloud.hit, false).length) return cloud.hit;
  for (const s of sets) { const hit = s.group.visible && (s.pick ? s.pick(ray.ray) : ray.intersectObjects(s.picks, false)[0]?.object); if (hit) return hit; }
  for (const y of yard) if (y.j === shown) return ray.intersectObjects(y.picks, false).find(h => h.object.children[0].visible)?.object || null;
  return null;
};
const owner = m => m.sky ? heaven.touch : m === trip.grip ? trip : m === cloud.hit ? cloud : sets.find(s => s.group === m.parent) || yard.find(y => y.group === m.parent);
/* the mouse can take a block and throw it; a press that never moves is still a click */
let taken = null, thrown = false;
const letGo = () => { if (orbit.from) { if (orbit.from.on) { thrown = true; if (performance.now() - orbit.from.t > 70) orbit.v = 0; } orbit.from = null; } if (taken?.on) { window.count?.(taken.set === trip ? 'Threw him' : 'Threw something'); taken.set.drop(); if (taken.set !== trip && taken.set !== cloud && taken.set !== heaven.touch) trip.aim(taken.hit, taken.x / W * 2 - 1, 1 - taken.y / H * 2); thrown = true; } taken = null; html.classList.remove('is-grabbing'); };
addEventListener('pointerdown', e => {
  thrown = false; if (e.button) return; const mouse = e.pointerType === 'mouse', hit = mouse && !still ? pick(e) : null;
  if (!hit && e.isPrimary && !e.target.closest?.('a, button, input, label, .nav, .how, .roles')) {
    if (mouse && pond.mouse.y > 0.05 && door.w <= 0.2) pond.wave(pond.mouse.x, pond.mouse.z, 1);
    if (!mouse || !e.target.closest?.('p, h1, h2, h3, li')) orbit.from = { x: e.clientX, y: e.clientY, a: orbit.a, e: orbit.e, t: performance.now(), on: false }; // text can still be selected
  }
  if (!hit?.userData.body) return; if (owner(hit).busy || (door.w > 0.03 && !hit.sky && hit !== trip.grip)) { owner(hit).hop(hit); thrown = true; return; }
  taken = { hit, set: owner(hit), x: e.clientX, y: e.clientY, on: false }; e.preventDefault();
});
addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo); addEventListener('blur', letGo);
addEventListener('pointermove', e => {
  const o = orbit.from; if (o && e.isPrimary) {
    const dx = e.clientX - o.x, dy = e.clientY - o.y, mouse = e.pointerType === 'mouse'; if (!o.on && Math.abs(dx) > 6 && (mouse || Math.abs(dx) > Math.abs(dy))) { o.on = true; orbit.home = false; html.classList.add('is-grabbing'); getSelection()?.removeAllRanges(); }
    if (o.on) { const a = o.a - dx / Math.max(W, 700) * 330, now = performance.now(), gap = Math.max(now - o.t, 4) / 1000; orbit.v = clamp(mix(orbit.v, (a - orbit.a) / gap, 0.35), -260, 260); orbit.a = a; o.t = now; if (mouse) orbit.e = clamp(o.e + dy / H * 60, -40, 50); dirty = true; return; }
  }
  if (e.pointerType !== 'mouse') return;
  if (taken) {
    if (!taken.on && Math.hypot(e.clientX - taken.x, e.clientY - taken.y) > 5) { cursor.set(taken.x / W * 2 - 1, 1 - taken.y / H * 2); taken.set.grab(taken.hit); taken.on = true; html.classList.add('is-grabbing'); }
    cursor.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); return;
  }
  near = true; cursor.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2);
  const was = hovered; hovered = pick(e); if (hovered !== was) dirty = true;
  html.classList.toggle('can-press', !!hovered); html.classList.toggle('can-grab', !!hovered?.userData.body);
  if (!paused) { wantX = e.clientX / W * 2 - 1; wantY = e.clientY / H * 2 - 1; }
}, { passive: true });
addEventListener('click', e => { if (thrown) { thrown = false; return; } const hit = pick(e); if (!hit && door.w > 0.2 && !still && !e.target.closest?.('a, button, input, .nav')) heaven.touch.puff(e.clientX / W, 1 - e.clientY / H); if (hit) { if (e.pointerType !== 'mouse') hovered = hit; if (hit.userData.click) hit.userData.click(); else if (hit.userData.body) owner(hit).hop(hit); dirty = true; } });
html.addEventListener('pointerleave', () => { near = false; });
/* a link in a stop that is not on screen takes the keyboard there */
stops.forEach((el, i) => el.addEventListener('focusin', () => { if (shown !== i) scrollTo({ top: !i && back_home ? round : tops[i][0] + tops[i][1], behavior: 'instant' }); }));
const hero = sets[stops.findIndex(e => e.dataset.stop === 'platform')];
document.querySelectorAll('[data-send]').forEach(b => {
  b.addEventListener('click', () => hero.send(b.dataset.send));
  b.addEventListener('focus', () => hero.point(b.dataset.send)); b.addEventListener('blur', () => hero.point(null));
});
const btn = document.querySelector('.world-pause');
btn.addEventListener('click', () => { paused = !paused; wantX = wantY = 0; btn.setAttribute('aria-pressed', paused); btn.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation'); });

/* the wheel of truck 118: the arrow keys drive only while the button is on; Esc or leaving the city gives them back to the page */
const drive = document.querySelector('#fleet .drive button'), town = sets[stops.findIndex(e => e.dataset.stop === 'city')]; let atWheel = false;
function wheel(on) {
  if (on === atWheel) return; atWheel = on; if (on) window.count?.('Drove the truck'); town.drive(on); drive.setAttribute('aria-pressed', on); drive.lastElementChild.textContent = on ? 'Park it' : 'Take the wheel';
  drive.nextElementSibling.innerHTML = on ? '<kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> or <kbd>WASD</kbd> to drive, <kbd>Esc</kbd> to park' : '';
}
drive.addEventListener('click', () => wheel(!atWheel));
town.keyTruck.userData.click = () => { if (drive.getClientRects().length) wheel(true); }; // the truck itself is a button too, where there are keys to drive it
addEventListener('keydown', e => {
  if (!atWheel || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input')) return;
  if (e.key === 'Escape') wheel(false); else if (town.key(e.code, true)) e.preventDefault();
});
addEventListener('keyup', e => { town.key(e.code, false); }); addEventListener('blur', () => { if (atWheel) town.drive(true); }); // a key let go in another window would stay down

/* on call: the button starts and ends a round in the systems stop, and shows how it goes */
const pager = document.querySelector('.duty button'), rack = setOf('layers');
rack.report = ({ on, score, lives, said }) => {
  const out = pager.nextElementSibling; out.setAttribute('aria-live', on ? 'off' : 'polite'); pager.setAttribute('aria-pressed', on); pager.lastElementChild.textContent = on ? 'Stand down' : said ? 'Play again' : 'Go on call';
  out.innerHTML = on ? `<em>${score}</em> restarted<i aria-label="${lives} left">${'<u></u>'.repeat(lives)}${'<u class="is-lost"></u>'.repeat(3 - lives)}</i>` : said;
};
pager.addEventListener('click', () => rack.duty(pager.getAttribute('aria-pressed') !== 'true'));

/* ------------------------------------------------------------------ run */
const LEAST = phone ? 1 : 0.8; const most = () => Math.min(devicePixelRatio, phone || W < 1024 ? 2 : 1.75); let limit = most(), ratio = limit, last = 0, clock = 0, slow = 0, frames = 0;
renderer.setPixelRatio(ratio);
/* as sharp as the graphics card can draw smoothly. Too slow: far fewer pixels, then more again as long as it keeps up, but never back to what was too much. If fewer did not help, the pixels are not to blame (a phone that saves its battery draws 30 frames a second whatever we do), and it stays sharp */
let top_ = ratio, tried = null, good = 0, fine = 0.021; const sharpen = pace => { // pace: seconds a frame
  const to = r => { good = 0; if (Math.abs(r - ratio) > 0.01) renderer.setPixelRatio(ratio = r); }, t = tried; tried = null;
  if (t && pace > t.pace * 0.88) { fine = t.pace * 1.35; top_ = t.ratio; to(t.ratio); }
  else if (pace > fine && ratio > LEAST) { tried = { pace, ratio }; const first = top_ === ratio && !t; top_ = Math.max(LEAST, ratio * 0.9); to(Math.max(LEAST, ratio * (first ? 0.65 : 0.85))); }
  else if (pace < fine * 0.9 && ratio < top_ && ++good > 1) to(Math.min(top_, ratio * 1.12));
};
theme(); measure();
new MutationObserver(() => { theme(); dirty = true; }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
new ResizeObserver(measure).observe(document.body); addEventListener('resize', measure); document.fonts.ready.then(measure);
let lastY = scrollY; const foot_ = () => tops.at(-1)[0] + tops.at(-1)[1]; addEventListener('keydown', e => { if (e.key === 'End' && round && !e.target.closest?.('input, textarea')) { e.preventDefault(); scrollTo({ top: foot_(), behavior: 'instant' }); } }); // the end of the page is Contact, not the way back
addEventListener('scroll', () => { if (round && scrollY > foot_() + H * 0.5 && lastY < foot_() - H * 1.5) scrollTo({ top: foot_(), behavior: 'instant' }); lastY = scrollY; dirty = true; if (orbit.a || orbit.e) orbit.home = true; }, { passive: true });
Promise.all(['500 40px "IBM Plex Mono"', '600 40px "IBM Plex Sans"'].map(f => document.fonts.load(f))).catch(() => {}).then(() => textures.forEach(f => f()));
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); html.classList.remove('is-3d', 'is-drawn'); renderer.setAnimationLoop(null); });
/* the shapes and shaders of the sets not seen yet go to the graphics card a few a frame, so the first look at a set (Fleet above all) does not stop the page */
const warm = (() => {
  const plain = new T.ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4(position, 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.); }' }), spot = new T.WebGLRenderTarget(1, 1), todo = []; let left = null;
  return () => {
    if (!left) { left = [...sets]; for (const s of sets) if (!s.group.visible) s.group.traverse(o => { if (o.isMesh && !o.isBatchedMesh) todo.push(o); }); }
    const s = left.pop(); if (s) { if (!s.group.visible) renderer.compileAsync(s.group, camera, scene).catch(() => {}); return; }
    if (heaven.prepare()) return; if (!todo.length) return; const T0 = performance.now(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(spot);
    while (todo.length && performance.now() - T0 < 2.5) { const o = todo.pop(), m = o.material, kids = o.children, seen = o.visible, cull = o.frustumCulled; o.material = Array.isArray(m) ? m.map(() => plain) : plain; o.children = []; o.visible = true; o.frustumCulled = false; renderer.render(o, camera); o.material = m; o.children = kids; o.visible = seen; o.frustumCulled = cull; }
    renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = auto;
  };
})();
{ const first = sets[locate(scrollY)?.i || 0].group, own = new Set(sets.map(s => s.group)), ready = Promise.all(scene.children.filter(o => o === first || (o.visible && !own.has(o))).map(o => renderer.compileAsync(o, camera, scene))); await Promise.race([ready, new Promise(go => setTimeout(go, 3000))]).catch(() => {}); }
renderer.setAnimationLoop(now => {
  if (now - last < 10.5 || !H) return; const raw = (now - last) / 1000, dt = Math.min(raw, 0.1); last = now; // a 200 Hz screen would draw three times as often as anyone can see; a phone with 90 Hz draws every time
  if (most() !== limit) { limit = top_ = most(); tried = null; good = slow = frames = 0; fine = 0.021; renderer.setPixelRatio(ratio = limit); dirty = true; } // another screen, a zoom, or the window became as narrow as a phone
  if (still) { pos = scrollY; if (dirty) { dirty = false; frame(0, 1); } } else {
    pos = Math.abs(scrollY - pos) < 0.3 ? scrollY : pos + clamp(damp(pos, scrollY, 5.5, dt) - pos, -H * 14 * dt, H * 14 * dt); // never faster than fourteen screens a second
    if (round && scrollY >= round - 2 && pos > round - 3) { pos -= round; lap++; stops.forEach((_, j) => { PLACE[j] = (lap * stops.length + j) * GAP; sets[j].group.position.x = PLACE[j]; }); scrollTo({ top: 0, behavior: 'instant' }); } // once round
    odo = pos + lap * round;
    if (!paused) clock += dt;
    if (raw < 0.4 && now > 4000) { slow += raw; if (++frames === 50 || slow > 2) { sharpen(slow / frames); slow = frames = 0; } } // a pause while loading does not count. Before the drawing: a new size empties the picture
    frame(clock, dt);
    const [tex] = uploads; if (tex) { uploads.delete(tex); renderer.initTexture(tex); } else if (clock > 0.6) warm(); // one picture a frame, so the first look at a set does not stutter
  }
  if (!html.classList.contains('is-drawn')) html.classList.add('is-drawn');
});
