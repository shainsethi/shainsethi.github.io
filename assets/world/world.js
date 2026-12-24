/*
  world.js - the page's one 3D world: seven sets on one floor, a camera that flies between them as the page scrolls.
  The page's HTML holds all the content; this only draws it. [data-stop] elements, in order, own the sets in `sets`.
  Reduced motion: every set stands finished, the camera cuts instead of flying, and it draws only when something changes.
  assets/vendor/three.min.js is three 0.188 bundled by esbuild with only the exports used here (T.* below).
*/
import * as T from '../vendor/three.min.js';

const html = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 1, 260), GAP = 64;
const env = new T.PMREMGenerator(renderer); scene.environment = env.fromScene(new T.RoomEnvironment(), 0.04).texture; env.dispose();
scene.fog = new T.Fog(0xffffff, 40, 90);

/* ------------------------------------------------------------------ colour: every set has its own palette, by theme; C holds the one in use */
const OLD = { sunlit: '#ffffff', bounce: '#b9c2d4', shadow: '#1a2466', grid: 1, glow: 0, lamp: 0, shade: 0, soft: 5, depth: 1, sunX: 11, sunY: 30, sunZ: 15 };
const themes = {
  light: { ...OLD, page: '#eef0f3', block: '#fbfcfe', plate: '#c9cfdb', grey: '#aeb6c4', line: '#8f97a6', accent: '#1f2de6', path: '#1f2de6', amber: '#e08a00', sun: 1.75, sky: 0.62, env: 0.2, rim: 0.08 },
  dark: { ...OLD, page: '#0f1114', block: '#dfe3ec', plate: '#262b34', grey: '#4d5563', line: '#58606e', accent: '#3d4dff', path: '#3d4dff', amber: '#ffab2e', sun: 1.6, sky: 0.4, env: 0.18, rim: 0.3 },
};
/* the sets with the clean look: he sits on the page's own words and the world lies over the page. By day the floor is the page (grid 0) and keys only rise under the board;
   by night the keys stay and light shines up between them (glow). page may name a colour of the stylesheet, so the page and the world cannot disagree */
const DAY = { sunlit: '#fff6ea', bounce: '#cfd3ea', plate: '#d3d8e8', grey: '#dfe2ec', line: '#a9b1c8', block: '#ffffff', accent: '#2433f0', path: '#2433f0', amber: '#ff9a1f', sky: 0.7, env: 0.36, grid: 0, shade: 0.16, soft: 9, depth: 0.8, sunX: -13, sunY: 22, sunZ: 12 };
const NIGHT = { sunlit: '#fff6ea', bounce: '#c8cbe0', plate: '#1a1d31', grey: '#2a2e4a', line: '#59628f', block: '#dfe4ff', accent: '#4a5bff', path: '#4a5bff', amber: '#ffab2b', sun: 0.9, sky: 0.3, env: 0.2, glow: 1, lamp: 90, sunX: -13, sunY: 22, sunZ: 12 };
const LOOKS = {
  light: { platform: DAY, migration: { ...DAY, page: '--work', bounce: '#5a68ff', plate: '#3b49f7', grey: '#3f4df8', line: '#93a0ff', accent: '#ffab2b', path: '#8d98ff', amber: '#ffab2b', shadow: '#060a5e', sun: 2, sky: 0.85, env: 0.38, shade: 0.34, rim: 0.16 } },
  dark: { platform: NIGHT, migration: { ...NIGHT, page: '--work', plate: '#232b8f', grey: '#38429c', line: '#6d78e0', accent: '#ffab2b', path: '#6f7dff' } },
};
const clean = stops.map(el => el.dataset.stop in LOOKS.light);
const HUES = ['page', 'block', 'plate', 'grey', 'line', 'accent', 'path', 'amber', 'sunlit', 'bounce', 'shadow'], LEVELS = ['sun', 'sky', 'env', 'rim', 'grid', 'glow', 'lamp', 'shade', 'soft', 'depth', 'sunX', 'sunY', 'sunZ'];
const C = Object.fromEntries(HUES.map(k => [k, new T.Color()])), tone = {}; let palettes = [], used = null, making = -1; // making: the set being built, whose palette its parts keep
const palette = j => palettes[j < 0 ? stops.length : j], use = j => { if (used === j) return; used = j; for (const k of HUES) C[k].copy(palette(j)[k]); };
const between = (i, n, k) => { used = null; for (const h of HUES) C[h].copy(palette(i)[h]).lerp(palette(n)[h], k); for (const f of LEVELS) tone[f] = mix(palette(i)[f], palette(n)[f], k); };
const sun = new T.DirectionalLight(0xffffff, 1), sky = new T.HemisphereLight(0xffffff, 0xb9c2d4, 1), lamp = new T.PointLight('#ffd2a0', 0, 16, 1.6), rim = { value: 0 }; // lamp: his own warm light, by night
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 }); sun.shadow.camera.updateProjectionMatrix();
scene.add(sun, sun.target, sky, lamp);
const light = c => { // after between()
  sun.color.copy(C.sunlit); sky.groundColor.copy(C.bounce); sun.intensity = tone.sun; sky.intensity = tone.sky; scene.environmentIntensity = tone.env; rim.value = tone.rim; sun.shadow.radius = tone.soft; sun.shadow.intensity = tone.depth;
  sun.target.position.set(c.x, 0, c.z); sun.position.set(c.x + tone.sunX, tone.sunY, c.z + tone.sunZ);
  const him = trip.grip.position; lamp.intensity = tone.lamp; lamp.position.set(him.x + 2.2, him.y + 5, him.z + 4.5);
};

const mats = [];
const mat = key => { const j = making, old = mats.find(m => m.userData.j === j && m.userData.key === key); if (old) return old; const m = new T.MeshStandardMaterial({ color: C[key], roughness: clean[j] ? 0.38 : 0.5 }); m.userData = { j, key }; mats.push(m); return m; };
const painters = { all: [], push(f) { this.all.push([making, f]); } }; // run after a theme change, each with the palette of its set
function theme() {
  const mode = html.dataset.theme === 'dark' ? 'dark' : 'light', css = getComputedStyle(html);
  palettes = [...stops.map(el => ({ ...themes[mode], ...LOOKS[mode][el.dataset.stop] })), themes[mode]].map(q => { const page = q.page.startsWith('--') ? css.getPropertyValue(q.page).trim() : q.page, out = { ...q, paper: page }; for (const k of HUES) out[k] = new T.Color(k === 'page' ? page : q[k]); return out; });
  used = null; for (const m of mats) { use(m.userData.j); m.color.copy(C[m.userData.key]); }
  for (const [j, f] of painters.all) { use(j); f(); }
}

/* ------------------------------------------------------------------ parts */
const put = (parent, geo, material, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
};
/* a box standing on y = 0; taper < 1 narrows its top, which makes it a keycap */
const boxes = new Map(); // the same block is built once and shared
const box = (w, h, d, r = 0.08, taper = 1) => {
  const id = [w, h, d, r, taper].join(); if (boxes.has(id)) return boxes.get(id);
  const g = new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r, h / 2.01)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = mix(1, taper, p.getY(i) / h + 0.5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  boxes.set(id, g.translate(0, h / 2, 0)); return g;
};
/* a block with its own material, so it can light up: .on is the target, .glow follows it */
const lit = [];
const block = (parent, geo, x, y, z, from = 'block') => {
  const m = put(parent, geo, new T.MeshStandardMaterial({ roughness: clean[making] ? 0.36 : 0.45 }), x, y, z);
  m.userData = { on: 0, glow: 0, from, y, j: making }; lit.push(m); return m;
};
const textures = [], uploads = new Set();
const decal = (parent, w, d, y, draw, px = 256) => {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * d / w);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y + 0.012; parent.add(m);
  m.userData.redraw = () => { const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height); tex.needsUpdate = true; uploads.add(tex); dirty = true; };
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
        if (o.fixed || (o.state !== 'home' && o.state !== 'loose') || (y === undefined ? o.c.y - o.tall / 2 > 1.2 : Math.abs(o.c.y - y) > o.tall / 2 + 0.4)) continue; const dx = o.c.x - x, dz = o.c.z - z, d = Math.hypot(dx, dz) || 0.01; if (d > o.r + (y === undefined ? 0.85 : 0.35)) continue;
        wake(o); const f = Math.min(pace, 13) * 0.75 / pace; o.v.set(vx * f + dx / d * 3, 2.5 + rnd() * 3, vz * f + dz / d * 3); roll(o);
      }
    },
    grab(m) { held = m.userData.body; wake(held); held.state = 'held'; camera.getWorldDirection(face); from.copy(held.c); off.set(0, 0, 0); off.subVectors(held.c, reach(aim)); },
    drop() { if (!held) return null; const to = reach(V(0, 0, 0)).add(off); held.state = 'loose'; held.flung = true; held.age = 0; held.v.clampLength(0, 24); roll(held); held = null; return to; }, // returns where the mouse was pulling it: ahead of the block in a quick flick,
    strike(x, y, z) { const o = bodies.find(o => o.state === 'loose' && o.flung && !o.lie && o.v.lengthSq() > 40 && Math.hypot(o.c.x - x, o.c.z - z) < o.r + 0.5 && o.c.y > y - 0.3 && o.c.y < y + 3.2); if (!o) return null; const v = o.v.clone(); o.flung = false; o.v.multiplyScalar(-0.3); o.v.y = 4; roll(o); return { v, y: o.c.y }; }, // a thrown block that hits the traveller; cards are too light
    solid(c, was, r, most) { // one part of the traveller against the blocks: he lies on them and stops at their sides. was: where it was a step ago. Pushed out by `most` at a time, and without gaining speed
      let on = false; for (const b of bodies) {
        if (b.lie || b === held || (b.state !== 'home' && b.state !== 'loose')) continue; const dx = c.x - b.c.x, dz = c.z - b.c.z, d = Math.hypot(dx, dz) || 0.01, side = b.r + r - d, up = b.c.y + b.tall / 2 + r - c.y; if (side <= 0 || up <= 0 || c.y + r < b.c.y - b.tall / 2) continue;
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
    const m = block(g, capGeo, 1.3 + (i % 5 - 2) * 1.32, 0.32, (Math.floor(i / 5) - 1) * 1.36);
    if (!names[i]) continue;
    const [code, name] = names[i];
    const text = word(m, code, 0.7, 0.42, 0.86, () => '#ffffff', 0.78); (text.userData.tint = () => text.material.color.set(m.userData.on ? '#ffffff' : '#0b0c0e'))(); // white in the texture, so nothing is painted again when it lights up
    m.userData.name = name; m.userData.click = () => send(m); services.push(m); s.picks.push(m);
    label(s, name, () => tmp.copy(m.position).setY(m.position.y + 1.6), { key: true, show: () => hovered === m || (m.userData.on && !(hovered && hovered.userData.name)) });
  }
  const db = [0, 1, 2].map(i => block(g, new T.CylinderGeometry(1.15, 1.15, 0.56, 48).translate(0, 0.28, 0), 7.6, i * 0.64, 0));
  logo(db[2], 'postgres', 1.15, 0.56);
  wire(g, -7.65, -5.85); wire(g, -3.95, -2.35); wire(g, 4.95, 6.45);
  const above = (m, y) => () => tmp.copy(m.position).setY(m.position.y + y);
  label(s, 'Next.js', above(next, 1.7), { show: () => hovered === next }); label(s, 'API Gateway', () => tall ? tmp.set(-6, 0, 1.9) : above(gate, 1.7)(), { show: () => hovered === gate }); label(s, 'PostgreSQL', () => tall ? above(db[2], 1.62)() : tmp.set(9.65, 0.75, 0.9), { show: () => db.includes(hovered) });
  s.seat = () => { const m = tall ? gate : db[2], o = m.userData.body; return o.state === 'home' ? { x: m.position.x, y: m.position.y + o.h, z: m.position.z, r: o.r, sit: 1 } : null; }; // where Shain sits, while it stands there
  s.words = { el: document.querySelector('#hero-h'), along: 0.905, down: 0.3, size: 1.12, turn: -0.15 };
  s.act = { node: () => s.words.tall ? trip.perch(0) : s.seat(), goal: () => 0, ready: () => !!s.words.tall || !!s.seat(), cloud: [2.75, -0.45], board: 'park', says: innerWidth < 1024 ? ['Scroll', 'with me'] : ['Scroll, I\u2019ll', 'show you around'] };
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
  const s = newSet(), g = s.group, N = 40, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches, side = V(1, 0, 0), foot = V(0, 0, 0);
  put(g, box(10.8, 4.9, 0.18, 0.08), mat('plate'), 7.6, 0, -0.75);
  const gate = [-1.5, 1.5].map(z => block(g, box(0.5, 3.5, 0.5, 0.1), -1, 0, z));
  const lintel = put(g, box(0.7, 0.6, 3.7, 0.12), mat('accent'), -1, 3.5, 0); let sunk = 0; const shore = { a: -99, b: 0 }; // sunk: the gate goes down once every table is through; shore: the floor under the edge of the text, x = a + b z
  const ok = block(g, box(1.5, 0.7, 1.5, 0.14, 0.86), 1.1, 0, 3.1); ok.userData.on = 1;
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
  const wave = (x, z) => keys.wave(x + g.position.x, z);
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
    s.hit = true; wave(-9.4, 0); if (!quiet) trip.crash(); set(ball, V(-10.3, 0.46, 0), upright, 'loose'); ball.home.set(8, 0.45, 4.6); ball.age = 1.5; ball.v.set(17, 3, 1.5); play.roll(ball);
    for (const o of cards) { o.state = 'loose'; o.age = 0; o.flung = false; o.m.userData.glow = 0.8; o.v.set(1 + rnd() * 6.5, 3 + rnd() * 6.5, o.c.z * 1.5 + rnd() * 9 - 4.5); o.spin.set(rnd() * 16 - 8, rnd() * 16 - 8, rnd() * 16 - 8); }
  };
  const stack = now => { s.hit = approved = false; run = null; set(ball, V(0, 0, 400), upright, 'slot'); for (const o of cards) { o.want = false; if (now) set(o, o.stack, o.lean, 'home'); else play.send(o, o.stack, o.lean, 'home', 0, 0.6); } };
  const up = (o, wait) => { if (o.state === 'slot' || o.state === 'held' || (o.state === 'back' && o.then === 'slot')) return; if (o.state === 'home' && o.c.x < -1.5) { o.spot.copy(o.c); o.rest.copy(o.m.quaternion); } play.send(o, seat(o.slot), upright, 'slot', wait, 1.1); };
  s.enter = (p, coming) => {
    stack(true); if (coming) return;
    crash(true); if (!still) for (let n = 0; n < 150; n++) play.move(0.017);
    set(ball, V(8, 0.45, 4.6), upright, 'home'); approved = p > 0.74;
    for (const o of cards) { o.want = still || p > o.after; if (o.want) set(o, seat(o.slot), upright, 'slot'); if (still) Object.assign(o.m.userData, { from: 'block', on: +(PICTURES[0][4 - Math.floor(o.slot / 8)][o.slot % 8] === 'X') }); } play.move(0.001);
  };
  /* he crashes, gets up, walks through the gate and jumps onto the 40 of the text to watch. Where the words leave no room for him he climbs the gate instead */
  s.words = { el: stops[1].querySelector('.big b'), along: 0.74, down: 0.27, turn: 0.15 };
  const got = V(0, 0, 0), beam = { x: -1, z: 1.84 };
  s.act = { got, board: 'run', goal: () => 5, first: () => 0, node: id => [{ x: got.x, y: 0, z: got.z }, { x: -3, y: 0, z: 0 }, { x: 0.6, y: 0, z: 0.2 }, { x: -0.7, y: 0, z: 2.9 }, { x: -1, y: 4.1, z: 0.9, edge: beam }, s.words.tall ? trip.perch(1) : { x: -1, y: 4.1, z: 1.68, sit: 1 }][id], next: (cur, g) => cur === 3 && s.words.tall ? 5 : cur === 0 && got.x > -1.6 ? got.z > 2.5 ? 3 : 2 : cur + Math.sign(g - cur) };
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
  label(s, mouse && !still ? 'Legacy tables: grab one and throw it' : 'Legacy tables', V(-6.6, 3.4, 0), { show: p => p < 0.55 && s.hit && run === null }); label(s, 'LangGraph pipeline', V(1.1, 3.1, 0), { show: p => sunk < 0.1 && !(tall && p > 0.6) });
  label(s, 'Approve the mapping', V(1.1, 1.6, 3.1), { key: true }); const total = label(s, '40-table schema', V(7.6, 5.6, -0.6), { show: p => p > 0.3 || run !== null });
  if (!still) label(s, mouse ? 'Throw me at the wall' : 'Tap me', () => tmp.copy(ball.c).setY(ball.c.y + 1.1), { key: true, show: p => (p > 0.8 || run !== null) && count > 11 && ball.state === 'home' });
  s.view = q => { const p = Math.max(q, run === null ? 0 : ease(run)); return { x: mix(-4.8, 3.9, ease(p)), y: mix(2, 2.4, p), z: 0, az: mix(-30, -12, p), el: mix(26, 17, p), w: mix(14.6, 18.4, ease(p)), h: 8.6 }; };
  s.update = ({ p, a: near, dt }) => {
    if (still) return; clock += dt; if (near === 1 && !s.hit) crash();
    if (run !== null) run = Math.min(1, run + dt / 1.6);
    else if (near === 1) {
      if (p > 0.74 !== approved) { approved = !approved; if (approved) press = 1; }
      let n = 0; for (const o of cards) { const want = p > o.after; if (want === o.want) continue; o.want = want; if (want) up(o, n++ * 0.03 + (o.after > 0.75 ? 0.15 : 0)); else if (o.state === 'slot' || o.state === 'back') play.send(o, o.spot, o.rest, 'home', n++ * 0.02, 0.9); }
    }
    play.move(dt);
    press = Math.max(0, press - dt * 2.4); ok.position.y = -0.24 * Math.max(Math.sin(Math.PI * press), hovered === ok ? 0.5 : 0);
    const seated = cards.filter(o => o.state === 'slot').length; if (seated !== count) { count = seated; total.el.textContent = count === N ? '40-table schema' : `${count} of 40 tables`; }
    full = count === N ? full + dt : 0; const picture = full > 0.8 ? PICTURES[Math.floor((full - 0.8) / 2.8) % PICTURES.length] : null; let through = false;
    for (const o of cards) {
      const u = o.m.userData, flying = o.state === 'back' && o.age > 0; through ||= flying;
      if (o.state !== 'slot') { u.on = +(flying || o.state === 'held' || hovered === o.m); u.from = flying && o.then === 'slot' && o.age > o.time / 2 ? 'block' : 'grey'; o.face = 0; o.since = -9; continue; }
      u.from = 'block'; const col = o.slot % 8, face = +(picture?.[4 - Math.floor(o.slot / 8)][col] === 'X'); if (face !== o.face) { o.face = face; o.since = clock + col * 0.05; }
      const k = clamp((clock - o.since) / 0.5), angle = Math.PI * ease(k); if (k > 0.5 || o.since < 0) u.on = o.face; if (k === 1 && !o.flips) continue; o.flips = k < 1; // each card turns over, a column after the other
      o.m.quaternion.setFromAxisAngle(side, k < 1 ? angle : 0); o.m.position.copy(o.c).sub(foot.set(0, o.h / 2, 0).applyQuaternion(o.m.quaternion)); o.m.position.z += Math.sin(angle) * 0.35;
    }
    gate.forEach(m => { m.userData.on = +(s.step === 1 || through); });
    const down = full > 0.5 && s.words.tall; sunk = damp(sunk, +down, down ? 2.5 : 9, dt); for (const m of [...gate, lintel]) m.position.y = (m === lintel ? 3.5 : 0) - 4.4 * sunk;
    if (tall || flat) return; const on = y => { ray.setFromCamera(point.set((W >= 1600 ? 0.41 : 0.45) * 2 - 1, y), camera); const { origin: o, direction: d } = ray.ray; return { x: o.x - o.y / d.y * d.x - g.position.x, z: o.z - o.y / d.y * d.z }; }, A = on(-0.9), B = on(-0.2); shore.b = (B.x - A.x) / (B.z - A.z); shore.a = A.x - shore.b * A.z;
    if (near === 1 && s.hit) for (const o of cards) if (o.state === 'home' && o.c.x < shore.a + shore.b * o.c.z) { play.wake(o); o.v.set(3 + rnd() * 2.5, 3.5, 0); o.spin.set(0, 0, -6); }
  };
  return s;
}

/* 3. the hospital platform as an exploded view, every service straight above its own schema. A service can be thrown off its plate; the Terraform key puts back what is missing.
   On call: services fail one after another, a click restarts them, and the third one missed takes everything down */
function layers() {
  const s = newSet(), g = s.group, N = 14, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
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
  const wave = () => keys.wave(g.position.x, 0), tell = () => s.report?.({ on: !!game && !game.over, score: game?.score || 0, lives: game?.lives || 0, said });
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
  tag('Next.js', web, 2.6, 0.5); tag('API Gateway, VPC Link', api, 3.4, 0.5); tag('S3', svc, 6.2, 1.5); tag('Zoom SDK', svc, -6.2, 1.5);
  tag('A schema per service', pg, 1.3, -0.45);
  const plan = label(s, 'Terraform', () => tmp.set(-7.4, 1.6, 2.7), { key: true, show: () => !game }); let planned = 'Terraform';
  if (!still) {
    label(s, mouse ? 'Grab a service and throw it' : 'Tap a service', () => tmp.copy(nearest.c).setY(nearest.c.y + 1.3), { key: true, show: p => p < 0.22 && !touched && !game });
    label(s, mouse ? 'Failing: click to restart it' : 'Failing: tap to restart it', () => { const o = services.find(o => o.fuse) || services[0]; return tmp.copy(o.home).setY(o.home.y + 1.4); }, { key: true, show: () => !!game && !game.over && game.score < 2 && services.some(o => o.fuse) });
  }
  /* he pulls himself up on the services, then up the tower, and sits on top of it */
  const top = m => m.position.y + 0.7; s.act = { board: 'sky', brisk: true, first: () => 0, goal: p => p < 0.04 ? 0 : p < 0.34 ? 1 : 4, next: (cur, g) => g < cur && cur > 1 ? 1 : cur + Math.sign(g - cur), node: id => [{ x: 1.4, y: 0, z: 4.2 }, { x: 3, y: svc.position.y + 0.32, z: 1.8, edge: { x: 3, z: 2.6 } }, { x: 0.2, y: top(api), z: api.position.z + 0.95, hang: 1, face: Math.PI }, { x: 0.1, y: top(web), z: web.position.z + 0.2, edge: { x: 0.1, z: web.position.z + 0.95 } }, { x: 0.1, y: top(web), z: web.position.z + 0.78, sit: 1 }][id] };
  s.view = p => {
    const e = ease(clamp(p * 1.4)), a = { x: 0, y: mix(2.2, 5.6, e), z: 0, az: mix(-38, 24, p), el: mix(30, 20, p), w: 15.6, h: mix(9, 15, e) }; if (duty < 0.001) return a;
    const b = { x: 0, y: svc.position.y + 1, z: -0.8, az: -12, el: 44, w: tall ? 9.6 : 12.5, h: tall ? 9 : 10.5 }, k = ease(duty); for (const f in a) a[f] = mix(a[f], b[f], k); return a;
  };
  s.update = ({ p, a: near, t, dt }) => {
    duty = still ? 0 : damp(duty, +!!game, 3.5, dt); const gap = mix(0.12, 2.3, ease(clamp(p * 1.4))), aside = ease(duty);
    pg.position.y = 0.24 + gap * 0.6; svc.position.y = pg.position.y + 0.52 + gap; api.position.y = svc.position.y + mix(1.2 + gap * 0.8, -0.2, aside); web.position.y = api.position.y + 0.75 + gap * 0.6 * (1 - aside); api.position.z = web.position.z = -4.6 * aside; // in a round the tower steps back, so no service hides behind it
    if (!built && near > 0.62) { built = true; all.forEach((o, i) => { o.m.visible = true; o.c.set(o.home.x, svc.position.y + 9 + rnd() * 3, o.home.z); play.send(o, o.home, flat, 'home', i * 0.045, 0.75); }); }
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
    const gone = missing(), text = still ? 'Terraform' : `terraform apply: ${gone ? gone + ' to add' : 'no changes'}`; if (text !== planned) plan.el.textContent = planned = text;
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

/* 4. the fleet: a city with a few hundred of the vehicles, so the streets stay readable */
function city() {
  const s = newSet(), g = s.group, N = 300, HALF = 16, ROADS = 9, BIG = 2.8; // BIG: truck 118 has to carry him
  const pads = many(g, box(2.9, 0.08, 2.9, 0.03), 64, mat('plate')), homes = many(g, new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 256, mat('block'));
  const lots = Array.from({ length: 256 }, () => ({ w: 0.7 + rnd() * 0.5, d: 0.7 + rnd() * 0.5, h: 0.25 + rnd() ** 3 * 1.9, at: rnd() * 0.5 }));
  for (let i = 0; i < 64; i++) place(pads, i, (i % 8) * 4 - 14, 0, Math.floor(i / 8) * 4 - 14);
  s.ground = (x, z) => { const i = Math.floor((x + 16) / 4), j = Math.floor((z + 16) / 4); if (i < 0 || j < 0 || i > 7 || j > 7) return 0; const u = x - i * 4 + 14, v = z - j * 4 + 14, b = lots[(j * 8 + i) * 4 + (u > 0) + 2 * (v > 0)]; return Math.abs(Math.abs(u) - 0.68) < b.w / 2 && Math.abs(Math.abs(v) - 0.68) < b.d / 2 ? 0.08 + b.h : 0.08; }; // the roofs
  const truck = truckParts(), cars = many(g, truck.cargo, N), cabs = many(g, truck.cab, N, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  const park = (i, x, z, ry, size = 1) => { const o = { ry, sx: size, sy: size, sz: size }; place(cars, i, x, 0.01, z, o); place(cabs, i, x, 0.01, z, o); };
  const fleet = Array.from({ length: N }, (_, i) => {
    const kind = i === 0 ? 'amber' : rnd() < 0.8 ? 'accent' : rnd() < 0.3 ? 'amber' : 'grey', dir = rnd() < 0.5 ? 1 : -1;
    return { kind, dir, along: rnd() < 0.5, road: Math.floor(rnd() * ROADS) * 4 - HALF, at: rnd() * HALF * 2, speed: kind === 'accent' ? 0.7 + rnd() * 0.9 : 0, side: dir * (kind === 'accent' ? 0.17 : 0.42) };
  });
  Object.assign(fleet[0], { along: true, road: 0, dir: 1, at: HALF - 6.5, side: 0.1 }); for (const c of fleet) if (c !== fleet[0] && c.along && !c.road) c.road = 4 * (1 + Math.floor(rnd() * 4)) * (rnd() < 0.5 ? -1 : 1); // the street he takes is free
  const lanes = new Map(); // one lane, one speed and even gaps, so no truck drives through the one in front; parked ones keep off the crossings
  for (const c of fleet) { if (c === fleet[0]) continue; const moving = c.kind === 'accent', id = [c.along, c.road, c.dir, moving].join(); if (!lanes.has(id)) lanes.set(id, []); lanes.get(id).push(c); }
  for (const lane of lanes.values()) lane.forEach((c, j) => {
    if (c.speed) { c.speed = lane[0].speed; c.at = (j + rnd() * 0.45) * HALF * 2 / lane.length; }
    else { let slot = (j * 3 + 2) % 16; c.at = Math.floor(slot / 2) * 4 + (slot % 2 ? 2.7 : 1.3); }
  });
  painters.push(() => { fleet.forEach((c, i) => cars.setColorAt(i, C[c.kind])); cars.instanceColor.needsUpdate = true; });
  const says = { accent: 'moving', amber: 'idle, ignition on', grey: 'parked' }, first = 'Truck 118: idle 4 min, ignition on';
  fleet.forEach((c, i) => { c.x = c.z = 0; c.userData = { says: i ? `Truck ${i < 118 ? i : i + 1}: ${says[c.kind]}` : first }; });
  let who = fleet[0], told = first; const tagged = label(s, first, () => tmp.set(who.x, who === fleet[0] ? 2.9 : 1.1, who.z), { key: true }), pole = put(g, new T.CylinderGeometry(0.02, 0.02, 0.7, 6), mat('amber'));
  s.pick = r => { // the vehicle nearest to the pointer, on the ground
    const { origin: o, direction: v } = r, k = -o.y / v.y; if (!(k > 0)) return null;
    const x = o.x + v.x * k - g.position.x, z = o.z + v.z * k; if (Math.hypot(me.x - x, me.z - z) < 0.95) return fleet[0]; /* the one to drive is easy to hit */ let best = null, d = 1;
    for (const c of fleet) { const q = Math.hypot(c.x - x, c.z - z); if (q < d) { d = q; best = c; } }
    return best;
  };
  /* truck 118 can be driven: arrows or WASD while the wheel is taken. Buildings stop it and hop, other vehicles are pushed aside and drift back */
  s.keyTruck = fleet[0]; const me = { x: fleet[0].at - HALF, z: fleet[0].road + fleet[0].side, turn: 0, v: 0 }, keys = new Set(); let ride = 0, driving = false;
  lots.forEach((b, i) => { const c = Math.floor(i / 4); b.x = (c % 8) * 4 - 14 + (i % 2 ? 0.68 : -0.68); b.z = Math.floor(c / 8) * 4 - 14 + (i % 4 > 1 ? 0.68 : -0.68); b.hop = 0; });
  fleet.forEach(c => { c.ox = c.oz = 0; });
  s.drive = on => { driving = on; keys.clear(); if (on) mine = true; };
  /* he surfs across the town on the roof of truck 118, with the scroll; once the reader has driven it, it stays where it was parked */
  let mine = false, lean = 0; const across = p => mix(-6.5, 5.5, ease(p)), deck = 0.01 + 0.288 * BIG;
  s.road = p => ({ x: me.x + mix(-1.5, 1.5, p), z: me.z, size: 0.68 }); s.enter = p => { mine = false; me.x = across(p); me.z = fleet[0].side; me.turn = me.v = 0; };
  s.act = { board: 'truck', goal: () => 0, box: () => ({ x: me.x, y: deck, z: me.z, turn: me.turn }), node: () => { const go = ease(clamp(Math.abs(me.v) / 2.4)), look = Math.atan2(camera.position.x - g.position.x - me.x, camera.position.z - me.z) * 0.7, ahead = me.turn + Math.PI / 2; return { x: me.x - Math.cos(me.turn) * 0.2, y: deck, z: me.z + Math.sin(me.turn) * 0.2, size: 0.68, go, way: lean, face: look + wrap(ahead - look) * go * 0.8 }; } };
  s.key = (code, down) => { const k = { ArrowUp: 'go', KeyW: 'go', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }[code]; if (k) keys[down ? 'add' : 'delete'](k); return !!k; };
  const steer = dt => {
    const push = keys.has('go') - keys.has('back'), wheel = keys.has('left') - keys.has('right');
    me.v = driving ? mix(me.v, push > 0 ? 5 : push * 2.2, 1 - Math.exp(-(push ? 1.8 : 2.6) * dt)) : 0;
    me.turn += wheel * clamp(Math.abs(me.v) / 1.6) * Math.sign(me.v) * 2.6 * dt;
    me.x = clamp(me.x + Math.cos(me.turn) * me.v * dt, -HALF - 1, HALF + 1); me.z = clamp(me.z - Math.sin(me.turn) * me.v * dt, -HALF - 1, HALF + 1);
    for (const b of lots) { // out of a building by the nearest wall
      const dx = me.x - b.x, dz = me.z - b.z, ix = b.w / 2 + 0.42 - Math.abs(dx), iz = b.d / 2 + 0.42 - Math.abs(dz); if (ix <= 0 || iz <= 0) continue;
      if (ix < iz) me.x += Math.sign(dx) * ix; else me.z += Math.sign(dz) * iz;
      if (Math.abs(me.v) > 1.2) b.hop = 1; me.v *= 1 - Math.min(1, 6 * dt);
    }
  };
  const shove = () => { for (const c of fleet) { if (c === fleet[0]) continue; const dx = c.x - me.x, dz = c.z - me.z, d = Math.hypot(dx, dz); if (d < 1) { const f = (1 - d) / (d || 1) * 0.5; c.ox += dx * f; c.oz += dz * f; } } };
  let road = 0, was = 0, parked = 0; // road: the vehicles' own clock
  s.view = p => { const r = ease(ride), f = Math.max(parked, +tall) * 0.75; return { x: mix(mix(mix(-1, 1, p), me.x, f), me.x, r), y: 0.4, z: mix(mix(mix(0, 1.2, p), me.z, f), me.z, r), az: mix(-42, 22, p), el: mix(mix(44, 27, p), 42, r), w: mix(tall ? mix(17, 11, ease(p)) : mix(27, 15, ease(p)), 9.5, r), h: mix(mix(17, 10, ease(p)), 6.5, r) }; }; // the camera goes along with a driven truck
  s.update = ({ p, a, t, dt }) => {
    ride = damp(ride, +driving, 3.5, dt); parked = damp(parked, +mine, 2, dt); const turned = me.turn; if (driving) steer(dt); else if (mine) me.v = 0; else if (still) me.x = across(p); else { me.v = damp(me.v, clamp((across(p) - me.x) * 5, -6, 6), 5, dt); me.x += me.v * dt; } shove(); lean = damp(lean, clamp((turned - me.turn) / Math.max(dt, 0.001) * 0.5, -1, 1), 6, dt);
    road += t - was; was = t;
    lots.forEach((b, i) => { const c = Math.floor(i / 4), e = ease(clamp((a - b.at) * 2)); place(homes, i, (c % 8) * 4 - 14 + (i % 2 ? 0.68 : -0.68), 0.08, Math.floor(c / 8) * 4 - 14 + (i % 4 > 1 ? 0.68 : -0.68), { sx: b.w, sy: Math.max(0.01, b.h * e * (1 + 0.5 * Math.sin((b.hop = damp(b.hop, 0, 4, dt)) * Math.PI * 3) * b.hop) * (s.step > 1 ? 1 + 0.45 * Math.sin(t * 3.2 - (c % 8) * 0.8 - Math.floor(c / 8) * 0.5) : 1)), sz: b.d }); });
    fleet.forEach((c, i) => {
      const d = ((c.at + c.dir * c.speed * road) % (HALF * 2) + HALF * 2) % (HALF * 2) - HALF;
      if (!i) { c.x = me.x; c.z = me.z; park(0, me.x, me.z, me.turn, BIG); return; }
      c.ox = damp(c.ox, 0, 0.8, dt); c.oz = damp(c.oz, 0, 0.8, dt); c.x = (c.along ? d : c.road - c.side) + c.ox; c.z = (c.along ? c.road + c.side : d) + c.oz;
      park(i, c.x, c.z, (c.along ? (c.dir > 0 ? 0 : Math.PI) : c.dir * -Math.PI / 2) + (c.ox + c.oz) * 1.5);
    });
    who = !driving && fleet.includes(hovered) ? hovered : fleet[0]; const says = who === fleet[0] && (driving || Math.abs(me.v) > 0.3) ? `Truck 118: ${Math.round(Math.abs(me.v) * 12)} km/h` : who.userData.says; if (says !== told) tagged.el.textContent = told = says;
    pole.visible = who !== fleet[0]; pole.position.set(who.x, 0.5, who.z);
    homes.instanceMatrix.needsUpdate = cars.instanceMatrix.needsUpdate = cabs.instanceMatrix.needsUpdate = true;
  };
  return s;
}

/* Shain, sculpted in Blender (tools/avatar): one rigged model, 3 high, soles at 0, facing the reader. It arrives after the page; until then pose() does nothing */
const SIZE = 0.74;
function figure(parent) {
  const me = new T.Group(), rig = new T.Group(), bone = {}, skins = {}, night = { hair: '#2a2529', navy: '#34407c', denim: '#66718c', tee: '#24262e', board_dark: '#59627a', dark: '#2c2e37' }, deck = new T.Group(), rest = {}, Q = () => dummy.quaternion.clone().identity(), qa = Q(), qb = Q(), qc = Q(), S = V(0, 0, 0), E = V(0, 0, 0), D = V(0, 0, 0), P = V(0, 0, 0); let lids = null, hipY = 0, grown = 0; parent.add(me, deck); me.add(rig); // the board is not part of him: he gets off it in every set
  new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).load(new URL('shain.glb', import.meta.url).href, ({ scene: model }) => {
    model.traverse(o => { if (o.isBone) bone[o.name] = o; if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const m = o.isSkinnedMesh ? o.material : o.material = o.material.clone(); skins[m.name + (o.isSkinnedMesh ? '' : '_board')] = m; m.userData.day = m.color.clone(); if (m.name !== 'eye' && m.name !== 'shine') m.onBeforeCompile = sh => { sh.uniforms.rim = rim; sh.fragmentShader = 'uniform float rim;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += vec3(.6, .72, 1.) * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 4.) * rim;\n#include <opaque_fragment>'); }; if (o.morphTargetInfluences) lids = o.morphTargetInfluences; });
    const parts = new Set(); model.traverse(o => { if (o.isBone) { const v = rest[o.name] = o.position.clone(); for (let p = o.parent; p.isBone; p = p.parent) v.add(p.position); } if (o.isMesh && !o.isSkinnedMesh) { while (o.parent !== model) o = o.parent; parts.add(o); } }); for (const o of parts) deck.add(o);
    bone.head.scale.setScalar(1.14); skins.blue_board.emissive.set('#5b9dff'); hipY = bone.hips.position.y; for (const k of 'LR') { bone['legU' + k].rotation.order = 'ZYX'; bone['foot' + k].rotation.order = 'XZY'; }
    const dress = () => { const dark = html.dataset.theme === 'dark'; for (const k in skins) { const n = night[k === 'dark_board' ? 'board_dark' : k]; if (n) dark ? skins[k].color.set(n) : skins[k].color.copy(skins[k].userData.day); } }; painters.push(dress); dress(); rig.add(model); dirty = true;
  });
  /* go: 0 standing, 1 riding; way: -1 to 1, where to; air: 1 at the top of a jump; cheer: 1 with a fist up; beat: 1 while the song plays; fly: 1 off the ground, where the board lights up; eyes: 1 shut, below 0 wide open; sit: 1 on an edge, with his legs over it; walk: 1 walking, step: how far through his stride, in radians; tuck: 1 knees up; trail: 1 legs hanging behind him; turnTo, lift: how far the head turns and rises to face the reader */
  return { me, rig, bone, deck, rest, get here() { return grown > 0.6; }, get grown() { return rig.scale.x; },
  /* his hands on two points of the world, elbows out: call it after pose(). how: 0 to 1 */
  hold(L, R, how) {
    if (!hipY || how < 0.01) return; me.updateWorldMatrix(true, true); const big = me.scale.x * rig.scale.x; bone.chest.getWorldQuaternion(qa); qb.copy(qa).invert();
    for (const [k, s, to] of [['L', 1, L], ['R', -1, R]]) {
      const A = 0.3286, B = 0.4396; bone['armU' + k].getWorldPosition(S); D.subVectors(to, S).applyQuaternion(qb).divideScalar(big); const d = clamp(D.length(), 0.16, A + B - 0.004); D.normalize(); // in his chest's own axes
      const c = (A * A + d * d - B * B) / (2 * A * d); P.set(s, -0.55, -0.35); P.addScaledVector(D, -P.dot(D)).normalize(); E.copy(D).multiplyScalar(A * c).addScaledVector(P, A * Math.sqrt(Math.max(0, 1 - c * c))); // the elbow
      P.copy(D).multiplyScalar(d).sub(E).normalize(); E.normalize(); qc.setFromUnitVectors(S.set(0.2 * s, -0.26, -0.02).normalize(), E); P.applyQuaternion(qc.clone().invert()); bone['armU' + k].quaternion.slerp(qc, how);
      bone['armL' + k].quaternion.slerp(qc.setFromUnitVectors(S.set(0.17 * s, -0.39, 0.11).normalize(), P), how);
    }
  },
  pose({ go = 0, way = 0, air = 0, cheer = 0, beat = 0, fly = 0, eyes = 0, sit = 0, walk = 0, step = 0, tuck = 0, trail = 0, turnTo = 0, lift = 0, t = 0, dt = 1 }) {
    if (!hipY) return; skins.glow_board.emissiveIntensity = mix(0.35, 3, fly); skins.blue_board.emissiveIntensity = fly * 1.1; grown = still ? 1 : Math.min(1, grown + dt * 1.6); rig.scale.setScalar(Math.max(0.001, ease(grown))); const nod = Math.sin(t * 4.71), breath = Math.sin(t * 1.7), out = Math.max(go, air), calm = 1 - out, listen = beat * calm * (1 - cheer), crouch = go * 0.13 + air * 0.2 + Math.abs(nod) * 0.02 * beat, turn = way * go;
    const drop = 0.012 + crouch * (1 - sit) + walk * 0.05 * Math.abs(Math.sin(step)), lean = turn * 0.1 * go; bone.hips.position.set(lean - 0.03 * calm, hipY - drop, -0.05 * out); bone.hips.rotation.set(walk * 0.06, walk * 0.12 * Math.sin(step), 0);
    for (const [k, s] of [['L', 1], ['R', -1]]) { // two-bone legs: the feet stay on the board, the knees find their place
      const dx = s * (0.195 + 0.22 * out) - (s * 0.16 + bone.hips.position.x), dy = 0.93 - drop - 0.2 - walk * 0.17 * Math.max(0, Math.cos(step) * s) - tuck * (s === 1 ? 0.4 : 0.24), dz = -0.04 + (s === 1 ? 0.05 : -0.02) * calm + walk * 0.36 * Math.sin(step) * s + tuck * 0.12 - (-0.015 + bone.hips.position.z), A = 0.366, B = 0.368, D = Math.min(Math.hypot(dx, dy, dz), A + B - 0.001), side = Math.atan2(dx, dy), knee = Math.PI - Math.acos((A * A + B * B - D * D) / (2 * A * B)), hip = -Math.acos((A * A + D * D - B * B) / (2 * A * D)) - Math.atan2(dz, Math.hypot(dx, dy)), toe = s * (0.16 + 0.12 * out);
      bone['legU' + k].rotation.set(hip, 0, side); bone['legL' + k].rotation.x = knee; bone['foot' + k].rotation.set(-hip - knee, toe, -side);
      if (sit) { bone['legU' + k].rotation.set(mix(hip, -1.38, sit), 0, mix(side, s * 0.1, sit)); bone['legL' + k].rotation.x = mix(knee, 1.18 + Math.sin(t * 2.3 + s * 1.2) * 0.3, sit); bone['foot' + k].rotation.set(mix(-hip - knee, 0.22, sit), mix(toe, s * 0.12, sit), mix(-side, 0, sit)); }
      if (trail) { bone['legU' + k].rotation.set(mix(hip, 0.12 + Math.sin(t * 2.6 + s) * 0.16, trail), 0, mix(side, s * 0.08, trail)); bone['legL' + k].rotation.x = mix(knee, 0.5 + Math.sin(t * 2.6 + s - 0.8) * 0.22, trail); bone['foot' + k].rotation.set(mix(-hip - knee, 0.5, trail), mix(toe, 0, trail), mix(-side, 0, trail)); }
    }
    bone.spine.rotation.set(0.03 + out * 0.16 + sit * 0.07, turn * 0.22, -turn * 0.1 + 0.02 * calm); bone.chest.rotation.set(breath * 0.012 + out * 0.06, turn * 0.25, -0.03 * calm);
    const face = 1 - go * 0.6; bone.neck.rotation.set(-out * 0.08 + nod * 0.05 * beat - lift * 0.22 * face, turn * 0.2 + turnTo * 0.4 * calm, 0); bone.head.rotation.set(-out * 0.12 + nod * 0.07 * beat - lift * 0.36 * face - trail * 0.42, turn * 0.42 + turnTo * 0.6 * calm + Math.sin(t * 0.43) * 0.06 * calm, 0.05 * calm + nod * 0.035 * beat);
    const arm = (k, s, up, fore, twist, bend) => { bone['armU' + k].rotation.set(fore, twist * s, up * s); bone['armL' + k].rotation.set(bend[0], 0, bend[1] * s); }, wave = Math.sin(t * 3.1) * 0.06 * go;
    const lap = [-0.26, -0.46, -0.78, -0.42], onLap = (v, i) => mix(v, lap[i], sit), l = [mix(-0.3 + breath * 0.012, 0.62 + air * 0.5 + wave - turn * 0.12, out), mix(0.06, -0.15, out), mix(-0.32, -0.3, out), mix(-0.05, 0.1, out)].map(onLap), swing = walk * 0.62 * Math.sin(step); arm('L', 1, l[0], l[1] + swing, 0, [l[2] - walk * 0.45, l[3]]);
    const up = [mix(-0.3 + breath * 0.012, 0.62 + air * 0.5 - wave + turn * 0.12, out), mix(0.02, -0.15, out), mix(-0.4, -0.3, out), mix(-0.05, 0.1, out)].map(onLap), ear = [1.42, -0.25, -0.35, 1.62], fist = [2.05 + nod * 0.05, -0.1, -0.1, -0.1], q = up.map((v, i) => mix(mix(v, ear[i], listen), fist[i], cheer)); arm('R', -1, q[0], q[1] - swing, 0, [q[2] - walk * 0.45, q[3]]);
    if (lids) { const b = t % 4.3; lids[0] = eyes || (t ? Math.max(0, 1 - Math.abs(b - 0.12) / 0.09, t % 11 > 10.6 ? 1 - Math.abs(t % 11 - 10.75) / 0.09 : 0) : 0); }
  } };
}

/* 5. experience: a staircase read from the page's own list, the newest job on top: whose job, when, and what came of it. Shain climbs it from left to right with the scroll, oldest to newest; the tools on a step jump as he lands and can be thrown */
function stairs() {
  const s = newSet(), g = s.group, items = [...document.querySelectorAll('.roles > li')], N = items.length, WIDE = 3.3, RISE = 0.76, DEEP = 3.2, TALL = 1.72;
  const years = li => { const all = li.dataset.when.split(','), from = all[0].slice(0, 4), end = all.at(-1).split(':')[1]; if (end === 'now') return `${from} to now`; const [y, m] = end.split('-').map(Number), to = m === 1 ? y - 1 : y; return +from === to ? from : `${from} to ${to}`; };
  put(g, box(N * WIDE + 1.4, 0.3, DEEP + 1.4, 0.12), mat('plate'));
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
    m.userData.click = go; li.addEventListener('click', go); const step = { li, m, face, high, x, press: 0, tools: [] };
    icons.forEach((t, k) => { const key = block(g, box(0.58, 0.28, 0.58, 0.08, 0.9), x + (k - (icons.length - 1) / 2) * 0.62, 0.3 + high, 1.12); logo(key, t, 0.4, 0.28); key.userData.toy = { step }; tools.push(key); step.tools.push(key); }); return step;
  });
  const under = x => steps[N - 1 - Math.floor((x + N * WIDE / 2) / WIDE)], roof = q => 0.3 + q.high * q.m.scale.y - q.press * 0.14;
  const ground = (x, z, y) => { const q = Math.abs(z) < DEEP / 2 && under(x); return q && y > roof(q) - 0.2 ? roof(q) : Math.abs(z) < DEEP / 2 + 0.7 && Math.abs(x) < N * WIDE / 2 + 0.7 ? 0.3 : 0; };
  const bump = (o, z0) => { // a step is a wall to whatever is lower than its top
    if (o.c.z > 7) { o.c.z = 7; o.v.z *= -0.4; } if (o.state === 'held') return; const q = Math.abs(o.c.z) < DEEP / 2 + 0.2 && under(o.c.x); if (!q || o.c.y > roof(q) - 0.2) return;
    if (z0 > DEEP / 2 || o.c.z > 1) { o.c.z = DEEP / 2 + 0.21; o.v.z = Math.max(1, -0.4 * o.v.z); } else { o.c.x = q.x - WIDE / 2 - 0.3; o.v.x = -0.5 * Math.abs(o.v.x); }
  };
  const play = toys(tools, ground, bump); let ended = 0, behind = 0;
  s.picks = [...steps.map(q => q.m), ...(still ? [] : tools)]; s.grab = m => { m.userData.body.wait = 4; play.grab(m); }; s.drop = play.drop; s.nudge = play.nudge; s.strike = play.strike; s.solid = play.solid; s.ground = ground; s.bump = bump; s.hop = m => { m.userData.body.wait = 2; play.hop(m); };
  const land = q => { q.press = 1; keys.wave(g.position.x + q.x, 2.4); for (const m of q.tools) { const o = m.userData.body; if (o.state !== 'home') continue; play.wake(o); o.wait = 1; o.v.set(rnd() - 0.5, 5 + rnd() * 2.5, rnd() * 0.6); o.spin.set(rnd() * 12 - 6, 0, rnd() * 12 - 6); } };
  const dark = new T.Color('#0b0c0e'), light = new T.Color('#ffffff');
  // f counts steps climbed: a pause on each one, then the jump
  const along = f => { const i = Math.min(N - 1, Math.floor(f)), q = f - i, A = steps[N - 1 - i], B = steps[Math.max(0, N - 2 - i)], k = still ? Math.round(q) : clamp((q - 0.22) / 0.56); return { x: mix(A.x, B.x, k), y: mix(A.high, B.high, k), air: still ? 0 : Math.sin(Math.PI * k) }; };
  /* he starts on the floor with the board on his back, and a glider picks him up from the last step */
  const FOOT = -N * WIDE / 2 - 1.75, last = steps[0]; s.road = p => { const k = ease(clamp((p - 0.2) / 0.6)); return { x: mix(FOOT, last.x + 0.5, k), y: mix(0, roof(last) + 0.35, k), z: -0.35 }; };
  s.act = { board: 'back', brisk: true, first: p => p > 0.03 ? 1 + Math.round(clamp(p) * (N - 1)) : 0, goal: p => 1 + Math.round(clamp(p) * (N - 1)), next: (cur, g) => Math.abs(g - cur) > 1 ? g : cur + Math.sign(g - cur), /* two steps behind the reader: one long jump */ wing: id => id === N, land: id => { if (id) land(steps[N - id]); }, node: id => { if (!id) return { x: FOOT, y: 0, z: -0.35 }; const q = steps[N - id]; return { x: q.x, y: roof(q), z: -0.35, edge: { x: q.x - WIDE / 2 + 0.05, z: -0.35 }, cheer: id === N ? ended : 0 }; } };
  s.view = p => { const q = along(clamp(p) * (N - 1)), near = tall || flat; const end = ease(clamp((p - 0.84) / 0.16)); return { x: q.x * (near ? 0.9 : 0.8) - 2 * (1 - ease(clamp(p / 0.12))) - behind, y: (near ? q.y + 0.1 : q.y * 0.6 + 0.9) + end * 1.2, z: 0, az: mix(-24, 10, p), el: 17, w: near ? 10.5 : 13.6, h: (near ? 7 : 8.8) + end * 1.6 }; }; // at the end there is room for the glider
  s.update = ({ p, a, t, dt }) => {
    const f = clamp(p) * (N - 1), now = N - 1 - Math.round(f), up = i => still ? 1 : Math.max(0.01, ease(clamp((a - (N - 1 - i) * 0.06) * 3))); ended = damp(ended, +(p > 0.96), 6, dt); const him = trip.where(4), gap = him === null ? 0 : along(clamp(p) * (N - 1)).x * 0.8 - him; behind = damp(behind, gap - clamp(gap, -5, 4), 7, dt); // behind: how far the camera holds back for him
    steps.forEach((q, i) => {
      q.press = damp(q.press, 0, 7, dt); q.m.scale.y = up(i); q.m.position.y = 0.3 - q.press * 0.14; q.m.userData.on = +(i === now || hovered === q.m); q.face.material.color.copy(dark).lerp(light, still ? q.m.userData.on : q.m.userData.glow);
      q.face.material.opacity = clamp(2.35 - Math.abs(i - N + 1 + f)); // names that would be cut off by the edge fade out first
      const open = i === now; if (q.li.classList.contains('is-on') !== open) q.li.classList.toggle('is-on', open);
    });
    for (const m of tools) { const o = m.userData.body; o.home.y = roof(o.step) + o.h / 2; if (o.state === 'home') { o.c.copy(o.home); o.was = true; } m.userData.on = +(o.state === 'held' || hovered === m); }
    play.move(dt);
  };
  return s;
}

/* 6. the stack: 24 tools, 24 keys */
function keyboard() {
  const s = newSet(), g = s.group, tools = [...document.querySelectorAll('.tools [data-icon]')];
  put(g, box(12.4, 0.5, 5.1, 0.2), mat('plate'));
  s.ground = (x, z) => Math.abs(x) < 5.9 && Math.abs(z) < 2.2 ? 1.2 : Math.abs(x) < 6.2 && Math.abs(z) < 2.55 ? 0.5 : 0;
  let call = -1, asked = 0; const capGeo = box(1.34, 0.8, 1.34, 0.15, 0.84); // call: the key that was clicked
  const keys = tools.map((el, i) => {
    const m = block(g, capGeo, (i % 8 - 3.5) * 1.47, 0.42, (Math.floor(i / 8) - 1) * 1.47);
    logo(m, el.dataset.icon, 0.66, 0.8);
    s.picks.push(m); m.userData.click = () => { m.userData.hit = 1; call = i; }; label(s, el.textContent, () => tmp.copy(m.position).setY(m.position.y + 1.5), { key: true, show: () => hovered === m });
    return { m, at: rnd() * 0.45, from: 5 + rnd() * 5, turn: (rnd() - 0.5) * 3 };
  });
  /* he drops onto the keys and hops from one to the next, to any key you click, and at the end to the one with his board */
  const PATH = [17, 8, 1, 10, 19, 12, 3, 13, 22, 14, 5, 15, 7], topOf = m => ({ hop: 1, x: m.position.x, y: m.position.y + 0.8, z: m.position.z });
  s.act = { board: 'park', brisk: true, park: () => topOf(keys[7].m), first: p => Math.round(clamp(p) * (PATH.length - 1)), goal: p => { if (Math.abs(p - asked) > 0.03) call = -1; if (call < 0) asked = p; return call < 0 ? Math.round(p * (PATH.length - 1)) : 100 + call; }, next: (cur, g) => g > 99 || cur > 99 || Math.abs(g - cur) > 2 ? g : cur + Math.sign(g - cur),
    land: id => { const m = keys[id > 99 ? id - 100 : PATH[id]].m; m.userData.hit = 1; }, node: id => { const n = topOf(keys[id > 99 ? id - 100 : PATH[id]].m); if (id === PATH.length - 1 || id === 107) n.y += 0.305 * 0.74; return n; } };
  s.view = p => ({ x: 0, y: 0.6, z: 0, az: mix(-28, 14, p), el: mix(38, 50, p), w: 14.2, h: 8.4 });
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
  const keys = links.map((a, i) => key(3.1, 0.9, 1.6, (i - 1) * 3.3, -1.65, 'block', a.textContent, 0.25, a.href));
  keys.push(key(9.7, 1.3, 3, 0, 0.95, 'accent', 'Email me \u21b5', 0.2, document.querySelector('#contact .btn').href));
  s.act = { board: 'park', goal: () => 0, node: () => ({ x: 3.95, y: keys.at(-1).position.y + 1.3, z: 2.16, sit: 1, size: 1.05 }), says: innerWidth < 1024 ? ['That\u2019s it.', 'Email me?'] : ['That\u2019s the tour.', 'Email me?'] };
  s.view = p => ({ x: 0, y: 0.6, z: 0, az: mix(-26, -12, p), el: 40, w: 12.6, h: 7 });
  s.update = ({ t, dt }) => keys.forEach((m, i) => { const u = m.userData, wave = still ? 0 : Math.max(0, Math.sin(t * 1.3 - i * 0.5) - 0.9) * 1.8; u.press = damp(u.press || 0, hovered === m || (s.foot && m === keys.at(-1)) ? 1 : 0, 12, dt); m.position.y = 0.4 - u.press * 0.28 - wave; });
  return s;
}

const build = { platform, migration, layers, city, stairs, keyboard, enterKey };
const sets = stops.map((el, j) => { making = j; return build[el.dataset.stop](); }); making = -1;
sets.forEach((s, i) => { s.group.position.x = i * GAP; });
/* the name of the next stop, lying on the floor: grey letters that turn blue as the rider passes. One pair of textures serves every flight */
const names = stops.map(e => document.querySelector(`.nav__links [href="#${e.id}"]`)?.textContent || 'Contact');
const sign = (() => {
  const w = innerWidth < 1024 ? 15 : 27, d = w * 0.26; let text = '';
  const make = colour => decal(scene, w, d, 0, (c, cw, ch) => {
    c.font = `600 ${ch * 0.8}px "IBM Plex Sans", sans-serif`; c.letterSpacing = `${-ch * 0.03}px`; const wide = c.measureText(text).width; if (wide > cw * 0.96) c.font = `600 ${ch * 0.8 * cw * 0.96 / wide}px "IBM Plex Sans", sans-serif`;
    c.fillStyle = '#' + C[colour].getHexString(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cw / 2, ch * 0.54);
  }, innerWidth < 1024 ? 1024 : 2048);
  const base = make('line'), fill = make('accent'); painters.push(() => { text = ''; });
  return Object.assign((i, x, alpha) => {
    base.visible = alpha > 0.01; fill.visible = false; if (!base.visible) return;
    if (names[i + 1] !== text) { text = names[i + 1]; use(i); base.userData.redraw(); use(i + 1); fill.userData.redraw(); }
    const mid = (i + 0.5) * GAP, f = clamp((x - mid + w / 2) / w); base.position.set(mid, 0.012, -d * 0.72); base.material.opacity = alpha * 0.55;
    fill.visible = f > 0.002; fill.scale.x = f || 1; fill.material.map.repeat.x = f || 1; fill.position.set(mid - w / 2 + w * f / 2, 0.016, -d * 0.72); fill.material.opacity = alpha;
  }, { flat: [base, fill] });
})();
/* the glider that takes him from the last step to the stack: a sail with a frame under it. Its origin is the bar he holds, its nose points to +z */
function glider(parent) {
  const g = new T.Group(), NU = 28, NV = 8, at = [], index = []; parent.add(g); g.visible = false;
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const u = i / NU * 2 - 1, w = Math.abs(u), v = j / NV, nose = 1.45 - w * 1.75 - w * w * 0.25, tail = -0.75 - 0.3 * w + 0.22 * Math.sin(Math.PI * Math.min(1, w * 1.0)); at.push(u * 2.9, 1.42 + 0.3 * Math.sin(Math.PI * v) * (1 - w * 0.6) + 0.22 * Math.sin(Math.PI * Math.min(1, w * 1.15)) + w * 0.12, mix(nose, tail, v)); if (i < NU && j < NV) { const q = i * (NV + 1) + j; index.push(q, q + 1, q + NV + 1, q + 1, q + NV + 2, q + NV + 1); } }
  const geo = new T.BufferGeometry(), paint = new T.BufferAttribute(new Float32Array(at.length), 3); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); geo.setAttribute('color', paint); geo.setIndex(index); geo.computeVertexNormals();
  const sail = put(g, geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: 2 })); sail.frustumCulled = false;
  painters.push(() => { for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const w = Math.abs(i / NU * 2 - 1), c = w > 0.3 && w < 0.52 ? C.block : C.accent; paint.setXYZ(i * (NV + 1) + j, c.r, c.g, c.b); } paint.needsUpdate = true; });
  const tube = (ax, ay, az, bx, by, bz, r, m = 'plate') => { const a = V(ax, ay, az), b = V(bx, by, bz), o = put(g, new T.CylinderGeometry(r, r, a.distanceTo(b), 10), mat(m)); o.position.addVectors(a, b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), b.sub(a).normalize()); };
  for (const s of [-1, 1]) { tube(0, 1.42, 1.45, s * 2.9, 1.6, -0.55, 0.055); tube(0, 1.5, 0.1, s * 0.62, 0, 0, 0.032); } tube(0, 1.42, 1.45, 0, 1.46, -0.95, 0.045); tube(-0.62, 0, 0, 0.62, 0, 0, 0.042, 'grey');
  return g;
}

/* Shain as a rag doll: 14 balls joined by rods, in world units. Picked up by any part, thrown or knocked over he goes limp, and the board rolls off if he was on it (`owns`); a moment later he hops back to where he was.
   shortcut: shortest distances and a bend direction stand in for real joints, angle limits if a pose ever looks broken */
function ragdoll({ me, rig, bone, deck, rest }) {
  const Q = () => dummy.quaternion.clone().identity(), balls = {}, rods = [], turn = {}, seen = {}, a = V(0, 0, 0), b = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), front = V(0, 0, 0), hips = V(0, 0, 0), chest = V(0, 0, 0), face = V(0, 0, 0), hold = V(0, 0, 0), pull = V(0, 0, 0), from = V(0, 0, 0), sweep = V(0, 0, 0), swing = Q(), was = Q(), base = Q();
  const ball = (name, x, y, z, r, on, w) => { balls[name] = { name, at: V(x, y, z), r, on, w, off: V(x, y, z).sub(rest[on]), c: V(0, 0, 0), was: V(0, 0, 0), v: V(0, 0, 0), spin: V(0, 0, 0), state: 'loose', tall: 0 }; };
  const join = (p, q, lo = 1, hi = lo, stiff = 1) => { const d = balls[p].at.distanceTo(balls[q].at); rods.push({ p: balls[p], q: balls[q], lo: d * lo, hi: d * hi, stiff }); }, apart = (p, q, d) => rods.push({ p: balls[p], q: balls[q], lo: d, hi: 99, stiff: 0.6 });
  for (const [k, s] of [['L', 1], ['R', -1]]) { ball('hip' + k, 0.16 * s, 0.93, -0.015, 0.17, 'hips', 0.5); ball('sh' + k, 0.36 * s, 1.62, 0, 0.17, 'chest', 0.7); ball('el' + k, 0.56 * s, 1.36, -0.02, 0.1, 'armU' + k, 1.3); ball('ha' + k, 0.73 * s, 0.97, 0.09, 0.1, 'armL' + k, 1.3); ball('kn' + k, 0.175 * s, 0.565, 0.012, 0.12, 'legU' + k, 1.1); ball('fo' + k, 0.195 * s, 0.12, 0.03, 0.12, 'legL' + k, 1.1); }
  ball('back', 0, 1.3, -0.16, 0.13, 'spine', 0.7); ball('hood', 0, 1.76, -0.14, 0.13, 'chest', 0.7); ball('head', 0, 2.5, 0.02, 0.53, 'head', 0.8);
  const core = ['hipL', 'hipR', 'shL', 'shR', 'back', 'hood']; core.forEach((p, i) => core.slice(i + 1).forEach(q => join(p, q))); join('head', 'back', 0.94, 1.03);
  for (const k of 'LR') { join('head', 'sh' + k, 0.98, 1.02); join('sh' + k, 'el' + k); join('el' + k, 'ha' + k); join('hip' + k, 'kn' + k); join('kn' + k, 'fo' + k); apart('sh' + k, 'ha' + k, 0.32); apart('hip' + k, 'fo' + k, 0.55); apart('sh' + k, 'kn' + k, 0.8); apart('head', 'fo' + k, 1.3); apart('head', 'ha' + k, 0.52); apart('head', 'kn' + k, 0.62); apart('back', 'el' + k, 0.42); apart('back', 'ha' + k, 0.3); }
  apart('knL', 'knR', 0.26); apart('foL', 'foR', 0.24); apart('haL', 'haR', 0.2);
  const firm = rods.length; for (const [k, j] of ['LR', 'RL']) { for (const p of ['el', 'ha']) for (const q of ['sh' + k, 'hip' + k, 'back']) join(q, p + k); for (const p of ['kn', 'fo']) for (const q of ['hip' + k, 'hip' + j, 'sh' + k]) join(q, p + k); } const muscles = rods.splice(firm); // soft, and like real ones they pull at both ends: nothing moves him but gravity, the hand and what he hits
  const all = Object.values(balls), board = { c: V(0, 0, 0), v: V(0, 0, 0), q: Q(), spin: V(0, 0, 0) }, mid = (o, p, q) => o.addVectors(balls[p].c, balls[q].c).multiplyScalar(0.5);
  let state = '', owns = true, held = null, age = 0, calm = 0, size = 1, hard = 0, rang = 0, lain = 0, span = 1, edge = [-1, 1], home = { group: { position: V(0, 0, 0) } };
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
    if (hit > 7) { hard = Math.max(hard, hit); if (t - rang > 0.5) { rang = t; keys.wave(hips.x, hips.z); } }
    if (!owns) return; /* the board lands on its wheels and rolls on */
    const { c, v, q, spin } = board; v.y -= 24 * h; c.addScaledVector(v, h); fence(c, v); rim(c, v, 0.5 * size, h); const w = spin.length(); if (w > 0.01) q.premultiply(swing.setFromAxisAngle(a.copy(spin).divideScalar(w), w * h)).normalize();
    dummy.matrix.makeRotationFromQuaternion(q); const e = dummy.matrix.elements, low = floor(c.x, c.z, c.y) + (Math.abs(e[1]) * 0.95 + Math.abs(e[5]) * 0.155 + Math.abs(e[9]) * 0.3 + e[5] * 0.15) * size;
    if (c.y < low) { c.y = low; v.y = v.y < -2 ? v.y * -0.35 : 0; spin.multiplyScalar(Math.exp(-9 * h)); a.set(e[0], 0, e[2]).normalize(); const along = a.dot(v), y = v.y; v.lerp(a.multiplyScalar(along), 1 - Math.exp(-6 * h)); v.multiplyScalar(Math.exp(-0.5 * h)); v.y = y; q.slerp(swing.setFromUnitVectors(a.set(e[4], e[5], e[6]), b.set(0, 1, 0)).multiply(q), 1 - Math.exp(-8 * h)); }
  };
  const aim = (name, parent, p, q) => { a.subVectors(balls[q].at, balls[p].at).normalize().applyQuaternion(turn[parent]); b.subVectors(balls[q].c, balls[p].c).normalize(); turn[name].copy(swing.setFromUnitVectors(a, b)).multiply(turn[parent]); };
  const dress = () => { // the bones follow the balls
    me.position.set(0, 0, 0); me.rotation.set(0, 0, 0); me.scale.setScalar(size); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    frame(turn.hips, 'hipL', 'hipR'); frame(turn.chest, 'shL', 'shR'); turn.spine.copy(turn.hips).slerp(turn.chest, 0.5);
    a.set(0, 1, 0).applyQuaternion(turn.chest); b.subVectors(balls.head.c, chest).normalize(); turn.head.copy(swing.setFromUnitVectors(a, b)).multiply(turn.chest); turn.neck.copy(turn.chest).slerp(turn.head, 0.5);
    for (const k of 'LR') { aim('armU' + k, 'chest', 'sh' + k, 'el' + k); aim('armL' + k, 'armU' + k, 'el' + k, 'ha' + k); aim('legU' + k, 'hips', 'hip' + k, 'kn' + k); aim('legL' + k, 'legU' + k, 'kn' + k, 'fo' + k); }
    for (const n in turn) { const o = bone[n]; o.quaternion.copy(o.parent.isBone ? was.copy(turn[o.parent.name]).invert() : was.identity()).multiply(turn[n]); }
    for (const k of 'LR') bone['foot' + k].quaternion.identity(); bone.hips.position.copy(hips).divideScalar(size).add(a.set(0, 0.05, 0.015).applyQuaternion(turn.hips));
    if (owns) { deck.position.copy(board.c); deck.quaternion.copy(board.q); deck.scale.setScalar(size); }
  };
  for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'armUL', 'armLL', 'legUL', 'legLL', 'armUR', 'armLR', 'legUR', 'legLR']) turn[n] = Q(); for (const n in bone) seen[n] = Q();
  const hipsAt = V(0, 0, 0), hipsTo = Q();
  const rise = () => { me.updateWorldMatrix(true, true); for (const n in bone) seen[n].copy(bone[n].quaternion); bone.hips.getWorldPosition(hipsAt); bone.hips.getWorldQuaternion(hipsTo); state = 'up'; age = 0; span = -1; };
  return {
    get on() { return state !== ''; }, get down() { return state === 'held' || state === 'loose'; }, get owns() { return owns && (state === 'held' || state === 'loose'); }, hips, turn, rise, along(d) { if (state === 'up') hipsAt.add(d); }, /* he gets up on the move */
    get eyes() { return state === 'held' ? -0.45 : state === 'loose' ? (hard > 9 && calm > 0.05 ? 1 : -0.35) : 0; }, // wide open in the air, shut after a hard landing
    fall(set, v, at, board_ = true) { // from the pose he is in; v: the push, strongest at the height `at`; board_: he is standing on it
      home = set; owns = board_; const i = sets.indexOf(set), side = sideOf(i), { cx, fw } = room(i); edge = [side === 'left' ? 2 * cx - fw + 0.1 : -1, side === 'right' ? 2 * cx + fw - 0.1 : 1]; me.updateWorldMatrix(true, true); size = me.scale.x * rig.scale.x; hard = calm = age = lain = 0; state = 'loose';
      for (const o of all) { bone[o.on].localToWorld(o.c.copy(o.off)); o.v.copy(v).multiplyScalar(at === undefined ? 1 : clamp(1.15 - Math.abs(o.c.y - at) / 2.4, 0.15, 1)); o.low = false; } frame(base, 'shL', 'shR');
      if (owns) { board.c.copy(deck.position); board.q.copy(deck.quaternion); board.v.copy(v).multiplyScalar(-0.25).setY(1.5); board.spin.set(rnd() * 4 - 2, rnd() * 4 - 2, rnd() * 4 - 2); }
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

/* Shain takes the reader through the world: on his skateboard from set to set, on foot inside them. ROADS: where the board stops in a set, by the scroll through it (between the steps and the stack it is a glider) */
const setOf = kind => sets[stops.findIndex(e => e.dataset.stop === kind)];
const ROADS = {
  platform: () => tall ? { x: -4.5, z: 3.1, size: 1.5 } : { x: 6.3, z: 2.75, size: 1.12 },
  migration: p => { const x = mix(-4.4, 4.4, ease(p)); return { x, z: x < 0.6 ? 0.5 * clamp((-2 - x) / 2.4) : 6.9 * ease((x - 0.6) / 3.8) }; },
  layers: () => ({ x: 1.2, z: 4.6 }),
  city: p => setOf('city').road(p),
  stairs: p => setOf('stairs').road(p),
  keyboard: p => { const k = ease(clamp((p - 0.2) / 0.6)); return { x: mix(-2.6, 5.145, k), y: mix(3, 1.22, k), z: mix(0, -1.47, k) }; },
  enterKey: () => tall ? { x: 0.6, z: 5.6 } : { x: 6.2, z: 4.4, size: 1.15 },
};
/* What he does in a set is its `act`, a few places and the way between them.
   node(id): a place, in the set's own units: x, y, z under his feet. sit: on an edge there (r: that far from the middle of a round one); hang: by his hands from an edge; edge: the ledge he pulls himself up by to get there; hop: he jumps there, even on the level; face: where he looks, else at the reader; go: 1 riding on something
   goal(p): the place he wants to be at, by the scroll; next(cur, goal): the one on the way there; first(p): where he starts; land(id): he has arrived; brisk: he hurries after the scroll; board: what becomes of the skateboard meanwhile */
const trip = (() => {
  const you = figure(scene), wing = glider(scene), { me, rig, bone, deck } = you, at = V(0, 0, 0), was = V(0, 0, 0), v = V(0, 0, 0), song = document.querySelector('.song'), kinds = stops.map(e => e.dataset.stop);
  const grip = put(scene, new T.BoxGeometry(1.6, 3.1, 1.2).translate(0, 1.4, 0), mat('block')); grip.visible = false; let go = 0, way = 0, dir = 1, jump = 9, beat = 0, fresh = true, doll = null; // go: 0 standing, 1 at speed
  const limp = () => doll ||= ragdoll(you), here = () => sets[Math.round((off === 1 ? me.position.x : at.x) / GAP)] || sets.at(-1), v3 = V(0, 0, 0), q3 = dummy.quaternion.clone(), down = () => !!doll?.down;
  const turnTo = (a, b, k) => a + wrap(b - a) * k, stance = () => ({ x: 0, y: 0, z: 0, yaw: 0, s: SIZE, sit: 0, walk: 0, step: 0, tuck: 0, air: 0, go: 0, way: 0, cheer: 0, hands: 0, flip: 0, pitch: 0, L: V(0, 0, 0), R: V(0, 0, 0) });
  const ON = stance(), ACT = stance(); // on the board or the glider, and on foot
  const flow = V(0, 0, 0), carry = V(0, 0, 0), slip = V(0, 0, 0); let leaving = false, span = 0; // flow: how far the road took the board in this frame; carry: from the board to him. Once he leaves a set it stays as it is, so he goes along with the road while he gets on
  let off = null, mine = -1, cur = 0, to = null, part = 0, change = 0.6, flying = false; // off: 0 on the board, 1 on foot in set `mine`; cur: the place he is at, to: the next one, part: how far he is
  /* on the way from the fleet to the steps he does a trick, another one every time. time: seconds; up: how high, turn and flip: his turns, with the board; roll and shove: the board's own, along and flat; head: he spins on his head on it */
  const HOP = { time: 0.8, up: 1, turn: 1 }, TRICKS = [{ time: 0.85, up: 1.25, roll: 1 }, { time: 0.85, up: 1.15, shove: 2 }, { time: 1, up: 1.4, turn: 2 }, { time: 1, up: 1.5, flip: -1 }, { time: 2, up: 0, head: 3 }], EDGE = V(1, 0, 0); let trick = HOP, done = null, owed = false, over = 0; // over: how far he is on his head
  /* a click: he jumps; a second one in the air: he loses his feet; one on the floor: up again */
  grip.userData.click = () => { if (down()) doll.rise(); else if (jump > Math.max(1, trick.time)) { jump = 0; trick = HOP; } else if (!still && !doll?.on) { limp().fall(here(), v3.set(dir * 5, 3, 3), 99, off < 0.5 && !flying); jump = 9; } };
  if (!still) { grip.userData.body = true; if (matchMedia('(hover: hover) and (pointer: fine)').matches) sets.forEach((s, j) => label(s, 'Pick me up and throw me', () => tmp.set(grip.position.x - j * GAP, grip.position.y - 0.35, grip.position.z + 0.6), { key: true, show: () => hovered === grip && !doll?.on && jump > 0.8 })); }
  const spot = (j, p) => { const q = ROADS[kinds[j]](p); return { y: 0, size: 1, ...q, x: q.x + j * GAP }; };
  /* ---- on foot */
  const TOP = 3.12, REACH = 2.3, PACE = 3.5; let round = 0, big = 1; // TOP: his height; REACH: from his soles to his hands when he hangs, before scaling
  const look = (x, z) => wrap(Math.atan2(camera.position.x - x, camera.position.z - z) - round) * 0.7 + round;
  const place = id => {
    const n = sets[mine].act.node(id); if (!n) return null; const s = (n.size || big) * SIZE, x0 = mine * GAP, x = n.x + x0, yaw = n.face ?? look(x, n.z), o = { x, y: n.y, z: n.z, yaw, s, sit: +!!n.sit, words: +!!n.words, hang: n.hang, hop: n.hop, go: n.go || 0, way: n.way || 0, cheer: n.cheer || 0 }, out = n.r ? n.r - 0.2 * s : 0;
    if (n.sit) { o.x += Math.sin(yaw) * out; o.z += Math.cos(yaw) * out; o.y -= 0.85 * s; } if (n.hang) { o.ledge = { x, y: n.y, z: n.z, yaw }; o.x -= Math.sin(yaw) * 0.36 * s; o.z -= Math.cos(yaw) * 0.36 * s; o.y -= REACH * s; }
    if (n.edge) { const e = { x: n.edge.x + x0, y: n.y, z: n.edge.z }; e.yaw = Math.atan2(x - e.x, n.z - e.z); o.edge = e; } return o;
  };
  const ahead = a => { const Q = place(to); if (Q && a.brisk && Math.abs(to - cur) > 1) Q.edge = null; return Q; }; // more than one place on: he leaps there
  const grab = (e, s, k) => { if (k <= 0) return; ACT.hands = Math.min(1, k); const c = Math.cos(e.yaw) * 0.36 * s, d = -Math.sin(e.yaw) * 0.36 * s, ix = Math.sin(e.yaw) * 0.07 * s, iz = Math.cos(e.yaw) * 0.07 * s; ACT.L.set(e.x + c + ix, e.y + 0.05 * s, e.z + d + iz); ACT.R.set(e.x - c + ix, e.y + 0.05 * s, e.z - d + iz); };
  const stay = A => { for (const f of ['x', 'y', 'z', 'yaw', 's', 'sit', 'words', 'go', 'way', 'cheer']) ACT[f] = A[f]; ACT.walk = ACT.tuck = ACT.air = ACT.hands = ACT.flip = 0; if (A.ledge) grab(A.ledge, A.s, 1); };
  const walk = (A, B, k, yaw) => { const d = Math.hypot(B.x - A.x, B.z - A.z); ACT.x = mix(A.x, B.x, k); ACT.y = mix(A.y, B.y, k); ACT.z = mix(A.z, B.z, k); ACT.walk = Math.min(1, Math.min(k, 1 - k) * d * 4); ACT.step = k * d / (1.44 * ACT.s) * Math.PI * 2; if (yaw !== undefined) ACT.yaw = yaw; };
  /* one way between two places at k, 0 to 1; returns how long it takes. He walks on the level, pulls himself up where there is a ledge, jumps everything else */
  const move = (A, B, k) => {
    stay(A); const dx = B.x - A.x, dz = B.z - A.z, flat = Math.hypot(dx, dz), course = flat > 0.7 ? Math.atan2(dx, dz) : B.yaw, s = B.s; ACT.s = mix(A.s, B.s, ease(k)); ACT.go = mix(A.go, B.go, k); ACT.cheer = 0; ACT.hands = 0;
    if (B.edge && B.edge.y > A.y + 0.25) {
      const E = B.edge, sx = Math.sin(E.yaw), sz = Math.cos(E.yaw), low = !A.hang && !A.sit && A.y >= E.y - REACH * s - 0.05, H = { x: E.x - sx * 0.36 * s, y: low ? A.y : E.y - REACH * s, z: E.z - sz * 0.36 * s }, I = { x: E.x + sx * 0.3 * s, y: E.y, z: E.z + sz * 0.3 * s };
      const far = Math.hypot(H.x - A.x, H.y - A.y, H.z - A.z), chin = Math.max(H.y, E.y - 0.95 * s), t1 = low ? Math.max(0.2, far / PACE) : 0.42 + 0.035 * far, t2 = 0.14 + 0.3 * (chin - H.y) / s, t3 = 0.32, t4 = Math.hypot(B.x - I.x, B.z - I.z) / PACE, T = t1 + t2 + t3 + t4, q = k * T; ACT.sit = 0;
      if (q < t1) {
        const j = q / t1; if (low) { walk(A, H, j, turnTo(A.yaw, E.yaw, ease(clamp(j * 4)))); grab(E, s, (j - 0.75) * 4); }
        else { ACT.x = mix(A.x, H.x, j); ACT.z = mix(A.z, H.z, j); ACT.y = mix(A.y, H.y, ease(j)) + Math.sin(Math.PI * j) * (0.25 + 0.05 * far); ACT.yaw = turnTo(A.yaw, E.yaw, ease(clamp(j * 2.5))); ACT.air = Math.sin(Math.PI * j) * 0.7; ACT.tuck = Math.sin(Math.PI * j) * 0.5; ACT.sit = A.sit * (1 - ease(clamp(j * 3))); if (A.ledge && j < 0.35) grab(A.ledge, s, 1 - j / 0.35); else grab(E, s, (j - 0.55) / 0.4); }
      } else if (q < t1 + t2) { const j = ease((q - t1) / t2); ACT.x = H.x; ACT.z = H.z; ACT.y = mix(H.y, chin, j); ACT.yaw = E.yaw; ACT.tuck = 0.55 * Math.sin(Math.PI * j) + 0.4 * j; grab(E, s, 1); }
      else if (q < t1 + t2 + t3) { const j = (q - t1 - t2) / t3, e = ease(j); ACT.x = mix(H.x, I.x, e); ACT.z = mix(H.z, I.z, e); ACT.y = mix(chin, E.y, ease(clamp(j * 1.35))) + Math.sin(Math.PI * j) * 0.12; ACT.yaw = E.yaw; ACT.tuck = 1 - Math.abs(j - 0.35) * 1.5; grab(E, s, 1 - ease(clamp((j - 0.35) / 0.5))); }
      else { const j = t4 ? clamp((q - t1 - t2 - t3) / t4) : 1; walk(I, B, j, turnTo(E.yaw, B.yaw, ease(clamp((j - 0.6) * 2.5)))); }
      return T;
    }
    if (!A.hang && !A.sit && !B.hang && !B.sit && !B.hop && Math.abs(B.y - A.y) < 0.3 && flat > 0.5) { walk(A, B, k, turnTo(turnTo(A.yaw, course, ease(clamp(k * flat * 1.6))), B.yaw, ease(clamp(1 - (1 - k) * flat * 1.2)))); return flat / PACE; }
    const far = Math.hypot(flat, B.y - A.y), j = Math.sin(Math.PI * k); ACT.x = mix(A.x, B.x, k); ACT.z = mix(A.z, B.z, k); ACT.y = mix(A.y, B.y, k) + 4 * k * (1 - k) * (0.3 + 0.13 * Math.min(far, 8)); ACT.yaw = turnTo(turnTo(A.yaw, course, ease(clamp(k * 3))), B.yaw, ease(clamp(k * 2.2 - 1.1)));
    ACT.sit = Math.max(A.sit * (1 - ease(clamp(k * 2.5))), B.sit * ease(clamp(k * 2 - 1))); ACT.air = j * 0.7 * (1 - ACT.sit); ACT.tuck = j * 0.6; ACT.words = 0; ACT.flip = A.y - B.y > 2.4 || (B.words && far > 4) ? ease(k) : 0; if (A.ledge && k < 0.3) grab(A.ledge, s, 1 - k / 0.3); if (B.ledge) grab(B.ledge, s, (k - 0.6) / 0.35);
    return 0.36 + 0.05 * Math.min(far, 10) + (B.words && far > 4 ? 0.15 : 0);
  };
  /* ---- the skateboard. ride: under him, or on its way there; park: it waits; back: on his back; run: rolls away without him; sky: a key throws it up; truck: into the cargo box */
  let mode = 'ride', since = 9; const from = { at: V(0, 0, 0), q: dummy.quaternion.clone(), s: SIZE }, goal = { at: V(0, 0, 0), q: dummy.quaternion.clone(), s: SIZE }, UP = V(0, 1, 0), SIDE = V(0, 0, 1);
  const board = (want, dt) => {
    if (doll?.owns) { mode = 'doll'; deck.visible = true; return; }
    if (want !== mode) { from.at.copy(deck.position); from.q.copy(deck.quaternion); from.s = deck.scale.x; since = fresh || still ? 9 : 0; if (want === 'ride' && !deck.visible && (mode === 'sky' || mode === 'run')) { from.at.set(ON.x, ON.y, ON.z); from.s = ON.s; if (mode === 'sky') from.at.y += 13; else from.at.x += 11; } /* it falls back out of the sky, or rolls back in */ if (want === 'sky') keys.wave(deck.position.x, deck.position.z); mode = want; }
    since += dt; const s = ON.s, set = sets[Math.max(0, mine)], a = set.act; let time = want === 'ride' ? Math.min(0.55, change * 0.75) : 0.55, show = true; if (mode === 'ride' || leaving) from.at.add(flow); goal.s = s * you.grown;
    if (mode === 'run' || mode === 'sky') {
      const t = since; show = mode === 'run' ? t < 1.7 : t < 0.95; if (!show && still) { deck.visible = false; return; }
      if (show) { if (mode === 'run') { deck.position.set(from.at.x + 17 * t, 0.305 * s + Math.abs(Math.sin(t * 8)) * 0.7 * Math.exp(-2.6 * t), mix(from.at.z, 0.2, ease(clamp(t * 1.5)))); deck.quaternion.setFromAxisAngle(SIDE, Math.sin(t * 8) * 0.4 * Math.exp(-2 * t)); } else { deck.position.set(from.at.x, from.at.y + 24 * t - 3 * t * t, from.at.z); deck.quaternion.copy(from.q).premultiply(q3.setFromAxisAngle(SIDE, t * 15)); } }
      deck.visible = show; return;
    }
    if (mode === 'truck') { const m = a.box(); goal.at.set(m.x + mine * GAP, m.y, m.z); goal.q.setFromAxisAngle(UP, m.turn); goal.s = 0.001; show = since < 0.55; time = 0.5; }
    else if (mode === 'back') { bone.chest?.updateWorldMatrix(true, false); if (bone.chest) { goal.at.set(0.1, 1.42, -0.52).sub(you.rest.chest).applyMatrix4(bone.chest.matrixWorld); bone.chest.getWorldQuaternion(goal.q).multiply(BACK); } goal.s *= 0.9; }
    else if (mode === 'park' && a.park) { const m = a.park(); goal.at.set(m.x + mine * GAP, m.y + 0.305 * s, m.z); goal.q.setFromAxisAngle(UP, look(goal.at.x, m.z)); }
    else if (off === 0 && !over) { rig.getWorldPosition(goal.at); rig.getWorldQuaternion(goal.q); const h = clamp(jump / trick.time); if (h < 1 && (trick.roll || trick.shove)) { goal.at.y -= Math.sin(Math.PI * h) * 0.4 * s; goal.q.multiply(q3.setFromAxisAngle(trick.roll ? EDGE : UP, ease(h) * Math.PI * 2 * (trick.roll || trick.shove))); } } else { goal.at.set(ON.x, ON.y, ON.z); goal.q.setFromAxisAngle(UP, ON.yaw); }
    const k = clamp(since / time), e = ease(k); deck.visible = show; if (k === 1) { deck.position.copy(goal.at); deck.quaternion.copy(goal.q); deck.scale.setScalar(goal.s); return; }
    const far = from.at.distanceTo(goal.at); deck.position.lerpVectors(from.at, goal.at, e); deck.position.y += Math.sin(Math.PI * k) * (mode === 'ride' && far < 2 ? 0.1 : 0.7); deck.quaternion.slerpQuaternions(from.q, goal.q, e); if (mode === 'back' || mode === 'truck') deck.quaternion.multiply(q3.setFromAxisAngle(V(1, 0, 0), Math.PI * 2 * e)); deck.scale.setScalar(mix(from.s, goal.s, e));
  };
  const BACK = (() => { dummy.matrix.makeBasis(V(0, 1, 0), V(0, 0, 1), V(1, 0, 0)); return dummy.quaternion.clone().setFromRotationMatrix(dummy.matrix).premultiply(dummy.quaternion.clone().setFromAxisAngle(V(0, 0, 1), 0.42)); })();
  /* ---- the glider: comes down over the last step, carries him, flies on alone */
  let air = 0; const drift = V(0, 0, 0), bar = V(0, 0, 0);
  const soar = (state, t, dt) => { // state: fly, wait or gone
    const s = ON.s / SIZE * 0.86; if (state === 'gone') { if (!wing.visible) return; air += dt; drift.y += 5 * dt; wing.position.addScaledVector(drift, dt); wing.rotation.x = damp(wing.rotation.x, -0.35, 3, dt); if (air > 1.8) wing.visible = false; return; }
    if (!wing.visible) { wing.visible = true; wing.position.copy(bar); if (state === 'wait') wing.position.add(v3.set(-9, 6, -5)); } air = 0; drift.set(8 * dir, 1.5, -2); if (state === 'fly') wing.position.add(flow);
    if (state === 'wait') { wing.position.lerp(v3.copy(bar).setY(bar.y + 0.55 + Math.sin(t * 1.6) * 0.12), 1 - Math.exp(-3.2 * dt)); } else if (off === 0) wing.position.copy(bar); else wing.position.lerp(bar, 1 - Math.exp(-12 * dt));
    wing.scale.setScalar(s); wing.rotation.set(Math.sin(t * 1.1) * 0.05 - (state === 'fly' ? 0.12 : 0), ON.yaw, Math.sin(t * 0.8) * 0.1 + (state === 'fly' ? 0.1 * dir : 0), 'YXZ');
  };
  /* a seat on the words of the page: `words` of a set is an element, where along and down it he sits, and how tall he is there on the screen (measure() finds that out). Near enough to the camera that he is his own size */
  const perch = j => {
    const q = sets[j].words; if (!q?.tall) return null; const b = q.el.getBoundingClientRect(), x = b.left + b.width * q.along, s = (q.size || 1) * SIZE;
    if (q.x === undefined || still || Math.abs(x - q.x) > W / 3) q.x = x; else q.x = damp(q.x, x, 9, pace); // the word under him changes length: he slides along
    ray.setFromCamera(point.set(q.x / W * 2 - 1, 1 - (b.top + b.height * q.down) / H * 2), camera); camera.getWorldDirection(v3); const o = ray.ray.at(TOP * s * H / (2 * Math.tan(camera.fov * Math.PI / 360) * q.tall) / v3.dot(ray.ray.direction), v3);
    return { x: o.x - j * GAP, y: o.y, z: o.z, sit: 1, size: q.size || 1, face: Math.atan2(camera.position.x - o.x, camera.position.z - o.z) + (q.turn || 0), words: 1 };
  };
  const page = put(scene, new T.PlaneGeometry(9, 9), new T.ShadowMaterial({ depthWrite: false, opacity: 0 })); page.castShadow = false; page.visible = false; let pace = 0.016; // his shadow on the words
  return { at, grip, perch, get words() { return off === 1 && !!ACT.words; }, where: m => you.here && !still && Math.round(me.position.x / GAP) === m && !doll?.down ? me.position.x - m * GAP : null, get way() { return way; }, get size() { return me.scale.x; }, talks: out => you.here && off === 1 && to === null && ACT.sit > 0.95 && !doll?.on && jump > 0.8 && sets[mine].act.says && bone.head.getWorldPosition(out) && sets[mine].act.says, leap() { if (!doll?.on) { jump = 0; trick = HOP; } },
    crash() { // into the tables: he flies, the board goes on without him
      const w = kinds.indexOf('migration'); if (still || !you.here || doll?.on || off === null || Math.abs(scrollY - pos) > H * 1.6) { this.leap(); return; }
      mine = w; off = 1; cur = 0; to = null; jump = 9; limp().fall(sets[w], v3.set(8.5, 6.5, 1.6), undefined, false);
    },
    grab() { if (!you.here) return; if (!down()) limp().fall(here(), v3.set(0, 0, 0), undefined, off < 0.5 && !flying); jump = 9; doll.grab(); }, drop() { doll?.drop(); },
    aim(m, sx, sy) { // sx, sy: where on the screen it was picked up. a block thrown towards him on the screen is aimed for you: the mouse has no depth
      const o = m.userData.body; if (!o || o.lie || o.state !== 'loose' || down() || !you.here) return; const x = here().group.position.x, p = v3.copy(o.c); p.x += x; const q = p.clone().addScaledVector(o.v, 0.05).project(camera), goal = V(grip.position.x, grip.position.y + 1.4, grip.position.z), z = goal.clone().project(camera); p.project(camera);
      const r = W / H, ux = (q.x - p.x) * r, uy = q.y - p.y, wx = (z.x - p.x) * r, wy = z.y - p.y, u = Math.hypot(ux, uy), w = Math.hypot(wx, wy); const mx = (cursor.x - sx) * r, my = cursor.y - sy, gx = (z.x - sx) * r, gy = z.y - sy, towards = Math.max((ux * wx + uy * wy) / (u * w), (mx * gx + my * gy) / (Math.hypot(mx, my) * Math.hypot(gx, gy) || 1)); // the way it flies, or the way the hand went
      if (u < 0.02 || w < 0.05 || towards < (here().toss ? 0.99 : 0.9)) return; // where there is a wall to throw at, only a throw straight at him
      goal.x -= x; const T = clamp(goal.distanceTo(o.c) / 20, 0.22, 0.6); o.v.subVectors(goal, o.c).divideScalar(T); o.v.y += 12 * T; o.flung = true; o.age = 0;
    },
    frame(i, n, p, k, c, t, dt) {
      /* the road */
      pace = dt;      const e = ease(k), A = spot(i, k ? 1 : p), B = k > 0 ? spot(n, 0) : A, q = {}, glide = off > 0 && off < 1 && k === 0 ? flying : k > 0 ? kinds[i] === 'stairs' : kinds[i] === 'stairs' ? p > 0.5 : kinds[i] === 'keyboard' && p < 0.5; for (const f in A) q[f] = mix(A[f], B[f], e);
      if (k > 0) { q.size *= 1 + 0.3 * Math.sin(Math.PI * e); if (glide) q.y -= Math.sin(Math.PI * e) * 1.6; else { q.z = mix(A.z * (1 - ease(clamp(e * 4))), B.z, ease(clamp((e - 0.7) / 0.16))); q.y = A.y * (1 - ease(clamp(e * 6))) + B.y * ease(clamp((e - 0.8) / 0.2)); } }
      at.set(q.x, q.y, q.z); if (fresh || at.distanceTo(was) > 40) { was.copy(at); v.set(0, 0, 0); since = 9; } flow.subVectors(at, was);
      v.lerp(tmp.subVectors(at, was).divideScalar(Math.max(dt, 0.001)), 1 - Math.exp(-10 * dt)); was.copy(at); if (still) v.set(0, 0, 0);
      go = damp(go, clamp(Math.hypot(v.x, v.z) / 6), 7, dt); way = damp(way, clamp(v.x / 5, -1, 1), 8, dt); if (Math.abs(way) > 0.1) dir = Math.sign(way); beat = damp(beat, +!!(song && !song.paused), 4, dt); round = orbit.a * Math.PI / 180;
      if (k > 0) sets[n].arrive?.(at.x - n * GAP);
      /* which set he is on foot in, if any */
      const work = kinds[n] === 'migration' && k > 0.5 && sets[n].hit, j = k < 0.02 ? i : work || k > 0.97 ? n : -1, P0 = j === i ? p : 0, passing = Math.abs(scrollY - pos) > H * (off ? 1.5 : 0.8) && off !== 1, ready = j >= 0 && !passing && !!sets[j].act && sets[j].act.ready?.() !== false && !(kinds[j] === 'stairs' && P0 < 0.03 && off < 0.25 && (owed || (trick !== HOP && jump < trick.time)));
      let want = +ready; if (off === null) off = 0; if (mine !== j && j >= 0 && off > 0) { if (still || Math.abs(mine - j) > 1) off = 0; else want = 0; } // back on the board first
      if (kinds[j] === 'city') owed = !still; else if (owed && (passing || (kinds[i] !== 'city' && kinds[i] !== 'stairs') || doll?.on)) owed = false;
      if (owed && kinds[i] === 'stairs' && p > 0.03) owed = false;
      if (owed && off < 0.25 && you.here && (kinds[i] === 'stairs' || k > 0.15)) { owed = false; const left = TRICKS.filter(q => q !== done); trick = done = left[Math.floor(Math.random() * left.length)]; jump = 0; keys.wave(at.x, at.z); }
      if (want && off === 0) { // off the board
        const a = sets[j].act, jumps = fresh || still; mine = j; cur = jumps ? a.goal(P0) : a.first?.(P0) ?? 0; to = null; big = spot(j, P0).size; if (a.got) a.got.set(at.x - j * GAP, 0, at.z); const S = place(cur); change = clamp(0.5 + 0.04 * Math.hypot(S.x - at.x, S.y - at.y, S.z - at.z), 0.55, 0.95); if (jumps) off = 1;
        if (glide && kinds[j] === 'keyboard' && !still && !fresh && you.here) { off = 1; limp().fall(sets[j], v3.set(5, 1, 0), undefined, false); jump = 9; }
      } else if (!want && off === 1) change = clamp(0.5 + 0.04 * Math.hypot(me.position.x - at.x, me.position.y - at.y, me.position.z - at.z), 0.55, 0.95);
      const set = sets[mine], a = set?.act; if (!want && off > 0.9 && j === mine && !passing && you.here && !still && !doll?.on) { limp().fall(here(), v3.set(0, 1, 0), undefined, false); } // the seat was pulled away
      off = still ? want : clamp(off + clamp(want - off, -dt / change, dt / change)); if (want && down() && off === 1 && cur === 0 && a.got && doll.hips.y < 2) a.got.set(doll.hips.x - mine * GAP, 0, clamp(doll.hips.z, -3, 5)); // he gets up where he fell
      /* the next step on foot */
      if (off > 0 && a) {
        if (want && off === 1 && !doll?.on) {
          const g = a.goal(P0); if (still) { cur = g; to = null; } else if (to === null) { const m = a.next ? a.next(cur, g) : cur + Math.sign(g - cur); if (m !== cur) { to = m; part = 0; } }
          if (to !== null) { const P = place(cur), Q = ahead(a); if (P && Q) { const T = move(P, Q, part); part += dt / T * (a.brisk ? Math.min(5, 1 + 0.8 * (g - to) ** 2) : 1 + P0); if (part >= 1) { cur = to; to = null; a.land?.(cur); } } }
        }
        const P = place(cur), Q = to !== null && ahead(a); if (P) Q ? move(P, Q, Math.min(part, 1)) : stay(P);
      }
      /* on the board, or under the glider */
      jump += dt; const hopK = clamp(jump / trick.time), hop = Math.sin(Math.PI * hopK) * trick.up, heading = Math.atan2(-v.z, Math.abs(v.x) + 0.5) * dir, s = q.size * SIZE; ON.s = s; ON.x = at.x; ON.z = at.z; bar.set(at.x, at.y + REACH * s, at.z);
      if (glide) { ON.yaw = dir * 1.15; ON.pitch = 0.72 + Math.sin(t * 1.3) * 0.06; const l = 1.62 * s, y = 0.6 * s; ON.x = bar.x - Math.sin(ON.yaw) * Math.sin(ON.pitch) * l; ON.y = bar.y - y - Math.cos(ON.pitch) * l; ON.z = bar.z - Math.cos(ON.yaw) * Math.sin(ON.pitch) * l; const cx = Math.cos(ON.yaw) * 0.42 * s, cz = -Math.sin(ON.yaw) * 0.42 * s; ON.L.set(bar.x + cx, bar.y, bar.z + cz); ON.R.set(bar.x - cx, bar.y, bar.z - cz); }
      else { ON.y = at.y + 0.305 * s; ON.yaw = mix(look(at.x, at.z), heading, go); ON.pitch = 0; } flying = glide;
      /* he is somewhere between the two */
      tmp.set(ACT.x - ON.x, ACT.y - ON.y, ACT.z - ON.z); if (off === 0) { leaving = false; slip.set(0, 0, 0); } else if (want) { if (leaving) { slip.subVectors(carry, tmp); leaving = false; } slip.multiplyScalar(still ? 0 : Math.exp(-7 * dt)); } else leaving = true;
      if (!leaving) carry.copy(tmp).add(slip); if (off === 0 || off === 1) span = carry.length(); if ((leaving || off === 0) && doll?.on) doll.along(flow);
      const o = ease(off), on = 1 - o, arc = Math.sin(Math.PI * off), far = span, seated = ACT.sit * o, flip = far > 5 && off > 0 && off < 1 ? ease(1 - off) : ACT.flip * o, full = hopK === 1 ? 0 : Math.PI * 2 * ease(hopK), turn = (full * (trick.turn || 0) + Math.PI * 2 * ease(clamp((hopK - 0.15) / 0.7)) * (hopK < 1 ? trick.head || 0 : 0)) * dir; over = trick.head ? ease(clamp(hopK / 0.25)) * ease(clamp((1 - hopK) / 0.25)) * on : 0;
      me.position.set(ON.x + carry.x * off, ON.y + carry.y * off + arc * (0.5 + Math.min(far, 8) * 0.16) + hop * mix(1.7, 1.1, o) * me.scale.x / SIZE * (1 - ACT.hands * o), ON.z + carry.z * off); me.rotation.y = turnTo(ON.yaw, ACT.yaw, o); me.scale.setScalar(mix(ON.s, ACT.s, o));
      const speed = mix(glide ? 0 : go, ACT.go, o), lean = mix(way, ACT.way, o), eye = tmp.subVectors(camera.position, me.position), facing = wrap(Math.atan2(eye.x, eye.z) - me.rotation.y), lift = Math.atan2(eye.y - 2.4 * me.scale.x, Math.hypot(eye.x, eye.z)), tilt = flip * Math.PI * 2 + full * (trick.flip || 0) * on + over * Math.PI, spin = tilt + ON.pitch * on, afoot = ACT.walk * o;
      rig.rotation.set(spin, turn, speed * 0 + Math.sin(Math.PI * 2 * hopK) * 0.3 * trick.up * on * dir); rig.position.set(still ? 0 : Math.sin(t * 0.9) * 0.07 * (1 - go) * on * !glide, 1.1 * (1 - Math.cos(tilt)) + (TOP - 2.2) * over, -1.1 * Math.sin(tilt));
      you.pose({ go: speed * (1 - over), way: lean, air: Math.max(ACT.air * o, Math.min(1, hop) * (1 - seated), arc * 0.6, over), cheer: ACT.cheer * o, beat: beat * (1 - ACT.hands * o) * (1 - (glide ? on : 0)), fly: mode === 'sky' ? 1 : 0, eyes: doll?.eyes || 0, sit: seated, walk: afoot, step: ACT.step, tuck: Math.max(ACT.tuck * o, arc * 0.5, trick === HOP ? 0 : Math.min(1, hop) * 0.6 * on), trail: glide ? on : 0, turnTo: clamp(facing, -1.3, 1.3) * mix(0.45, 0.25, afoot) * (1 - ACT.hands * o * 0.7), lift: lift * (1 - ACT.hands * o), t: still ? 0 : t, dt }); // a jump is one full turn
      if (o > 0.5) you.hold(ACT.L, ACT.R, ACT.hands * (leaving ? clamp(off * 5 - 4) : o * 2 - 1)); else if (glide) you.hold(ON.L, ON.R, 1 - o * 2);
      if (!still && you.here && !doll?.on) { const s = here(), hit = s.strike?.(grip.position.x - s.group.position.x, grip.position.y, grip.position.z); if (hit) { limp().fall(s, hit.v.multiplyScalar(0.75).add(v3.set(0, 3, 0)), hit.y, off < 0.5 && !glide); jump = 9; } }
      if (doll?.on) doll.frame(dt, t, k > 0.03 && j < 0);
      { const there = off === 1 && to === null && ACT.words && !doll?.on; page.material.opacity = still ? 0.26 * there : damp(page.material.opacity, there ? 0.26 : 0, there ? 8 : 20, dt); page.visible = page.material.opacity > 0.01; if (page.visible && there) { page.material.color.copy(C.shadow); page.quaternion.copy(camera.quaternion); page.position.copy(me.position).addScaledVector(camera.getWorldDirection(v3), 0.55); } const up = me.position.y + 1; keys.hole.value.set(me.position.x - up * tone.sunX / tone.sunY, me.position.z - up * tone.sunZ / tone.sunY, page.material.opacity / 0.26); }
      board(off > 0 && want ? a.board : glide ? 'back' : 'ride', dt); const top = a?.wing?.(cur); soar(glide && off < 1 ? 'fly' : want && top && P0 > 0.9 ? 'wait' : 'gone', t, dt);
      /* what he stands on, and what he runs into */
      sets.forEach((u, m) => { const x = me.position.x - m * GAP, near = u.group.visible && Math.abs(at.x - m * GAP) < 14, low = down(); u.foot = low ? (u.group.visible && doll.hips.y > 0.9 ? { x: doll.hips.x - m * GAP, z: doll.hips.z } : null) : near && !doll?.on && (off === 1 ? m === mine && ACT.air < 0.25 && !ACT.hands && !ACT.words : at.y > 0.9 && !glide) ? { x, z: me.position.z } : null; if (u.group.visible && at.y < 0.9 && off < 0.3 && !still && !low && !glide) u.nudge?.(at.x - m * GAP, at.z, v.x, v.z); });
      grip.scale.setScalar(me.scale.x); if (down()) { grip.quaternion.copy(doll.turn.chest); grip.position.copy(doll.hips).add(v3.set(0, -0.95 * me.scale.x, 0).applyQuaternion(grip.quaternion)); } else { grip.quaternion.identity(); grip.position.copy(me.position); if (you.here) { bone.hips.getWorldPosition(v3); v3.y -= 0.9 * me.scale.x; grip.position.copy(v3); } } grip.updateMatrixWorld(); fresh = fresh && !you.here;
    } };
})();

/* what he says at the start, in a cloud: balls on springs, drawn as one smooth body that melts together (a small ray march, only over the cloud), with the words in front, always turned to the reader. It can be pulled about; clicked or hit it bursts and gathers again; it bursts too when he sets off */
const cloud = (() => {
  let lines = sets[0].act.says; const small = innerWidth < 1024, wide = small ? 0.72 : 1;
  const balls = [[0, 0, 0, 0.7], [-0.7, 0.02, 0, 0.62], [0.72, 0.02, 0, 0.64], [-0.42, 0.42, -0.1, 0.5], [0.38, 0.52, -0.1, 0.56], [-1.3, -0.1, -0.05, 0.46], [1.34, -0.12, -0.05, 0.47], [-0.4, -0.2, 0, 0.52], [0.45, -0.2, 0, 0.53], [-1.74, -0.86, 0.1, 0.16], [-2.08, -1.12, 0.15, 0.1]]
    .map(([x, y, z, r], i) => ({ x: small ? -x * wide : x, y, z, r, k: 60 + (i * 37 % 11) * 5, c: V(0, 0, 0), v: V(0, 0, 0) }));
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
  const words = decal(front, 2.5 * wide, 1, 0, (c, w, h) => { c.fillStyle = '#0b0c0e'; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((l, i) => { c.font = `600 ${h * 0.29}px "IBM Plex Sans", sans-serif`; c.fillText(l, w / 2, h * (0.33 + i * 0.36)); }); }, 768); words.rotation.x = 0; words.position.set(0, 0.06, 1); words.renderOrder = 2; words.material.opacity = 0; words.castShadow = false;
  const hit = put(scene, new T.BoxGeometry(3.1 * wide, 1.7, 0.9), mat('block')); hit.visible = false; hit.userData.body = !still; const head = V(0, 0, 0), at = V(0, 0, 0), v = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), back = V(0, 0, 0), goal = V(0, 0, 0), face = V(0, 0, 0), off = V(0, 0, 0); let held = false, shown = 0, wait = 0.7, fresh = true, size = 1;
  const reach = out => { ray.setFromCamera(cursor, camera); const { origin: o, direction: d } = ray.ray; return out.copy(d).multiplyScalar((face.dot(at) - face.dot(o)) / face.dot(d)).add(o); };
  const burst = (x, y) => { if (!shown) return; shown = 0; wait = 1.1; held = false; for (const b of balls) { b.v.addScaledVector(side, b.x * 9 + (x || 0) + rnd() * 6 - 3).addScaledVector(up, b.y * 9 + (y || 0) + rnd() * 6).addScaledVector(back, rnd() * 5); } };
  hit.userData.click = () => still || burst(0, 2);
  return { hit, get on() { return shown === 1; }, grab() { held = true; camera.getWorldDirection(face); off.subVectors(at, reach(goal)); }, drop() { held = false; },
    frame(dt, t) {
      let talks = trip.talks(head); if (talks && talks !== lines) { if (!still && (shown || words.material.opacity > 0.02)) talks = null; else { lines = talks; words.userData.redraw(); fresh = true; wait = 0.2; } } side.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1); back.setFromMatrixColumn(camera.matrixWorld, 2);
      if (!talks) { if (shown) burst(3, 3); wait = Math.max(wait, 0.35); } else if ((wait -= dt) <= 0 || still) shown = 1;
      if (talks) { size = clamp(trip.size / 0.83, 0.9, 1.2); const [cx, cy] = (sets[Math.round(head.x / GAP)]?.words?.tall && sets[Math.round(head.x / GAP)].act.cloud) || (small ? [-1.35, 1.75] : [2.55, 1.15]); goal.copy(head).addScaledVector(side, cx * size).addScaledVector(up, cy * size + Math.sin(t * 1.3) * 0.07); }
      if (fresh && talks) { at.copy(goal); for (const b of balls) b.c.copy(head); fresh = false; } if (fresh) return;
      if (held) reach(goal).add(off); const n = Math.min(6, Math.ceil(dt / 0.017)), h = dt / n; let loose = 0;
      for (let q = 0; q < n; q++) { // the cloud hangs on a slow spring, its balls on quick ones: it lags, wobbles and settles
        if (still) at.copy(goal); else { v.addScaledVector(tmp.subVectors(goal, at), (held ? 160 : 34) * h).multiplyScalar(1 - (held ? 16 : 6) * h); at.addScaledVector(v, h); }
        for (const b of balls) { tmp.copy(at).addScaledVector(side, b.x * size).addScaledVector(up, (b.y + Math.sin(t * 1.7 + b.k) * 0.03) * size).addScaledVector(back, b.z * size).sub(b.c); if (still) b.c.add(tmp); else { if (shown) b.v.addScaledVector(tmp, b.k * h); b.v.multiplyScalar(1 - (shown ? 7.5 : 2.5) * h); b.c.addScaledVector(b.v, h); } }
      }
      let most = 0; balls.forEach((b, i) => { b.s = still ? shown : damp(b.s || 0, shown, shown ? 7 : 5, dt); most = Math.max(most, b.s); const fast = Math.min(b.v.length() * 0.02, 0.25), d = Math.max(b.r * 2 * size * b.s, 0.0001); if (i < 9) loose = Math.max(loose, tmp.copy(at).addScaledVector(side, b.x * size).addScaledVector(up, b.y * size).sub(b.c).length()); place(m, i, b.c.x, b.c.y, b.c.z, { sx: d * (1 + fast), sy: d * (1 - fast * 0.5), sz: d }); }); m.instanceMatrix.needsUpdate = true;
      m.visible = most > 0.02; m.castShadow = !trip.words; front.visible = m.visible; front.position.copy(shown ? balls[0].c : at); balls.forEach((b, i) => { tmp.subVectors(b.c, front.position).divideScalar(size); const o = seen.ball.value; o[i * 4] = tmp.dot(side); o[i * 4 + 1] = tmp.dot(up); o[i * 4 + 2] = tmp.dot(back); o[i * 4 + 3] = b.r * b.s; }); front.quaternion.copy(camera.quaternion); front.scale.setScalar(size); words.material.opacity = still ? shown : damp(words.material.opacity, shown && loose < 0.55 ? 1 : 0, shown ? 9 : 30, dt);
      hit.position.copy(at); hit.quaternion.copy(camera.quaternion); hit.scale.setScalar(size); hit.updateMatrixWorld();
      if (shown && !still && !held) { const u = sets[Math.round(at.x / GAP)], o = u?.strike?.(at.x - u.group.position.x, at.y - 1, at.z); if (o) burst(o.v.dot(side), o.v.dot(up)); }
    },
  };
})();

/* the floor: keycaps that follow the camera in whole steps, so it never seems to move. They lie level round a set and along the path, stand up in steps behind it,
   sink under the mouse, light up as the rider passes, and wave() sends a ring through them */
const keys = (() => {
  const step = 2.1, nx = innerWidth < 1024 ? 44 : 58, nz = 46, sky = { value: 2 }, high = { value: 1 }, wide = { value: 1 }, edge = { value: V(0, 1, 0) }, glow = { value: 0 }, him = { value: V(0, 0, 0) }, hue = { value: new T.Color() }, mouse = V(0, 0, 0), waves = [], base = new T.Color(), city = stops.findIndex(e => e.dataset.stop === 'city'); let now = 0;
  const cap = (() => { // only the sides and a soft top edge: a tenth of the triangles of box()
    const wide = 0.99, soft = 0.1, corner = 0.16, at = [], up = [], idx = [], ring = [];
    for (let k = 0; k < 4; k++) for (const a of [-1, 0, 1]) { const o = (k * 2 + 1) * Math.PI / 4, q = o + a * Math.PI / 4, m = (wide - corner) * Math.SQRT2; ring.push([Math.cos(o) * m + Math.cos(q) * corner, Math.sin(o) * m + Math.sin(q) * corner, Math.cos(q), Math.sin(q)]); }
    for (const [y, f] of [[-9, 0], [-soft, 0], [-soft, Math.PI / 4], [-soft, Math.PI / 2]]) for (const [x, z, u, v] of ring) { const c = soft * (1 - Math.cos(f)); at.push(x - u * c, y + soft * Math.sin(f), z - v * c); up.push(u * Math.cos(f), Math.sin(f), v * Math.cos(f)); }
    at.push(0, 0, 0); up.push(0, 1, 0);
    for (let i = 0; i < 12; i++) { const j = (i + 1) % 12; for (let a = 0; a < 36; a += 12) idx.push(a + i, a + 12 + i, a + j, a + j, a + 12 + i, a + 12 + j); idx.push(48, 36 + j, 36 + i); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(up), 3)); g.setIndex(idx); return g;
  })();
  const melt = (m, shade = '') => { m.onBeforeCompile = sh => { // see-through behind centred text and beside a column of it (edge: from, to, how much), darker towards the foot, or lit from there by night
    Object.assign(sh.uniforms, { sky1: sky, high, wide, edge, glow, him, hue });
    sh.vertexShader = 'varying float deep; varying vec2 spot;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      deep = -position.y; vec4 where = vec4(position, 1.);
      #ifdef USE_INSTANCING
        where = instanceMatrix * where;
      #endif
      spot = (modelMatrix * where).xz;`);
    sh.fragmentShader = 'uniform float sky1, high, wide, glow; uniform vec3 edge, him, hue; varying float deep; varying vec2 spot;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', shade + '\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor *= (1. - smoothstep(sky1 - .75, sky1 + .02, gl_FragCoord.y / high * 2. - 1.)) * (1. - edge.z * (1. - smoothstep(edge.x, edge.y, gl_FragCoord.x / wide)));');
  }; return m; };
  const m = many(scene, cap, nx * nz, melt(new T.MeshStandardMaterial({ roughness: 0.85 }), `outgoingLight *= 1. - .34 * smoothstep(.1, 2.6, deep);
    if (glow > 0.) { vec2 o = spot - him.xz; float q = exp(-dot(o * vec2(.55, 1.), o * vec2(.55, 1.)) * .022) + .22 * exp(-o.y * o.y * .02); outgoingLight += glow * hue * q * (smoothstep(.02, .5, deep) * 1.9 + .035); }`));
  const plane = new T.PlaneGeometry(400, 400), lay = (material, order = 0) => { const o = put(scene, plane, material); o.rotation.x = -Math.PI / 2; o.castShadow = false; o.renderOrder = order; return o; };
  const bed = lay(melt(new T.MeshBasicMaterial())); bed.receiveShadow = false; // seen where a gap points straight at the camera
  const lid = lay(new T.MeshBasicMaterial({ colorWrite: false }), -5), shade = lay(new T.ShadowMaterial({ depthWrite: false })), hole = { value: V(0, 0, 0) }; // hole: x, z, how much. No shadow there: his own belongs on the words he sits on, not on the floor far behind them
  shade.material.onBeforeCompile = sh => { sh.uniforms.hole = hole; sh.vertexShader = 'varying vec2 spot;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n spot = (modelMatrix * vec4(position, 1.)).xz;'); sh.fragmentShader = 'uniform vec3 hole; varying vec2 spot;\n' + sh.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.a *= 1. - hole.z * (1. - smoothstep(2., 3.4, distance(spot, hole.xy)));'); };
  lid.receiveShadow = false; // the clean floor: the page itself, with shadows on it. lid hides the keys that wait below
  return {
    sky, edge, hole, mouse, flat: [m, bed, lid, shade], wave(x, z) { if (!still && !paused) { waves.unshift([x, z, now]); waves.length = Math.min(4, waves.length); } },
    frame(c, t, run) {
      now = t; high.value = H * ratio; wide.value = W * ratio; const grid = tone.grid, seen = ease(clamp((grid - 0.6) / 0.4));
      bed.visible = grid > 0.6; bed.position.set(c.x, -0.45, 0); bed.material.color.copy(C.page).lerp(tint.copy(C.grey).lerp(C.page, html.dataset.theme === 'dark' ? 0.85 : 0.1), clamp(grid * 10 - 9));
      lid.visible = grid < 1; lid.position.set(c.x, 0.004 - 0.6 * seen, 0); shade.visible = tone.shade > 0.005; shade.position.set(c.x, 0.01, 0); shade.material.opacity = tone.shade; shade.material.color.copy(C.shadow);
      glow.value = tone.glow; hue.value.copy(C.path); him.value.copy(trip.at);
      const az = c.az * Math.PI / 180, fx = -Math.sin(az), fz = -Math.cos(az), cx = Math.round((c.x + fx * 18) / step), cz = Math.round((c.z + fz * 18) / step), dark = html.dataset.theme === 'dark', at = trip.at, dir = Math.sign(trip.way) || 1, quick = run * Math.abs(trip.way), low = at.y < 0.9 ? 0.5 : 0;
      while (waves.length && t - waves.at(-1)[2] > 5) waves.pop(); m.visible = grid > 0 || run > 0.01 || waves.length > 0; if (!m.visible) return;
      for (let i = 0; i < nx * nz; i++) {
        const ix = cx + i % nx - nx / 2, iz = cz + Math.floor(i / nx) - nz / 2, x = ix * step, z = iz * step, v = Math.sin(ix * 12.9898 + iz * 78.233) * 43758.5453, n = v - Math.floor(v); // n: the key's own random number
        const j = clamp(Math.round(x / GAP), 0, stops.length - 1), d = Math.min(Math.max(0, Math.hypot(x - j * GAP, z) - (j === city ? 21 : 11)), Math.max(0, Math.abs(z) - 7)); // how far from a set and from the path
        const far = ease(clamp(d / 16)) * ease(clamp(((x - c.x) * fx + (z - c.z) * fz + 6) / 14)), swell = 0.5 + 0.5 * Math.sin(x * 0.17 + t * 0.35) * Math.sin(z * 0.2 - t * 0.28);
        const near = mouse.y * Math.exp(-((x - mouse.x) ** 2 + (z - mouse.z) ** 2) * 0.07); let y = far * (0.35 + n * n * 1.7 + swell * 1.5) - 0.05 * swell * (1 - far) - near * 0.22, blue = near * 0.75 ; { const gx = x - at.x, gz = z - at.z, g2 = gx * gx + gz * gz, tail = -gx * dir; blue += run * 0.8 * Math.exp(-g2 * 0.06) + low * Math.exp(-g2 * 0.22) + (tail > 0 ? quick * 0.85 * Math.exp(-tail * 0.075 - gz * gz * 0.3) : 0); } // a lamp under the traveller and a streak of light behind
        let ring = 0; for (const [wx, wz, w0] of waves) { const age = t - w0, q = Math.exp(-((Math.hypot(x - wx, z - wz) - age * 13) ** 2) * 0.12 - age * 0.9); y += q * mix(-0.32, 1.3, Math.min(far, clamp(d / 3))); blue += q * 0.85; ring = Math.max(ring, q); }
        if (grid < 1) { const gx = x - at.x, gz = z - at.z, trail = run * Math.exp(-gz * gz / 9 - gx * gx / (gx * dir > 0 ? 7 : 90)), rise = ease(clamp(Math.max(trail * 1.9, ring * 2) - n * 0.35)), full = ease(clamp(grid * 1.6 - n * 0.6)); y = mix(mix(-0.9, 0.06 + n * 0.12, rise), y, full); blue = mix(Math.max(trail, ring * 0.6) * 0.9, blue, full); }
        place(m, i, x, y - 0.03, z);
        m.setColorAt(i, base.copy(C.page).lerp(dark ? C.plate : C.grey, dark ? 0.12 + n * 0.3 : 0.1 + n * 0.16).lerp(C.path, Math.min(0.9, blue)));
      }
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
    },
  };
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
let W = 0, H = 0, tops = [], free = [], tall = false, flat = false, pos = scrollY; // tall: text above the set, flat: a phone on its side, text beside it
const bars = document.querySelector('.nav__bar'), sideways = matchMedia('(max-width: 1023px) and (min-aspect-ratio: 6/5)');
function measure() {
  const w = innerWidth, h = root.clientHeight, resized = w !== W || h !== H, turned = tops.length && w !== W && locate(pos); W = w; H = h; flat = sideways.matches; tall = W < 1024 && !flat; // h is the screen without the browser's bars, so they can slide away without a resize
  tops = stops.map(e => { const r = e.getBoundingClientRect(); return [r.top + scrollY, Math.max(0, r.height - H)]; });
  free = stops.map((el, i) => { // the room under each stop's text, with the browser's bars showing
    const under = el.querySelector('.stop__copy, .hero__c').getBoundingClientRect().bottom - (el.querySelector('.stop__pin') || el).getBoundingClientRect().top + 12;
    const foot = i ? i === stops.length - 1 ? document.querySelector('.footer').offsetHeight : 12 : (el.querySelector('.hero__hint').offsetHeight || -8) + 20;
    const low = labelBox.clientHeight - foot, high = Math.min(under, low - H * 0.2); return { under, fh: (low - high) / H, cy: (low + high) / 2 / H - 0.5 };
  });
  sets.forEach((s, i) => { const q = s.words; if (!q) return; const b = q.el.getBoundingClientRect(), top = (stops[i].querySelector('.stop__pin') || stops[i]).getBoundingClientRect().top, room = b.top - top + b.height * q.down - bars.getBoundingClientRect().bottom - 4, tallest = Math.min(clamp(H * 0.224, 110, 236), room / 0.8); q.tall = tall || flat || tallest < 84 ? 0 : tallest; });
  if (resized) { renderer.setSize(W, H, false); camera.aspect = W / H; } dirty = true;
  if (turned) { const [top, len] = tops[turned.i], next = tops[turned.i + 1]; pos = top + len * turned.p + (turned.k ? turned.k * (next[0] - top - len) : 0); scrollTo({ top: pos, behavior: 'instant' }); } // turning the phone keeps your place
}
/* i: the stop, p: 0 to 1 through it, k: 0 to 1 on the way to the next */
function locate(y) {
  for (let i = 0; i < tops.length; i++) {
    const [top, len] = tops[i];
    if (y <= top + len || i === tops.length - 1) return { i, p: len ? clamp((y - top) / len) : +(y >= top), k: 0 };
    const next = tops[i + 1][0]; if (y < next) return { i, p: 1, k: (y - top - len) / (next - top - len) };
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
  return { ...v, ...r, x: v.x + i * GAP, dist: Math.max(v.h / (2 * tan * r.fh), v.w / (2 * tan * camera.aspect * r.fw)) };
};
/* clearings in the page colour behind the text, so a set never runs under it; they cross-fade between stops */
const scrims = ['left', 'right', 'top'].map(k => [k, root.querySelector('.scrim--' + k)]);
/* where the floor ends, in screen height (-1 to 1): under the text on a centred stop and on a tall screen, nowhere else */
const skyline = i => tall ? 1 - 2 * free[i].under / H : sideOf(i) === 'left' || sideOf(i) === 'right' ? 2.4 : 0.14;
const clears = (i, side) => !clean[i] && (tall ? side === 'top' && i > 0 : sideOf(i) === side); // the clean sets keep off the words by themselves
/* the steps beside a set: the scroll through the stop is split evenly between them */
const tales = stops.map(el => [...el.querySelectorAll('.how > div')]);
tales.forEach((rows, i) => rows.forEach((r, n) => r.addEventListener('click', () => scrollTo({ top: tops[i][0] + tops[i][1] * (n + 0.5) / rows.length, behavior: still ? 'instant' : 'smooth' }))));
const tell = (i, p) => {
  const rows = tales[i], n = Math.min(rows.length - 1, Math.floor(p * rows.length)); if (!rows.length || sets[i].step === n) return;
  sets[i].step = n; rows.forEach((r, j) => r.classList.toggle('is-on', j === n)); const list = rows[n].parentNode.style; list.setProperty('--y', rows[n].offsetTop + 'px'); list.setProperty('--k', (n + 1) / rows.length);
};
/* dragging the floor turns the view, all the way round if you like; scrolling on brings it back. a: degrees round the set, e: up and down, v: how fast it still turns */
const orbit = { a: 0, e: 0, v: 0, home: false, from: null }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const swing = dt => {
  if (orbit.from?.on) return; if (still) orbit.v = 0; orbit.a = wrap((orbit.a + orbit.v * dt) * Math.PI / 180) * 180 / Math.PI; orbit.v = damp(orbit.v, 0, 2.4, dt);
  if (orbit.home) { orbit.v = 0; orbit.a = still ? 0 : damp(orbit.a, 0, 4.5, dt); orbit.e = still ? 0 : damp(orbit.e, 0, 4.5, dt); if (Math.abs(orbit.a) + Math.abs(orbit.e) < 0.05) { orbit.a = orbit.e = 0; orbit.home = false; } }
};
/* on the way to a set with another colour, that colour spreads over the page from under his board; behind him it runs back in */
const wash = document.createElement('i'), bar = document.querySelector('meta[name="theme-color"]'); wash.className = 'wash'; root.before(wash); let paper = '', over = null;
painters.push(() => { paper = ''; });
const spill = (i, n, k) => {
  const a = palette(i).paper, b = palette(n).paper, FULL = 0.78, here = k < FULL ? a : b, spreads = a !== b && k > 0 && k < FULL, above = clean[k > 0.5 ? n : i];
  if (here !== paper) { paper = here; html.style.setProperty('--page', here); bar.content = here; } if (above !== over) { over = above; html.classList.toggle('is-over', above); }
  wash.style.visibility = spreads ? 'visible' : 'hidden'; if (!spreads) return; tmp.copy(trip.at).project(camera); const x = (tmp.x + 1) / 2 * W, y = (1 - tmp.y) / 2 * H;
  wash.style.backgroundColor = b; wash.style.clipPath = `circle(${((k / FULL) ** 1.6 * (Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 4)).toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
};
/* on the clean floor things also darken it where they touch it: the set seen from below, by nearness, blurred. Four small passes */
const ground = (() => {
  const S = 20, HIGH = 2.4, size = 512, target = () => new T.WebGLRenderTarget(size, size), a = target(), b = target(), eye = new T.OrthographicCamera(-S, S, S, -S, 0, HIGH); eye.rotation.x = Math.PI / 2;
  const near = new T.MeshDepthMaterial({ side: 2 }); near.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4(0., 0., 0., pow(1. - fragCoordZ, 1.6));'); };
  const blur = new T.ShaderMaterial({ depthTest: false, uniforms: { map: { value: null }, by: { value: new T.Vector2() } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D map; uniform vec2 by; varying vec2 u; void main() { float a = 0., w = 0.; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 15.); a += texture2D(map, u + by * float(i)).a * k; w += k; } gl_FragColor = vec4(0., 0., 0., a / w); }' });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), blur), room = new T.Scene(); quad.frustumCulled = false; room.add(quad);
  const out = put(scene, new T.PlaneGeometry(2 * S, 2 * S), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: a.texture }, dark: { value: new T.Color() }, much: { value: 0 } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D map; uniform vec3 dark; uniform float much; varying vec2 u; void main() { vec2 e = smoothstep(0., .12, u) * smoothstep(1., .88, u); gl_FragColor = vec4(dark, texture2D(map, vec2(u.x, 1. - u.y)).a * much * e.x * e.y);\n#include <colorspace_fragment>\n}' })); out.rotation.x = -Math.PI / 2; out.castShadow = out.receiveShadow = false; out.renderOrder = 1;
  const flat = [out, ...keys.flat, ...sign.flat];
  return { frame(c) {
    out.visible = false; if (tone.grid > 0.98) return; const seen = flat.map(o => o.visible), back = scene.background; flat.forEach(o => { o.visible = false; }); eye.position.set(c.x, 0.015, c.z); out.position.set(c.x, 0.018, c.z);
    const fog = scene.fog; scene.fog = null; scene.overrideMaterial = near; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(a); renderer.clear(); renderer.render(scene, eye); scene.overrideMaterial = null; scene.fog = fog; flat.forEach((o, i) => { o.visible = seen[i]; });
    for (const r of [2.2, 1]) for (const [from, to, x, y] of [[a, b, r, 0], [b, a, 0, r]]) { blur.uniforms.map.value = from.texture; blur.uniforms.by.value.set(x / size, y / size); renderer.setRenderTarget(to); renderer.render(room, eye); }
    renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true; out.material.uniforms.dark.value.copy(C.shadow); out.material.uniforms.much.value = 0.5 * (1 - tone.grid); out.visible = true;
  } };
})();
let leanX = 0, leanY = 0, wantX = 0, wantY = 0, shown = null, near = false;
const ray = new T.Raycaster(), point = new T.Vector2(), cursor = new T.Vector2();
function frame(t, dt) {
  let { i, p, k } = locate(pos);
  if (still && k) { if (k > 0.5) { i++; p = 0; } k = 0; }
  tell(i, k ? 1 : p);
  const e = ease(k), n = Math.min(i + 1, sets.length - 1), finished = still && stops[i].dataset.stop !== 'stairs';
  if (finished) p = 1;
  sets.forEach((s, j) => { const on = j === i || (k > 0 && j === n); if (on && !s.group.visible) s.enter?.(j === i ? p : 0, j !== i); s.group.visible = on; });
  between(i, n, e);
  sets[i].update({ p, a: 1, t, dt }); if (k > 0) sets[n].update({ p: 0, a: k, t, dt });
  const A = shot(i, p), B = k > 0 ? shot(n, 0) : A, c = {};
  for (const key in A) c[key] = mix(A[key], B[key], e);
  c.dist += Math.sin(Math.PI * e) * 5; if (k > 0 && stops[i].dataset.stop === 'stairs') c.el += Math.sin(Math.PI * e) * 4; // the glider is seen from above
  swing(dt); c.az += orbit.a; c.dist *= 1 + 0.3 * Math.abs(Math.sin(orbit.a * Math.PI / 180)); c.el = clamp(c.el + orbit.e, 7, 78); leanX = damp(leanX, wantX, 4, dt); leanY = damp(leanY, wantY, 4, dt);
  const az = (c.az + leanX * 5) * Math.PI / 180, el = (c.el - leanY * 3) * Math.PI / 180;
  camera.position.set(c.x + c.dist * Math.sin(az) * Math.cos(el), c.y + c.dist * Math.sin(el), c.z + c.dist * Math.cos(az) * Math.cos(el));
  camera.lookAt(c.x, c.y, c.z); camera.setViewOffset(W, H, -c.cx * W, -c.cy * H, W, H); camera.updateMatrixWorld();
  scene.fog.near = c.dist + 10; scene.fog.far = c.dist + 44;
  const leave = clamp(k * 5), land = clamp(k * 5 - 4), aloft = k > 0 ? leave * (1 - land) : 0; // 1 while the camera is on its way
  trip.frame(i, n, p, k, c, t, dt); light(c); spill(i, n, k);
  sign(i, trip.at.x, n > i ? aloft : 0); between(i, n, e);
  keys.sky.value = mix(k > 0 ? mix(skyline(i), skyline(n), land) : skyline(i), 2.4, tall ? 0 : aloft); if (tall) root.style.setProperty('--under', Math.round(c.under) + 'px');
  ray.setFromCamera(cursor, camera); const far = -ray.ray.origin.y / ray.ray.direction.y; // the mouse, on the floor
  if (far > 0) ray.ray.at(far, tmp); keys.mouse.set(tmp.x, damp(keys.mouse.y, near && far > 0 && !paused && !still ? 0.9 : 0, 5, dt), tmp.z);
  { const at = j => +(clean[j] && sideOf(j) === 'left'); keys.edge.value.set(W >= 1600 ? 0.37 : flat ? 0.47 : 0.43, W >= 1600 ? 0.53 : flat ? 0.56 : 0.6, k > 0 ? Math.max(at(i) * (1 - leave), at(n) * land) : at(i)); }
  keys.frame(c, t, aloft);
  const here = still ? i : Math.abs(scrollY - pos) > H * 0.7 ? -1 : k < 0.05 ? i : k > 0.86 ? n : -1; // no text while flying past
  if (here !== shown) { shown = here; letGo(); if (stops[here]?.dataset.stop !== 'city') wheel(false); if (stops[here]?.dataset.stop !== 'layers') rack.duty(false); stops.forEach((el, j) => { el.classList.toggle('is-here', j === here); if (!j) el.classList.toggle('is-away', here !== 0); }); }
  for (const m of lit) { if (!m.parent.visible) continue; const u = m.userData; use(u.j); u.glow = damp(u.glow, u.on, 9, dt); const g = u.glow; if (clean[u.j]) m.material.color.copy(C[u.from]).lerp(C.block, Math.min(1, g * 2)).lerp(C.accent, Math.max(0, g * 2 - 1)); else m.material.color.copy(C[u.from]).lerp(C.accent, g); }
  for (const [side, el] of scrims) el.style.opacity = (k > 0 ? Math.max(clears(i, side) * (1 - leave), clears(n, side) * land) : +clears(i, side)).toFixed(2);
  if (sets[i].act?.says) cloud.frame(dt, t);
  for (const l of labels) {
    let on = sets[i] === l.set && k < 0.12 && l.show(p), x = 0;
    if (on) { // hidden once its point leaves the screen or goes behind the text
      const v = l.at(p); tmp.set(v.x + i * GAP, v.y, v.z).project(camera); x = (tmp.x + 1) / 2 * W;
      const half = l.el.offsetWidth / 2 + 8, side = sideOf(i), edge = flat ? 0.48 : 0.43;
      on = x > (side === 'left' ? W * edge + half : 0) && x < (side === 'right' ? W * (1 - edge) - half : W); x = clamp(x, half, W - half);
    }
    if (on !== l.on) { l.on = on; l.el.classList.toggle('is-on', on); }
    if (!on) continue;
    l.el.style.transform = `translate(${x.toFixed(1)}px, ${((1 - tmp.y) / 2 * H).toFixed(1)}px) translate(-50%, -50%)`;
  }
  ground.frame(c); renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ pointer: whatever is on screen can be touched, also between two stops; the page's own links win */
const pick = e => {
  if (e.target.closest?.('a, button, input, .nav, .how, .roles')) return null;
  point.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(point, camera);
  if (ray.intersectObject(trip.grip, false).length) return trip.grip; if (cloud.on && ray.intersectObject(cloud.hit, false).length) return cloud.hit;
  for (const s of sets) { const hit = s.group.visible && (s.pick ? s.pick(ray.ray) : ray.intersectObjects(s.picks, false)[0]?.object); if (hit) return hit; }
  return null;
};
const owner = m => m === trip.grip ? trip : m === cloud.hit ? cloud : sets.find(s => s.group === m.parent);
/* the mouse can take a block and throw it; a press that never moves is still a click */
let taken = null, thrown = false;
const letGo = () => { if (orbit.from) { if (orbit.from.on) { thrown = true; if (performance.now() - orbit.from.t > 70) orbit.v = 0; } orbit.from = null; } if (taken?.on) { taken.set.drop(); if (taken.set !== trip && taken.set !== cloud) trip.aim(taken.hit, taken.x / W * 2 - 1, 1 - taken.y / H * 2); thrown = true; } taken = null; html.classList.remove('is-grabbing'); };
addEventListener('pointerdown', e => {
  thrown = false; if (e.button) return; const mouse = e.pointerType === 'mouse', hit = mouse && !still ? pick(e) : null;
  if (!hit && e.isPrimary && !e.target.closest?.('a, button, input, label, .nav, .how, .roles')) {
    if (mouse && keys.mouse.y > 0.05) keys.wave(keys.mouse.x, keys.mouse.z);
    if (!mouse || !e.target.closest?.('p, h1, h2, h3, li')) orbit.from = { x: e.clientX, y: e.clientY, a: orbit.a, e: orbit.e, t: performance.now(), on: false }; // text can still be selected
  }
  if (!hit?.userData.body) return; if (owner(hit).busy) { owner(hit).hop(hit); thrown = true; return; }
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
addEventListener('click', e => { if (thrown) { thrown = false; return; } const hit = pick(e); if (hit) { if (e.pointerType !== 'mouse') hovered = hit; if (hit.userData.click) hit.userData.click(); else if (hit.userData.body) owner(hit).hop(hit); dirty = true; } });
html.addEventListener('pointerleave', () => { near = false; });
/* a link in a stop that is not on screen takes the keyboard there */
stops.forEach((el, i) => el.addEventListener('focusin', () => { if (shown !== i) scrollTo({ top: tops[i][0] + tops[i][1], behavior: 'instant' }); }));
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
  if (on === atWheel) return; atWheel = on; town.drive(on); drive.setAttribute('aria-pressed', on); drive.lastElementChild.textContent = on ? 'Park it' : 'Take the wheel';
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
let ratio = Math.min(devicePixelRatio, innerWidth < 1024 ? 1.5 : 1.75), last = 0, clock = 0, slow = 0, frames = 0;
renderer.setPixelRatio(ratio);
theme(); measure();
new MutationObserver(() => { theme(); dirty = true; }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
new ResizeObserver(measure).observe(document.body); addEventListener('resize', measure); document.fonts.ready.then(measure);
addEventListener('scroll', () => { dirty = true; if (orbit.a || orbit.e) orbit.home = true; }, { passive: true });
Promise.all(['500 40px "IBM Plex Mono"', '600 40px "IBM Plex Sans"'].map(f => document.fonts.load(f))).catch(() => {}).then(() => textures.forEach(f => f()));
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); html.classList.remove('is-3d', 'is-drawn'); renderer.setAnimationLoop(null); });
renderer.setAnimationLoop(now => {
  if (now - last < 13) return; const raw = (now - last) / 1000, dt = Math.min(raw, 0.1); last = now; // a 200 Hz screen would draw three times as often as anyone can see
  if (still) { pos = scrollY; if (dirty) { dirty = false; frame(0, 1); } } else {
    pos = Math.abs(scrollY - pos) < 0.3 ? scrollY : damp(pos, scrollY, 7, dt);
    if (!paused) clock += dt;
    frame(clock, dt);
    if (raw < 0.1 && clock > 3) { slow += raw; frames++; } if (frames === 90) { if (slow / 90 > 0.026 && ratio > 0.8) renderer.setPixelRatio(ratio = Math.max(0.8, ratio * 0.8)); slow = frames = 0; } // a slow machine gets fewer pixels; a pause while loading does not count
    const [tex] = uploads; if (tex) { uploads.delete(tex); renderer.initTexture(tex); } // one picture a frame, so the first look at a set does not stutter
  }
  if (!html.classList.contains('is-drawn')) html.classList.add('is-drawn');
});
